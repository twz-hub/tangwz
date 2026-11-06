export function gardenTime(date: Date): { daylight: number; lamps: number } {
  const hour = date.getHours() + date.getMinutes() / 60
  const daylight = Math.max(0, Math.min(1, (hour - 6) / 2, (20 - hour) / 2))
  return { daylight, lamps: 1 - daylight * 0.9 }
}
