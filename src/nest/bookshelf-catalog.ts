import type { JournalBook } from '../lib/nest-journal.ts'

export type ReadingBookId =
  | 'spring-notes' | 'summer-tide' | 'autumn-pages' | 'winter-window' | 'ordinary-days' | 'words-for-you'
  | 'twelve-windows'
export type RecordBookId =
  | 'couple-album' | 'couple-travel' | 'couple-yearbook'
  | 'blog-tangwz' | 'blog-lixq' | 'couple-moments'
export type ShelfBookId = JournalBook | ReadingBookId | RecordBookId

export interface ShelfBook {
  id: ShelfBookId
  title: string
  kind: 'journal' | 'record' | 'poetry' | 'essay'
  color: string
}

export const SHELF_BOOKS: readonly ShelfBook[] = [
  { id: 'diary', title: '我们的日记', kind: 'journal', color: '#7b9594' },
  { id: 'daily', title: '日常碎片', kind: 'journal', color: '#bb8b7d' },
  { id: 'album', title: '照片夹', kind: 'journal', color: '#d0c9ad' },
  { id: 'couple-album', title: 'Couple 相册', kind: 'record', color: '#8e9a9a' },
  { id: 'couple-travel', title: '一起出发', kind: 'record', color: '#7f9a83' },
  { id: 'couple-yearbook', title: '年度回忆册', kind: 'record', color: '#b1a376' },
  { id: 'blog-tangwz', title: 'Tangwz Blog', kind: 'record', color: '#778aa0' },
  { id: 'blog-lixq', title: 'Lixq Blog', kind: 'record', color: '#a88b96' },
  { id: 'couple-moments', title: '两人的动态', kind: 'record', color: '#b48a78' },
  { id: 'spring-notes', title: '春日来信', kind: 'poetry', color: '#a3b49a' },
  { id: 'summer-tide', title: '夏夜潮汐', kind: 'poetry', color: '#83a6ab' },
  { id: 'autumn-pages', title: '秋天的折页', kind: 'poetry', color: '#bf9b80' },
  { id: 'winter-window', title: '冬日窗前', kind: 'poetry', color: '#b4bfca' },
  { id: 'ordinary-days', title: '平常日子的光', kind: 'poetry', color: '#b4b18e' },
  { id: 'words-for-you', title: '写给你的短句', kind: 'poetry', color: '#ab8f9d' },
  { id: 'twelve-windows', title: '十二个月的窗', kind: 'essay', color: '#b1ac8d' },
]

const shelfRows: readonly (readonly (ShelfBookId | undefined)[])[] = [
  ['couple-album', 'couple-travel', 'diary', 'couple-yearbook', 'blog-tangwz', 'blog-lixq'],
  ['couple-moments', 'daily', 'spring-notes', 'summer-tide'],
  ['autumn-pages', 'winter-window', 'twelve-windows', 'album', 'ordinary-days', 'words-for-you'],
]

export function getShelfBook(value: unknown): ShelfBook | undefined {
  return SHELF_BOOKS.find((book) => book.id === value)
}

export function shelfBookAt(row: number, column: number): ShelfBook | undefined {
  return getShelfBook(shelfRows[row]?.[column])
}
