package design

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"hanzo.ai/cloud/sdk/dialect"
	"hanzo.ai/cloud/sdk/locus"
	"hanzo.ai/namespace"
	_ "hanzo.ai/sqlite"
)

var (
	errNotFound = errors.New("design: not found")
	errConflict = errors.New("design: the file has a newer version")
)

// store holds the files and their versions. One database, where org is the first
// column of every key and the first predicate of every statement.
type store struct {
	db *sql.DB
	d  dialect.Dialect
}

type file struct {
	ID, Name, Kind, Revision, Author string
	Size, Created, Updated           int64
}

type revision struct {
	ID, Parent, Author string
	Size, Created      int64
}

const schema = `
CREATE TABLE IF NOT EXISTS design_files (
  org        TEXT NOT NULL,
  id         TEXT NOT NULL,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL,
  revision   TEXT NOT NULL DEFAULT '',
  size       BIGINT NOT NULL DEFAULT 0,
  author     TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (org, id)
);
CREATE INDEX IF NOT EXISTS ix_design_files_recent ON design_files(org, updated_at, id);
CREATE TABLE IF NOT EXISTS design_revisions (
  org        TEXT NOT NULL,
  file       TEXT NOT NULL,
  id         TEXT NOT NULL,
  parent     TEXT NOT NULL DEFAULT '',
  size       BIGINT NOT NULL,
  author     TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (org, file, id)
);
CREATE INDEX IF NOT EXISTS ix_design_revisions_recent ON design_revisions(org, file, created_at, id);
`

func open(dir string) (*store, error) {
	return locus.Use(context.Background(), nil, namespace.System(), "design", dir, func(db *sql.DB) (*store, error) {
		s := &store{db: db, d: dialect.Of(db)}
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		if err := s.d.Migrate(ctx, db, func(tx *sql.Tx) error {
			_, err := tx.ExecContext(ctx, schema)
			return err
		}); err != nil {
			return nil, fmt.Errorf("migrate: %w", err)
		}
		return s, nil
	})
}

func (s *store) Close() error { return s.db.Close() }

type querier interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

const fileColumns = `id, name, kind, revision, size, author, created_at, updated_at`

func scan(row interface{ Scan(...any) error }) (file, error) {
	var f file
	err := row.Scan(&f.ID, &f.Name, &f.Kind, &f.Revision, &f.Size, &f.Author, &f.Created, &f.Updated)
	if errors.Is(err, sql.ErrNoRows) {
		return file{}, errNotFound
	}
	return f, err
}

func find(ctx context.Context, q querier, org, id string) (file, error) {
	return scan(q.QueryRowContext(ctx, `SELECT `+fileColumns+` FROM design_files WHERE org=$1 AND id=$2`, org, id))
}

func (s *store) get(ctx context.Context, org, id string) (file, error) {
	return find(ctx, s.db, org, id)
}

// create adds a file. An id the org already has answers the file it names, so a
// create whose answer was lost can be sent again.
func (s *store) create(ctx context.Context, org string, f file) (file, error) {
	if _, err := s.db.ExecContext(ctx, `INSERT INTO design_files (org, id, name, kind, author, created_at, updated_at)
VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (org, id) DO NOTHING`,
		org, f.ID, f.Name, f.Kind, f.Author, f.Created, f.Updated); err != nil {
		return file{}, err
	}
	return s.get(ctx, org, f.ID)
}

func (s *store) rename(ctx context.Context, org, id, name string, now int64) (file, error) {
	res, err := s.db.ExecContext(ctx, `UPDATE design_files SET name=$1, updated_at=$2 WHERE org=$3 AND id=$4`, name, now, org, id)
	if err != nil {
		return file{}, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return file{}, err
	} else if n == 0 {
		return file{}, errNotFound
	}
	return s.get(ctx, org, id)
}

// like escapes a search so its % and _ match themselves.
var like = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// list answers limit files, most recently changed first, after the (updated, id) pair
// a previous page ended on.
func (s *store) list(ctx context.Context, org, search string, before int64, beforeID string, limit int) ([]file, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+fileColumns+` FROM design_files
WHERE org=$1 AND LOWER(name) LIKE $2 ESCAPE '\' AND (updated_at < $3 OR (updated_at = $3 AND id < $4))
ORDER BY updated_at DESC, id DESC LIMIT $5`,
		org, "%"+like.Replace(strings.ToLower(search))+"%", before, beforeID, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []file
	for rows.Next() {
		f, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// remove forgets a file and its versions.
func (s *store) remove(ctx context.Context, org, id string) error {
	tx, err := s.d.BeginWrite(ctx, s.db)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `DELETE FROM design_revisions WHERE org=$1 AND file=$2`, org, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM design_files WHERE org=$1 AND id=$2`, org, id); err != nil {
		return err
	}
	return tx.Commit()
}

// commit makes r the file's current version if the file is still at r.Parent. A
// version already committed answers the file as it stands.
func (s *store) commit(ctx context.Context, org, id, name string, r revision) (file, error) {
	tx, err := s.d.BeginWrite(ctx, s.db)
	if err != nil {
		return file{}, err
	}
	defer func() { _ = tx.Rollback() }()
	f, err := find(ctx, tx, org, id)
	if err != nil {
		return file{}, err
	}
	switch _, err := s.version(ctx, tx, org, id, r.ID); {
	case err == nil:
		return f, nil
	case !errors.Is(err, errNotFound):
		return file{}, err
	}
	if f.Revision != r.Parent {
		return f, errConflict
	}
	if name != "" {
		f.Name = name
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO design_revisions (org, file, id, parent, size, author, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		org, id, r.ID, r.Parent, r.Size, r.Author, r.Created); err != nil {
		return file{}, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE design_files SET name=$1, revision=$2, size=$3, updated_at=$4 WHERE org=$5 AND id=$6`,
		f.Name, r.ID, r.Size, r.Created, org, id); err != nil {
		return file{}, err
	}
	f.Revision, f.Size, f.Updated = r.ID, r.Size, r.Created
	return f, tx.Commit()
}

func (s *store) version(ctx context.Context, q querier, org, id, rev string) (revision, error) {
	var r revision
	err := q.QueryRowContext(ctx, `SELECT id, parent, size, author, created_at FROM design_revisions WHERE org=$1 AND file=$2 AND id=$3`, org, id, rev).
		Scan(&r.ID, &r.Parent, &r.Size, &r.Author, &r.Created)
	if errors.Is(err, sql.ErrNoRows) {
		return revision{}, errNotFound
	}
	return r, err
}

func (s *store) versions(ctx context.Context, org, id string, limit int) ([]revision, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, parent, size, author, created_at FROM design_revisions
WHERE org=$1 AND file=$2 ORDER BY created_at DESC, id DESC LIMIT $3`, org, id, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []revision
	for rows.Next() {
		var r revision
		if err := rows.Scan(&r.ID, &r.Parent, &r.Size, &r.Author, &r.Created); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// usage is how many files and versions the org holds and the bytes of all versions.
func (s *store) usage(ctx context.Context, org string) (files, revisions, bytes int64, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT
  (SELECT COUNT(*) FROM design_files WHERE org=$1),
  (SELECT COUNT(*) FROM design_revisions WHERE org=$1),
  (SELECT CAST(COALESCE(SUM(size),0) AS BIGINT) FROM design_revisions WHERE org=$1)`, org).Scan(&files, &revisions, &bytes)
	return
}
