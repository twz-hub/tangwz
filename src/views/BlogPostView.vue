<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import MarkdownIt from 'markdown-it'

import { ApiError, fetchPost, fetchPosts, type PostFull, type PostSummary } from '@/lib/api'
import { applyMarkdownImageDimensions } from '@/lib/markdown-image-size'
import { articleMetadata, errorMetadata } from '@/lib/site-metadata'
import { applyMetadata } from '@/lib/seo'
import BlogPostTags from '@/components/BlogPostTags.vue'
import BlogBookmarkButton from '@/components/BlogBookmarkButton.vue'
import { useBlogBookmarks } from '@/composables/useBlogBookmarks'
import BackTop from '@/components/BackTop.vue'
import Lightbox from '@/components/Lightbox.vue'
import PageNav from '@/components/PageNav.vue'

const route = useRoute()
const router = useRouter()
const post = ref<PostFull | null>(null)
const { savedSlugs, sessionOnly, toggleBookmark } = useBlogBookmarks()
const loading = ref(true)
const preparingAnchor = ref(false)
const errorText = ref('')
const canRetry = ref(false)
const titleRef = ref<HTMLElement>()
const markdownRef = ref<HTMLElement>()
const lightbox = ref<{ images: string[]; index: number } | null>(null)
const progress = ref(0)
const copyStatus = ref('')
let loadId = 0
let loadController: AbortController | undefined
let progressFrame: number | undefined
let progressObserver: ResizeObserver | undefined
const relatedPosts = ref<PostSummary[]>([])
const relatedLoading = ref(false)
const relatedError = ref(false)
let relatedRequestedId = -1
const copyTimers = new Map<HTMLButtonElement, number>()
const COPY_PATH = 'M16 1H4a2 2 0 00-2 2v14h2V3h12V1zm3 4H8a2 2 0 00-2 2v14a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2zm0 16H8V7h11v14z'
const CHECK_PATH = 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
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

const renderedArticle = computed(() => {
  if (!post.value) return { html: '', headings: [] as Array<{ id: string; title: string; level: number }> }
  const tokens = md.parse(post.value.content_md, {})
  const headings: Array<{ id: string; title: string; level: number }> = []
  const usedIds = new Set(['app', 'main-content', 'related-reading-title'])
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'heading_open' || !/^h[1-4]$/.test(token.tag)) continue
    const inline = tokens[index + 1]
    const title = (inline?.children?.filter((child) =>
      child.type === 'text' || child.type === 'code_inline' || child.type === 'image',
    ).map((child) => child.content).join('') || inline?.content || '').trim()
    const base = title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section'
    let id = base
    let suffix = 2
    while (usedIds.has(id)) id = `${base}-${suffix++}`
    usedIds.add(id)
    token.attrSet('id', id)
    token.attrSet('tabindex', '-1')
    const level = Number(token.tag.slice(1))
    if (level === 2 || level === 3) headings.push({ id, title, level })
  }
  return { html: md.renderer.render(tokens, md.options, {}), headings }
})

function clearCopyTimers(): void {
  for (const timer of copyTimers.values()) window.clearTimeout(timer)
  copyTimers.clear()
  copyStatus.value = ''
}

async function loadPost(slug: string): Promise<void> {
  const id = ++loadId
  loadController?.abort()
  loadController = new AbortController()
  clearCopyTimers()
  loading.value = true
  preparingAnchor.value = Boolean(route.hash)
  post.value = null
  errorText.value = ''
  canRetry.value = false
  prevPost.value = null
  nextPostNav.value = null
  lightbox.value = null
  progress.value = 0
  relatedPosts.value = []
  relatedLoading.value = false
  relatedError.value = false
  try {
    const result = await fetchPost(slug, loadController.signal)
    if (id !== loadId) return
    post.value = result.post
    prevPost.value = result.previous
    nextPostNav.value = result.next
    applyMetadata(articleMetadata(route.path, result.post))
    void loadRelatedPosts(result.post, id, loadController.signal)
  } catch (error) {
    if (id !== loadId) return
    const missing = error instanceof ApiError && error.status === 404
    errorText.value = missing ? '文章不存在。' : '服务暂时不可用，请稍后重试。'
    canRetry.value = !missing
    applyMetadata(errorMetadata(route.path, missing ? 404 : 503))
  } finally {
    if (id === loadId) loading.value = false
  }
  if (id === loadId) {
    await decorateCodeBlocks(id)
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
  if (!tags.size || id !== loadId || signal.aborted || relatedRequestedId === id) return
  relatedRequestedId = id
  relatedLoading.value = true
  try {
    // One bounded recent-summary window, never an all-site or adjacent-article search.
    const page = await fetchPosts(12, 0, signal)
    if (id !== loadId || signal.aborted) return
    const seen = new Set([article.slug])
    relatedPosts.value = page.posts.slice(0, 12).filter(candidate => {
      if (seen.has(candidate.slug)) return false
      seen.add(candidate.slug)
      return [...articleTags(candidate.tags)].some(tag => tags.has(tag))
    }).slice(0, 3)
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
      ++loadId
      loadController?.abort()
      lightbox.value = null
    }
  },
  { immediate: true },
)

// ---------- 代码块复制按钮（v-html 渲染后手动装饰） ----------
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 非安全上下文兜底
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const ta = document.createElement('textarea')
    ta.value = text
    ta.readOnly = true
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    try {
      ta.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      const restoreFocus = document.activeElement === ta
      ta.remove()
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }
}

async function decorateCodeBlocks(id: number): Promise<void> {
  await nextTick()
  if (id !== loadId) return
  markdownRef.value?.querySelectorAll('pre').forEach((pre) => {
    if (pre.querySelector('.code-copy')) return
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy'
    btn.setAttribute('aria-label', '复制代码')
    btn.title = '复制代码'
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="${COPY_PATH}" /></svg>`
    btn.addEventListener('click', async () => {
      if (btn.disabled) return
      const previousTimer = copyTimers.get(btn)
      if (previousTimer !== undefined) window.clearTimeout(previousTimer)
      copyTimers.delete(btn)
      btn.disabled = true
      copyStatus.value = ''
      const code = pre.querySelector('code')?.textContent ?? ''
      const ok = await copyText(code)
      if (id !== loadId) return
      btn.disabled = false
      const label = ok ? '代码已复制' : '复制失败，请重试'
      copyStatus.value = label
      btn.setAttribute('aria-label', label)
      btn.title = label
      btn.querySelector('path')?.setAttribute('d', ok ? CHECK_PATH : COPY_PATH)
      btn.classList.toggle('is-done', ok)
      const timer = window.setTimeout(() => {
        btn.querySelector('path')?.setAttribute('d', COPY_PATH)
        btn.setAttribute('aria-label', '复制代码')
        btn.title = '复制代码'
        btn.classList.remove('is-done')
        copyTimers.delete(btn)
      }, 1600)
      copyTimers.set(btn, timer)
    })
    pre.prepend(btn)
  })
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
  event.preventDefault()
  const nextHash = `#${target.id}`
  if (route.hash !== nextHash) await router.replace({ query: route.query, hash: nextHash })
  else {
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    target.scrollIntoView({ block: 'start', behavior })
  }
  if (target.isConnected) target.focus({ preventScroll: true })
}

// ---------- 文内图片点击放大（Lightbox） ----------
function onMarkdownImage(event: MouseEvent | KeyboardEvent): void {
  const target = event.target
  if (!(target instanceof HTMLImageElement)) {
    if (event instanceof MouseEvent) void onHeadingLink(event)
    return
  }
  if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
  const src = target.getAttribute('src')
  if (!src) return
  event.preventDefault()
  target.focus({ preventScroll: true })
  const imageElements = Array.from(markdownRef.value?.querySelectorAll('img[src]') ?? [])
  const images = imageElements.map((img) => img.getAttribute('src')!)
  lightbox.value = { images, index: Math.max(0, imageElements.indexOf(target)) }
}

// ---------- 阅读进度：只测正文，目录、相邻文章和推荐不计入 ----------
function queueProgressUpdate(): void {
  if (progressFrame !== undefined) return
  progressFrame = window.requestAnimationFrame(() => {
    progressFrame = undefined
    const body = markdownRef.value
    if (!post.value || !body) {
      progress.value = 0
      return
    }
    const rect = body.getBoundingClientRect()
    const distance = rect.height - window.innerHeight
    // Start when the article body reaches the viewport and finish when its end does.
    progress.value = distance > 0
      ? Math.max(0, Math.min(1, -rect.top / distance))
      : rect.bottom <= window.innerHeight ? 1 : 0
  })
}

watch(markdownRef, (body) => {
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
  window.addEventListener('scroll', queueProgressUpdate, { passive: true })
  window.addEventListener('resize', queueProgressUpdate, { passive: true })
  queueProgressUpdate()
})
onUnmounted(() => {
  ++loadId
  loadController?.abort()
  clearCopyTimers()
  progressObserver?.disconnect()
  progressObserver = undefined
  window.removeEventListener('scroll', queueProgressUpdate)
  window.removeEventListener('resize', queueProgressUpdate)
  if (progressFrame !== undefined) window.cancelAnimationFrame(progressFrame)
})

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}


/** 中文按字、英文按词的粗略阅读时长（分钟） */
const readMinutes = computed(() => {
  if (!post.value) return 0
  const text = post.value.content_md.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/[#*`>\-\[\]]/g, ' ')
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length
  const words = (text.replace(/[\u4e00-\u9fff]/g, ' ').match(/[a-zA-Z0-9]+/g) ?? []).length
  return Math.max(1, Math.round((cjk + words * 1.8) / 400))
})
</script>

<template>
  <div class="post-page" :data-page-loading="loading || preparingAnchor">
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
            <span>约 {{ readMinutes }} 分钟</span>
            <BlogPostTags :tags="post.tags" />
            <BlogBookmarkButton :title="post.title" :saved="savedSlugs.has(post.slug)" show-label @toggle="toggleBookmark(post.slug)" />
          </p>
          <p v-if="sessionOnly" class="post-meta" role="status">收藏仅在本次浏览中保留。</p>
        </header>
        <details v-if="renderedArticle.headings.length >= 3" class="post-outline" @toggle="queueProgressUpdate">
          <summary>目录 <span>{{ renderedArticle.headings.length }} 节</span></summary>
          <nav aria-label="文章目录" @click="onHeadingLink">
            <a
              v-for="heading in renderedArticle.headings"
              :key="heading.id"
              :href="`#${encodeURIComponent(heading.id)}`"
              :class="{ 'is-nested': heading.level === 3 }"
              :aria-current="route.hash === `#${heading.id}` ? 'location' : undefined"
            >{{ heading.title }}</a>
          </nav>
        </details>
        <!-- markdown-it 已关闭 raw HTML，内容来自自己后台，v-html 安全 -->
        <div
          ref="markdownRef"
          class="markdown"
          v-html="renderedArticle.html"
          @click="onMarkdownImage"
          @keydown="onMarkdownImage"
          @load.capture="queueProgressUpdate"
          @error.capture="queueProgressUpdate"
        ></div>
        <p class="copy-status" role="status">{{ copyStatus }}</p>
      </article>

      <Lightbox
        v-if="lightbox"
        :images="lightbox.images"
        :index="lightbox.index"
        @close="lightbox = null"
      />

      <!-- 上一篇 / 下一篇导航 -->
      <nav v-if="prevPost || nextPostNav" class="pn-nav enter" style="--d: 0.16s" aria-label="相邻文章">
        <RouterLink v-if="prevPost" class="pn-link" :to="`/blog/${prevPost.slug}`">
          <span class="pn-dir">← 上一篇</span>
          <span class="pn-title">{{ prevPost.title }}</span>
        </RouterLink>
        <span v-else class="pn-spacer" aria-hidden="true"></span>
        <RouterLink v-if="nextPostNav" class="pn-link is-next" :to="`/blog/${nextPostNav.slug}`">
          <span class="pn-dir">下一篇 →</span>
          <span class="pn-title">{{ nextPostNav.title }}</span>
        </RouterLink>
      </nav>

      <section v-if="post && !loading" class="related-reading" aria-labelledby="related-reading-title" :aria-busy="relatedLoading">
        <h2 id="related-reading-title">同主题，接着读</h2>
        <p class="related-scope">仅从最近 12 篇公开文章中，选取最多 3 篇同标签文章。</p>
        <p v-if="relatedLoading" class="related-state" role="status">正在寻找近期同主题文章…</p>
        <p v-else-if="relatedError" class="related-state" role="status">近期文章暂时无法加载，不影响当前正文阅读。</p>
        <ul v-else-if="relatedPosts.length" class="related-list">
          <li v-for="related in relatedPosts" :key="related.slug">
            <RouterLink :to="`/blog/${related.slug}`" class="related-link">
              <span class="related-date">{{ formatDate(related.created_at) }}</span>
              <h3>{{ related.title }}</h3>
              <p v-if="related.summary">{{ related.summary }}</p>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="related-state">{{ articleTags(post.tags).size ? '最近 12 篇中暂无其他同标签文章。' : '本文尚无标签，暂不推荐同主题文章。' }}</p>
      </section>

      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.post-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 6vh 16px 5vh;
}

.container {
  width: min(840px, 100%);
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
}

.state {
  padding: 26px;
  text-align: center;
  color: var(--text-dim);
}

.retry-btn {
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: var(--text-strong);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.post {
  min-width: 0;
  padding: clamp(24px, 5vw, 52px);
  background: var(--blog-reading-surface, rgba(9, 14, 28, 0.64));
}

.post-header {
  padding-bottom: var(--blog-space-5, 24px);
  border-bottom: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
}

.post.has-anchor {
  animation: none;
}

.post-title {
  max-width: 24ch;
  font-size: clamp(28px, 3.6vw, 42px);
  font-weight: 750;
  letter-spacing: -0.025em;
  color: var(--blog-ink-strong, var(--text-strong));
  line-height: 1.28;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.post-meta {
  margin-top: var(--blog-space-4, 16px);
  font-size: 13px;
  line-height: 1.65;
  color: var(--blog-ink-muted, var(--text-normal));
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  gap: 8px;
}

.meta-dot {
  color: var(--text-dim);
}

.post-outline {
  margin-top: 18px;
  padding: 0 14px;
  border-inline-start: 2px solid var(--accent);
  background: rgba(255, 255, 255, 0.045);
  color: var(--text-normal);
  font-size: 14px;
}

.post-outline summary {
  cursor: pointer;
  min-height: 44px;
  padding-block: 10px;
  line-height: 24px;
  color: var(--text-strong);
  font-weight: 600;
}

.post-outline summary span {
  margin-left: 8px;
  color: var(--text-normal);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.post-outline nav {
  display: grid;
  padding-bottom: 8px;
}

.post-outline a {
  display: block;
  min-height: 44px;
  padding: 11px 10px;
  border-radius: 6px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  transition: background 0.2s, color 0.2s;
}

.post-outline a.is-nested {
  padding-left: 24px;
}

.post-outline a:hover,
.post-outline a:focus-visible,
.post-outline a[aria-current='location'] {
  color: var(--text-strong);
  background: rgba(255, 255, 255, 0.06);
}

.copy-status {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* ---------- 阅读排版 ---------- */
.markdown {
  min-width: 0;
  margin-top: var(--blog-space-6, 32px);
  font-size: var(--blog-reading-size, clamp(1rem, .95rem + .25vw, 1.125rem));
  line-height: var(--blog-reading-leading, 1.85);
  color: var(--blog-ink, rgba(255, 255, 255, 0.9));
  overflow-wrap: anywhere;
  text-underline-offset: 0.2em;
}

.markdown :deep(> :first-child) { margin-top: 0; }
.markdown :deep(> :last-child) { margin-bottom: 0; }
.markdown :deep(strong) { color: var(--blog-ink-strong, var(--text-strong)); }
.markdown :deep(li + li) { margin-top: 0.35em; }
.markdown :deep(li > :is(ul, ol)) { margin-block: 0.5em; }

.markdown :deep(h1),
.markdown :deep(h2),
.markdown :deep(h3),
.markdown :deep(h4) {
  margin: 2em 0 0.75em;
  color: var(--blog-ink-strong, var(--text-strong));
  line-height: 1.4;
  letter-spacing: -0.015em;
  text-wrap: balance;
  scroll-margin-top: 24px;
}

.markdown :deep(:is(h1, h2, h3, h4).is-linked-heading) {
  color: var(--accent-soft);
  box-shadow: -3px 0 var(--accent);
  padding-inline-start: 12px;
}

.markdown :deep(h1) {
  font-size: 1.65em;
}

.markdown :deep(h2) {
  font-size: 1.4em;
  padding-bottom: 0.35em;
  border-bottom: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
}

.markdown :deep(h3) {
  font-size: 1.16em;
}

.markdown :deep(p) {
  margin: 1.2em 0;
}

.markdown :deep(a) {
  color: var(--blog-accent-soft, var(--accent-soft));
  text-decoration: underline;
  text-decoration-thickness: 1px;
}

.markdown :deep(a:hover) { text-decoration-thickness: 2px; }
.markdown :deep(a:focus-visible) { outline: 2px solid currentColor; outline-offset: 3px; }

.markdown :deep(ul),
.markdown :deep(ol) {
  margin: 1.2em 0;
  padding-inline-start: 1.6em;
}

.markdown :deep(blockquote) {
  margin: 1.5em 0;
  padding: 0.8em 1.2em;
  border-inline-start: 3px solid var(--blog-accent, var(--accent));
  border-radius: 0 12px 12px 0;
  background: color-mix(in srgb, var(--blog-accent, var(--accent)) 9%, transparent);
  color: var(--blog-ink-muted, var(--text-normal));
  font-style: italic;
}

.markdown :deep(code) {
  font-family: var(--blog-font-mono, Consolas, 'Courier New', monospace);
  font-size: 0.88em;
  background: rgba(2, 6, 23, 0.52);
  border: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
  border-radius: 5px;
  padding: 0.15em 0.4em;
}

.markdown :deep(pre) {
  position: relative;
  margin: 1.5em 0;
  padding: 1.1em 1.2em;
  background: rgba(2, 6, 23, 0.62);
  border: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
  border-radius: 10px;
  overflow-x: auto;
  overflow-wrap: normal;
  line-height: 1.65;
}

/* 代码块右上角复制按钮（v-html 后 JS 装饰） */
.markdown :deep(.code-copy) {
  position: sticky;
  float: right;
  right: 0;
  top: 0;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin: -4px -6px 4px 12px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.07);
  color: var(--text-dim);
  font-size: 12px;
  cursor: pointer;
  touch-action: manipulation;
  opacity: 0.6;
  transition:
    opacity 0.2s,
    color 0.2s,
    background 0.2s;
}

.markdown :deep(pre:hover .code-copy),
.markdown :deep(.code-copy:focus-visible),
.markdown :deep(.code-copy.is-done) {
  opacity: 1;
}

.markdown :deep(.code-copy:hover) {
  color: var(--text-strong);
  background: rgba(255, 255, 255, 0.12);
}

.markdown :deep(.code-copy.is-done) {
  color: #6ee7b7;
  border-color: rgba(110, 231, 183, 0.4);
}

.markdown :deep(pre code) {
  display: block;
  clear: both;
  background: none;
  border: none;
  padding: 0;
  font-family: var(--blog-font-mono, Consolas, 'Courier New', monospace);
  font-size: 0.88em;
}

.markdown :deep(.article-image) {
  display: block;
  margin: 1.7em auto;
  text-align: center;
}

.markdown :deep(img) {
  display: inline-block;
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  cursor: zoom-in;
}

.markdown :deep(.image-caption) {
  display: block;
  margin-top: 0.55em;
  color: var(--blog-ink-muted, var(--text-normal));
  font-size: 0.82em;
  line-height: 1.55;
}

.markdown :deep(img:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
}

.markdown :deep(table) {
  display: block;
  max-width: 100%;
  margin: 1.6em 0;
  overflow-x: auto;
  border-collapse: collapse;
  border-spacing: 0;
  font-size: 0.92em;
  line-height: 1.6;
}

.markdown :deep(th),
.markdown :deep(td) {
  min-width: 96px;
  padding: 0.65em 0.85em;
  border: 1px solid var(--blog-line, rgba(255, 255, 255, 0.14));
  text-align: start;
  vertical-align: top;
}

.markdown :deep(tbody tr:nth-child(even)) { background: rgba(255, 255, 255, 0.025); }
.markdown :deep(tbody tr:hover) { background: rgba(255, 255, 255, 0.06); }
.markdown :deep(th) {
  color: var(--blog-ink-strong, var(--text-strong));
  background: rgba(255, 255, 255, 0.07);
  font-weight: 650;
}

@media (hover: none) {
  .markdown :deep(.code-copy) {
    width: 44px;
    height: 44px;
    opacity: 1;
  }
}

/* ---------- 上一篇 / 下一篇 ---------- */
.pn-nav {
  display: flex;
  gap: 12px;
}

.pn-link {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 4px;
  padding: 14px 18px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition:
    background 0.25s var(--ease-spring),
    border-color 0.25s,
    transform 0.25s var(--ease-spring);
}

.pn-link.is-next {
  text-align: right;
}

.pn-link:hover {
  background: var(--glass-hover);
  border-color: rgba(255, 255, 255, 0.18);
  transform: translateY(-2px);
}

.pn-dir {
  font-size: 12px;
  color: var(--text-dim);
}

.pn-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-strong);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.6;
}

@media (max-width: 560px) {
  .pn-nav {
    flex-direction: column;
  }

  .pn-link.is-next {
    text-align: left;
  }

  .pn-spacer {
    display: none;
  }
}

/* ---------- 阅读进度条 ---------- */
.read-progress {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 2.5px;
  z-index: 60;
  transform-origin: 0 50%;
  background: linear-gradient(90deg, #818cf8, #e879f9, #f472b6);
  box-shadow: 0 0 10px rgba(129, 140, 248, 0.6);
}

.markdown :deep(hr) {
  margin: 2.4em 0;
  border: none;
  border-top: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
}

.related-reading {
  padding: var(--blog-space-6, 32px) clamp(20px, 5vw, 52px);
  border: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
  border-radius: 14px;
  background: var(--blog-reading-surface, rgba(9, 14, 28, 0.5));
}

.related-reading h2 {
  margin: 0;
  color: var(--blog-ink-strong, var(--text-strong));
  font-size: 1.15rem;
}

.related-scope,
.related-state {
  margin: var(--blog-space-2, 8px) 0 0;
  color: var(--blog-ink-muted, var(--text-normal));
  font-size: 0.85rem;
  line-height: 1.6;
}

.related-list {
  display: grid;
  gap: var(--blog-space-3, 12px);
  margin: var(--blog-space-5, 24px) 0 0;
  padding: 0;
  list-style: none;
}

.related-link {
  display: block;
  padding: var(--blog-space-3, 12px) var(--blog-space-4, 16px);
  border: 1px solid var(--blog-line, rgba(255, 255, 255, 0.12));
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  transition: background .2s, border-color .2s, transform .2s var(--ease-spring);
}

.related-link:hover,
.related-link:focus-visible {
  background: rgba(255, 255, 255, 0.06);
  border-color: var(--blog-accent-soft, var(--accent-soft));
  transform: translateY(-1px);
}

.related-date {
  color: var(--blog-ink-muted, var(--text-dim));
  font-size: .76rem;
  font-variant-numeric: tabular-nums;
}

.related-link h3 {
  margin: 3px 0;
  color: var(--blog-ink-strong, var(--text-strong));
  font-size: 1rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.related-link p {
  margin: 0;
  color: var(--blog-ink-muted, var(--text-normal));
  font-size: .88rem;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

@media (prefers-reduced-motion: reduce) {
  .related-link,
  .related-link:hover,
  .related-link:focus-visible {
    transform: none;
    transition: none;
  }
}

@media (max-width: 560px) {
  .post {
    padding: 24px 20px 30px;
  }

  .post-title {
    font-size: 26px;
  }
}
</style>
