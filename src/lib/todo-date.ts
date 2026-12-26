export function parseReminderDueMs(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const dayKey = /^\d{4}-\d{2}-\d{2}(?=$|[T\s])/.exec(trimmed)?.[0]
  if (dayKey) {
    const parsedDay = new Date(`${dayKey}T00:00Z`)
    if (
      parsedDay.getUTCFullYear() !== Number(dayKey.slice(0, 4))
      || parsedDay.getUTCMonth() !== Number(dayKey.slice(5, 7)) - 1
      || parsedDay.getUTCDate() !== Number(dayKey.slice(8))
    ) return null
  }
  const ms = Date.parse(dayKey === trimmed ? `${trimmed}T00:00` : trimmed)
  return Number.isNaN(ms) ? null : ms
}
