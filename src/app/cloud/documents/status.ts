import { computed } from 'vue'

import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { useDocumentSync } from '@/app/storage/sync/document'

import { cloudServerHost } from '../servers/address'
import { findCloudServer } from '../servers/store'
import { cloudConnection } from '../sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'

export function isCloudBinding(binding: StorageDocumentBinding | null): boolean {
  return binding?.providerId === CLOUD_STORAGE_PROVIDER_ID
}

/** Documents on this device with changes that have not reached this server yet. */
export async function unsentCloudDocumentCount(serverId: string): Promise<number> {
  const metas = await getLocalCanvasStore().listMetas()
  return metas.filter(
    (meta) =>
      meta.providerId === CLOUD_STORAGE_PROVIDER_ID &&
      meta.profileId === serverId &&
      meta.syncStatus !== 'synced'
  ).length
}

/** The open document's Cloud status, kept current while the component using it lives. */
export function useCloudDocumentStatus(binding: () => StorageDocumentBinding | null) {
  const { state: syncState, meta } = useDocumentSync(() => {
    const current = binding()
    return isCloudBinding(current) ? current : null
  })

  const location = computed(() => {
    const current = binding()
    if (!current || !isCloudBinding(current) || !current.profileId) return null
    const server = findCloudServer(current.profileId)
    if (!server) return null
    const workspace = cloudConnection(server.id).workspaces.find(
      (candidate) => candidate.id === current.containerId
    )
    return { serverId: server.id, host: cloudServerHost(server.url), workspace: workspace?.name }
  })

  const state = computed(() => (location.value ? syncState.value : null))

  return { state, location, meta }
}
