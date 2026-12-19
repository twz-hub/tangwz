<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { type VisitorActivityLog } from '@/nest/visitor-activity'
import {
  VISITOR_ACTIVITY_ALBUM_FILTERS,
  isVisitorActivityAlbumFilter,
  visitorActivityAlbumItems,
  visitorActivityAlbumMove,
  visitorActivityAlbumNavigation,
  visitorActivityAlbumSelection,
  visitorActivityAlbumStatus,
  visitorActivityAlbumSummary,
  type VisitorActivityAlbumFilter,
} from '@/nest/visitor-activity-album'

const props = withDefaults(defineProps<{ log: VisitorActivityLog; visible?: boolean }>(), { visible: true })
const emit = defineEmits<{ close: [] }>()
const id = useId()
const open = ref(props.visible)
const filter = ref<VisitorActivityAlbumFilter>('all')
const selectedId = ref<number | null>(null)
const epoch = ref(0)
const composing = ref(false)
const status = ref('')
let active = true
let hidden = false

const entries = computed(() => props.log.entries)
const visibleItems = computed(() => visitorActivityAlbumItems(entries.value, filter.value))
const summary = computed(() => visitorActivityAlbumSummary(entries.value, filter.value))
const selected = computed(() => visitorActivityAlbumSelection(visibleItems.value, selectedId.value))
const navigation = computed(() => visitorActivityAlbumNavigation(visibleItems.value, selectedId.value))
const available = computed(() => active && open.value && props.visible && !hidden
  && (typeof document === 'undefined' || !document.hidden))
const summaryText = computed(() => visitorActivityAlbumStatus(summary.value))

function accepts(
  event: MouseEvent | undefined,
  source: readonly unknown[],
  expectedFilter: VisitorActivityAlbumFilter,
  expectedEpoch: number,
  expectedSelection?: number | null,
): boolean {
  return active && available.value && !composing.value && !document.hidden
    && event?.type === 'click' && event.isTrusted === true && !event.defaultPrevented
    && source === props.log.entries && source === entries.value
    && expectedFilter === filter.value && expectedEpoch === epoch.value
    && (expectedSelection === undefined || expectedSelection === selectedId.value)
}

function resetAlbum(message = ''): void {
  epoch.value++
  filter.value = 'all'
  selectedId.value = null
  composing.value = false
  status.value = message
}

function filterClick(next: VisitorActivityAlbumFilter) {
  const source = entries.value
  const previous = filter.value
  const version = epoch.value
  return (event: MouseEvent): void => {
    if (!accepts(event, source, previous, version) || !isVisitorActivityAlbumFilter(next)) return
    if (next === filter.value) return
    filter.value = next
    selectedId.value = null
    epoch.value++
    status.value = `${VISITOR_ACTIVITY_ALBUM_FILTERS.find(option => option.value === next)?.label ?? '贴纸'}已选；筛选只改变展示，不改变本次访问记录。`
  }
}

const filterHandlers = computed(() => {
  void epoch.value
  return Object.fromEntries(VISITOR_ACTIVITY_ALBUM_FILTERS.map(option => [option.value, filterClick(option.value)])) as Record<VisitorActivityAlbumFilter, (event: MouseEvent) => void>
})

const stickerHandlers = computed(() => {
  void epoch.value
  const source = entries.value
  const currentFilter = filter.value
  const version = epoch.value
  return Object.fromEntries(visibleItems.value.map(item => [item.id, (event: MouseEvent): void => {
    if (!accepts(event, source, currentFilter, version)) return
    selectedId.value = item.id
    epoch.value++
    status.value = `已选第 ${item.position} 张，${item.label}。这里只浏览既有贴纸，不新增记录。`
  }])) as Record<number, (event: MouseEvent) => void>
})

function moveClick(direction: -1 | 1) {
  const source = entries.value
  const currentFilter = filter.value
  const currentSelection = selectedId.value
  const version = epoch.value
  return (event: MouseEvent): void => {
    if (!accepts(event, source, currentFilter, version, currentSelection)) return
    const nextId = visitorActivityAlbumMove(visibleItems.value, currentSelection, direction)
    if (nextId === null) return
    const next = visibleItems.value.find(item => item.id === nextId)
    if (!next) return
    selectedId.value = next.id
    epoch.value++
    status.value = `已浏览第 ${next.position} 张，共 ${visibleItems.value.length} 张。浏览不会新增贴纸。`
  }
}

const movePrevious = computed(() => moveClick(-1))
const moveNext = computed(() => moveClick(1))

function dismissClick() {
  const source = entries.value
  const currentFilter = filter.value
  const currentSelection = selectedId.value
  const version = epoch.value
  return (event: MouseEvent): void => {
    if (!accepts(event, source, currentFilter, version, currentSelection)) return
    selectedId.value = null
    epoch.value++
    status.value = '贴纸详情已收起；访问记录仍保留在本页。'
  }
}

const dismissHandler = computed(() => dismissClick())

function clear(event?: MouseEvent): void {
  if (!active || hidden || !open.value || !props.visible || document.hidden) return
  if (event && (event.type !== 'click' || event.isTrusted !== true || event.defaultPrevented)) return
  props.log.clear()
  resetAlbum('本次访问的贴纸已清空。')
}

function clearAndClose(event?: MouseEvent): void {
  if (!active) return
  if (event && (event.type !== 'click' || event.isTrusted !== true || event.defaultPrevented)) return
  props.log.clear()
  open.value = false
  resetAlbum('本次访问的贴纸已清空并关闭。')
  emit('close')
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (event.isComposing || event.keyCode === 229 || composing.value) {
    if (event.key === 'Escape') event.preventDefault()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    clearAndClose()
  }
}

function visibilityChanged(): void {
  hidden = document.hidden
  if (hidden) clearAndClose()
}

watch(() => props.visible, value => {
  if (!active) return
  if (!value) {
    props.log.clear()
    open.value = false
    resetAlbum('面板收起，本次访问贴纸已清空。')
  } else if (!hidden && !document.hidden) {
    open.value = true
    resetAlbum()
  }
}, { flush: 'sync' })

watch(() => props.log, () => resetAlbum(), { flush: 'sync' })
watch(() => props.log.entries, () => {
  selectedId.value = null
  epoch.value++
  status.value = ''
}, { flush: 'sync' })

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})

onBeforeUnmount(() => {
  active = false
  epoch.value++
  selectedId.value = null
  filter.value = 'all'
  status.value = ''
  document.removeEventListener('visibilitychange', visibilityChanged)
  props.log.dispose()
  open.value = false
})
</script>

<template>
  <section v-if="open" class="visitor-activity" data-private-surface :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-privacy ${id}-summary`" @keydown="keydown"
    @compositionstart="composing = true" @compositionend="composing = false">
    <header class="heading">
      <div>
        <h2 :id="`${id}-title`">本次访问的足迹贴纸</h2>
        <p :id="`${id}-privacy`" class="privacy">这里只显示场景或你明确确认的毛线推箱回放纪念固定类别，不收集文字，不触发猫咪反应，也不会保存、上传或通知站主。贴纸只在本次访问内存，关闭贴纸册、菜单、后台或离页会清空；浏览贴纸册不会记账。</p>
      </div>
      <button type="button" class="close" aria-label="关闭并清空本页足迹" @click="clearAndClose($event)">关闭</button>
    </header>

    <p :id="`${id}-summary`" class="count" role="status" aria-live="polite" aria-atomic="true">
      {{ summaryText }}
    </p>

    <nav v-if="summary.total" class="filters" aria-label="按贴纸类别筛选">
      <button v-for="option in VISITOR_ACTIVITY_ALBUM_FILTERS" :key="option.value" type="button"
        :aria-pressed="filter === option.value" :aria-label="`${option.label}，${option.value === 'all' ? summary.total : summary.counts[option.value]} 张`"
        :onClick="filterHandlers[option.value]">
        <span>{{ option.label }}</span>
        <span class="filter-count">{{ option.value === 'all' ? summary.total : summary.counts[option.value] }}</span>
      </button>
    </nav>

    <p v-if="!summary.total" class="empty">还没有贴纸。完成小窝中的固定互动后，会在这里显示类别。</p>
    <p v-else-if="!visibleItems.length" class="empty">这个类别还没有贴纸；其他类别仍可从上方筛选查看。</p>
    <ol v-else class="album-grid" aria-label="本次访问获得的足迹贴纸">
      <li v-for="item in visibleItems" :key="item.id">
        <button type="button" class="sticker" :aria-pressed="selected?.id === item.id"
          :aria-controls="selected ? `${id}-detail` : undefined"
          :aria-label="`第 ${item.position} 张 · ${item.label} · ${item.title}`"
          :onClick="stickerHandlers[item.id]">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path :d="item.path" class="sticker-outline" />
            <path :d="item.mark" class="sticker-mark" />
          </svg>
          <span class="sticker-label">{{ item.label }}</span>
          <span class="sticker-title">{{ item.title }}</span>
        </button>
      </li>
    </ol>

    <section v-if="selected" :id="`${id}-detail`" class="detail" role="region" :aria-labelledby="`${id}-detail-title`" :aria-describedby="`${id}-detail-copy`">
      <div class="detail-art" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          <path :d="selected.path" class="sticker-outline" />
          <path :d="selected.mark" class="sticker-mark" />
        </svg>
      </div>
      <div class="detail-copy">
        <h3 :id="`${id}-detail-title`">{{ selected.title }} · {{ selected.label }}</h3>
        <p :id="`${id}-detail-copy`">{{ selected.caption }}</p>
        <p class="position">第 {{ navigation.index + 1 }} / {{ navigation.count }} 张 · 顺序仅按本页记录排列，不代表时间或完成程度。</p>
        <div class="detail-actions" role="group" aria-label="浏览贴纸详情">
          <button type="button" :disabled="!navigation.canPrevious" @click="movePrevious($event)">上一张</button>
          <button type="button" :disabled="!navigation.canNext" @click="moveNext($event)">下一张</button>
          <button type="button" :onClick="dismissHandler">收起详情</button>
        </div>
      </div>
    </section>

    <p v-if="status" class="action-status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
    <button v-if="summary.total" type="button" class="clear" @click="clear($event)">清空本页贴纸</button>
  </section>
</template>

<style scoped>
.visitor-activity { min-width: 0; color: #f5f5ed; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.heading { display: flex; align-items: flex-start; gap: 10px; }
h2, h3 { margin: 0; font-size: 1rem; }
h3 { font-size: 15px; }
p { margin: 8px 0; }
.privacy, .count, .empty, .position { color: #d3e0d8; }
.close { margin-left: auto; flex: 0 0 auto; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.filters button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px; }
.filter-count { min-width: 1.5em; font-variant-numeric: tabular-nums; }
.album-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; margin: 12px 0; padding: 0; list-style: none; }
.album-grid li { min-width: 0; }
button { box-sizing: border-box; min-width: 44px; min-height: 44px; max-width: 100%; padding: 7px 10px; border: 1px solid #ffffff50; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { opacity: .55; cursor: default; }
.sticker { display: grid; justify-items: center; align-content: center; gap: 3px; width: 100%; min-height: 120px; text-align: center; }
.sticker[aria-pressed="true"] { border-style: solid; border-color: #fff; box-shadow: inset 0 0 0 1px #ffffff80; }
.sticker svg { width: 42px; height: 42px; }
.sticker-outline { fill: none; stroke: currentColor; stroke-width: 1.45; stroke-linecap: round; stroke-linejoin: round; }
.sticker-mark { fill: currentColor; stroke: currentColor; stroke-width: .7; stroke-linecap: round; stroke-linejoin: round; }
.sticker-label { font-weight: 650; }
.sticker-title { color: #d3e0d8; font-size: 12px; }
.detail { display: grid; grid-template-columns: 76px minmax(0, 1fr); align-items: center; gap: 12px; margin: 12px 0; padding: 12px; border: 1px solid #ffffff50; border-radius: 10px; }
.detail-art { display: grid; place-items: center; width: 72px; height: 72px; border: 1px dashed #ffffff80; border-radius: 50%; }
.detail-art svg { width: 52px; height: 52px; }
.detail-copy { min-width: 0; }
.detail-actions { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 8px; }
.detail-actions button { min-height: 44px; }
.clear { margin-top: 4px; }
.action-status { color: #fff; }
@media (max-width: 420px) {
  .album-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .detail { grid-template-columns: 56px minmax(0, 1fr); gap: 8px; padding: 9px; }
  .detail-art { width: 52px; height: 52px; }
  .detail-art svg { width: 38px; height: 38px; }
}
@media (forced-colors: active) {
  .visitor-activity, .privacy, .count, .empty, .position, .sticker-title { color: CanvasText; }
  button, .detail { border-color: ButtonText; }
  .sticker[aria-pressed="true"] { outline: 2px solid Highlight; }
}
</style>
