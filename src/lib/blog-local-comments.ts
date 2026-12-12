import { shallowReactive } from 'vue'

export const COMMENT_MAX_LENGTH = 500
export const MAX_COMMENT_PREVIEWS = 5
export const MAX_COMMENT_ARTICLES = 20

interface Preview {
  readonly id: number
  readonly text: string
}

interface ArticleComments {
  readonly draft: string
  readonly previews: readonly Preview[]
}

const empty: ArticleComments = { draft: '', previews: [] }
// Document memory only: survive SPA navigation, never read or write browser storage.
const articles = shallowReactive(new Map<string, ArticleComments>())
const controlCharacters = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/
let nextId = 0

export function canPreviewBlogComment(slug: string): boolean {
  return slug.length <= 240 && Boolean(slug.trim())
}

export function getBlogLocalComments(slug: string): ArticleComments {
  return articles.get(slug) ?? empty
}

function save(slug: string, record: ArticleComments): void {
  articles.delete(slug)
  if (!record.draft && !record.previews.length) return
  articles.set(slug, record)
  if (articles.size > MAX_COMMENT_ARTICLES) {
    const oldest = articles.keys().next()
    if (!oldest.done) articles.delete(oldest.value)
  }
}

export function setBlogCommentDraft(slug: string, draft: string): void {
  if (!canPreviewBlogComment(slug) || draft.length > COMMENT_MAX_LENGTH) return
  const record = getBlogLocalComments(slug)
  if (draft !== record.draft) save(slug, { ...record, draft })
}

export function addBlogCommentPreview(slug: string): 'added' | 'empty' | 'invalid' | 'full' {
  if (!canPreviewBlogComment(slug)) return 'invalid'
  const { draft, previews } = getBlogLocalComments(slug)
  if (controlCharacters.test(draft)) return 'invalid'
  const text = draft.trim()
  if (!text) return 'empty'
  if (previews.length >= MAX_COMMENT_PREVIEWS) return 'full'
  save(slug, { draft: '', previews: [...previews, { id: ++nextId, text }] })
  return 'added'
}

export function deleteBlogCommentPreview(slug: string, id: number): boolean {
  const record = getBlogLocalComments(slug)
  const previews = record.previews.filter(preview => preview.id !== id)
  if (previews.length === record.previews.length) return false
  save(slug, { ...record, previews })
  return true
}

export function clearBlogLocalComments(slug: string): void {
  articles.delete(slug)
}
