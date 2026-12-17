import { watch } from 'vue'

import { aiModelSettings, setModelConnectionAPIKey } from '@/app/ai/models'
import { isUnconfiguredModelSettings } from '@/app/ai/models/settings/onboarding/apply'
import { configureHanzoAIProvider, HANZO_CONNECTION_ID } from '@/app/hanzo/bridge'

import { hanzoOwnToken } from './session'

async function follow(token: string | null): Promise<void> {
  if (token && isUnconfiguredModelSettings(aiModelSettings.value)) {
    await configureHanzoAIProvider({ token })
    return
  }
  // Models the person chose stay chosen; Hanzo's connection only follows the session.
  const connected = aiModelSettings.value.connections.some(({ id }) => id === HANZO_CONNECTION_ID)
  if (connected) await setModelConnectionAPIKey(HANZO_CONNECTION_ID, token ?? '')
}

/** Signing in to Hanzo sets AI up, renewing it keeps AI working, and signing out ends it. */
export function watchHanzoAI(): () => void {
  return watch(hanzoOwnToken, (token) => {
    void follow(token).catch((error: unknown) =>
      console.error('[Hanzo] AI could not follow the session:', error)
    )
  })
}
