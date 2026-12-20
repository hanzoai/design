import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { encode } from 'js-base64'

import { createHanzoStorageAdapter } from '@/app/hanzo/cloud/adapter'
import type { HanzoFetch } from '@/app/hanzo/cloud/api'
import {
  hanzoOrgs,
  orgsOf,
  resetHanzoSessionForTests,
  trustedAPI,
  useHostSession
} from '@/app/hanzo/cloud/session'
import {
  StorageRevisionConflictError,
  StorageUnavailableError
} from '@/app/integrations/storage/errors'

function tokenFor(claims: object): string {
  const part = (value: object) => encode(JSON.stringify(value), true)
  return `${part({ alg: 'none' })}.${part(claims)}.x`
}

type Stored = { id: string; name: string; kind: string; revision: string; bytes: Uint8Array }

/** `/v1/design` and its object store, as their contract describes them, in memory. */
function createServer() {
  const orgs = new Map<string, Map<string, Stored>>()
  const uploads = new Map<string, Uint8Array>()
  const requests: { url: string; init: RequestInit }[] = []
  let revisions = 0
  const view = (file: Stored) => ({
    id: file.id,
    name: file.name,
    kind: file.kind,
    revision: file.revision,
    size: file.bytes.byteLength,
    updatedAt: 1
  })
  /** The object store: what an upload's link takes, and what a file's link gives back. */
  async function objects(url: URL, init: RequestInit): Promise<Response> {
    if (init.method === 'PUT') {
      uploads.set(url.pathname, new Uint8Array(await new Response(init.body).arrayBuffer()))
      return new Response(null)
    }
    const [, org = '', id = ''] = url.pathname.split('/')
    return new Response(new Uint8Array(orgs.get(org)?.get(id)?.bytes ?? []))
  }
  function collection(files: Map<string, Stored>, method: string, body: Record<string, string>) {
    if (method !== 'POST') return Response.json({ files: [...files.values()].map(view) })
    const { id = '', name = '', kind = '' } = body
    const created = files.get(id) ?? { id, name, kind, revision: '', bytes: new Uint8Array() }
    files.set(id, created)
    return Response.json(view(created), { status: 201 })
  }
  function commit(file: Stored, { base = '', upload = '', name = file.name }) {
    if (base !== file.revision) {
      return Response.json({ message: 'saved by someone else' }, { status: 409 })
    }
    file.revision = upload
    file.name = name
    file.bytes = uploads.get(`/${upload}`) ?? new Uint8Array()
    return Response.json(view(file), { status: 201 })
  }
  function sign(org: string, file: Stored, part: string) {
    if (part === 'uploads') {
      const upload = `rev_${++revisions}`
      return Response.json({ upload, url: `https://objects.test/${upload}`, maxBytes: 1000 })
    }
    const url = `https://objects.test/${org}/${file.id}`
    return Response.json({ revision: file.revision, url, size: file.bytes.byteLength })
  }
  const send: HanzoFetch = async (input, init) => {
    requests.push({ url: input, init })
    const url = new URL(input)
    if (url.host === 'objects.test') return objects(url, init)
    const org = new Headers(init.headers).get('x-org-id') ?? ''
    const files = orgs.get(org) ?? new Map<string, Stored>()
    orgs.set(org, files)
    const method = init.method ?? 'GET'
    const body: Record<string, string> = init.body ? JSON.parse(String(init.body)) : {}
    const [, , , , id = '', part = ''] = url.pathname.split('/')
    if (!id) return collection(files, method, body)
    const file = files.get(id)
    if (!file) return Response.json({ message: 'design file not found' }, { status: 404 })
    if (part === 'revisions') return commit(file, body)
    if (part) return sign(org, file, part)
    if (method === 'DELETE') {
      files.delete(id)
      return new Response(null, { status: 204 })
    }
    return Response.json(view(file))
  }
  return { send, requests }
}

const metadata = { name: 'Landing', updatedAt: '2026-01-01T00:00:00.000Z' }
const bytes = (text: string) => new TextEncoder().encode(text)

describe('files on Hanzo', () => {
  let server: ReturnType<typeof createServer>
  const adapter = (org = 'acme') =>
    createHanzoStorageAdapter(
      {
        preferences: {},
        resolveCredential: () => Promise.resolve(null),
        profileId: 'hanzo',
        containerId: org
      },
      server.send
    )

  beforeEach(() => {
    server = createServer()
    useHostSession({ token: tokenFor({ sub: 'u', orgs: [{ org: 'acme', role: 'member' }] }) })
  })
  afterEach(() => resetHanzoSessionForTests())

  test('saves, lists, and opens a file', async () => {
    const { revision } = await adapter().putDocument('file-0001', bytes('one'), metadata)
    expect(await adapter().listDocuments()).toMatchObject([
      { id: 'file-0001', name: 'Landing', kind: 'design', revision }
    ])
    const opened = await adapter().getDocument('file-0001')
    expect(opened).toEqual({ bytes: bytes('one'), revision })
  })

  test('refuses to overwrite a save it has not seen', async () => {
    const first = await adapter().putDocument('file-0001', bytes('one'), metadata)
    const second = await adapter().putDocument('file-0001', bytes('two'), metadata, undefined, {
      baseRevision: first.revision
    })
    const stale = adapter().putDocument('file-0001', bytes('mine'), metadata, undefined, {
      baseRevision: first.revision
    })
    expect(stale).rejects.toBeInstanceOf(StorageRevisionConflictError)
    await stale.catch((error: StorageRevisionConflictError) =>
      expect(error.currentRevision).toBe(second.revision)
    )
    expect((await adapter().getDocument('file-0001')).bytes).toEqual(bytes('two'))
  })

  test('keeps each organization’s files apart', async () => {
    await adapter('acme').putDocument('file-0001', bytes('one'), metadata)
    expect(await adapter('globex').listDocuments()).toEqual([])
  })

  test('never sends the session to the object store', async () => {
    await adapter().putDocument('file-0001', bytes('one'), metadata)
    await adapter().getDocument('file-0001')
    const transfers = server.requests.filter(({ url }) => url.startsWith('https://objects.test'))
    expect(transfers).toHaveLength(2)
    for (const { init } of transfers) {
      expect(new Headers(init.headers).has('authorization')).toBe(false)
    }
  })

  test('sends the session only to api.hanzo.ai and never follows a redirect', async () => {
    useHostSession({
      token: tokenFor({ sub: 'u', orgs: [{ org: 'acme', role: 'member' }] }),
      apiBase: 'https://tenant.hanzo.app'
    })
    await adapter().listDocuments()
    const calls = server.requests.filter(({ init }) =>
      new Headers(init.headers).has('authorization')
    )
    expect(calls.length).toBeGreaterThan(0)
    for (const { url, init } of calls) {
      expect(new URL(url).origin).toBe('https://api.hanzo.ai')
      expect(init.redirect).toBe('error')
    }
  })

  test('treats a file already gone as deleted', async () => {
    await adapter().deleteDocument('file-0001')
    expect(await adapter().getDocumentMetadata('file-0001')).toBeNull()
  })

  test('waits for a sign-in instead of failing the save', async () => {
    useHostSession({})
    expect(adapter().putDocument('file-0001', bytes('one'), metadata)).rejects.toBeInstanceOf(
      StorageUnavailableError
    )
    expect(server.requests).toHaveLength(0)
  })
})

describe('the Hanzo session', () => {
  afterEach(() => resetHanzoSessionForTests())

  test('an embedded editor uses only what its host lends', () => {
    resetHanzoSessionForTests(tokenFor({ sub: 'me', orgs: [{ org: 'mine', role: 'owner' }] }))
    expect(hanzoOrgs.value).toEqual([{ id: 'mine', role: 'admin' }])
    useHostSession({})
    expect(hanzoOrgs.value).toEqual([])
  })

  test('offers the organizations a token opens', () => {
    const orgs = [
      { org: 'hanzo-id', role: 'member' },
      { org: 'acme', role: 'owner' },
      { org: 'acme', role: 'member' },
      { org: 'globex', role: 'member' },
      { org: 'admin', role: 'member' }
    ]
    expect(orgsOf(tokenFor({ orgs }))).toEqual([
      { id: 'acme', role: 'admin' },
      { id: 'globex', role: 'editor' }
    ])
    expect(orgsOf(null)).toEqual([])
  })

  test.each([
    [undefined, 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai', 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai/v1', 'https://api.hanzo.ai'],
    ['https://API.HANZO.AI:443/v1', 'https://api.hanzo.ai'],
    ['http://localhost:8000', 'https://api.hanzo.ai'],
    ['http://127.0.0.1:8000', 'https://api.hanzo.ai'],
    ['https://evil.example', 'https://api.hanzo.ai'],
    ['https://nothanzo.ai', 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai.evil.example', 'https://api.hanzo.ai'],
    ['https://evil.hanzo.ai', 'https://api.hanzo.ai'],
    ['https://tenant.hanzo.app', 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai@evil.example', 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai:8443', 'https://api.hanzo.ai'],
    ['https://user:pass@api.hanzo.ai', 'https://api.hanzo.ai'],
    ['https://api.hanzo.ai.', 'https://api.hanzo.ai'],
    ['http://api.hanzo.ai', 'https://api.hanzo.ai'],
    ['nonsense', 'https://api.hanzo.ai']
  ])('sends files to %s only through %s', (candidate, api) => {
    expect(trustedAPI(candidate)).toBe(api)
  })

  test('a development build also trusts the developer own machine', () => {
    const development = process.env.DEV
    try {
      process.env.DEV = '1'
      expect(trustedAPI('http://localhost:8000')).toBe('http://localhost:8000')
      expect(trustedAPI('http://127.0.0.1:8000/v1')).toBe('http://127.0.0.1:8000')
      expect(trustedAPI('https://localhost:8000')).toBe('https://api.hanzo.ai')
      expect(trustedAPI('http://localhost.evil.example')).toBe('https://api.hanzo.ai')
    } finally {
      if (development === undefined) delete process.env.DEV
      else process.env.DEV = development
    }
  })
})
