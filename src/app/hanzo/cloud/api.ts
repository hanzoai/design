import * as v from 'valibot'

import { hanzoAccess } from './session'

const fileSchema = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.picklist(['design', 'board', 'slides']),
  revision: v.string(),
  size: v.number(),
  updatedAt: v.number()
})
export type DesignFile = v.InferOutput<typeof fileSchema>

const pageSchema = v.object({ files: v.array(fileSchema), next: v.optional(v.string()) })
const contentSchema = v.object({ revision: v.string(), url: v.string(), size: v.number() })
const uploadSchema = v.object({ upload: v.string(), url: v.string(), maxBytes: v.number() })
const usageSchema = v.object({ files: v.number(), revisions: v.number(), bytes: v.number() })

/** An answer from Hanzo that was not the one asked for. */
export class HanzoAPIError extends Error {
  override readonly name = 'HanzoAPIError'

  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

export type HanzoFetch = (input: string, init: RequestInit) => Promise<Response>

async function failure(response: Response): Promise<HanzoAPIError> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = v.safeParse(
    v.union([
      v.object({ error: v.object({ message: v.string() }) }),
      v.object({ message: v.string() }),
      v.object({ error: v.string() })
    ]),
    body
  )
  let message = `Hanzo answered ${response.status}`
  if (parsed.success) {
    const { output } = parsed
    if ('message' in output) message = output.message
    else message = typeof output.error === 'string' ? output.error : output.error.message
  }
  return new HanzoAPIError(response.status, message)
}

/** `/v1/design` for one organization. */
export function designAPI(org: string, request: HanzoFetch = (input, init) => fetch(input, init)) {
  async function send(method: string, path: string, body?: object): Promise<Response> {
    const { api, token } = await hanzoAccess()
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      'x-org-id': org
    }
    if (body) headers['content-type'] = 'application/json'
    const response = await request(`${api}/v1/design${path}`, {
      method,
      headers,
      redirect: 'error',
      body: body ? JSON.stringify(body) : undefined
    })
    if (!response.ok) throw await failure(response)
    return response
  }
  const at = (id: string) => `/files/${encodeURIComponent(id)}`

  return {
    async list(): Promise<DesignFile[]> {
      const files: DesignFile[] = []
      let cursor = ''
      do {
        const query = new URLSearchParams({ limit: '200' })
        if (cursor) query.set('cursor', cursor)
        const page = v.parse(pageSchema, await (await send('GET', `/files?${query}`)).json())
        for (const file of page.files) files.push(file)
        cursor = page.next ?? ''
      } while (cursor)
      return files
    },
    async get(id: string): Promise<DesignFile> {
      return v.parse(fileSchema, await (await send('GET', at(id))).json())
    },
    async create(file: Pick<DesignFile, 'id' | 'name' | 'kind'>): Promise<DesignFile> {
      return v.parse(fileSchema, await (await send('POST', '/files', file)).json())
    },
    async remove(id: string): Promise<void> {
      await send('DELETE', at(id))
    },
    async content(id: string) {
      return v.parse(contentSchema, await (await send('GET', `${at(id)}/content`)).json())
    },
    async upload(id: string) {
      return v.parse(uploadSchema, await (await send('POST', `${at(id)}/uploads`, {})).json())
    },
    async save(
      id: string,
      revision: { upload: string; base: string; name: string }
    ): Promise<DesignFile> {
      return v.parse(fileSchema, await (await send('POST', `${at(id)}/revisions`, revision)).json())
    },
    async usage() {
      return v.parse(usageSchema, await (await send('GET', '/usage')).json())
    }
  }
}
