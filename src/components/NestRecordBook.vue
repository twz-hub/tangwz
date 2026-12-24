<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref } from 'vue'
import NestShelfPicker from './NestShelfPicker.vue'
import { coupleListMomentsPaged, fetchPosts, type CoupleMoment, type PostSummary } from '@/lib/api'
import { getShelfBook, type RecordBookId, type ShelfBookId } from '@/nest/bookshelf-catalog'
import { blogArticleRoute, loadRecordBookPage, recordBookAuthor, recordBookRoute, type RecordBookEntry } from '@/lib/nest-record-books'

const props = defineProps<{ bookId: RecordBookId }>()
const emit = defineEmits<{ close: []; choose: [id: ShelfBookId] }>()
const book = computed(() => getShelfBook(props.bookId)!)
const destination = computed(() => recordBookRoute(props.bookId))
const author = computed(() => recordBookAuthor(props.bookId))
const blogBook = computed(() => author.value !== null)
const albumBook = computed(() => props.bookId === 'couple-album')
const entries = ref<RecordBookEntry[]>([])
const loading = ref(false)
const failed = ref(false)
const hasMore = ref(false)
const chooserOpen = ref(false)
const shell = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
let cursor = 0
let requestId = 0
let controller: AbortController | undefined
let alive = true
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let previousInert = false
let background: HTMLElement | null = null

const moments = computed(() => entries.value as CoupleMoment[])
const posts = computed(() => entries.value as PostSummary[])
const sourceLabel = computed(() => blogBook.value ? `${author.value === 'tangwz' ? 'Tangwz' : 'Lixq'} Blog · 已发布文章` : 'Couple 公开记录 · 两个人')

function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('zh-CN') : '日期未记录'
}

async function loadMore(): Promise<void> {
  if (destination.value || loading.value || !alive || !hasMore.value && cursor !== 0) return
  loading.value = true
  failed.value = false
  const current = ++requestId
  controller?.abort()
  controller = new AbortController()
  try {
    const page = await loadRecordBookPage(props.bookId, cursor, controller.signal, {
      listMoments: coupleListMomentsPaged,
      listPosts: fetchPosts,
    })
    if (!alive || current !== requestId || !page) return
    entries.value.push(...page.entries)
    cursor = page.cursor
    hasMore.value = page.hasMore
  } catch {
    if (alive && current === requestId && !controller?.signal.aborted) failed.value = true
  } finally {
    if (alive && current === requestId) loading.value = false
  }
}

function chooseShelfBook(id: ShelfBookId): void {
  if (!getShelfBook(id)) return
  if (id === props.bookId) {
    chooserOpen.value = false
    return
  }
  emit('choose', id)
}

function keydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (chooserOpen.value) {
      chooserOpen.value = false
      void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('.change-book')?.focus({ preventScroll: true }))
    } else emit('close')
    return
  }
  if (event.key !== 'Tab') return
  const elements = [...(shell.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? [])].filter((element) => element.getClientRects().length > 0)
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!shell.value?.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  background = document.getElementById('app')
  if (background) {
    previousInert = background.inert
    background.inert = true
  }
  window.addEventListener('keydown', keydown)
  closeButton.value?.focus({ preventScroll: true })
  if (!destination.value) void loadMore()
})

onBeforeUnmount(() => {
  alive = false
  requestId++
  controller?.abort()
  window.removeEventListener('keydown', keydown)
})

onUnmounted(() => {
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="journal-shade" @click.self="emit('close')">
      <section ref="shell" class="journal reading-volume record-volume" :style="{ '--book-accent': book.color }" role="dialog" aria-modal="true" :aria-label="`阅读《${book.title}》`" :data-record-book="book.id">
        <header class="journal-top">
          <div class="journal-heading"><span class="journal-mark" aria-hidden="true">T &amp; L</span><h2>{{ book.title }}</h2></div>
          <div class="journal-tools">
            <button class="j-text change-book" type="button" :aria-expanded="chooserOpen" @click="chooserOpen = !chooserOpen">换一本</button>
            <button ref="closeButton" class="j-icon" type="button" title="合上书架" aria-label="合上书架" @click="emit('close')"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          </div>
        </header>
        <NestShelfPicker v-if="chooserOpen" :selected="book.id" @choose="chooseShelfBook" />
        <nav class="book-toolbar record-toolbar" aria-label="记录来源"><span class="toolbar-author">{{ sourceLabel }}</span><span v-if="!destination">{{ entries.length }} 条</span></nav>
        <main class="book-stage record-stage" tabindex="-1">
          <section class="paper-leaf record-leaf" :aria-label="`${book.title}内容`">
            <template v-if="destination">
              <span class="leaf-running">OUR LITTLE HOME · T &amp; L</span>
              <div class="record-destination">
                <span class="volume-number">站内记录</span>
                <h3>{{ book.title }}</h3>
                <p>请在对应页面查看最新内容。这里不会读取私密记录或保存修改。</p>
                <RouterLink class="j-primary record-link" :to="destination">前往{{ book.title }}</RouterLink>
              </div>
              <span class="leaf-number">只读入口</span>
            </template>
            <template v-else-if="loading && !entries.length">
              <p class="record-state" role="status">正在读取最新公开记录…</p>
            </template>
            <template v-else-if="failed && !entries.length">
              <div class="record-state" role="alert"><p>公开记录暂时无法读取。</p><button class="j-text" type="button" @click="loadMore">重试</button></div>
            </template>
            <template v-else-if="blogBook">
              <ol v-if="posts.length" class="record-list" :aria-label="sourceLabel">
                <li v-for="post in posts" :key="post.slug" class="record-entry">
                  <div class="record-entry-head"><span>{{ post.author }}</span><time>{{ formatDate(post.created_at) }}</time></div>
                  <h3>{{ post.title }}</h3>
                  <p v-if="post.summary">{{ post.summary }}</p>
                  <RouterLink class="record-link" :to="blogArticleRoute(post.slug)">阅读全文</RouterLink>
                </li>
              </ol>
              <p v-else class="record-state">已发布文章中暂时没有{{ author === 'tangwz' ? 'Tangwz' : 'Lixq' }}的记录。</p>
            </template>
            <template v-else>
              <ol v-if="moments.length" class="record-list" aria-label="两个人的公开动态">
                <li v-for="moment in moments" :key="moment.id" class="record-entry">
                  <div class="record-entry-head"><span>{{ moment.author }}</span><time>{{ formatDate(moment.created_at) }}</time></div>
                  <p v-if="moment.content">{{ moment.content }}</p>
                  <div v-if="moment.images.length" class="record-photos">
                    <img v-for="(image, index) in moment.images" :key="index" :src="image" :alt="moment.content || `${moment.author}的照片`" loading="lazy" />
                  </div>
                  <RouterLink class="record-link" to="/love">在情侣空间查看</RouterLink>
                </li>
              </ol>
              <p v-else class="record-state">{{ albumBook ? '已加载的动态中没有照片。' : '暂时没有动态记录。' }}</p>
            </template>
            <p v-if="failed && entries.length" class="record-status" role="alert">加载更早的记录失败。</p>
            <div v-if="hasMore || failed && entries.length" class="record-more">
              <button class="j-text" type="button" :disabled="loading" @click="loadMore">{{ loading ? '加载中…' : failed ? '重试加载' : albumBook ? '加载更早照片' : '加载更早记录' }}</button>
            </div>
            <p v-else-if="entries.length" class="record-end">已显示当前来源的最新记录</p>
          </section>
        </main>
      </section>
    </div>
  </Teleport>
</template>

<style scoped src="./NestJournal.css"></style>
<style scoped>
.record-volume { max-width: 900px; }
.record-toolbar { justify-content: flex-start; gap: 12px; }
.record-stage { display: flex; overflow: hidden; }
.record-leaf { width: 100%; height: 100%; overflow: auto; overscroll-behavior: contain; }
.record-destination { display: flex; min-height: 65%; flex-direction: column; align-items: flex-start; justify-content: center; gap: 18px; padding: 18px min(8vw, 80px); color: #647160; font: 14px/2 Georgia, 'Songti SC', SimSun, serif; }
.record-destination h3 { margin: 0; color: #384535; font-size: 27px; font-weight: 400; }
.record-destination p { margin: 0; }
.record-list { display: grid; gap: 16px; max-width: 760px; margin: 0 auto; padding: 0; list-style: none; }
.record-entry { padding: 13px 0 16px; border-bottom: 1px solid #d2d1c3; color: #46513f; font: 13px/1.8 Georgia, 'Songti SC', SimSun, serif; overflow-wrap: anywhere; }
.record-entry-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; color: #788071; font-size: 11px; }
.record-entry h3 { margin: 4px 0 8px; color: #384535; font-size: 17px; font-weight: 400; }
.record-entry p { margin: 6px 0; white-space: pre-wrap; }
.record-entry time { white-space: nowrap; }
.record-link { color: #416f5d; text-decoration: underline; text-underline-offset: 4px; }
.record-photos { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin: 10px 0; }
.record-photos img { display: block; width: 100%; aspect-ratio: 4 / 3; border: 1px solid #e1e1d7; background: #ece9dd; object-fit: cover; }
.record-state { display: grid; justify-items: center; align-content: center; min-height: 50vh; gap: 12px; margin: 0; color: #6a7563; text-align: center; font: 14px/2 Georgia, 'Songti SC', SimSun, serif; }
.record-state p { margin: 0; }
.record-more { display: flex; justify-content: center; padding-top: 16px; }
.record-status, .record-end { margin: 16px 0 0; color: #747e6c; font-size: 11px; text-align: center; }
@media (max-width: 759px), (max-height: 539px) {
  .record-toolbar { justify-content: space-between; }
  .record-destination { min-height: 55%; padding: 12px; }
  .record-destination h3 { font-size: 22px; }
  .record-entry { padding-block: 10px 12px; }
  .record-photos { grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); }
}
</style>
