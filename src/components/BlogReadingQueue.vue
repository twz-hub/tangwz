<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { PostSummary } from '@/lib/api'
import { readReadingMemory, refreshReadingMemoryExport, READING_MEMORY_KEY } from '@/lib/blog-reading-memory'
import { decodeQueue, encodeQueue, queueItem, queueKey, queueLimit, queueStore, reminderKey, type QueueItem } from '@/lib/blog-reading-queue'

const props = defineProps<{ posts: PostSummary[]; results: PostSummary[]; saved: ReadonlySet<string> }>()
const ReadingMemoryTools = defineAsyncComponent(() => import('@/components/BlogReadingMemoryTools.vue'))
const progressToolsOpen = ref(false)
const initial = queueStore.read()
const queue = shallowRef(initial.items)
const temporary = ref(initial.sessionOnly)
const status = ref('')
const savedOnly = ref(false)
const limit = ref(8)
const queued = computed(() => new Set(queue.value.map(row => row.slug)))
const available = computed(() => props.results.filter(row => !queued.value.has(row.slug) && (!savedOnly.value || props.saved.has(row.slug))))
watch([() => props.results, savedOnly], () => { limit.value = 8 })
const progressRevision = ref(0)
const progress = computed(() => {
  progressRevision.value
  return queue.value.map(row => ({ ...row, ...readReadingMemory(row.slug) }))
})
function refreshProgress(): void { progressRevision.value++ }
const target = (slug: string) => ({ name: 'blog-post', params: { slug } })
const download = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(encodeQueue(queue.value))}`)
const pending = shallowRef<QueueItem[]>([])
const readingFile = ref(false)
let fileGeneration = 0

function cancelImport(): void {
  fileGeneration++
  readingFile.value = false
  pending.value = []
}
function commit(next: QueueItem[]): void {
  cancelImport()
  try {
    const result = queueStore.write(next)
    temporary.value = result.sessionOnly
    queue.value = result.items
    status.value = result.conflict ? '其他页面已更改清单，已重新读取，请核对后重试。' : `清单已更新，共 ${next.length} 篇。`
  } catch { status.value = '清单条目不符合要求，未保存。' }
}
function append(rows: QueueItem[]): void {
  const seen = new Set(queued.value)
  const next = queue.value.slice()
  for (const row of rows) {
    if (seen.has(row.slug)) continue
    if (next.length === queueLimit) { status.value = '清单最多 30 篇，请先移除部分条目。'; return }
    seen.add(row.slug)
    next.push(queueItem(row))
  }
  if (next.length !== queue.value.length) commit(next)
}
function move(index: number, to: number): void {
  if (!queue.value[index] || !queue.value[to] || to === index) return
  const next = queue.value.slice()
  next.splice(to, 0, ...next.splice(index, 1))
  commit(next)
}
async function readFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  cancelImport()
  const generation = fileGeneration
  readingFile.value = true
  try {
    if (file.size > 120_000) throw new Error('size')
    const raw = await file.text()
    if (generation !== fileGeneration) return
    pending.value = decodeQueue(raw).filter(item => !queued.value.has(item.slug))
    status.value = pending.value.length ? '已跳过本机已有文章，请确认追加顺序。' : '没有可追加的条目。'
  } catch {
    if (generation === fileGeneration) status.value = '无法读取清单，请使用本站导出的清单 JSON。'
  } finally { if (generation === fileGeneration) readingFile.value = false }
}

// A manual checkpoint of public post timestamps, independent of any external reader.
const checkpoint = ref(0)
const reminderNotice = ref('')
function readCheckpoint(): void {
  try {
    const stamp = Number(window.localStorage.getItem(reminderKey))
    checkpoint.value = Number.isSafeInteger(stamp) && stamp > 0 && stamp <= Date.now() ? stamp : 0
  } catch { reminderNotice.value = '无法读取本机提醒。' }
}
readCheckpoint()
function stamp(post: PostSummary): number {
  return Math.max(post.created_at, post.updated_at || 0)
}
const latest = computed(() => props.posts.reduce((max, post) => {
  const value = stamp(post)
  return Number.isSafeInteger(value) && value <= Date.now() ? Math.max(value, max) : max
}, 0))
const updates = computed(() => checkpoint.value ? props.posts.filter(row => stamp(row) > checkpoint.value && stamp(row) <= latest.value) : [])
function acknowledge(enabled: boolean): void {
  try {
    if (enabled) {
      if (!latest.value) return
      const next = Math.max(latest.value, checkpoint.value)
      window.localStorage.setItem(reminderKey, String(next))
      checkpoint.value = next
    } else {
      window.localStorage.removeItem(reminderKey)
      checkpoint.value = 0
    }
    reminderNotice.value = ''
  } catch { reminderNotice.value = '本机存储受限，提醒未更改。' }
}

// Keep Markdown and its renderer off the queue's normal path, including when it is empty.
type Library = typeof import('@/lib/blog-offline-storage')
let library: Library | undefined
let revision = 0
let expiry: ReturnType<typeof setTimeout> | undefined
const indexing = ref(false)
const query = ref('')
const searchNotice = ref('')
const index = shallowRef<ReturnType<Library['indexBlogOfflineArticles']>>()
const matches = computed(() => {
  if (!index.value || !library || !query.value.trim() || query.value.length > 80 || /[\ud800-\udfff]/u.test(query.value)) return []
  const term = library.foldOfflineText(query.value.trim())
  return index.value.flatMap(row => {
    const offset = row.text.indexOf(term)
    if (offset < 0 || row.expiresAt <= Date.now()) return []
    return [{ slug: row.slug, title: row.title, before: row.text.slice(Math.max(0, offset - 36), offset),
      hit: term, after: row.text.slice(offset + term.length, offset + term.length + 48) }]
  })
})
function discardIndex(message = ''): void {
  revision++
  clearTimeout(expiry)
  indexing.value = false
  index.value = undefined
  searchNotice.value = message
}
function checkExpiry(): void {
  clearTimeout(expiry)
  if (!index.value?.length) return
  const delay = Math.min(...index.value.map(row => row.expiresAt)) - Date.now()
  if (delay <= 0) discardIndex('副本已到期，请重新建立索引。')
  else expiry = setTimeout(checkExpiry, Math.min(delay, 2_147_483_647))
}
async function buildIndex(): Promise<void> {
  discardIndex()
  const current = revision
  indexing.value = true
  try {
    const module = await import('@/lib/blog-offline-storage')
    if (revision !== current) return
    library = module
    index.value = module.indexBlogOfflineArticles(window.localStorage, window.location.origin)
    checkExpiry()
  } catch {
    if (revision === current) searchNotice.value = '离线库不可用或工具加载失败，请重试。'
  } finally { if (revision === current) indexing.value = false }
}
function storageChanged(event: StorageEvent): void {
  if (event.key === null || event.key === READING_MEMORY_KEY) {
    refreshReadingMemoryExport()
    refreshProgress()
  }
  if (event.key === null || event.key === reminderKey) readCheckpoint()
  if (event.key === null || event.key === queueKey) {
    cancelImport()
    const result = queueStore.read()
    queue.value = result.items
    temporary.value = result.sessionOnly
    refreshProgress()
  }
  if ((index.value || indexing.value) && (event.key === null || !library || event.key === library.BLOG_OFFLINE_STORAGE_KEY)) {
    discardIndex('本机副本有变化，请重新建立索引。')
  }
}
onMounted(() => {
  window.addEventListener('storage', storageChanged)
  window.addEventListener('focus', checkExpiry)
})
onBeforeUnmount(() => {
  cancelImport()
  discardIndex()
  window.removeEventListener('storage', storageChanged)
  window.removeEventListener('focus', checkExpiry)
})
</script>

<template>
  <div class="reading-tools">
    <section aria-label="本机阅读清单">
      <h2>阅读清单 · {{ queue.length }} / {{ queueLimit }}</h2>
      <p>点标题打开文章，有记录时可在文章页选择「继续上次阅读」。移除只影响清单，保留收藏、阅读进度与离线副本。</p>
      <p v-if="temporary" role="status">存储受限或数据异常，清单修改仅在本次页面会话中保留。</p>
      <p v-if="progress.some(item => item.sessionOnly)">阅读位置仅保留在当前会话。</p>
      <ol aria-label="阅读顺序">
        <li v-for="(item, i) in progress" :key="item.slug">
          <RouterLink :to="target(item.slug)">{{ item.title }}</RouterLink>
          <span>{{ item.record ? `上次约 ${Math.round(item.record.ratio * 100)}%` : '暂无位置' }}</span>
          <div class="actions">
            <button type="button" :disabled="i === 0" :aria-label="`置顶：${item.title}`" @click="move(i, 0)">置顶</button>
            <button type="button" :disabled="i === 0" :aria-label="`上移：${item.title}`" @click="move(i, i - 1)">上移</button>
            <button type="button" :disabled="i === queue.length - 1" :aria-label="`下移：${item.title}`" @click="move(i, i + 1)">下移</button>
            <button type="button" :aria-label="`移除：${item.title}`" @click="commit(queue.filter(row => row.slug !== item.slug))">移除</button>
          </div>
        </li>
      </ol>
      <p role="status">{{ status }}</p>
      <details>
        <summary>从筛选结果加入（可选 {{ available.length }} 篇）</summary>
        <div class="actions">
          <button type="button" :aria-pressed="savedOnly" @click="savedOnly = !savedOnly">仅列出已收藏</button>
          <button type="button" :disabled="!available.length || queue.length >= queueLimit" @click="append(available.slice(0, queueLimit - queue.length))">按结果顺序加入前 {{ Math.min(available.length, queueLimit - queue.length) }} 篇</button>
        </div>
        <ul><li v-for="item in available.slice(0, limit)" :key="item.slug">
          <button type="button" :disabled="queue.length >= queueLimit" @click="append([item])">加入 · {{ item.title || item.slug }}</button>
        </li></ul>
        <button v-if="available.length > limit" type="button" @click="limit += 8">查看更多候选</button>
      </details>
      <details>
        <summary>迁移清单</summary>
        <p>JSON 明文包含标题、文章标识和顺序。进度、收藏与正文不随清单导出。请只导入可信文件。</p>
        <div class="actions">
          <a v-if="queue.length" :href="download" download="tangwz-reading-queue.json">导出清单 JSON</a>
          <label>导入清单 JSON<input type="file" accept=".json,application/json" @change="readFile" /></label>
          <button v-if="readingFile || pending.length" type="button" @click="cancelImport(); status = ''">取消导入</button>
        </div>
        <ol v-if="pending.length"><li v-for="item in pending" :key="item.slug">{{ item.title }}（{{ item.slug }}）</li></ol>
        <p v-if="pending.length + queue.length > queueLimit">合并后超过 30 篇，请先整理清单再导入。</p>
        <button v-else-if="pending.length" type="button" @click="append(pending)">确认追加 {{ pending.length }} 篇</button>
      </details>
    </section>
    <details class="progress-export" @toggle="progressToolsOpen = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>导出 / 导入本机阅读位置</summary>
      <ReadingMemoryTools v-if="progressToolsOpen" @updated="refreshProgress" />
    </details>
    <section aria-label="本机订阅更新提醒">
      <h2>订阅更新提醒</h2>
      <p>只在这里对比已加载文章的发布和更新时间。记住时间后，下次打开此面板可见较新的条目。无后台轮询或推送。</p>
      <p v-if="checkpoint" role="status">上次标记到 {{ new Date(checkpoint).toLocaleString() }}，已加载范围内有 {{ updates.length }} 篇更新。</p>
      <ul><li v-for="post in updates.slice(0, 12)" :key="post.slug"><RouterLink :to="target(post.slug)">{{ post.title || post.slug }}</RouterLink></li></ul>
      <p v-if="updates.length > 12">仅列出前 12 篇，标记会包括全部已加载更新。</p>
      <div class="actions">
        <button type="button" :disabled="!latest || latest <= checkpoint" @click="acknowledge(true)">{{ checkpoint ? '标记已加载更新为已查看' : '从当前最新时间开始提醒' }}</button>
        <button v-if="checkpoint" type="button" @click="acknowledge(false)">关闭并清除提醒</button>
      </div>
      <p role="status">{{ reminderNotice }}</p>
    </section>
    <section aria-label="离线全文搜索">
      <h2>离线全文搜索</h2>
      <p>只检索从文章页保存的有效 Markdown 副本，忽略内嵌图片数据。词句留在面板内，收起阅读清单后释放索引。</p>
      <div class="actions">
        <button type="button" :disabled="indexing" @click="buildIndex">{{ indexing ? '正在建立索引…' : index ? '刷新全文索引' : '建立全文索引' }}</button>
        <button v-if="index || indexing" type="button" @click="discardIndex(); query = ''">清除索引与词句</button>
      </div>
      <p role="status">{{ searchNotice }}</p>
      <template v-if="index">
        <label>搜索副本正文<input v-model="query" type="search" maxlength="80" autocomplete="off" /></label>
        <p role="status">已索引 {{ index.length }} 篇{{ query.trim() ? `，命中 ${matches.length} 篇` : '' }}。摘录已统一大小写和空格。</p>
        <ul><li v-for="row in matches" :key="row.slug">
          <RouterLink :to="target(row.slug)">打开在线原文 · {{ row.title }}</RouterLink>
          <p>{{ row.before }}<mark>{{ row.hit }}</mark>{{ row.after }}</p>
        </li></ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.reading-tools { display: grid; min-width: 0; padding: 0 14px; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; background: rgb(10 20 42 / 65%); border-radius: 14px; color: var(--blog-ink-strong); }
section { min-width: 0; padding-block: 14px; }
section + section, li + li { border-top: 1px solid var(--blog-line); }
h2 { font-size: 16px; }
ol, ul { padding-inline-start: 22px; }
li, p:not(:empty) { padding-block: 6px; }
li span { margin-inline-start: 10px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
button, input, label, a { max-width: 100%; min-width: 0; font: inherit; color: inherit; }
button, input { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 10px; background: #182339; }
button, summary { cursor: pointer; overflow-wrap: anywhere; }
button:disabled { cursor: default; opacity: .65; }
button[aria-pressed=true], button:hover:enabled { background: #354369; }
a { text-decoration: underline; text-underline-offset: 3px; }
summary { padding-block: 12px; }
:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
