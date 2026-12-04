import { CLOUD_STORAGE_PROVIDERS } from '@/app/cloud/integration/storage'

import { defineStorageProvider, StorageProviderRegistry } from './registry'
import { createS3StorageAdapter } from './s3/adapter'
import type { StorageCoverDrawer } from './types'

export const S3_STORAGE_PROVIDER = defineStorageProvider({
  id: 's3-compatible',
  label: 'Hanzo S3 (s3.hanzo.ai)',
  description: 'Hanzo S3 (https://s3.hanzo.ai) and S3-compatible object storage',
  preferenceFields: [
    { id: 'endpoint', label: 'Endpoint', kind: 'url', required: true, placeholder: 'https://s3.hanzo.ai' },
    { id: 'bucket', label: 'Bucket', kind: 'text', required: true, placeholder: 'hanzo-design' },
    { id: 'region', label: 'Region', kind: 'text', placeholder: 'us-east-1' }
  ],
  credentialFields: [
    { id: 'access-key-id', label: 'Access key ID', required: true },
    { id: 'secret-access-key', label: 'Secret access key', required: true }
  ],
  createAdapter: createS3StorageAdapter
})

export const storageProviderRegistry = new StorageProviderRegistry([
  S3_STORAGE_PROVIDER,
  ...CLOUD_STORAGE_PROVIDERS
])

/** How documents stored with this provider draw the cover it shows; undefined for none. */
export function storageCoverDrawer(providerId: string | undefined): StorageCoverDrawer | undefined {
  return storageProviderRegistry.list().find((provider) => provider.id === providerId)?.drawCover
}

/** Whether documents stored with this provider leave their comments to it. */
export function storageKeepsComments(providerId: string | undefined): boolean {
  return storageProviderRegistry
    .list()
    .some((provider) => provider.id === providerId && provider.keepsComments === true)
}
