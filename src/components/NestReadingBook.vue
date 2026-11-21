<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import NestBookReader from './NestBookReader.vue'
import NestShelfPicker from './NestShelfPicker.vue'
import { getReadingBook, parseReadingBookmark, readingBookmarkKey } from '@/lib/nest-reading-library'
import { safeStorage } from '@/utils'
import type { ReadingBookId, ShelfBookId } from '@/nest/bookshelf-catalog'

const props = defineProps<{ bookId: ReadingBookId }>()
const emit = defineEmits<{ close: []; choose: [id: ShelfBookId] }>()
const book = computed(() => getReadingBook(props.bookId)!)
const mode = ref<'cover' | 'contents' | 'reading'>('cover')
const chooserOpen = ref(false)
const shell = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
const contentsLeaf = ref<HTMLElement>()
const contentsHeight = ref(600)
const contentsPage = ref(0)
const chapterIndex = ref(0)
const initialPage = ref(0)
const startAtEnd = ref(false)
const readerRevision = ref(0)
const bookmark = ref(parseReadingBookmark(book.value, safeStorage.get(readingBookmarkKey(props.bookId))))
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
watch(contentsSize, () => { contentsPage.value = 0 })

function remember(page: number): void {
  bookmark.value = { chapter: chapter.value.id, page }
  safeStorage.set(readingBookmarkKey(book.value.id), JSON.stringify(bookmark.value))
}
function openChapter(index: number, from: 'start' | 'end' | 'bookmark' = 'start'): void {
  if (index < 0 || index >= book.value.chapters.length) return
  chapterIndex.value = index
  startAtEnd.value = from === 'end'
  initialPage.value = from === 'bookmark' ? bookmark.value?.page ?? 0 : 0
  readerRevision.value++
  mode.value = 'reading'
  chooserOpen.value = false
  void nextTick(() => shell.value?.querySelector<HTMLElement>('.book-stage')?.focus({ preventScroll: true }))
}
function resume(): void {
  const index = book.value.chapters.findIndex((item) => item.id === bookmark.value?.chapter)
  openChapter(Math.max(0, index), 'bookmark')
}
function showContents(): void {
  mode.value = 'contents'
  chooserOpen.value = false
  void nextTick(() => shell.value?.querySelector<HTMLElement>('.book-stage')?.focus({ preventScroll: true }))
}
function keydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (chooserOpen.value) chooserOpen.value = false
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
      <section ref="shell" class="journal reading-volume" :class="{ 'is-open': mode !== 'cover' }" :style="{ '--book-accent': book.color }" role="dialog" aria-modal="true" :aria-label="`阅读《${book.title}》`" :data-reading-book="book.id" data-private-surface>
        <header class="journal-top">
          <div class="journal-heading"><span class="journal-mark" aria-hidden="true">T &amp; L</span><h2>{{ book.title }}</h2></div>
          <div class="journal-tools">
            <button v-if="mode !== 'cover'" class="j-icon" type="button" title="回到封面" aria-label="回到封面" @click="mode = 'cover'"><svg viewBox="0 0 24 24"><path :d="paths.book" /></svg></button>
            <button class="j-text change-book" type="button" :aria-expanded="chooserOpen" @click="chooserOpen = !chooserOpen">换一本</button>
            <button ref="closeButton" class="j-icon" type="button" title="合上书架" aria-label="合上书架" @click="emit('close')"><svg viewBox="0 0 24 24"><path :d="paths.close" /></svg></button>
          </div>
        </header>
        <NestShelfPicker v-if="chooserOpen" :selected="book.id" @choose="emit('choose', $event)" />
        <div v-if="mode === 'cover'" class="cover-stage">
          <div class="book-cover reading-cover">
            <div class="cover-imprint">{{ book.kind === 'story' ? 'GOOD NIGHT' : 'SEASONS & WORDS' }}</div>
            <div class="cover-title"><span class="cover-volume">{{ book.kind === 'story' ? '睡前故事' : '四季诗笺' }}</span><h3>{{ book.title }}</h3><div class="cover-rule" aria-hidden="true"></div><p>{{ book.subtitle }}</p></div>
            <button class="cover-open" type="button" @click="showContents">翻开书本<svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button>
            <span class="cover-foot">OUR LITTLE HOME · 原创藏书</span>
          </div>
        </div>
        <template v-else>
          <nav class="book-toolbar" aria-label="阅读工具"><button class="j-text" type="button" :aria-pressed="mode === 'contents'" @click="showContents"><svg viewBox="0 0 24 24"><path :d="paths.contents" /></svg>目录</button><span class="toolbar-author">{{ book.kind === 'story' ? '睡前故事' : '四季诗笺' }} · {{ mode === 'reading' ? `${chapterIndex + 1} / ${book.chapters.length}` : `${book.chapters.length} 篇` }}</span><button v-if="bookmark" class="j-text" type="button" @click="resume">接着读</button></nav>
          <main class="book-stage reading-stage" tabindex="-1">
            <div v-if="mode === 'contents'" class="contents-spread open-leaves">
              <div class="dedication-leaf paper-leaf"><span class="leaf-running">OUR LITTLE HOME</span><div class="dedication"><span class="volume-number">{{ book.kind === 'story' ? '睡前故事' : '四季诗笺' }}</span><h3>{{ book.title }}</h3><p>{{ book.subtitle }}</p><span class="dedication-signature">给愿意慢慢读下去的你</span></div><span class="leaf-number">扉页</span></div>
              <section ref="contentsLeaf" class="contents-leaf paper-leaf reading-contents" aria-label="书页目录">
                <span class="leaf-running">{{ book.title }}</span><h3 class="contents-heading">目录</h3>
                <ol class="entry-list" :start="contentsPage * contentsSize + 1"><li v-for="(item, index) in contents" :key="item.id"><button type="button" :data-reading-chapter="item.id" @click="openChapter(contentsPage * contentsSize + index)"><strong>{{ item.title }}</strong><span class="toc-dots" aria-hidden="true"></span><small>第 {{ contentsPage * contentsSize + index + 1 }} {{ book.kind === 'story' ? '章' : '篇' }}</small></button></li></ol>
                <footer class="contents-footer"><button class="j-icon" type="button" title="上一页目录" aria-label="上一页目录" :disabled="contentsPage === 0" @click="contentsPage--"><svg viewBox="0 0 24 24"><path :d="paths.previous" /></svg></button><span class="leaf-number">目录 · {{ contentsPage + 1 }}</span><button class="j-icon" type="button" title="下一页目录" aria-label="下一页目录" :disabled="(contentsPage + 1) * contentsSize >= book.chapters.length" @click="contentsPage++"><svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button></footer>
              </section>
            </div>
            <NestBookReader v-else :key="`${book.id}:${chapter.id}:${readerRevision}`" :entry="entry" :book-title="book.title" author-label="小窝原创藏书" :mood-label="book.kind === 'story' ? '睡前故事' : '四季诗笺'" :can-edit="false" :busy="false" :suspended="chooserOpen" :has-previous-entry="chapterIndex > 0" :has-next-entry="chapterIndex < book.chapters.length - 1" :initial-page="initialPage" :start-at-end="startAtEnd" :poetry="book.kind === 'poetry'" continuous previous-entry-text="上一章" next-entry-text="下一章" @previous-entry="openChapter(chapterIndex - 1, 'end')" @next-entry="openChapter(chapterIndex + 1)" @position="remember" />
          </main>
        </template>
      </section>
    </div>
  </Teleport>
</template>

<style scoped src="./NestJournal.css"></style>
<style scoped>
.reading-cover { background: repeating-linear-gradient(6deg, #ffffff03 0 1px, transparent 1px 3px), color-mix(in srgb, var(--book-accent) 42%, #101b18); }.reading-cover .cover-imprint { font-size: 12px; letter-spacing: 0; }.reading-cover .cover-volume { font: 12px Georgia, 'Songti SC', SimSun, serif; }.reading-cover .cover-title p { line-height: 2; }
.reading-stage { background: color-mix(in srgb, var(--book-accent) 42%, #101b18); }
.reading-contents { overflow: hidden; }.reading-contents .entry-list { flex: 1; min-height: 0; }.reading-contents .entry-list button { min-height: 65px; }.reading-contents .entry-list small { grid-column: 1 / -1; }
@media (max-height: 539px) { .reading-contents { padding-top: 10px; }.reading-contents .leaf-running { min-height: 20px; }.reading-contents .contents-heading { margin: 0 0 7px; font-size: 20px; }.reading-contents .entry-list button { min-height: 54px; }.reading-contents .contents-footer { padding-top: 3px; } }
</style>
