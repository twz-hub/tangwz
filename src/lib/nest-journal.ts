import { fetchJson } from '../utils.ts'

export type JournalBook = 'diary' | 'daily' | 'album'
export type JournalMood = '' | 'calm' | 'happy' | 'miss' | 'tired' | 'grateful'
export type JournalAuthor = 'tangwz' | 'lixq'
export interface JournalPhoto { id: string; dataUrl: string; caption: string }
export interface JournalInput {
  book: JournalBook
  title: string
  entry_date: string
  mood: JournalMood
  content: string
  photos: JournalPhoto[]
}
export interface JournalSummary {
  id: number
  book: JournalBook
  title: string
  entry_date: string
  mood: JournalMood
  author: JournalAuthor
  created_at: number
  updated_at: number
  version: number
  photo_count: number
  excerpt: string
}
export interface JournalEntry extends JournalInput {
  id: number
  author: JournalAuthor
  created_at: number
  updated_at: number
  version: number
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

function request<T>(token: string, path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  return fetchJson<T>(`${API_BASE}/api/nest/journal${path}`, 15_000, {
    method,
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

export function listJournalEntries(token: string, book: JournalBook, offset = 0, signal?: AbortSignal) {
  return request<{ entries: JournalSummary[]; hasMore: boolean; author: JournalAuthor }>(token, `?book=${book}&offset=${offset}`, 'GET', undefined, signal)
}
export async function getJournalEntry(token: string, id: number, signal?: AbortSignal): Promise<JournalEntry> {
  return (await request<{ entry: JournalEntry }>(token, `/${id}`, 'GET', undefined, signal)).entry
}
export async function createJournalEntry(token: string, input: JournalInput): Promise<JournalEntry> {
  return (await request<{ entry: JournalEntry }>(token, '', 'POST', input)).entry
}
export async function updateJournalEntry(token: string, id: number, input: JournalInput, version: number): Promise<JournalEntry> {
  return (await request<{ entry: JournalEntry }>(token, `/${id}`, 'PUT', { ...input, version })).entry
}
export async function deleteJournalEntry(token: string, id: number, version: number): Promise<void> {
  await request(token, `/${id}`, 'DELETE', { version })
}
