export type HubWidgetCardId = 'widgets-bar' | 'data-cards' | 'quick-links' | 'command-bar'

export interface HubWidgetCardConfig {
  id: HubWidgetCardId
  label: string
  visible: boolean
}

export const HUB_WIDGET_CARDS_STORAGE_KEY = 'tangwz:hub-widget-cards'
export const HUB_FAVORITE_ENTRIES_STORAGE_KEY = 'tangwz:hub-favorite-entries'

export const DEFAULT_HUB_WIDGET_CARDS: ReadonlyArray<HubWidgetCardConfig> = [
  { id: 'widgets-bar', label: '纪念日倒计时', visible: true },
  { id: 'data-cards', label: '最近动态与待办速览', visible: true },
  { id: 'quick-links', label: '快捷入口', visible: true },
  { id: 'command-bar', label: '命令面板', visible: true },
]

const VALID_CARD_IDS = new Set<HubWidgetCardId>(DEFAULT_HUB_WIDGET_CARDS.map((c) => c.id))

export function sanitizeHubWidgetCards(raw: unknown): HubWidgetCardConfig[] {
  const defaults = DEFAULT_HUB_WIDGET_CARDS.map((c) => ({ ...c }))
  if (!Array.isArray(raw)) return defaults
  const seen = new Set<HubWidgetCardId>()
  const result: HubWidgetCardConfig[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Partial<HubWidgetCardConfig>
    if (!candidate.id || !VALID_CARD_IDS.has(candidate.id) || seen.has(candidate.id)) continue
    seen.add(candidate.id)
    const def = DEFAULT_HUB_WIDGET_CARDS.find((d) => d.id === candidate.id)!
    result.push({
      id: candidate.id,
      label: def.label,
      visible: typeof candidate.visible === 'boolean' ? candidate.visible : true,
    })
  }
  for (const def of defaults) {
    if (!seen.has(def.id)) {
      result.push(def)
    }
  }
  return result
}

export function toggleHubWidgetCard(
  cards: ReadonlyArray<HubWidgetCardConfig>,
  id: HubWidgetCardId,
): HubWidgetCardConfig[] {
  return cards.map((card) => (card.id === id ? { ...card, visible: !card.visible } : { ...card }))
}

export function moveHubWidgetCard(
  cards: ReadonlyArray<HubWidgetCardConfig>,
  id: HubWidgetCardId,
  direction: 'up' | 'down',
): HubWidgetCardConfig[] {
  const idx = cards.findIndex((c) => c.id === id)
  if (idx === -1) return cards.map((c) => ({ ...c }))
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1
  if (targetIdx < 0 || targetIdx >= cards.length) return cards.map((c) => ({ ...c }))
  const next = cards.map((c) => ({ ...c }))
  const [moved] = next.splice(idx, 1)
  next.splice(targetIdx, 0, moved!)
  return next
}

export function sanitizeFavoriteEntries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim().length > 0 && !seen.has(item)) {
      seen.add(item)
      result.push(item)
    }
  }
  return result
}

export function toggleFavoriteEntry(favorites: ReadonlyArray<string>, id: string): string[] {
  if (!id.trim()) return [...favorites]
  if (favorites.includes(id)) {
    return favorites.filter((item) => item !== id)
  }
  return [id, ...favorites]
}

export function sortEntriesWithFavorites<T extends { id?: string; to?: string }>(
  entries: ReadonlyArray<T>,
  favorites: ReadonlyArray<string>,
): T[] {
  const favSet = new Set(favorites)
  return [...entries].sort((a, b) => {
    const aKey = a.id ?? a.to ?? ''
    const bKey = b.id ?? b.to ?? ''
    const aFav = favSet.has(aKey) ? 0 : 1
    const bFav = favSet.has(bKey) ? 0 : 1
    return aFav - bFav
  })
}
