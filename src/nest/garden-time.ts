const DAY_START_HOUR = 7
const NIGHT_START_HOUR = 19

export function isDaytime(date: Date): boolean {
  const hour = date.getHours()
  return hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR
}

export function millisecondsUntilNextMinute(date: Date): number {
  return 60_000 - date.getSeconds() * 1000 - date.getMilliseconds()
}

interface GardenTime {
  isDay: boolean
  daylight: number
  lamps: number
}

export function gardenTime(
  date: Date,
  out: GardenTime = { isDay: false, daylight: 0, lamps: 0 },
): GardenTime {
  const isDay = isDaytime(date)
  const hour = date.getHours() + date.getMinutes() / 60
  // Keep the warm dawn and dusk inside the shared daytime window.
  const daylight = isDay ? 0.5 + Math.min(1, hour - DAY_START_HOUR, NIGHT_START_HOUR - hour) * 0.5 : 0
  out.isDay = isDay
  out.daylight = daylight
  out.lamps = 1 - daylight * 0.9
  return out
}
