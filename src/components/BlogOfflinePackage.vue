<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, useId, watch, type Component } from 'vue'

const props = defineProps<{ slug: string; title: string; content: string; author: string; createdAt: number }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
type OfflinePackage = { html: string; filename: string; omittedImages: number }
const ready = shallowRef<OfflinePackage | null>(null)
const busy = ref(false)
const notice = ref('')
const closed = ref(false)
const library = shallowRef<Component>()
const libraryBusy = ref(false)
const libraryNotice = ref('')
async function openLibrary(): Promise<void> {
  if (disposed || closed.value || libraryBusy.value) return
  libraryBusy.value = true
  libraryNotice.value = ''
  const current = revision
  try {
    const component = (await import('@/components/BlogOfflineLibrary.vue')).default
    if (!disposed && !closed.value && current === revision) library.value = component
  } catch {
    if (!disposed && !closed.value && current === revision) libraryNotice.value = '本机阅读库加载失败，请重试。'
  } finally {
    if (!disposed && !closed.value && current === revision) libraryBusy.value = false
  }
}
let revision = 0
let disposed = false
let objectUrl = ''
let revokeTimer: ReturnType<typeof setTimeout> | undefined

function revokeDownload(): void {
  if (revokeTimer !== undefined) clearTimeout(revokeTimer)
  revokeTimer = undefined
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = ''
}

function reset(): void {
  revision++
  revokeDownload()
  ready.value = null
  busy.value = false
  notice.value = ''
  library.value = undefined
  libraryBusy.value = false
  libraryNotice.value = ''
}

function generationError(error: unknown): string {
  // Only report bounded, known messages; thrown content must not leak into UI.
  const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
  if (code === 'article_too_large' || code === 'output_too_large') return '文章或生成文件超出大小限制，无法生成完整 HTML。请继续阅读原文。'
  if (code === 'invalid_article') return '当前文章信息不完整或格式无效，暂时无法生成。请重新打开文章后重试。'
  if (code === 'invalid_source') return '当前页面来源无法验证，暂时无法生成。请在本站文章页面重试。'
  return 'HTML 生成失败，请稍后重试。'
}

async function generate(): Promise<void> {
  if (disposed || closed.value || busy.value) return
  reset()
  const current = revision
  busy.value = true
  notice.value = '正在生成当前文章的 HTML…'
  const article = { slug: props.slug, title: props.title, content_md: props.content, author: props.author, created_at: props.createdAt }
  try {
    const { createBlogOfflinePackage } = await import('@/lib/blog-offline-package')
    if (disposed || closed.value || current !== revision) return
    const result = createBlogOfflinePackage(article, window.location.origin)
    if (disposed || closed.value || current !== revision) return
    ready.value = result
    notice.value = 'HTML 已生成，尚未下载。请点击“下载 HTML”，并在浏览器中选择保存位置。'
  } catch (error) {
    if (!disposed && !closed.value && current === revision) notice.value = generationError(error)
  } finally {
    if (!disposed && !closed.value && current === revision) busy.value = false
  }
}

function download(): void {
  if (disposed || closed.value || busy.value || !ready.value) return
  let link: HTMLAnchorElement | undefined
  try {
    if (!objectUrl) objectUrl = URL.createObjectURL(new Blob([ready.value.html], { type: 'text/html;charset=utf-8' }))
    link = document.createElement('a')
    link.href = objectUrl
    link.download = ready.value.filename
    link.hidden = true
    document.body.appendChild(link)
    link.click()
    // A repeated explicit download reuses the URL and renews its usable lifetime.
    if (revokeTimer !== undefined) clearTimeout(revokeTimer)
    revokeTimer = setTimeout(revokeDownload, 60_000)
    notice.value = '已向浏览器发起 HTML 下载；是否保存成功请查看浏览器下载列表。'
  } catch {
    revokeDownload()
    notice.value = '暂时无法下载 HTML，请检查浏览器下载权限后重试。'
  } finally {
    link?.remove()
  }
}

function close(): void {
  if (disposed || closed.value) return
  closed.value = true
  reset()
  emit('close')
}

watch([() => props.slug, () => props.title, () => props.content, () => props.author, () => props.createdAt], reset, { flush: 'sync' })
onBeforeUnmount(() => { disposed = true; reset() })
</script>

<template>
  <section v-if="!closed" class="blog-offline-package" :aria-labelledby="`${id}-heading`" :aria-describedby="`${id}-scope`" :aria-busy="busy">
    <header>
      <h2 :id="`${id}-heading`">下载当前文章 HTML</h2>
      <button type="button" @click="close">关闭下载面板</button>
    </header>
    <p :id="`${id}-scope`">仅生成当前文章的单个自包含 HTML 文件，正文与样式随文件保存。先生成，再自行点击下载；全部处理在本机完成，不上传文章。</p>
    <p>图片（包括远程图片与内嵌图片）均省略，保留文字提示；外链仅保留文字，不请求远程内容。文件不包含全站、其他文章或历史版本。</p>
    <p>下载本地 HTML 不会自动保存到浏览器离线缓存，也不会让网站自动离线可用。保存完成后，可用浏览器直接打开该文件阅读。</p>
    <div class="offline-actions">
      <button type="button" :disabled="busy" :aria-describedby="`${id}-scope`" @click="generate">{{ busy ? '正在生成…' : ready ? '重新生成 HTML' : '生成 HTML' }}</button>
      <button type="button" :disabled="busy || !ready" @click="download">下载 HTML</button>
    </div>
    <p v-if="ready" class="offline-summary">已准备：{{ ready.filename }}；已省略 {{ ready.omittedImages }} 张图片。</p>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <button v-if="!library" type="button" :disabled="libraryBusy" :aria-expanded="false" @click="openLibrary">{{ libraryBusy ? '正在加载本机阅读库…' : '管理本机离线阅读库' }}</button>
    <p v-if="libraryNotice" role="status">{{ libraryNotice }}</p>
    <component v-if="library" :is="library" :slug="slug" :title="title" :content="content" :author="author" :created-at="createdAt" />
  </section>
</template>

<style scoped>
.blog-offline-package { min-width: 0; margin-block: 16px; color: var(--blog-ink-muted); font-size: .9rem; line-height: 1.7; overflow-wrap: anywhere; }
header, .offline-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
h2 { margin: 0; margin-inline-end: auto; color: var(--blog-ink-strong); font-size: 1.15rem; }
p { margin-block: 10px; }
button { min-height: 44px; min-width: 0; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; cursor: pointer; white-space: normal; overflow-wrap: anywhere; }
button:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
button:hover:enabled { text-decoration: underline; }
button:disabled { opacity: .65; cursor: default; }
.offline-summary { color: var(--blog-ink-strong); }
@media print { .blog-offline-package { display: none; } }
</style>
