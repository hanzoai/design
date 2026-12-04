import { ref } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { showChatPanel } from '@/app/ai/chat/panel'
import { refreshAIProviderStatus } from '@/app/ai/chat/storage'
import {
  aiModelSettings,
  DEFAULT_MAX_OUTPUT_TOKENS,
  setModelConnectionAPIKey,
  type AIModelConnection,
  type AIModelProfile,
  type AIModelProfileId
} from '@/app/ai/models'
import { updateAISetupState } from '@/app/settings/preferences/store'
import { setAppTheme } from '@/app/shell/theme'
import { emitStorageWorkspaceEvent } from '@/app/storage/workspace/events'

export const HANZO_DESIGN_BRIDGE_VERSION = '1.0' as const

export interface HanzoSession {
  readonly token: string
  readonly apiBase: string
  readonly org: string
}

export const hanzoSession = ref<HanzoSession | null>(null)

export function getHanzoSession(): HanzoSession | null {
  return hanzoSession.value
}

export function hasHanzoStorageSession(): boolean {
  return Boolean(hanzoSession.value?.token)
}
export const DEFAULT_HANZO_API_BASE = 'https://api.hanzo.ai'
export const DEFAULT_HANZO_AI_MODEL = 'enso'

export const HANZO_CONNECTION_ID = 'connection-hanzo-ai'
export const HANZO_MODEL_ID: AIModelProfileId = 'model-hanzo-ai'

export type HanzoHostTheme = 'dark' | 'light'

export interface HanzoDesignInitMessage {
  readonly type: 'hanzo:design:init'
  readonly token?: string
  readonly apiBase?: string
  readonly org?: string
  readonly theme?: HanzoHostTheme
  readonly model?: string
}

export interface HanzoDesignThemeMessage {
  readonly type: 'hanzo:design:theme'
  readonly theme: HanzoHostTheme
}

export interface HanzoDesignPromptMessage {
  readonly type: 'hanzo:design:prompt'
  readonly prompt: string
}

export type HanzoDesignCommand =
  | 'new'
  | 'open'
  | 'recent'
  | 'storage'
  | 'storage-settings'
  | 'tab-select'
  | 'tab-close'

export interface HanzoDesignTabInfo {
  readonly id: string
  readonly name: string
  readonly active: boolean
  readonly dirty?: boolean
}

export interface HanzoDesignCommandMessage {
  readonly type: 'hanzo:design:command'
  readonly command: HanzoDesignCommand
  readonly tabId?: string
}

export interface HanzoHostCommandRequest {
  readonly id: string
  readonly command: HanzoDesignCommand
  readonly tabId?: string
}

export type HanzoDesignIncomingMessage =
  | HanzoDesignInitMessage
  | HanzoDesignThemeMessage
  | HanzoDesignPromptMessage
  | HanzoDesignCommandMessage

export interface HanzoDesignReadyMessage {
  readonly type: 'hanzo:design:ready'
  readonly version: typeof HANZO_DESIGN_BRIDGE_VERSION
}

export interface HanzoA2UIExportPayload {
  readonly payload: string
  readonly title?: string
}

export interface HanzoDesignExportA2UIMessage {
  readonly type: 'hanzo:design:export-a2ui'
  readonly payload: string
  readonly title?: string
}

export interface HanzoHostPromptRequest {
  readonly id: string
  readonly prompt: string
}

export interface HanzoBridgeParentTarget {
  postMessage(message: unknown, targetOrigin: string): void
}

export interface HanzoBridgeWindow {
  readonly location: { readonly search: string }
  readonly parent: HanzoBridgeParentTarget
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

const EXACT_ALLOWED_ORIGINS = new Set([
  'https://hanzo.app',
  'https://app.hanzo.ai',
  'https://hanzo.ai'
])

/** Reactive flag set when running embedded inside hanzo.app or another allowed host iframe. */
export const hanzoEmbedActive = ref(typeof window !== 'undefined' ? isHanzoEmbed(window) : false)

/** Latest prompt handed off by hanzo.app via `hanzo:design:prompt`, consumed by ChatPanel. */
export const pendingHanzoPrompt = ref<HanzoHostPromptRequest | null>(null)

/** Latest sidebar command sent by hanzo.app via `hanzo:design:command`, consumed by WorkspaceView. */
export const pendingHanzoCommand = ref<HanzoHostCommandRequest | null>(null)

export function consumePendingHanzoCommand(): HanzoHostCommandRequest | null {
  const current = pendingHanzoCommand.value
  if (!current) return null
  pendingHanzoCommand.value = null
  return current
}

let verifiedHostOrigin: string | null = null

export function consumePendingHanzoPrompt(): HanzoHostPromptRequest | null {
  const current = pendingHanzoPrompt.value
  if (!current) return null
  pendingHanzoPrompt.value = null
  return current
}

/**
 * Validates that a `MessageEvent.origin` belongs to an authorized Hanzo host:
 * `https://hanzo.app`, `https://app.hanzo.ai`, `https://hanzo.ai`, `https://*.hanzo.app`,
 * `http://localhost:*`, or `http://127.0.0.1:*`.
 */
export function isAllowedHanzoHostOrigin(origin: string): boolean {
  if (!origin || origin === 'null') return false
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.origin !== origin || parsed.username || parsed.password) return false
  if (EXACT_ALLOWED_ORIGINS.has(parsed.origin)) return true
  if (
    parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.hostname.endsWith('.hanzo.app') &&
    parsed.hostname.length > '.hanzo.app'.length &&
    !parsed.hostname.startsWith('.')
  ) {
    return true
  }
  if (
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return true
  }
  return false
}

/** Detects embedded host mode via `?embed=hanzo` or iframe parenting (`window.parent !== window`). */
export function isHanzoEmbed(
  win: Pick<HanzoBridgeWindow, 'location' | 'parent'> | undefined = IS_BROWSER ? window : undefined
): boolean {
  if (!win) return false
  if (win.location.search) {
    const params = new URLSearchParams(win.location.search)
    if (params.get('embed') === 'hanzo') return true
  }
  try {
    return (win.parent as unknown) !== (win as unknown)
  } catch {
    return true
  }
}

/** Normalizes a Hanzo API base URL to its canonical `/v1` OpenAI-compatible endpoint. */
export function normalizeHanzoAPIBase(apiBase?: string): string {
  const candidate = apiBase?.trim() || DEFAULT_HANZO_API_BASE
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return `${DEFAULT_HANZO_API_BASE}/v1`
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '')
    const path = cleanPath.endsWith('/v1') ? cleanPath : `${cleanPath}/v1`
    return `${parsed.origin}${path}`
  } catch {
    return `${DEFAULT_HANZO_API_BASE}/v1`
  }
}

function isHostTheme(value: unknown): value is HanzoHostTheme {
  return value === 'dark' || value === 'light'
}

interface RawHanzoBridgeMessage {
  readonly type?: unknown
  readonly theme?: unknown
  readonly prompt?: unknown
  readonly command?: unknown
  readonly tabId?: unknown
  readonly token?: unknown
  readonly apiBase?: unknown
  readonly org?: unknown
  readonly model?: unknown
}

function isRawBridgeMessage(data: unknown): data is RawHanzoBridgeMessage {
  return typeof data === 'object' && data !== null && 'type' in data
}

export function parseHanzoHostMessage(data: unknown): HanzoDesignIncomingMessage | null {
  if (!isRawBridgeMessage(data)) return null
  if (data.type === 'hanzo:design:theme') {
    return isHostTheme(data.theme) ? { type: 'hanzo:design:theme', theme: data.theme } : null
  }
  if (data.type === 'hanzo:design:command') {
    const cmd = data.command
    if (
      cmd === 'new' ||
      cmd === 'open' ||
      cmd === 'recent' ||
      cmd === 'storage' ||
      cmd === 'storage-settings' ||
      cmd === 'tab-select' ||
      cmd === 'tab-close'
    ) {
      return {
        type: 'hanzo:design:command',
        command: cmd,
        ...(typeof data.tabId === 'string' && data.tabId ? { tabId: data.tabId } : {})
      }
    }
    return null
  }
  if (data.type === 'hanzo:design:prompt') {
    if (typeof data.prompt !== 'string') return null
    const prompt = data.prompt.trim()
    return prompt.length > 0 ? { type: 'hanzo:design:prompt', prompt } : null
  }
  if (data.type === 'hanzo:design:init') {
    return {
      type: 'hanzo:design:init',
      token: typeof data.token === 'string' ? data.token : undefined,
      apiBase: typeof data.apiBase === 'string' ? data.apiBase : undefined,
      org: typeof data.org === 'string' ? data.org : undefined,
      theme: isHostTheme(data.theme) ? data.theme : undefined,
      model: typeof data.model === 'string' ? data.model : undefined
    }
  }
  return null
}

/** Syncs editor theme and root `dark`/`light` classes + `color-scheme` immediately. */
export function syncHanzoHostTheme(theme: HanzoHostTheme): void {
  setAppTheme(theme)
  if (!IS_BROWSER || !('document' in globalThis)) return
  const root = document.documentElement
  root.dataset.theme = theme
  root.classList.toggle('dark', theme === 'dark')
  root.classList.toggle('light', theme === 'light')
  root.style.colorScheme = theme
}

export interface HanzoAIProviderConfig {
  readonly token?: string
  readonly apiBase?: string
  readonly org?: string
  readonly model?: string
}

/**
 * Configures the editor's AI chat provider to Hanzo AI (`/v1` OpenAI-compatible endpoint)
 * so signed-in hanzo.app users can prompt AI with zero manual API key setup.
 */
export async function configureHanzoAIProvider(
  config: HanzoAIProviderConfig,
  setAPIKey: (connectionId: string, token: string) => Promise<void> = setModelConnectionAPIKey
): Promise<{ connectionId: string; modelId: AIModelProfileId; baseURL: string; model: string }> {
  const baseURL = normalizeHanzoAPIBase(config.apiBase)
  const model = config.model?.trim() || DEFAULT_HANZO_AI_MODEL
  const orgLabel = config.org?.trim()
  const displayName = orgLabel ? `Hanzo AI (${orgLabel})` : 'Hanzo AI'

  const connection: AIModelConnection = {
    id: HANZO_CONNECTION_ID,
    providerID: 'openai-compatible',
    customBaseURL: baseURL,
    customAPIType: 'completions',
    credentialProfileId: HANZO_CONNECTION_ID
  }
  const profile: AIModelProfile = {
    id: HANZO_MODEL_ID,
    name: displayName,
    connectionId: HANZO_CONNECTION_ID,
    modelID: model,
    customModelID: model,
    maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
    thinkingLevel: 'default',
    capabilities: ['tools', 'vision']
  }

  const current = aiModelSettings.value
  const connections = [
    ...current.connections.filter((item) => item.id !== HANZO_CONNECTION_ID),
    connection
  ]
  const models = [...current.models.filter((item) => item.id !== HANZO_MODEL_ID), profile]
  aiModelSettings.value = {
    version: 1,
    connections,
    models,
    assignments: {
      design: HANZO_MODEL_ID,
      review: 'design',
      fast: 'design',
      vision: 'design'
    }
  }

  if (config.token?.trim()) {
    await setAPIKey(HANZO_CONNECTION_ID, config.token.trim())
    await refreshAIProviderStatus()
    updateAISetupState('done')
  }

  return { connectionId: HANZO_CONNECTION_ID, modelId: HANZO_MODEL_ID, baseURL, model }
}

function referrerHostOrigin(): string | null {
  if (!IS_BROWSER || !('document' in globalThis) || !document.referrer) return null
  try {
    const origin = new URL(document.referrer).origin
    return isAllowedHanzoHostOrigin(origin) ? origin : null
  } catch {
    return null
  }
}

function targetOriginForHost(): string {
  return verifiedHostOrigin ?? referrerHostOrigin() ?? '*'
}

/**
 * Sends an A2UI 1.0 JSONL export payload back to the embedding `hanzo.app` host via
 * `hanzo:design:export-a2ui`. Returns `true` when posted to a parent window.
 */
export function postA2UIExportToHost(
  { payload, title }: HanzoA2UIExportPayload,
  parentWindow: HanzoBridgeParentTarget | null = IS_BROWSER && window.parent !== window
    ? window.parent
    : null
): boolean {
  if (!parentWindow) return false
  const message: HanzoDesignExportA2UIMessage = title
    ? { type: 'hanzo:design:export-a2ui', payload, title }
    : { type: 'hanzo:design:export-a2ui', payload }
  parentWindow.postMessage(message, targetOriginForHost())
  return true
}

export function postDesignTabsToHost(
  tabs: readonly HanzoDesignTabInfo[],
  parentWindow: HanzoBridgeParentTarget | null = IS_BROWSER && window.parent !== window
    ? window.parent
    : null
): boolean {
  if (!parentWindow) return false
  parentWindow.postMessage({ type: 'hanzo:design:tabs', tabs }, targetOriginForHost())
  return true
}

export function postDesignStateToHost(
  location: 'recent' | 'storage' | 'canvas',
  parentWindow: HanzoBridgeParentTarget | null = IS_BROWSER && window.parent !== window
    ? window.parent
    : null
): boolean {
  if (!parentWindow) return false
  parentWindow.postMessage({ type: 'hanzo:design:state', location }, targetOriginForHost())
  return true
}

export interface HanzoBridgeRuntime {
  readonly win?: HanzoBridgeWindow
  readonly syncTheme?: (theme: HanzoHostTheme) => void
  readonly configureAI?: (config: HanzoAIProviderConfig) => Promise<unknown>
  readonly openChat?: () => void
  readonly onPrompt?: (prompt: string) => void
}

/**
 * Starts the `hanzo:design:*` postMessage bridge. In embed mode, posts `hanzo:design:ready`
 * to `window.parent` and handles `init`, `theme`, and `prompt` messages from allowed origins.
 * Returns a cleanup function.
 */
export function startHanzoHostBridge(runtime: HanzoBridgeRuntime = {}): () => void {
  const win: HanzoBridgeWindow | undefined = runtime.win ?? (IS_BROWSER ? window : undefined)
  if (!win) return () => undefined

  const embedded = isHanzoEmbed(win)
  hanzoEmbedActive.value = embedded
  const syncTheme = runtime.syncTheme ?? syncHanzoHostTheme
  const configureAI = runtime.configureAI ?? configureHanzoAIProvider
  const openChat = runtime.openChat ?? showChatPanel
  const onPrompt =
    runtime.onPrompt ??
    ((prompt: string) => {
      openChat()
      pendingHanzoPrompt.value = { id: crypto.randomUUID(), prompt }
    })

  const onMessage = (event: MessageEvent) => {
    if (!isAllowedHanzoHostOrigin(event.origin)) return
    const message = parseHanzoHostMessage(event.data)
    if (!message) return
    verifiedHostOrigin = event.origin

    if (message.type === 'hanzo:design:theme') {
      syncTheme(message.theme)
      return
    }
    if (message.type === 'hanzo:design:init') {
      if (message.theme) syncTheme(message.theme)
      if (message.token?.trim()) {
        hanzoSession.value = {
          token: message.token.trim(),
          apiBase: (message.apiBase?.trim() || DEFAULT_HANZO_API_BASE).replace(/\/+$/, ''),
          org: message.org?.trim() || ''
        }
        emitStorageWorkspaceEvent({ providerId: 's3-compatible', kind: 'changed' })
      }
      void configureAI({
        token: message.token,
        apiBase: message.apiBase,
        org: message.org,
        model: message.model
      })
      return
    }
    if (message.type === 'hanzo:design:command') {
      pendingHanzoCommand.value = {
        id: crypto.randomUUID(),
        command: message.command,
        ...(message.tabId ? { tabId: message.tabId } : {})
      }
      return
    }
    onPrompt(message.prompt)
  }

  win.addEventListener('message', onMessage)

  if (embedded) {
    try {
      const ready: HanzoDesignReadyMessage = {
        type: 'hanzo:design:ready',
        version: HANZO_DESIGN_BRIDGE_VERSION
      }
      win.parent.postMessage(ready, targetOriginForHost())
    } catch (error) {
      console.warn('[Hanzo Design Bridge] Failed to post ready message to host', error)
    }
  }

  return () => {
    win.removeEventListener('message', onMessage)
    verifiedHostOrigin = null
    hanzoEmbedActive.value = false
  }
}
