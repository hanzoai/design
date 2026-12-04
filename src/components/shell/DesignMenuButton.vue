<script setup lang="ts">
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { shallowRef } from 'vue'
import IconChevronRight from '~icons/lucide/chevron-right'

import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { homeLocation } from '@/app/home/location'
import { openSettingsDialog } from '@/app/settings/dialog'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import {
  hasMenuSubItems,
  isMenuCheckbox,
  isMenuSeparator,
  menuChecked,
  menuDisabled,
  menuLabel,
  menuShortcut,
  menuSubItems,
  runMenuAction,
  updateMenuChecked
} from '@/app/shell/menu/entry'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import { ensureHomeTab, getTabsSnapshot, switchTab } from '@/app/tabs'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

const store = useEditorStore()
const t = useMessages('menu')
const files = useMessages('files')
const settings = useMessages('settings')
const storage = useMessages('storage')

const { topMenus } = useAppMenu()
const menuCls = useMenuUI()
const mainMenuCls = useMenuUI({ content: 'min-w-52' })
const subMenuCls = useMenuUI({ content: 'min-w-44' })

const chosen = shallowRef<MenuEntry | null>(null)

function chooseMenuAction(entry: MenuEntry) {
  chosen.value = entry
}

function runChosenAction() {
  const entry = chosen.value
  chosen.value = null
  if (entry) runMenuAction(entry)
}

function goHome(kind: 'recent' | 'storage') {
  ensureHomeTab()
  const home = getTabsSnapshot().find((tab) => tab.kind !== 'document')
  if (home) switchTab(home.id)
  homeLocation.value = { kind }
}
</script>

<template>
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger
      type="button"
      data-test-id="design-menu-trigger"
      aria-label="Design menu"
      class="flex h-full shrink-0 cursor-pointer items-center gap-1 border-e border-border px-3 text-muted transition-colors select-none hover:bg-hover hover:text-surface data-[state=open]:bg-hover data-[state=open]:text-surface"
    >
      <icon-lucide-pen-tool class="size-3.5 shrink-0" />
      <icon-lucide-chevron-down class="size-3 shrink-0 opacity-60" />
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <DropdownMenuContent
        :side-offset="4"
        align="start"
        :class="mainMenuCls.content"
        @close-auto-focus="runChosenAction"
      >
        <MenuScrollArea>
          <DropdownMenuItem :class="menuCls.item" @select="goHome('recent')">
            <icon-lucide-clock class="size-3.5 shrink-0 text-muted" />
            <span class="flex-1">{{ files.home }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem :class="menuCls.item" @select="goHome('storage')">
            <icon-lucide-database class="size-3.5 shrink-0 text-muted" />
            <span class="flex-1">{{ storage.workspace }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />

          <DropdownMenuSub v-for="menu in topMenus" :key="menu.label">
            <DropdownMenuSubTrigger :class="menuCls.item">
              <span class="flex-1">{{ menu.label }}</span>
              <IconChevronRight data-direction="reading" class="size-3 text-muted" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent :side-offset="4" :class="subMenuCls.content">
                <MenuScrollArea>
                  <template v-for="(item, i) in menu.items" :key="i">
                    <DropdownMenuSeparator
                      v-if="isMenuSeparator(item)"
                      :class="menuCls.separator"
                    />
                    <DropdownMenuSub v-else-if="hasMenuSubItems(item)">
                      <DropdownMenuSubTrigger
                        :class="menuCls.item"
                        :disabled="menuDisabled(item)"
                      >
                        <span class="flex-1">{{ menuLabel(item) }}</span>
                        <IconChevronRight data-direction="reading" class="size-3 text-muted" />
                      </DropdownMenuSubTrigger>
                      <DropdownMenuPortal>
                        <DropdownMenuSubContent :side-offset="4" :class="subMenuCls.content">
                          <MenuScrollArea>
                            <template v-for="(sub, j) in menuSubItems(item)" :key="j">
                              <DropdownMenuSeparator
                                v-if="isMenuSeparator(sub)"
                                :class="menuCls.separator"
                              />
                              <DropdownMenuCheckboxItem
                                v-else-if="isMenuCheckbox(sub)"
                                :model-value="menuChecked(sub)"
                                :class="menuCls.item"
                                @update:model-value="updateMenuChecked(sub, $event as boolean)"
                              >
                                <span class="flex-1">{{ menuLabel(sub) }}</span>
                                <DropdownMenuItemIndicator class="text-surface">
                                  <icon-lucide-check class="size-3.5" />
                                </DropdownMenuItemIndicator>
                              </DropdownMenuCheckboxItem>
                              <DropdownMenuItem
                                v-else
                                :class="menuCls.item"
                                :disabled="menuDisabled(sub)"
                                @select="chooseMenuAction(sub)"
                              >
                                <span class="flex-1">{{ menuLabel(sub) }}</span>
                                <AppShortcutText v-if="menuShortcut(sub)">{{
                                  menuShortcut(sub)
                                }}</AppShortcutText>
                              </DropdownMenuItem>
                            </template>
                          </MenuScrollArea>
                        </DropdownMenuSubContent>
                      </DropdownMenuPortal>
                    </DropdownMenuSub>
                    <DropdownMenuCheckboxItem
                      v-else-if="isMenuCheckbox(item)"
                      :model-value="menuChecked(item)"
                      :class="menuCls.item"
                      @update:model-value="updateMenuChecked(item, $event as boolean)"
                    >
                      <span class="flex-1">{{ menuLabel(item) }}</span>
                      <DropdownMenuItemIndicator class="text-surface">
                        <icon-lucide-check class="size-3.5" />
                      </DropdownMenuItemIndicator>
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuItem
                      v-else
                      :class="menuCls.item"
                      :disabled="menuDisabled(item)"
                      @select="chooseMenuAction(item)"
                    >
                      <span class="flex-1">{{ menuLabel(item) }}</span>
                      <AppShortcutText v-if="menuShortcut(item)">{{
                        menuShortcut(item)
                      }}</AppShortcutText>
                    </DropdownMenuItem>
                  </template>
                </MenuScrollArea>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuItem :class="menuCls.item" @select="openSettingsDialog()">
            <icon-lucide-settings class="size-3.5 shrink-0 text-muted" />
            <span class="flex-1">{{ settings.title }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuCls.item"
            @select="store.state.showUI = !store.state.showUI"
          >
            <icon-lucide-sidebar class="size-3.5 shrink-0 text-muted" />
            <span class="flex-1">{{ t.toggleUI }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('toggle-ui') }}</AppShortcutText>
          </DropdownMenuItem>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
