import { storyBooks } from '../content/nest-stories.ts'
import { poetryBooks } from '../content/nest-poems.ts'
import { seasonalBook } from '../content/nest-months.ts'
import { getShelfBook, type ReadingBookId } from '../nest/bookshelf-catalog.ts'

export interface ReadingChapter { id: string; title: string; content: string }
export interface ReadingBook {
  id: ReadingBookId
  title: string
  subtitle: string
  kind: 'story' | 'poetry' | 'essay'
  color: string
  chapters: ReadingChapter[]
}
export interface ReadingBookmark { chapter: string; page: number; offset?: number }

export const readingBooks: ReadingBook[] = [...storyBooks, ...poetryBooks, seasonalBook].map((book) => ({ ...book, id: book.id as ReadingBookId, color: getShelfBook(book.id)!.color }))
export function getReadingBook(id: string): ReadingBook | undefined { return readingBooks.find((book) => book.id === id) }

export function readingBookmarkKey(id: ReadingBookId): string { return `tangwz:nest-reading:${id}` }
export function parseReadingBookmark(book: ReadingBook, raw: string | null): ReadingBookmark | null {
  try {
    const data: unknown = JSON.parse(raw ?? 'null')
    if (!data || typeof data !== 'object' || !('chapter' in data) || !('page' in data)) return null
    const chapter = book.chapters.find((chapter) => chapter.id === data.chapter)
    if (!chapter || typeof data.page !== 'number' || !Number.isInteger(data.page) || data.page < 0 || data.page > 10000) return null
    const bookmark: ReadingBookmark = { chapter: chapter.id, page: data.page }
    if ('offset' in data) {
      if (typeof data.offset !== 'number' || !Number.isSafeInteger(data.offset) || data.offset < 0) return null
      // An edited chapter can become shorter. Preserve its last available position.
      bookmark.offset = Math.min(data.offset, Array.from(chapter.content).length)
    }
    return bookmark
  } catch { return null }
}
