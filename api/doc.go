// Package design is the cloud backend of Hanzo Design: an org's design files and
// every version saved of them, under /v1/design.
//
// A file is a row; a version is an immutable object in the object store. Bytes never
// pass through this process. A save is two calls around one upload:
//
//	POST /v1/design/files/:id/uploads     a signed address to PUT the bytes to
//	POST /v1/design/files/:id/revisions   make those bytes the file's next version
//
// A save names the version it was edited from, and is refused when someone has saved
// since, so two editors never overwrite each other.
//
// Every row and every object key carries the caller's validated org. No request field
// names an org.
package design
