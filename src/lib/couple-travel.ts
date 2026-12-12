import { fetchJson } from '../utils.ts'
import type { JournalAuthor, JournalPhoto } from './nest-journal.ts'

export type TripStatus = 'planning' | 'completed'
export interface ItineraryItem { id: string; date: string; content: string }
export interface TripChecklistItem { id: string; content: string; done: boolean; todo_id?: number }
export interface TripInput {
  title: string
  destination: string
  start_date: string
  end_date: string
  status: TripStatus
  itinerary: ItineraryItem[]
  checklist: TripChecklistItem[]
}
export interface Trip extends TripInput {
  id: number
  author: JournalAuthor
  journal_id: number | null
  version: number
  created_at: number
  updated_at: number
}
export interface PlaceInput { name: string; city: string; visited_on: string; note: string; photos: JournalPhoto[] }
export interface PlaceSummary extends Omit<PlaceInput, 'photos'> {
  id: number
  photo_count: number
  author: JournalAuthor
  version: number
  created_at: number
  updated_at: number
}
export interface Place extends PlaceSummary { photos: JournalPhoto[] }
export interface ArchiveTripInput { version: number; book: 'diary' | 'album'; content: string; photos: JournalPhoto[] }

const API_BASE = (import.meta.env?.VITE_API_BASE ?? '').replace(/\/+$/, '')
function request<T>(token: string, path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  return fetchJson<T>(`${API_BASE}/api/couple${path}`, 15_000, {
    method, signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

export function listTrips(token: string, offset = 0, signal?: AbortSignal) {
  return request<{ trips: Trip[]; hasMore: boolean; author: JournalAuthor }>(token, `/trips?offset=${offset}`, 'GET', undefined, signal)
}
export async function getTrip(token: string, id: number, signal?: AbortSignal): Promise<Trip> {
  return (await request<{ trip: Trip }>(token, `/trips/${id}`, 'GET', undefined, signal)).trip
}
export async function createTrip(token: string, input: TripInput, signal?: AbortSignal): Promise<Trip> {
  return (await request<{ trip: Trip }>(token, '/trips', 'POST', input, signal)).trip
}
export async function updateTrip(token: string, id: number, input: TripInput, version: number, signal?: AbortSignal): Promise<Trip> {
  return (await request<{ trip: Trip }>(token, `/trips/${id}`, 'PUT', { ...input, version }, signal)).trip
}
export async function deleteTrip(token: string, id: number, version: number, signal?: AbortSignal): Promise<void> {
  await request(token, `/trips/${id}`, 'DELETE', { version }, signal)
}
export function importTripTodo(token: string, id: number, itemId: string, version: number, signal?: AbortSignal) {
  return request<{ trip: Trip; todo_id: number; alreadyImported: boolean }>(token, `/trips/${id}/todos`, 'POST', { item_id: itemId, version }, signal)
}
export function archiveTripJournal(token: string, id: number, input: ArchiveTripInput, signal?: AbortSignal) {
  return request<{ trip: Trip; journal_id: number; alreadyArchived: boolean }>(token, `/trips/${id}/journal`, 'POST', input, signal)
}
export function listPlaces(token: string, offset = 0, signal?: AbortSignal) {
  return request<{ places: PlaceSummary[]; hasMore: boolean; author: JournalAuthor }>(token, `/places?offset=${offset}`, 'GET', undefined, signal)
}
export async function getPlace(token: string, id: number, signal?: AbortSignal): Promise<Place> {
  return (await request<{ place: Place }>(token, `/places/${id}`, 'GET', undefined, signal)).place
}
export async function createPlace(token: string, input: PlaceInput, signal?: AbortSignal): Promise<Place> {
  return (await request<{ place: Place }>(token, '/places', 'POST', input, signal)).place
}
export async function updatePlace(token: string, id: number, input: PlaceInput, version: number, signal?: AbortSignal): Promise<Place> {
  return (await request<{ place: Place }>(token, `/places/${id}`, 'PUT', { ...input, version }, signal)).place
}
export async function deletePlace(token: string, id: number, version: number, signal?: AbortSignal): Promise<void> {
  await request(token, `/places/${id}`, 'DELETE', { version }, signal)
}

export type TravelShareTemplate = 'summary' | 'detailed' | 'markdown'

export interface TravelShareOptions {
  template?: TravelShareTemplate
  includeItinerary?: boolean
  includeChecklist?: boolean
  customNote?: string
}

export interface TravelShareCardData {
  title: string
  destination: string
  coupleNames: [string, string]
  dateRange: string
  days: number
  statusLabel: string
  itineraryCount: number
  checklistDone: number
  checklistTotal: number
  checklistPercent: number
  itineraryPreview: Array<{ date: string; content: string }>
  pendingChecklist: string[]
}

function calcTripDays(startDate: string, endDate: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate)
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate)
  if (!m1 || !m2) return 1
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]))
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]))
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 < t1) return 1
  return Math.round((t2 - t1) / 86_400_000) + 1
}

export function buildTravelShareCardData(trip: Trip, names: [string, string]): TravelShareCardData {
  const done = trip.checklist.filter((item) => item.done).length
  const total = trip.checklist.length
  const sortedItinerary = [...trip.itinerary].sort((a, b) => a.date.localeCompare(b.date))
  return {
    title: trip.title,
    destination: trip.destination,
    coupleNames: [names[0], names[1]],
    dateRange: `${trip.start_date} ~ ${trip.end_date}`,
    days: calcTripDays(trip.start_date, trip.end_date),
    statusLabel: trip.status === 'completed' ? '已完成' : '规划中',
    itineraryCount: trip.itinerary.length,
    checklistDone: done,
    checklistTotal: total,
    checklistPercent: total > 0 ? Math.round((done / total) * 100) : 0,
    itineraryPreview: sortedItinerary.slice(0, 5).map((item) => ({
      date: item.date,
      content: item.content.trim(),
    })),
    pendingChecklist: trip.checklist
      .filter((item) => !item.done)
      .slice(0, 5)
      .map((item) => item.content.trim())
      .filter(Boolean),
  }
}

export function buildTravelShareMarkdown(
  trip: Trip,
  names: [string, string],
  options: Omit<TravelShareOptions, 'template'> = {},
): string {
  const card = buildTravelShareCardData(trip, names)
  const includeItinerary = options.includeItinerary ?? true
  const includeChecklist = options.includeChecklist ?? true
  const lines: string[] = [
    `# ✈️ ${card.title} · ${card.destination}`,
    '',
    `- **同行**：${card.coupleNames[0]} & ${card.coupleNames[1]}`,
    `- **日期**：${card.dateRange}（共 ${card.days} 天 · ${card.statusLabel}）`,
    `- **进度**：行程 ${card.itineraryCount} 项 · 准备清单 ${card.checklistDone}/${card.checklistTotal} (${card.checklistPercent}%)`,
  ]
  if (options.customNote?.trim()) {
    lines.push(`- **寄语**：${options.customNote.trim()}`)
  }
  if (includeItinerary && trip.itinerary.length > 0) {
    lines.push('', '## 📅 每日行程')
    const sorted = [...trip.itinerary].sort((a, b) => a.date.localeCompare(b.date))
    sorted.forEach((item, idx) => {
      lines.push(`${idx + 1}. **${item.date}**：${item.content.trim() || '自由活动'}`)
    })
  }
  if (includeChecklist && trip.checklist.length > 0) {
    lines.push('', '## 🧳 准备清单')
    for (const item of trip.checklist) {
      lines.push(`- [${item.done ? 'x' : ' '}] ${item.content.trim()}`)
    }
  }
  return lines.join('\n')
}

export function buildTravelShareText(
  trip: Trip,
  names: [string, string],
  options: TravelShareOptions = {},
): string {
  const template = options.template ?? 'summary'
  if (template === 'markdown') {
    return buildTravelShareMarkdown(trip, names, options)
  }
  const done = trip.checklist.filter((item) => item.done).length
  const total = trip.checklist.length
  const statusLabel = trip.status === 'completed' ? '已完成' : '规划中'
  const lines = [
    `✈️ ${trip.title} · ${trip.destination}`,
    `👫 ${names[0]} & ${names[1]}`,
    `📅 ${trip.start_date} ~ ${trip.end_date}（${statusLabel}）`,
    `📝 行程 ${trip.itinerary.length} 项 · 准备清单 ${done}/${total}`,
  ]
  if (options.customNote?.trim()) {
    lines.push(`💬 ${options.customNote.trim()}`)
  }
  const includeItinerary = options.includeItinerary ?? (template === 'detailed')
  if (includeItinerary && trip.itinerary.length > 0) {
    const sorted = [...trip.itinerary].sort((a, b) => a.date.localeCompare(b.date))
    lines.push('— 每日安排 —')
    sorted.slice(0, 6).forEach((item, idx) => {
      lines.push(`Day ${idx + 1} (${item.date})：${item.content.trim() || '自由活动'}`)
    })
  }
  const includeChecklist = options.includeChecklist ?? (template === 'detailed')
  if (includeChecklist && trip.checklist.length > 0) {
    lines.push('— 准备清单 —')
    trip.checklist.slice(0, 8).forEach((item) => {
      lines.push(`${item.done ? '☑' : '☐'} ${item.content.trim()}`)
    })
  }
  return lines.join('\n')
}
