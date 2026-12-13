import { MAX_READING_RECORDS, readReadingMemorySnapshot as readSnapshot, type ReadingRecord } from '@/lib/blog-reading-memory'

export interface ReadingYearMonth { month: number; count: number }
export interface ReadingYearSummary { year: number; count: number; months: ReadingYearMonth[] }
export interface ReadingYearReport {
  years: ReadingYearSummary[]
  recordCount: number
  sessionOnly: boolean
  unavailable: boolean
}

/** Each retained record belongs only to its latest update's local calendar month.
 * A previous visit or update is not present in this snapshot and cannot be counted. */
export function summarizeReadingYears(records: readonly ReadingRecord[], now = Date.now()): ReadingYearSummary[] {
  const years = new Map<number, ReadingYearSummary>()
  for (const record of records.slice(-MAX_READING_RECORDS)) {
    if (!record || !Number.isFinite(record.ratio) || record.ratio < 0 || record.ratio > 1 ||
        !Number.isSafeInteger(record.updatedAt) || record.updatedAt < 0 || record.updatedAt > now + 60_000) continue
    const date = new Date(record.updatedAt)
    if (!Number.isFinite(date.getTime())) continue
    const year = date.getFullYear()
    let summary = years.get(year)
    if (!summary) {
      summary = { year, count: 0, months: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, count: 0 })) }
      years.set(year, summary)
    }
    summary.count++
    summary.months[date.getMonth()]!.count++
  }
  return [...years.values()].sort((a, b) => b.year - a.year)
}

/** Read only when explicitly opened. Storage validation/fallback stays with memory. */
export function readBlogReadingYearReport(): ReadingYearReport {
  try {
    const snapshot = readSnapshot()
    const years = summarizeReadingYears(snapshot.records)
    return { years, recordCount: years.reduce((sum, item) => sum + item.count, 0), sessionOnly: snapshot.sessionOnly, unavailable: false }
  } catch {
    return { years: [], recordCount: 0, sessionOnly: true, unavailable: true }
  }
}
