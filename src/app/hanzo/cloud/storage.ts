import { defineStorageProvider } from '@/app/integrations/storage/registry'
import type { StorageProviderRegistration } from '@/app/integrations/storage/types'

import { createHanzoStorageAdapter } from './adapter'
import { HANZO_STORAGE_PROVIDER_ID } from './provider'

/** Files kept on Hanzo: organizations are containers, and signing in replaces typed credentials. */
export const CLOUD_STORAGE_PROVIDERS: readonly StorageProviderRegistration[] = [
  defineStorageProvider({
    id: HANZO_STORAGE_PROVIDER_ID,
    label: 'Hanzo',
    description: 'Your organization’s files on Hanzo',
    preferenceFields: [],
    credentialFields: [],
    createAdapter: (runtime) => createHanzoStorageAdapter(runtime)
  })
]
