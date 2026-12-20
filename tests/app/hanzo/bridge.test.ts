import { describe, expect, test } from 'bun:test'

import { aiModelSettings } from '@/app/ai/models'
import {
  configureHanzoAIProvider,
  DEFAULT_HANZO_AI_MODEL,
  HANZO_CONNECTION_ID,
  HANZO_DESIGN_BRIDGE_VERSION,
  HANZO_MODEL_ID,
  isAllowedHanzoHostOrigin,
  isHanzoEmbed,
  normalizeHanzoAPIBase,
  postA2UIExportToHost,
  startHanzoHostBridge,
  type HanzoBridgeParentTarget,
  type HanzoBridgeWindow,
  type HanzoHostTheme
} from '@/app/hanzo/bridge'

function createFakeWindow(search = '?embed=hanzo', sameParent = false) {
  const listeners = new Set<(event: MessageEvent) => void>()
  const posted: Array<{ message: unknown; targetOrigin: string }> = []
  const parent: HanzoBridgeParentTarget = {
    postMessage(message: unknown, targetOrigin: string) {
      posted.push({ message, targetOrigin })
    }
  }
  const win: HanzoBridgeWindow & { parent: HanzoBridgeParentTarget } = {
    location: { search },
    parent,
    addEventListener(type, listener) {
      if (type === 'message') listeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type === 'message') listeners.delete(listener)
    }
  }
  if (sameParent) {
    const selfWin: HanzoBridgeWindow & HanzoBridgeParentTarget = {
      location: { search },
      parent,
      postMessage(message: unknown, targetOrigin: string) {
        posted.push({ message, targetOrigin })
      },
      addEventListener: win.addEventListener,
      removeEventListener: win.removeEventListener
    }
    ;(selfWin as { parent: HanzoBridgeParentTarget }).parent = selfWin
    return {
      win: selfWin,
      parent: selfWin,
      posted,
      dispatch: (origin: string, data: unknown) => {
        const event = { origin, data } as MessageEvent
        for (const listener of listeners) listener(event)
      },
      listenerCount: () => listeners.size
    }
  }
  const dispatch = (origin: string, data: unknown) => {
    const event = { origin, data } as MessageEvent
    for (const listener of listeners) listener(event)
  }
  return { win, parent, posted, dispatch, listenerCount: () => listeners.size }
}

describe('hanzo host bridge origin validation', () => {
  test.each([
    'https://hanzo.app',
    'https://app.hanzo.ai',
    'https://hanzo.ai',
    'https://hanzo.team',
    'tauri://localhost',
    'http://tauri.localhost'
  ])('allows authorized host origin %s', (origin) => {
    expect(isAllowedHanzoHostOrigin(origin)).toBe(true)
  })

  test.each([
    'http://localhost:3000',
    'http://localhost',
    'http://127.0.0.1:5173',
    'http://127.0.0.1'
  ])('allows loopback origin %s in a development build only', (origin) => {
    const development = process.env.DEV
    try {
      process.env.DEV = '1'
      expect(isAllowedHanzoHostOrigin(origin)).toBe(true)
      delete process.env.DEV
      expect(isAllowedHanzoHostOrigin(origin)).toBe(false)
    } finally {
      if (development === undefined) delete process.env.DEV
      else process.env.DEV = development
    }
  })

  test.each([
    '',
    'null',
    'http://hanzo.app',
    'https://customer-site.hanzo.app',
    'https://evil-hanzo.app',
    'https://hanzo.app.evil.com',
    'https://hanzo.app:8443',
    'https://openpencil.dev',
    'https://user:pass@hanzo.app',
    'data:text/html,alert(1)',
    'https://hanzo.app/path',
    'https://localhost',
    'http://localhost:3000',
    'http://127.0.0.1:5173'
  ])('rejects untrusted or malformed origin %s', (origin) => {
    expect(isAllowedHanzoHostOrigin(origin)).toBe(false)
  })
})

describe('hanzo embed detection & API base normalization', () => {
  test('detects ?embed=hanzo query param and iframe parent', () => {
    const queryEmbed = createFakeWindow('?embed=hanzo', true)
    expect(isHanzoEmbed(queryEmbed.win)).toBe(true)

    const iframeEmbed = createFakeWindow('', false)
    expect(isHanzoEmbed(iframeEmbed.win)).toBe(true)

    const standalone = createFakeWindow('', true)
    expect(isHanzoEmbed(standalone.win)).toBe(false)
  })

  test('normalizes Hanzo API base URLs to /v1 without duplicating suffixes', () => {
    expect(normalizeHanzoAPIBase()).toBe('https://api.hanzo.ai/v1')
    expect(normalizeHanzoAPIBase('https://api.hanzo.ai/')).toBe('https://api.hanzo.ai/v1')
    expect(normalizeHanzoAPIBase('https://api.hanzo.ai/v1/')).toBe('https://api.hanzo.ai/v1')
    expect(normalizeHanzoAPIBase('http://localhost:8080/proxy')).toBe(
      'http://localhost:8080/proxy/v1'
    )
    expect(normalizeHanzoAPIBase('ftp://hanzo.app')).toBe('https://api.hanzo.ai/v1')
  })
})

describe('hanzo host bridge lifecycle, theme, AI provider & A2UI export', () => {
  test('posts ready on boot, ignores untrusted origins, and handles init/theme/prompt/export', async () => {
    const fake = createFakeWindow('?embed=hanzo', false)
    const themes: HanzoHostTheme[] = []
    const configured: unknown[] = []
    const prompts: string[] = []
    const commands: [string, string | undefined][] = []

    const stop = startHanzoHostBridge({
      win: fake.win,
      syncTheme: (theme) => themes.push(theme),
      configureAI: async (config) => {
        configured.push(config)
      },
      onPrompt: (prompt) => prompts.push(prompt),
      onCommand: (command, org) => commands.push([command, org])
    })

    expect(fake.posted).toEqual([
      {
        message: { type: 'hanzo:design:ready', version: HANZO_DESIGN_BRIDGE_VERSION },
        targetOrigin: '*'
      }
    ])

    // Untrusted origin is ignored.
    fake.dispatch('https://evil.example', { type: 'hanzo:design:theme', theme: 'light' })
    fake.dispatch('https://evil.example', { type: 'hanzo:design:prompt', prompt: 'Drop tables' })
    expect(themes).toEqual([])
    expect(prompts).toEqual([])

    // Trusted init syncs theme and configures Hanzo AI.
    fake.dispatch('https://hanzo.app', {
      type: 'hanzo:design:init',
      token: 'hz_test_token',
      apiBase: 'https://api.hanzo.ai',
      org: 'hanzo',
      theme: 'light',
      model: 'zen-max'
    })
    expect(themes).toEqual(['light'])
    expect(configured).toEqual([
      {
        token: 'hz_test_token',
        apiBase: 'https://api.hanzo.ai',
        org: 'hanzo',
        model: 'zen-max'
      }
    ])

    // Subsequent theme and prompt messages work.
    fake.dispatch('https://hanzo.app', { type: 'hanzo:design:theme', theme: 'dark' })
    fake.dispatch('https://hanzo.app', {
      type: 'hanzo:design:prompt',
      prompt: 'Design a minimal monochrome pricing card'
    })
    expect(themes).toEqual(['light', 'dark'])
    expect(prompts).toEqual(['Design a minimal monochrome pricing card'])

    // Its sidebar's commands run in its organization, and nothing else is a command.
    fake.dispatch('https://evil.example', { type: 'hanzo:design:command', command: 'new' })
    fake.dispatch('https://hanzo.app', { type: 'hanzo:design:command', command: 'new' })
    fake.dispatch('https://hanzo.app', { type: 'hanzo:design:command', command: 'delete' })
    fake.dispatch('https://hanzo.app', { type: 'hanzo:design:command', command: 'open' })
    expect(commands).toEqual([
      ['new', 'hanzo'],
      ['open', 'hanzo']
    ])

    // A2UI export targets the verified host origin.
    const sent = postA2UIExportToHost(
      { payload: '{"version":"v1.0"}', title: 'Pricing Card' },
      fake.parent
    )
    expect(sent).toBe(true)
    expect(fake.posted.at(-1)).toEqual({
      message: {
        type: 'hanzo:design:export-a2ui',
        payload: '{"version":"v1.0"}',
        title: 'Pricing Card'
      },
      targetOrigin: 'https://hanzo.app'
    })

    stop()
    expect(fake.listenerCount()).toBe(0)
  })

  test.each([
    'https://evil.hanzo.app',
    'https://api.hanzo.ai.evil.example',
    'https://evil.hanzo.ai',
    'http://localhost:8080'
  ])('configureHanzoAIProvider never sends the token to %s', async (apiBase) => {
    const saved: string[] = []
    const result = await configureHanzoAIProvider(
      { token: 'hz_live_token_123', apiBase },
      (_connectionId, token) => {
        saved.push(token)
        return Promise.resolve()
      }
    )
    expect(saved).toEqual(['hz_live_token_123'])
    expect(result.baseURL).toBe('https://api.hanzo.ai/v1')
    const connection = aiModelSettings.value.connections.find((c) => c.id === HANZO_CONNECTION_ID)
    expect(connection?.customBaseURL).toBe('https://api.hanzo.ai/v1')
  })

  test('configureHanzoAIProvider writes OpenAI-compatible Hanzo AI connection and bearer key', async () => {
    const savedKeys: Array<{ connectionId: string; token: string }> = []
    const result = await configureHanzoAIProvider(
      {
        token: 'hz_live_token_123',
        apiBase: 'https://api.hanzo.ai',
        org: 'acme'
      },
      async (connectionId, token) => {
        savedKeys.push({ connectionId, token })
      }
    )

    expect(result).toEqual({
      connectionId: HANZO_CONNECTION_ID,
      modelId: HANZO_MODEL_ID,
      baseURL: 'https://api.hanzo.ai/v1',
      model: DEFAULT_HANZO_AI_MODEL
    })
    expect(savedKeys).toEqual([{ connectionId: HANZO_CONNECTION_ID, token: 'hz_live_token_123' }])

    const connection = aiModelSettings.value.connections.find((c) => c.id === HANZO_CONNECTION_ID)
    const profile = aiModelSettings.value.models.find((m) => m.id === HANZO_MODEL_ID)
    expect(connection).toMatchObject({
      providerID: 'openai-compatible',
      customBaseURL: 'https://api.hanzo.ai/v1',
      customAPIType: 'completions'
    })
    expect(profile).toBeDefined()
    expect(profile?.name).toBe('Hanzo AI (acme)')
    expect(profile?.modelID).toBe('enso')
    expect(profile?.customModelID).toBe('enso')
    expect([...(profile?.capabilities ?? [])]).toEqual(['tools', 'vision'])
    expect(aiModelSettings.value.assignments.design).toBe(HANZO_MODEL_ID)
  })
})
