import type { JournalBook } from '../lib/nest-journal.ts'

export type ReadingBookId =
  | 'star-post' | 'rain-house' | 'night-train' | 'sea-letter' | 'garden-lamp' | 'cloud-tailor'
  | 'spring-notes' | 'summer-tide' | 'autumn-pages' | 'winter-window' | 'ordinary-days' | 'words-for-you'
  | 'twelve-windows'
export type ShelfBookId = JournalBook | ReadingBookId

export interface ShelfBook {
  id: ShelfBookId
  title: string
  kind: 'journal' | 'story' | 'poetry' | 'essay'
  color: string
}

export const SHELF_BOOKS: readonly ShelfBook[] = [
  { id: 'diary', title: '我们的日记', kind: 'journal', color: '#7b9594' },
  { id: 'daily', title: '日常碎片', kind: 'journal', color: '#bb8b7d' },
  { id: 'album', title: '照片夹', kind: 'journal', color: '#d0c9ad' },
  { id: 'star-post', title: '星星收件处', kind: 'story', color: '#708b9a' },
  { id: 'rain-house', title: '雨天的小屋', kind: 'story', color: '#7e9b87' },
  { id: 'night-train', title: '慢慢抵达的夜班车', kind: 'story', color: '#93869b' },
  { id: 'sea-letter', title: '海边的回信', kind: 'story', color: '#8eafb1' },
  { id: 'garden-lamp', title: '花园留了一盏灯', kind: 'story', color: '#b1a376' },
  { id: 'cloud-tailor', title: '云朵裁缝铺', kind: 'story', color: '#b59a9e' },
  { id: 'spring-notes', title: '春日来信', kind: 'poetry', color: '#a3b49a' },
  { id: 'summer-tide', title: '夏夜潮汐', kind: 'poetry', color: '#83a6ab' },
  { id: 'autumn-pages', title: '秋天的折页', kind: 'poetry', color: '#bf9b80' },
  { id: 'winter-window', title: '冬日窗前', kind: 'poetry', color: '#b4bfca' },
  { id: 'ordinary-days', title: '平常日子的光', kind: 'poetry', color: '#b4b18e' },
  { id: 'words-for-you', title: '写给你的短句', kind: 'poetry', color: '#ab8f9d' },
  { id: 'twelve-windows', title: '十二个月的窗', kind: 'essay', color: '#b1ac8d' },
]

const shelfRows: readonly (readonly (ShelfBookId | undefined)[])[] = [
  ['star-post', 'rain-house', 'diary', 'night-train', 'sea-letter', 'garden-lamp'],
  ['cloud-tailor', 'daily', 'spring-notes', 'summer-tide'],
  ['autumn-pages', 'winter-window', 'twelve-windows', 'album', 'ordinary-days', 'words-for-you'],
]

export function getShelfBook(value: unknown): ShelfBook | undefined {
  return SHELF_BOOKS.find((book) => book.id === value)
}

export function shelfBookAt(row: number, column: number): ShelfBook | undefined {
  return getShelfBook(shelfRows[row]?.[column])
}
