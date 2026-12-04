import { useLocalStorage } from '@vueuse/core'

import { hasHanzoStorageSession } from '@/app/hanzo/bridge'

import { storageProviderRegistry } from './providers'
import type { StorageFieldID, StorageProviderID } from './types'

export type StoragePreferences = Record<StorageProviderID, Record<StorageFieldID, string>>

export const activeStorageProviderID = useLocalStorage<StorageProviderID>(
  'open-pencil:storage:provider',
  's3-compatible'
)

const storedPreferences = useLocalStorage<StoragePreferences>('open-pencil:storage:preferences', {})

export const DEFAULT_HANZO_S3_ENDPOINT = 'https://s3.hanzo.ai'
export const DEFAULT_HANZO_S3_BUCKET = 'hanzo-design'

export function readStoragePreferences(
  providerID: StorageProviderID
): Readonly<Record<StorageFieldID, string>> {
  const saved: Record<StorageFieldID, string> = { ...storedPreferences.value[providerID] }
  if (providerID === 's3-compatible') {
    if (!saved.endpoint?.trim()) saved.endpoint = DEFAULT_HANZO_S3_ENDPOINT
    if (!saved.region?.trim()) saved.region = 'us-east-1'
    if (!saved.bucket?.trim() && hasHanzoStorageSession()) saved.bucket = DEFAULT_HANZO_S3_BUCKET
  }
  return saved
}

export function writeStoragePreference(
  providerID: StorageProviderID,
  field: StorageFieldID,
  value: string
): void {
  const provider = storageProviderRegistry.get(providerID)
  if (!provider.preferenceFields.some((definition) => definition.id === field)) {
    throw new Error(`Unknown preference field for ${providerID}: ${field}`)
  }
  storedPreferences.value = {
    ...storedPreferences.value,
    [providerID]: {
      ...storedPreferences.value[providerID],
      [field]: value.trim()
    }
  }
}

export function storagePreferencesComplete(providerID: StorageProviderID): boolean {
  const provider = storageProviderRegistry.get(providerID)
  const preferences = readStoragePreferences(providerID)
  return provider.preferenceFields.every(
    (field) => !field.required || Boolean(preferences[field.id]?.trim())
  )
}
