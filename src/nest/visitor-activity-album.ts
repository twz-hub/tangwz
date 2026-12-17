import {
  VISITOR_ACTIVITY_CAPACITY,
  VISITOR_ACTIVITY_DEFINITIONS,
  VISITOR_ACTIVITY_KINDS,
  isVisitorActivityKind,
  isVisitorActivityReplayBoardId,
  type VisitorActivityEntry,
  type VisitorActivityKind,
  type VisitorActivityReplayBoardId,
} from './visitor-activity.ts'

export type VisitorActivityAlbumFilter = 'all' | VisitorActivityKind

export interface VisitorActivityStickerArt {
  readonly kind: VisitorActivityKind
  readonly title: string
  readonly caption: string
  readonly path: string
  readonly mark: string
}

export interface VisitorActivityAlbumItem {
  readonly id: number
  readonly kind: VisitorActivityKind
  readonly label: string
  readonly title: string
  readonly caption: string
  readonly path: string
  readonly mark: string
  readonly position: number
  readonly source?: 'yarn-push-replay'
  readonly replayBoardId?: VisitorActivityReplayBoardId
}

export interface VisitorActivityAlbumSummary {
  readonly total: number
  readonly visible: number
  readonly filter: VisitorActivityAlbumFilter
  readonly counts: Readonly<Record<VisitorActivityKind, number>>
  readonly filteredCounts: Readonly<Record<VisitorActivityKind, number>>
}

export interface VisitorActivityAlbumNavigation {
  readonly index: number
  readonly count: number
  readonly canPrevious: boolean
  readonly canNext: boolean
  readonly previousId: number | null
  readonly nextId: number | null
}

export const VISITOR_ACTIVITY_ALBUM_FILTERS: ReadonlyArray<Readonly<{
  value: VisitorActivityAlbumFilter
  label: string
}>> = Object.freeze([
  Object.freeze({ value: 'all', label: '全部贴纸' }),
  ...VISITOR_ACTIVITY_DEFINITIONS.map(definition => Object.freeze({
    value: definition.kind,
    label: definition.label,
  })),
])

/** Small, fixed SVG drawings belong to the sticker category, not to visit text or scene data. */
export const VISITOR_ACTIVITY_STICKER_ART: Readonly<Record<VisitorActivityKind, VisitorActivityStickerArt>> = Object.freeze({
  explore: Object.freeze({
    kind: 'explore',
    title: '小窝探访章',
    caption: '这枚贴纸表示本次访问里完成过一次房间或庭院探索。',
    path: 'M12 2 3 8v12h18V8L12 2Zm0 2.4 6.5 4.3V18h-4v-4.8h-5V18h-4V8.7L12 4.4Z',
    mark: 'M12 8.5 13.1 11l2.7.2-2.1 1.7.7 2.6-2.4-1.4-2.4 1.4.7-2.6-2.1-1.7 2.7-.2L12 8.5Z',
  }),
  care: Object.freeze({
    kind: 'care',
    title: '相伴印记',
    caption: '这枚贴纸表示本次访问里完成过一次固定陪伴互动。',
    path: 'M12 21s-8.5-4.9-8.5-11A4.5 4.5 0 0 1 12 7.1 4.5 4.5 0 0 1 20.5 10C20.5 16.1 12 21 12 21Z',
    mark: 'M7.2 11.2 6.7 7.4l3 2.2h4.6l3-2.2-.5 3.8v2.1c0 2.2-9.6 2.2-9.6 0v-2.1Zm2.3.5h1v1.2h-1Zm4 0h1v1.2h-1Z',
  }),
  play: Object.freeze({
    kind: 'play',
    title: '玩耍小球',
    caption: '这枚贴纸表示本次访问里完成过一次固定玩耍类别。',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z',
    mark: 'M7 9c2.4-.2 4.4 1 6.5 3.7m-7 1.1c2.1-.1 3.7 1.1 4.8 3m1.2-12.3c-1.7 2.6-1.1 4.7 1.5 6m2.7-3.6c-2.2 2.3-2.1 4.3-.1 6.3m-2.2 2c1.3.4 2.7 1.2 3.4 2.4',
  }),
  keepsake: Object.freeze({
    kind: 'keepsake',
    title: '一刻纪念',
    caption: '这枚贴纸表示本次访问里完成过一次固定纪念物制作。',
    path: 'M5 3h14v18H5zM8 6h8v5H8zM8 14h2m2 0h4m-8 3h8',
    mark: 'm12 7 .8 1.8 2 .2-1.5 1.3.5 2-1.8-1-1.8 1 .5-2-1.5-1.3 2-.2L12 7Z',
  }),
})

/** A single authored replay variation stays inside the existing keepsake category. */
export const VISITOR_ACTIVITY_REPLAY_STICKER_ART: VisitorActivityStickerArt = Object.freeze({
  kind: 'keepsake',
  title: '推箱回放章',
  caption: '这枚贴纸表示你在本次访问中明确确认完成了一次毛线推箱只读回放；它不是游戏成绩，也不会保存牌局。',
  path: 'M4 5h16v14H4zM7 8h4v4H7zm6 0h4v4h-4zm-6 6h10v2H7z',
  mark: 'm8 15 2-3 2 1.5 2-4 2 5.5H8Z',
})

const REPLAY_BOARD_LABELS: Readonly<Record<VisitorActivityReplayBoardId, string>> = Object.freeze({
  porch: '门廊归位', window: '窗边转弯', alcove: '休息角',
})
const definitions = new Map(VISITOR_ACTIVITY_DEFINITIONS.map(definition => [definition.kind, definition]))
const validFilters = new Set<VisitorActivityAlbumFilter>(VISITOR_ACTIVITY_ALBUM_FILTERS.map(item => item.value))

function stickerArtForEntry(entry: VisitorActivityEntry): VisitorActivityStickerArt {
  if (entry.kind === 'keepsake' && entry.source === 'yarn-push-replay' && isVisitorActivityReplayBoardId(entry.replayBoardId)) {
    const boardLabel = REPLAY_BOARD_LABELS[entry.replayBoardId]
    return Object.freeze({
      ...VISITOR_ACTIVITY_REPLAY_STICKER_ART,
      caption: `${VISITOR_ACTIVITY_REPLAY_STICKER_ART.caption}固定题目「${boardLabel}」。`,
    })
  }
  return VISITOR_ACTIVITY_STICKER_ART[entry.kind]
}

export function isVisitorActivityAlbumFilter(value: unknown): value is VisitorActivityAlbumFilter {
  return typeof value === 'string' && validFilters.has(value as VisitorActivityAlbumFilter)
}

/** Accept the canonical visit log only; labels and artwork always come from the fixed catalog. */
export function visitorActivityAlbumItems(
  entries: readonly VisitorActivityEntry[],
  filter: VisitorActivityAlbumFilter = 'all',
): readonly VisitorActivityAlbumItem[] {
  if (!Array.isArray(entries) || !isVisitorActivityAlbumFilter(filter)) return Object.freeze([])
  const seen = new Set<number>()
  const items: VisitorActivityAlbumItem[] = []
  for (const entry of entries.slice(0, VISITOR_ACTIVITY_CAPACITY)) {
    if (!entry || typeof entry !== 'object' || !Number.isSafeInteger(entry.id) || entry.id < 1
      || !isVisitorActivityKind(entry.kind) || seen.has(entry.id)) continue
    seen.add(entry.id)
    if (filter !== 'all' && entry.kind !== filter) continue
    const kind = entry.kind as VisitorActivityKind
    const definition = definitions.get(kind)
    const art = stickerArtForEntry(entry)
    if (!definition || !art) continue
    items.push(Object.freeze({
      id: entry.id,
      kind,
      label: definition.label,
      title: art.title,
      caption: art.caption,
      path: art.path,
      mark: art.mark,
      position: items.length + 1,
      ...(entry.source === 'yarn-push-replay' && isVisitorActivityReplayBoardId(entry.replayBoardId)
        ? { source: entry.source, replayBoardId: entry.replayBoardId } : {}),
    }))
  }
  return Object.freeze(items)
}

export function visitorActivityAlbumCounts(
  entries: readonly VisitorActivityEntry[],
): Readonly<Record<VisitorActivityKind, number>> {
  const counts: Record<VisitorActivityKind, number> = { explore: 0, care: 0, play: 0, keepsake: 0 }
  for (const entry of visitorActivityAlbumItems(entries, 'all')) counts[entry.kind]++
  return Object.freeze(counts)
}

export function visitorActivityAlbumSummary(
  entries: readonly VisitorActivityEntry[],
  filter: VisitorActivityAlbumFilter = 'all',
): VisitorActivityAlbumSummary {
  const safeFilter = isVisitorActivityAlbumFilter(filter) ? filter : 'all'
  const allItems = visitorActivityAlbumItems(entries, 'all')
  const visibleItems = safeFilter === 'all' ? allItems : allItems.filter(item => item.kind === safeFilter)
  const counts = visitorActivityAlbumCounts(entries)
  const filteredCounts: Record<VisitorActivityKind, number> = { explore: 0, care: 0, play: 0, keepsake: 0 }
  for (const item of visibleItems) filteredCounts[item.kind]++
  return Object.freeze({
    total: allItems.length,
    visible: visibleItems.length,
    filter: safeFilter,
    counts,
    filteredCounts: Object.freeze(filteredCounts),
  })
}

export function visitorActivityAlbumNavigation(
  entries: readonly VisitorActivityAlbumItem[],
  selectedId: number | null,
): VisitorActivityAlbumNavigation {
  const index = entries.findIndex(entry => entry.id === selectedId)
  if (index < 0) return Object.freeze({ index: -1, count: entries.length, canPrevious: false, canNext: false, previousId: null, nextId: null })
  return Object.freeze({
    index,
    count: entries.length,
    canPrevious: index > 0,
    canNext: index + 1 < entries.length,
    previousId: index > 0 ? entries[index - 1]!.id : null,
    nextId: index + 1 < entries.length ? entries[index + 1]!.id : null,
  })
}

/** Keep a selected card only while it remains present in the visible projection. */
export function visitorActivityAlbumSelection(
  entries: readonly VisitorActivityAlbumItem[],
  selectedId: number | null,
): VisitorActivityAlbumItem | null {
  if (!Number.isSafeInteger(selectedId) || selectedId === null) return null
  return entries.find(entry => entry.id === selectedId) ?? null
}

export function visitorActivityAlbumMove(
  entries: readonly VisitorActivityAlbumItem[],
  selectedId: number | null,
  direction: -1 | 1,
): number | null {
  if (direction !== -1 && direction !== 1) return selectedId
  const navigation = visitorActivityAlbumNavigation(entries, selectedId)
  return direction === -1 ? navigation.previousId : navigation.nextId
}

export function visitorActivityAlbumFilterLabel(filter: VisitorActivityAlbumFilter): string {
  return VISITOR_ACTIVITY_ALBUM_FILTERS.find(option => option.value === filter)?.label ?? '全部贴纸'
}

export function visitorActivityAlbumStatus(
  summary: VisitorActivityAlbumSummary,
): string {
  const parts = VISITOR_ACTIVITY_KINDS.map(kind => `${definitions.get(kind)!.label} ${summary.filteredCounts[kind]}`)
  return `本次访问已记录 ${summary.total} / ${VISITOR_ACTIVITY_CAPACITY} 张；${visitorActivityAlbumFilterLabel(summary.filter)}显示 ${summary.visible} 张。${parts.join('、')}。浏览贴纸不会新增记录。`
}
