import MarkdownIt from 'markdown-it/browser'

export interface BlogOfflineArticle {
  slug: string
  title: string
  content_md: string
  author: string
  /** The article API's Unix timestamp in milliseconds. */
  created_at: number
}

export interface BlogOfflinePackage {
  html: string
  filename: string
  omittedImages: number
}

export type BlogOfflinePackageErrorCode = 'invalid_article' | 'invalid_source' | 'article_too_large' | 'output_too_large'

export class BlogOfflinePackageError extends Error {
  readonly code: BlogOfflinePackageErrorCode

  constructor(code: BlogOfflinePackageErrorCode, message: string) {
    super(message)
    this.name = 'BlogOfflinePackageError'
    this.code = code
  }
}

// Match the API's 1.5 MB article limit, checking code units before allocating UTF-8.
export const BLOG_OFFLINE_MARKDOWN_LIMIT = 1_500_000
export const BLOG_OFFLINE_OUTPUT_LIMIT = 4_500_000
const METADATA_LIMIT = 4_000
const CSP = "default-src 'none'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'"
const CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#fff;color:#202124;font:18px/1.8 system-ui,sans-serif}main{max-width:48rem;margin:auto;padding:2rem 1.25rem;overflow-wrap:anywhere}h1,h2,h3,h4,h5,h6{line-height:1.35}h1{font-size:2rem}.metadata,.notice,footer{color:#4b5057;font-size:.875rem}.metadata p{margin:.25rem 0}.notice{padding:1rem;border:1px solid #c8ccd0}article{margin-top:2rem}pre{overflow:auto;padding:1rem;background:#f2f3f4;white-space:pre-wrap}code{font-family:ui-monospace,monospace}blockquote{margin-left:0;padding-left:1rem;border-left:3px solid #a3a8ae}table{display:block;max-width:100%;overflow:auto;border-collapse:collapse}th,td{padding:.5rem;border:1px solid #b8bdc4}hr{border:0;border-top:1px solid #c8ccd0}.omitted-image{color:#4b5057;font-style:italic}footer{margin-top:2rem}@media print{main{max-width:none;padding:0}pre,blockquote{break-inside:avoid}}`

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

function sourceAddress(origin: string, slug: string): string {
  if (typeof origin !== 'string' || origin.length > 2_048) {
    throw new BlogOfflinePackageError('invalid_source', '文章来源无效，请从当前站点重新打开文章。')
  }
  try {
    const url = new URL(origin)
    // Accept an origin only, never credentials, a supplied article URL or a protocol-relative URL.
    if (!['https:', 'http:'].includes(url.protocol) || url.origin !== origin || url.username || url.password) throw new Error('origin')
    return `${url.origin}/blog/${encodeURIComponent(slug)}`
  } catch {
    throw new BlogOfflinePackageError('invalid_source', '文章来源无效，请从当前站点重新打开文章。')
  }
}

function packageFilename(title: string, encoder: TextEncoder): string {
  const safe = title.normalize('NFKC').replace(/[^\p{L}\p{N}\p{M} ._-]/gu, '-')
    .replace(/[\s-]+/g, '-').replace(/^[. -]+|[. -]+$/g, '')
  let stem = ''
  // Bound both filesystem bytes and code points, keeping surrogate pairs intact.
  for (const character of safe) {
    if ([...stem].length >= 64 || encoder.encode(stem + character).byteLength > 100) break
    stem += character
  }
  stem = stem.replace(/[. -]+$/g, '') || 'article'
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = `article-${stem}`
  return `${stem}-offline.html`
}

/** Pure, synchronous generation for one loaded article. The caller supplies the
 * trusted current page origin and owns explicit user activation and downloading.
 * No image bytes, link targets, scripts or runtime dependencies enter the package. */
export function createBlogOfflinePackage(article: BlogOfflineArticle, trustedOrigin: string): BlogOfflinePackage {
  if (!article || typeof article !== 'object' || typeof article.slug !== 'string' ||
      !/^[a-z0-9-]{1,200}$/.test(article.slug) || typeof article.title !== 'string' ||
      !article.title.trim() || article.title.length > METADATA_LIMIT ||
      typeof article.author !== 'string' || article.author.length > METADATA_LIMIT ||
      typeof article.content_md !== 'string' || !Number.isSafeInteger(article.created_at) ||
      article.created_at < 0 || article.created_at > 8_640_000_000_000_000) {
    throw new BlogOfflinePackageError('invalid_article', '文章信息无效或过长，无法生成完整的离线文章。')
  }
  if (article.content_md.length > BLOG_OFFLINE_MARKDOWN_LIMIT) {
    throw new BlogOfflinePackageError('article_too_large', '文章正文超过 1.5 MB，无法生成离线文章；正文未被截断。')
  }
  const encoder = new TextEncoder()
  if (encoder.encode(article.content_md).byteLength > BLOG_OFFLINE_MARKDOWN_LIMIT) {
    throw new BlogOfflinePackageError('article_too_large', '文章正文超过 1.5 MB，无法生成离线文章；正文未被截断。')
  }
  const source = sourceAddress(trustedOrigin, article.slug)
  const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false })
  let omittedImages = 0
  markdown.renderer.rules.image = (tokens, index, options, environment, renderer) => {
    omittedImages++
    const label = renderer.renderInlineAsText(tokens[index]!.children ?? [], options, environment).trim()
    return `<span class="omitted-image">[图片已省略${label ? `：${escapeHtml(label)}` : ''}]</span>`
  }
  markdown.renderer.rules.link_open = () => ''
  markdown.renderer.rules.link_close = () => ''
  const body = markdown.render(article.content_md)
  // Render first so a large Markdown expansion cannot silently produce a partial document.
  if (body.length > BLOG_OFFLINE_OUTPUT_LIMIT || encoder.encode(body).byteLength > BLOG_OFFLINE_OUTPUT_LIMIT) {
    throw new BlogOfflinePackageError('output_too_large', '离线文章排版后超过容量限制，未生成不完整文件。')
  }
  const title = escapeHtml(article.title)
  const date = new Date(article.created_at).toISOString()
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(CSP)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${CSS}</style>
</head>
<body><main>
<header><h1>${title}</h1><div class="metadata"><p>作者：${escapeHtml(article.author)}</p><p>发布时间（UTC）：<time datetime="${date}">${date}</time></p><p>原文地址：${escapeHtml(source)}</p></div></header>
<p class="notice">单篇文章离线副本。链接仅保留文字；图片已省略 ${omittedImages} 张，不含图片下载、脚本或在线资源。</p>
<article>${body}</article>
<footer>此文件仅包含生成时的文章内容，不会自动更新。</footer>
</main></body>
</html>`
  if (html.length > BLOG_OFFLINE_OUTPUT_LIMIT || encoder.encode(html).byteLength > BLOG_OFFLINE_OUTPUT_LIMIT) {
    throw new BlogOfflinePackageError('output_too_large', '离线文章排版后超过容量限制，未生成不完整文件。')
  }
  return { html, filename: packageFilename(article.title, encoder), omittedImages }
}
