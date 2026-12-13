import { tangwzConfig, lixqConfig } from '../config.ts'

export const SITE_ORIGIN = 'https://www.tangwz.cn'

export interface PageMetadata {
  title: string
  description: string
  path: string
  type: 'website' | 'article'
  noindex: boolean
  status: number
  author?: string
  datePublished?: string
  dateModified?: string
  keywords?: string[]
  articleTitle?: string
  publishedArticle?: true
}
const pages: Record<string, [string, string]> = {
  '/': ['Tangwz & Lixq', 'Tangwz \u548c Lixq \u7684\u5171\u540c\u4e3b\u9875\uff0c\u6c47\u96c6\u4e24\u4e2a\u4eba\u7684\u4e2a\u4eba\u4e3b\u9875\u3001\u60c5\u4fa3\u7a7a\u95f4\u4e0e\u535a\u5ba2\u3002'],
  '/tangwz': [tangwzConfig.title, tangwzConfig.quote],
  '/lixq': [lixqConfig.title, lixqConfig.quote],
  '/blog': ['Blog', 'Tangwz \u4e0e Lixq \u7684\u535a\u5ba2\uff0c\u6536\u5f55\u6587\u7ae0\u3001\u7b14\u8bb0\u4e0e\u751f\u6d3b\u8bb0\u5f55\u3002'],
  '/love': ['\u60c5\u4fa3\u7a7a\u95f4', '\u60c5\u4fa3\u7a7a\u95f4\uff0c\u8bb0\u5f55\u4e24\u4e2a\u4eba\u7684\u65e5\u5e38\u52a8\u6001\u3001\u7eaa\u5ff5\u65e5\u4e0e\u5171\u540c\u5fc3\u613f\u3002'],
  '/nest': ['\u6211\u4eec\u7684\u5c0f\u7a9d', '\u63a2\u7d22 Tangwz \u4e0e Lixq \u7684\u5c0f\u7a9d\uff0c\u5728\u5ead\u9662\u4e0e\u623f\u95f4\u4e2d\u67e5\u770b\u65e5\u5e38\u573a\u666f\u548c\u4e66\u67b6\u6545\u4e8b\u3002'],
  '/guestbook': ['\u7559\u8a00\u677f', '\u516c\u5f00\u7559\u8a00\u677f\uff0c\u53ef\u6d4f\u89c8\u7559\u8a00\u5e76\u7559\u4e0b\u81ea\u5df1\u7684\u8bdd\u3002'],
  '/about': ['\u5173\u4e8e', '\u4e86\u89e3 Tangwz \u4e0e Lixq \u7684\u5c0f\u7ad9\u3001\u4e24\u4eba\u7684\u4e3b\u9875\u4e0e\u8fd9\u91cc\u4f7f\u7528\u7684\u6280\u672f\u3002'],
  '/todos': ['\u60f3\u505a\u7684\u4e8b', '\u6211\u4eec\u7684\u79c1\u4eba\u6e05\u5355\u3002'],
  '/trips': ['一起出发', '两个人的出行计划与旅行足迹。'],
  '/memories': ['年度回忆册', '把选中的日子整理成私密回忆册。'],
  '/admin': ['\u540e\u53f0\u7ba1\u7406', '\u7ad9\u70b9\u7ba1\u7406'],
  '/admin/love': ['\u60c5\u4fa3\u7a7a\u95f4\u7ba1\u7406', '\u7a7a\u95f4\u7ba1\u7406'],
}

export function normalizedPath(path: string): string {
  if (typeof path !== 'string') return '/'
  const pathname = path.split(/[?#]/, 1)[0]!
  return pathname === '/' ? '/' : pathname.replace(/\/+$/, '')
}

export function pageMetadata(path: string): PageMetadata {
  path = normalizedPath(path)
  const page = pages[path]
  const article = /^\/blog\/[^/]+$/.test(path)
  return {
    title: page?.[0] ?? (article ? 'Blog' : '404'),
    description: page?.[1] ?? (article ? pages['/blog']![1] : '\u9875\u9762\u4e0d\u5b58\u5728\u3002'),
    path,
    type: article ? 'article' : 'website',
    noindex: !page && !article || path.startsWith('/admin') || ['/todos', '/trips', '/memories'].includes(path),
    status: page || article ? 200 : 404,
  }
}

export function canonicalUrl(path: string): string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\') || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(path)) {
    return `${SITE_ORIGIN}/`
  }
  try {
    // A fragment delimiter prevents URL parsing from trimming terminal pathname spaces.
    // Preserve existing path normalization; metadata resolution separately rejects
    // encoded dot-only article segments before requesting or publishing them.
    const url = new URL(path + '#', SITE_ORIGIN)
    if (url.origin !== SITE_ORIGIN || url.username || url.password) return `${SITE_ORIGIN}/`
    return `${SITE_ORIGIN}${url.pathname}`
  } catch {
    return `${SITE_ORIGIN}/`
  }
}

function validDate(value: unknown, earliest = -Infinity): string | undefined {
  // Check the Date range and ordering before Date truncates fractional milliseconds.
  return typeof value === 'number' && value >= earliest && Math.abs(value) <= 8.64e15
    ? new Date(value).toISOString() : undefined
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\ud800-\udfff]/gu, '')
    .replace(/[\u0000- \u007f-\u009f\p{Bidi_Control}\u00ad\u200b\u2060\ufeff]+/gu, ' ')
    .trim().slice(0, maxLength).replace(/[\ud800-\udfff]/gu, '').trim()
}

function articleKeywords(value: unknown): string[] | undefined {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  const keywords = [...new Set(values
    .map((item) => cleanText(typeof item === 'string' ? item.replace(/\p{White_Space}+/gu, ' ') : item, 80))
    .filter(Boolean))].slice(0, 20)
  return keywords.length ? keywords : undefined
}

export function articleMetadata(path: string, post: {
  title?: unknown
  summary?: unknown
  tags?: unknown
  author?: unknown
  created_at?: unknown
  updated_at?: unknown
  status?: unknown
}): PageMetadata {
  if (post?.status !== undefined && post.status !== 'published') return errorMetadata(path, 404)
  const articleTitle = cleanText(post?.title, 200)
  if (!articleTitle) return errorMetadata(path, 503)
  const meta: PageMetadata = {
    ...pageMetadata(path),
    publishedArticle: true,
    articleTitle,
    title: `${articleTitle} \u00b7 Blog`,
    description: cleanText(post.summary, 300) || pages['/blog']![1],
  }
  const author = cleanText(post.author, 120)
  const keywords = articleKeywords(post.tags)
  const createdAt = post.created_at
  const datePublished = validDate(createdAt)
  const dateModified = validDate(post.updated_at, datePublished ? createdAt as number : undefined)
  if (author) meta.author = author
  if (keywords) meta.keywords = keywords
  if (datePublished) meta.datePublished = datePublished
  if (dateModified) meta.dateModified = dateModified
  return meta
}

export function errorMetadata(path: string, status: number): PageMetadata {
  return { ...pageMetadata(path), type: 'website', title: status === 404 ? '404' : '\u6682\u65f6\u65e0\u6cd5\u8bbf\u95ee', description: status === 404 ? '\u9875\u9762\u4e0d\u5b58\u5728\u3002' : '\u670d\u52a1\u6682\u65f6\u4e0d\u53ef\u7528\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\u3002', status, noindex: true }
}

export function metadataFields(meta: PageMetadata): Record<string, string> {
  const fields: Record<string, string> = {
    description: meta.description,
    robots: meta.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
    'og:title': meta.title,
    'og:description': meta.description,
    'og:url': canonicalUrl(meta.path),
    'og:type': meta.type,
    'og:site_name': 'Tangwz & Lixq',
    'og:locale': 'zh_CN',
    'og:image': `${SITE_ORIGIN}/avatar.jpg`,
    'og:image:width': '1080',
    'og:image:height': '1080',
    'og:image:alt': 'Tangwz \u7684\u5934\u50cf',
    'twitter:card': 'summary',
    'twitter:title': meta.title,
    'twitter:description': meta.description,
    'twitter:image': `${SITE_ORIGIN}/avatar.jpg`,
    'twitter:image:alt': 'Tangwz \u7684\u5934\u50cf',
  }
  if (meta.type === 'article') {
    if (meta.author) fields.author = meta.author
    if (meta.datePublished) fields['article:published_time'] = meta.datePublished
    if (meta.dateModified) fields['article:modified_time'] = meta.dateModified
    if (meta.keywords?.length) fields.keywords = meta.keywords.join(', ')
  }
  return fields
}
