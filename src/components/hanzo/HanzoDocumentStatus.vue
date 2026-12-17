<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { HANZO_STORAGE_PROVIDER_ID } from '@/app/hanzo/cloud/provider'
import { hanzoAccount, hanzoSignedIn, signInToHanzo } from '@/app/hanzo/cloud/session'
import { useDateFormat } from '@/app/i18n/date'
import { openHomeLocation } from '@/app/shell/menu/navigation'
import { toast } from '@/app/shell/ui'
import { resolveConflict, useConflictChoice, type ConflictChoice } from '@/app/storage/conflict'
import { resumeStorageSync } from '@/app/storage/sync'
import { useDocumentSync } from '@/app/storage/sync/document'
import CloudConflictDialog from '@/components/cloud/conflict/CloudConflictDialog.vue'
import CloudDocumentStatus from '@/components/cloud/status/CloudDocumentStatus.vue'

/**
 * The open document's state on Hanzo, beside its name, when it needs the person: offline, a save
 * that failed, or a version saved elsewhere meanwhile.
 */
const store = useEditorStore()
const router = useRouter()
const t = useMessages('cloud/editor')
const dates = useDateFormat()
const binding = () => {
  const current = store.getStorageBinding()
  return current?.providerId === HANZO_STORAGE_PROVIDER_ID ? current : null
}
const { state, meta } = useDocumentSync(binding)
const { open, choice, previewURL, storedAt, ask } = useConflictChoice(store, state)

const ago = (iso: string | null | undefined) => (iso ? dates.relative(iso) : '')
const org = computed(() => binding()?.containerId ?? '')
const needsAttention = computed(
  () => state.value === 'offline' || state.value === 'error' || state.value === 'conflict'
)

async function confirm(picked: ConflictChoice) {
  open.value = false
  try {
    await resolveConflict(
      store,
      picked,
      t.value.conflictYourCopyName({ name: store.state.documentName })
    )
  } catch {
    toast.error(t.value.conflictResolveFailed)
  }
}

async function retry() {
  try {
    if (!hanzoSignedIn.value) await signInToHanzo()
    await resumeStorageSync()
  } catch {
    toast.error(t.value.statusErrorDetail)
  }
}
</script>

<template>
  <template v-if="state">
    <CloudDocumentStatus
      v-if="needsAttention"
      :state="state"
      :workspace="org"
      :host="hanzoAccount?.host ?? 'hanzo.ai'"
      :can-share="false"
      @resolve="ask"
      @retry="retry"
      @open-workspace="openHomeLocation(router, { kind: 'workspace', id: org })"
    />
    <CloudConflictDialog
      v-model:open="open"
      v-model:choice="choice"
      :document-name="store.state.documentName"
      :mine="{ previewURL, by: t.conflictYouOnThisDevice, savedAgo: ago(meta?.updatedAt) }"
      :cloud="{ previewURL: null, savedAgo: ago(storedAt) }"
      @confirm="confirm"
      @later="open = false"
    />
  </template>
</template>
