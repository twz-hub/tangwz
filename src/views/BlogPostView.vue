<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import MarkdownIt from 'markdown-it'

import { fetchPost, type PostFull } from '@/lib/api'
import Lightbox from '@/components/Lightbox.vue'

const route = useRoute()
const post = ref<PostFull | null>(null)
const loading = ref(true)
const errorText = ref('')

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
// 文章图片一律懒加载（正文可能内嵌多张 data URL 大图）
const defaultImageRender = md.renderer.rules.image
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet('loading', 'lazy')
  return defaultImageRender
    ? defaultImageRender(tokens, idx, options, env, self)
    : self.renderToken(tokens, idx, options)
}

onMounted(async () => {
  try {
    post.value = await fetchPost(String(route.params.slug))
    document.title = `${post.value.title} · Blog`
  } catch {
    errorText.value = '文章不存在或服务暂时不可用。'
  } finally {
    loading.value = false
  }
  await decorateCodeBlocks()
})

// ---------- 代码块复制按钮（v-html 渲染后手动装饰） ----------
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 非安全上下文兜底
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

async function decorateCodeBlocks(): Promise<void> {
  await nextTick()
  document.querySelectorAll('.markdown pre').forEach((pre) => {
    if (pre.querySelector('.code-copy')) return
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy'
    btn.textContent = '复制'
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent ?? ''
      const ok = await copyText(code)
      btn.textContent = ok ? '已复制' : '复制失败'
      btn.classList.toggle('is-done', ok)
      window.setTimeout(() => {
        btn.textContent = '复制'
        btn.classList.remove('is-done')
      }, 1600)
    })
    pre.appendChild(btn)
  })
}

// ---------- 文内图片点击放大（Lightbox） ----------
const lightbox = ref<{ images: string[]; index: number } | null>(null)

function onMarkdownClick(event: MouseEvent): void {
  const target = event.target as HTMLElement
  if (target.tagName !== 'IMG') return
  const src = target.getAttribute('src')
  if (!src) return
  const images = Array.from(document.querySelectorAll('.markdown img'))
    .map((img) => img.getAttribute('src'))
    .filter((s): s is string => Boolean(s))
  lightbox.value = { images, index: Math.max(0, images.indexOf(src)) }
}

// ---------- 回到顶部 ----------
const topSentinel = ref<HTMLElement>()
const showTop = ref(false)
let topObserver: IntersectionObserver | undefined

// 顶部哨兵离开视口 = 已向下滚。用 IntersectionObserver 而不是 scroll 事件：
// 部分内嵌浏览器不为程序化滚动派发 scroll 事件，观察器不受影响。
onMounted(() => {
  if (!topSentinel.value) return
  topObserver = new IntersectionObserver(([entry]) => {
    showTop.value = !entry.isIntersecting
  })
  topObserver.observe(topSentinel.value)
})

onUnmounted(() => {
  topObserver?.disconnect()
})

function backToTop(): void {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

function formatTags(tags: string): string {
  return tags.split(',').map((t) => t.trim()).filter(Boolean).join(' / ')
}
</script>

<template>
  <div class="post-page">
    <div ref="topSentinel" class="top-sentinel" aria-hidden="true"></div>
    <main class="container">
      <RouterLink class="back enter" to="/blog">← 返回 Blog</RouterLink>

      <p v-if="loading" class="state glass enter" style="--d: 0.1s">加载中…</p>
      <p v-else-if="errorText" class="state glass enter" style="--d: 0.1s">{{ errorText }}</p>

      <article v-else-if="post" class="post glass enter" style="--d: 0.1s">
        <header class="post-header">
          <h1 class="post-title">{{ post.title }}</h1>
          <p class="post-meta">
            <span>{{ formatDate(post.created_at) }}</span>
            <template v-if="formatTags(post.tags)">
              <span class="meta-dot" aria-hidden="true">·</span>
              <span>{{ formatTags(post.tags) }}</span>
            </template>
          </p>
        </header>
        <!-- markdown-it 已关闭 raw HTML，内容来自自己后台，v-html 安全 -->
        <div class="markdown" v-html="md.render(post.content_md)" @click="onMarkdownClick"></div>
      </article>

      <Lightbox
        v-if="lightbox"
        :images="lightbox.images"
        :index="lightbox.index"
        @close="lightbox = null"
      />

      <!-- 回到顶部：滚过一屏后出现 -->
      <Transition name="top-btn">
        <button
          v-if="showTop"
          class="back-top"
          type="button"
          aria-label="回到顶部"
          @click="backToTop"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </Transition>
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
  gap: 20px;
}

.back {
  justify-self: start;
  font-size: 13.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.back:hover {
  color: var(--text-strong);
}

.state {
  padding: 26px;
  text-align: center;
  color: var(--text-dim);
}

.post {
  padding: 32px 36px 38px;
}

.post-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-strong);
  line-height: 1.4;
}

.post-meta {
  margin-top: 10px;
  padding-bottom: 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12.5px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-dot {
  color: var(--text-dim);
}

/* ---------- 阅读排版 ---------- */
.markdown {
  margin-top: 22px;
  font-size: 15px;
  color: var(--text-normal);
}

.markdown :deep(h1),
.markdown :deep(h2),
.markdown :deep(h3),
.markdown :deep(h4) {
  margin: 28px 0 12px;
  color: var(--text-strong);
  line-height: 1.4;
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
  margin: 12px 0;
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
  line-height: 1.7;
}

/* 代码块右上角复制按钮（v-html 后 JS 装饰） */
.markdown :deep(.code-copy) {
  position: sticky;
  float: right;
  top: 0;
  margin: -4px -6px 0 12px;
  padding: 4px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.07);
  color: var(--text-dim);
  font-size: 12px;
  cursor: pointer;
  opacity: 0;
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
  background: none;
  border: none;
  padding: 0;
}

.markdown :deep(img) {
  max-width: 100%;
  border-radius: 12px;
  cursor: zoom-in;
}

/* ---------- 回到顶部 ---------- */
.top-sentinel {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
}

.back-top {
  position: fixed;
  right: 26px;
  bottom: 30px;
  z-index: 50;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  color: var(--text-normal);
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.18),
    0 10px 26px rgba(2, 6, 23, 0.45);
  transition:
    background 0.2s,
    color 0.2s,
    transform 0.25s var(--ease-spring);
}

.back-top:hover {
  background: rgba(129, 140, 248, 0.25);
  color: var(--text-strong);
  transform: translateY(-3px);
}

.top-btn-enter-active,
.top-btn-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s var(--ease-spring);
}

.top-btn-enter-from,
.top-btn-leave-to {
  opacity: 0;
  transform: translateY(10px);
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
}
</style>
