<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import MarkdownIt from 'markdown-it'

import { ApiError, fetchPost, type PostFull, type PostSummary } from '@/lib/api'
import { applyMarkdownImageDimensions } from '@/lib/markdown-image-size'
import { articleMetadata, errorMetadata } from '@/lib/site-metadata'
import { applyMetadata } from '@/lib/seo'
import BlogPostTags from '@/components/BlogPostTags.vue'
import BlogBookmarkButton from '@/components/BlogBookmarkButton.vue'
import { useBlogBookmarks } from '@/composables/useBlogBookmarks'
import BackTop from '@/components/BackTop.vue'
import { defineAsyncComponent } from 'vue'
const Lightbox = defineAsyncComponent(() => import('@/components/Lightbox.vue'))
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
  return defaultImageRender
    ? defaultImageRender(tokens, idx, options, env, self)
    : self.renderToken(tokens, idx, options)
}

const renderedArticle = computed(() => {
  if (!post.value) return { html: '', headings: [] as Array<{ id: string; title: string; level: number }> }
  const tokens = md.parse(post.value.content_md, {})
  const headings: Array<{ id: string; title: string; level: number }> = []
  const usedIds = new Set(['app', 'main-content'])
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
  try {
    const result = await fetchPost(slug, loadController.signal)
    if (id !== loadId) return
    post.value = result.post
    prevPost.value = result.previous
    nextPostNav.value = result.next
    applyMetadata(articleMetadata(route.path, result.post))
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

// ---------- 阅读进度条：滚到底时恰好满格 ----------
function queueProgressUpdate(): void {
  if (progressFrame !== undefined) return
  progressFrame = window.requestAnimationFrame(() => {
    progressFrame = undefined
    const max = document.documentElement.scrollHeight - window.innerHeight
    progress.value = post.value ? (max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 1) : 0
  })
}

onMounted(() => {
  window.addEventListener('scroll', queueProgressUpdate, { passive: true })
  window.addEventListener('resize', queueProgressUpdate, { passive: true })
})
onUnmounted(() => {
  ++loadId
  loadController?.abort()
  clearCopyTimers()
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
  width: min(760px, 100%);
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
  padding: 32px 36px 38px;
  background: rgba(9, 14, 28, 0.54);
}

.post.has-anchor {
  animation: none;
}

.post-title {
  font-size: 32px;
  font-weight: 700;
  color: var(--text-strong);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.post-meta {
  margin-top: 10px;
  padding-bottom: 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12.5px;
  color: var(--text-dim);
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
  margin-top: 22px;
  font-size: 16px;
  color: rgba(255, 255, 255, 0.86);
  overflow-wrap: anywhere;
}

.markdown :deep(h1),
.markdown :deep(h2),
.markdown :deep(h3),
.markdown :deep(h4) {
  margin: 28px 0 12px;
  color: var(--text-strong);
  line-height: 1.4;
  scroll-margin-top: 24px;
}

.markdown :deep(:is(h1, h2, h3, h4).is-linked-heading) {
  color: var(--accent-soft);
  box-shadow: -3px 0 var(--accent);
  padding-inline-start: 12px;
}

.markdown :deep(h1) {
  font-size: 23px;
}

.markdown :deep(h2) {
  font-size: 20px;
}

.markdown :deep(h3) {
  font-size: 17px;
}

.markdown :deep(p) {
  margin: 1em 0;
  line-height: 1.85;
}

.markdown :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.markdown :deep(ul),
.markdown :deep(ol) {
  margin: 12px 0;
  padding-left: 24px;
  line-height: 1.85;
}

.markdown :deep(blockquote) {
  margin: 16px 0;
  padding: 10px 18px;
  border-left: 3px solid var(--accent);
  border-radius: 0 12px 12px 0;
  background: rgba(129, 140, 248, 0.08);
  color: var(--text-normal);
}

.markdown :deep(code) {
  font-family: Consolas, 'Courier New', monospace;
  font-size: 0.9em;
  background: rgba(2, 6, 23, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 6px;
  padding: 2px 6px;
}

.markdown :deep(pre) {
  position: relative;
  margin: 16px 0;
  padding: 16px 18px;
  background: rgba(2, 6, 23, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  overflow-x: auto;
  overflow-wrap: normal;
  line-height: 1.7;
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
}

.markdown :deep(img) {
  max-width: 100%;
  border-radius: 12px;
  cursor: zoom-in;
}

.markdown :deep(img:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
}

.markdown :deep(table) {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  margin: 16px 0;
}

.markdown :deep(th),
.markdown :deep(td) {
  min-width: 96px;
  padding: 8px 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  text-align: start;
}

.markdown :deep(th) {
  color: var(--text-strong);
  background: rgba(255, 255, 255, 0.04);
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
  margin: 24px 0;
  border: none;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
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
