import type { PostFull, PostSummary } from '@/lib/api'
import { parseBlogCollectionTag } from '@/lib/blog-collections-minimal'
export { rankLoadedBlogRecommendations } from './blog-recommendations.ts'

const MAX_LOADED_POSTS = 12
const MAX_SERIES_GROUPS = 12
const MAX_TAGS_LENGTH = 1_000
const MAX_TITLE_LENGTH = 200
const MAX_SLUG_LENGTH = 200

export interface BlogSeriesCurrentPost {
  slug: string
  title: string
  tags: string
  createdAt: number
}

export interface BlogSeriesNavigationPost {
  slug: string
  title: string
  createdAt: number | null
  isCurrent: boolean
  to: { name: 'blog-post'; params: { slug: string } }
}

export interface BlogSeriesNavigationGroup {
  tag: string
  label: string
  posts: BlogSeriesNavigationPost[]
  collectionTo: { path: '/blog'; query: { collection: string } }
  scopeLabel: string
  orderLabel: string
}

function validSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_SLUG_LENGTH
    && value !== '.' && value !== '..' && value.trim() === value && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)
}

function safeTitle(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\t-\r\u0085​⁠﻿]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\ud800-\udfff؜‎‏‪-‮⁦-⁩­]/gu, '')
    .replace(/ {2,}/g, ' ').trim().slice(0, MAX_TITLE_LENGTH).replace(/[\ud800-\udbff]$/, '').trimEnd()
}

function safeTimestamp(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null
  return Number.isNaN(new Date(value).getTime()) ? null : value
}

function seriesTags(value: unknown): string[] {
  if (typeof value !== 'string' || value.length > MAX_TAGS_LENGTH) return []
  const seen = new Set<string>()
  for (const raw of value.split(',')) {
    const tag = raw.trim()
    // BlogPostView recognizes both namespace colon spellings. Validate the
    // canonical series name with the shared collection rules while retaining
    // the original exact tag for membership and collection URLs.
    if (!/^系列[:：]\S/.test(tag) || /[\ud800-\udfff؜‎‏‪-‮⁦-⁩]/u.test(tag)) continue
    const canonical = tag.replace(/^系列：/, '系列:')
    if (parseBlogCollectionTag(canonical) && !seen.has(tag)) seen.add(tag)
  }
  return [...seen]
}

function postDate(value: unknown): number | null {
  return safeTimestamp(value)
}

/**
 * Build navigation only from the current article and up to twelve loaded
 * summaries. Ordering is chronological date order, not editorial chapter order;
 * incomplete input is never presented as a complete series.
 */
export function deriveBlogSeries(
  current: PostFull | BlogSeriesCurrentPost,
  loaded: readonly PostSummary[],
): BlogSeriesNavigationGroup[] {
  if (!validSlug(current?.slug)) return []
  const currentCreatedAt = 'created_at' in current ? current.created_at : current.createdAt
  const currentPost = {
    slug: current.slug,
    title: safeTitle(current.title) || safeTitle(current.slug) || '未命名文章',
    tags: current.tags,
    createdAt: postDate(currentCreatedAt),
    isCurrent: true,
  }
  const currentTags = seriesTags(current.tags)
  if (!currentTags.length) return []

  const candidates = [currentPost]
  const seenSlugs = new Set([current.slug])
  for (const candidate of loaded.slice(0, MAX_LOADED_POSTS)) {
    if (!candidate || !validSlug(candidate.slug) || seenSlugs.has(candidate.slug)) continue
    seenSlugs.add(candidate.slug)
    candidates.push({
      slug: candidate.slug,
      title: safeTitle(candidate.title) || safeTitle(candidate.slug) || '未命名文章',
      tags: candidate.tags,
      createdAt: postDate(candidate.created_at),
      isCurrent: false,
    })
  }

  return currentTags.slice(0, MAX_SERIES_GROUPS).map(tag => {
    const posts = candidates
      .filter(candidate => candidate.isCurrent || seriesTags(candidate.tags).includes(tag))
      .map(({ slug, title, createdAt, isCurrent }) => ({
        slug,
        title,
        createdAt,
        isCurrent,
        to: { name: 'blog-post' as const, params: { slug } },
      }))
      .sort((a, b) => {
        const bySlug = a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
        if (a.createdAt === null) return b.createdAt === null ? bySlug : 1
        if (b.createdAt === null) return -1
        return b.createdAt - a.createdAt || bySlug
      })

    return {
      tag,
      label: (safeTitle(tag.slice(3)) || '未命名系列') + (currentTags.includes(`系列${tag[2] === ':' ? '：' : ':'}${tag.slice(3)}`)
        ? `（${tag[2] === ':' ? '半角' : '全角'}冒号）` : ''),
      posts,
      collectionTo: { path: '/blog', query: { collection: tag } },
      scopeLabel: '仅含当前文章与已加载文章，不代表完整系列',
      orderLabel: '按发布日期排序，非章节顺序',
    }
  })
}
