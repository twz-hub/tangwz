import type { CoupleMoment, PostSummary } from './api.ts'
import type { RecordBookId } from '../nest/bookshelf-catalog.ts'

export type PublicRecordBookId = Exclude<RecordBookId, 'couple-travel' | 'couple-yearbook'>
export type RecordBookEntry = CoupleMoment | PostSummary

export interface RecordBookPage {
  entries: RecordBookEntry[]
  cursor: number
  hasMore: boolean
}

export interface RecordBookSources {
  listMoments(limit: number, beforeId?: number, signal?: AbortSignal): Promise<CoupleMoment[]>
  listPosts(limit: number, offset: number, signal?: AbortSignal): Promise<{ posts: PostSummary[]; hasMore: boolean }>
}

const momentPageSize = 20
const postPageSize = 50
const recordBookRoutes: Partial<Record<RecordBookId, string>> = {
  'couple-travel': '/trips',
  'couple-yearbook': '/memories',
}

export function recordBookRoute(bookId: RecordBookId): string | null {
  return recordBookRoutes[bookId] ?? null
}

export function recordBookAuthor(bookId: RecordBookId): 'tangwz' | 'lixq' | null {
  if (bookId === 'blog-tangwz') return 'tangwz'
  if (bookId === 'blog-lixq') return 'lixq'
  return null
}

export function blogArticleRoute(slug: string): string {
  return `/blog/${encodeURIComponent(slug)}`
}

export async function loadRecordBookPage(
  bookId: RecordBookId,
  cursor: number,
  signal: AbortSignal,
  sources: RecordBookSources,
): Promise<RecordBookPage | null> {
  if (bookId === 'couple-travel' || bookId === 'couple-yearbook') return null

  const author = recordBookAuthor(bookId)
  if (author) {
    const page = await sources.listPosts(postPageSize, cursor, signal)
    return {
      entries: page.posts.filter((post) => post.author.toLowerCase() === author),
      cursor: cursor + page.posts.length,
      hasMore: page.hasMore,
    }
  }

  const moments = await sources.listMoments(momentPageSize, cursor || undefined, signal)
  const entries = bookId === 'couple-album' ? moments.filter((moment) => moment.images.length > 0) : moments
  return {
    entries,
    cursor: moments.at(-1)?.id ?? cursor,
    hasMore: moments.length === momentPageSize,
  }
}
