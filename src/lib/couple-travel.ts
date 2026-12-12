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

export function buildTravelShareText(trip: Trip, names: [string, string]): string {
  const done = trip.checklist.filter((item) => item.done).length
  const total = trip.checklist.length
  const statusLabel = trip.status === 'completed' ? '已完成' : '规划中'
  const lines = [
    `✈️ ${trip.title} · ${trip.destination}`,
    `👫 ${names[0]} & ${names[1]}`,
    `📅 ${trip.start_date} ~ ${trip.end_date}（${statusLabel}）`,
    `📝 行程 ${trip.itinerary.length} 项 · 准备清单 ${done}/${total}`,
  ]
  return lines.join('\n')
}
