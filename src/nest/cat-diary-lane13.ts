import { sampleCatDiary } from './cat-diary.ts'
import type { CatRoutineActivity } from './cat-routine.ts'
import type { RoomSeason } from './room-atmosphere.ts'

export const CAT_DIARY_LANE13_LABEL = '成长小笺 · 原创虚构续篇'
export const CAT_DIARY_LANE13_NOTICE = '按访客本地时钟与月份选取预写故事；章节可以自由翻看，不代表真实成长、健康、访问或互动历史。不是 AI 生成或私密手账，月份插画不是实时天气。不上传、不保存，翻阅选择仅留在本次打开期间。'
export const CAT_DIARY_LANE13_CHAPTERS = Object.freeze([
  Object.freeze({ id: 'notice' as const, label: '学着发现' }),
  Object.freeze({ id: 'try' as const, label: '小小尝试' }),
  Object.freeze({ id: 'settle' as const, label: '慢慢安心' }),
])
export type CatDiaryLane13ChapterId = typeof CAT_DIARY_LANE13_CHAPTERS[number]['id']

export interface CatDiaryLane13Page {
  readonly id: string
  readonly dateKey: string
  readonly dateLabel: string
  readonly timeLabel: string
  readonly isDay: boolean
  readonly activity: CatRoutineActivity
  readonly season: RoomSeason
  readonly weatherLabel: string
  readonly chapter: CatDiaryLane13ChapterId
  readonly label: string
  readonly title: string
  readonly paragraphs: readonly string[]
}

// These are parallel authored readings, NOT milestones unlocked by scene events.
// No care snapshot, user text, private entry or elapsed visit time is accepted.
const STORIES: Readonly<Record<CatRoutineActivity, Readonly<Record<CatDiaryLane13ChapterId, readonly [string, string]>>>> = {
  sleep: {
    notice: ['梦的边边', '故事里的麦麦发现，蜷起来时，尾巴刚好可以给爪尖围一道边。它从前总想把梦追完，这一回却决定先听听安静。'],
    try: ['把追逐留到醒来', '梦里的纸球滚到了远处，麦麦没有急着追。它试着把那条小路折进梦里，像夹一枚书签，等下次醒来再接着走。'],
    settle: ['允许故事停一停', '麦麦给没有追完的梦留了一个省略号。故事不必每次都写到结尾，小小的停顿，也能是它学会的一件温柔的事。'],
  },
  wake: {
    notice: ['重新认识一条木纹', '故事里的麦麦望着脚边的木纹，觉得它像一条没有名字的小河。同一个角落，多看一眼，就能长出一个新的问题。'],
    try: ['给好奇留一点空地', '麦麦想给这条想象中的小河搭一座桥。它先把一只爪子放在旁边，又轻轻收回；没有搭成也没关系，想象已经走过了一遍。'],
    settle: ['没有答案的巡视', '麦麦仍没想好小河通往哪里，却不再急着找答案。它把这个问题留给小屋，自己端端正正坐着，像陪一位慢慢说话的朋友。'],
  },
  play: {
    notice: ['木纹另一边的朋友', '故事里的麦麦看着毛线球停在木纹旁边。它忽然发现，游戏不只有追到的那一下，还有蹲下来等待的这一小会儿。'],
    try: ['不用每次都追上', '麦麦试着只拨一下毛线球，再给它留出滚回来的地方。它没给这场游戏算输赢，只记得故事里的弧线圆圆的，很好看。'],
    settle: ['把空地还给安静', '毛线球停下时，麦麦也停了下来。故事里的它学会不把每一块空地都变成赛场；玩过之后，安静也值得被好好迎接。'],
  },
  feed: {
    notice: ['一段慢下来的饭点', '在这段预写故事里，麦麦暂时放下探险，认真对待饭点的小仪式。远处的毛线球没有催它，地板上的光也没有。'],
    try: ['给句号留个位置', '故事里的麦麦吃完后没有立刻跑开，而是慢慢整理嘴角。它想试试，给一件小事留足收尾的时间，会不会像写好一个圆圆的句号。'],
    settle: ['下一场探险可以等', '麦麦在故事里给下一场探险留了一点余白。今天新学会的，不是更快地走到哪里，而是知道小屋愿意等它慢慢开始。'],
  },
}
const SEASON_ENDINGS: Readonly<Record<RoomSeason, string>> = {
  spring: '本地月份选出的春日插画里，细雨像没有写完的短句；麦麦把故事的新一页留给一点点好奇。',
  summer: '本地月份选出的夏日插画里，云朵有很宽的边；麦麦想，长大也许可以像云一样，不必急着定下形状。',
  autumn: '本地月份选出的秋日插画里，叶子绕了一个小圈；麦麦觉得，绕一点路，也能找到自己的落点。',
  winter: '本地月份选出的冬日插画里，雪花留着小小的间隔；麦麦把这份从容夹进故事，等下一次翻开。',
}

/** Pure extension of the existing authored diary. Caller replaces Date on opening;
 * no autonomous clock, scene input, growth bookkeeping or restore API is involved.
 * Unknown chapters and invalid Dates fail closed instead of selecting arbitrary data.
 */
export function sampleCatDiaryLane13(date: Date, chapter?: unknown): CatDiaryLane13Page | null {
  // The omitted chapter is the card's initial reading; an explicit undefined is
  // invalid input and must not silently select a story.
  const requestedChapter = arguments.length < 2 ? 'notice' : chapter
  const definition = CAT_DIARY_LANE13_CHAPTERS.find(item => item.id === requestedChapter)
  if (!definition) return null
  const diary = sampleCatDiary(date)
  if (!diary) return null
  const [title, text] = STORIES[diary.current.activity][definition.id]
  return Object.freeze({
    id: `${diary.current.id}:${definition.id}`,
    dateKey: diary.dateKey,
    dateLabel: diary.dateLabel,
    timeLabel: diary.current.timeLabel,
    isDay: diary.current.isDay,
    activity: diary.current.activity,
    season: diary.season,
    weatherLabel: diary.weatherLabel,
    chapter: definition.id,
    label: definition.label,
    title,
    paragraphs: Object.freeze([text, SEASON_ENDINGS[diary.season]]),
  })
}
