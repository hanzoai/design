import { sumBy } from 'es-toolkit'
import * as v from 'valibot'

import { extractFigThumbnailFromReader } from '@open-pencil/fig'
import { appendAll } from '@open-pencil/std/arrays'

import { getHanzoSession, type HanzoSession } from '@/app/hanzo/bridge'

import {
  STORAGE_DOCUMENTS_PREFIX,
  STORAGE_NAMESPACE,
  documentFigKey,
  documentIdFromFigKey,
  documentMetaKey
} from '../namespace'
import type {
  StorageAdapter,
  StorageDocument,
  StorageDocumentMetadata,
  StorageProviderRuntime
} from '../types'

export const DEFAULT_HANZO_DESIGN_BUCKET = 'hanzo-design'

const ensuredBuckets = new Set<string>()

const documentMetadataSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    name: v.fallback(
      v.nullable(
        v.pipe(
          v.string(),
          v.check((name) => name.trim() !== '')
        )
      ),
      null
    ),
    updatedAt: v.fallback(
      v.nullable(
        v.pipe(
          v.string(),
          v.check((value) => !Number.isNaN(Date.parse(value)))
        )
      ),
      null
    )
  })
)

interface CloudS3ObjectItem {
  key?: string
  size?: number
  lastModified?: string | number
  etag?: string
  isDir?: boolean
}

function parseMetadata(
  bytes: Uint8Array | null,
  fallback: StorageDocumentMetadata
): { metadata: StorageDocumentMetadata; authoritative: boolean } {
  if (!bytes) return { metadata: fallback, authoritative: false }
  const result = v.safeParse(documentMetadataSchema, new TextDecoder().decode(bytes))
  if (!result.success) return { metadata: fallback, authoritative: false }
  const name = result.output.name?.trim() ?? null
  const updatedAt = result.output.updatedAt ?? null
  return {
    metadata: {
      name: name ?? fallback.name,
      updatedAt: updatedAt ?? fallback.updatedAt
    },
    authoritative: name !== null && updatedAt !== null
  }
}

function encodeKeyPath(key: string): string {
  return key
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

function formatModTime(value: string | number | undefined): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value > 1e12 ? value : value * 1000).toISOString()
  }
  if (typeof value === 'string' && value.trim() && !Number.isNaN(Date.parse(value))) {
    return value
  }
  return null
}

function requireSession(): HanzoSession {
  const session = getHanzoSession()
  if (!session?.token) throw new Error('Sign in to Hanzo to use s3.hanzo.ai storage')
  return session
}

function buildHeaders(session: HanzoSession, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.token}`,
    ...extra
  }
  if (session.org && session.org !== 'hanzo') {
    headers['X-Org-Id'] = session.org
  }
  return headers
}

async function ensureBucket(session: HanzoSession, bucket: string): Promise<void> {
  const cacheKey = `${session.apiBase}|${session.org || 'default'}|${bucket}`
  if (ensuredBuckets.has(cacheKey)) return
  const res = await fetch(`${session.apiBase}/v1/s3/buckets`, {
    method: 'POST',
    headers: buildHeaders(session, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name: bucket })
  })
  // 200/201 created, 409 already exists, 403 non-admin member (bucket may already exist)
  if (res.ok || res.status === 409 || res.status === 403) {
    ensuredBuckets.add(cacheKey)
    return
  }
  const text = await res.text().catch(() => '')
  throw new Error(text || `Unable to initialize Hanzo S3 bucket (${res.status})`)
}

async function listCloudObjects(
  session: HanzoSession,
  bucket: string,
  prefix: string
): Promise<Array<{ key: string; size: number; lastModified: string | null; etag: string | null }>> {
  const url = `${session.apiBase}/v1/s3/buckets/${encodeURIComponent(bucket)}/objects?prefix=${encodeURIComponent(prefix)}&recursive=true`
  const res = await fetch(url, { headers: buildHeaders(session) })
  if (res.status === 404) {
    await ensureBucket(session, bucket)
    return []
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Unable to list s3.hanzo.ai objects (${res.status})`)
  }
  const body = (await res.json()) as { objects?: CloudS3ObjectItem[] }
  const items = Array.isArray(body?.objects) ? body.objects : []
  return items
    .filter((item) => !item.isDir && typeof item.key === 'string' && item.key.length > 0)
    .map((item) => {
      const rawKey = item.key ?? ''
      const fullKey = rawKey.startsWith(prefix) ? rawKey : `${prefix}${rawKey}`
      return {
        key: fullKey,
        size: typeof item.size === 'number' ? item.size : 0,
        lastModified: formatModTime(item.lastModified),
        etag: typeof item.etag === 'string' && item.etag ? item.etag : null
      }
    })
}

async function getCloudBlob(
  session: HanzoSession,
  bucket: string,
  key: string,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; etag: string | null } | null> {
  const url = `${session.apiBase}/v1/s3/buckets/${encodeURIComponent(bucket)}/blob/${encodeKeyPath(key)}`
  const res = await fetch(url, { headers: buildHeaders(session), signal })
  if (res.status === 404) return null
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Unable to read object from s3.hanzo.ai (${res.status})`)
  }
  const buf = await res.arrayBuffer()
  return { bytes: new Uint8Array(buf), etag: res.headers.get('etag') }
}

async function putCloudBlob(
  session: HanzoSession,
  bucket: string,
  key: string,
  body: Uint8Array | string,
  contentType: string
): Promise<void> {
  await ensureBucket(session, bucket)
  const url = `${session.apiBase}/v1/s3/buckets/${encodeURIComponent(bucket)}/blob/${encodeKeyPath(key)}`
  const payload = typeof body === 'string' ? new TextEncoder().encode(body) : body
  const res = await fetch(url, {
    method: 'PUT',
    headers: buildHeaders(session, { 'Content-Type': contentType }),
    body: new Blob([new Uint8Array(payload)], { type: contentType })
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Unable to write object to s3.hanzo.ai (${res.status})`)
  }
}

async function deleteCloudObject(session: HanzoSession, bucket: string, key: string): Promise<void> {
  const url = `${session.apiBase}/v1/s3/buckets/${encodeURIComponent(bucket)}/objects/${encodeKeyPath(key)}`
  const res = await fetch(url, { method: 'DELETE', headers: buildHeaders(session) })
  if (res.status === 404 || res.ok) return
  const text = await res.text().catch(() => '')
  throw new Error(text || `Unable to delete object from s3.hanzo.ai (${res.status})`)
}

export function createHanzoCloudS3Adapter(runtime: StorageProviderRuntime): StorageAdapter {
  const bucketName = () => runtime.preferences.bucket?.trim() || DEFAULT_HANZO_DESIGN_BUCKET

  return {
    async testConnection() {
      try {
        const session = requireSession()
        const bucket = bucketName()
        await ensureBucket(session, bucket)
        return { ok: true, message: `Connected to Hanzo S3 (s3.hanzo.ai · ${bucket})` }
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : 'Unable to connect to s3.hanzo.ai'
        }
      }
    },

    async listDocuments() {
      const session = requireSession()
      const bucket = bucketName()
      const objects = await listCloudObjects(session, bucket, STORAGE_DOCUMENTS_PREFIX)
      const entries = objects
        .map((object) => {
          const id = documentIdFromFigKey(object.key)
          return id ? { id, lastModified: object.lastModified } : null
        })
        .filter((entry): entry is { id: string; lastModified: string | null } => entry !== null)

      const documents: StorageDocument[] = []
      for (let offset = 0; offset < entries.length; offset += 12) {
        const batch = entries.slice(offset, offset + 12)
        appendAll(
          documents,
          await Promise.all(
            batch.map(async ({ id, lastModified }) => {
              const fallback = {
                name: id,
                updatedAt: lastModified ?? new Date(0).toISOString()
              }
              const blob = await getCloudBlob(session, bucket, documentMetaKey(id)).catch(
                () => null
              )
              const { metadata, authoritative } = parseMetadata(blob?.bytes ?? null, fallback)
              return {
                id,
                ...metadata,
                metadataAuthoritative: authoritative
              } satisfies StorageDocument
            })
          )
        )
      }
      return documents.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },

    async getDocument(id, onProgress, signal) {
      signal?.throwIfAborted()
      const session = requireSession()
      const blob = await getCloudBlob(session, bucketName(), documentFigKey(id), signal)
      if (!blob) throw new Error(`Document not found: ${id}`)
      onProgress?.({ transferredBytes: blob.bytes.byteLength, totalBytes: blob.bytes.byteLength })
      return { bytes: blob.bytes, revision: blob.etag }
    },

    async putDocument(id, bytes, metadata, onProgress) {
      const session = requireSession()
      const bucket = bucketName()
      await putCloudBlob(session, bucket, documentFigKey(id), bytes, 'application/octet-stream')
      onProgress?.({ transferredBytes: bytes.byteLength, totalBytes: bytes.byteLength })
      await putCloudBlob(
        session,
        bucket,
        documentMetaKey(id),
        JSON.stringify({
          name: metadata.name,
          updatedAt: metadata.updatedAt || new Date().toISOString()
        }),
        'application/json'
      )
      return { revision: null }
    },

    async getDocumentMetadata(id) {
      const session = requireSession()
      const blob = await getCloudBlob(session, bucketName(), documentMetaKey(id))
      if (!blob) return null
      const parsed = parseMetadata(blob.bytes, { name: id, updatedAt: new Date(0).toISOString() })
      return parsed.authoritative ? parsed.metadata : null
    },

    async deleteDocument(id) {
      const session = requireSession()
      const bucket = bucketName()
      await Promise.all([
        deleteCloudObject(session, bucket, documentFigKey(id)),
        deleteCloudObject(session, bucket, documentMetaKey(id))
      ])
    },

    async getUsage() {
      const session = requireSession()
      const objects = await listCloudObjects(session, bucketName(), `${STORAGE_NAMESPACE}/`)
      return {
        bytesUsed: sumBy(objects, (object) => object.size),
        objectCount: objects.length,
        documentCount: objects.filter((object) => documentIdFromFigKey(object.key)).length
      }
    },

    async getThumbnail(id) {
      const session = requireSession()
      const blob = await getCloudBlob(session, bucketName(), documentFigKey(id))
      if (!blob) return null
      return extractFigThumbnailFromReader({
        size: blob.bytes.byteLength,
        async read(start: number, endExclusive: number) {
          return blob.bytes.slice(start, endExclusive)
        }
      })
    },

    libraryObjects: {
      async getObject(key) {
        const blob = await getCloudBlob(requireSession(), bucketName(), key)
        return blob?.bytes ?? null
      },
      async getObjectValue(key) {
        const blob = await getCloudBlob(requireSession(), bucketName(), key)
        return { bytes: blob?.bytes ?? null, etag: blob?.etag ?? null }
      },
      async putObject(key, bytes, contentType) {
        await putCloudBlob(requireSession(), bucketName(), key, bytes, contentType)
      },
      async listObjects(prefix) {
        return (await listCloudObjects(requireSession(), bucketName(), prefix)).map((object) => ({
          key: object.key,
          size: object.size,
          etag: object.etag
        }))
      }
    }
  }
}
