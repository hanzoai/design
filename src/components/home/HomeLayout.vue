<script setup lang="ts">
import { hanzoEmbedActive } from '@/app/hanzo/bridge'

/**
 * The home tab: where documents come from on the side, what is there in the middle. Phones get
 * the locations as a menu above the documents instead of the sidebar.
 * When embedded inside hanzo.app (?embed=hanzo), the host Design sidebar owns Recent & Storage,
 * and the top Search / Join room / Create row aligns cleanly with Row 1 (8px top inset).
 */
</script>

<template>
  <div class="flex min-h-0 flex-1 bg-canvas text-surface">
    <div v-if="!hanzoEmbedActive" class="hidden md:flex">
      <slot name="sidebar" />
    </div>
    <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
      <div
        class="flex w-full flex-col px-4 pb-4 sm:px-6 sm:pb-5"
        :class="hanzoEmbedActive ? 'pt-2' : 'pt-4 sm:pt-5'"
      >
        <div v-if="$slots.locations && !hanzoEmbedActive" class="mb-3 md:hidden"><slot name="locations" /></div>
        <slot />
      </div>
    </main>
  </div>
</template>
