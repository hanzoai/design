import { extractFigThumbnailFromReader, figArchiveKind } from '@open-pencil/fig'
import { errorMessage } from '@open-pencil/std/errors'

import {
  StorageRevisionConflictError,
  StorageUnavailableError
} from '@/app/integrations/storage/errors'
import { storageFetch } from '@/app/integrations/storage/s3/fetch'
import type { StorageAdapter, StorageProviderRuntime } from '@/app/integrations/storage/types'

import { designAPI, HanzoAPIError, type HanzoFetch } from './api'

const NAME_LIMIT = 200

function answered(error: unknown, status: number): boolean {
  return error instanceof HanzoAPIError && error.status === status
}

/** The name as Hanzo accepts it, counted in characters so none is split in two. */
function fileName(name: string): string {
  return Array.from(name.trim()).slice(0, NAME_LIMIT).join('').trimEnd() || 'Untitled'
}

/** A request for bytes themselves: its address is the permission, so it carries no session. */
async function transfer(send: HanzoFetch, url: string, init: RequestInit): Promise<Response> {
  const response = await send(url, init)
  if (!response.ok) throw new HanzoAPIError(response.status, 'The file could not be transferred')
  return response
}

/**
 * One organization's design files on Hanzo; the storage container is the organization. A save
 * names the revision it was edited from, and Hanzo refuses it when someone saved since.
 */
export function createHanzoStorageAdapter(
  runtime: StorageProviderRuntime,
  send: HanzoFetch = (input, init) => storageFetch(input, init)
): StorageAdapter {
  if (!runtime.containerId) {
    throw new StorageUnavailableError('A Hanzo location names its organization')
  }
  const api = designAPI(runtime.containerId, send)

  return {
    async testConnection() {
      try {
        await api.usage()
        return { ok: true, message: 'Connected to Hanzo.' }
      } catch (error) {
        return { ok: false, message: errorMessage(error) }
      }
    },

    async listDocuments() {
      // A file nothing was saved to yet has nothing to open.
      const files = (await api.list()).filter((file) => file.revision)
      return files.map((file) => ({
        id: file.id,
        name: file.name,
        kind: file.kind,
        updatedAt: new Date(file.updatedAt).toISOString(),
        metadataAuthoritative: true,
        revision: file.revision
      }))
    },

    async getDocument(id, onProgress, signal) {
      const content = await api.content(id)
      const response = await transfer(send, content.url, { signal })
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength !== content.size) throw new Error('The download ended early')
      onProgress?.({ transferredBytes: bytes.byteLength, totalBytes: content.size })
      return { bytes, revision: content.revision }
    },

    async putDocument(id, bytes, metadata, onProgress, options) {
      const name = fileName(metadata.name)
      const base = options?.baseRevision ?? ''
      // The file says whether it is a board, as its header does for Figma.
      if (!base) await api.create({ id, name, kind: figArchiveKind(bytes) ?? 'design' })
      const { upload, url, maxBytes } = await api.upload(id)
      if (bytes.byteLength > maxBytes) throw new Error('This file is too large for Hanzo')
      await transfer(send, url, { method: 'PUT', body: new Uint8Array(bytes) })
      onProgress?.({ transferredBytes: bytes.byteLength, totalBytes: bytes.byteLength })
      try {
        return { revision: (await api.save(id, { upload, base, name })).revision }
      } catch (error) {
        if (!answered(error, 409)) throw error
        throw new StorageRevisionConflictError((await api.get(id)).revision || null)
      }
    },

    async getThumbnail(id) {
      const content = await api.content(id)
      return extractFigThumbnailFromReader({
        size: content.size,
        async read(start, endExclusive) {
          const response = await transfer(send, content.url, {
            headers: { range: `bytes=${start}-${endExclusive - 1}` }
          })
          const bytes = new Uint8Array(await response.arrayBuffer())
          return response.status === 206 ? bytes : bytes.slice(start, endExclusive)
        }
      })
    },

    async deleteDocument(id) {
      // Already gone, deleted by someone else or by a try whose answer was lost, is deleted.
      await api.remove(id).catch((error: unknown) => {
        if (!answered(error, 404)) throw error
      })
    },

    async getDocumentMetadata(id) {
      try {
        const file = await api.get(id)
        return { name: file.name, updatedAt: new Date(file.updatedAt).toISOString() }
      } catch (error) {
        if (answered(error, 404)) return null
        throw error
      }
    },

    async getUsage() {
      const usage = await api.usage()
      return {
        bytesUsed: usage.bytes,
        objectCount: usage.revisions,
        documentCount: usage.files
      }
    }
  }
}
