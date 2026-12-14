import { bodyReadingRatio, bodyReadingTop } from './blog-reading-memory.ts'

export const BLOG_READING_PREFERENCES_KEY = 'tangwz:blog-reading-preferences'
export interface BlogReadingPreferences {
  fontSize: 'standard' | 'large' | 'larger'
  lineHeight: 'compact' | 'comfortable' | 'relaxed'
  theme: 'original' | 'night' | 'warm'
}
export const DEFAULT_BLOG_READING_PREFERENCES: Readonly<BlogReadingPreferences> = Object.freeze({
  fontSize: 'standard', lineHeight: 'comfortable', theme: 'original',
})

const sizes = { standard: 'clamp(1rem, 0.95rem + 0.25vw, 1.125rem)', large: '1.25rem', larger: '1.5rem' }
const leading = { compact: '1.6', comfortable: '1.85', relaxed: '2.15' }
const themes = {
  original: {},
  night: { 'background-color': '#101827', '--blog-ink': '#e2e8f0', '--blog-ink-strong': '#f8fafc', '--blog-ink-muted': '#b8c5d9', '--blog-line': '#4b5d76', '--accent': '#a5b4fc', '--accent-soft': '#c7d2fe' },
  warm: { 'background-color': '#29231e', '--blog-ink': '#eee2d0', '--blog-ink-strong': '#fff4e3', '--blog-ink-muted': '#d1bea7', '--blog-line': '#7b6856', '--accent': '#e8ba8b', '--accent-soft': '#f6d3af' },
} as const

export function parseBlogReadingPreferences(raw: string | null): BlogReadingPreferences {
  const defaults = { ...DEFAULT_BLOG_READING_PREFERENCES }
  if (!raw || raw.length > 1024) return defaults
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return defaults
    const item = value as Record<string, unknown>
    return {
      fontSize: typeof item.fontSize === 'string' && Object.hasOwn(sizes, item.fontSize) ? item.fontSize as BlogReadingPreferences['fontSize'] : defaults.fontSize,
      lineHeight: typeof item.lineHeight === 'string' && Object.hasOwn(leading, item.lineHeight) ? item.lineHeight as BlogReadingPreferences['lineHeight'] : defaults.lineHeight,
      theme: typeof item.theme === 'string' && Object.hasOwn(themes, item.theme) ? item.theme as BlogReadingPreferences['theme'] : defaults.theme,
    }
  } catch { return defaults }
}

/** One page-session store survives article changes even when localStorage is denied. */
export function createBlogReadingPreferencesStore(storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
  let value: BlogReadingPreferences = { ...DEFAULT_BLOG_READING_PREFERENCES }
  let loaded = false
  let sessionOnly = false
  const snapshot = () => ({ preferences: { ...value }, sessionOnly })
  return {
    read() {
      if (!loaded) {
        loaded = true
        try { value = parseBlogReadingPreferences(storage().getItem(BLOG_READING_PREFERENCES_KEY)) }
        catch { sessionOnly = true }
      }
      return snapshot()
    },
    write(preferences: BlogReadingPreferences) {
      loaded = true
      value = parseBlogReadingPreferences(JSON.stringify(preferences))
      try { storage().setItem(BLOG_READING_PREFERENCES_KEY, JSON.stringify(value)); sessionOnly = false }
      catch { sessionOnly = true }
      return snapshot()
    },
  }
}
export const blogReadingPreferencesStore = createBlogReadingPreferencesStore(() => window.localStorage)

/** Own only our inline declarations; restore their values and !important priority on exit.
 * An unrelated writer's later declaration is deliberately not overwritten by cleanup. */
export function applyBlogReadingPreferences(article: HTMLElement, preferences: BlogReadingPreferences): () => void {
  const declarations: Record<string, string> = {
    '--blog-reading-size': sizes[preferences.fontSize],
    '--blog-reading-leading': leading[preferences.lineHeight],
    ...themes[preferences.theme],
  }
  const previous = Object.entries(declarations).map(([key, value]) => {
    const old = article.style.getPropertyValue(key)
    const priority = article.style.getPropertyPriority(key)
    article.style.setProperty(key, value)
    return { key, value: article.style.getPropertyValue(key), old, priority }
  })
  return () => {
    for (const { key, value, old, priority } of previous) {
      if (article.style.getPropertyValue(key) !== value || article.style.getPropertyPriority(key)) continue
      if (old) article.style.setProperty(key, old, priority)
      else article.style.removeProperty(key)
    }
  }
}

export interface BlogReadingViewport { ratio: number; body: HTMLElement }
/** Do not drag a reader from the title/toolbar or adjacent-article navigation into the body. */
export function captureBlogReadingViewport(body: HTMLElement, viewportHeight: number): BlogReadingViewport | null {
  const rect = body.getBoundingClientRect()
  if (rect.top > 0 || rect.bottom <= 0) return null
  return { body, ratio: bodyReadingRatio(body, viewportHeight) }
}
export function blogReadingViewportTop(anchor: BlogReadingViewport, viewportHeight: number, scrollY: number): number {
  return bodyReadingTop(anchor.body, anchor.ratio, viewportHeight, scrollY)
}
