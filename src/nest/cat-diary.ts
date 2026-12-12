import { sampleCatRoutine, type CatRoutineActivity } from './cat-routine.ts'
import { isDaytime } from './garden-time.ts'
import { sampleRoomWeather, type RoomWeatherKind } from './room-weather.ts'
import type { RoomSeason } from './room-atmosphere.ts'

export const CAT_DIARY_LABEL = '原创虚构小故事 · 按访客本地时间选段'
export const CAT_DIARY_NOTICE = '预写故事，不是场景行为记录、AI 生成或私密手账；季节取本地月份，非实时天气。不上传、不保存。'
export const MAX_CAT_DIARY_EARLIER_ENTRIES = 3

export interface CatDiaryEntry {
  readonly id: string
  /** Minute of the visitor's local calendar day, not an elapsed duration. */
  readonly startMinute: number
  readonly timeLabel: string
  readonly activity: CatRoutineActivity
  readonly isDay: boolean
  readonly title: string
  readonly text: string
}

export interface CatDiaryDay {
  /** Local calendar date; intentionally not derived from UTC/toISOString(). */
  readonly dateKey: string
  readonly dateLabel: string
  readonly season: RoomSeason
  readonly weather: RoomWeatherKind
  readonly weatherLabel: string
  readonly current: CatDiaryEntry
  /** At most three earlier story slots today; never future entries or visit history. */
  readonly earlier: readonly CatDiaryEntry[]
}

// Union of routine boundaries and the shared 07:00/19:00 daylight boundaries.
// Activities themselves always come from sampleCatRoutine, not a second schedule.
const SLOT_STARTS = [0, 360, 420, 440, 600, 960, 1080, 1100, 1140, 1260, 1320] as const
const STORIES: Readonly<Record<CatRoutineActivity, readonly { title: string; text: string }[]>> = {
  sleep: [
    { title: '把梦叠成一小团', text: '麦麦把爪子藏在胸前，尾巴圈成一道软软的边。梦里的毛线球滚得很慢，等醒来再追也不迟。' },
    { title: '给安静留个座位', text: '麦麦选好一个舒服的角落，郑重地闭上眼睛。屋子里的小声音都有了位置，只有呼噜声可以随便躺。' },
    { title: '今天的梦很轻', text: '麦麦在梦里捡到一片羽毛，走一步就飘一下。它决定暂时不回头，好让这段轻轻的路再长一点。' },
  ],
  wake: [
    { title: '慢半拍也很好', text: '麦麦伸出一只爪子，又收回来想了想。今天的第一件大事，是把身旁那一点空地认真看一遍。' },
    { title: '小屋巡视员', text: '麦麦抬起耳朵，听见小屋安安静静地待着。没有什么需要赶紧完成，它便把这次巡视算作圆满。' },
    { title: '等一个小小的开始', text: '麦麦坐得端端正正，胡须像两排小书签。它还没决定要去哪里，只觉得和小屋一起醒着就很好。' },
  ],
  play: [
    { title: '毛线球的短途旅行', text: '麦麦轻轻拨了一下毛线球，看它越过地板上的一道木纹。路程虽然短，也值得伏低身子，认真迎接它回来。' },
    { title: '一场没有输赢的追逐', text: '麦麦追着自己的小影子转了半圈，又忽然停下。影子也停下了，它觉得对方是个很有礼貌的玩伴。' },
    { title: '把好奇放在爪尖', text: '麦麦用爪尖碰了碰想象中的小纸团。纸团没有说话，它就歪着头，替这个新朋友想了一个圆圆的名字。' },
  ],
  feed: [
    { title: '饭点的小仪式', text: '故事里的麦麦低下头，把饭点过成一个慢慢的小仪式。吃完还要认真舔舔嘴角，才算给这段时光画上句号。' },
    { title: '留一点香气给小屋', text: '故事里的饭点到了，麦麦暂时放下所有探险。它想，等肚子暖起来，再去看看那颗没有滚远的毛线球。' },
    { title: '不用着急的一口', text: '麦麦在故事里吃得很专心，连耳朵都放松下来。那些还没开始的小游戏，愿意在旁边多等它一会儿。' },
  ],
}
const SEASON_LINES: Readonly<Record<RoomSeason, string>> = {
  spring: '月份插画里落着细雨，麦麦给每一道雨线都留了一个安静的位置。',
  summer: '月份插画里的云慢慢铺开，麦麦想把最柔软的一朵留在窗边。',
  autumn: '月份插画里的云下添了几片秋叶，麦麦在心里数到第三片就忘了数。',
  winter: '月份插画里的雪轻轻落下，麦麦把这片白色当作寄给小屋的信。',
}
const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Pure, bounded selection of authored fiction. The caller owns the clock and must
 * supply a Date. Invalid dates return null, never a made-up date or clock fallback.
 * No randomness, timers, storage, private journal data or scene state is consulted.
 */
export function sampleCatDiary(date: Date): CatDiaryDay | null {
  if (!Number.isFinite(date.getTime())) return null
  const year = date.getFullYear(), month = date.getMonth() + 1, day = date.getDate()
  const dateKey = `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`
  const weather = sampleRoomWeather(date)
  const minute = date.getHours() * 60 + date.getMinutes()
  const nextSlot = SLOT_STARTS.findIndex(start => start > minute)
  const slotIndex = nextSlot === -1 ? SLOT_STARTS.length - 1 : nextSlot - 1
  const variant = Math.abs(year * 372 + month * 31 + day) % 3

  function entry(index: number): CatDiaryEntry {
    const startMinute = SLOT_STARTS[index]!
    const local = new Date(date.getTime())
    local.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0)
    const { activity } = sampleCatRoutine(local)
    const isDay = isDaytime(local)
    const story = STORIES[activity][variant]!
    return {
      id: `${dateKey}:${startMinute}`,
      startMinute,
      timeLabel: `${pad(Math.floor(startMinute / 60))}:${pad(startMinute % 60)}`,
      activity,
      isDay,
      title: story.title,
      text: `${story.text}${SEASON_LINES[weather.season]}${isDay ? '这是日光里的一个小片段。' : '这是夜色里的一个小片段。'}`,
    }
  }

  return {
    dateKey,
    dateLabel: `${year} 年 ${month} 月 ${day} 日`,
    season: weather.season,
    weather: weather.kind,
    weatherLabel: weather.label,
    current: entry(slotIndex),
    earlier: SLOT_STARTS.slice(Math.max(0, slotIndex - MAX_CAT_DIARY_EARLIER_ENTRIES), slotIndex)
      .map((_, index) => entry(Math.max(0, slotIndex - MAX_CAT_DIARY_EARLIER_ENTRIES) + index)),
  }
}
