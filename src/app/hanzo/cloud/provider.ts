import type { StorageLocation } from '@/app/integrations/storage/types'

export const HANZO_STORAGE_PROVIDER_ID = 'hanzo'
/** The one account server there is, which Home names when it shows an organization. */
export const HANZO_SERVER_ID = 'hanzo'

/** Where one organization's files are. */
export function hanzoLocation(org: string): StorageLocation {
  return {
    providerId: HANZO_STORAGE_PROVIDER_ID,
    profileId: HANZO_SERVER_ID,
    containerId: org
  }
}
