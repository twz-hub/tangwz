<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { SHELF_BOOKS, type ShelfBookId } from '@/nest/bookshelf-catalog'
import NestBookCoverArt from './NestBookCoverArt.vue'
import type { JournalBook } from '@/lib/nest-journal'

const props = defineProps<{ selected: ShelfBookId; busy?: boolean }>()
const emit = defineEmits<{ choose: [id: ShelfBookId] }>()
const picker = ref<HTMLElement | null>(null)
const filters = [
  { id: 'all', label: '全部' }, { id: 'record', label: '记录' },
  { id: 'poetry', label: '诗笺' }, { id: 'essay', label: '四季' },
] as const
const filter = ref<typeof filters[number]['id']>('all')
const visibleBooks = computed(() => SHELF_BOOKS.filter((book) => filter.value === 'all'
  || filter.value === 'record' && (book.kind === 'record' || book.kind === 'journal')
  || book.kind === filter.value))
const randomBooks = computed(() => visibleBooks.value.filter((book) => book.kind !== 'journal' && book.kind !== 'record' && book.id !== props.selected))

function chooseBook(id: ShelfBookId): void {
  if (!props.busy && visibleBooks.value.some((book) => book.id === id)) emit('choose', id)
}
function chooseRandomBook(): void {
  if (props.busy || !randomBooks.value.length) return
  const book = randomBooks.value[Math.floor(Math.random() * randomBooks.value.length)]
  if (book) chooseBook(book.id)
}

function revealCurrentBook(): void {
  const container = picker.value
  const current = container?.querySelector<HTMLElement>('[data-shelf-book][aria-pressed="true"]')
  if (!container || !current) return
  const heading = container.querySelector<HTMLElement>('.picker-heading')
  const bounds = container.getBoundingClientRect()
  const visibleTop = Math.max(bounds.top + 18, (heading?.getBoundingClientRect().bottom ?? bounds.top) + 14)
  const bookBounds = current.getBoundingClientRect()
  if (bookBounds.top < visibleTop || bookBounds.bottom > bounds.bottom - 18) {
    const target = container.scrollTop + bookBounds.top - visibleTop
    container.scrollTop = Math.max(0, Math.min(container.scrollHeight - container.clientHeight, target))
  }
}

onMounted(revealCurrentBook)
watch(() => props.selected, revealCurrentBook, { flush: 'post' })
watch(filter, () => {
  if (picker.value) picker.value.scrollTop = 0
  revealCurrentBook()
}, { flush: 'post' })
</script>

<template>
  <nav ref="picker" class="shelf-picker" aria-label="书本">
    <div class="picker-heading">
      <div class="picker-heading-title"><span>书架藏书</span><small aria-live="polite">{{ visibleBooks.length }} 本 · 慢慢读</small></div>
      <div class="picker-controls">
        <div class="picker-filters" role="group" aria-label="藏书分类"><button v-for="item in filters" :key="item.id" type="button" :data-shelf-filter="item.id" :aria-pressed="filter === item.id" :disabled="busy" @click="filter = item.id">{{ item.label }}</button></div>
        <button class="picker-random" data-shelf-random type="button" :disabled="busy || !randomBooks.length" :title="!randomBooks.length ? '当前分类没有其他原创读物了' : '从当前分类中挑选另一本原创读物'" @click="chooseRandomBook">随手抽一本<span aria-hidden="true">↗</span></button>
      </div>
    </div>
    <div class="picker-books">
      <button v-for="item in visibleBooks" :key="item.id" type="button" :style="{ '--spine-color': item.color }" :aria-label="item.title" :aria-pressed="selected === item.id" :disabled="busy" :data-shelf-book="item.id" @click="chooseBook(item.id)">
        <span v-if="selected === item.id" class="picker-current" aria-hidden="true">当前</span>
        <NestBookCoverArt :kind="item.kind === 'journal' ? item.id as JournalBook : item.kind" :title="item.title" compact />
      </button>
    </div>
  </nav>
</template>

<style scoped>
.shelf-picker { position: absolute; right: 4px; top: 52px; z-index: 12; width: min(680px, calc(100vw - 48px)); max-height: min(76dvh, 620px); overflow: auto; overscroll-behavior: contain; padding: 22px; border: 1px solid #cdd5c62b; border-radius: 8px; background: #202a25; box-shadow: 0 18px 60px #08130d66; scrollbar-width: thin; scrollbar-color: #728477 #202a25; }
.picker-heading { position: sticky; top: -22px; z-index: 1; margin: -22px -22px 18px; padding: 22px 22px 10px; background: #202a25; box-shadow: 0 6px 8px #202a25; color: #e7e8dc; font: 13px/1.5 'Noto Serif SC', 'Songti SC', SimSun, serif; }
.picker-heading-title, .picker-controls { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.picker-heading small { color: #aab9aa; font-size: 10px; }
.picker-controls { flex-wrap: wrap; gap: 3px 10px; margin-top: 10px; }
.picker-filters { display: flex; align-items: center; gap: 3px; }
.picker-filters button, .picker-random { min-height: 40px; padding: 7px 10px; border: 0; border-radius: 3px; background: transparent; color: #bfccbe; font: 11px/1.4 'Noto Serif SC', 'Songti SC', SimSun, serif; cursor: pointer; }
.picker-filters button[aria-pressed=true] { color: #f3e7c9; background: #d3dcc41b; }
.picker-random { display: inline-flex; align-items: center; gap: 8px; padding-inline: 5px; color: #e4d5b0; }
.picker-filters button:hover:not(:disabled), .picker-random:hover:not(:disabled) { background: #d3dcc41b; }
.picker-controls button:focus-visible { outline: 2px solid #c3e1cb; outline-offset: 2px; }
.picker-controls button:disabled { opacity: .4; cursor: default; }
.picker-books { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 17px 14px; }
.picker-books button { --cover-ink: #f4eddf; --cover-muted: #d9ded0; position: relative; display: flex; min-width: 0; min-height: 170px; padding: 16px 11px 13px 17px; border: 1px solid #f3ebd71f; border-radius: 2px 5px 5px 2px; color: var(--cover-ink); background: linear-gradient(90deg, #0000001f, #00000008 5px, #ffffff0d 6px, transparent 9px), repeating-linear-gradient(0deg, #ffffff03 0 1px, transparent 1px 3px), color-mix(in srgb, var(--spine-color) 54%, #253b30); box-shadow: 2px 2px 0 #dad7c1, 4px 5px 12px #07170e33; cursor: pointer; transition: transform .18s ease, box-shadow .18s ease; }
.picker-books button:hover:not(:disabled) { transform: translateY(-3px); box-shadow: 2px 3px 0 #dad7c1, 4px 9px 17px #07170e55; }
.picker-books button[aria-pressed=true] { outline: 1px solid #e4d7ae; outline-offset: 4px; }
.picker-books button:focus-visible { outline: 2px solid #c3e1cb; outline-offset: 4px; }
.picker-books button:disabled { cursor: default; opacity: .4; }
.picker-current { position: absolute; top: 0; right: 8px; padding: 3px 5px 4px; border-radius: 0 0 2px 2px; background: #eadfbf; color: #3e5145; font: 9px/1.2 'Songti SC', SimSun, serif; }
@media (max-width: 759px) {
  .shelf-picker { top: 45px; right: 0; width: min(430px, calc(100vw - 24px)); max-height: calc(100dvh - 92px); padding: 18px; }
  .picker-heading { top: -18px; margin: -18px -18px 16px; padding: 18px 18px 10px; }
  .picker-books { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 15px 12px; }
  .picker-books button { min-height: 158px; padding: 14px 10px 11px 15px; }
}
@media (max-width: 420px) {
  .picker-heading-title { gap: 6px; }
  .picker-controls { gap: 0; }
  .picker-filters { gap: 0; }
  .picker-filters button { padding-inline: 8px; }
  .picker-random { gap: 3px; padding-inline: 3px; font-size: 10px; }
  .picker-books { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 17px 16px; }
  .picker-books button { min-height: 165px; padding: 16px 13px 12px 18px; }
}
@media (max-height: 539px) { .shelf-picker { max-height: calc(100dvh - 84px); }.picker-books button { min-height: 150px; } }
@media (prefers-reduced-motion: reduce) { .picker-books button { transition: none; } }
</style>
