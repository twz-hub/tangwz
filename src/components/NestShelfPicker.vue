<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { SHELF_BOOKS, type ShelfBookId } from '@/nest/bookshelf-catalog'
import NestBookCoverArt from './NestBookCoverArt.vue'
import type { JournalBook } from '@/lib/nest-journal'

const props = defineProps<{ selected: ShelfBookId; busy?: boolean }>()
const emit = defineEmits<{ choose: [id: ShelfBookId] }>()
const picker = ref<HTMLElement | null>(null)

function revealCurrentBook(): void {
  const container = picker.value
  const current = container?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (!container || !current) return
  const heading = container.querySelector<HTMLElement>('.picker-heading')
  const topInset = (heading?.offsetHeight ?? 0) + 28
  const bounds = container.getBoundingClientRect()
  const bookBounds = current.getBoundingClientRect()
  if (bookBounds.top < bounds.top + topInset || bookBounds.bottom > bounds.bottom - 18) {
    const target = container.scrollTop + bookBounds.top - bounds.top - topInset
    container.scrollTop = Math.max(0, Math.min(container.scrollHeight - container.clientHeight, target))
  }
}

onMounted(revealCurrentBook)
watch(() => props.selected, revealCurrentBook, { flush: 'post' })
</script>

<template>
  <nav ref="picker" class="shelf-picker" aria-label="书本">
    <div class="picker-heading"><span>书架藏书</span><small>{{ SHELF_BOOKS.length }} 本 · 慢慢读</small></div>
    <div class="picker-books">
      <button v-for="item in SHELF_BOOKS" :key="item.id" type="button" :style="{ '--spine-color': item.color }" :aria-label="item.title" :aria-pressed="selected === item.id" :disabled="busy" :data-shelf-book="item.id" @click="emit('choose', item.id)">
        <span v-if="selected === item.id" class="picker-current" aria-hidden="true">当前</span>
        <NestBookCoverArt :kind="item.kind === 'journal' ? item.id as JournalBook : item.kind" :title="item.title" compact />
      </button>
    </div>
  </nav>
</template>

<style scoped>
.shelf-picker { position: absolute; right: 4px; top: 52px; z-index: 12; width: min(680px, calc(100vw - 48px)); max-height: min(76dvh, 620px); overflow: auto; overscroll-behavior: contain; padding: 22px; border: 1px solid #cdd5c62b; border-radius: 8px; background: #202a25; box-shadow: 0 18px 60px #08130d66; scrollbar-width: thin; scrollbar-color: #728477 #202a25; }
.picker-heading { position: sticky; top: -22px; z-index: 1; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: -22px -22px 18px; padding: 22px 22px 12px; background: #202a25; box-shadow: 0 6px 8px #202a25; color: #e7e8dc; font: 13px/1.5 'Noto Serif SC', 'Songti SC', SimSun, serif; }
.picker-heading small { color: #aab9aa; font-size: 10px; }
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
  .picker-books { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 17px 16px; }
  .picker-books button { min-height: 165px; padding: 16px 13px 12px 18px; }
}
@media (max-height: 539px) { .shelf-picker { max-height: calc(100dvh - 84px); }.picker-books button { min-height: 150px; } }
@media (prefers-reduced-motion: reduce) { .picker-books button { transition: none; } }
</style>
