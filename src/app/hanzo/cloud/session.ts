import { IAM } from '@hanzo/iam/browser'
import { claimsOf, resolveIdentity, superAdmin } from '@hanzo/iam/identity'
import { computed, shallowRef } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'
import { isRecord } from '@open-pencil/std/records'

import { StorageUnavailableError } from '@/app/integrations/storage/errors'

const HANZO_API = 'https://api.hanzo.ai'
const HANZO_ISSUER = 'https://hanzo.ai'
const HANZO_CLIENT_ID = 'hanzo-design'
/** Where Hanzo returns a sign-in to. */
const HANZO_CALLBACK_PATH = '/auth/callback'

/** The host application this editor is embedded in, and the session it lends. */
type HostSession = { token: string | null; api: string }

/** An organization the signed-in person works in. */
export type HanzoOrg = { id: string; role: 'editor' | 'admin' }

const host = shallowRef<HostSession | null>(null)
/** The access token of this site's own sign-in, as last read from the SDK. */
const own = shallowRef<string | null>(null)

/** The access token of this site's own sign-in, for what follows it. */
export const hanzoOwnToken = computed(() => own.value)

/** Another page shows this editor, and its session is that page's to lend. */
export function hanzoHosted(): boolean {
  return host.value !== null || (IS_BROWSER && window.parent !== window)
}

let client: IAM | null = null
function iam(): IAM {
  client ??= new IAM({
    serverUrl: HANZO_ISSUER,
    clientId: HANZO_CLIENT_ID,
    redirectUri: new URL(HANZO_CALLBACK_PATH, window.location.origin).href
  })
  return client
}

/** A developer's own machine, trusted by a development build and by no other. */
export function isDevLoopback(url: URL): boolean {
  return (
    Boolean(import.meta.env.DEV) &&
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  )
}

/**
 * The API a host may direct the editor's files and AI to: `api.hanzo.ai` exactly. Customers
 * publish their own sites on Hanzo subdomains, so no other host is trusted; one that could name
 * any other server would be sent the person's token and unsaved work.
 */
export function trustedAPI(candidate: string | undefined): string {
  const url = candidate ? URL.parse(candidate) : null
  if (!url) return HANZO_API
  const hanzo =
    url.protocol === 'https:' &&
    url.hostname === 'api.hanzo.ai' &&
    !url.port &&
    !url.username &&
    !url.password
  return hanzo || isDevLoopback(url) ? url.origin : HANZO_API
}

/**
 * Uses the session of the application the editor is embedded in, and only that one: this site's
 * own sign-in never mixes with a host's. `null` ends it.
 */
export function useHostSession(session: { token?: string; apiBase?: string } | null): void {
  host.value = session && {
    token: session.token?.trim() || null,
    api: trustedAPI(session.apiBase)
  }
}

/** The brands' account directories, where accounts live and nobody works. */
const DIRECTORIES = new Set(['hanzo-id', 'lux-id', 'zoo-id', 'pars-id'])

/**
 * The organizations a token opens, each once, home first. The API decides each request itself;
 * this decides only what Home offers.
 */
export function orgsOf(token: string | null): HanzoOrg[] {
  const claims = claimsOf(token)
  const listed: unknown[] = Array.isArray(claims.orgs) ? claims.orgs : []
  const found = new Map<string, HanzoOrg>()
  for (const entry of listed) {
    if (!isRecord(entry) || typeof entry.org !== 'string' || !entry.org) continue
    const id = entry.org
    if (found.has(id) || DIRECTORIES.has(id) || (id === 'admin' && !superAdmin(claims))) continue
    const role = typeof entry.role === 'string' ? entry.role.toLowerCase() : ''
    found.set(id, { id, role: role === 'owner' || role === 'admin' ? 'admin' : 'editor' })
  }
  return [...found.values()]
}

const token = computed(() => (host.value ? host.value.token : own.value))

export const hanzoSignedIn = computed(() => token.value !== null)
export const hanzoOrgs = computed(() => orgsOf(token.value))
export const hanzoAccount = computed(() => {
  if (!token.value) return null
  const claims = claimsOf(token.value)
  const identity = resolveIdentity(null, claims)
  return {
    id: typeof claims.sub === 'string' ? claims.sub : '',
    name: identity?.name ?? '',
    email: identity?.email ?? '',
    image: identity?.avatarUrl ?? null,
    host: new URL(HANZO_ISSUER).host
  }
})

/** Reads this site's own session again, renewing it when it is about to end. */
export async function refreshHanzoSession(): Promise<void> {
  if (!IS_BROWSER || hanzoHosted()) return
  own.value = await iam().getValidAccessToken()
}

/** The API and a token good for a request now, or a `StorageUnavailableError` when signed out. */
export async function hanzoAccess(): Promise<{ api: string; token: string }> {
  await refreshHanzoSession()
  const current = token.value
  if (!current) throw new StorageUnavailableError('Sign in to Hanzo to sync')
  return { api: host.value?.api ?? HANZO_API, token: current }
}

/**
 * Signs in to Hanzo in a window of its own, so the documents open here stay open. An embedded
 * editor is signed in by its host and never asks.
 */
export async function signInToHanzo(): Promise<void> {
  if (hanzoHosted()) return
  await iam().signinPopup()
  await refreshHanzoSession()
}

export async function signOutOfHanzo(): Promise<void> {
  if (hanzoHosted()) return
  own.value = null
  await iam().logout()
}

/** Finishes a sign-in that returned to this site; true when its window was only for that. */
export async function finishHanzoSignIn(): Promise<boolean> {
  const { completePopupSignin } = await import('@hanzo/iam/browser')
  if (completePopupSignin()) return true
  await iam().handleCallback()
  return false
}

export function resetHanzoSessionForTests(value: string | null = null): void {
  host.value = null
  own.value = value
}
