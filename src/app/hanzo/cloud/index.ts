import { noop } from 'es-toolkit'
import { computed } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useAutoRefresh } from '@open-pencil/vue/shared/refresh'

import type { HomeCloudWorkspace } from '@/app/cloud/home'
import type { CloudAccount } from '@/app/cloud/servers/store'
import type { StorageLocation } from '@/app/integrations/storage'
import { toast } from '@/app/shell/ui'
import {
  saveDestinationKey,
  type SaveDestination,
  type SaveFailure
} from '@/app/storage/save-to/model'

import { HANZO_SERVER_ID, HANZO_STORAGE_PROVIDER_ID, hanzoLocation } from './provider'
import {
  hanzoAccount,
  hanzoOrgs,
  hanzoSignedIn,
  refreshHanzoSession,
  signInToHanzo,
  signOutOfHanzo
} from './session'

/**
 * What Hanzo's build resolves `@/app/cloud/integration` to: a Hanzo account in place of an
 * OpenPencil Cloud server, its organizations in place of workspaces, and their files on
 * `/v1/design`. What OpenPencil Cloud alone has keeps its `off` stand-in.
 */
export * from '@/app/cloud/integration/off'

export const CLOUD_STORAGE_PROVIDER_ID = HANZO_STORAGE_PROVIDER_ID

const SESSION_REFRESH_MS = 60_000

function connect(): void {
  signInToHanzo().catch((error: unknown) => toast.error(errorMessage(error)))
}

export function startCloud(): () => void {
  void refreshHanzoSession().catch(noop)
  return noop
}

/** Someone here through Hanzo has their AI already, so nothing offers to set it up. */
export { hanzoHosted as pairedWithAgent } from './session'

export function useHomeCloud() {
  useAutoRefresh(() => refreshHanzoSession().catch(noop), { interval: SESSION_REFRESH_MS })
  return {
    offered: true,
    signedIn: hanzoSignedIn,
    checking: computed(() => false),
    account: computed<(CloudAccount & { host: string }) | null>(() => hanzoAccount.value),
    workspaces: computed<HomeCloudWorkspace[]>(() =>
      hanzoOrgs.value.map(({ id, role }) => ({
        id,
        name: id,
        slug: id,
        role,
        createdAt: '',
        updatedAt: '',
        public: false
      }))
    ),
    serverId: computed<string | null>(() => (hanzoSignedIn.value ? HANZO_SERVER_ID : null)),
    connect,
    openAccount: noop,
    newWorkspace: noop,
    signOut: signOutOfHanzo
  }
}

export async function cloudSaveDestinations(): Promise<SaveDestination[]> {
  await refreshHanzoSession()
  return hanzoOrgs.value.map(({ id, role }) => {
    const location = hanzoLocation(id)
    return {
      key: saveDestinationKey(location),
      location,
      label: id,
      kind: 'workspace',
      place: { id: HANZO_SERVER_ID, label: 'Hanzo' },
      role
    }
  })
}

/** Starts a sign-in when nobody is signed in, so there is somewhere to save to. */
export function signInToSaveTo(): boolean {
  if (hanzoSignedIn.value) return false
  connect()
  return true
}

export async function cloudUploadFailure(location: StorageLocation): Promise<SaveFailure | null> {
  return location.providerId === HANZO_STORAGE_PROVIDER_ID ? { reason: 'unavailable' } : null
}
