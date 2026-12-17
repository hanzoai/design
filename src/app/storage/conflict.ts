import { useObjectUrl } from '@vueuse/core'
import { isEqual } from 'es-toolkit'
import { ref, shallowRef, watch, type Ref } from 'vue'

import type { EditorStore } from '@/app/editor/session'
import { createStorageAdapter } from '@/app/integrations/storage'
import { rememberRecentStorageDocument } from '@/app/recent-files'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import {
  keepBothVersions,
  kickSyncEngine,
  replaceStoredVersion,
  takeStoredVersion
} from '@/app/storage/sync'
import type { DocumentSyncState } from '@/app/storage/sync/state'
import { reloadStorageDocumentInTab } from '@/app/tabs'

export type ConflictChoice = 'keep-both' | 'use-cloud' | 'use-mine'

/** The tab whose conflict choice opens once its status shows, as a notification's click asks. */
export const conflictChoiceRequested = shallowRef<EditorStore | null>(null)

/** Opens the choice for `store`'s conflict, once its tab shows the document's status. */
export function requestConflictChoice(store: EditorStore): void {
  conflictChoiceRequested.value = store
}

/**
 * Resolves the open document's conflict. Keeping both moves the tab to the copy, which already
 * shows this device's edits; taking the server's version reloads the tab with it; replacing it
 * uploads this device's version over the newer one.
 */
export async function resolveConflict(
  store: EditorStore,
  choice: ConflictChoice,
  copyName: string
): Promise<void> {
  const binding = store.getStorageBinding()
  if (!binding) return
  if (choice === 'keep-both') {
    const copyId = await keepBothVersions(binding.documentId, copyName)
    const copy = { ...binding, documentId: copyId }
    store.setStorageDocumentSource(copy, copyName)
    rememberRecentStorageDocument(copy, copyName, store.state.documentKind)
  } else if (choice === 'use-cloud') {
    await takeStoredVersion(binding.documentId)
    await reloadStorageDocumentInTab(store)
  } else {
    await replaceStoredVersion(binding.documentId)
  }
  await kickSyncEngine()
}

/** The choice a conflicted document's tab offers, with what each side looks like. */
export function useConflictChoice(
  store: EditorStore,
  state: Readonly<Ref<DocumentSyncState | null>>
) {
  const open = ref(false)
  const choice = ref<ConflictChoice>('keep-both')
  const preview = shallowRef<Blob | null>(null)
  const previewURL = useObjectUrl(preview)
  const storedAt = ref<string | null>(null)
  let request = 0

  async function ask(): Promise<void> {
    const binding = store.getStorageBinding()
    if (!binding) return
    const current = ++request
    choice.value = 'keep-both'
    const thumb = await getLocalCanvasStore()
      .readThumb(binding.documentId)
      .catch(() => null)
    const stored = await createStorageAdapter(binding)
      .getDocumentMetadata?.(binding.documentId)
      .catch(() => null)
    // A later request supersedes this one, and its own reads fill and open the dialog; Save to
    // can also move the document elsewhere meanwhile, and these reads describe the old place.
    if (current !== request || !isEqual(store.getStorageBinding(), binding)) return
    preview.value = thumb ? new Blob([Uint8Array.from(thumb)], { type: 'image/png' }) : null
    storedAt.value = stored?.updatedAt ?? null
    // Opened once both copies are read, so it never shows the last conflict's preview or time.
    open.value = true
  }

  // A notification about this tab's conflict opens the choice once the status knows of it.
  watch(
    [conflictChoiceRequested, state],
    ([requested, now]) => {
      const documentId = store.getStorageBinding()?.documentId
      if (!requested || now !== 'conflict') return
      if (requested.getStorageBinding()?.documentId !== documentId) return
      conflictChoiceRequested.value = null
      void ask()
    },
    { immediate: true }
  )

  return { open, choice, previewURL, storedAt, ask }
}
