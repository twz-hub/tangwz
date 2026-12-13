export const DEFAULT_HOME_WIDGETS = Object.freeze(['music', 'podcast', 'countdown'] as const)
export type HomeWidgetKey = (typeof DEFAULT_HOME_WIDGETS)[number]

const MAX_STORED_CHARS = 128

function storageKey(profileKey: string): string | null {
  return profileKey === 'tangwz' || profileKey === 'lixq' ? `tangwz:home-widgets:${profileKey}` : null
}

function validateEnabled(value: unknown): readonly HomeWidgetKey[] | null {
  if (!Array.isArray(value) || value.length > DEFAULT_HOME_WIDGETS.length) return null
  const enabled = DEFAULT_HOME_WIDGETS.filter(key => value.includes(key))
  // Unknown keys and duplicates are invalid; an empty array deliberately hides all three tools.
  return enabled.length === value.length ? enabled : null
}

export function loadHomeWidgetPreferences(profileKey: string): readonly HomeWidgetKey[] {
  const key = storageKey(profileKey)
  if (key) {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw && raw.length <= MAX_STORED_CHARS) return validateEnabled(JSON.parse(raw)) ?? DEFAULT_HOME_WIDGETS
    } catch { /* Unavailable or damaged storage leaves the default UI intact. */ }
  }
  return DEFAULT_HOME_WIDGETS
}

export function saveHomeWidgetPreferences(profileKey: string, enabled: readonly HomeWidgetKey[]): boolean {
  const key = storageKey(profileKey)
  const value = validateEnabled(enabled)
  if (!key || !value) return false
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
