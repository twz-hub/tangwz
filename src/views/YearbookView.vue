<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import PageNav from '@/components/PageNav.vue'
import { coupleCheckAuth, type CoupleAuthor, type CoupleMoment } from '@/lib/api'
import { getJournalEntry, listJournalEntries, type JournalBook, type JournalSummary } from '@/lib/nest-journal'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { fetchJson, HttpError, safeStorage } from '@/utils'
import {
  buildYearbookHtml, isInlineYearbookPhoto, sortYearbookRecords, YEARBOOK_SELECTION_LIMIT,
  yearbookSourceLabels, type YearbookRecord, type YearbookSource,
} from '@/lib/yearbook'

interface BookState { entries: JournalSummary[]; offset: number; hasMore: boolean; loaded: boolean; loading: boolean; error: string; retryMore: boolean }
interface Candidate {
  key: string
  id: number
  source: YearbookSource
  date: string
  title: string
  author: string
  excerpt: string
  photoCount: number
  moment?: CoupleMoment
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const TOKEN_KEY = 'tangwz:couple-token'
const AUTHOR_KEY = 'tangwz:couple-author'
const books: JournalBook[] = ['diary', 'daily', 'album']
const profile = useCoupleProfile()
const names = computed(() => [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'])
const authorName = (value: string): string => value.toLowerCase() === 'lixq' ? names.value[1]! : value.toLowerCase() === 'tangwz' ? names.value[0]! : value
const paths = {
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',
  book: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z',
  close: 'M6 6l12 12M18 6 6 18',
  refresh: 'M20 7v5h-5M4 17v-5h5M5.3 7a8 8 0 0 1 13.2-2L20 7M4 17l1.5 2A8 8 0 0 0 18.7 17',
}
const emptyBook = (): BookState => ({ entries: [], offset: 0, hasMore: false, loaded: false, loading: false, error: '', retryMore: false })
const emptyBooks = (): Record<JournalBook, BookState> => ({ diary: emptyBook(), daily: emptyBook(), album: emptyBook() })
const bookStates = ref(emptyBooks())
const moments = ref<CoupleMoment[]>([])
const momentsLoaded = ref(false)
const momentsLoading = ref(false)
const momentsHasMore = ref(false)
const momentsError = ref('')
const momentsRetryMore = ref(false)
const token = ref(safeStorage.get(TOKEN_KEY) ?? '')
const tokenInput = ref('')
const author = ref<CoupleAuthor | null>(null)
const authenticating = ref(false)
const authError = ref('')
const year = ref(new Date().getFullYear())
const title = ref(`${year.value} 年度回忆册`)
const selection = ref(new Set<string>())
const previewRecords = ref<YearbookRecord[]>([])
const previewHtml = ref('')
const previewLoading = ref(false)
const error = ref('')
const notice = ref('')
const printFrame = ref<HTMLIFrameElement>()
const printDocument = ref('')
const printing = ref(false)
let alive = true
let session = 0
let dataRevision = 0
let previewRevision = 0
let previewController: AbortController | undefined
let downloadUrl: string | undefined
let downloadTimer: ReturnType<typeof setTimeout> | undefined
const controllers = new Set<AbortController>()
const yearValid = computed(() => Number.isInteger(year.value) && year.value >= 1900 && year.value <= 2199)
const loading = computed(() => momentsLoading.value || books.some((book) => bookStates.value[book].loading))
const directoryLoaded = computed(() => books.some((book) => bookStates.value[book].loaded))
const candidates = computed<Candidate[]>(() => [
  ...books.flatMap((book) => bookStates.value[book].entries.map((entry) => ({
    key: `${book}:${entry.id}`, id: entry.id, source: book, date: entry.entry_date,
    title: entry.title, author: entry.author, excerpt: entry.excerpt, photoCount: entry.photo_count,
  }))),
  ...moments.value.map((moment): Candidate => ({
    key: `moment:${moment.id}`, id: moment.id, source: 'moment', date: localDate(moment.created_at),
    title: moment.content.trim().split('\n')[0]?.slice(0, 60) || '一起留下的照片', author: moment.author,
    excerpt: moment.content.slice(0, 160), photoCount: moment.images.length, moment,
  })),
].filter((entry) => entry.date.startsWith(`${year.value}-`))
  .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key)))
const preview = computed(() => previewRecords.value.map((record) => {
  const inlinePhotos = record.photos.filter((photo) => isInlineYearbookPhoto(photo.dataUrl))
  return { ...record, inlinePhotos, omittedPhotos: record.photos.length - inlinePhotos.length }
}))

function localDate(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : ''
}

function disposeDownload(): void {
  clearTimeout(downloadTimer)
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = undefined
}

function clearPreview(): void {
  previewRevision++
  previewController?.abort()
  previewController = undefined
  previewRecords.value = []
  previewHtml.value = ''
  printDocument.value = ''
  printing.value = false
  previewLoading.value = false
  disposeDownload()
}

function clearSelection(): void {
  selection.value = new Set()
  clearPreview()
  error.value = ''
  notice.value = ''
}

function clearData(): void {
  dataRevision++
  for (const controller of controllers) controller.abort()
  controllers.clear()
  clearSelection()
  bookStates.value = emptyBooks()
  moments.value = []
  momentsLoaded.value = false
  momentsLoading.value = false
  momentsHasMore.value = false
  momentsError.value = ''
  momentsRetryMore.value = false
}

function lock(message = ''): void {
  session++
  authenticating.value = false
  clearData()
  token.value = ''
  tokenInput.value = ''
  author.value = null
  authError.value = message
  safeStorage.remove(TOKEN_KEY)
  safeStorage.remove(AUTHOR_KEY)
}

function handleFailure(cause: unknown): boolean {
  if (!(cause instanceof HttpError) || cause.status !== 401) return false
  lock('口令已失效，请重新解锁。')
  return true
}

async function login(saved?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (saved ?? tokenInput.value).trim()
  if (!candidate) { authError.value = '请输入情侣口令'; return }
  const current = ++session
  authenticating.value = true
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (!alive || current !== session) return
    if (!who) { lock('口令不对，再想想'); return }
    token.value = candidate
    tokenInput.value = ''
    author.value = who
    safeStorage.set(TOKEN_KEY, candidate)
    safeStorage.set(AUTHOR_KEY, who)
  } catch (cause) {
    if (alive && current === session) authError.value = cause instanceof Error ? cause.message : '暂时无法解锁，请稍后重试'
  } finally {
    if (alive && current === session) authenticating.value = false
  }
}

async function loadBook(book: JournalBook, more = false): Promise<void> {
  const state = bookStates.value[book]
  if (!author.value || state.loading || previewLoading.value) return
  if (!more) clearSelection()
  const current = session
  const revision = dataRevision
  const controller = new AbortController()
  controllers.add(controller)
  state.loading = true
  state.error = ''
  state.retryMore = more
  try {
    const result = await listJournalEntries(token.value, book, more ? state.offset : 0, controller.signal)
    if (!alive || current !== session || revision !== dataRevision) return
    const known = new Set(state.entries.map((entry) => entry.id))
    state.entries = more ? [...state.entries, ...result.entries.filter((entry) => !known.has(entry.id))] : result.entries
    state.offset = (more ? state.offset : 0) + result.entries.length
    state.hasMore = result.hasMore && result.entries.length > 0
    state.loaded = true
    if (result.hasMore && !result.entries.length) state.error = '目录暂时无法继续，请稍后重新读取。'
  } catch (cause) {
    if (!alive || current !== session || revision !== dataRevision || handleFailure(cause)) return
    state.error = cause instanceof Error ? cause.message : '这一册没能取回来'
  } finally {
    controllers.delete(controller)
    if (current === session && revision === dataRevision) state.loading = false
  }
}

async function loadDirectory(): Promise<void> {
  if (!author.value || loading.value || previewLoading.value) return
  clearSelection()
  await Promise.all(books.map((book) => loadBook(book)))
}

async function loadMoments(more = false): Promise<void> {
  if (!author.value || momentsLoading.value || previewLoading.value) return
  if (!more) clearSelection()
  const current = session
  const revision = dataRevision
  const oldest = more ? moments.value.at(-1)?.id : undefined
  if (more && oldest === undefined) return
  const params = new URLSearchParams({ limit: '20' })
  if (oldest !== undefined) params.set('before_id', String(oldest))
  const controller = new AbortController()
  controllers.add(controller)
  momentsLoading.value = true
  momentsError.value = ''
  momentsRetryMore.value = more
  try {
    const result = await fetchJson<{ moments: CoupleMoment[] }>(`${API_BASE}/api/couple/moments?${params}`, 15_000, {
      signal: controller.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    })
    if (!alive || current !== session || revision !== dataRevision) return
    const known = new Set(moments.value.map((item) => item.id))
    const next = result.moments.filter((item) => !known.has(item.id))
    moments.value = more ? [...moments.value, ...next] : result.moments
    momentsHasMore.value = result.moments.length === 20 && (!more || next.length > 0)
    momentsLoaded.value = true
  } catch (cause) {
    if (!alive || current !== session || revision !== dataRevision || handleFailure(cause)) return
    momentsError.value = cause instanceof Error ? cause.message : '动态没能取回来'
  } finally {
    controllers.delete(controller)
    if (current === session && revision === dataRevision) momentsLoading.value = false
  }
}

function select(entry: Candidate, event: Event): void {
  const input = event.target as HTMLInputElement
  const next = new Set(selection.value)
  if (input.checked) {
    if (next.size >= YEARBOOK_SELECTION_LIMIT) {
      input.checked = false
      error.value = `一本回忆册最多选 ${YEARBOOK_SELECTION_LIMIT} 条，可以按月份分册保存。`
      return
    }
    next.add(entry.key)
  } else next.delete(entry.key)
  selection.value = next
  clearPreview()
  error.value = ''
  notice.value = ''
}

async function generatePreview(): Promise<void> {
  if (!author.value || !yearValid.value || previewLoading.value || loading.value) return
  const selected = candidates.value.filter((entry) => selection.value.has(entry.key))
  if (!selected.length) { error.value = '请先选择要留下的回忆'; return }
  clearPreview()
  const revision = previewRevision
  const current = session
  const selectedYear = year.value
  const controller = new AbortController()
  previewController = controller
  previewLoading.value = true
  error.value = ''
  const records: YearbookRecord[] = []
  try {
    // Details are read only for the hand-picked private pages, one at a time.
    for (const candidate of selected) {
      if (candidate.source === 'moment') {
        const moment = candidate.moment!
        records.push({
          key: candidate.key, source: 'moment', title: candidate.title, date: candidate.date,
          author: authorName(candidate.author), content: moment.content,
          photos: moment.images.map((dataUrl) => ({ dataUrl, caption: '' })),
        })
      } else {
        const entry = await getJournalEntry(token.value, candidate.id, controller.signal)
        if (!alive || current !== session || revision !== previewRevision) return
        if (!entry.entry_date.startsWith(`${selectedYear}-`)) throw new Error('有一页的日期已经变化，请重新读取目录再选。')
        records.push({
          key: candidate.key, source: entry.book, title: entry.title, date: entry.entry_date,
          author: authorName(entry.author), content: entry.content,
          photos: entry.photos.map((photo) => ({ dataUrl: photo.dataUrl, caption: photo.caption })),
        })
      }
    }
    if (!alive || current !== session || revision !== previewRevision) return
    const html = buildYearbookHtml({ year: selectedYear, title: title.value, names: names.value, records })
    previewRecords.value = sortYearbookRecords(records)
    previewHtml.value = html
    notice.value = '预览已整理好。'
    await nextTick()
    document.querySelector<HTMLElement>('.yearbook-preview')?.focus({ preventScroll: true })
  } catch (cause) {
    if (!alive || current !== session || revision !== previewRevision || handleFailure(cause)) return
    error.value = cause instanceof Error ? cause.message : '回忆册暂时没能整理好，请重试'
  } finally {
    if (current === session && revision === previewRevision) {
      previewLoading.value = false
      previewController = undefined
    }
  }
}

function download(): void {
  if (!previewHtml.value) return
  disposeDownload()
  downloadUrl = URL.createObjectURL(new Blob([previewHtml.value], { type: 'text/html;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.download = `memories-${year.value}.html`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  downloadTimer = setTimeout(disposeDownload, 1000)
}

async function print(): Promise<void> {
  if (!previewHtml.value || printing.value) return
  const revision = previewRevision
  printing.value = true
  printDocument.value = ''
  await nextTick()
  if (alive && revision === previewRevision) printDocument.value = previewHtml.value
}

async function printReady(): Promise<void> {
  if (!printing.value || !printFrame.value) return
  const frame = printFrame.value
  if (!frame.contentDocument?.querySelector('.cover')) return
  const revision = previewRevision
  try {
    await Promise.all([...frame.contentDocument?.images ?? []].map((image) => image.decode().catch(() => {})))
    if (!alive || revision !== previewRevision || !printing.value) return
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
  } catch {
    if (alive && revision === previewRevision) error.value = '打印窗口未能打开，可以先下载回忆册后打印。'
  } finally { if (revision === previewRevision) printing.value = false }
}

watch(year, () => { clearSelection(); title.value = `${year.value || ''} 年度回忆册` })
watch(title, () => { clearPreview(); notice.value = '' })
onMounted(() => { if (token.value) void login(token.value) })
onBeforeUnmount(() => {
  alive = false
  session++
  clearData()
})
</script>

<template>
  <div class="yearbook-page" data-private-surface>
    <main class="yearbook-container">
      <PageNav back-to="/love" back-label="返回情侣空间" />
      <header class="yearbook-header">
        <div><p class="yearbook-eyebrow">{{ names[0] }} &amp; {{ names[1] }}</p><h1>年度回忆册</h1></div>
        <button v-if="author || authenticating" class="yb-button" type="button" @click="lock()"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.lock" /></svg>{{ authenticating ? '取消解锁' : '锁上回忆册' }}</button>
      </header>

      <form v-if="!author" class="yearbook-unlock glass" @submit.prevent="login()">
        <h2>两个人的这一年</h2>
        <label for="yearbook-token">情侣口令</label>
        <div class="form-row"><input id="yearbook-token" v-model="tokenInput" class="yb-field" type="password" autocomplete="current-password" :disabled="authenticating" required /><button class="yb-button primary" type="submit" :disabled="authenticating"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.lock" /></svg>{{ authenticating ? '正在解锁…' : '解锁' }}</button></div>
        <p v-if="authError" class="yb-error" role="alert">{{ authError }}</p>
      </form>

      <template v-else>
        <section class="yearbook-setup" aria-label="回忆册设置">
          <div class="form-row yearbook-fields">
            <label class="yb-input-label year-input" for="yearbook-year">年份<input id="yearbook-year" v-model.number="year" class="yb-field" type="number" min="1900" max="2199" step="1" :disabled="previewLoading" /></label>
            <label class="yb-input-label title-input" for="yearbook-title">册名<input id="yearbook-title" v-model="title" class="yb-field" maxlength="120" :disabled="previewLoading" /></label>
          </div>
          <p v-if="!yearValid" class="yb-error" role="alert">年份应在 1900 至 2199 之间。</p>
          <div class="yearbook-load-actions">
            <button class="yb-button" type="button" :disabled="loading || previewLoading" @click="loadDirectory"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="directoryLoaded ? paths.refresh : paths.book" /></svg>{{ directoryLoaded ? '重新读取三册目录' : '读取三册目录' }}</button>
            <button class="yb-button" type="button" :disabled="momentsLoading || previewLoading" @click="loadMoments()"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.refresh" /></svg>{{ momentsLoaded ? '重新读取动态' : '读取动态' }}</button>
          </div>
          <p class="yearbook-boundary">每册与动态每次读取最近 20 条。以下只显示已读取范围内的 {{ year || '所选年份' }} 年记录。</p>
          <ul class="yearbook-sources" aria-label="回忆来源">
            <li v-for="book in books" :key="book" :data-source="book">
              <div><strong>{{ yearbookSourceLabels[book] }}</strong><span>{{ bookStates[book].loading ? '读取中…' : bookStates[book].loaded ? `已读取 ${bookStates[book].entries.length} 条` : '尚未读取' }}</span></div>
              <button v-if="bookStates[book].error || bookStates[book].hasMore" class="yb-text-button" type="button" :disabled="bookStates[book].loading || previewLoading" @click="loadBook(book, bookStates[book].error ? bookStates[book].retryMore : true)">{{ bookStates[book].error ? '重试' : '更早的记录' }}</button>
              <p v-if="bookStates[book].error" class="yb-error" role="alert">{{ bookStates[book].error }}</p>
            </li>
            <li data-source="moment">
              <div><strong>我们的动态</strong><span>{{ momentsLoading ? '读取中…' : momentsLoaded ? `已读取 ${moments.length} 条` : '尚未读取' }}</span></div>
              <button v-if="momentsError || momentsHasMore" class="yb-text-button" type="button" :disabled="momentsLoading || previewLoading" @click="loadMoments(momentsError ? momentsRetryMore : true)">{{ momentsError ? '重试' : '更早的动态' }}</button>
              <p v-if="momentsError" class="yb-error" role="alert">{{ momentsError }}</p>
            </li>
          </ul>
        </section>

        <section class="yearbook-picking" aria-labelledby="yearbook-picking-heading">
          <header class="yearbook-section-header"><h2 id="yearbook-picking-heading">留在这一册</h2><span>{{ selection.size }} / {{ YEARBOOK_SELECTION_LIMIT }}</span><button class="yb-icon-button" type="button" title="清空选择" aria-label="清空选择" :disabled="!selection.size || previewLoading" @click="clearSelection"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button></header>
          <p v-if="loading && !candidates.length" class="yb-state" role="status">正在读取回忆…</p>
          <p v-else-if="!directoryLoaded && !momentsLoaded" class="yb-state">目录还没有翻开。</p>
          <p v-else-if="!candidates.length" class="yb-state">已读取的目录里还没有这一年的记录。</p>
          <ul v-else class="yearbook-candidates">
            <li v-for="entry in candidates" :key="entry.key" class="yearbook-candidate" :data-memory-key="entry.key">
              <label><input type="checkbox" :checked="selection.has(entry.key)" :disabled="previewLoading || loading" :aria-label="`选入《${entry.title}》`" @change="select(entry, $event)" /><span class="candidate-copy"><strong>{{ entry.title }}</strong><span>{{ yearbookSourceLabels[entry.source] }} · {{ authorName(entry.author) }}<template v-if="entry.photoCount"> · {{ entry.photoCount }} 张照片</template></span><small v-if="entry.excerpt">{{ entry.excerpt }}</small></span><time>{{ entry.date }}</time></label>
            </li>
          </ul>
          <div class="yearbook-generate"><span>{{ selection.size ? `已选 ${selection.size} 条回忆` : '还未选择记录' }}</span><button class="yb-button primary" type="button" :disabled="!selection.size || !yearValid || previewLoading || loading" @click="generatePreview"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.book" /></svg>{{ previewLoading ? '正在整理…' : '生成预览' }}</button></div>
          <p v-if="error" class="yb-error" role="alert">{{ error }}</p>
          <p v-if="notice" class="yb-notice" role="status">{{ notice }}</p>
        </section>

        <section v-if="previewRecords.length" class="yearbook-preview" tabindex="-1" aria-label="回忆册预览">
          <header class="yearbook-section-header preview-actions"><h2>这一年，留在这里</h2><div><button class="yb-button" type="button" @click="download"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.download" /></svg>下载回忆册</button><button class="yb-button" type="button" :disabled="printing" @click="print"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.print" /></svg>{{ printing ? '准备打印…' : '打印' }}</button></div></header>
          <div class="yearbook-paper">
            <header class="yearbook-cover"><p>{{ year }}</p><h3>{{ title || `${year} 年度回忆册` }}</h3><p>{{ names[0] }} &amp; {{ names[1] }}</p><small>{{ preview.length }} 段一起走过的时光</small></header>
            <article v-for="entry in preview" :key="entry.key" class="yearbook-memory">
              <p class="yearbook-memory-meta"><time>{{ entry.date }}</time><span>{{ yearbookSourceLabels[entry.source] }}</span><span>{{ entry.author }}</span></p>
              <h3>{{ entry.title }}</h3><p v-if="entry.content" class="yearbook-memory-content">{{ entry.content }}</p>
              <div v-if="entry.inlinePhotos.length" class="yearbook-memory-photos"><figure v-for="(photo, index) in entry.inlinePhotos" :key="index"><img :src="photo.dataUrl" :alt="photo.caption || '这一刻'" loading="lazy" /><figcaption v-if="photo.caption">{{ photo.caption }}</figcaption></figure></div>
              <p v-if="entry.omittedPhotos" class="yearbook-omitted">{{ entry.omittedPhotos }} 张远程或不可嵌入的照片未纳入离线册。</p>
            </article>
          </div>
        </section>
        <iframe v-if="printDocument" ref="printFrame" class="yearbook-print-frame" title="打印回忆册" :srcdoc="printDocument" sandbox="allow-same-origin allow-modals" tabindex="-1" aria-hidden="true" @load="printReady" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.yearbook-page { position: relative; z-index: 1; min-height: 100dvh; padding: 28px 24px 80px; }
.yearbook-container { width: min(100%, 1040px); margin: 0 auto; }
.yearbook-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px 24px; padding: 35px 0 26px; }
.yearbook-eyebrow { margin: 0 0 6px; color: var(--text-dim); font-size: 12px; overflow-wrap: anywhere; }
h1, h2, h3, p { letter-spacing: 0; }
h1 { margin: 0; color: var(--text-strong); font-size: 30px; line-height: 1.45; font-weight: 600; }
.yearbook-page svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 18px; }
.yb-button, .yb-icon-button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 9px 14px; border: 1px solid rgb(255 255 255 / .18); border-radius: 6px; color: var(--text-normal); background: rgb(255 255 255 / .05); font: inherit; font-size: 12px; cursor: pointer; }
.yb-button:hover:not(:disabled), .yb-icon-button:hover:not(:disabled) { background: rgb(255 255 255 / .12); }
.yb-button.primary { border-color: #71b9a883; color: #e4fff5; background: #315f55a1; }
.yb-button:disabled, .yb-icon-button:disabled, .yb-text-button:disabled { opacity: .45; cursor: default; }
.yb-button:focus-visible, .yb-icon-button:focus-visible, .yb-text-button:focus-visible, .yb-field:focus-visible { outline: 2px solid #85cfbc; outline-offset: 3px; }
.yb-icon-button { width: 44px; padding: 0; flex: 0 0 44px; }
.yb-text-button { border: 0; padding: 8px 0 8px 10px; min-height: 40px; background: transparent; color: #b9e2d4; font: inherit; font-size: 12px; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
.yearbook-unlock { max-width: 470px; margin: 30px auto 60px; padding: 28px; border-radius: 8px; }
.yearbook-unlock h2 { margin: 0 0 25px; font-size: 20px; }
.yearbook-unlock > label { display: block; margin-bottom: 8px; font-size: 13px; color: var(--text-dim); }
.yearbook-unlock .form-row { align-items: stretch; flex-wrap: wrap; }
.yearbook-unlock input { flex: 1; width: 100%; min-width: 130px; }
.yb-field { min-width: 0; width: 100%; min-height: 44px; border: 1px solid rgb(255 255 255 / .18); border-radius: 6px; padding: 10px 12px; color: var(--text-strong); background: rgb(8 20 16 / .25); font: inherit; font-size: 14px; }
.yearbook-setup, .yearbook-picking, .yearbook-preview { border-top: 1px solid rgb(255 255 255 / .16); padding: 25px 0 0; }
.yearbook-fields { gap: 20px; align-items: flex-end; flex-wrap: wrap; }
.yb-input-label { display: flex; flex-direction: column; gap: 8px; color: var(--text-dim); font-size: 12px; }
.year-input { flex: 0 1 145px; }
.title-input { flex: 1 1 220px; }
.yearbook-load-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
.yearbook-boundary { margin: 14px 0 18px; color: var(--text-dim); font-size: 12px; line-height: 1.8; }
.yearbook-sources { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); list-style: none; gap: 0 32px; padding: 0; margin: 0 0 30px; }
.yearbook-sources li { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 6px 15px; min-height: 63px; padding: 8px 0; border-top: 1px solid rgb(255 255 255 / .1); }
.yearbook-sources li > div { display: flex; flex-wrap: wrap; gap: 5px 12px; align-items: baseline; }
.yearbook-sources strong { font-weight: 500; color: var(--text-normal); font-size: 13px; }
.yearbook-sources span { color: var(--text-dim); font-size: 11px; }
.yearbook-sources p { flex-basis: 100%; margin: 0; }
.yearbook-section-header { display: flex; align-items: center; gap: 12px; min-height: 44px; margin-bottom: 15px; }
.yearbook-section-header h2 { flex: 1; margin: 0; font-size: 18px; font-weight: 500; color: var(--text-strong); }
.yearbook-section-header > span { color: var(--text-dim); font-size: 12px; white-space: nowrap; }
.yb-state { color: var(--text-dim); padding: 16px 0; margin: 0; line-height: 1.8; font-size: 13px; }
.yearbook-candidates { list-style: none; padding: 0; margin: 0; }
.yearbook-candidate { border-top: 1px solid rgb(255 255 255 / .1); }
.yearbook-candidate label { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: start; gap: 14px; width: 100%; padding: 17px 0; cursor: pointer; }
.yearbook-candidate input { width: 18px; height: 18px; margin: 3px 0 0; accent-color: #72bba5; cursor: pointer; }
.candidate-copy { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.candidate-copy strong { color: var(--text-strong); font-size: 15px; font-weight: 500; line-height: 1.55; overflow-wrap: anywhere; }
.candidate-copy > span, .yearbook-candidate time { color: var(--text-dim); font-size: 11px; line-height: 1.7; }
.candidate-copy small { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--text-normal); font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.yearbook-candidate time { padding-top: 3px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.yearbook-generate { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 20px 0; border-top: 1px solid rgb(255 255 255 / .16); }
.yearbook-generate > span { color: var(--text-dim); font-size: 12px; }
.yb-error { margin: 12px 0; color: #ffb6bd; font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; }
.yb-notice { margin: 10px 0 20px; color: #b7e2c8; font-size: 12px; }
.yearbook-preview { margin-top: 25px; outline: none; }
.preview-actions { flex-wrap: wrap; gap: 10px 20px; }
.preview-actions > div { display: flex; flex-wrap: wrap; gap: 8px; }
.preview-actions h2 { flex: 1 1 200px; }
.yearbook-paper { max-width: 860px; margin: 25px auto 0; padding: 45px 55px; background: #fbfdfb; color: #294137; }
.yearbook-cover { padding: 38px 0 45px; border-bottom: 2px solid #60887b; }
.yearbook-cover p { margin: 0 0 15px; color: #657c6e; font-size: 14px; }
.yearbook-cover h3 { margin: 0 0 25px; font: 30px/1.7 Georgia, 'Songti SC', SimSun, serif; overflow-wrap: anywhere; }
.yearbook-cover small { color: #79877d; font-size: 11px; }
.yearbook-memory { padding: 30px 0; border-bottom: 1px solid #d3ddd6; }
.yearbook-memory:last-child { border-bottom: 0; }
.yearbook-memory-meta { display: flex; flex-wrap: wrap; gap: 6px 13px; margin: 0 0 13px; font-size: 11px; color: #708271; }
.yearbook-memory h3 { margin: 0 0 15px; color: #2e4738; font: 23px/1.65 Georgia, 'Songti SC', SimSun, serif; overflow-wrap: anywhere; }
.yearbook-memory-content { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: #3b4e3f; font: 15px/2 Georgia, 'Songti SC', SimSun, serif; }
.yearbook-memory-photos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 22px 16px; margin: 24px 0 0; }
.yearbook-memory-photos figure { margin: 0; min-width: 0; }
.yearbook-memory-photos img { display: block; width: 100%; height: auto; max-height: 400px; object-fit: contain; }
.yearbook-memory-photos figcaption { margin-top: 8px; white-space: pre-wrap; overflow-wrap: anywhere; color: #64765e; font-size: 12px; line-height: 1.8; }
.yearbook-omitted { margin: 15px 0 0; color: #7b6c57; font-size: 11px; line-height: 1.75; }
.yearbook-print-frame { position: fixed; width: 1px; height: 1px; inset: -10000px auto auto -10000px; visibility: hidden; border: 0; }
@media (max-width: 620px) {
  .yearbook-page { padding: 18px 16px 50px; }.yearbook-header { padding: 26px 0 22px; align-items: flex-start; }h1 { font-size: 25px; }.yearbook-header .yb-button { min-height: 40px; padding-inline: 10px; font-size: 11px; }
  .yearbook-unlock { margin-top: 10px; padding: 22px 18px; }.yearbook-fields { gap: 15px; }.year-input { flex-basis: 115px; }.title-input { flex-basis: 145px; }.yearbook-sources { grid-template-columns: minmax(0, 1fr); }.yearbook-candidate label { grid-template-columns: 18px minmax(0, 1fr); gap: 7px 12px; }.yearbook-candidate time { grid-column: 2; grid-row: 1; padding: 0; }.candidate-copy { grid-column: 2; grid-row: 2; }.yearbook-candidate input { grid-row: 1 / 3; }.yearbook-paper { padding: 25px 23px; }.yearbook-cover { padding-top: 15px; }.yearbook-cover h3 { font-size: 25px; }.yearbook-memory h3 { font-size: 21px; }.yearbook-memory-photos { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .yearbook-page * { scroll-behavior: auto !important; transition: none !important; } }
</style>
