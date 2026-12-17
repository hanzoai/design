import { tryOnScopeDispose, useOnline } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { getLocalCanvasStore, type LocalCanvasMeta } from '@/app/storage/local-store'
import { onStorageWorkspaceEvent } from '@/app/storage/workspace/events'

import { uploadProgressByCanvas } from './progress'
import { documentSyncState } from './state'
import { pendingSyncCount, syncUIState } from './status'

/** A stored document's state, kept current while the component using it lives; null for none. */
export function useDocumentSync(binding: () => StorageDocumentBinding | null) {
  const meta = shallowRef<LocalCanvasMeta | null>(null)
  const online = useOnline()
  let reading = 0

  async function refresh(): Promise<void> {
    const current = binding()
    const read = ++reading
    const next = current ? await getLocalCanvasStore().getMeta(current.documentId) : null
    if (read === reading) meta.value = next
  }

  watch([binding, syncUIState, pendingSyncCount], () => void refresh(), { immediate: true })
  tryOnScopeDispose(
    onStorageWorkspaceEvent((event) => {
      if (event.documentId && event.documentId === binding()?.documentId) void refresh()
    })
  )

  const state = computed(() => {
    const current = binding()
    if (!current) return null
    return documentSyncState(
      meta.value,
      uploadProgressByCanvas.value.has(current.documentId),
      online.value
    )
  })

  return { state, meta }
}
