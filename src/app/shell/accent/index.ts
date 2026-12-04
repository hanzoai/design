import { computed } from 'vue'

import { parseColor } from '@open-pencil/scene-graph/color'

import { hanzoEmbedActive } from '@/app/hanzo/bridge'
import { appPreferences, updateAccentPreference } from '@/app/settings/preferences/store'

import {
  accentBaseColor,
  deriveAccentPalette,
  type AccentPalette,
  type AccentTheme
} from './palette'

export const accentPreference = computed({
  get: () => appPreferences.value.appearance.accent,
  set: updateAccentPreference
})

const MONOCHROME_PALETTES: Readonly<Record<AccentTheme, AccentPalette>> = {
  dark: {
    tokens: {
      '--color-accent': '#FAFAFA',
      '--color-panel-focus': '#A1A1AA',
      '--color-panel-selected': '#3F3F46',
      '--color-panel-selected-muted': '#27272A',
      '--color-primary': '#E4E4E7',
      '--color-on-accent': '#09090B',
      '--color-on-primary': '#09090B'
    },
    selection: {
      color: parseColor('#E4E4E7'),
      foreground: parseColor('#09090B')
    }
  },
  light: {
    tokens: {
      '--color-accent': '#18181B',
      '--color-panel-focus': '#52525B',
      '--color-panel-selected': '#18181B',
      '--color-panel-selected-muted': '#E4E4E7',
      '--color-primary': '#18181B',
      '--color-on-accent': '#FFFFFF',
      '--color-on-primary': '#FFFFFF'
    },
    selection: {
      color: parseColor('#18181B'),
      foreground: parseColor('#FFFFFF')
    }
  }
}

/** The accent family for the resolved interface theme. Uses Hanzo monochrome when embedded or on default preset. */
export function useAccentPalette(theme: () => AccentTheme) {
  return computed(() => {
    const resolvedTheme = theme()
    const pref = accentPreference.value
    if (
      hanzoEmbedActive.value ||
      (pref.kind === 'preset' && (pref.preset === 'graphite' || pref.preset === 'blue'))
    ) {
      return MONOCHROME_PALETTES[resolvedTheme]
    }
    return deriveAccentPalette(accentBaseColor(pref), resolvedTheme)
  })
}
