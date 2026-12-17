package design

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	_ "hanzo.ai/cloud/sdk/kit/master"
	"hanzo.ai/cloud/sdk/object"
	"zap-proto.io/zip"
)

// rig is the mounted surface over a real database and a real object store that signs
// and serves its own addresses.
type rig struct {
	t   *testing.T
	app *zip.App
}

func mount(t *testing.T) *rig {
	t.Helper()
	st, err := open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	var base string
	local := &object.Local{Dir: t.TempDir(), Base: func() string { return base }}
	srv := httptest.NewServer(local.Handler())
	t.Cleanup(srv.Close)
	base = srv.URL
	app := zip.New(zip.Config{DisableStartupMessage: true})
	routes(app, &service{store: st, objects: local, now: time.Now})
	return &rig{t: t, app: app}
}

func (r *rig) call(org, method, path string, in, out any) int {
	r.t.Helper()
	var body io.Reader
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			r.t.Fatal(err)
		}
		body = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, body)
	if in != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if org != "" {
		req.Header.Set("X-Org-Id", org)
		req.Header.Set("X-User-Id", "u-"+org)
	}
	resp, err := r.app.Test(req, zip.TestConfig{Timeout: 30 * time.Second, FailOnTimeout: true})
	if err != nil {
		r.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer func() { _ = resp.Body.Close() }()
	got, _ := io.ReadAll(resp.Body)
	if out != nil && resp.StatusCode < 300 {
		if err := json.Unmarshal(got, out); err != nil {
			r.t.Fatalf("%s %s answered %s: %v", method, path, got, err)
		}
	}
	return resp.StatusCode
}

func (r *rig) want(code int, org, method, path string, in, out any) {
	r.t.Helper()
	if got := r.call(org, method, path, in, out); got != code {
		r.t.Fatalf("%s %s as %q = %d, want %d", method, path, org, got, code)
	}
}

func (r *rig) create(org, name string) DesignFile {
	r.t.Helper()
	var f DesignFile
	r.want(201, org, "POST", "/v1/design/files", newDesignFile{Name: name}, &f)
	return f
}

func (r *rig) upload(org, id, data string) designUpload {
	r.t.Helper()
	var u designUpload
	r.want(201, org, "POST", "/v1/design/files/"+id+"/uploads", struct{}{}, &u)
	if code := r.put(u.URL, data); code >= 300 {
		r.t.Fatalf("upload = %d", code)
	}
	return u
}

func (r *rig) put(url, data string) int {
	r.t.Helper()
	req, err := http.NewRequest(http.MethodPut, url, strings.NewReader(data))
	if err != nil {
		r.t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		r.t.Fatal(err)
	}
	_ = resp.Body.Close()
	return resp.StatusCode
}

func (r *rig) save(code int, org, id, upload, base string) DesignFile {
	r.t.Helper()
	var f DesignFile
	r.want(code, org, "POST", "/v1/design/files/"+id+"/revisions", designSave{Upload: upload, Base: base}, &f)
	return f
}

func (r *rig) read(org, id, rev string) string {
	r.t.Helper()
	var c designContent
	r.want(200, org, "GET", "/v1/design/files/"+id+"/content?revision="+rev, nil, &c)
	resp, err := http.Get(c.URL)
	if err != nil {
		r.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 || int64(len(b)) != c.Size {
		r.t.Fatalf("content = %d, %d bytes, want 200 and %d", resp.StatusCode, len(b), c.Size)
	}
	return string(b)
}

func TestAFileKeepsEveryVersionSaved(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "  Landing page ")
	if f.Name != "Landing page" || f.Kind != "design" || f.Revision != "" {
		t.Fatalf("created %+v", f)
	}
	r.want(404, "acme", "GET", "/v1/design/files/"+f.ID+"/content", nil, nil)

	first := r.save(201, "acme", f.ID, r.upload("acme", f.ID, "one").Upload, "")
	second := r.save(201, "acme", f.ID, r.upload("acme", f.ID, "second").Upload, first.Revision)
	if got := r.read("acme", f.ID, ""); got != "second" {
		t.Fatalf("current = %q", got)
	}
	if got := r.read("acme", f.ID, first.Revision); got != "one" {
		t.Fatalf("first = %q", got)
	}
	var list designRevisionList
	r.want(200, "acme", "GET", "/v1/design/files/"+f.ID+"/revisions", nil, &list)
	if len(list.Revisions) != 2 {
		t.Fatalf("revisions = %+v", list)
	}
	for _, v := range list.Revisions {
		if v.ID == second.Revision && (v.Parent != first.Revision || v.CreatedBy == "") {
			t.Fatalf("second = %+v", v)
		}
	}
	var u designUsageView
	r.want(200, "acme", "GET", "/v1/design/usage", nil, &u)
	if u != (designUsageView{Files: 1, Revisions: 2, Bytes: 9}) {
		t.Fatalf("usage = %+v", u)
	}
}

func TestASaveNeverOverwritesSomeoneElses(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "Shared")
	base := r.save(201, "acme", f.ID, r.upload("acme", f.ID, "base").Upload, "").Revision

	const editors = 8
	ups := make([]string, editors)
	for i := range ups {
		ups[i] = r.upload("acme", f.ID, fmt.Sprint("edit ", i)).Upload
	}
	codes := make([]int, editors)
	var wg sync.WaitGroup
	for i := range ups {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = r.call("acme", "POST", "/v1/design/files/"+f.ID+"/revisions", designSave{Upload: ups[i], Base: base}, nil)
		}()
	}
	wg.Wait()
	won := -1
	for i, c := range codes {
		switch {
		case c == 201 && won < 0:
			won = i
		case c != 409:
			t.Fatalf("editors answered %v, want one 201 and the rest 409", codes)
		}
	}
	if won < 0 {
		t.Fatalf("nobody saved: %v", codes)
	}
	if got := r.read("acme", f.ID, ""); got != fmt.Sprint("edit ", won) {
		t.Fatalf("current = %q, want editor %d's", got, won)
	}
}

func TestASavedVersionCannotBeRewrittenThroughItsUploadAddress(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "Final")
	u := r.upload("acme", f.ID, "approved")
	r.save(201, "acme", f.ID, u.Upload, "")
	r.put(u.URL, "tampered")
	if got := r.read("acme", f.ID, ""); got != "approved" {
		t.Fatalf("version now reads %q", got)
	}
}

func TestASaveSentTwiceIsOneVersion(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "Retry")
	u := r.upload("acme", f.ID, "x").Upload
	a, b := r.save(201, "acme", f.ID, u, ""), r.save(201, "acme", f.ID, u, "")
	if a.Revision != b.Revision {
		t.Fatalf("%q then %q", a.Revision, b.Revision)
	}
}

func TestAnotherOrgsFilesAreNotFound(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "Secret")
	u := r.upload("acme", f.ID, "secret")
	rev := r.save(201, "acme", f.ID, u.Upload, "").Revision
	at := "/v1/design/files/" + f.ID
	r.want(404, "globex", "GET", at, nil, nil)
	r.want(404, "globex", "GET", at+"/content?revision="+rev, nil, nil)
	r.want(404, "globex", "GET", at+"/revisions", nil, nil)
	r.want(404, "globex", "PATCH", at, map[string]string{"name": "mine"}, nil)
	r.want(404, "globex", "DELETE", at, nil, nil)
	r.want(404, "globex", "POST", at+"/uploads", struct{}{}, nil)
	r.want(404, "globex", "POST", at+"/revisions", designSave{Upload: u.Upload, Base: rev}, nil)
	var list designFileList
	r.want(200, "globex", "GET", "/v1/design/files", nil, &list)
	if len(list.Files) != 0 {
		t.Fatalf("globex sees %+v", list.Files)
	}
	// The same id in another org is another file, with none of the first one's bytes.
	r.want(201, "globex", "POST", "/v1/design/files", newDesignFile{Name: "Mine", ID: f.ID}, nil)
	r.want(404, "globex", "GET", at+"/content?revision="+rev, nil, nil)
	if got := r.read("acme", f.ID, ""); got != "secret" {
		t.Fatalf("acme reads %q", got)
	}
}

func TestNobodyUnsignedIsServed(t *testing.T) {
	r := mount(t)
	for _, c := range [][2]string{{"GET", "/files"}, {"GET", "/usage"}, {"GET", "/files/design_12345678"}, {"DELETE", "/files/design_12345678"}} {
		if code := r.call("", c[0], "/v1/design"+c[1], nil, nil); code != 401 && code != 403 {
			t.Errorf("%s %s = %d", c[0], c[1], code)
		}
	}
	r.want(200, "", "GET", "/v1/design/health", nil, nil)
}

func TestListingPagesThroughEveryFileOnce(t *testing.T) {
	r := mount(t)
	for i := range 7 {
		r.create("acme", fmt.Sprintf("Page %d", i))
	}
	r.create("acme", "100% done")
	seen := map[string]int{}
	for next, pages := "", 0; ; pages++ {
		var list designFileList
		r.want(200, "acme", "GET", "/v1/design/files?limit=3&cursor="+next, nil, &list)
		for _, f := range list.Files {
			seen[f.ID]++
		}
		if next = list.Next; next == "" || pages > 8 {
			break
		}
	}
	if len(seen) != 8 {
		t.Fatalf("saw %d files, want 8", len(seen))
	}
	for id, n := range seen {
		if n != 1 {
			t.Errorf("%s listed %d times", id, n)
		}
	}
	for search, want := range map[string]int{"PAGE": 7, "%25": 1, "_": 0} {
		var list designFileList
		r.want(200, "acme", "GET", "/v1/design/files?search="+search, nil, &list)
		if len(list.Files) != want {
			t.Errorf("search %q found %d, want %d", search, len(list.Files), want)
		}
	}
}

func TestRefusals(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "File")
	at := "/v1/design/files"
	r.want(400, "acme", "POST", at, newDesignFile{Name: " "}, nil)
	r.want(400, "acme", "POST", at, newDesignFile{Name: strings.Repeat("x", maxName+1)}, nil)
	r.want(400, "acme", "POST", at, newDesignFile{Name: "x", Kind: "video"}, nil)
	r.want(400, "acme", "POST", at, newDesignFile{Name: "x", ID: "../../etc"}, nil)
	r.want(400, "acme", "GET", at+"?cursor=nope", nil, nil)
	r.want(400, "acme", "POST", at+"/"+f.ID+"/revisions", designSave{Upload: "../x"}, nil)
	var u designUpload
	r.want(201, "acme", "POST", at+"/"+f.ID+"/uploads", struct{}{}, &u)
	r.want(400, "acme", "POST", at+"/"+f.ID+"/revisions", designSave{Upload: u.Upload}, nil)
	r.want(409, "acme", "POST", at+"/"+f.ID+"/revisions", designSave{Upload: u.Upload, Base: "rev_0"}, nil)
}

func TestDeletingAFileDeletesItsBytes(t *testing.T) {
	r := mount(t)
	f := r.create("acme", "Old")
	r.save(201, "acme", f.ID, r.upload("acme", f.ID, "bytes").Upload, "")
	var c designContent
	r.want(200, "acme", "GET", "/v1/design/files/"+f.ID+"/content", nil, &c)
	if code := r.call("acme", "DELETE", "/v1/design/files/"+f.ID, nil, nil); code >= 300 {
		t.Fatalf("delete = %d", code)
	}
	r.want(404, "acme", "GET", "/v1/design/files/"+f.ID, nil, nil)
	resp, err := http.Get(c.URL)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != 404 {
		t.Fatalf("the bytes still answer %d", resp.StatusCode)
	}
}

func BenchmarkSave(b *testing.B) {
	st, err := open(b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	defer func() { _ = st.Close() }()
	ctx := b.Context()
	if _, err := st.create(ctx, "acme", file{ID: "design_1", Name: "n", Kind: "design", Created: 1, Updated: 1}); err != nil {
		b.Fatal(err)
	}
	parent := ""
	for i := 0; b.Loop(); i++ {
		id := fmt.Sprint("rev_", i)
		if _, err := st.commit(ctx, "acme", "design_1", "", revision{ID: id, Parent: parent, Size: 1, Created: int64(i)}); err != nil {
			b.Fatal(err)
		}
		parent = id
	}
}
