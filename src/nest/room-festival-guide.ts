import type { RoomFestival } from './room-festivals.ts'

export interface RoomFestivalGuide {
  readonly id: RoomFestival
  readonly label: string
  readonly motif: string
  readonly inspiration: string
  readonly preview: string
}

/** Authored inspiration for the three existing choices, not a holiday calendar. */
export const ROOM_FESTIVAL_GUIDE: readonly RoomFestivalGuide[] = Object.freeze([
  Object.freeze({
    id: 'none',
    label: '无装饰',
    motif: '收起春日小花与冬日雪花',
    inspiration: '留白灵感：把节日的热闹暂时收好，让熟悉的房间安静陪伴。',
    preview: '应用后收起春日花朵与冬日雪花，不改变房间里的其他摆设。',
  }),
  Object.freeze({
    id: 'spring',
    label: '春日',
    motif: '现有墙面小花',
    inspiration: '春日灵感：以花瓣与新叶写一张迎春的小笺，留住相聚时的轻快。',
    preview: '应用后只展示现有的墙面小花装饰，不新增花束、灯光或其他物件。',
  }),
  Object.freeze({
    id: 'winter',
    label: '冬日',
    motif: '现有墙面雪花',
    inspiration: '冬日灵感：把六角雪花当作团聚的纸饰，为平常的一天留一点温柔。',
    preview: '应用后只展示现有的墙面雪花装饰，不代表真实降雪，也不改变室内昼夜。',
  }),
] satisfies RoomFestivalGuide[])

export function roomFestivalGuide(value: unknown): RoomFestivalGuide | null {
  return ROOM_FESTIVAL_GUIDE.find(option => option.id === value) ?? null
}

export interface RoomFestivalComparison {
  readonly current: RoomFestivalGuide
  readonly proposed: RoomFestivalGuide
  readonly changed: boolean
}

/** Text-only comparison for any pair of the three existing themes. */
export function roomFestivalComparison(current: unknown, proposed: unknown): RoomFestivalComparison | null {
  const currentGuide = roomFestivalGuide(current)
  const proposedGuide = roomFestivalGuide(proposed)
  if (!currentGuide || !proposedGuide) return null
  return Object.freeze({ current: currentGuide, proposed: proposedGuide, changed: currentGuide.id !== proposedGuide.id })
}

export interface RoomFestivalCatalogEntry {
  readonly guide: RoomFestivalGuide
  readonly current: boolean
  readonly effects: RoomFestivalApplicationChecklist
  readonly summary: {
    readonly removedCount: number
    readonly shownCount: number
    readonly unchangedCategoryCount: number
  }
}

/** Compare checklist-derived effects and conditions without choosing a preview or consulting a calendar. */
export function roomFestivalCatalogComparison(current: unknown, disabled = false): readonly RoomFestivalCatalogEntry[] | null {
  if (!roomFestivalGuide(current)) return null
  return Object.freeze(ROOM_FESTIVAL_GUIDE.map(guide => {
    const effects = roomFestivalApplicationChecklist(current, guide.id, disabled)!
    const summary = Object.freeze({
      removedCount: effects.removed.length,
      shownCount: effects.shown.length,
      unchangedCategoryCount: effects.unchanged.length,
    })
    return Object.freeze({ guide, current: !effects.changed, effects, summary })
  }))
}

export interface RoomFestivalApplicationChecklist {
  readonly changed: boolean
  readonly removed: readonly RoomFestivalGuide[]
  readonly shown: readonly RoomFestivalGuide[]
  readonly unchanged: readonly string[]
  readonly conditions: readonly { readonly id: string; readonly label: string; readonly met: boolean }[]
}

const UNCHANGED_ROOM_CONTENT = Object.freeze([
  '家具位置与墙饰布局不变',
  '书架、藏书与阅读内容不变',
  '猫的装扮、作息与互动状态不变',
  '真实时钟、庭院时段与室内昼夜不变',
])

/** Read-only visibility effects, not a scene command or evidence of application. */
export function roomFestivalApplicationChecklist(
  current: unknown,
  proposed: unknown,
  disabled = false,
): RoomFestivalApplicationChecklist | null {
  const comparison = roomFestivalComparison(current, proposed)
  if (!comparison) return null
  const { changed } = comparison
  return Object.freeze({
    changed,
    removed: Object.freeze(changed && comparison.current.id !== 'none' ? [comparison.current] : []),
    shown: Object.freeze(changed && comparison.proposed.id !== 'none' ? [comparison.proposed] : []),
    unchanged: UNCHANGED_ROOM_CONTENT,
    conditions: Object.freeze([
      Object.freeze({ id: 'different', label: '拟议主题与当前主题不同；相同主题不执行变更', met: changed }),
      Object.freeze({ id: 'enabled', label: '面板可用且未停用', met: !disabled }),
      Object.freeze({ id: 'confirm', label: '仍须再次明确点击“应用主题”；预览与清单不会自动应用', met: false }),
    ]),
  })
}

/** Only an explicit, enabled application may commit a different existing theme. */
export function roomFestivalCommitId(
  selected: RoomFestival,
  preview: unknown,
  disabled = false,
): RoomFestival | null {
  const option = roomFestivalGuide(preview)
  return !disabled && option && option.id !== selected ? option.id : null
}
