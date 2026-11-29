export interface ReadingPreferences {
  fontSize: 'small' | 'standard' | 'large'
  lineHeight: 'compact' | 'comfortable' | 'relaxed'
  paper: 'light' | 'dim'
}

export const DEFAULT_READING_PREFERENCES: Readonly<ReadingPreferences> = Object.freeze({
  fontSize: 'standard', lineHeight: 'comfortable', paper: 'light',
})
export const readingPreferencesKey = 'tangwz:nest-reading-preferences'

export function parseReadingPreferences(raw: string | null): ReadingPreferences {
  const result = { ...DEFAULT_READING_PREFERENCES }
  try {
    const data: unknown = JSON.parse(raw ?? 'null')
    if (!data || typeof data !== 'object') return result
    if ('fontSize' in data && (data.fontSize === 'small' || data.fontSize === 'standard' || data.fontSize === 'large')) result.fontSize = data.fontSize
    if ('lineHeight' in data && (data.lineHeight === 'compact' || data.lineHeight === 'comfortable' || data.lineHeight === 'relaxed')) result.lineHeight = data.lineHeight
    if ('paper' in data && (data.paper === 'light' || data.paper === 'dim')) result.paper = data.paper
  } catch { /* Unavailable or damaged preferences leave the reader usable. */ }
  return result
}
