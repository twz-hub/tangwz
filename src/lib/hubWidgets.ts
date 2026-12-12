export type HubPomoPresetKey = 'focus-25' | 'deep-45' | 'short-break-5' | 'long-break-15'

export interface HubPomoPreset {
  key: HubPomoPresetKey
  label: string
  seconds: number
  mode: 'focus' | 'break'
}

export const HUB_POMO_PRESETS: ReadonlyArray<HubPomoPreset> = [
  { key: 'focus-25', label: '专注 25m', seconds: 25 * 60, mode: 'focus' },
  { key: 'deep-45', label: '深度 45m', seconds: 45 * 60, mode: 'focus' },
  { key: 'short-break-5', label: '小憩 5m', seconds: 5 * 60, mode: 'break' },
  { key: 'long-break-15', label: '长休 15m', seconds: 15 * 60, mode: 'break' },
]

export function formatPomoClock(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const m = String(Math.floor(safe / 60)).padStart(2, '0')
  const s = String(safe % 60).padStart(2, '0')
  return `${m}:${s}`
}

export interface HubFocusRecord {
  date: string
  sessions: number
  focusMinutes: number
}

export function recordFocusCompletion(
  current: HubFocusRecord | null,
  dateKey: string,
  durationSeconds: number,
): HubFocusRecord {
  const addedMinutes = Math.max(1, Math.round(Math.max(0, durationSeconds) / 60))
  if (current && current.date === dateKey) {
    return {
      date: dateKey,
      sessions: Math.max(0, Math.floor(current.sessions)) + 1,
      focusMinutes: Math.max(0, Math.floor(current.focusMinutes)) + addedMinutes,
    }
  }
  return {
    date: dateKey,
    sessions: 1,
    focusMinutes: addedMinutes,
  }
}

export type HubQuoteCategory = 'all' | 'warm' | 'love' | 'calm'

export interface HubQuoteItem {
  id: string
  text: string
  category: Exclude<HubQuoteCategory, 'all'>
}

export const HUB_QUOTES_V2: ReadonlyArray<HubQuoteItem> = [
  { id: 'q-shine', text: '把普通的日子过得闪闪发光', category: 'warm' },
  { id: 'q-pace', text: '慢慢来，一切都会如期而至', category: 'calm' },
  { id: 'q-wind', text: '风吹过的时候，记得抬头看看天', category: 'calm' },
  { id: 'q-meal', text: '今天也要好好吃饭，好好休息', category: 'warm' },
  { id: 'q-meet', text: '山海自有归期，风雨自有相逢', category: 'love' },
  { id: 'q-sunset', text: '想和你一起看每一个傍晚的晚霞', category: 'love' },
  { id: 'q-trivial', text: '碎碎念念的日常，都藏着长长久久的喜欢', category: 'love' },
  { id: 'q-tea', text: '泡一杯热茶，给忙碌的心留白片刻', category: 'calm' },
  { id: 'q-pocket', text: '收集今日份的小确幸，揣进温柔的口袋里', category: 'warm' },
  { id: 'q-moon', text: '月亮不会奔你而来，但我永远向你倾斜', category: 'love' },
  { id: 'q-breeze', text: '允许自己慢半拍，松弛地度过这个下午', category: 'calm' },
  { id: 'q-light', text: '愿你眼里有光，心里有爱，脚下有远方', category: 'warm' },
]

export function filterHubQuotes(
  category: HubQuoteCategory,
  favoritesOnly = false,
  favoriteIds: readonly string[] = [],
): HubQuoteItem[] {
  const favSet = new Set(favoriteIds)
  return HUB_QUOTES_V2.filter((item) => {
    if (category !== 'all' && item.category !== category) return false
    if (favoritesOnly && !favSet.has(item.id)) return false
    return true
  })
}

export function toggleQuoteFavorite(
  favoriteIds: readonly string[],
  quoteId: string,
): string[] {
  const trimmed = quoteId.trim()
  if (!trimmed) return [...favoriteIds]
  if (favoriteIds.includes(trimmed)) {
    return favoriteIds.filter((id) => id !== trimmed)
  }
  return [...favoriteIds, trimmed]
}

export interface HubCountdownSummary {
  daysTogether: number
  nextAnniversaryYears: number
  nextAnniversaryDate: string
  daysUntilAnniversary: number
  nextMilestoneDays: number
  daysUntilMilestone: number
  milestoneProgressPct: number
}

const BASE_MILESTONES = [
  100, 200, 300, 365, 500, 520, 600, 700, 730, 800, 900, 1000, 1095, 1200, 1314, 1500, 1825, 2000, 2500, 3000, 3650,
  5000, 5200, 10000,
]

function parseIsoDateParts(iso: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return [2023, 5, 20]
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || m < 1 || m > 12 || d < 1 || d > 31) {
    return [2023, 5, 20]
  }
  return [y, m, d]
}

function daysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
}

function makeSafeUtcDate(year: number, month1Based: number, day: number): { utc: number; iso: string } {
  const safeDay = Math.min(day, daysInUtcMonth(year, month1Based))
  const utc = Date.UTC(year, month1Based - 1, safeDay)
  const iso = `${String(year).padStart(4, '0')}-${String(month1Based).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`
  return { utc, iso }
}

export function computeHubCountdownSummary(
  anniversaryIso: string,
  now: Date = new Date(),
): HubCountdownSummary {
  const [startY, startM, startD] = parseIsoDateParts(anniversaryIso || '2023-05-20')
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceUtc = Date.UTC(startY, startM - 1, startD)
  const daysTogether = Math.max(1, Math.floor((todayUtc - sinceUtc) / 86_400_000) + 1)

  const curYear = now.getFullYear()
  let nextAnniversaryYears = Math.max(1, curYear - startY)
  let candidate = makeSafeUtcDate(startY + nextAnniversaryYears, startM, startD)
  if (candidate.utc < todayUtc) {
    nextAnniversaryYears += 1
    candidate = makeSafeUtcDate(startY + nextAnniversaryYears, startM, startD)
  }
  const daysUntilAnniversary = Math.max(0, Math.round((candidate.utc - todayUtc) / 86_400_000))

  let prevMilestone = 0
  let nextMilestoneDays = 0
  for (const m of BASE_MILESTONES) {
    if (m >= daysTogether) {
      nextMilestoneDays = m
      break
    }
    prevMilestone = m
  }
  if (nextMilestoneDays === 0) {
    const step = 500
    nextMilestoneDays = Math.ceil((daysTogether + 1) / step) * step
    prevMilestone = nextMilestoneDays - step
  }

  const daysUntilMilestone = Math.max(0, nextMilestoneDays - daysTogether)
  const span = Math.max(1, nextMilestoneDays - prevMilestone)
  const rawPct = Math.round(((daysTogether - prevMilestone) / span) * 100)
  const milestoneProgressPct = Math.min(100, Math.max(0, rawPct))

  return {
    daysTogether,
    nextAnniversaryYears,
    nextAnniversaryDate: candidate.iso,
    daysUntilAnniversary,
    nextMilestoneDays,
    daysUntilMilestone,
    milestoneProgressPct,
  }
}

export type HubMoodKey = 'sunny' | 'cozy' | 'sparkle' | 'calm' | 'miss'

export interface HubMoodOption {
  key: HubMoodKey
  icon: string
  label: string
}

export const HUB_MOOD_OPTIONS: ReadonlyArray<HubMoodOption> = [
  { key: 'sunny', icon: '☀', label: '明朗' },
  { key: 'cozy', icon: '☕', label: '惬意' },
  { key: 'sparkle', icon: '✦', label: '闪光' },
  { key: 'calm', icon: '🍃', label: '平静' },
  { key: 'miss', icon: '♥', label: '想念' },
]

export interface HubDailyState {
  date: string
  mood: HubMoodKey
  memo: string
  focusSessions: number
  focusMinutes: number
}

const VALID_MOODS = new Set<HubMoodKey>(['sunny', 'cozy', 'sparkle', 'calm', 'miss'])

export function normalizeHubDailyState(raw: unknown, todayKey: string): HubDailyState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : ''
  const isSameDay = rawDate === todayKey
  const rawMood = typeof obj.mood === 'string' && VALID_MOODS.has(obj.mood as HubMoodKey)
    ? (obj.mood as HubMoodKey)
    : 'cozy'
  const rawMemo = typeof obj.memo === 'string' ? obj.memo.trim().slice(0, 80) : ''
  const rawSessions = typeof obj.focusSessions === 'number' && Number.isFinite(obj.focusSessions)
    ? Math.max(0, Math.floor(obj.focusSessions))
    : 0
  const rawMinutes = typeof obj.focusMinutes === 'number' && Number.isFinite(obj.focusMinutes)
    ? Math.max(0, Math.floor(obj.focusMinutes))
    : 0

  return {
    date: todayKey,
    mood: isSameDay ? rawMood : 'cozy',
    memo: rawMemo,
    focusSessions: isSameDay ? rawSessions : 0,
    focusMinutes: isSameDay ? rawMinutes : 0,
  }
}
