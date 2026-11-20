import type { JournalSummary } from './nest-journal.ts'

export interface JournalMonthGroup {
  month: string
  label: string
  entries: JournalSummary[]
}

export function groupJournalEntriesByMonth(entries: JournalSummary[]): JournalMonthGroup[] {
  const unique = new Map<string, JournalSummary>()
  for (const entry of entries) unique.set(`${entry.book}:${entry.id}`, entry)

  const groups = new Map<string, JournalSummary[]>()
  for (const entry of unique.values()) {
    const month = entry.entry_date.slice(0, 7)
    const group = groups.get(month) ?? []
    group.push(entry)
    groups.set(month, group)
  }

  return [...groups]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, items]) => {
      const [year, number] = month.split('-')
      return {
        month,
        label: `${year}年${Number(number)}月`,
        entries: items.sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id),
      }
    })
}
