import type { LocalCanvasMeta } from '@/app/storage/local-store'

/** Where a stored document stands between this device and the server. */
export type DocumentSyncState =
  | 'synced'
  | 'uploading'
  | 'pending'
  | 'offline'
  | 'conflict'
  | 'error'

/**
 * The state from what this device recorded about the document: a choice to make or a failure
 * first, then an upload in flight, then changes waiting — offline or not — and otherwise saved.
 */
export function documentSyncState(
  meta: Pick<LocalCanvasMeta, 'syncStatus'> | null,
  uploading: boolean,
  online: boolean
): DocumentSyncState {
  if (meta?.syncStatus === 'conflict') return 'conflict'
  if (meta?.syncStatus === 'error') return 'error'
  if (uploading) return 'uploading'
  if (meta?.syncStatus === 'pending') return online ? 'pending' : 'offline'
  return 'synced'
}
