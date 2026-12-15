import { CAT_ROUTINE_SCHEDULE } from './cat-routine.ts'

/**
 * Read-only, visit-local presentation of the cat's current scene state.
 *
 * The sampler deliberately accepts unknown strings at its boundary because the
 * values are commonly forwarded from scene objects. It returns only fixed
 * labels from the maps below; scene/user text is never rendered directly.
 */
export interface CatStatusInput {
  readonly available: boolean
  readonly behavior?: string
  readonly mood?: string
  readonly routine?: string
  readonly routineDate?: Date
  readonly seasonalTitle?: string
  readonly care?: readonly string[]
}

/** Alias kept descriptive for callers that treat the argument as a sample. */
export type CatStatusSampleInput = CatStatusInput

export interface CatRoutineCalendarSnapshot {
  /** Local civil date copied from the scene's reusable frame Date. */
  readonly dateLabel: string
  readonly weekday: number
  readonly minuteOfDay: number
  readonly minuteLabel: string
  readonly slot: (typeof CAT_ROUTINE_SCHEDULE)[number]
}

export interface CatStatusSnapshot {
  readonly available: boolean
  readonly availabilityLabel: string
  readonly behaviorLabel: string
  readonly moodLabel: string
  readonly routineLabel: string
  readonly routineCalendar: CatRoutineCalendarSnapshot | null
  readonly seasonalLabel: string
  readonly careLabels: readonly string[]
}

export const CAT_ROUTINE_WEEKDAYS = Object.freeze(['日', '一', '二', '三', '四', '五', '六'] as const)
export const CAT_STATUS_UNKNOWN = '未知'

function sampleRoutineCalendar(value: unknown, available: boolean): CatRoutineCalendarSnapshot | null {
  if (!available) return null
  let weekday: number, minuteOfDay: number, dateLabel: string
  try {
    if (!Number.isFinite(Date.prototype.getTime.call(value))) return null
    const year = Date.prototype.getFullYear.call(value)
    const month = Date.prototype.getMonth.call(value) + 1
    const day = Date.prototype.getDate.call(value)
    dateLabel = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    weekday = Date.prototype.getDay.call(value)
    minuteOfDay = Date.prototype.getHours.call(value) * 60 + Date.prototype.getMinutes.call(value)
  } catch { return null }
  const slot = CAT_ROUTINE_SCHEDULE.find(item => minuteOfDay >= item.startMinute && minuteOfDay < item.endMinute)
  if (!slot || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null
  const hour = Math.floor(minuteOfDay / 60)
  const minute = minuteOfDay % 60
  return Object.freeze({
    dateLabel,
    weekday,
    minuteOfDay,
    minuteLabel: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    slot,
  })
}

const AVAILABILITY_LABELS = Object.freeze({
  available: '场景可用',
  unavailable: '场景暂不可用',
})

const BEHAVIOR_LABELS: Readonly<Record<string, string>> = Object.freeze({
  idle: '安静待着',
  groom: '整理毛发',
  stretch: '伸展身体',
  lookAround: '观察四周',
  sleep: '睡觉',
  play: '玩耍',
})

const MOOD_LABELS: Readonly<Record<string, string>> = Object.freeze({
  calm: '平静',
  playful: '活泼',
  sleepy: '困倦',
  curious: '好奇',
  affectionate: '亲昵',
})

// Routine is never inferred from behavior or mood. The owner may supply the
// real sampled routine from getCatPresentation(); absent values remain unknown.
const ROUTINE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  sleep: '休息时段',
  wake: '清醒时段',
  play: '玩耍时段',
  feed: '进食姿态',
})

const SEASONAL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  '听一听花开': '听一听花开',
  '给树影让个位': '给树影让个位',
  '数到一片叶子': '数到一片叶子',
  '给尾巴暖一暖': '给尾巴暖一暖',
  '安静待一会儿': '安静待一会儿',
})

const CARE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  cat: '摸摸麦麦',
  feed: '喂食体验',
  wand: '逗猫棒',
  yarn: '毛线球',
})

function mappedLabel(value: unknown, labels: Readonly<Record<string, string>>): string {
  return typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value]! : CAT_STATUS_UNKNOWN
}

function sampleCare(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return Object.freeze([CAT_STATUS_UNKNOWN])
  const labels: string[] = []
  for (const item of value) {
    const label = mappedLabel(item, CARE_LABELS)
    if (label !== CAT_STATUS_UNKNOWN && !labels.includes(label)) labels.push(label)
  }
  return Object.freeze(labels.length ? labels : [CAT_STATUS_UNKNOWN])
}

/**
 * Convert scene-facing values into an immutable, allowlisted UI snapshot.
 * This function has no clock, timer, storage, network, or scene side effects.
 */
export function sampleCatStatus(input: CatStatusInput): CatStatusSnapshot {
  const available = input?.available === true
  return Object.freeze({
    available,
    availabilityLabel: available ? AVAILABILITY_LABELS.available : AVAILABILITY_LABELS.unavailable,
    behaviorLabel: mappedLabel(input?.behavior, BEHAVIOR_LABELS),
    moodLabel: mappedLabel(input?.mood, MOOD_LABELS),
    routineLabel: mappedLabel(input?.routine, ROUTINE_LABELS),
    routineCalendar: sampleRoutineCalendar(input?.routineDate, available),
    seasonalLabel: mappedLabel(input?.seasonalTitle, SEASONAL_LABELS),
    careLabels: sampleCare(input?.care),
  })
}
