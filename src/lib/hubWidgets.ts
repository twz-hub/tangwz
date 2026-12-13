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

/* -------------------------------------------------------------------------- */
/* Hub Widgets v3: Ambient Soundscape, Focus Streak Ledger & Couple Capsules  */
/* -------------------------------------------------------------------------- */

export type HubAmbientSceneKey =
  | 'off'
  | 'rain-window'
  | 'night-hearth'
  | 'cafe-breeze'
  | 'starlight-waves'

export interface HubAmbientScene {
  key: HubAmbientSceneKey
  label: string
  icon: string
  subtitle: string
  bpm: number
  accentColor: string
}

export const HUB_AMBIENT_SCENES: ReadonlyArray<HubAmbientScene> = [
  {
    key: 'off',
    label: '关闭',
    icon: '◌',
    subtitle: '静谧留白，不开启背景白噪音',
    bpm: 0,
    accentColor: '#94a3b8',
  },
  {
    key: 'rain-window',
    label: '窗边听雨',
    icon: '🌧',
    subtitle: '细雨轻叩玻璃，适合沉浸阅读与写作',
    bpm: 64,
    accentColor: '#60a5fa',
  },
  {
    key: 'night-hearth',
    label: '壁炉夜话',
    icon: '🔥',
    subtitle: '温暖柴火噼啪声，放松冬夜紧绷的神经',
    bpm: 58,
    accentColor: '#fb923c',
  },
  {
    key: 'cafe-breeze',
    label: '街角咖啡',
    icon: '☕',
    subtitle: '轻柔爵士与杯碟微响，保持轻快专注节奏',
    bpm: 78,
    accentColor: '#f472b6',
  },
  {
    key: 'starlight-waves',
    label: '星海潮声',
    icon: '🌊',
    subtitle: '远处潮汐拍岸与微风，适合放空与冥想',
    bpm: 52,
    accentColor: '#818cf8',
  },
]

export function formatAmbientMixSummary(
  sceneKey: HubAmbientSceneKey,
  volumePct = 65,
): string {
  const scene = HUB_AMBIENT_SCENES.find((s) => s.key === sceneKey) ?? HUB_AMBIENT_SCENES[0]!
  const safeVol = Number.isFinite(volumePct) ? Math.min(100, Math.max(0, Math.round(volumePct))) : 65
  if (scene.key === 'off' || safeVol === 0) {
    return '氛围白噪音：已关闭'
  }
  return `${scene.icon} ${scene.label} · ${scene.bpm} BPM · 音量 ${safeVol}%（${scene.subtitle}）`
}

export const HUB_HISTORY_STORAGE_KEY = 'tangwz:hub-focus-history-v3'
export const HUB_CAPSULE_STORAGE_KEY = 'tangwz:hub-couple-capsules-v3'

export interface HubFocusHistoryEntry {
  date: string
  focusMinutes: number
  focusSessions: number
  mood: HubMoodKey
  targetMinutes: number
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function sanitizeHubFocusHistory(
  raw: unknown,
  maxDays = 14,
): HubFocusHistoryEntry[] {
  if (!Array.isArray(raw)) return []
  const byDate = new Map<string, HubFocusHistoryEntry>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const date = typeof rec.date === 'string' ? rec.date.trim() : ''
    if (!ISO_DATE_RE.test(date)) continue
    const focusMinutes =
      typeof rec.focusMinutes === 'number' && Number.isFinite(rec.focusMinutes)
        ? Math.max(0, Math.floor(rec.focusMinutes))
        : 0
    const focusSessions =
      typeof rec.focusSessions === 'number' && Number.isFinite(rec.focusSessions)
        ? Math.max(0, Math.floor(rec.focusSessions))
        : 0
    const mood =
      typeof rec.mood === 'string' && VALID_MOODS.has(rec.mood as HubMoodKey)
        ? (rec.mood as HubMoodKey)
        : 'cozy'
    const targetMinutes =
      typeof rec.targetMinutes === 'number' && Number.isFinite(rec.targetMinutes)
        ? Math.min(360, Math.max(10, Math.floor(rec.targetMinutes)))
        : 60
    byDate.set(date, {
      date,
      focusMinutes,
      focusSessions,
      mood,
      targetMinutes,
    })
  }
  const limit = Math.max(1, Math.floor(maxDays))
  return [...byDate.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-limit)
}

export function upsertHubFocusHistory(
  history: readonly HubFocusHistoryEntry[],
  daily: HubDailyState,
  targetMinutes = 60,
  maxDays = 14,
): HubFocusHistoryEntry[] {
  const safeTarget = Number.isFinite(targetMinutes)
    ? Math.min(360, Math.max(10, Math.floor(targetMinutes)))
    : 60
  const base = sanitizeHubFocusHistory(history, Math.max(maxDays, 30))
  const dateKey = ISO_DATE_RE.test(daily.date.trim()) ? daily.date.trim() : '2026-12-12'
  const entry: HubFocusHistoryEntry = {
    date: dateKey,
    focusMinutes: Math.max(0, Math.floor(daily.focusMinutes || 0)),
    focusSessions: Math.max(0, Math.floor(daily.focusSessions || 0)),
    mood: VALID_MOODS.has(daily.mood) ? daily.mood : 'cozy',
    targetMinutes: safeTarget,
  }
  const filtered = base.filter((item) => item.date !== dateKey)
  filtered.push(entry)
  const limit = Math.max(1, Math.floor(maxDays))
  return filtered.sort((a, b) => a.date.localeCompare(b.date)).slice(-limit)
}

function shiftIsoDateDays(iso: string, deltaDays: number): string {
  const [y, m, d] = parseIsoDateParts(iso)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  const ry = String(dt.getUTCFullYear()).padStart(4, '0')
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const rd = String(dt.getUTCDate()).padStart(2, '0')
  return `${ry}-${rm}-${rd}`
}

export function computeHubFocusStreak(
  history: readonly HubFocusHistoryEntry[],
  todayKey: string,
): {
  streakDays: number
  weeklyMinutes: number
  weeklySessions: number
  goalMetToday: boolean
  goalProgressPct: number
  last7Days: Array<{ date: string; label: string; minutes: number; metGoal: boolean; mood: HubMoodKey }>
} {
  const safeToday = ISO_DATE_RE.test(todayKey.trim()) ? todayKey.trim() : '2026-12-12'
  const normalized = sanitizeHubFocusHistory(history, 30)
  const byDate = new Map(normalized.map((item) => [item.date, item]))

  let weeklyMinutes = 0
  let weeklySessions = 0
  const last7Days: Array<{
    date: string
    label: string
    minutes: number
    metGoal: boolean
    mood: HubMoodKey
  }> = []

  for (let offset = -6; offset <= 0; offset += 1) {
    const dKey = shiftIsoDateDays(safeToday, offset)
    const entry = byDate.get(dKey)
    const minutes = entry?.focusMinutes ?? 0
    const sessions = entry?.focusSessions ?? 0
    const target = entry?.targetMinutes ?? 60
    const metGoal = minutes >= target && target > 0
    weeklyMinutes += minutes
    weeklySessions += sessions
    last7Days.push({
      date: dKey,
      label: dKey.slice(5),
      minutes,
      metGoal,
      mood: entry?.mood ?? 'cozy',
    })
  }

  const todayEntry = byDate.get(safeToday)
  const todayMinutes = todayEntry?.focusMinutes ?? 0
  const todayTarget = Math.max(10, todayEntry?.targetMinutes ?? 60)
  const goalMetToday = todayMinutes >= todayTarget
  const goalProgressPct = Math.min(100, Math.max(0, Math.round((todayMinutes / todayTarget) * 100)))

  const isActive = (entry: HubFocusHistoryEntry | undefined): boolean =>
    Boolean(entry && (entry.focusMinutes > 0 || entry.focusSessions > 0))

  let streakDays = 0
  let cursor = isActive(todayEntry) ? safeToday : shiftIsoDateDays(safeToday, -1)
  for (let i = 0; i < 365; i += 1) {
    const entry = byDate.get(cursor)
    if (!isActive(entry)) break
    streakDays += 1
    cursor = shiftIsoDateDays(cursor, -1)
  }

  return {
    streakDays,
    weeklyMinutes,
    weeklySessions,
    goalMetToday,
    goalProgressPct,
    last7Days,
  }
}

export interface HubCoupleCapsule {
  id: string
  author: 'tangwz' | 'lixq'
  statusText: string
  emoji: string
  updatedAt: number
}

export function sanitizeHubCoupleCapsules(raw: unknown): HubCoupleCapsule[] {
  if (!Array.isArray(raw)) return []
  const list: HubCoupleCapsule[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id.trim() : ''
    const author = rec.author === 'tangwz' || rec.author === 'lixq' ? rec.author : null
    const statusText = typeof rec.statusText === 'string' ? rec.statusText.trim().slice(0, 60) : ''
    const emoji = typeof rec.emoji === 'string' && rec.emoji.trim() ? rec.emoji.trim().slice(0, 8) : '✨'
    const updatedAt =
      typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) ? Math.max(0, Math.floor(rec.updatedAt)) : 0
    if (!id || !author || !statusText) continue
    list.push({ id, author, statusText, emoji, updatedAt })
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12)
}

export function upsertHubCoupleCapsule(
  list: readonly HubCoupleCapsule[],
  input: { id?: string; author: 'tangwz' | 'lixq'; statusText: string; emoji?: string },
  nowMs = Date.now(),
  maxCount = 6,
): HubCoupleCapsule[] {
  const base = sanitizeHubCoupleCapsules(list)
  const trimmedText = input.statusText.trim().slice(0, 60)
  if (!trimmedText) return base.slice(0, Math.max(1, maxCount))

  const safeNow = Number.isFinite(nowMs) ? Math.max(1, Math.floor(nowMs)) : Date.now()
  const id = input.id?.trim() || `cap-${input.author}-${safeNow}`
  const emoji = input.emoji?.trim() ? input.emoji.trim().slice(0, 8) : '✨'
  const nextItem: HubCoupleCapsule = {
    id,
    author: input.author === 'lixq' ? 'lixq' : 'tangwz',
    statusText: trimmedText,
    emoji,
    updatedAt: safeNow,
  }
  const rest = base.filter((c) => c.id !== id)
  return [nextItem, ...rest]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, Math.max(1, Math.floor(maxCount)))
}

export function removeHubCoupleCapsule(
  list: readonly HubCoupleCapsule[],
  id: string,
): HubCoupleCapsule[] {
  const target = id.trim()
  return sanitizeHubCoupleCapsules(list).filter((c) => c.id !== target)
}

export function formatHubDashboardMarkdown(params: {
  countdown: HubCountdownSummary
  daily: HubDailyState
  streak: ReturnType<typeof computeHubFocusStreak>
  quote: HubQuoteItem
  capsules?: readonly HubCoupleCapsule[]
}): string {
  const { countdown, daily, streak, quote, capsules = [] } = params
  const moodOpt = HUB_MOOD_OPTIONS.find((m) => m.key === daily.mood) ?? HUB_MOOD_OPTIONS[1]!
  const lines: string[] = [
    '# Hub 今日伴侣工作台简报',
    '',
    `- **日期**：${daily.date}`,
    `- **相伴里程碑**：第 ${countdown.daysTogether} 天 · 距 ${countdown.nextAnniversaryYears} 周年（${countdown.nextAnniversaryDate}）还有 ${countdown.daysUntilAnniversary} 天 · 下一刻度 ${countdown.nextMilestoneDays} 天（${countdown.milestoneProgressPct}%）`,
    `- **专注与连胜**：今日 ${daily.focusSessions} 次 / ${daily.focusMinutes} 分钟（目标进度 ${streak.goalProgressPct}%）· 连续专注 ${streak.streakDays} 天 · 近 7 日共 ${streak.weeklyMinutes} 分钟`,
    `- **今日心情与便签**：${moodOpt.icon} ${moodOpt.label}${daily.memo ? ` ——「${daily.memo}」` : '（暂无便签）'}`,
    `- **今日语录**：「${quote.text}」`,
  ]

  if (capsules.length > 0) {
    lines.push('', '## 双人微状态胶囊')
    for (const cap of capsules) {
      const name = cap.author === 'tangwz' ? 'Tangwz' : 'Lixq'
      lines.push(`- ${cap.emoji} **${name}**：${cap.statusText}`)
    }
  }

  return lines.join('\n')
}

export interface HubWidgetHealthSummary {
  score: number
  level: 'idle' | 'warming' | 'active' | 'thriving'
  breakdown: {
    focus: number
    moodAndMemo: number
    coupleSync: number
  }
  nextSuggestion: string
}

export function computeHubWidgetHealthScore(params: {
  focusMinutes: number
  dailyGoalMinutes?: number
  hasMemo: boolean
  mood: HubMoodKey
  capsuleCount: number
}): HubWidgetHealthSummary {
  const goal = Math.max(15, Math.floor(params.dailyGoalMinutes ?? 50))
  const safeFocus = Math.max(0, Math.floor(params.focusMinutes))
  const focusScore = Math.min(50, Math.round((safeFocus / goal) * 50))

  const moodBonus = params.mood === 'sunny' || params.mood === 'sparkle' ? 15 : 10
  const memoBonus = params.hasMemo ? 15 : 0
  const moodAndMemo = Math.min(30, moodBonus + memoBonus)

  const coupleSync = params.capsuleCount >= 2 ? 20 : params.capsuleCount === 1 ? 12 : 0
  const score = Math.min(100, focusScore + moodAndMemo + coupleSync)

  let level: HubWidgetHealthSummary['level'] = 'idle'
  if (score >= 80) level = 'thriving'
  else if (score >= 50) level = 'active'
  else if (score > 0) level = 'warming'

  let nextSuggestion = '记录一句今日便签，开启今天的好状态'
  if (focusScore < 25) nextSuggestion = '完成一轮 25 分钟专注，提升今日专注分'
  else if (!params.hasMemo) nextSuggestion = '写下一句今日便签，留住此刻心情'
  else if (coupleSync < 20) nextSuggestion = '更新双人微状态胶囊，和对方同步近况'
  else nextSuggestion = '今日状态拉满，继续保持这份节奏'

  return {
    score,
    level,
    breakdown: { focus: focusScore, moodAndMemo, coupleSync },
    nextSuggestion,
  }
}

export interface HubWidgetLayoutCard {
  id: string
  title: string
  pinned?: boolean
  hidden?: boolean
  weight?: number
}

export interface HubWidgetLayoutPlan {
  columns: HubWidgetLayoutCard[][]
  visibleCount: number
  hiddenCount: number
  pinnedCount: number
}

export function planHubWidgetLayout(
  cards: readonly HubWidgetLayoutCard[],
  columnCount: 1 | 2 | 3 = 2,
): HubWidgetLayoutPlan {
  const cols = columnCount === 1 || columnCount === 3 ? columnCount : 2
  const buckets: HubWidgetLayoutCard[][] = Array.from({ length: cols }, () => [])
  const colHeights = new Array<number>(cols).fill(0)

  const visible = cards.filter((c) => !c.hidden)
  const hiddenCount = cards.length - visible.length
  const ordered = [...visible].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))

  for (const card of ordered) {
    let minIdx = 0
    for (let i = 1; i < cols; i++) {
      if (colHeights[i]! < colHeights[minIdx]!) minIdx = i
    }
    buckets[minIdx]!.push(card)
    colHeights[minIdx] = colHeights[minIdx]! + Math.max(1, Math.round(card.weight ?? 1))
  }

  return {
    columns: buckets,
    visibleCount: visible.length,
    hiddenCount,
    pinnedCount: visible.filter((c) => c.pinned).length,
  }
}

export interface HubCoupleSyncSummary {
  status: 'empty' | 'one-sided' | 'stale' | 'both-fresh'
  latestByAuthor: {
    tangwz: HubCoupleCapsule | null
    lixq: HubCoupleCapsule | null
  }
  gapMinutes: number | null
  prompt: string
}

export function summarizeHubCoupleSync(
  capsules: readonly HubCoupleCapsule[],
  now = Date.now(),
  freshWindowMs = 12 * 60 * 60 * 1000,
): HubCoupleSyncSummary {
  const clean = sanitizeHubCoupleCapsules(capsules)
  const tangwz = clean.find((c) => c.author === 'tangwz') ?? null
  const lixq = clean.find((c) => c.author === 'lixq') ?? null

  if (!tangwz && !lixq) {
    return {
      status: 'empty',
      latestByAuthor: { tangwz: null, lixq: null },
      gapMinutes: null,
      prompt: '还没有双人微状态，发一条打个招呼吧',
    }
  }

  if (!tangwz || !lixq) {
    const missing = tangwz ? 'Lixq' : 'Tangwz'
    return {
      status: 'one-sided',
      latestByAuthor: { tangwz, lixq },
      gapMinutes: null,
      prompt: `等待 ${missing} 更新一条微状态`,
    }
  }

  const gapMinutes = Math.round(Math.abs(tangwz.updatedAt - lixq.updatedAt) / 60_000)
  const bothFresh = now - tangwz.updatedAt <= freshWindowMs && now - lixq.updatedAt <= freshWindowMs

  return {
    status: bothFresh ? 'both-fresh' : 'stale',
    latestByAuthor: { tangwz, lixq },
    gapMinutes,
    prompt: bothFresh ? '双人状态已同步，今天也要元气满满' : '距上次双人同步已过一段时间，更新一下近况吧',
  }
}

export type HubDayPeriod = 'morning' | 'afternoon' | 'evening' | 'late-night'

export interface HubTimePresetRecommendation {
  period: HubDayPeriod
  greeting: string
  pomoPreset: HubPomoPresetKey
  ambientScene: HubAmbientSceneKey
  suggestedMood: HubMoodKey
  rationale: string
}

export function recommendHubWidgetPresetByTime(
  now: Date = new Date(),
): HubTimePresetRecommendation {
  const hour = Number.isFinite(now.getHours()) ? now.getHours() : 12
  if (hour >= 5 && hour < 12) {
    return {
      period: 'morning',
      greeting: '早安，开启清醒高效的一天',
      pomoPreset: 'focus-25',
      ambientScene: 'cafe-breeze',
      suggestedMood: 'sunny',
      rationale: '上午适合用 25 分钟轻快节奏进入状态',
    }
  }
  if (hour >= 12 && hour < 18) {
    return {
      period: 'afternoon',
      greeting: '午后时光，保持专注与松弛感',
      pomoPreset: 'deep-45',
      ambientScene: 'rain-window',
      suggestedMood: 'calm',
      rationale: '下午适合 45 分钟深度专注搭配窗边雨声',
    }
  }
  if (hour >= 18 && hour < 23) {
    return {
      period: 'evening',
      greeting: '傍晚好，把节奏慢慢放柔和',
      pomoPreset: 'focus-25',
      ambientScene: 'night-hearth',
      suggestedMood: 'cozy',
      rationale: '晚间适合温和专注或记录今日心情',
    }
  }
  return {
    period: 'late-night',
    greeting: '夜深了，注意休息与留白',
    pomoPreset: 'short-break-5',
    ambientScene: 'starlight-waves',
    suggestedMood: 'miss',
    rationale: '深夜建议短休放松，伴随星海潮声准备入眠',
  }
}

export type HubBadgePriority = 'high' | 'medium' | 'low'

export interface HubWidgetBadgeItem {
  id: string
  widget: 'countdown' | 'focus' | 'couple' | 'daily'
  priority: HubBadgePriority
  label: string
}

export interface HubWidgetBadgeSummary {
  badges: HubWidgetBadgeItem[]
  totalCount: number
  highPriorityCount: number
  headline: string
}

const BADGE_PRIORITY_RANK: Record<HubBadgePriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

export function aggregateHubWidgetBadges(params: {
  countdown: HubCountdownSummary
  streak: ReturnType<typeof computeHubFocusStreak>
  sync: HubCoupleSyncSummary
  daily: HubDailyState
}): HubWidgetBadgeSummary {
  const { countdown, streak, sync, daily } = params
  const badges: HubWidgetBadgeItem[] = []

  if (countdown.daysUntilAnniversary <= 7) {
    badges.push({
      id: 'anniversary-soon',
      widget: 'countdown',
      priority: 'high',
      label:
        countdown.daysUntilAnniversary === 0
          ? `今天是 ${countdown.nextAnniversaryYears} 周年纪念日`
          : `距 ${countdown.nextAnniversaryYears} 周年还有 ${countdown.daysUntilAnniversary} 天`,
    })
  } else if (countdown.daysUntilMilestone <= 7) {
    badges.push({
      id: 'milestone-soon',
      widget: 'countdown',
      priority: 'medium',
      label: `距 ${countdown.nextMilestoneDays} 天里程碑还有 ${countdown.daysUntilMilestone} 天`,
    })
  }

  if (!streak.goalMetToday) {
    badges.push({
      id: 'focus-goal-pending',
      widget: 'focus',
      priority: streak.streakDays > 0 ? 'high' : 'medium',
      label:
        streak.streakDays > 0
          ? `今日专注进度 ${streak.goalProgressPct}%（待续 ${streak.streakDays} 天连胜）`
          : `今日专注进度 ${streak.goalProgressPct}%`,
    })
  }

  if (sync.status === 'empty' || sync.status === 'one-sided' || sync.status === 'stale') {
    badges.push({
      id: 'couple-sync-needed',
      widget: 'couple',
      priority: sync.status === 'empty' ? 'medium' : 'low',
      label: sync.prompt,
    })
  }

  if (!daily.memo.trim()) {
    badges.push({
      id: 'daily-memo-empty',
      widget: 'daily',
      priority: 'low',
      label: '今天还没有写下便签',
    })
  }

  badges.sort((a, b) => BADGE_PRIORITY_RANK[a.priority] - BADGE_PRIORITY_RANK[b.priority])
  const highPriorityCount = badges.filter((b) => b.priority === 'high').length
  const headline = badges[0]?.label ?? '今日各项状态均已就绪'

  return {
    badges,
    totalCount: badges.length,
    highPriorityCount,
    headline,
  }
}

export interface HubFocusGoalProgress {
  completedMinutes: number
  goalMinutes: number
  remainingMinutes: number
  estimatedPomosRemaining: number
  progressPct: number
  status: 'not-started' | 'in-progress' | 'goal-met' | 'exceeded'
  summaryText: string
}

export function summarizeHubFocusGoalProgress(
  daily: HubDailyState,
  dailyGoalMinutes = 60,
  streakDays = 0,
): HubFocusGoalProgress {
  const goalMinutes = Number.isFinite(dailyGoalMinutes)
    ? Math.min(360, Math.max(10, Math.floor(dailyGoalMinutes)))
    : 60
  const completedMinutes = Math.max(0, Math.floor(daily.focusMinutes || 0))
  const remainingMinutes = Math.max(0, goalMinutes - completedMinutes)
  const estimatedPomosRemaining = remainingMinutes > 0 ? Math.ceil(remainingMinutes / 25) : 0
  const progressPct = Math.min(100, Math.max(0, Math.round((completedMinutes / goalMinutes) * 100)))

  let status: HubFocusGoalProgress['status'] = 'not-started'
  if (completedMinutes > goalMinutes) status = 'exceeded'
  else if (completedMinutes === goalMinutes) status = 'goal-met'
  else if (completedMinutes > 0) status = 'in-progress'

  let summaryText = `距离今日 ${goalMinutes} 分钟目标还差 ${remainingMinutes} 分钟（约 ${estimatedPomosRemaining} 个番茄）`
  if (status === 'not-started') {
    summaryText = `今日尚未开始专注，目标 ${goalMinutes} 分钟`
  } else if (status === 'goal-met') {
    summaryText = streakDays > 1 ? `已达成今日 ${goalMinutes} 分钟目标，连续 ${streakDays} 天` : `已达成今日 ${goalMinutes} 分钟目标`
  } else if (status === 'exceeded') {
    summaryText = `已超额完成今日目标 ${completedMinutes - goalMinutes} 分钟`
  }

  return {
    completedMinutes,
    goalMinutes,
    remainingMinutes,
    estimatedPomosRemaining,
    progressPct,
    status,
    summaryText,
  }
}

export interface HubWeeklyFocusTrend {
  totalDays: number
  totalSessions: number
  totalMinutes: number
  averageMinutesPerDay: number
  goalMetDays: number
  bestDay: { date: string; minutes: number } | null
  trend: 'up' | 'steady' | 'down'
}

export function summarizeHubWeeklyFocusTrend(
  records: readonly HubFocusRecord[],
  dailyGoalMinutes = 60,
): HubWeeklyFocusTrend {
  const goal = Number.isFinite(dailyGoalMinutes) ? Math.max(10, Math.floor(dailyGoalMinutes)) : 60
  const valid = records
    .filter((r) => r && typeof r.date === 'string' && r.date.trim().length > 0)
    .map((r) => ({
      date: r.date.trim(),
      sessions: Math.max(0, Math.floor(Number.isFinite(r.sessions) ? r.sessions : 0)),
      focusMinutes: Math.max(0, Math.floor(Number.isFinite(r.focusMinutes) ? r.focusMinutes : 0)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7)

  if (valid.length === 0) {
    return {
      totalDays: 0,
      totalSessions: 0,
      totalMinutes: 0,
      averageMinutesPerDay: 0,
      goalMetDays: 0,
      bestDay: null,
      trend: 'steady',
    }
  }

  let totalSessions = 0
  let totalMinutes = 0
  let goalMetDays = 0
  let bestDay: { date: string; minutes: number } | null = null

  for (const r of valid) {
    totalSessions += r.sessions
    totalMinutes += r.focusMinutes
    if (r.focusMinutes >= goal) goalMetDays += 1
    if (!bestDay || r.focusMinutes > bestDay.minutes) {
      bestDay = { date: r.date, minutes: r.focusMinutes }
    }
  }

  let trend: HubWeeklyFocusTrend['trend'] = 'steady'
  if (valid.length >= 4) {
    const mid = Math.floor(valid.length / 2)
    const firstHalf = valid.slice(0, mid)
    const secondHalf = valid.slice(mid)
    const firstAvg = firstHalf.reduce((s, r) => s + r.focusMinutes, 0) / firstHalf.length
    const secondAvg = secondHalf.reduce((s, r) => s + r.focusMinutes, 0) / secondHalf.length
    if (secondAvg - firstAvg >= 10) trend = 'up'
    else if (firstAvg - secondAvg >= 10) trend = 'down'
  }

  return {
    totalDays: valid.length,
    totalSessions,
    totalMinutes,
    averageMinutesPerDay: Math.round(totalMinutes / valid.length),
    goalMetDays,
    bestDay,
    trend,
  }
}

export interface HubDailyBriefing {
  greeting: string
  highlights: string[]
  actionHint: string
}

export function buildHubDailyBriefing(params: {
  countdown: HubCountdownSummary
  daily: HubDailyState
  sync: { status: string; prompt: string }
  now?: Date
}): HubDailyBriefing {
  const now = params.now ?? new Date()
  const hour = now.getHours()
  let greeting = '晚安，今天也辛苦了'
  if (hour >= 5 && hour < 12) greeting = '早安，愿今天轻盈明朗'
  else if (hour >= 12 && hour < 18) greeting = '午安，保持节奏慢慢来'
  else if (hour >= 18 && hour < 23) greeting = '晚上好，留一点时间给自己'

  const highlights: string[] = []
  if (params.countdown.daysUntilAnniversary <= 7) {
    highlights.push(`距 ${params.countdown.nextAnniversaryYears} 周年纪念日还有 ${params.countdown.daysUntilAnniversary} 天`)
  }
  if (params.countdown.daysUntilMilestone <= 7) {
    highlights.push(`距 ${params.countdown.nextMilestoneDays} 天里程碑还有 ${params.countdown.daysUntilMilestone} 天`)
  }
  if (params.daily.focusMinutes > 0) {
    highlights.push(`今日已专注 ${params.daily.focusMinutes} 分钟（${params.daily.focusSessions} 轮）`)
  }
  if (highlights.length === 0) {
    highlights.push(`相伴第 ${params.countdown.daysTogether} 天`)
  }

  let actionHint = '一切就绪，按自己的节奏前进'
  if (params.daily.focusMinutes === 0) {
    actionHint = '开启今天第一轮 25 分钟专注'
  } else if (!params.daily.memo.trim()) {
    actionHint = '写下一句今日便签记录心情'
  } else if (params.sync.status === 'empty' || params.sync.status === 'one-sided' || params.sync.status === 'stale') {
    actionHint = params.sync.prompt
  }

  return { greeting, highlights, actionHint }
}

export interface WidgetInteractionEvent {
  widgetId: string
  timestamp: number
  action?: string
}

export interface WidgetInteractionHeatmap {
  totalInteractions: number
  byWidget: Record<string, { count: number; lastActiveAt: number }>
  byPeriod: Record<HubDayPeriod, number>
  topWidgetId: string | null
  peakPeriod: HubDayPeriod | null
}

function resolvePeriodFromTimestamp(timestamp: number): HubDayPeriod {
  const hour = new Date(timestamp).getHours()
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'late-night'
}

export function computeWidgetInteractionHeatmap(
  events: readonly WidgetInteractionEvent[],
): WidgetInteractionHeatmap {
  const byWidget: Record<string, { count: number; lastActiveAt: number }> = {}
  const byPeriod: Record<HubDayPeriod, number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    'late-night': 0,
  }

  let totalInteractions = 0
  for (const ev of events) {
    if (!ev || typeof ev.widgetId !== 'string') continue
    const widgetId = ev.widgetId.trim()
    if (!widgetId) continue
    if (typeof ev.timestamp !== 'number' || !Number.isFinite(ev.timestamp) || ev.timestamp <= 0) continue

    totalInteractions++
    const prev = byWidget[widgetId]
    if (prev) {
      prev.count += 1
      prev.lastActiveAt = Math.max(prev.lastActiveAt, Math.trunc(ev.timestamp))
    } else {
      byWidget[widgetId] = { count: 1, lastActiveAt: Math.trunc(ev.timestamp) }
    }

    const period = resolvePeriodFromTimestamp(ev.timestamp)
    byPeriod[period] += 1
  }

  let topWidgetId: string | null = null
  let topWidgetCount = 0
  for (const [id, stats] of Object.entries(byWidget)) {
    if (stats.count > topWidgetCount || (stats.count === topWidgetCount && topWidgetId && id < topWidgetId)) {
      topWidgetId = id
      topWidgetCount = stats.count
    }
  }

  let peakPeriod: HubDayPeriod | null = null
  let peakCount = 0
  for (const period of ['morning', 'afternoon', 'evening', 'late-night'] as const) {
    if (byPeriod[period] > peakCount) {
      peakCount = byPeriod[period]
      peakPeriod = period
    }
  }

  return {
    totalInteractions,
    byWidget,
    byPeriod,
    topWidgetId,
    peakPeriod,
  }
}

export interface WidgetRefreshDescriptor {
  id: string
  visible?: boolean
  priority?: HubBadgePriority
  staleAfterMs?: number
  lastUpdatedAt?: number
}

export interface WidgetRefreshSchedulePlan {
  dueNowIds: string[]
  upcomingIds: string[]
  skippedHiddenIds: string[]
  nextRefreshInMs: number | null
}

export function planWidgetRefreshSchedule(
  widgets: readonly WidgetRefreshDescriptor[],
  nowMs = Date.now(),
  minIntervalMs = 5_000,
): WidgetRefreshSchedulePlan {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, Math.floor(nowMs)) : Date.now()
  const safeMinInterval = Number.isFinite(minIntervalMs) ? Math.max(1_000, Math.floor(minIntervalMs)) : 5_000

  const dueCandidates: Array<{ id: string; priority: HubBadgePriority; overdueMs: number }> = []
  const upcomingCandidates: Array<{ id: string; remainingMs: number }> = []
  const skippedHiddenIds: string[] = []

  for (const w of widgets) {
    const id = typeof w.id === 'string' ? w.id.trim() : ''
    if (!id) continue
    if (w.visible === false) {
      skippedHiddenIds.push(id)
      continue
    }

    const priority: HubBadgePriority = w.priority === 'high' || w.priority === 'low' ? w.priority : 'medium'
    const staleAfterMs =
      typeof w.staleAfterMs === 'number' && Number.isFinite(w.staleAfterMs) && w.staleAfterMs > 0
        ? Math.max(safeMinInterval, Math.floor(w.staleAfterMs))
        : 60_000
    const lastUpdatedAt =
      typeof w.lastUpdatedAt === 'number' && Number.isFinite(w.lastUpdatedAt) && w.lastUpdatedAt > 0
        ? Math.floor(w.lastUpdatedAt)
        : 0

    const elapsed = safeNow - lastUpdatedAt
    if (lastUpdatedAt === 0 || elapsed >= staleAfterMs) {
      dueCandidates.push({ id, priority, overdueMs: lastUpdatedAt === 0 ? Number.MAX_SAFE_INTEGER : elapsed - staleAfterMs })
    } else {
      upcomingCandidates.push({ id, remainingMs: Math.max(safeMinInterval, staleAfterMs - elapsed) })
    }
  }

  dueCandidates.sort(
    (a, b) => BADGE_PRIORITY_RANK[a.priority] - BADGE_PRIORITY_RANK[b.priority] || b.overdueMs - a.overdueMs || a.id.localeCompare(b.id),
  )
  upcomingCandidates.sort((a, b) => a.remainingMs - b.remainingMs || a.id.localeCompare(b.id))

  return {
    dueNowIds: dueCandidates.map((d) => d.id),
    upcomingIds: upcomingCandidates.map((u) => u.id),
    skippedHiddenIds,
    nextRefreshInMs: upcomingCandidates[0]?.remainingMs ?? null,
  }
}

export interface HubFocusStreakSummary {
  currentStreakDays: number
  longestStreakDays: number
  totalActiveDays: number
  consistencyPct: number
  bestDay: { date: string; minutes: number } | null
}

export function buildHubFocusStreakSummary(
  history: readonly HubFocusHistoryEntry[],
  todayKey: string,
  windowDays = 14,
): HubFocusStreakSummary {
  const safeWindow = Math.max(1, Math.min(90, Math.floor(windowDays)))
  const streak = computeHubFocusStreak(history, todayKey)
  const normalized = sanitizeHubFocusHistory(history, 90)
  const activeDates = normalized
    .filter((entry) => entry.focusMinutes > 0 || entry.focusSessions > 0)
    .sort((a, b) => a.date.localeCompare(b.date))

  let longestStreakDays = 0
  let run = 0
  let prevDate: string | null = null
  let bestDay: { date: string; minutes: number } | null = null

  for (const entry of activeDates) {
    if (!bestDay || entry.focusMinutes > bestDay.minutes) {
      bestDay = { date: entry.date, minutes: entry.focusMinutes }
    }
    if (prevDate && shiftIsoDateDays(prevDate, 1) === entry.date) {
      run += 1
    } else {
      run = 1
    }
    if (run > longestStreakDays) longestStreakDays = run
    prevDate = entry.date
  }

  const safeToday = ISO_DATE_RE.test(todayKey.trim()) ? todayKey.trim() : '2026-12-12'
  const windowStart = shiftIsoDateDays(safeToday, -(safeWindow - 1))
  const activeInWindow = activeDates.filter((e) => e.date >= windowStart && e.date <= safeToday).length
  const consistencyPct = Math.min(100, Math.round((activeInWindow / safeWindow) * 100))

  return {
    currentStreakDays: streak.streakDays,
    longestStreakDays: Math.max(longestStreakDays, streak.streakDays),
    totalActiveDays: activeDates.length,
    consistencyPct,
    bestDay,
  }
}

export type HubViewportSize = 'mobile' | 'tablet' | 'desktop'

export interface HubContextualWidget {
  id: string
  title: string
  priority?: HubBadgePriority
  pinned?: boolean
  hidden?: boolean
  minViewport?: HubViewportSize
  preferredPeriods?: readonly HubDayPeriod[]
  compactAllowed?: boolean
}

export interface HubContextualWidgetResult {
  visible: HubContextualWidget[]
  hiddenIds: string[]
  boostedIds: string[]
}

const VIEWPORT_RANK: Record<HubViewportSize, number> = {
  mobile: 0,
  tablet: 1,
  desktop: 2,
}

export function filterVisibleHubWidgetsByContext(
  widgets: readonly HubContextualWidget[],
  context: {
    viewport: HubViewportSize
    dayPeriod?: HubDayPeriod
    compactMode?: boolean
    maxWidgets?: number
  },
): HubContextualWidgetResult {
  const currentRank = VIEWPORT_RANK[context.viewport] ?? 2
  const hiddenIds: string[] = []
  const boostedIds: string[] = []
  const candidates: Array<{ widget: HubContextualWidget; score: number }> = []

  for (const w of widgets) {
    const minRank = w.minViewport ? VIEWPORT_RANK[w.minViewport] : 0
    if (w.hidden || currentRank < minRank || (context.compactMode && w.compactAllowed === false)) {
      hiddenIds.push(w.id)
      continue
    }

    const basePriority = w.priority ?? 'medium'
    let score = basePriority === 'high' ? 30 : basePriority === 'medium' ? 20 : 10
    if (w.pinned) score += 100
    if (context.dayPeriod && w.preferredPeriods?.includes(context.dayPeriod)) {
      score += 15
      boostedIds.push(w.id)
    }
    candidates.push({ widget: w, score })
  }

  candidates.sort((a, b) => b.score - a.score)
  const limit =
    typeof context.maxWidgets === 'number' && Number.isFinite(context.maxWidgets) && context.maxWidgets > 0
      ? Math.floor(context.maxWidgets)
      : candidates.length

  const visible = candidates.slice(0, limit).map((c) => c.widget)
  for (const overflow of candidates.slice(limit)) {
    hiddenIds.push(overflow.widget.id)
  }

  return { visible, hiddenIds, boostedIds }
}

export interface HubSlotWidget {
  id: string
  colSpan?: number
}

export interface HubPackedSlotRow {
  rowIndex: number
  items: Array<{ id: string; colSpan: number; startCol: number }>
  usedCols: number
  remainingCols: number
}

export interface HubSlotPackingPlan {
  maxColumns: number
  rows: HubPackedSlotRow[]
  totalRows: number
  utilizationPct: number
}

export function packHubWidgetSlots(
  widgets: readonly HubSlotWidget[],
  maxColumns = 3,
): HubSlotPackingPlan {
  const cols = Math.max(1, Math.min(6, Math.floor(maxColumns)))
  const rows: HubPackedSlotRow[] = []
  let currentItems: Array<{ id: string; colSpan: number; startCol: number }> = []
  let usedCols = 0

  const flushRow = () => {
    if (currentItems.length === 0) return
    rows.push({
      rowIndex: rows.length,
      items: currentItems,
      usedCols,
      remainingCols: cols - usedCols,
    })
    currentItems = []
    usedCols = 0
  }

  for (const w of widgets) {
    const span = Math.max(1, Math.min(cols, Math.round(w.colSpan ?? 1)))
    if (usedCols + span > cols) {
      flushRow()
    }
    currentItems.push({ id: w.id, colSpan: span, startCol: usedCols })
    usedCols += span
  }
  flushRow()

  const totalCapacity = rows.length * cols
  const totalUsed = rows.reduce((sum, r) => sum + r.usedCols, 0)
  const utilizationPct = totalCapacity > 0 ? Math.round((totalUsed / totalCapacity) * 100) : 0

  return {
    maxColumns: cols,
    rows,
    totalRows: rows.length,
    utilizationPct,
  }
}

export function formatHubCompactDigest(params: {
  daily: HubDailyState
  countdown: HubCountdownSummary
  sync: HubCoupleSyncSummary
}): string {
  const { daily, countdown, sync } = params
  const moodOpt = HUB_MOOD_OPTIONS.find((m) => m.key === daily.mood) ?? HUB_MOOD_OPTIONS[1]!
  const syncLabel =
    sync.status === 'both-fresh'
      ? '双人已同步'
      : sync.status === 'one-sided'
        ? '单方待回应'
        : sync.status === 'stale'
          ? '双人同步待更新'
          : '暂无胶囊'
  const memoPart = daily.memo ? `「${daily.memo}」` : '无便签'
  return `${daily.date} · ${moodOpt.icon}${moodOpt.label}(${memoPart}) · 专注${daily.focusSessions}次/${daily.focusMinutes}m · 相伴第${countdown.daysTogether}天 · ${syncLabel}`
}

export interface HubWidgetDwellEvent {
  widgetId: string
  dwellMs: number
  interactions?: number
  completed?: boolean
}

export interface HubWidgetEngagementItem {
  widgetId: string
  totalDwellMs: number
  sessions: number
  avgDwellMs: number
  totalInteractions: number
  completionRatePct: number
}

export interface HubWidgetEngagementSummary {
  items: HubWidgetEngagementItem[]
  totalDwellMs: number
  topWidgetId: string | null
  engagedWidgetCount: number
}

export function summarizeHubWidgetEngagement(
  events: readonly HubWidgetDwellEvent[],
): HubWidgetEngagementSummary {
  const buckets = new Map<
    string,
    { totalDwellMs: number; sessions: number; totalInteractions: number; completedCount: number }
  >()

  for (const ev of events) {
    const id = ev.widgetId?.trim()
    if (!id || !Number.isFinite(ev.dwellMs) || ev.dwellMs <= 0) continue
    const interactions =
      typeof ev.interactions === 'number' && Number.isFinite(ev.interactions) && ev.interactions > 0
        ? Math.floor(ev.interactions)
        : 0
    const prev = buckets.get(id) ?? {
      totalDwellMs: 0,
      sessions: 0,
      totalInteractions: 0,
      completedCount: 0,
    }
    prev.totalDwellMs += Math.round(ev.dwellMs)
    prev.sessions += 1
    prev.totalInteractions += interactions
    if (ev.completed) prev.completedCount += 1
    buckets.set(id, prev)
  }

  const items: HubWidgetEngagementItem[] = Array.from(buckets.entries())
    .map(([widgetId, b]) => ({
      widgetId,
      totalDwellMs: b.totalDwellMs,
      sessions: b.sessions,
      avgDwellMs: Math.round(b.totalDwellMs / b.sessions),
      totalInteractions: b.totalInteractions,
      completionRatePct: Math.round((b.completedCount / b.sessions) * 100),
    }))
    .sort((a, b) => b.totalDwellMs - a.totalDwellMs || a.widgetId.localeCompare(b.widgetId))

  const totalDwellMs = items.reduce((sum, item) => sum + item.totalDwellMs, 0)

  return {
    items,
    totalDwellMs,
    topWidgetId: items[0]?.widgetId ?? null,
    engagedWidgetCount: items.length,
  }
}

export interface HubPriorityWidgetInput {
  id: string
  basePriority?: 'high' | 'medium' | 'low'
  unreadCount?: number
  pinned?: boolean
  preferredPeriods?: readonly HubDayPeriod[]
  muted?: boolean
}

export interface HubRankedWidget {
  id: string
  score: number
  reasons: string[]
}

export interface HubWidgetPriorityRanking {
  ranked: HubRankedWidget[]
  topWidgetId: string | null
  unreadTotal: number
}

export function rankHubWidgetsByPriority(
  widgets: readonly HubPriorityWidgetInput[],
  context: {
    dayPeriod: HubDayPeriod
    boostUnread?: boolean
  },
): HubWidgetPriorityRanking {
  const boostUnread = context.boostUnread !== false
  let unreadTotal = 0

  const ranked: HubRankedWidget[] = widgets.map((w) => {
    const unread =
      typeof w.unreadCount === 'number' && Number.isFinite(w.unreadCount) && w.unreadCount > 0
        ? Math.floor(w.unreadCount)
        : 0
    unreadTotal += unread

    if (w.muted) {
      return { id: w.id, score: -1, reasons: ['muted'] }
    }

    const reasons: string[] = []
    const base = w.basePriority ?? 'medium'
    let score = base === 'high' ? 30 : base === 'medium' ? 20 : 10
    reasons.push(`base:${base}`)

    if (w.pinned) {
      score += 100
      reasons.push('pinned')
    }
    if (w.preferredPeriods?.includes(context.dayPeriod)) {
      score += 15
      reasons.push(`period:${context.dayPeriod}`)
    }
    if (boostUnread && unread > 0) {
      score += Math.min(25, unread * 5)
      reasons.push(`unread:${unread}`)
    }

    return { id: w.id, score, reasons }
  })

  ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))

  return {
    ranked,
    topWidgetId: ranked[0]?.id ?? null,
    unreadTotal,
  }
}

export interface HubWidgetLayoutDiff {
  addedIds: string[]
  removedIds: string[]
  movedIds: string[]
  resizedIds: string[]
  unchangedIds: string[]
  isValid: boolean
  issues: string[]
}

export function diffHubWidgetLayoutSnapshots(
  previous: readonly HubSlotWidget[],
  next: readonly HubSlotWidget[],
): HubWidgetLayoutDiff {
  const issues: string[] = []
  const seenNext = new Set<string>()
  for (const w of next) {
    if (!w.id.trim()) {
      issues.push('empty-widget-id')
    } else if (seenNext.has(w.id)) {
      issues.push(`duplicate-widget-id:${w.id}`)
    }
    seenNext.add(w.id)
    if (w.colSpan !== undefined && (!Number.isFinite(w.colSpan) || w.colSpan <= 0)) {
      issues.push(`invalid-colSpan:${w.id}`)
    }
  }

  const prevMap = new Map(previous.map((w, idx) => [w.id, { span: w.colSpan ?? 1, idx }]))
  const nextMap = new Map(next.map((w, idx) => [w.id, { span: w.colSpan ?? 1, idx }]))

  const addedIds = next.filter((w) => !prevMap.has(w.id)).map((w) => w.id)
  const removedIds = previous.filter((w) => !nextMap.has(w.id)).map((w) => w.id)

  const commonPrevOrder = previous.filter((w) => nextMap.has(w.id)).map((w) => w.id)
  const commonNextOrder = next.filter((w) => prevMap.has(w.id)).map((w) => w.id)

  const movedIds: string[] = []
  const resizedIds: string[] = []
  const unchangedIds: string[] = []

  for (let i = 0; i < commonNextOrder.length; i++) {
    const id = commonNextOrder[i]!
    const moved = commonPrevOrder[i] !== id
    const resized = prevMap.get(id)!.span !== nextMap.get(id)!.span
    if (moved) movedIds.push(id)
    if (resized) resizedIds.push(id)
    if (!moved && !resized) unchangedIds.push(id)
  }

  return {
    addedIds,
    removedIds,
    movedIds,
    resizedIds,
    unchangedIds,
    isValid: issues.length === 0,
    issues,
  }
}




