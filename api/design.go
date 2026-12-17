package design

import (
	"context"
	"encoding/base64"
	"errors"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"hanzo.ai/cloud/sdk"
	"hanzo.ai/cloud/sdk/dialect"
	"hanzo.ai/cloud/sdk/mint"
	"hanzo.ai/cloud/sdk/object"
	"hanzo.ai/cloud/sdk/principal"
	"zap-proto.io/zip"
)

//go:generate go run zap-proto.io/zip/cmd/zipdoc

const (
	// linkTTL bounds a signed address. Nothing revokes one, so its life is short, and
	// long enough for a large file on a slow line.
	linkTTL = 15 * time.Minute
	// maxBytes bounds one version.
	maxBytes = 1 << 30
	maxName  = 200
	pageSize = 50
	maxPage  = 200
)

var (
	fileID     = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	revisionID = regexp.MustCompile(`^rev_[0-9a-f]{32}$`)
)

type service struct {
	store   *store
	objects object.Store
	made    object.Made
	now     func() time.Time
}

var mounted *service

// Use mounts /v1/design on app.
func Use(app cloud.Router, _ cloud.Deps) error {
	if app == nil {
		return errors.New("design: nil app")
	}
	if cloud.DataDir() == "" {
		return errors.New("design: empty data directory")
	}
	st, err := open(cloud.DataDir())
	if err != nil {
		return err
	}
	mounted = &service{store: st, objects: object.Default(), now: time.Now}
	routes(app, mounted)
	return nil
}

// Shutdown closes the store. Idempotent.
func Shutdown(context.Context) error {
	if mounted == nil {
		return nil
	}
	err := mounted.store.Close()
	mounted = nil
	return err
}

func routes(app cloud.Router, s *service) {
	g := app.Group("/v1/design")
	g.Use(cloud.Bridge())
	g.Get("/health", s.health, zip.WithStatus(http.StatusOK, http.StatusServiceUnavailable))
	g.Get("/usage", s.designUsage)
	g.Get("/files", s.listDesignFiles)
	g.Post("/files", s.createDesignFile, zip.WithStatus(http.StatusCreated))
	g.Get("/files/:id", s.getDesignFile)
	g.Patch("/files/:id", s.renameDesignFile)
	g.Delete("/files/:id", s.deleteDesignFile)
	g.Get("/files/:id/content", s.getDesignContent)
	g.Post("/files/:id/uploads", s.createDesignUpload, zip.WithStatus(http.StatusCreated))
	g.Get("/files/:id/revisions", s.listDesignRevisions)
	g.Post("/files/:id/revisions", s.saveDesignRevision, zip.WithStatus(http.StatusCreated))
}

func bucket() string { return object.BucketOf("design") }

// prefix is where every byte of one file lives, under the org that owns it.
func prefix(org, id string) string { return object.OrgHash(org) + "/" + id + "/" }

func revisionKey(org, id, rev string) string { return prefix(org, id) + "revisions/" + rev }
func uploadKey(org, id, rev string) string   { return prefix(org, id) + "uploads/" + rev }

type designHealth struct {
	// Service names the subsystem this probe is for. Always "design".
	Service string `json:"service"`
	// Status is "ok" when files can be saved and opened, and "degraded" when not.
	Status string `json:"status"`
	// Error is why the probe is degraded. Absent when it is not.
	Error string `json:"error,omitempty"`
}

// StatusCode answers 503 for a degraded probe.
func (h *designHealth) StatusCode() int {
	if h.Status != "ok" {
		return http.StatusServiceUnavailable
	}
	return http.StatusOK
}

// DesignFile is one design, board or slide deck an org keeps.
type DesignFile struct {
	// ID names the file in every other operation.
	ID string `json:"id"`
	// Name is what a person calls it.
	Name string `json:"name"`
	// Kind is "design", "board" or "slides".
	Kind string `json:"kind"`
	// Revision is the current version. Empty until the first save.
	Revision string `json:"revision"`
	// Size is the current version's size in bytes.
	Size int64 `json:"size"`
	// CreatedBy is the account that made the file.
	CreatedBy string `json:"createdBy"`
	// CreatedAt is when the file was made, in unix milliseconds.
	CreatedAt int64 `json:"createdAt"`
	// UpdatedAt is when it was last saved or renamed, in unix milliseconds.
	UpdatedAt int64 `json:"updatedAt"`
}

func view(f file) *DesignFile {
	return &DesignFile{ID: f.ID, Name: f.Name, Kind: f.Kind, Revision: f.Revision, Size: f.Size,
		CreatedBy: f.Author, CreatedAt: f.Created, UpdatedAt: f.Updated}
}

type designFileRef struct {
	// ID is the file's id, from the path.
	ID string `json:"id"`
}

type designFileQuery struct {
	// Search keeps only files whose name contains this, ignoring case.
	Search string `json:"search,omitempty" url:"search"`
	// Limit is how many to answer, 50 unless stated and 200 at most.
	Limit int `json:"limit,omitempty" url:"limit"`
	// Cursor is the previous page's next value. Omit it for the first page.
	Cursor string `json:"cursor,omitempty" url:"cursor"`
}

type designFileList struct {
	// Files are the org's files, most recently changed first.
	Files []*DesignFile `json:"files"`
	// Next is the cursor of the following page. Absent on the last.
	Next string `json:"next,omitempty"`
}

type newDesignFile struct {
	// Name is what to call the file.
	Name string `json:"name" validate:"required"`
	// Kind is "design", "board" or "slides". A design unless stated.
	Kind string `json:"kind,omitempty"`
	// ID is an id of your own, 8 to 64 letters, digits, "-" or "_". Sending the same
	// one twice answers the same file. One is made when it is absent.
	ID string `json:"id,omitempty"`
}

type designRename struct {
	// ID is the file's id, from the path.
	ID string `json:"id"`
	// Name is the file's new name.
	Name string `json:"name" validate:"required"`
}

type designContentRef struct {
	// ID is the file's id, from the path.
	ID string `json:"id"`
	// Revision is the version to read. The current one unless stated.
	Revision string `json:"revision,omitempty" url:"revision"`
}

type designContent struct {
	// Revision is the version the address reads.
	Revision string `json:"revision"`
	// URL answers the version's bytes to a GET. It needs no credential.
	URL string `json:"url"`
	// Size is the version's size in bytes.
	Size int64 `json:"size"`
	// ExpiresAt is when the address stops working, in unix milliseconds.
	ExpiresAt int64 `json:"expiresAt"`
}

type designUpload struct {
	// Upload names these bytes when you save them as a revision.
	Upload string `json:"upload"`
	// URL takes the file's bytes as the body of a PUT. It needs no credential.
	URL string `json:"url"`
	// MaxBytes is the largest version that can be saved.
	MaxBytes int64 `json:"maxBytes"`
	// ExpiresAt is when the address stops working, in unix milliseconds.
	ExpiresAt int64 `json:"expiresAt"`
}

type designSave struct {
	// ID is the file's id, from the path.
	ID string `json:"id"`
	// Upload is the upload holding the new bytes.
	Upload string `json:"upload" validate:"required"`
	// Base is the revision the bytes were edited from. Empty for the first save.
	Base string `json:"base,omitempty"`
	// Name renames the file with the same save. The name is kept when absent.
	Name string `json:"name,omitempty"`
}

// DesignRevision is one saved version of a file. It never changes.
type DesignRevision struct {
	// ID names the version.
	ID string `json:"id"`
	// Parent is the version it was edited from. Empty for the first.
	Parent string `json:"parent,omitempty"`
	// Size is its size in bytes.
	Size int64 `json:"size"`
	// CreatedBy is the account that saved it.
	CreatedBy string `json:"createdBy"`
	// CreatedAt is when it was saved, in unix milliseconds.
	CreatedAt int64 `json:"createdAt"`
}

type designRevisionQuery struct {
	// ID is the file's id, from the path.
	ID string `json:"id"`
	// Limit is how many to answer, 50 unless stated and 200 at most.
	Limit int `json:"limit,omitempty" url:"limit"`
}

type designRevisionList struct {
	// Revisions are the file's versions, newest first.
	Revisions []DesignRevision `json:"revisions"`
}

type designUsageView struct {
	// Files is how many files the org has.
	Files int64 `json:"files"`
	// Revisions is how many versions those files have between them.
	Revisions int64 `json:"revisions"`
	// Bytes is the size of every version together.
	Bytes int64 `json:"bytes"`
}

// Health reports whether design files can be saved and opened here.
func (s *service) health(ctx context.Context, _ *cloud.Unit) (*designHealth, error) {
	if err := object.Usable(s.objects); err != nil {
		return &designHealth{Service: "design", Status: "degraded", Error: "object storage is not configured"}, nil
	}
	if !object.Signs(ctx, s.objects) {
		return &designHealth{Service: "design", Status: "degraded", Error: "object storage signs no links"}, nil
	}
	return &designHealth{Service: "design", Status: "ok"}, nil
}

// DesignUsage counts the org's design files, their versions and the bytes they hold.
func (s *service) designUsage(ctx context.Context, _ *cloud.Unit) (*designUsageView, error) {
	org, err := principal.Acting(ctx)
	if err != nil {
		return nil, err
	}
	var u designUsageView
	if u.Files, u.Revisions, u.Bytes, err = s.store.usage(ctx, org); err != nil {
		return nil, refuse(err)
	}
	return &u, nil
}

// ListDesignFiles lists the org's design files, most recently changed first.
func (s *service) listDesignFiles(ctx context.Context, in *designFileQuery) (*designFileList, error) {
	org, err := principal.Acting(ctx)
	if err != nil {
		return nil, err
	}
	if err := dialect.Text(in.Search); err != nil {
		return nil, zip.ErrBadRequest("the search is not text")
	}
	before, beforeID, ok := position(in.Cursor)
	if !ok {
		return nil, zip.ErrBadRequest("unknown cursor")
	}
	limit := page(in.Limit)
	found, err := s.store.list(ctx, org, strings.TrimSpace(in.Search), before, beforeID, limit+1)
	if err != nil {
		return nil, refuse(err)
	}
	out := &designFileList{Files: []*DesignFile{}}
	if len(found) > limit {
		found = found[:limit]
		out.Next = cursor(found[limit-1])
	}
	for _, f := range found {
		out.Files = append(out.Files, view(f))
	}
	return out, nil
}

// CreateDesignFile makes an empty design file. Save a revision to give it contents.
func (s *service) createDesignFile(ctx context.Context, in *newDesignFile) (*DesignFile, error) {
	org, err := principal.Acting(ctx)
	if err != nil {
		return nil, err
	}
	name, err := named(in.Name)
	if err != nil {
		return nil, err
	}
	kind := in.Kind
	switch kind {
	case "":
		kind = "design"
	case "design", "board", "slides":
	default:
		return nil, zip.ErrBadRequest(`kind is "design", "board" or "slides"`)
	}
	id := in.ID
	if id == "" {
		id = mint.ID("design")
	} else if !fileID.MatchString(id) {
		return nil, zip.ErrBadRequest(`id is 8 to 64 letters, digits, "-" or "_"`)
	}
	now := s.now().UnixMilli()
	f, err := s.store.create(ctx, org, file{ID: id, Name: name, Kind: kind, Author: author(ctx), Created: now, Updated: now})
	if err != nil {
		return nil, refuse(err)
	}
	return view(f), nil
}

// GetDesignFile reads one design file's name, kind and current revision.
func (s *service) getDesignFile(ctx context.Context, in *designFileRef) (*DesignFile, error) {
	_, f, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return view(f), nil
}

// RenameDesignFile gives a design file a new name.
func (s *service) renameDesignFile(ctx context.Context, in *designRename) (*DesignFile, error) {
	org, err := principal.Acting(ctx)
	if err != nil {
		return nil, err
	}
	name, err := named(in.Name)
	if err != nil {
		return nil, err
	}
	f, err := s.store.rename(ctx, org, in.ID, name, s.now().UnixMilli())
	if err != nil {
		return nil, refuse(err)
	}
	return view(f), nil
}

// DeleteDesignFile deletes a design file and every revision of it. It cannot be undone.
func (s *service) deleteDesignFile(ctx context.Context, in *designFileRef) (*cloud.Unit, error) {
	org, _, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	// Bytes first: a failure leaves the file listed, and the delete can be sent again.
	var keys []string
	for info, err := range s.objects.List(ctx, bucket(), object.List{Prefix: prefix(org, in.ID)}) {
		if err != nil {
			if object.NoBucket(err) {
				break
			}
			return nil, unavailable()
		}
		keys = append(keys, info.Key)
	}
	if len(keys) > 0 {
		if err := s.objects.RemoveMany(ctx, bucket(), keys); err != nil {
			return nil, unavailable()
		}
	}
	if err := s.store.remove(ctx, org, in.ID); err != nil {
		return nil, refuse(err)
	}
	return &cloud.Unit{}, nil
}

// GetDesignContent answers a short-lived address to download a design file's bytes.
func (s *service) getDesignContent(ctx context.Context, in *designContentRef) (*designContent, error) {
	org, f, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	want := in.Revision
	if want == "" {
		want = f.Revision
	}
	if want == "" {
		return nil, zip.ErrNotFound("nothing has been saved to this file")
	}
	r, err := s.store.version(ctx, s.store.db, org, f.ID, want)
	if err != nil {
		return nil, refuse(err)
	}
	url, until, err := s.sign(ctx, http.MethodGet, revisionKey(org, f.ID, r.ID))
	if err != nil {
		return nil, err
	}
	return &designContent{Revision: r.ID, URL: url, Size: r.Size, ExpiresAt: until}, nil
}

// CreateDesignUpload answers a short-lived address to upload a design file's new bytes
// to. Nothing changes until they are saved as a revision.
func (s *service) createDesignUpload(ctx context.Context, in *designFileRef) (*designUpload, error) {
	org, f, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := s.made.Ensure(ctx, s.objects, bucket()); err != nil {
		return nil, unavailable()
	}
	id := mint.ID("rev")
	url, until, err := s.sign(ctx, http.MethodPut, uploadKey(org, f.ID, id))
	if err != nil {
		return nil, err
	}
	return &designUpload{Upload: id, URL: url, MaxBytes: maxBytes, ExpiresAt: until}, nil
}

// SaveDesignRevision makes uploaded bytes a design file's current revision. It is
// refused with 409 when the file has been saved since the revision named as base.
func (s *service) saveDesignRevision(ctx context.Context, in *designSave) (*DesignFile, error) {
	org, f, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if !revisionID.MatchString(in.Upload) {
		return nil, zip.ErrBadRequest("unknown upload")
	}
	name := ""
	if in.Name != "" {
		if name, err = named(in.Name); err != nil {
			return nil, err
		}
	}
	// A save whose answer was lost is sent again, after its upload was cleared.
	if _, err := s.store.version(ctx, s.store.db, org, f.ID, in.Upload); err == nil {
		return view(f), nil
	} else if !errors.Is(err, errNotFound) {
		return nil, refuse(err)
	}
	if f.Revision != in.Base {
		return nil, stale(f)
	}
	from := object.Ref{Bucket: bucket(), Key: uploadKey(org, f.ID, in.Upload)}
	info, err := s.objects.Stat(ctx, from.Bucket, from.Key)
	switch {
	case object.Absent(err):
		return nil, zip.ErrBadRequest("no bytes have been uploaded")
	case err != nil:
		return nil, unavailable()
	case info.Size == 0:
		return nil, zip.ErrBadRequest("the upload is empty")
	case info.Size > maxBytes:
		return nil, zip.Errorf(http.StatusRequestEntityTooLarge, "a revision is at most %d bytes", maxBytes)
	}
	// The upload's address still accepts writes until it expires, so the version is a
	// copy of exactly the bytes measured, under a key no address was signed for.
	to := object.Ref{Bucket: bucket(), Key: revisionKey(org, f.ID, in.Upload)}
	if _, err := s.objects.Copy(ctx, to, from, object.Copy{IfMatch: info.ETag}); err != nil {
		if object.Conflict(err) {
			return nil, zip.ErrConflict("the upload changed while it was being saved")
		}
		return nil, unavailable()
	}
	saved, err := s.store.commit(ctx, org, f.ID, name, revision{ID: in.Upload, Parent: in.Base, Size: info.Size, Author: author(ctx), Created: s.now().UnixMilli()})
	if errors.Is(err, errConflict) {
		// Nobody can reach these bytes: their version was never recorded.
		_ = s.objects.Remove(ctx, to.Bucket, to.Key)
		return nil, stale(saved)
	}
	if err != nil {
		return nil, refuse(err)
	}
	_ = s.objects.Remove(ctx, from.Bucket, from.Key)
	return view(saved), nil
}

// ListDesignRevisions lists the saved versions of a design file, newest first.
func (s *service) listDesignRevisions(ctx context.Context, in *designRevisionQuery) (*designRevisionList, error) {
	org, f, err := s.file(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	found, err := s.store.versions(ctx, org, f.ID, page(in.Limit))
	if err != nil {
		return nil, refuse(err)
	}
	out := &designRevisionList{Revisions: []DesignRevision{}}
	for _, r := range found {
		out.Revisions = append(out.Revisions, DesignRevision{ID: r.ID, Parent: r.Parent, Size: r.Size, CreatedBy: r.Author, CreatedAt: r.Created})
	}
	return out, nil
}

// file resolves the caller's org and one of its files. Another org's is not found.
func (s *service) file(ctx context.Context, id string) (string, file, error) {
	org, err := principal.Acting(ctx)
	if err != nil {
		return "", file{}, err
	}
	if !fileID.MatchString(id) {
		return "", file{}, refuse(errNotFound)
	}
	f, err := s.store.get(ctx, org, id)
	if err != nil {
		return "", file{}, refuse(err)
	}
	return org, f, nil
}

func (s *service) sign(ctx context.Context, method, key string) (string, int64, error) {
	until := s.now().Add(linkTTL).UnixMilli()
	link, err := s.objects.Share(ctx, object.Share{Method: method, Bucket: bucket(), Key: key, TTL: linkTTL})
	if err != nil {
		return "", 0, unavailable()
	}
	return link.URL, until, nil
}

func refuse(err error) error {
	if errors.Is(err, errNotFound) {
		return zip.ErrNotFound("design file not found")
	}
	return zip.ErrInternal("design files could not be read or written")
}

func stale(f file) error {
	return zip.ErrConflict("the file was saved by someone else; its current revision is " + f.Revision)
}

func unavailable() error {
	return zip.Errorf(http.StatusServiceUnavailable, "design storage is unavailable")
}

func author(ctx context.Context) string {
	who, _ := principal.SubjectFrom(ctx)
	return who
}

func named(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" || utf8.RuneCountInString(name) > maxName || dialect.Text(name) != nil {
		return "", zip.ErrBadRequest("a name is 1 to 200 characters")
	}
	return name, nil
}

func page(n int) int {
	if n <= 0 {
		return pageSize
	}
	return min(n, maxPage)
}

func cursor(f file) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(f.Updated, 10) + " " + f.ID))
}

func position(raw string) (int64, string, bool) {
	if raw == "" {
		return math.MaxInt64, "", true
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return 0, "", false
	}
	at, id, ok := strings.Cut(string(b), " ")
	n, err := strconv.ParseInt(at, 10, 64)
	return n, id, ok && err == nil && fileID.MatchString(id)
}
