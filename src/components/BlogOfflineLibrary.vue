<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import {
  BLOG_OFFLINE_STORAGE_COUNT, BLOG_OFFLINE_STORAGE_LIMIT, BLOG_OFFLINE_STORAGE_TTL,
  cleanupExpiredBlogOfflineArticles, clearBlogOfflineArticles, listBlogOfflineArticles, removeBlogOfflineArticle, retrieveBlogOfflineArticleWithInventory,
  saveBlogOfflineArticle, inspectBlogOfflineSave, planBlogOfflineRemoval, applyBlogOfflineRemoval,
  type BlogOfflineEntry, type BlogOfflineRemovalPlan,
} from '@/lib/blog-offline-storage'
import type { BlogOfflinePackage } from '@/lib/blog-offline-package'

const props = defineProps<{ slug: string; title: string; content: string; author: string; createdAt: number }>()
const id = useId()
const entries = ref<BlogOfflineEntry[]>([])
const estimatedBytes = ref(0)
const notice = ref('')
const loaded = ref(false)
const inspection = shallowRef<ReturnType<typeof inspectBlogOfflineSave> | null>(null)
const selected = ref<string[]>([])
const inventoryView = ref<'all' | 'valid' | 'expired'>('all')
const visibleEntries = computed(() => entries.value.filter(entry => inventoryView.value === 'all'
  || (inventoryView.value === 'expired' ? entry.expired : !entry.expired)))
const removalPlan = shallowRef<(BlogOfflineRemovalPlan & { confirm: () => void }) | null>(null)
const currentArticle = () => ({ slug: props.slug, title: props.title, content_md: props.content, author: props.author, created_at: props.createdAt })
const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(3)
function invalidatePlan(): void { removalPlan.value = null }
function selectVisible(): void {
  invalidatePlan()
  selected.value = [...new Set([...selected.value, ...visibleEntries.value.map(entry => entry.slug)])]
}
function clearSelection(): void { invalidatePlan(); selected.value = [] }
function deselectVisible(): void {
  invalidatePlan()
  const visibleSlugs = new Set(visibleEntries.value.map(entry => entry.slug))
  selected.value = selected.value.filter(slug => !visibleSlugs.has(slug))
}
function selectCopy(slug: string, checked: boolean): void {
  invalidatePlan()
  selected.value = checked ? [...new Set([...selected.value, slug])] : selected.value.filter(value => value !== slug)
}
function inspectSave(): void {
  if (disposed) return
  confirmation.value = false
  invalidatePlan()
  try {
    inspection.value = inspectBlogOfflineSave(window.localStorage, window.location.origin, currentArticle())
    entries.value = inspection.value.inventory.entries
    estimatedBytes.value = inspection.value.inventory.estimatedBytes
    loaded.value = true
    notice.value = '已仅用本机快照与当前页面内容比较；未联网，也未写入。'
  } catch (error) { inspection.value = null; failure(error) }
}
function previewRemoval(): void {
  if (disposed) return
  confirmation.value = false
  try {
    const plan: BlogOfflineRemovalPlan & { confirm: () => void } = {
      ...planBlogOfflineRemoval(window.localStorage, window.location.origin, selected.value), confirm: () => confirmRemoval(plan),
    }
    removalPlan.value = plan
    notice.value = plan.targets.length ? '请核对待移除副本；确认前不会删除。' : '所选副本已不存在，请刷新列表。'
  } catch (error) { invalidatePlan(); failure(error) }
}
function confirmRemoval(plan: BlogOfflineRemovalPlan): void {
  if (disposed || plan !== removalPlan.value) return
  try {
    const result = applyBlogOfflineRemoval(window.localStorage, window.location.origin, plan)
    entries.value = result.entries
    estimatedBytes.value = result.estimatedBytes
    loaded.value = true
    selected.value = []
    inspection.value = null
    invalidatePlan()
    reader.value = null
    revoke()
    notice.value = `已移除 ${result.removedCount} 篇；${result.retainedCount} 篇已变化或不存在，未按旧预览删除。未选副本保持不变。`
  } catch (error) { failure(error) }
}
watch([() => props.slug, () => props.title, () => props.content, () => props.author, () => props.createdAt], () => {
  inspection.value = null
  selected.value = []
  invalidatePlan()
  confirmation.value = false
}, { flush: 'sync' })
const confirmation = ref(false)
const confirmationElement = ref<HTMLElement>()
const reader = shallowRef<BlogOfflinePackage | null>(null)
const readerTitle = ref('')
const readerElement = ref<HTMLElement>()
const closeReaderButton = ref<HTMLButtonElement>()
const refreshButton = ref<HTMLButtonElement>()
const clearButton = ref<HTMLButtonElement>()
let readerTrigger: HTMLButtonElement | null = null
let disposed = false
let downloadUrl = ''
let downloadTimer: ReturnType<typeof setTimeout> | undefined
const days = BLOG_OFFLINE_STORAGE_TTL / 86_400_000
const usage = computed(() => `${(estimatedBytes.value / 1_000_000).toFixed(2)} / ${(BLOG_OFFLINE_STORAGE_LIMIT / 1_000_000).toFixed(0)} MB`)
const currentEntry = computed(() => entries.value.find(entry => entry.slug === props.slug))
const expiredCount = computed(() => entries.value.filter(entry => entry.expired).length)
const date = (value: number) => new Date(value).toLocaleString()
const publishedDate = (value: number) => new Date(value).toLocaleDateString()

function failure(error: unknown): void {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
  notice.value = code === 'full' ? '本机阅读库达到条数或估算容量上限；未删除现有未过期文章。请先移除条目，或使用独立 HTML 下载。'
    : code === 'quota' ? '浏览器实际存储配额不足，旧副本保持不变。请显式选择要移除的副本并预览清理，或下载独立 HTML；不会自动重试或驱逐有效副本。'
    : code === 'corrupt' ? '本机阅读库格式损坏或来源不符，未读取内容。可清空本机阅读库后重试；其他站点数据不会被清除。'
    : code === 'expired' ? '该副本已过期，不能打开。请从原文重新保存；也可移除旧副本。'
    : code === 'missing' ? '该副本已被移除，请刷新列表。'
    : code === 'article_too_large' || code === 'output_too_large' || code === 'invalid' || code === 'invalid_article' ? '文章信息无效或超过容量限制，未保存或打开不完整内容。'
    : '浏览器存储不可用或配额不足，操作未完成。已有数据不会主动删除；可重试或使用独立 HTML 下载。'
}
function refresh(): void {
  if (disposed) return
  inspection.value = null
  selected.value = []
  invalidatePlan()
  const restoreFocus = (reader.value !== null && (readerElement.value?.contains(document.activeElement) ?? false))
    || (confirmation.value && (confirmationElement.value?.contains(document.activeElement) ?? false))
  readerTrigger = null
  reader.value = null
  revoke()
  confirmation.value = false
  if (restoreFocus) void nextTick(() => {
    if (!disposed && !reader.value && !confirmation.value) refreshButton.value?.focus()
  })
  try {
    const inventory = listBlogOfflineArticles(window.localStorage, window.location.origin)
    entries.value = inventory.entries
    estimatedBytes.value = inventory.estimatedBytes
    loaded.value = true
    notice.value = ''
  } catch (error) {
    entries.value = []
    estimatedBytes.value = 0
    loaded.value = false
    failure(error)
  }
}
function save(): void {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  const replacing = entries.value.some(entry => entry.slug === props.slug)
  try {
    const inventory = saveBlogOfflineArticle(window.localStorage, window.location.origin, {
      slug: props.slug, title: props.title, content_md: props.content, author: props.author, created_at: props.createdAt,
    })
    entries.value = inventory.entries
    estimatedBytes.value = inventory.estimatedBytes
    loaded.value = true
    notice.value = replacing ? '已用当前文章内容更新本机快照，有效期已重新计算；以后仍需手动更新。' : '已保存当前文章的文字快照到本机阅读库；不会自动更新。'
  } catch (error) { failure(error) }
}
function revoke(): void {
  if (downloadTimer !== undefined) clearTimeout(downloadTimer)
  downloadTimer = undefined
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = ''
}
async function open(slug: string, event: Event): Promise<void> {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  reader.value = null
  try {
    // Read one fresh atomic snapshot so expiry, inventory, title and HTML agree.
    const result = retrieveBlogOfflineArticleWithInventory(window.localStorage, window.location.origin, slug)
    entries.value = result.inventory.entries
    estimatedBytes.value = result.inventory.estimatedBytes
    loaded.value = true
    if (result.error) { failure(Object.assign(new Error(), { code: result.error })); return }
    readerTrigger = event.currentTarget as HTMLButtonElement
    reader.value = result.article!
    readerTitle.value = result.article!.title
    notice.value = ''
    await nextTick()
    if (!disposed && reader.value && !confirmation.value) closeReaderButton.value?.focus()
  } catch (error) { failure(error) }
}
async function closeReader(): Promise<void> {
  const trigger = readerTrigger
  readerTrigger = null
  reader.value = null
  await nextTick()
  if (!disposed && !reader.value && !confirmation.value) (trigger?.isConnected ? trigger : refreshButton.value)?.focus()
}
function download(slug: string): void {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  let link: HTMLAnchorElement | undefined
  try {
    const result = retrieveBlogOfflineArticleWithInventory(window.localStorage, window.location.origin, slug)
    entries.value = result.inventory.entries
    estimatedBytes.value = result.inventory.estimatedBytes
    loaded.value = true
    if (result.error) { failure(Object.assign(new Error(), { code: result.error })); return }
    revoke()
    downloadUrl = URL.createObjectURL(new Blob([result.article!.html], { type: 'text/html;charset=utf-8' }))
    link = document.createElement('a')
    link.href = downloadUrl
    link.download = result.article!.filename
    link.hidden = true
    document.body.appendChild(link)
    link.click()
    downloadTimer = setTimeout(revoke, 60_000)
    notice.value = '已向浏览器发起副本下载；保存结果请查看下载列表。'
  } catch (error) { revoke(); failure(error) } finally { link?.remove() }
}
async function remove(entry: BlogOfflineEntry): Promise<void> {
  if (disposed) return
  confirmation.value = false
  inspection.value = null
  invalidatePlan()
  try {
    const result = removeBlogOfflineArticle(window.localStorage, window.location.origin, entry)
    entries.value = result.entries
    estimatedBytes.value = result.estimatedBytes
    loaded.value = true
    reader.value = null
    revoke()
    notice.value = result.status === 'updated' ? '该副本已更新，已保留新版。请核对刷新后的列表。'
      : result.status === 'missing' ? '该副本已不存在，本机列表已刷新。' : '已移除本机副本。'
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
async function cleanupExpired(): Promise<void> {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  try {
    // Do not trust the displayed expiry flags: a different tab may have updated a copy.
    const inventory = cleanupExpiredBlogOfflineArticles(window.localStorage, window.location.origin)
    entries.value = inventory.entries
    estimatedBytes.value = inventory.estimatedBytes
    loaded.value = true
    reader.value = null
    revoke()
    notice.value = inventory.removedCount
      ? `已清理 ${inventory.removedCount} 篇过期副本，未过期副本和已下载文件不受影响。`
      : '没有需要清理的过期副本；本机列表已刷新。'
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
function toggleClear(): void {
  invalidatePlan()
  confirmation.value = !confirmation.value
}
function dismissWithEscape(event: KeyboardEvent, action: () => Promise<void>): void | Promise<void> {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  event.stopPropagation()
  return action()
}
async function cancelClear(): Promise<void> {
  const currentReader = reader.value
  confirmation.value = false
  await nextTick()
  if (!disposed && !confirmation.value && reader.value === currentReader) clearButton.value?.focus()
}
async function clear(): Promise<void> {
  if (disposed || !confirmation.value) return
  try {
    clearBlogOfflineArticles(window.localStorage)
    reader.value = null
    revoke()
    confirmation.value = false
    refresh()
    if (loaded.value) notice.value = '已清空本机阅读库；独立下载的文件不受影响。'
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
async function storageChanged(event: StorageEvent): Promise<void> {
  if (event.storageArea !== window.localStorage || (event.key !== null && event.key !== 'tangwz:blog-offline-library:v1')) return
  const restoreFocus = readerElement.value?.contains(document.activeElement) ?? false
  const trigger = readerTrigger
  readerTrigger = null
  reader.value = null
  revoke()
  refresh()
  if (restoreFocus) {
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value) (trigger?.isConnected ? trigger : refreshButton.value)?.focus()
  }
}
onMounted(() => {
  refresh()
  window.addEventListener('storage', storageChanged)
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  disposed = true
  reader.value = null
  revoke()
  window.removeEventListener('storage', storageChanged)
  window.removeEventListener('focus', refresh)
})
</script>

<template>
  <section class="blog-offline-library" :aria-labelledby="`${id}-heading`" :aria-describedby="`${id}-scope`">
    <h3 :id="`${id}-heading`">本机离线阅读库</h3>
    <p :id="`${id}-scope`">仅在点击保存后存入当前浏览器、当前来源的文字快照，不上传、不自动缓存文章。最多 {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇，估算容量上限 {{ BLOG_OFFLINE_STORAGE_LIMIT / 1_000_000 }} MB，有效期 {{ days }} 天；保存时替换同篇并清理过期副本，不会自动挤掉未过期文章。</p>
    <p>容量按存储字符串 UTF-16 大小估算（含元信息），不是磁盘用量或浏览器剩余配额。浏览器可能提前拒绝写入、清理或驱逐数据；无痕模式、清理网站数据或换来源后可能丢失。不要作为唯一备份。</p>
    <p>保留正文与样式，图片全部省略、链接仅留文字。副本只代表保存时的版本；过期条目仍列出但不能打开，不会定时清理。网站外壳并非离线应用：断网后可能无法进入此面板，请提前独立下载 HTML。</p>
    <p :id="`${id}-cleanup`">“清理过期副本”按点击时重新读取的有效期删除，无法撤销；保留未过期副本，不影响已下载文件，无需先保存当前文章。</p>
    <p v-if="currentEntry">当前文章已有本机副本（{{ currentEntry.expired ? '已过期' : '仍在有效期内' }}）。更新会用当前页面内容替换旧快照，并从现在重新计算有效期。</p>
    <p v-if="loaded">已存 {{ entries.length }} / {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇 · 估算 {{ usage }}</p>
    <p v-if="loaded">有效期内 {{ entries.length - expiredCount }} 篇 · 已过期 {{ expiredCount }} 篇（以刷新列表时为准）</p>
    <div class="library-actions">
      <button type="button" @click="save">{{ currentEntry ? '更新本机文章副本' : '保存当前文章到本机' }}</button>
      <button ref="refreshButton" type="button" @click="refresh">刷新本机列表</button>
      <button type="button" :disabled="!loaded" :aria-describedby="`${id}-cleanup`" @click="cleanupExpired">清理过期副本</button>
      <button ref="clearButton" type="button" :aria-expanded="confirmation" :aria-controls="confirmation ? `${id}-clear` : undefined" @click="toggleClear">清空本机阅读库</button>
    </div>
    <div v-if="confirmation" ref="confirmationElement" :id="`${id}-clear`" class="library-actions" role="group" aria-label="确认清空本机阅读库" @keydown="dismissWithEscape($event, cancelClear)">
      <p>仅删除此阅读库的全部副本，无法撤销；不会删除其他站点设置或已下载文件。</p>
      <button type="button" @click="clear">确认清空全部副本</button>
      <button type="button" @click="cancelClear">取消清空</button>
    </div>
    <div class="library-actions">
      <button type="button" @click="inspectSave">比较当前内容与保存容量</button>
      <button type="button" :disabled="!loaded || !selected.length" @click="previewRemoval">预览移除所选副本（{{ selected.length }}）</button>
    </div>
    <section v-if="inspection" aria-label="本机保存检查">
      <p>{{ inspection.comparison === 'missing' ? '尚无当前文章副本' : inspection.comparison === 'same' ? '本机副本与当前页面内容一致' : '本机副本与当前页面内容不同，可手动更新' }}。只比较已加载的正文与元信息，不代表已核实线上最新版本。</p>
      <p>保存后预计 {{ inspection.projectedCount }} / {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇，容量至多 {{ megabytes(inspection.projectedBytes) }} / {{ BLOG_OFFLINE_STORAGE_LIMIT / 1_000_000 }} MB；{{ inspection.fits ? '符合阅读库上限，但浏览器仍可能拒绝写入' : '超过阅读库上限，请先手动清理或下载独立 HTML' }}。</p>
      <p>三天内到期 {{ inspection.expiringSoon }} 篇；已过期条目估算 {{ megabytes(inspection.expiredBytes) }} MB（不含信封开销）。仅按本次检查时间计算，不自动更新或清理。</p>
    </section>
    <section v-if="removalPlan" aria-label="所选副本移除预览">
      <p>仅移除以下 {{ removalPlan.targets.length }} 篇，预计释放 {{ megabytes(removalPlan.estimatedFreedBytes) }} MB；无法撤销。确认时重新读取并保留已变化副本，不影响未选副本、其他设置或下载文件。</p>
      <ul><li v-for="target in removalPlan.targets" :key="target.slug">{{ target.title }}</li></ul>
      <button type="button" :disabled="!removalPlan.targets.length" v-bind="{ onClick: removalPlan.confirm }">确认移除所选副本</button>
      <button type="button" @click="invalidatePlan">取消所选清理</button>
    </section>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <p v-if="loaded && !entries.length">本机阅读库为空。</p>
    <div v-if="loaded" class="library-actions" role="group" aria-label="按有效期浏览本机副本">
      <button v-for="choice in (['all', 'valid', 'expired'] as const)" :key="choice" type="button" :aria-pressed="inventoryView === choice" @click="inventoryView = choice">{{ choice === 'all' ? '全部副本' : choice === 'valid' ? '有效副本' : '过期副本' }}</button>
    </div>
    <div v-if="loaded" class="library-actions">
      <button type="button" :disabled="!visibleEntries.length" @click="selectVisible">选择当前显示副本</button>
      <button type="button" :disabled="!visibleEntries.some(entry => selected.includes(entry.slug))" @click="deselectVisible">取消选择当前显示副本</button>
      <button type="button" :disabled="!selected.length" @click="clearSelection">清除全部清理选择</button>
    </div>
    <p v-if="loaded" role="status">当前显示 {{ visibleEntries.length }} / {{ entries.length }} 篇；筛选依据最近读取的有效期，不自动刷新。清理选择跨筛选保留，预览会列出所有所选副本。</p>
    <ul v-if="visibleEntries.length" class="library-list">
      <li v-for="entry in visibleEntries" :key="entry.slug">
        <label class="library-selection"><input type="checkbox" :checked="selected.includes(entry.slug)" :aria-label="`选择清理副本：${entry.title}`" @change="selectCopy(entry.slug, ($event.target as HTMLInputElement).checked)" /> 选择清理</label>
        <strong>{{ entry.title }}</strong>
        <p>作者：{{ entry.author || '未署名' }} · 发布：<time :datetime="new Date(entry.createdAt).toISOString()">{{ publishedDate(entry.createdAt) }}</time></p>
        <p>保存：<time :datetime="new Date(entry.savedAt).toISOString()">{{ date(entry.savedAt) }}</time></p>
        <p>{{ entry.expired ? '已过期' : '有效期至' }}：<time :datetime="new Date(entry.expiresAt).toISOString()">{{ date(entry.expiresAt) }}</time>（以刷新列表时为准）</p>
        <div class="library-actions">
          <button type="button" :disabled="entry.expired" :aria-label="`阅读本机副本：${entry.title}`" @click="open(entry.slug, $event)">阅读副本</button>
          <button type="button" :disabled="entry.expired" :aria-label="`下载本机副本：${entry.title}`" @click="download(entry.slug)">下载副本 HTML</button>
          <button type="button" :aria-label="`移除本机副本：${entry.title}`" @click="remove(entry)">移除副本</button>
        </div>
      </li>
    </ul>
    <section v-if="reader" ref="readerElement" class="library-reader" :aria-label="`正在阅读本机副本：${readerTitle}`" @keydown="dismissWithEscape($event, closeReader)">
      <button ref="closeReaderButton" type="button" @click="closeReader">关闭副本阅读</button>
      <p>隔离只读 HTML；如键盘焦点在文章框内，请使用 Shift+Tab 返回关闭按钮。</p>
      <iframe :title="`本机文章副本：${readerTitle}`" sandbox="" referrerpolicy="no-referrer" :srcdoc="reader.html" />
    </section>
  </section>
</template>

<style scoped>
.blog-offline-library { min-width: 0; margin-block: 20px; border-top: 1px solid var(--blog-line); color: var(--blog-ink-muted); overflow-wrap: anywhere; }
h3, strong { color: var(--blog-ink-strong); }
p { margin-block: 10px; }
.library-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; cursor: pointer; white-space: normal; overflow-wrap: anywhere; }
button:focus-visible, iframe:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
button:hover:enabled { text-decoration: underline; }
button:disabled { opacity: .65; cursor: default; }
.library-selection { display: inline-flex; align-items: center; min-height: 44px; gap: 8px; margin-inline-end: 12px; cursor: pointer; }
input:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.library-list { padding-inline-start: 20px; }
.library-list li { padding-block: 12px; border-bottom: 1px solid var(--blog-line); }
iframe { display: block; margin-block: 12px; width: 100%; height: 65vh; min-height: 240px; border: 1px solid var(--blog-line); background: white; }
@media print { .blog-offline-library { display: none; } }
</style>
