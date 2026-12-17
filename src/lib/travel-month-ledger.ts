import type { PlaceSummary, Trip } from './couple-travel.ts'

export type TravelLedgerStatus = 'all' | 'completed' | 'planning'
export interface TravelLedgerEntry {
  key: string
  kind: 'trip' | 'place'
  date: string
  title: string
  city: string
  author: string
  status: Trip['status'] | null
  photos: number
}
export interface TravelLedgerMonth {
  month: string
  trips: number
  completed: number
  planning: number
  places: number
  photos: number
  entries: TravelLedgerEntry[]
}

// Date-only strings are calendar labels, not instants in the viewer's timezone.
export function isTravelLedgerDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3])
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(0)
  probe.setUTCFullYear(year, month - 1, day)
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

export function buildTravelMonthLedger(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  filters: { year?: string; author?: string; city?: string; status?: TravelLedgerStatus } = {},
): { months: TravelLedgerMonth[]; excludedDates: number; entryCount: number } {
  const months = new Map<string, TravelLedgerMonth>()
  let excludedDates = 0
  const matches = (author: string, city: string) =>
    (!filters.author || filters.author === 'all' || filters.author === author)
    && (!filters.city || filters.city === 'all' || city.trim().toLocaleLowerCase() === filters.city.trim().toLocaleLowerCase())
  const add = (entry: TravelLedgerEntry) => {
    if (!isTravelLedgerDate(entry.date)) { excludedDates++; return }
    if (filters.year && filters.year !== 'all' && entry.date.slice(0, 4) !== filters.year) return
    const key = entry.date.slice(0, 7)
    let row = months.get(key)
    if (!row) {
      row = { month: key, trips: 0, completed: 0, planning: 0, places: 0, photos: 0, entries: [] }
      months.set(key, row)
    }
    row.entries.push(entry)
    if (entry.kind === 'trip') {
      row.trips++
      if (entry.status === 'completed') row.completed++
      else row.planning++
    } else {
      row.places++
      row.photos += entry.photos
    }
  }
  const seenTrips = new Set<number>(), seenPlaces = new Set<number>()
  for (const trip of trips) {
    if (seenTrips.has(trip.id)) continue
    seenTrips.add(trip.id)
    if (!matches(trip.author, trip.destination)) continue
    if (filters.status && filters.status !== 'all' && trip.status !== filters.status) continue
    add({ key: `trip:${trip.id}`, kind: 'trip', date: trip.start_date, title: trip.title,
      city: trip.destination, author: trip.author, status: trip.status, photos: 0 })
  }
  // A place has no trip status or guaranteed trip link: never infer one from city/date.
  if (!filters.status || filters.status === 'all') {
    for (const place of places) {
      if (seenPlaces.has(place.id)) continue
      seenPlaces.add(place.id)
      if (!matches(place.author, place.city)) continue
      add({ key: `place:${place.id}`, kind: 'place', date: place.visited_on, title: place.name,
        city: place.city, author: place.author, status: null,
        photos: Number.isSafeInteger(place.photo_count) ? Math.max(0, place.photo_count) : 0 })
    }
  }
  const rows = [...months.values()].sort((a, b) => b.month.localeCompare(a.month))
  for (const row of rows) row.entries.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
  return { months: rows, excludedDates, entryCount: rows.reduce((sum, row) => sum + row.entries.length, 0) }
}
