export interface HomeCountdownConfig {
  title: string
  target: string
}

export interface HomeCountdownRemaining {
  days: number
  hours: number
  minutes: number
  seconds: number
  reached: boolean
}

/** Full ISO calendar timestamp with seconds and an explicit, known timezone. */
export function parseHomeCountdownTarget(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (day < 1 || day > daysInMonth[month - 1]!) return null
  if (match[8] !== 'Z') {
    const offsetHour = Number(match[10])
    const offsetMinute = Number(match[11])
    // Real-world civil offsets end at UTC±14:00. -00:00 denotes an unknown offset.
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)
      || match[8] === '-00:00') return null
  }
  // Date.parse alone normalizes impossible dates such as February 30.
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : null
}

export function normalizeHomeCountdown(value: unknown): (HomeCountdownConfig & { targetMs: number }) | null {
  if (!value || typeof value !== 'object') return null
  const config = value as Partial<HomeCountdownConfig>
  if (typeof config.title !== 'string' || !config.title.trim()) return null
  const targetMs = parseHomeCountdownTarget(config.target)
  if (targetMs === null) return null
  return { title: config.title.trim(), target: config.target!, targetMs }
}

/** Round up the last partial second, so zero never appears before the target. */
export function getHomeCountdownRemaining(targetMs: number, now: number): HomeCountdownRemaining | null {
  if (!Number.isFinite(targetMs) || !Number.isFinite(now)) return null
  const remainingMs = Math.max(0, targetMs - now)
  if (!Number.isFinite(remainingMs)) return null
  const totalSeconds = Math.ceil(remainingMs / 1000)
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor(totalSeconds / 3600) % 24,
    minutes: Math.floor(totalSeconds / 60) % 60,
    seconds: totalSeconds % 60,
    reached: remainingMs === 0,
  }
}
