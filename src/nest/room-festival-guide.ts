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

/** Only an explicit, enabled application may commit a different existing theme. */
export function roomFestivalCommitId(
  selected: RoomFestival,
  preview: unknown,
  disabled = false,
): RoomFestival | null {
  const option = roomFestivalGuide(preview)
  return !disabled && option && option.id !== selected ? option.id : null
}
