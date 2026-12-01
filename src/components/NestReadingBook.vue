<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import NestBookReader from './NestBookReader.vue'
import NestShelfPicker from './NestShelfPicker.vue'
import NestBookCoverArt from './NestBookCoverArt.vue'
import NestReadingSettings from './NestReadingSettings.vue'
import { useNestReadingPreferences } from '@/composables/useNestReadingPreferences'
import { getReadingBook, parseReadingBookmark, readingBookmarkKey } from '@/lib/nest-reading-library'
import { safeStorage } from '@/utils'
import { getShelfBook, type ReadingBookId, type ShelfBookId } from '@/nest/bookshelf-catalog'

const props = defineProps<{ bookId: ReadingBookId }>()
const emit = defineEmits<{ close: []; choose: [id: ShelfBookId] }>()
const book = computed(() => getReadingBook(props.bookId)!)
const collectionLabel = computed(() => ({ story: '睡前故事', poetry: '四季诗笺', essay: '四季随笔' })[book.value.kind])
const coverMonth = ref(new Date().getMonth())
const monthChapter = computed(() => book.value.id === 'twelve-windows' ? book.value.chapters[coverMonth.value] : undefined)
const mode = ref<'cover' | 'contents' | 'reading'>('cover')
const chooserOpen = ref(false)
const settingsOpen = ref(false)
const readingPreferences = useNestReadingPreferences()
const shell = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
const contentsLeaf = ref<HTMLElement>()
const contentsHeight = ref(600)
const contentsPage = ref(0)
const contentsAnchor = ref(0)
const chapterIndex = ref(0)
const initialPage = ref(0)
const initialOffset = ref<number>()
const startAtEnd = ref(false)
const readerRevision = ref(0)
const bookmark = ref(parseReadingBookmark(book.value, safeStorage.get(readingBookmarkKey(props.bookId))))
const bookmarkedChapter = computed(() => book.value.chapters.find((item) => item.id === bookmark.value?.chapter))
const currentChapterId = computed(() => readerRevision.value > 0 ? chapter.value.id : bookmarkedChapter.value?.id)
const chapter = computed(() => book.value.chapters[chapterIndex.value]!)
const entry = computed(() => ({ title: chapter.value.title, content: chapter.value.content, entry_date: '', photos: [] }))
const contentsSize = computed(() => Math.max(1, Math.min(6, Math.floor((contentsHeight.value - 145) / 68))))
const contents = computed(() => book.value.chapters.slice(contentsPage.value * contentsSize.value, (contentsPage.value + 1) * contentsSize.value))
const paths = {
  close: 'M6 6l12 12M18 6 6 18', book: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
  contents: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', next: 'm9 6 6 6-6 6', previous: 'm15 6-6 6 6 6',
}
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let previousInert = false
let background: HTMLElement | null = null
let observer: ResizeObserver | undefined

watch(contentsLeaf, (leaf) => {
  observer?.disconnect()
  if (!leaf) return
  contentsHeight.value = leaf.clientHeight
  observer = new ResizeObserver(() => { contentsHeight.value = leaf.clientHeight })
  observer.observe(leaf)
})
watch(contentsSize, (size) => { contentsPage.value = Math.floor(contentsAnchor.value / size) })
watch(chooserOpen, (open) => { if (open) settingsOpen.value = false })
watch(settingsOpen, (open) => { if (open) chooserOpen.value = false })
watch(mode, (value) => {
  settingsOpen.value = false
  if (value === 'cover') coverMonth.value = new Date().getMonth()
})

function remember(page: number, offset: number): void {
  bookmark.value = { chapter: chapter.value.id, page, offset }
  safeStorage.set(readingBookmarkKey(book.value.id), JSON.stringify(bookmark.value))
}
function openChapter(index: number, from: 'start' | 'end' | 'bookmark' = 'start'): void {
  if (index < 0 || index >= book.value.chapters.length) return
  chapterIndex.value = index
  startAtEnd.value = from === 'end'
  initialPage.value = from === 'bookmark' ? bookmark.value?.page ?? 0 : 0
  initialOffset.value = from === 'bookmark' ? bookmark.value?.offset : undefined
  readerRevision.value++
  mode.value = 'reading'
  chooserOpen.value = false
  void nextTick(() => shell.value?.querySelector<HTMLElement>('.book-stage')?.focus({ preventScroll: true }))
}
function resume(): void {
  const index = book.value.chapters.findIndex((item) => item.id === bookmark.value?.chapter)
  openChapter(Math.max(0, index), 'bookmark')
}
function openMonth(): void {
  if (book.value.id !== 'twelve-windows') return
  coverMonth.value = new Date().getMonth()
  openChapter(coverMonth.value)
}
function showContents(): void {
  if (mode.value !== 'contents') {
    contentsAnchor.value = Math.max(0, book.value.chapters.findIndex((item) => item.id === currentChapterId.value))
    contentsPage.value = Math.floor(contentsAnchor.value / contentsSize.value)
  }
  mode.value = 'contents'
  chooserOpen.value = false
  void nextTick(() => shell.value?.querySelector<HTMLElement>('.book-stage')?.focus({ preventScroll: true }))
}
function turnContents(delta: number): void {
  const page = contentsPage.value + delta
  if (page < 0 || page * contentsSize.value >= book.value.chapters.length) return
  contentsPage.value = page
  contentsAnchor.value = page * contentsSize.value
}
function closeChooser(): void {
  chooserOpen.value = false
  void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('.change-book')?.focus({ preventScroll: true }))
}
function chooseShelfBook(id: ShelfBookId): void {
  if (!getShelfBook(id)) return
  if (id === book.value.id) { closeChooser(); return }
  emit('choose', id)
}
function keydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (settingsOpen.value) settingsOpen.value = false
    else if (chooserOpen.value) closeChooser()
    else emit('close')
    return
  }
  if (event.key !== 'Tab') return
  const elements = [...(shell.value?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') ?? [])].filter((element) => element.getClientRects().length > 0)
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
  if (background) { previousInert = background.inert; background.inert = true }
  window.addEventListener('keydown', keydown)
  closeButton.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => { window.removeEventListener('keydown', keydown); observer?.disconnect() })
onUnmounted(() => {
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="journal-shade" @click.self="emit('close')">
      <section ref="shell" class="journal reading-volume" :class="[`reading-${book.kind}`, { 'is-open': mode !== 'cover' }]" :style="{ '--book-accent': book.color }" role="dialog" aria-modal="true" :aria-label="`阅读《${book.title}》`" :data-reading-book="book.id" data-private-surface>
        <header class="journal-top">
          <div class="journal-heading"><span class="journal-mark" aria-hidden="true">T &amp; L</span><h2>{{ book.title }}</h2></div>
          <div class="journal-tools">
            <button v-if="mode !== 'cover'" class="j-icon" type="button" title="回到封面" aria-label="回到封面" @click="mode = 'cover'"><svg viewBox="0 0 24 24"><path :d="paths.book" /></svg></button>
            <button class="j-text change-book" type="button" :aria-expanded="chooserOpen" @click="chooserOpen = !chooserOpen">换一本</button>
            <button ref="closeButton" class="j-icon" type="button" title="合上书架" aria-label="合上书架" @click="emit('close')"><svg viewBox="0 0 24 24"><path :d="paths.close" /></svg></button>
          </div>
        </header>
        <NestShelfPicker v-if="chooserOpen" :selected="book.id" @choose="chooseShelfBook" />
        <div v-if="mode === 'cover'" class="cover-stage">
          <div class="book-cover reading-cover">
            <div class="cover-imprint">{{ book.kind === 'story' ? 'GOOD NIGHT' : book.kind === 'essay' ? 'A WINDOW FOR EVERY MONTH' : 'SEASONS & WORDS' }}</div>
            <NestBookCoverArt :kind="book.kind" :title="book.title" :subtitle="book.subtitle" />
            <div class="cover-actions">
              <p v-if="bookmarkedChapter" class="cover-bookmark">上次读到 · {{ bookmarkedChapter.title }}</p>
              <button v-if="bookmark" class="cover-open cover-resume" type="button" @click="resume">接着读<svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button>
              <button v-if="monthChapter" class="cover-open cover-month" :class="{ 'cover-month-secondary': bookmark }" type="button" data-reading-month @click="openMonth"><span>读本月 · {{ monthChapter.title }}</span><svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button>
              <button class="cover-open" :class="{ 'cover-contents-link': bookmark || monthChapter }" type="button" @click="showContents">{{ bookmark || monthChapter ? '查看目录' : '翻开书本' }}<svg v-if="!bookmark && !monthChapter" viewBox="0 0 24 24"><path :d="paths.next" /></svg></button>
            </div>
            <span class="cover-foot">OUR LITTLE HOME · 原创藏书</span>
          </div>
        </div>
        <template v-else>
          <nav class="book-toolbar reading-toolbar" aria-label="阅读工具"><button class="j-text" type="button" :aria-pressed="mode === 'contents'" @click="showContents"><svg viewBox="0 0 24 24"><path :d="paths.contents" /></svg>目录</button><span class="toolbar-author">{{ mode === 'reading' ? `${chapterIndex + 1} / ${book.chapters.length}` : `${book.chapters.length} ${book.kind === 'story' ? '章' : '篇'}` }}</span><button v-if="bookmark && mode === 'contents'" class="j-text" type="button" @click="resume">接着读</button><NestReadingSettings v-model="readingPreferences" v-model:open="settingsOpen" /></nav>
          <main class="book-stage reading-stage" tabindex="-1">
            <div v-if="mode === 'contents'" class="contents-spread open-leaves">
              <div class="dedication-leaf paper-leaf"><span class="leaf-running">OUR LITTLE HOME</span><div class="dedication"><span class="volume-number">{{ collectionLabel }}</span><h3>{{ book.title }}</h3><p>{{ book.subtitle }}</p><span class="dedication-signature">给愿意慢慢读下去的你</span></div><span class="leaf-number">扉页</span></div>
              <section ref="contentsLeaf" class="contents-leaf paper-leaf reading-contents" aria-label="书页目录">
                <span class="leaf-running">{{ book.title }}</span><h3 class="contents-heading">目录</h3>
                <ol class="entry-list" :start="contentsPage * contentsSize + 1"><li v-for="(item, index) in contents" :key="item.id"><button type="button" :data-reading-chapter="item.id" :aria-current="item.id === currentChapterId ? 'page' : undefined" @click="openChapter(contentsPage * contentsSize + index)"><strong>{{ item.title }}</strong><span class="toc-dots" aria-hidden="true"></span><small>第 {{ contentsPage * contentsSize + index + 1 }} {{ book.kind === 'story' ? '章' : '篇' }}<span v-if="item.id === currentChapterId"> · {{ readerRevision > 0 ? '正在读' : '上次读到' }}</span></small></button></li></ol>
                <footer class="contents-footer"><button class="j-icon" type="button" title="上一页目录" aria-label="上一页目录" :disabled="contentsPage === 0" @click="turnContents(-1)"><svg viewBox="0 0 24 24"><path :d="paths.previous" /></svg></button><span class="leaf-number">目录 · {{ contentsPage + 1 }}</span><button class="j-icon" type="button" title="下一页目录" aria-label="下一页目录" :disabled="(contentsPage + 1) * contentsSize >= book.chapters.length" @click="turnContents(1)"><svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button></footer>
              </section>
            </div>
            <NestBookReader v-else :key="`${book.id}:${chapter.id}:${readerRevision}`" :entry="entry" :book-title="book.title" author-label="小窝原创藏书" :mood-label="collectionLabel" :can-edit="false" :busy="false" :suspended="chooserOpen || settingsOpen" :has-previous-entry="chapterIndex > 0" :has-next-entry="chapterIndex < book.chapters.length - 1" :initial-page="initialPage" :initial-offset="initialOffset" :preferences="readingPreferences" :start-at-end="startAtEnd" :poetry="book.kind === 'poetry'" continuous :previous-entry-text="book.kind === 'story' ? '上一章' : '上一篇'" :next-entry-text="book.kind === 'story' ? '下一章' : '下一篇'" @previous-entry="openChapter(chapterIndex - 1, 'end')" @next-entry="openChapter(chapterIndex + 1)" @position="remember" />
          </main>
        </template>
      </section>
    </div>
  </Teleport>
</template>

<style scoped src="./NestJournal.css"></style>
<style scoped>
.reading-cover { --cover-color: color-mix(in srgb, var(--book-accent) 46%, #23382d); }
.reading-cover .cover-imprint { align-self: flex-start; padding: 0; border: 0; color: var(--cover-muted, #d2d5c7); font: 9px/1.5 Georgia, serif; letter-spacing: .16em; }
.reading-cover .cover-foot { color: var(--cover-muted, #d2d5c7); font-size: 8px; letter-spacing: .12em; }
.reading-stage { background: color-mix(in srgb, var(--book-accent) 46%, #23382d); }
.cover-actions { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; flex-shrink: 0; }
.cover-bookmark { margin: 0; max-width: 100%; color: var(--cover-muted, #d2d5c7); font: 11px/1.7 'Noto Serif SC', 'Songti SC', SimSun, serif; text-align: center; overflow-wrap: anywhere; text-wrap: pretty; }
.cover-month { gap: 8px; max-width: 100%; text-align: left; line-height: 1.6; font-size: 12px !important; }
.cover-month > span { min-width: 0; overflow-wrap: anywhere; }
.cover-month-secondary { padding-block: 5px; color: var(--cover-muted, #d2d5c7); font-size: 11px !important; }
.cover-contents-link { min-height: 32px; padding: 5px 9px; border: 0; border-radius: 2px; background: transparent; box-shadow: none; color: var(--cover-muted, #d2d5c7); font-size: 11px !important; text-decoration: underline; text-decoration-color: currentColor; text-underline-offset: 5px; }
.reading-toolbar { gap: 4px; }
.reading-toolbar .toolbar-author { margin-right: auto; white-space: nowrap; }
.reading-contents { overflow: hidden; }.reading-contents .entry-list { flex: 1; min-height: 0; }.reading-contents .entry-list button { min-height: 65px; }.reading-contents .entry-list small { grid-column: 1 / -1; }
@media (min-height: 651px) {
  .reading-essay .reading-cover { gap: 10px; padding-block: 26px 18px; }
}
@media (max-height: 539px) { .reading-contents { padding-top: 10px; }.reading-contents .leaf-running { min-height: 20px; }.reading-contents .contents-heading { margin: 0 0 7px; font-size: 20px; }.reading-contents .entry-list button { min-height: 54px; }.reading-contents .contents-footer { padding-top: 3px; } }
@media (max-height: 539px) and (min-width: 600px) {
  .reading-cover .cover-actions { grid-column: 2; grid-row: 1; min-width: 0; align-self: end; gap: 4px; }
  .reading-cover .cover-foot { grid-column: 2; grid-row: 2; align-self: start; line-height: 1.7; }
  .cover-actions .cover-open { min-height: 36px; padding-block: 8px; }
  .cover-bookmark { font-size: 10px; }
}
@media (max-width: 599px) and (min-height: 540px) and (max-height: 650px) {
  .reading-cover { gap: 10px; padding-block: 22px 18px; }
  .reading-essay .reading-cover { gap: 8px; padding-block: 18px 14px; }
  .reading-cover .cover-imprint { padding-block: 3px; }
  .cover-actions { gap: 3px; }
  .cover-actions .cover-open { min-height: 36px; padding-block: 8px; }
}
</style>
