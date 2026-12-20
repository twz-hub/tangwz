<script setup lang="ts">
import { computed, defineAsyncComponent, getCurrentInstance, h, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { MarkdownIt as MarkdownItType } from 'markdown-it/browser'

import type { PostFull, PostSummary } from '@/lib/api'
import { bodyReadingRatio, bodyReadingTop, readReadingMemory, writeReadingMemory, retainSessionReadingMemory, waitForReadingLayout, READING_WRITE_DELAY, READING_MEMORY_KEY, decideReadingRestoreRecord, isReadingRestoreTransactionCurrent, reconcilePendingReadingSample, sameReadingRecord, type PendingReadingSample, type ReadingMemoryResult, type ReadingRecord, type ReadingRestoreLocation, type ReadingRestoreTransaction } from '@/lib/blog-reading-memory'
import { articleMetadata, errorMetadata } from '@/lib/site-metadata'
import { applyMetadata } from '@/lib/seo'
import { useBlogBookmarks } from '@/composables/useBlogBookmarks'

// Keep the first article response lean; small header/navigation panels can arrive independently.
const BlogPostTags = defineAsyncComponent(() => import('@/components/BlogPostTags.vue'))
const BlogBookmarkButton = defineAsyncComponent(() => import('@/components/BlogBookmarkButton.vue'))
const PageNav = defineAsyncComponent(() => import('@/components/PageNav.vue'))
// Reading settings stay synchronous so stored styles apply before any position measurement.
import BlogReadingSettings from '@/components/BlogReadingSettings.vue'
const BlogArticleSearch = defineAsyncComponent(() => import('@/components/BlogArticleSearch.vue'))
const BlogReadingMode = defineAsyncComponent(() => import('@/components/BlogReadingMode.vue'))
const BlogToolDisclosure = defineAsyncComponent(() => import('@/components/BlogToolDisclosure.vue'))
const BackTop = defineAsyncComponent<Component>(() => import('@/components/BackTop.vue').catch(() =>
  () => h('a', { href: '#main-content', class: 'back-top' }, '回到顶部'),
))
const backTopRequested = ref(false)
const ArticleLightbox = shallowRef<Component>()
const imageNotice = ref('')

const route = useRoute()
const router = useRouter()
const post = ref<PostFull | null>(null)
const { savedSlugs, sessionOnly, toggleBookmark } = useBlogBookmarks()
const loading = ref(true)
const preparingAnchor = ref(false)
const anchorRecoveryError = ref('')
const anchorNavigationError = ref('')
const errorText = ref('')
const canRetry = ref(false)
const titleRef = ref<HTMLElement>()
const pageRef = ref<HTMLElement>()
const markdownRef = ref<HTMLElement>()
const outlineRef = ref<HTMLDetailsElement>()
// Vue's instance uid keeps two transition-overlapped article instances' labels distinct;
// the fallback only serves direct setup harnesses and never persists user data.
const readingProgressTitleId = `blog-reading-progress-${getCurrentInstance()?.uid ?? 'standalone'}`
const interactionsPanel = shallowRef<Component>()
const interactionsOpen = ref(false)
const interactionsActivated = ref(false)
const interactionsLoading = ref(false)
const interactionsError = ref('')
async function toggleInteractions(): Promise<void> {
  if (!post.value || loading.value || interactionsLoading.value || disposed) return
  const revision = readingToolsRevision
  if (interactionsPanel.value) {
    interactionsActivated.value = true
    interactionsOpen.value = !interactionsOpen.value
    return
  }
  const id = loadId
  interactionsError.value = ''
  interactionsLoading.value = true
  try {
    const component = (await import('@/components/BlogPostInteractions.vue')).default
    if (disposed || id !== loadId || revision !== readingToolsRevision) return
    interactionsPanel.value = component
    interactionsActivated.value = true
    interactionsOpen.value = true
  } catch {
    if (!disposed && id === loadId && revision === readingToolsRevision) interactionsError.value = '反馈与笔记加载失败，请重试。'
  } finally {
    if (!disposed && id === loadId && revision === readingToolsRevision) interactionsLoading.value = false
  }
}
const paragraphPanel = shallowRef<Component>()
const paragraphPanelOpen = ref(false)
const paragraphPanelLoading = ref(false)
const paragraphPanelError = ref('')
const readAloudPanel = shallowRef<Component>()
const readAloudOpen = ref(false)
const readAloudLoading = ref(false)
const readAloudError = ref('')
const shareCardPanel = shallowRef<Component>()
const shareCardOpen = ref(false)
const shareCardLoading = ref(false)
const shareCardError = ref('')
const readingToolsOpen = ref(false)
let readingToolsRevision = 0
function openReadingTools(): void {
  readingToolsRevision++
  readingToolsOpen.value = true
}
function closeReadingTools(): void {
  readingToolsRevision++
  readingToolsOpen.value = false
  articleToolRevision += 1
  lightbox.value = null
  articleTool.value = null
  articleToolLoading.value = false
  articleToolError.value = ''
  paragraphPanelOpen.value = false
  paragraphPanelLoading.value = false
  paragraphPanelError.value = ''
  readAloudOpen.value = false
  readAloudLoading.value = false
  readAloudError.value = ''
  shareCardOpen.value = false
  shareCardLoading.value = false
  shareCardError.value = ''
  interactionsOpen.value = false
  interactionsActivated.value = false
  interactionsLoading.value = false
  interactionsError.value = ''
}
const shareMetadata = computed(() => post.value ? articleMetadata(route.path, post.value) : null)
async function openShareCard(): Promise<void> {
  if (!post.value || loading.value || shareCardLoading.value || disposed) return
  const revision = readingToolsRevision
  const id = loadId
  shareCardError.value = ''
  shareCardLoading.value = true
  try {
    const component = shareCardPanel.value ?? (await import('@/components/BlogShareCard.vue')).default
    if (disposed || id !== loadId || revision !== readingToolsRevision || document.hidden) return
    shareCardPanel.value = component
    shareCardOpen.value = true
  } catch {
    if (!disposed && id === loadId && revision === readingToolsRevision) shareCardError.value = '分享卡加载失败，请重试。'
  } finally {
    if (!disposed && id === loadId && revision === readingToolsRevision) shareCardLoading.value = false
  }
}
type ArticleTool = 'compare' | 'gallery' | 'mindMap' | 'comments' | 'versions' | 'offline' | 'series' | 'sectionNav'
const articleTool = ref<ArticleTool | null>(null)
const articleToolLoading = ref(false)
const articleToolError = ref('')
const articleTools = shallowRef<Partial<Record<ArticleTool, Component>>>({})
const articleToolLabels: Record<ArticleTool, string> = { compare: '双栏对照', gallery: '图片画廊', mindMap: '标题思维导图', comments: '评论草稿', versions: '版本对比', offline: '下载离线阅读包', series: '系列导航', sectionNav: '标题导航' }
let articleToolRevision = 0
async function toggleArticleTool(tool: ArticleTool): Promise<void> {
  const revision = ++articleToolRevision
  articleToolLoading.value = false
  articleToolError.value = ''
  if (articleTool.value === tool) { articleTool.value = null; return }
  if (!post.value || disposed) return
  articleTool.value = tool
  lightbox.value = null
  if (articleTools.value[tool]) return
  const id = loadId
  articleToolLoading.value = true
  try {
    const component = tool === 'gallery'
      ? (await import('@/components/BlogImageGallery.vue')).default
      : tool === 'offline'
        ? (await import('@/components/BlogOfflinePackage.vue')).default
        : (await import('@/lib/blog-editing-tools'))[tool]
    if (disposed || id !== loadId || revision !== articleToolRevision) return
    articleTools.value = { ...articleTools.value, [tool]: component }
  } catch {
    if (!disposed && id === loadId && revision === articleToolRevision) {
      articleToolError.value = '阅读工具加载失败，请重试。'
      articleTool.value = null
    }
  } finally {
    if (!disposed && id === loadId && revision === articleToolRevision) articleToolLoading.value = false
  }
}
async function navigateMindMap(id: string): Promise<void> {
  const target = headingForHash(`#${encodeURIComponent(id)}`)
  if (!target || !/^H[1-4]$/.test(target.tagName)) return
  const articleId = loadId
  // Collapse before router positioning; hiding a map after scrolling would move the heading.
  articleToolRevision += 1
  articleTool.value = null
  await nextTick()
  if (articleId !== loadId || disposed || !target.isConnected) return
  if (route.hash !== `#${target.id}`) await router.replace({ query: route.query, hash: `#${target.id}` })
  else target.scrollIntoView({ block: 'start', behavior: 'auto' })
  if (articleId === loadId && !disposed && target.isConnected) target.focus({ preventScroll: true })
}
async function openParagraphNotes(): Promise<void> {
  if (!post.value || paragraphPanelLoading.value || disposed) return
  const revision = readingToolsRevision
  const id = loadId
  paragraphPanelError.value = ''
  paragraphPanelLoading.value = true
  try {
    const component = paragraphPanel.value ?? (await import('@/components/BlogParagraphNotes.vue')).default
    if (disposed || id !== loadId || revision !== readingToolsRevision) return
    paragraphPanel.value = component
    paragraphPanelOpen.value = true
  } catch {
    if (!disposed && id === loadId && revision === readingToolsRevision) paragraphPanelError.value = '摘录工具加载失败，请重试。'
  } finally {
    if (!disposed && id === loadId && revision === readingToolsRevision) paragraphPanelLoading.value = false
  }
}
async function openReadAloud(): Promise<void> {
  if (!post.value || readAloudLoading.value || disposed) return
  const revision = readingToolsRevision
  const id = loadId
  readAloudError.value = ''
  readAloudLoading.value = true
  try {
    const component = readAloudPanel.value ?? (await import('@/components/BlogReadAloud.vue')).default
    if (disposed || id !== loadId || revision !== readingToolsRevision) return
    readAloudPanel.value = component
    readAloudOpen.value = true
  } catch {
    if (!disposed && id === loadId && revision === readingToolsRevision) readAloudError.value = '朗读工具加载失败，请重试。'
  } finally {
    if (!disposed && id === loadId && revision === readingToolsRevision) readAloudLoading.value = false
  }
}
const lightbox = ref<{ images: string[]; index: number } | null>(null)
const progress = ref(0)
const activeHeadingId = ref('')
const copyStatus = ref('')
let loadId = 0
let loadController: AbortController | undefined
let progressFrame: number | undefined
let progressObserver: ResizeObserver | undefined
const relatedPosts = ref<PostSummary[]>([])
const relatedReasons = ref(new Map<string, string>())
const relatedLoading = ref(false)
const relatedError = ref(false)
const seriesPosts = ref<PostSummary[]>([])
const rememberedReading = ref<ReadingRecord | null>(null)
const readingSessionOnly = ref(false)
const readingPositionUnavailable = ref(false)
const restoringReading = ref(false)
const readingNotice = ref('')
let readingTimer: number | undefined
let pendingReading: PendingReadingSample | undefined
let readingWriteRevision = 0
let readingRestore: ReadingRestoreTransaction | undefined
let readingTracking = false
let disposed = false
let relatedRequestedId = -1
const copyTimers = new Map<HTMLButtonElement, number>()

// Error/404 article routes need no parser. Load it only after a valid post arrives.
const markdownParser = shallowRef<MarkdownItType>()
const articleFind = computed(() => {
  const value = route.query.find
  if (typeof value !== 'string' || value.length > 80) return ''
  const query = value.trim()
  return /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(query) ? '' : query
})
let settingsReflow = false
let settingsReflowRevision = 0
let settingsReflowOwner: symbol | undefined
const paragraphAnchor = shallowRef<typeof import('@/lib/blog-paragraph-anchor').paragraphAnchorId>()
async function prepareMarkdown(): Promise<MarkdownItType> {
  const [{ default: MarkdownIt }, { applyMarkdownImageDimensions }, { paragraphAnchorId }] = await Promise.all([
    import('markdown-it/browser'),
    import('@/lib/markdown-image-size'),
    import('@/lib/blog-paragraph-anchor'),
  ])
  paragraphAnchor.value = paragraphAnchorId
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

// Built-in reference links ([label][source] + [source]: URL) and blockquotes only.
// No footnote syntax/plugin: unresolved [^notes] remain ordinary Markdown text.
// 文章图片一律懒加载（正文可能内嵌多张 data URL 大图）
const defaultImageRender = md.renderer.rules.image
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]!
  applyMarkdownImageDimensions(token)
  token.attrSet('loading', 'lazy')
  token.attrSet('decoding', 'async')
  token.attrSet('tabindex', '0')
  token.attrSet('role', 'button')
  token.attrSet('aria-label', `查看图片：${token.content || '文章图片'}`)
  const image = defaultImageRender
    ? defaultImageRender(tokens, idx, options, env, self)
    : self.renderToken(tokens, idx, options)
  // Alt text is also a visual reading aid; escape it rather than accepting raw HTML.
  const caption = (token.content || '').trim()
  return `<span class="article-image">${image}${caption ? `<span class="image-caption" aria-hidden="true">${md.utils.escapeHtml(caption)}</span>` : ''}</span>`
}
  return md
}

// Match visible inline text, not Markdown destinations, titles or embedded image bytes.
function inlineText(children: ReturnType<MarkdownItType['parse']>[number][]): string {
  return children.map(child => {
    if (child.type === 'image') return inlineText(child.children ?? [])
    if (child.type === 'text' || child.type === 'code_inline') return child.content
    return child.type === 'softbreak' || child.type === 'hardbreak' ? ' ' : ''
  }).join('')
}

const renderedArticle = computed(() => {
  const md = markdownParser.value
  if (!post.value || !md) return {
    html: '',
    headings: [] as Array<{ id: string; title: string; level: number }>,
    stats: { hanCharacters: 0, latinWords: 0 },
    images: [] as Array<{ src: string; alt: string; width?: number; height?: number }>,
  }
  const tokens = md.parse(post.value.content_md, {})
  const headings: Array<{ id: string; title: string; level: number }> = []
  const visibleText: string[] = []
  const usedIds = new Set(['app', 'main-content', 'related-reading-title', 'series-reading-title'])
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'fence' || token.type === 'code_block') visibleText.push(token.content)
    if (token.type === 'inline') visibleText.push(inlineText(token.children ?? []))
    if (token.type !== 'heading_open' || !/^h[1-4]$/.test(token.tag)) continue
    const inline = tokens[index + 1]
    const title = (inlineText(inline?.children ?? []) || inline?.content || '').trim()
    const base = title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section'
    let id = base
    let suffix = 2
    while (usedIds.has(id)) id = `${base}-${suffix++}`
    usedIds.add(id)
    token.attrSet('id', id)
    token.attrSet('tabindex', '-1')
    const level = Number(token.tag.slice(1))
    if (level === 2 || level === 3) headings.push({ id, title: title || id, level })
  }
  // A second pass reserves every existing heading ID before paragraph allocation.
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'paragraph_open' || token.hidden) continue
    const inline = tokens[index + 1]
    const text = inlineText(inline?.children ?? []).trim()
    if (!text) continue
    const createParagraphAnchorId = paragraphAnchor.value
    if (!createParagraphAnchorId) continue
    token.attrSet('id', createParagraphAnchorId(text, usedIds))
    token.attrSet('data-paragraph', '')
    token.attrSet('tabindex', '-1')
  }
  const text = visibleText.join(' ')
  const stats = {
    hanCharacters: (text.match(/\p{Script=Han}/gu) ?? []).length,
    latinWords: (text.match(/\p{Script=Latin}[\p{Script=Latin}\p{M}\p{N}]*(?:['’][\p{Script=Latin}\p{M}\p{N}]+)*/gu) ?? []).length,
  }
  const html = md.renderer.render(tokens, md.options, {})
  // The renderer has already applied editor-recorded dimensions. Reuse parsed image
  // tokens, never scan raw Markdown (which would treat code and data bytes as covers).
  const images: Array<{ src: string; alt: string; width?: number; height?: number }> = []
  for (const token of tokens) {
    if (token.type !== 'inline') continue
    for (const child of token.children ?? []) {
      if (child.type !== 'image') continue
      images.push({ src: String(child.attrGet('src') ?? ''), alt: inlineText(child.children ?? []) || String(child.content ?? ''),
        width: Number(child.attrGet('width')) || undefined, height: Number(child.attrGet('height')) || undefined })
    }
  }
  return { html, headings, stats, images }
})

const activeHeadingTitle = computed(() => renderedArticle.value.headings.find(({ id }) => id === activeHeadingId.value)?.title ?? '')
const outlineQuery = ref('')
const outlineSearchRef = ref<HTMLInputElement>()
const outlineStatusId = `${readingProgressTitleId}-outline`
const outlineHeadings = computed(() => {
  const terms = outlineQuery.value.slice(0, 80).normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
  return renderedArticle.value.headings.filter(heading => {
    const title = heading.title.normalize('NFKC').toLowerCase()
    return terms.every(term => title.includes(term))
  })
})
const missingAnchor = ref(false)
// Resolve after Vue has patched the article and its related-reading heading,
// not during render against an outgoing/missing body. No polling is needed.
watch([() => route.hash, post, loading, preparingAnchor, markdownRef, pageRef], () => {
  missingAnchor.value = false
  if (!route.hash || !post.value || loading.value || preparingAnchor.value || !markdownRef.value) return
  try {
    const id = decodeURIComponent(route.hash.slice(1))
    if (id === 'main-content') return
    const page = pageRef.value
    const target = document.getElementById(id)
    if (target && (markdownRef.value.contains(target) || page?.contains(target) || target.contains(page ?? null))) return
    // A transition-overlapped outgoing page can temporarily own a duplicate ID.
    missingAnchor.value = !Array.from(page?.querySelectorAll<HTMLElement>('[id]') ?? []).some(element => element.id === id)
  } catch { missingAnchor.value = true }
}, { flush: 'post' })
const anchorRecoveryPending = ref(false)
let anchorNavigationRevision = 0

function clearOutlineQuery(): void {
  outlineQuery.value = ''
  outlineSearchRef.value?.focus()
}
function onOutlineKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const links = Array.from(outlineRef.value?.querySelectorAll<HTMLAnchorElement>('nav a[href^="#"]') ?? [])
  const index = links.indexOf(event.target as HTMLAnchorElement)
  const searching = event.target === outlineSearchRef.value
  if (searching && event.key === 'Escape' && outlineQuery.value) {
    event.preventDefault()
    clearOutlineQuery()
    return
  }
  if (!links.length || (!searching && index < 0)) return
  let next: number
  if (event.key === 'ArrowDown' || (searching && event.key === 'Enter')) next = searching ? 0 : Math.min(index + 1, links.length - 1)
  else if (event.key === 'ArrowUp') next = searching ? links.length - 1 : Math.max(0, index - 1)
  else if (!searching && event.key === 'Home') next = 0
  else if (!searching && event.key === 'End') next = links.length - 1
  else return
  event.preventDefault()
  if (searching && event.key === 'Enter') links[next]?.click()
  else links[next]?.focus()
}

async function recoverMissingAnchor(event: MouseEvent): Promise<void> {
  if (!missingAnchor.value || anchorRecoveryPending.value || disposed || document.hidden) return
  const id = loadId
  const body = markdownRef.value
  const hash = route.hash
  const path = route.path
  const query = route.query
  const queryKey = JSON.stringify(query)
  const trigger = event.currentTarget
  const recoveryRevision = ++anchorNavigationRevision
  anchorRecoveryPending.value = true
  anchorRecoveryError.value = ''
  try {
    await router.replace({ path, query, hash: '' })
    await nextTick()
    if (disposed || recoveryRevision !== anchorNavigationRevision || id !== loadId || body !== markdownRef.value || route.path !== path || JSON.stringify(route.query) !== queryKey) return
    if (route.hash) {
      if (route.hash === hash) anchorRecoveryError.value = '暂时无法移除锚点，请重试；也可继续阅读正文。'
      return
    }
    // Removing the notice must not leave keyboard focus on a detached button.
    // A newer deliberate focus choice, however, belongs to the visitor.
    if (!document.hidden && (document.activeElement === trigger || document.activeElement === document.body)) titleRef.value?.focus({ preventScroll: true })
  } catch {
    if (!disposed && recoveryRevision === anchorNavigationRevision && id === loadId && body === markdownRef.value && route.path === path && route.hash === hash && JSON.stringify(route.query) === queryKey) {
      anchorRecoveryError.value = '暂时无法移除锚点，请重试；也可继续阅读正文。'
    }
  } finally {
    if (recoveryRevision === anchorNavigationRevision && id === loadId && body === markdownRef.value) anchorRecoveryPending.value = false
  }
}

function clearCopyTimers(): void {
  for (const timer of copyTimers.values()) window.clearTimeout(timer)
  copyTimers.clear()
  copyStatus.value = ''
}

async function loadPost(slug: string): Promise<void> {
  outlineQuery.value = ''
  anchorRecoveryError.value = ''
  anchorNavigationError.value = ''
  anchorNavigationRevision++
  anchorRecoveryPending.value = false
  closeReadingTools()
  flushReadingMemory()
  cancelReadingRestore()
  readingTracking = false
  rememberedReading.value = null
  readingPositionUnavailable.value = false
  readingNotice.value = ''
  const id = ++loadId
  loadController?.abort()
  loadController = new AbortController()
  clearCopyTimers()
  imageNotice.value = ''
  loading.value = true
  preparingAnchor.value = Boolean(route.hash)
  post.value = null
  errorText.value = ''
  canRetry.value = false
  prevPost.value = null
  nextPostNav.value = null
  lightbox.value = null
  progress.value = 0
  activeHeadingId.value = ''
  relatedPosts.value = []
  relatedReasons.value = new Map()
  seriesPosts.value = []
  relatedLoading.value = false
  relatedError.value = false
  let api: typeof import('@/lib/api') | undefined
  try {
    api = await import('@/lib/api')
    if (id !== loadId || disposed) return
    const result = await api.fetchPost(slug, loadController.signal)
    if (id !== loadId) return
    const parser = markdownParser.value ?? await prepareMarkdown()
    if (id !== loadId || disposed) return
    markdownParser.value = parser
    post.value = result.post
    const memory = readReadingMemory(result.post.slug)
    updateReadingOffer(memory)
    prevPost.value = result.previous
    nextPostNav.value = result.next
    applyMetadata(articleMetadata(route.path, result.post, { images: renderedArticle.value.images }))
    void loadRelatedPosts(result.post, id, loadController.signal)
  } catch (error) {
    if (id !== loadId) return
    const missing = api && error instanceof api.ApiError && error.status === 404
    errorText.value = missing ? '文章不存在。' : '服务暂时不可用，请稍后重试。'
    canRetry.value = !missing
    applyMetadata(errorMetadata(route.path, missing ? 404 : 503))
  } finally {
    if (id === loadId) loading.value = false
  }
  if (id === loadId) {
    await prepareCodeBlocks(id)
    if (id === loadId) {
      if (route.hash) await prepareAnchorImages(id)
      if (id !== loadId) return
      preparingAnchor.value = false
      queueProgressUpdate()
    }
  }
}

async function retryPost(): Promise<void> {
  const slug = route.params.slug
  if (typeof slug !== 'string' || loading.value || !canRetry.value) return
  const expected = loadId + 1
  await loadPost(slug)
  if (loadId !== expected || !post.value) return
  const anchor = headingForHash(route.hash)
  const active = document.activeElement
  if (active && active !== document.body && active !== anchor) return
  if (anchor) anchor.scrollIntoView({ block: 'start', behavior: 'instant' })
  const target = anchor ?? titleRef.value
  target?.focus({ preventScroll: true })
}

function articleTags(tags: unknown): Set<string> {
  if (typeof tags !== 'string') return new Set()
  return new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean))
}

async function loadRelatedPosts(article: PostFull, id: number, signal: AbortSignal): Promise<void> {
  const tags = articleTags(article.tags)
  const seriesOnly = typeof article.tags === 'string' && article.tags.split(',').some(tag => /^系列[:：]\s*\S/.test(tag.trim()))
  if ((!tags.size && !seriesOnly) || id !== loadId || signal.aborted || relatedRequestedId === id) return
  relatedRequestedId = id
  relatedLoading.value = true
  try {
    // One bounded recent-summary window, never an all-site or adjacent-article search.
    const { fetchPosts } = await import('@/lib/api')
    if (id !== loadId || signal.aborted) return
    const page = await fetchPosts(12, 0, signal)
    if (id !== loadId || signal.aborted) return
    const windowPosts = page.posts.slice(0, 12)
    seriesPosts.value = windowPosts
    const { rankLoadedBlogRecommendations } = await import('@/lib/blog-recommendations')
    if (id !== loadId || signal.aborted) return
    const ranked = rankLoadedBlogRecommendations(article, windowPosts)
    relatedPosts.value = ranked.map(({ post }) => post)
    relatedReasons.value = new Map(ranked.map(({ post, reason }) => [post.slug, reason]))
  } catch {
    if (id === loadId && !signal.aborted) relatedError.value = true
  } finally {
    if (id === loadId && !signal.aborted) relatedLoading.value = false
  }
}

/** 上一篇（更新的）/下一篇（更旧的），列表按 created_at DESC */
const prevPost = ref<PostSummary | null>(null)
const nextPostNav = ref<PostSummary | null>(null)

watch(
  () => String(route.params.slug ?? ''),
  (slug) => {
    if (slug) void loadPost(slug)
    else {
      flushReadingMemory()
      cancelReadingRestore()
      readingTracking = false
      ++loadId
      loadController?.abort()
      lightbox.value = null
    }
  },
  { immediate: true },
)

// ---------- 代码块复制按钮（v-html 渲染后手动装饰） ----------
async function prepareCodeBlocks(id: number): Promise<void> {
  await nextTick()
  if (id !== loadId || !loadController) return
  const body = markdownRef.value
  const blocks = body?.querySelectorAll('pre')
  if (!blocks?.length) return
  const signal = loadController.signal
  try {
    const { decorateCodeBlocks } = await import('@/lib/blog-code-blocks')
    if (!signal.aborted && body === markdownRef.value) {
      decorateCodeBlocks(blocks, copyTimers, message => { copyStatus.value = message }, signal)
    }
  } catch {
    if (!signal.aborted) copyStatus.value = '代码工具加载失败，可手动选择代码复制。'
  }
}

function headingForHash(hash: string): HTMLElement | null {
  if (!hash) return null
  try {
    const target = document.getElementById(decodeURIComponent(hash.slice(1)))
    return target && markdownRef.value?.contains(target) ? target : null
  } catch {
    return null
  }
}

watch(() => route.hash, () => {
  anchorRecoveryError.value = ''
  anchorNavigationError.value = ''
  anchorRecoveryPending.value = false
  // Successful local navigation changes this hash too; only a competing action
  // or article load invalidates its revision. Awaiters also recheck route identity.
}, { flush: 'sync' })

// 路由用 replaceState 切换锚点时，浏览器不会同步更新 :target。
watch([() => route.hash, markdownRef], ([hash], _previous, onCleanup) => {
  if (!post.value) return
  const target = headingForHash(hash)
  if (!target) return
  target.classList.add('is-linked-heading')
  onCleanup(() => target.classList.remove('is-linked-heading'))
}, { flush: 'post' })

async function prepareAnchorImages(id: number): Promise<void> {
  const target = headingForHash(route.hash)
  if (!target) return
  const images = Array.from(markdownRef.value?.querySelectorAll('img') ?? []).filter((image) =>
    Boolean(image.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING))
  if (!images.length) return
  await Promise.race([
    Promise.all(images.map((image) => {
      image.loading = 'eager'
      return image.decode().catch(() => {})
    })),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ])
  if (id === loadId && target.isConnected && document.activeElement === document.body && headingForHash(route.hash) === target) {
    target.focus({ preventScroll: true })
  }
}

async function onHeadingLink(event: MouseEvent): Promise<void> {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
  if (!link) return
  const hash = link.getAttribute('href') ?? ''
  const target = headingForHash(hash)
  if (!target) return
  const articleId = loadId
  const navigationRevision = ++anchorNavigationRevision
  anchorRecoveryPending.value = false
  const body = markdownRef.value
  const path = route.path
  const query = route.query
  const queryKey = JSON.stringify(query)
  const originalHash = route.hash
  const focusOrigin = document.activeElement
  const outline = outlineRef.value
  const wasOpen = outline?.open ?? false
  const nextHash = `#${target.id}`
  const current = (): boolean => !disposed && navigationRevision === anchorNavigationRevision
    && articleId === loadId && body === markdownRef.value && target.isConnected
    && route.path === path && JSON.stringify(route.query) === queryKey
  event.preventDefault()
  anchorNavigationError.value = ''
  // Fold before the router measures the target, so hiding the menu cannot shift the final anchor.
  if (outline && window.matchMedia('(max-width: 720px)').matches) {
    outline.open = false
    await nextTick()
  }
  if (!current() || route.hash !== originalHash) return
  try {
    if (route.hash !== nextHash) await router.replace({ query, hash: nextHash })
    else {
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      target.scrollIntoView({ block: 'start', behavior })
    }
    if (!current()) return
    if (route.hash !== nextHash) {
      if (route.hash === originalHash) throw new Error('Anchor navigation did not complete')
      return
    }
    activeHeadingId.value = target.id
    if (!document.hidden && (document.activeElement === focusOrigin || document.activeElement === document.body)) target.focus({ preventScroll: true })
  } catch {
    if (!current() || route.hash !== originalHash) return
    anchorNavigationError.value = '章节定位暂时失败，请重试目录链接；正文仍可继续阅读。'
    if (outline && wasOpen && !document.hidden && (document.activeElement === link || document.activeElement === document.body)) {
      outline.open = true
      link.focus({ preventScroll: true })
    }
  }
}

// ---------- 文内图片点击放大（Lightbox） ----------
async function onMarkdownImage(event: MouseEvent | KeyboardEvent): Promise<void> {
  const target = event.target
  if (!(target instanceof HTMLImageElement)) {
    if (event instanceof MouseEvent) void onHeadingLink(event)
    return
  }
  if (event instanceof KeyboardEvent && (event.isComposing || event.keyCode === 229 || (event.key !== 'Enter' && event.key !== ' '))) return
  const src = target.getAttribute('src')
  if (!src) return
  event.preventDefault()
  target.focus({ preventScroll: true })
  imageNotice.value = ''
  if (!ArticleLightbox.value) {
    const id = loadId
    const revision = articleToolRevision
    try {
      const viewer = await import('@/components/Lightbox.vue')
      if (id !== loadId || revision !== articleToolRevision || document.activeElement !== target) return
      ArticleLightbox.value = viewer.default
    } catch {
      if (id === loadId && revision === articleToolRevision) imageNotice.value = '图片查看器加载失败，请再次点击图片重试。'
      return
    }
  }
  const imageElements = Array.from(markdownRef.value?.querySelectorAll('img[src]') ?? [])
  const images = imageElements.map((img) => img.getAttribute('src')!)
  lightbox.value = { images, index: Math.max(0, imageElements.indexOf(target)) }
}

// Cache only the rendered heading elements; scroll never reparses Markdown.
let readingHeadings: HTMLElement[] = []
function updateActiveHeading(): void {
  let active = ''
  const threshold = Math.min(160, window.innerHeight * 0.25)
  for (const heading of readingHeadings) {
    if (heading.getBoundingClientRect().top > threshold) break
    active = heading.id
  }
  activeHeadingId.value = active
}

function updateReadingOffer(latest: ReadingMemoryResult): void {
  readingPositionUnavailable.value = latest.source === 'unavailable'
  rememberedReading.value = latest.record
  readingSessionOnly.value = latest.sessionOnly
  if (!readingPositionUnavailable.value && readingNotice.value === '暂时无法读取本机阅读位置，请手动继续阅读。') readingNotice.value = ''
}

function clearPendingReading(): void {
  // Invalidate even a callback already dequeued by the event loop. Such a timer
  // must not flush a newer sample after a restore/layout boundary.
  readingWriteRevision++
  if (readingTimer !== undefined) window.clearTimeout(readingTimer)
  readingTimer = undefined
  pendingReading = undefined
}

function flushReadingMemory(): void {
  const sample = pendingReading
  clearPendingReading()
  if (!sample) return
  readingSessionOnly.value = writeReadingMemory(sample.slug, sample.ratio, sample.context)
  // A first save should make the existing resume offer available immediately.
  // Read back the authoritative result: another tab may have changed or cleared it.
  if (!disposed && sample.slug === post.value?.slug) refreshReadingOffer()
}

/** Cross-tab updates change only the explicit resume offer, never the viewport. */
function refreshReadingOffer(): void {
  const current = post.value
  if (!current || loading.value || disposed) return
  updateReadingOffer(readReadingMemory(current.slug))
}

function retryReadingOffer(): void {
  refreshReadingOffer()
  if (!readingPositionUnavailable.value) readingNotice.value = ''
}

function retainPendingReadingInSession(): void {
  const sample = pendingReading
  clearPendingReading()
  if (!sample) return
  readingSessionOnly.value = retainSessionReadingMemory(sample.slug, sample.ratio, sample.context)
  if (sample.slug === post.value?.slug) refreshReadingOffer()
}

function onReadingStorage(event: StorageEvent): void {
  if (disposed || loading.value || (event.key !== READING_MEMORY_KEY && event.key !== null)) return
  try {
    if (event.storageArea !== window.localStorage) return
  } catch {
    if (readingRestore) cancelReadingRestore()
    // Accessing localStorage itself may throw before getItem is reached. Do not
    // leave a throttle that can persist pre-event work after that getter recovers.
    retainPendingReadingInSession()
    return
  }
  const previous = rememberedReading.value
  // The payload (including a null newValue) may describe an older mutation.
  // Only a successful current read can invalidate this transaction or sample.
  const currentPost = post.value
  if (!currentPost) return
  const latest = readReadingMemory(currentPost.slug)
  updateReadingOffer(latest)
  if (readingRestore && (latest.source === 'unavailable' ||
    latest.source !== readingRestore.source || !sameReadingRecord(previous, latest.record))) {
    cancelReadingRestore()
  }
  // This first read is the current storage observation for the event. If it is
  // unavailable, do not make a second read for a different pending slug: a
  // transiently recovered second read could otherwise bless pre-clear work.
  if (latest.source === 'unavailable' && pendingReading) {
    retainPendingReadingInSession()
    return
  }
  if (!pendingReading) return
  const sampleState = pendingReading.slug === currentPost.slug ? latest : readReadingMemory(pendingReading.slug)
  if (sampleState.source === 'unavailable') {
    // This operation cannot retry a read or setItem, including a transient failure
    // followed immediately by recovery. The pending observation stays in this tab.
    retainPendingReadingInSession()
    return
  }
  const eventClearSignal = event.key === null || event.newValue === null
  const result = reconcilePendingReadingSample(pendingReading, sampleState, eventClearSignal)
  if (result.kind === 'keep') return
  if (result.kind === 'rebase') {
    pendingReading = result.sample
    return
  }
  clearPendingReading()
}

function cancelReadingRestore(): void {
  if (readingRestore) readingNotice.value = ''
  readingRestore?.controller.abort()
  readingRestore = undefined
  restoringReading.value = false
}

function beginReadingInput(event: Event): void {
  if (readingPositionBlocked()) return
  if (event.type === 'pointerdown' && (event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]')) return
  if (event instanceof KeyboardEvent) {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
      !['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key) ||
      (event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]')) return
  }
  // User input wins over a pending explicit restore as well as router positioning.
  cancelReadingRestore()
  readingTracking = true
}

function onReadingSettingsLayoutStart(owner: symbol): void {
  settingsReflowRevision++
  settingsReflowOwner = owner
  settingsReflow = true
  clearPendingReading()
  cancelReadingRestore()
}
function onReadingSettingsLayoutEnd(owner: symbol, result: { preserved: boolean }): void {
  if (settingsReflowOwner !== owner) return
  settingsReflowOwner = undefined
  settingsReflow = false
  if (result.preserved) {
    readingTracking = true
    rememberReadingScroll()
    queueProgressUpdate()
  }
}

function onReadingVisibility(): void {
  if (document.hidden) {
    cancelReadingRestore()
    flushReadingMemory()
    readingTracking = false
  } else {
    // Returning to a tab does not save a position or auto-resume. Require fresh
    // reader input before tracking scroll again (including browser restoration).
    refreshReadingOffer()
  }
}

function onReadingPageHide(): void {
  cancelReadingRestore()
  flushReadingMemory()
  readingTracking = false
}

function onReadingPageShow(): void {
  cancelReadingRestore()
  readingTracking = false
  refreshReadingOffer()
}

function onReadingScroll(): void {
  cancelReadingRestore()
  if (readingPositionBlocked()) return
  rememberReadingScroll()
  queueProgressUpdate()
}

function rememberReadingScroll(): void {
  if (!readingTracking || settingsReflow || disposed || loading.value || restoringReading.value || lightbox.value || !post.value || !markdownRef.value) return
  const slug = post.value.slug
  // Timestamp the user-observed sample, not its later throttled/pagehide flush.
  // A newer tab can legitimately have a *smaller* ratio after rereading backwards.
  const observedAt = Date.now()
  // Scroll events can be frequent: reuse the checkpoint captured for the first
  // pending sample of this article, while still refreshing its sample time/ratio.
  const checkpoint = pendingReading?.slug === slug
    ? pendingReading.checkpoint
    : readReadingMemory(slug).checkpoint ?? { raw: null, record: null }
  pendingReading = {
    slug,
    ratio: bodyReadingRatio(markdownRef.value, window.innerHeight),
    context: { observedAt, checkpoint },
    checkpoint,
  }
  if (readingTimer === undefined) {
    const reflowRevision = settingsReflowRevision
    const writeRevision = ++readingWriteRevision
    readingTimer = window.setTimeout(() => {
      if (writeRevision !== readingWriteRevision) return
      if (settingsReflow || reflowRevision !== settingsReflowRevision) {
        clearPendingReading()
        return
      }
      flushReadingMemory()
    }, READING_WRITE_DELAY)
  }
}

function readingPositionBlocked(): boolean {
  return Boolean(disposed || document.hidden || settingsReflow || lightbox.value ||
    pageRef.value?.closest('[inert]') || document.querySelector?.('[aria-modal="true"]'))
}

function restoreTransactionIsCurrent(transaction: ReadingRestoreTransaction): boolean {
  const location: ReadingRestoreLocation = {
    body: markdownRef.value,
    slug: post.value?.slug,
    articleId: loadId,
    path: route.path,
    query: route.query,
    hash: route.hash,
    transaction: readingRestore,
    disposed,
    blocked: readingPositionBlocked(),
  }
  return isReadingRestoreTransactionCurrent(transaction, location)
}

async function continueReading(): Promise<void> {
  const body = markdownRef.value
  if (!body || !post.value || loading.value || route.hash || readingPositionBlocked() || restoringReading.value) return
  // The offer may have been displayed before a tab updated/removed this record.
  // Revalidate at the explicit click; a stale offer must never restore old data.
  const latestAtClick = readReadingMemory(post.value.slug)
  updateReadingOffer(latestAtClick)
  const record = latestAtClick.record
  if (latestAtClick.source === 'unavailable') {
    readingNotice.value = '暂时无法读取本机阅读位置，请手动继续阅读。'
    return
  }
  if (!record) {
    readingNotice.value = '本机阅读位置已清除，请手动继续阅读。'
    return
  }
  // This explicit choice replaces pre-click scroll work (for example scrolling
  // back to the resume button). Do not let that older throttle callback overwrite
  // the selected record while image/font layout is pending. Fresh user input
  // still cancels the transaction and starts a new observation normally.
  clearPendingReading()
  readingTracking = false
  const controller = new AbortController()
  const transaction: ReadingRestoreTransaction = {
    controller,
    body,
    slug: post.value.slug,
    articleId: loadId,
    path: route.path,
    query: route.query,
    record: { ratio: record.ratio, updatedAt: record.updatedAt },
    source: latestAtClick.source,
  }
  readingRestore = transaction
  restoringReading.value = true
  readingNotice.value = '正在等待图片与版面…'
  try {
    const ready = await waitForReadingLayout(body, controller.signal, record.ratio)
    if (!ready || !restoreTransactionIsCurrent(transaction)) {
      if (controller.signal.aborted || readingPositionBlocked()) cancelReadingRestore()
      return
    }
    // The pre-click sample was cancelled, not written. A truly competing saved
    // record still invalidates the choice, including events not yet dispatched.
    const latest = readReadingMemory(transaction.slug)
    updateReadingOffer(latest)
    const decision = decideReadingRestoreRecord(transaction, latest)
    if (decision.kind !== 'restore') {
      readingNotice.value = decision.kind === 'changed'
        ? '本机阅读位置已变化，请重新选择继续阅读。'
        : decision.kind === 'unavailable'
          ? '暂时无法读取本机阅读位置，请手动继续阅读。'
          : '本机阅读位置已清除，请手动继续阅读。'
      return
    }
    // No async gap is allowed between the final ownership check and the scroll.
    if (!restoreTransactionIsCurrent(transaction)) return
    const top = bodyReadingTop(body, decision.record.ratio, window.innerHeight, window.scrollY)
    if (!restoreTransactionIsCurrent(transaction)) return
    window.scrollTo({ top, behavior: 'instant' })
    readingTracking = true
    readingNotice.value = `已按当前正文版面定位到约 ${Math.round(decision.record.ratio * 100)}%，图片延迟加载时位置可能略有变化。`
    queueProgressUpdate()
  } catch {
    if (readingRestore === transaction && restoreTransactionIsCurrent(transaction)) readingNotice.value = '暂时无法定位，请手动继续阅读。'
  } finally {
    controller.abort()
    if (readingRestore === transaction) {
      restoringReading.value = false
      readingRestore = undefined
    }
  }
}

watch(() => [route.path, route.query, route.hash] as const, () => {
  if (readingRestore) cancelReadingRestore()
  readingNotice.value = ''
})

// ---------- 阅读进度：只测正文，目录、相邻文章和推荐不计入 ----------
function queueProgressUpdate(): void {
  if (progressFrame !== undefined) return
  progressFrame = window.requestAnimationFrame(() => {
    progressFrame = undefined
    if (window.scrollY > 160) backTopRequested.value = true
    const body = markdownRef.value
    if (!post.value || !body) {
      progress.value = 0
      activeHeadingId.value = ''
      return
    }
    updateActiveHeading()
    const rect = body.getBoundingClientRect()
    const distance = rect.height - window.innerHeight
    // Start when the article body reaches the viewport and finish when its end does.
    progress.value = distance > 0
      ? Math.max(0, Math.min(1, -rect.top / distance))
      : rect.bottom <= window.innerHeight ? 1 : 0
  })
}

watch(markdownRef, (body) => {
  cancelReadingRestore()
  readingHeadings = Array.from(body?.querySelectorAll<HTMLElement>('h2[id], h3[id]') ?? [])
  progressObserver?.disconnect()
  progressObserver = undefined
  if (body && typeof ResizeObserver !== 'undefined') {
    progressObserver = new ResizeObserver(queueProgressUpdate)
    progressObserver.observe(body)
    // Header/font/TOC resizing can move the body without changing its own height.
    if (body.parentElement) progressObserver.observe(body.parentElement)
  }
  queueProgressUpdate()
}, { flush: 'post' })

onMounted(() => {
  window.addEventListener('scroll', onReadingScroll, { passive: true })
  window.addEventListener('resize', queueProgressUpdate, { passive: true })
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(type, beginReadingInput, { passive: true })
  window.addEventListener('pagehide', onReadingPageHide)
  window.addEventListener('pageshow', onReadingPageShow)
  window.addEventListener('storage', onReadingStorage)
  window.addEventListener('visibilitychange', onReadingVisibility, true)
  queueProgressUpdate()
})
onUnmounted(() => {
  disposed = true
  anchorNavigationRevision++
  anchorRecoveryPending.value = false
  flushReadingMemory()
  cancelReadingRestore()
  ++loadId
  loadController?.abort()
  clearCopyTimers()
  progressObserver?.disconnect()
  progressObserver = undefined
  readingHeadings = []
  window.removeEventListener('scroll', onReadingScroll)
  window.removeEventListener('resize', queueProgressUpdate)
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.removeEventListener(type, beginReadingInput)
  window.removeEventListener('pagehide', onReadingPageHide)
  window.removeEventListener('pageshow', onReadingPageShow)
  window.removeEventListener('storage', onReadingStorage)
  window.removeEventListener('visibilitychange', onReadingVisibility, true)
  if (progressFrame !== undefined) window.cancelAnimationFrame(progressFrame)
})

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}


/** Visible Chinese characters / Latin words, including code and image captions.
 * Estimate at 400 characters / 220 words per minute, rounded up.
 */
const readMinutes = computed(() => {
  if (!post.value) return 0
  const { hanCharacters, latinWords } = renderedArticle.value.stats
  return Math.max(1, Math.ceil(hanCharacters / 400 + latinWords / 220))
})

// The fixed bar is intentionally visual-only. This compact model gives the reader
// a text equivalent without counting the outline, recommendations, or tool panels.
const READING_PROGRESS_MILESTONES = [0, 25, 50, 75, 100] as const
const READING_PROGRESS_LABEL_LIMIT = 120
interface ReadingProgressSummary {
  readonly articleKey: string
  readonly ratio: number
  readonly percent: number
  readonly milestone: number
  readonly milestoneLabel: string
  readonly progressState: 'start' | 'reading' | 'near-end' | 'complete'
  readonly progressStateLabel: string
  readonly hasSections: boolean
  readonly isComplete: boolean
  readonly sectionIndex: number
  readonly sectionCount: number
  readonly sectionLabel: string
  readonly sectionPositionLabel: string
  readonly sectionTitle: string
  readonly remainingMinutes: number
  readonly remainingLabel: string
  readonly ariaValueText: string
}

function clampReadingProgress(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

/** Keep titles readable in status text without changing their actual anchor or display in the outline. */
function readingProgressLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const cleaned = value
    .replace(/[\t-\r\u0085​⁠﻿\p{Bidi_Control}]/gu, ' ')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/gu, ' ')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return fallback
  return Array.from(cleaned).slice(0, READING_PROGRESS_LABEL_LIMIT).join('') || fallback
}

function progressMilestone(ratio: number): number {
  const percent = Math.floor(clampReadingProgress(ratio) * 100)
  let result = 0
  for (const milestone of READING_PROGRESS_MILESTONES) {
    if (percent >= milestone) result = milestone
  }
  return result
}

function progressMilestoneLabel(milestone: number): string {
  switch (milestone) {
    case 25: return '已读四分之一'
    case 50: return '已读一半'
    case 75: return '接近读完'
    case 100: return '全文完成'
    default: return '阅读刚开始'
  }
}

function progressState(ratio: number): ReadingProgressSummary['progressState'] {
  if (ratio <= 0) return 'start'
  if (ratio >= 1) return 'complete'
  return ratio >= 0.75 ? 'near-end' : 'reading'
}

function progressStateLabel(state: ReadingProgressSummary['progressState']): string {
  switch (state) {
    case 'complete': return '已读完'
    case 'near-end': return '接近结尾'
    case 'reading': return '阅读中'
    default: return '尚未开始'
  }
}

function remainingReadingMinutes(total: number, ratio: number): number {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.ceil(total) : 0
  if (!safeTotal || ratio >= 1) return 0
  return Math.max(1, Math.ceil(safeTotal * (1 - ratio)))
}

function readingSectionPosition(index: number, count: number): string {
  return count > 0 && index >= 0 ? `第 ${index + 1} 节，共 ${count} 节` : '尚未进入章节'
}

type ReadingProgressChange = 'none' | 'article' | 'section' | 'milestone'
function readingProgressChange(
  previous: ReadingProgressSummary | undefined,
  next: ReadingProgressSummary,
): ReadingProgressChange {
  if (!previous || previous.articleKey !== next.articleKey) return 'article'
  if (previous.sectionIndex !== next.sectionIndex) return 'section'
  if (next.milestone > previous.milestone && next.milestone > 0) return 'milestone'
  return 'none'
}

function readingProgressState(): ReadingProgressSummary {
  const ratio = clampReadingProgress(progress.value)
  const percent = Math.floor(ratio * 100)
  const headings = renderedArticle.value.headings
  const sectionIndex = headings.findIndex(({ id }) => id === activeHeadingId.value)
  const sectionCount = headings.length
  const heading = sectionIndex >= 0 ? headings[sectionIndex] : undefined
  const sectionTitle = readingProgressLabel(heading?.title, sectionIndex >= 0 ? '未命名标题' : '正文开头')
  const sectionLabel = sectionCount
    ? sectionIndex >= 0 ? `第 ${sectionIndex + 1} / ${sectionCount} 节` : '正文开头'
    : '正文'
  const milestone = progressMilestone(ratio)
  const state = progressState(ratio)
  const remainingMinutes = remainingReadingMinutes(readMinutes.value, ratio)
  const remainingLabel = remainingMinutes
    ? `约还剩 ${remainingMinutes} 分钟`
    : ratio >= 1 ? '已读完' : '正在计算阅读时间'
  const positionLabel = `${sectionLabel} · ${sectionTitle}`
  const articleKey = post.value?.slug ?? ''
  return {
    articleKey,
    ratio,
    percent,
    milestone,
    milestoneLabel: progressMilestoneLabel(milestone),
    progressState: state,
    progressStateLabel: progressStateLabel(state),
    hasSections: sectionCount > 0,
    isComplete: ratio >= 1,
    sectionIndex,
    sectionCount,
    sectionLabel,
    sectionPositionLabel: readingSectionPosition(sectionIndex, sectionCount),
    sectionTitle,
    remainingMinutes,
    remainingLabel,
    ariaValueText: `${percent}%；${positionLabel}；${remainingLabel}；${progressStateLabel(state)}`,
  }
}

const readingProgressSummary = computed(readingProgressState)
const readingProgressAnnouncement = ref('')

function readingProgressAnnouncementText(summary: ReadingProgressSummary, change: ReadingProgressChange): string {
  const title = summary.sectionIndex >= 0 ? `，当前章节为“${summary.sectionTitle}”` : ''
  const milestone = change === 'milestone' ? `，${summary.milestoneLabel}` : ''
  return `文章已读 ${summary.percent}%${title}${milestone}，${summary.remainingLabel}。`
}

// Do not make every scroll event a live-region announcement. Section changes and
// forward quarter milestones are sparse enough to be useful without becoming noise.
watch(readingProgressSummary, (next, previous) => {
  const change = readingProgressChange(previous, next)
  if (change === 'article') {
    readingProgressAnnouncement.value = ''
    return
  }
  if (change === 'section' || change === 'milestone') {
    readingProgressAnnouncement.value = readingProgressAnnouncementText(next, change)
  }
}, { flush: 'post' })
</script>

<template>
  <div ref="pageRef" class="post-page" :data-page-loading="loading || preparingAnchor">
    <!-- 阅读进度条 -->
    <div class="read-progress" :style="{ transform: `scaleX(${progress})` }" aria-hidden="true"></div>
    <main class="container">
      <PageNav back-to="/blog" back-label="返回 Blog" />

      <p v-if="loading" class="state glass enter" style="--d: 0.1s">加载中…</p>
      <div v-else-if="errorText" class="state glass enter" style="--d: 0.1s">
        <p role="alert">{{ errorText }}</p>
        <button v-if="canRetry" class="retry-btn" type="button" @click="retryPost">重试</button>
      </div>

      <article v-else-if="post" class="post glass enter" :class="{ 'has-anchor': Boolean(route.hash) }" style="--d: 0.1s">
        <header class="post-header">
          <h1 ref="titleRef" class="post-title" tabindex="-1">{{ post.title }}</h1>
          <p class="post-meta">
            <span>{{ formatDate(post.created_at) }}</span>
            <span class="meta-dot" aria-hidden="true">·</span>
            <span>{{ renderedArticle.stats.hanCharacters }} 字 · {{ renderedArticle.stats.latinWords }} 词</span>
            <span>约 {{ readMinutes }} 分钟</span>
            <BlogPostTags :tags="post.tags" />
            <BlogBookmarkButton :title="post.title" :saved="savedSlugs.has(post.slug)" show-label @toggle="toggleBookmark(post.slug)" />
          </p>
          <p v-if="sessionOnly" class="post-meta" role="status">收藏仅在本次浏览中保留。</p>
        </header>
        <div
          class="reading-progress-summary"
          role="group"
          :aria-labelledby="readingProgressTitleId"
          :data-progress-state="readingProgressSummary.progressState"
          :data-progress-complete="readingProgressSummary.isComplete"
        >
          <div class="reading-progress-topline">
            <span :id="readingProgressTitleId">本文进度 · {{ readingProgressSummary.progressStateLabel }}</span>
            <strong>{{ readingProgressSummary.percent }}%</strong>
          </div>
          <div
            class="reading-progress-meter"
            role="progressbar"
            :aria-labelledby="readingProgressTitleId"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="readingProgressSummary.percent"
            :aria-valuetext="readingProgressSummary.ariaValueText"
            :title="readingProgressSummary.sectionPositionLabel"
          >
            <span :style="{ transform: `scaleX(${readingProgressSummary.ratio})` }"></span>
          </div>
          <p class="reading-progress-detail">
            <span :aria-label="readingProgressSummary.sectionPositionLabel">{{ readingProgressSummary.sectionLabel }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ readingProgressSummary.sectionTitle }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ readingProgressSummary.remainingLabel }}</span>
            <span class="reading-progress-milestone">{{ readingProgressSummary.milestoneLabel }}</span>
          </p>
          <p class="reading-progress-announcement" role="status" aria-live="polite">{{ readingProgressAnnouncement }}</p>
        </div>
        <BlogReadingSettings :key="`${post.slug}:reading-settings`" :root="pageRef" :body="markdownRef" :article-key="post.slug" :position-locked="restoringReading || preparingAnchor" @layout-start="onReadingSettingsLayoutStart" @layout-end="onReadingSettingsLayoutEnd" />
        <BlogReadingMode :root="pageRef" :body="markdownRef" :article-key="post.slug" :navigation-key="`${route.fullPath}:${route.hash}`" :position-locked="restoringReading || preparingAnchor" @layout-start="onReadingSettingsLayoutStart" @layout-end="onReadingSettingsLayoutEnd" />
        <BlogToolDisclosure
          :key="`${post.slug}:reading-tools`"
          label="更多阅读工具与本机笔记"
          scope="正文、目录和收藏可直接使用；这里的工具只在当前浏览器按需加载，不会修改公开文章或上传阅读记录。"
          :article-key="post.slug"
          :return-target="titleRef"
          @open="openReadingTools"
          @close="closeReadingTools"
          @focus-reading="closeReadingTools"
        >
          <div class="share-card-entry">
            <button type="button" class="continue-reading" :disabled="shareCardLoading" :aria-expanded="shareCardOpen" @click="shareCardOpen ? shareCardOpen = false : openShareCard()">{{ shareCardLoading ? '正在加载分享卡…' : shareCardOpen ? '收起文章分享卡' : '生成文章分享卡' }}</button>
            <p v-if="shareCardError" role="status">{{ shareCardError }}</p>
          </div>
          <component :is="shareCardPanel" v-if="shareCardOpen && shareCardPanel && shareMetadata" :key="`${post.slug}:share-card`" :metadata="shareMetadata" @close="shareCardOpen = false" />
          <div class="read-aloud-entry">
            <button type="button" class="continue-reading" :disabled="readAloudLoading" :aria-expanded="readAloudOpen" @click="readAloudOpen ? readAloudOpen = false : openReadAloud()">
              {{ readAloudLoading ? '正在加载朗读工具…' : readAloudOpen ? '收起朗读工具' : '朗读文章' }}
            </button>
            <p v-if="readAloudError" role="status">{{ readAloudError }}</p>
          </div>
          <component :is="readAloudPanel" v-if="readAloudOpen && readAloudPanel" :key="post.slug" :slug="post.slug" :body="markdownRef" :content="post.content_md" />
          <section class="article-tool-entry" aria-label="更多阅读工具">
            <div class="article-tool-buttons" role="group" aria-label="选择阅读工具">
              <button v-for="tool in (['compare', 'gallery', 'mindMap', 'comments', 'versions', 'offline', 'series', 'sectionNav'] as const)" :key="tool" type="button" class="continue-reading" :aria-expanded="articleTool === tool" @click="toggleArticleTool(tool)">{{ articleTool === tool ? '收起' : '' }}{{ articleToolLabels[tool] }}</button>
            </div>
            <p v-if="articleToolLoading" role="status">正在加载阅读工具…</p>
            <p v-if="articleToolError" role="status">{{ articleToolError }}</p>
            <component v-if="articleTool === 'offline' && articleTools.offline" :is="articleTools.offline" :key="`${post.slug}:offline`" :slug="post.slug" :title="post.title" :content="post.content_md" :author="post.author" :created-at="post.created_at" @close="toggleArticleTool('offline')" />
            <component v-else-if="articleTool === 'series' && articleTools.series" :is="articleTools.series" :key="`${post.slug}:series`" :slug="post.slug" :title="post.title" :tags="post.tags" :created-at="post.created_at" :posts="seriesPosts" :loading="relatedLoading" :error="relatedError" />
            <component v-else-if="articleTool === 'sectionNav' && articleTools.sectionNav" :is="articleTools.sectionNav" :key="`${post.slug}:sectionNav`" :headings="renderedArticle.headings" :active-heading-id="activeHeadingId" @navigate="navigateMindMap" />
            <component v-else-if="articleTool && articleTools[articleTool]" :is="articleTools[articleTool]" :key="`${post.slug}:${articleTool}`" :slug="post.slug" :title="post.title" :body="markdownRef ?? null" :content="post.content_md" @navigate="navigateMindMap" @open="lightbox = null" />
          </section>
          <div class="paragraph-tools">
            <button type="button" class="continue-reading" :disabled="paragraphPanelLoading" :aria-expanded="paragraphPanelOpen" @click="paragraphPanelOpen ? paragraphPanelOpen = false : openParagraphNotes()">{{ paragraphPanelLoading ? '正在加载摘录工具…' : paragraphPanelOpen ? '收起摘录工具' : '段落分享与摘录笔记' }}</button>
            <p v-if="paragraphPanelError" role="status">{{ paragraphPanelError }}</p>
          </div>
          <component :is="paragraphPanel" v-if="paragraphPanelOpen && paragraphPanel" :key="post.slug" :slug="post.slug" :body="markdownRef" :path="route.fullPath" />
          <section v-if="!loading" class="interaction-entry" aria-label="阅读反馈与本地笔记">
            <button type="button" class="continue-reading" :disabled="interactionsLoading" :aria-expanded="interactionsOpen" @click="toggleInteractions">{{ interactionsLoading ? '正在加载反馈与笔记…' : interactionsOpen ? '收起反馈与本地笔记' : '打开阅读反馈与本地笔记' }}</button>
            <p class="related-scope">反馈与笔记仅保存在当前浏览器，不会上传；当前未开放公开评论。</p>
            <p v-if="interactionsError" role="status">{{ interactionsError }}</p>
            <component :is="interactionsPanel" v-if="interactionsActivated && interactionsPanel" v-show="interactionsOpen" :key="post.slug" :slug="post.slug" :title="post.title" />
          </section>
        </BlogToolDisclosure>
        <aside class="reading-memory" aria-label="本机阅读进度">
          <p v-if="readingPositionUnavailable" role="status" aria-live="polite">暂时无法读取当前浏览器中的阅读位置；请重试读取，或继续手动阅读。</p>
          <p v-if="rememberedReading && !readingPositionUnavailable">上次读到正文约 {{ Math.round(rememberedReading.ratio * 100) }}% · <time :datetime="new Date(rememberedReading.updatedAt).toISOString()">{{ formatDate(rememberedReading.updatedAt) }}</time></p>
          <p v-else-if="!readingPositionUnavailable">阅读位置仅记在当前浏览器，不上传；开始滚动阅读后记录。</p>
          <button v-if="readingPositionUnavailable" type="button" class="continue-reading" @click="retryReadingOffer">重试读取本机位置</button>
          <button v-if="rememberedReading && !readingPositionUnavailable" type="button" class="continue-reading" :disabled="Boolean(route.hash) || restoringReading" @click="continueReading">{{ restoringReading ? '正在定位…' : '继续上次阅读' }}</button>
          <p v-if="route.hash && rememberedReading && !readingPositionUnavailable">当前链接含锚点，优先保留锚点定位。</p>
          <p v-if="readingSessionOnly && !readingPositionUnavailable" role="status">浏览器存储受限，阅读位置仅在本次会话保留。</p>
          <p v-if="readingNotice" role="status" aria-live="polite">{{ readingNotice }}</p>
        </aside>
        <details ref="outlineRef" class="post-outline" @toggle="queueProgressUpdate" @keydown="onOutlineKeydown">
          <summary>目录 <span v-if="renderedArticle.headings.length">{{ outlineQuery ? `${outlineHeadings.length} / ` : '' }}{{ renderedArticle.headings.length }} 节<template v-if="activeHeadingId"> · {{ activeHeadingTitle }}</template></span><span v-else>本文没有可导航的小节</span></summary>
          <div v-if="renderedArticle.headings.length >= 5" class="outline-filter">
            <label :for="`${outlineStatusId}-query`">筛选目录标题</label>
            <input :id="`${outlineStatusId}-query`" ref="outlineSearchRef" v-model="outlineQuery" type="search" maxlength="80" autocomplete="off" placeholder="输入标题关键词" :aria-describedby="outlineStatusId" />
            <button v-if="outlineQuery" type="button" class="outline-clear" @click="clearOutlineQuery">清除筛选</button>
            <p :id="outlineStatusId" class="outline-status" role="status" aria-live="polite" aria-atomic="true">{{ outlineQuery ? (outlineHeadings.length ? `找到 ${outlineHeadings.length} 个匹配标题。方向键可在筛选结果间移动，Enter 前往首个结果，Escape 清除筛选。` : '没有匹配的目录标题；按 Escape 或使用清除筛选按钮恢复全部标题。') : '可按标题筛选；输入框聚焦时，方向键移动到目录链接，Enter 前往首个结果。' }}</p>
          </div>
          <nav v-if="outlineHeadings.length" aria-label="文章目录" @click="onHeadingLink">
            <a
              v-for="heading in outlineHeadings"
              :key="heading.id"
              :href="`#${encodeURIComponent(heading.id)}`"
              :class="{ 'is-nested': heading.level === 3 }"
              :aria-current="activeHeadingId === heading.id ? 'location' : undefined"
            >{{ heading.title }}</a>
          </nav>
          <p v-else-if="renderedArticle.headings.length" class="outline-empty">没有匹配的章节。清除筛选后可浏览完整目录。</p>
          <p v-else class="outline-empty">本文没有二级或三级标题，可直接阅读正文；其他正文锚点仍可正常打开。</p>
        </details>
        <p v-if="anchorNavigationError" class="outline-empty" role="alert">{{ anchorNavigationError }}</p>
        <div v-if="missingAnchor" class="anchor-recovery">
          <p role="status" aria-live="polite" aria-atomic="true">链接中的章节锚点无效或已不存在，正文仍可继续阅读。</p>
          <button type="button" class="continue-reading" :disabled="anchorRecoveryPending" @click="recoverMissingAnchor">
            {{ anchorRecoveryPending ? '正在清除失效锚点…' : '清除失效锚点，继续阅读正文' }}
          </button>
          <p v-if="anchorRecoveryError" role="alert">{{ anchorRecoveryError }}</p>
        </div>
        <!-- markdown-it 已关闭 raw HTML，内容来自自己后台，v-html 安全 -->
        <BlogArticleSearch v-if="articleFind" :body="markdownRef" :query="articleFind" :article-key="post.slug" :disabled="restoringReading || preparingAnchor" @ready="queueProgressUpdate" />
        <div
          ref="markdownRef"
          class="markdown"
          v-html="renderedArticle.html"
          @click="onMarkdownImage"
          @keydown="onMarkdownImage"
          @load.capture="queueProgressUpdate"
          @error.capture="queueProgressUpdate"
        ></div>
        <p v-if="imageNotice" role="status">{{ imageNotice }}</p>
        <p class="copy-status" role="status" aria-live="polite">{{ copyStatus }}</p>
      </article>

      <ArticleLightbox
        v-if="lightbox && ArticleLightbox"
        :images="lightbox.images"
        :index="lightbox.index"
        @close="lightbox = null"
      />

      <!-- 上一篇 / 下一篇导航 -->
      <nav v-if="prevPost || nextPostNav" class="pn-nav enter" style="--d: 0.16s" aria-label="相邻文章">
        <RouterLink v-if="prevPost" class="pn-link" :to="{ name: 'blog-post', params: { slug: prevPost.slug } }">
          <span class="pn-dir">← 上一篇 · 发布时间较新</span>
          <span class="pn-title">{{ prevPost.title }}</span>
        </RouterLink>
        <span v-else class="pn-spacer" aria-hidden="true"></span>
        <RouterLink v-if="nextPostNav" class="pn-link is-next" :to="{ name: 'blog-post', params: { slug: nextPostNav.slug } }">
          <span class="pn-dir">下一篇 · 发布时间较旧 →</span>
          <span class="pn-title">{{ nextPostNav.title }}</span>
        </RouterLink>
      </nav>

      <section v-if="post && !loading" class="related-reading" aria-labelledby="related-reading-title" :aria-busy="relatedLoading">
          <h2 id="related-reading-title">同主题，接着读</h2>
          <p class="related-scope">仅从最近 12 篇已加载公开摘要中推荐最多 3 篇；同系列或专栏优先，其次按共同主题数、发布日期与文章标识排序，不额外请求。</p>
          <p v-if="relatedLoading" class="related-state" role="status">正在寻找近期同主题文章…</p>
          <p v-else-if="relatedError" class="related-state" role="status">近期文章暂时无法加载，不影响当前正文阅读。</p>
          <ul v-else-if="relatedPosts.length" class="related-list">
            <li v-for="related in relatedPosts" :key="related.slug"><RouterLink :to="{ name: 'blog-post', params: { slug: related.slug } }" class="related-link"><span class="related-date">{{ formatDate(related.created_at) }}</span><h3>{{ related.title }}</h3><p class="related-reason">{{ relatedReasons.get(related.slug) }}</p><p v-if="related.summary">{{ related.summary }}</p></RouterLink></li>
          </ul>
          <p v-else class="related-state">{{ articleTags(post.tags).size ? '最近 12 篇中暂无其他同标签文章。' : '本文尚无标签，暂不推荐同主题文章。' }}</p>
      </section>

      <BackTop v-if="backTopRequested" />
    </main>
  </div>
</template>

<style scoped>
.post-page { position: relative; z-index: 1; min-height: 100vh; min-height: 100dvh; padding: 6vh 16px 5vh; }
.container { width: min(840px,100%); margin: auto; display: grid; grid-template-columns: minmax(0,1fr); gap: 20px; }
.state { padding: 26px; text-align: center; color: var(--blog-ink-muted); }
.retry-btn { min-height: 44px; padding: 0 12px; border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; }
.post { min-width: 0; padding: clamp(24px,5vw,52px); background: rgba(9,14,28,.64); }
.post-header { padding-bottom: 24px; border-bottom: 1px solid var(--blog-line); }
.post.has-anchor { animation: none; }
/* A quiet text-and-meter equivalent of the fixed progress line. It is not a
   card or a new tool panel, so the article remains the first and only focus. */
.reading-progress-summary {
  min-width: 0;
  margin-top: 16px;
  padding: 12px 0 14px;
  border-bottom: 1px solid var(--blog-line);
  color: var(--blog-ink-muted);
}
.reading-progress-topline {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  font-size: 13px;
}
.reading-progress-topline > span {
  overflow-wrap: anywhere;
}
.reading-progress-topline strong {
  flex: none;
  color: var(--blog-ink-strong);
  font: 650 13px var(--blog-font-mono);
  font-variant-numeric: tabular-nums;
}
.reading-progress-meter {
  position: relative;
  width: 100%;
  height: 6px;
  margin-top: 9px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--blog-line) 72%, transparent);
  direction: ltr;
}
.reading-progress-meter > span {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent-soft));
  transform-origin: 0 50%;
  transition: transform .18s linear;
}
.reading-progress-detail {
  display: flex;
  flex-wrap: wrap;
  gap: 0 4px;
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.reading-progress-detail > span:first-child,
.reading-progress-detail > span:nth-child(3) {
  color: var(--blog-ink-strong);
}
.reading-progress-milestone {
  flex-basis: 100%;
  color: var(--blog-ink-muted);
  font-size: 11px;
}
.reading-progress-summary[data-progress-state='complete'] .reading-progress-meter > span {
  background: var(--accent-soft);
}
.reading-progress-summary[data-progress-state='near-end'] .reading-progress-meter > span {
  background: linear-gradient(90deg, var(--accent-soft), var(--accent));
}
.reading-progress-summary[data-progress-complete='true'] .reading-progress-topline strong {
  color: var(--accent-soft);
}
.reading-progress-summary[data-progress-state='start'] .reading-progress-milestone {
  opacity: .86;
}
.reading-progress-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .reading-progress-meter > span { transition: none; }
}
@media (max-width: 560px) {
  .reading-progress-summary {
    margin-top: 14px;
    padding-block: 10px 12px;
  }
  .reading-progress-topline {
    gap: 8px;
  }
  .reading-progress-detail {
    column-gap: 3px;
    font-size: 11px;
  }
  .reading-progress-milestone {
    margin-top: 1px;
  }
}
@media print {
  .reading-progress-summary { display: none; }
}
.post-title { max-width: 24ch; font-size: clamp(28px,3.6vw,42px); line-height: 1.28; font-weight: 750; text-wrap: balance; overflow-wrap: anywhere; }
.post-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 16px; font-size: 13px; color: var(--blog-ink-muted); overflow-wrap: anywhere; }
.reading-memory { margin-top: 18px; padding: 12px 14px; border-inline-start: 2px solid var(--accent); color: var(--blog-ink-muted); font-size: 13px; overflow-wrap: anywhere; }
.reading-memory p + p { margin-top: 6px; }
.continue-reading { min-height: 44px; margin-top: 6px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); cursor: pointer; }
.continue-reading:hover { background: var(--glass-hover); }
.continue-reading:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.continue-reading:disabled { opacity: .65; cursor: default; }
.post-outline { margin-top: 18px; padding: 0 14px; border-inline-start: 2px solid var(--accent); background: rgba(255,255,255,.045); font-size: 14px; }
.post-outline summary { min-height: 44px; padding-block: 10px; line-height: 24px; cursor: pointer; overflow-wrap: anywhere; }
.post-outline summary span { margin-left: 8px; font-size: 12px; color: var(--blog-ink-muted); }
.post-outline nav { display: grid; padding-bottom: 8px; }
.outline-filter { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 6px 10px; padding: 2px 0 10px; }
.outline-filter label,.outline-status { grid-column: 1 / -1; color: var(--blog-ink-muted); font-size: 12px; }
.outline-filter input { min-width: 0; min-height: 44px; padding: 8px 10px; border: 1px solid var(--blog-line); border-radius: 7px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; }
.outline-filter input:focus-visible,.outline-clear:focus-visible,.anchor-recovery button:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.outline-clear { min-height: 44px; padding: 8px 10px; border: 1px solid var(--blog-line); border-radius: 7px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; cursor: pointer; }
.outline-status { margin: 0; line-height: 1.5; }
.outline-empty { margin: 0; padding: 4px 0 12px; color: var(--blog-ink-muted); font-size: 13px; line-height: 1.6; }
.anchor-recovery { margin-top: 14px; padding: 10px 0; border-inline-start: 2px solid var(--accent); color: var(--blog-ink-muted); font-size: 13px; }
.anchor-recovery > p { margin-inline-start: 12px; }
.anchor-recovery > button { margin-inline-start: 12px; }
.anchor-recovery [role='alert'] { margin-top: 8px; color: var(--blog-ink-strong); }
.post-outline a { min-height: 44px; padding: 11px 10px; overflow-wrap: anywhere; }
.post-outline a.is-nested { padding-left: 24px; }
.post-outline a:is(:hover,:focus-visible,[aria-current='location']) { color: var(--blog-ink-strong); background: var(--glass-hover); }
.copy-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.markdown { min-width: 0; margin-top: 32px; color: var(--blog-ink); font-size: var(--blog-reading-size); line-height: var(--blog-reading-leading); overflow-wrap: anywhere; text-underline-offset: .2em; }
.markdown :deep(> :first-child) { margin-top: 0; }
.markdown :deep(> :last-child) { margin-bottom: 0; }
.markdown :deep(:is(h1,h2,h3,h4)) { margin: 2em 0 .75em; color: var(--blog-ink-strong); line-height: 1.4; scroll-margin-top: 24px; }
.markdown :deep(h1) { font-size: 1.65em; }
.markdown :deep(h2) { font-size: 1.4em; padding-bottom: .35em; border-bottom: 1px solid var(--blog-line); }
.markdown :deep(h3) { font-size: 1.16em; }
.markdown :deep(.is-linked-heading) { color: var(--accent-soft); box-shadow: -3px 0 var(--accent); padding-inline-start: 12px; }
.markdown :deep(:is(p,ul,ol)) { margin: 1.2em 0; }
.markdown :deep(p[data-paragraph]) { scroll-margin-top: 24px; }
.markdown :deep(p.has-local-quote) { box-shadow: -3px 0 var(--accent-soft); }
.markdown :deep(p[data-paragraph]:focus-visible) { outline: 2px solid var(--accent-soft); outline-offset: 4px; }
.markdown :deep(::highlight(blog-paragraph-quotes)) { background: #f4d87a; color: #172033; }
.paragraph-tools,.read-aloud-entry { margin-top: 12px; font-size: .85rem; color: var(--blog-ink-muted); }
.article-tool-entry { margin-top: 12px; }
.article-tool-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.article-tool-entry > p { color: var(--blog-ink-muted); overflow-wrap: anywhere; }
@media print { .read-aloud-entry, .article-tool-entry, .interaction-entry { display: none; } }
.markdown :deep(:is(ul,ol)) { padding-inline-start: 1.6em; }
.markdown :deep(li + li) { margin-top: .35em; }
.markdown :deep(li > :is(ul,ol)) { margin-block: .5em; }
.markdown :deep(a) { color: var(--accent-soft); text-decoration: underline; }
.markdown :deep(a:hover) { text-decoration-thickness: 2px; }
.markdown :deep(:is(a,img):focus-visible) { outline: 2px solid var(--accent); outline-offset: 4px; }
.markdown :deep(blockquote) { margin: 1.5em 0; padding: .8em 1.2em; border-inline-start: 3px solid var(--accent); background: rgba(129,140,248,.09); color: var(--blog-ink-muted); }
.markdown :deep(code) { padding: .15em .4em; border-radius: 5px; background: rgba(2,6,23,.52); font-family: var(--blog-font-mono); font-size: .88em; }
.markdown :deep(pre) { margin: 1.5em 0; padding: 1.1em 1.2em; border: 1px solid var(--blog-line); border-radius: 10px; background: rgba(2,6,23,.62); overflow-x: auto; overflow-wrap: normal; line-height: 1.65; }
.markdown :deep(pre code) { display: block; padding: 0; background: none; }
.markdown :deep(.code-lines) { display: flex; clear: both; gap: 1em; width: max-content; min-width: 100%; }
.markdown :deep(.code-line-numbers) { flex: none; padding-inline-end: 1em; border-inline-end: 1px solid var(--blog-line); color: var(--blog-ink-muted); font: .88em var(--blog-font-mono); line-height: inherit; text-align: end; user-select: none; }
.markdown :deep(.code-copy:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.markdown :deep(blockquote p) { margin-block: .5em; }
.markdown :deep(blockquote a) { text-decoration-style: dotted; }
.markdown :deep(.code-copy) { position: sticky; top: 0; right: 0; float: right; display: grid; place-items: center; width: 44px; height: 44px; margin: -4px -6px 4px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink); cursor: pointer; touch-action: manipulation; }
.markdown :deep(.code-copy:is(:hover,:focus-visible,.is-done)) { color: var(--accent-soft); }
.markdown :deep(.article-image) { display: block; margin: 1.7em auto; text-align: center; }
.markdown :deep(img) { max-width: 100%; height: auto; border-radius: 10px; cursor: zoom-in; }
.markdown :deep(.image-caption) { display: block; margin-top: .55em; font-size: .82em; line-height: 1.55; color: var(--blog-ink-muted); }
.markdown :deep(table) { display: block; max-width: 100%; margin: 1.6em 0; overflow-x: auto; border-collapse: collapse; font-size: .92em; }
.markdown :deep(:is(th,td)) { min-width: 96px; padding: .65em .85em; border: 1px solid var(--blog-line); text-align: start; vertical-align: top; }
.markdown :deep(th) { background: var(--glass-hover); color: var(--blog-ink-strong); }
.markdown :deep(hr) { margin: 2.4em 0; border: 0; border-top: 1px solid var(--blog-line); }
.retry-btn:focus-visible,.post-outline summary:focus-visible,.post-outline a:focus-visible,.pn-link:focus-visible,.related-link:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
.pn-nav { display: flex; gap: 12px; }
.pn-link { flex: 1; min-width: 0; display: grid; gap: 4px; padding: 14px 18px; border: 1px solid var(--blog-line); border-radius: 8px; }
.pn-link.is-next { text-align: right; }
.pn-link:hover,.related-link:hover { background: var(--glass-hover); }
.pn-dir,.related-date { color: var(--blog-ink-muted); font-size: 12px; }
.pn-title { overflow-wrap: anywhere; color: var(--blog-ink-strong); font-size: 14px; }
.read-progress { position: fixed; inset: 0 0 auto; z-index: 60; height: 3px; transform-origin: 0 50%; background: var(--accent); }
.related-reading { padding: 24px; border: 1px solid var(--blog-line); border-radius: 14px; background: rgba(9,14,28,.5); }
.related-reading h2 { color: var(--blog-ink-strong); font-size: 1.15rem; }
.related-scope,.related-state { margin-top: 8px; font-size: .85rem; color: var(--blog-ink-muted); }
.related-list { display: grid; gap: 12px; margin-top: 24px; list-style: none; }
.related-link { display: block; padding: 12px 16px; border: 1px solid var(--blog-line); border-radius: 10px; }
.related-link h3 { margin: 3px 0; font-size: 1rem; color: var(--blog-ink-strong); overflow-wrap: anywhere; }
.related-link .related-reason { display: block; margin: 3px 0; color: var(--blog-ink-muted); font-size: .8rem; }
.related-link p { color: var(--blog-ink-muted); font-size: .88rem; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
@media (max-width: 560px) {
  .pn-nav { flex-direction: column; }
  .pn-link.is-next { text-align: left; }
  .pn-spacer { display: none; }
  .post { padding: 24px 20px 30px; }
  .post-title { font-size: 26px; }
}
</style>
