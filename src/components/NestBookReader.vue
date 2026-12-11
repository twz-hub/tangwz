<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { JournalEntry } from '@/lib/nest-journal'
import type { ReadingPreferences } from '@/lib/nest-reading-preferences'

const props = withDefaults(defineProps<{
  entry: Pick<JournalEntry, 'title' | 'content' | 'photos' | 'entry_date'>
  bookTitle: string
  authorLabel: string
  moodLabel: string
  canEdit: boolean
  busy: boolean
  hasPreviousEntry: boolean
  hasNextEntry: boolean
  suspended?: boolean
  continuous?: boolean
  initialPage?: number
  initialOffset?: number
  preferences?: ReadingPreferences
  startAtEnd?: boolean
  poetry?: boolean
  previousEntryText?: string
  nextEntryText?: string
}>(), { suspended: false, continuous: false, initialPage: 0, startAtEnd: false, poetry: false, previousEntryText: '上一篇', nextEntryText: '下一篇' })
const emit = defineEmits<{
  photo: [index: number]
  edit: []
  remove: []
  previousEntry: []
  nextEntry: []
  contents: []
  position: [page: number, offset: number]
}>()

interface PaperPage {
  title: string
  content: string
  caption: string
  first: boolean
  contentOffset: number
  titleOffset: number
  captionOffset: number
  photoIndex?: number
  captionOnly?: boolean
  photoWidth?: number
  photoHeight?: number
}

interface TurningLeaf {
  front: PaperPage | null
  back: PaperPage | null
  frontNumber: number
  backNumber: number
  stationary: PaperPage | null
  stationaryNumber: number
  forward: boolean
  key: number
}

const reader = ref<HTMLElement>()
const pageArea = ref<HTMLElement>()
const probe = ref<HTMLElement>()
const pages = ref<PaperPage[]>([])
const pageIndex = ref(0)
const spread = ref(false)
const compact = ref(false)
const layoutError = ref(false)
const turningLeaf = ref<TurningLeaf | null>(null)
const stationaryVisible = ref(false)
const boundaryTurning = ref(false)
const revision = ref(0)
const step = computed(() => spread.value ? 2 : 1)
const interactionBlocked = computed(() => props.busy || props.suspended || turningLeaf.value !== null || boundaryTurning.value)
const readingStyle = computed(() => {
  const size = (props.poetry ? 17 : compact.value ? 14 : 16) + (props.preferences?.fontSize === 'small' ? -1 : props.preferences?.fontSize === 'large' ? 2 : 0)
  const spacing = (props.poetry ? 2.15 : compact.value ? 1.65 : spread.value ? 1.95 : 1.9) + (props.preferences?.lineHeight === 'compact' ? -.2 : props.preferences?.lineHeight === 'relaxed' ? .2 : 0)
  return { '--reader-font-size': `${size}px`, '--reader-line-height': String(spacing) }
})
const visiblePages = computed(() => {
  const current: Array<PaperPage | null> = pages.value.slice(pageIndex.value, pageIndex.value + step.value)
  while (current.length < step.value) current.push(null)
  return current
})
const position = computed(() => {
  if (layoutError.value) return '书页空间不足'
  if (!pages.value.length) return '正在排版…'
  const start = pageIndex.value + 1
  const end = Math.min(pageIndex.value + step.value, pages.value.length)
  return `第 ${start}${end > start ? `–${end}` : ''} 页，共 ${pages.value.length} 页`
})
const turnLayers = computed(() => {
  const leaf = turningLeaf.value
  if (!leaf) return []
  const layers = [{ turning: true, faces: [
    { side: 'front', paper: leaf.front, number: leaf.frontNumber },
    { side: 'back', paper: leaf.back, number: leaf.backNumber },
  ] }]
  if (spread.value && stationaryVisible.value) layers.unshift({ turning: false, faces: [{ side: 'front', paper: leaf.stationary, number: leaf.stationaryNumber }] })
  return layers
})
const paths = {
  previous: 'm14 5-7 7 7 7', next: 'm10 5 7 7-7 7',
  edit: 'm4 16 11-11 4 4L8 20H4v-4zM13 7l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
}
let observer: ResizeObserver | undefined
let frame = 0
let turnTimer: ReturnType<typeof setTimeout> | undefined
let stationaryTimer: ReturnType<typeof setTimeout> | undefined
let alive = true
let resetPosition = true
// Keep the intended position between reflows, even when a spread starts earlier.
// Only an intentional page turn replaces it with the new visible page's start.
let readingAnchor: (Pick<PaperPage, 'contentOffset' | 'titleOffset' | 'photoIndex' | 'captionOffset' | 'captionOnly'> & { inContent: boolean }) | undefined
let paginationRequest = 0
let touch: { x: number; y: number; time: number } | null = null
const photoRatios = new Map<string, number>()

function blankPage(first = false): PaperPage {
  return { first, title: '', content: '', caption: '', contentOffset: 0, titleOffset: 0, captionOffset: 0 }
}

function anchorFor(page: PaperPage): NonNullable<typeof readingAnchor> {
  return { contentOffset: page.contentOffset, titleOffset: page.titleOffset, photoIndex: page.photoIndex, captionOffset: page.captionOffset, captionOnly: page.captionOnly, inContent: !!page.content }
}

function pageForAnchor(result: PaperPage[], anchor: NonNullable<typeof readingAnchor>): number {
  let index = 0
  for (const [i, page] of result.entries()) {
    if (anchor.photoIndex !== undefined) {
      if (page.photoIndex === anchor.photoIndex && (anchor.captionOnly ? page.captionOffset <= anchor.captionOffset : !page.captionOnly)) index = i
    } else if (anchor.inContent || anchor.contentOffset > 0) {
      if (page.photoIndex === undefined && page.content && page.contentOffset <= anchor.contentOffset) index = i
    } else if (anchor.titleOffset > 0 && page.title && page.titleOffset <= anchor.titleOffset) index = i
  }
  return index
}

function reportPosition(): void {
  if (readingAnchor) emit('position', pageIndex.value, readingAnchor.contentOffset)
}

function appendElement(parent: HTMLElement, tag: string, className: string, text: string): void {
  const element = document.createElement(tag)
  for (const attribute of parent.getAttributeNames()) {
    if (attribute.startsWith('data-v-')) element.setAttribute(attribute, '')
  }
  element.className = className
  element.textContent = text
  parent.append(element)
}

function measureText(page: PaperPage, height: number): boolean {
  const element = probe.value
  if (!element) return false
  element.replaceChildren()
  if (page.first) {
    appendElement(element, 'div', 'reader-meta', '')
    const meta = element.lastElementChild as HTMLElement
    for (const label of [props.entry.entry_date, props.authorLabel, props.moodLabel].filter(Boolean)) appendElement(meta, 'span', '', label)
  }
  if (page.title) appendElement(element, 'h3', 'reader-title', page.title)
  if (page.content) appendElement(element, 'p', 'reading-content', page.content)
  if (page.caption) appendElement(element, 'p', 'reader-caption reader-caption-continuation', page.caption)
  return element.scrollHeight <= height - 2
}

// Measure the same typography as the visible leaf, including long unbroken text.
function fittingPrefix(chars: string[], offset: number, fits: (value: string) => boolean): number {
  let low = 0
  let high = chars.length - offset
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(chars.slice(offset, offset + middle).join(''))) low = middle
    else high = middle - 1
  }
  if (low > 50 && offset + low < chars.length) {
    const tail = chars.slice(offset, offset + low).join('')
    const match = /[\s，。！？；、,.!?;][^\s，。！？；、,.!?;]*$/.exec(tail)
    if (match && match.index > tail.length * .84) {
      const boundary = Array.from(tail.slice(0, match.index + 1)).length
      if (boundary > 0) return boundary
    }
  }
  return low
}

async function paginate(request = paginationRequest): Promise<void> {
  if (!reader.value || !alive) return
  const nextSpread = window.innerWidth >= 760 && window.innerHeight >= 540 && reader.value.clientWidth >= 660
  const nextCompact = reader.value.clientHeight < 260 || reader.value.clientWidth < 260
  if (spread.value !== nextSpread || compact.value !== nextCompact) {
    spread.value = nextSpread
    compact.value = nextCompact
    await nextTick()
  }
  if (!pageArea.value || !probe.value || !alive || request !== paginationRequest) return
  const width = pageArea.value.clientWidth
  const height = pageArea.value.clientHeight
  layoutError.value = width < 50 || height < 42
  if (layoutError.value) {
    pages.value = []
    probe.value.replaceChildren()
    return
  }
  probe.value.style.width = `${width}px`
  const result: PaperPage[] = []
  const title = Array.from(props.entry.title)
  const content = Array.from(props.entry.content)
  let titleOffset = 0
  let contentOffset = 0
  do {
    const page = blankPage(result.length === 0)
    page.titleOffset = titleOffset
    page.contentOffset = contentOffset
    if (page.first && !measureText(page, height)) {
      layoutError.value = true
      pages.value = []
      probe.value.replaceChildren()
      return
    }
    if (titleOffset < title.length) {
      const length = fittingPrefix(title, titleOffset, (value) => measureText({ ...page, title: value }, height))
      if (!length && page.first) {
        result.push(page)
        continue
      }
      if (!length) {
        layoutError.value = true
        pages.value = []
        probe.value.replaceChildren()
        return
      }
      page.title = title.slice(titleOffset, titleOffset + length).join('')
      titleOffset += length
    }
    if (titleOffset === title.length && contentOffset < content.length) {
      const length = fittingPrefix(content, contentOffset, (value) => measureText({ ...page, content: value }, height))
      if (length) {
        page.content = content.slice(contentOffset, contentOffset + length).join('')
        contentOffset += length
      } else if (!page.title && !page.first) {
        layoutError.value = true
        pages.value = []
        probe.value.replaceChildren()
        return
      }
    }
    result.push(page)
  } while (titleOffset < title.length || contentOffset < content.length)

  for (const [photoIndex, photo] of props.entry.photos.entries()) {
    const caption = Array.from(photo.caption)
    const photoPage: PaperPage = { ...blankPage(), photoIndex, contentOffset, titleOffset }
    const padding = Number.parseFloat(getComputedStyle(probe.value).paddingTop) || 0
    const availablePhotoHeight = height - padding - 8
    if (availablePhotoHeight < 24) {
      layoutError.value = true
      pages.value = []
      probe.value.replaceChildren()
      return
    }
    // Reserve at least half of the leaf for an uncropped photo; long notes continue.
    const captionBudget = Math.max(0, Math.min(height * .36, availablePhotoHeight - 24 - 12))
    const captionLengthOnPhoto = captionBudget > 0
      ? fittingPrefix(caption, 0, (value) => measureText({ ...blankPage(), caption: value }, captionBudget + padding + 2))
      : 0
    let captionLength = captionLengthOnPhoto
    photoPage.caption = caption.slice(0, captionLength).join('')
    measureText({ ...blankPage(), caption: photoPage.caption }, height)
    const captionHeight = photoPage.caption ? probe.value.scrollHeight - padding : 0
    const photoHeight = availablePhotoHeight - captionHeight - (photoPage.caption ? 12 : 0)
    const ratio = photoRatios.get(photo.id) ?? 4 / 3
    photoPage.photoWidth = Math.min(width, photoHeight * ratio)
    photoPage.photoHeight = photoPage.photoWidth / ratio
    result.push(photoPage)
    while (captionLength < caption.length) {
      const page = { ...blankPage(), photoIndex, captionOnly: true, contentOffset, titleOffset, captionOffset: captionLength }
      const length = fittingPrefix(caption, captionLength, (value) => measureText({ ...page, caption: value }, height))
      if (!length) {
        layoutError.value = true
        pages.value = []
        probe.value.replaceChildren()
        return
      }
      page.caption = caption.slice(captionLength, captionLength + length).join('')
      captionLength += length
      result.push(page)
    }
  }
  probe.value.replaceChildren()
  pages.value = result
  let index = resetPosition ? props.startAtEnd ? result.length - 1 : props.initialPage : 0
  if (resetPosition && !props.startAtEnd && props.initialOffset !== undefined && Number.isSafeInteger(props.initialOffset) && props.initialOffset >= 0) {
    readingAnchor = { contentOffset: Math.min(props.initialOffset, content.length), titleOffset: 0, captionOffset: 0, inContent: props.initialOffset > 0 }
  }
  if (readingAnchor) index = pageForAnchor(result, readingAnchor)
  pageIndex.value = Math.floor(Math.min(result.length - 1, Math.max(0, index)) / step.value) * step.value
  if (!readingAnchor && result[pageIndex.value]) readingAnchor = anchorFor(result[pageIndex.value]!)
  resetPosition = false
  reportPosition()
}

function queuePagination(): void {
  cancelAnimationFrame(frame)
  const request = ++paginationRequest
  frame = requestAnimationFrame(() => { void paginate(request) })
}

function cancelTurn(): void {
  clearTimeout(turnTimer)
  clearTimeout(stationaryTimer)
  boundaryTurning.value = false
  turningLeaf.value = null
  stationaryVisible.value = false
  touch = null
}

function changeEntry(delta: number): void {
  if (interactionBlocked.value || (delta < 0 ? !props.hasPreviousEntry : !props.hasNextEntry)) return
  if (delta < 0) emit('previousEntry')
  else emit('nextEntry')
}

function openPhoto(index: number): void {
  if (!interactionBlocked.value && props.entry.photos[index]) emit('photo', index)
}

function manageEntry(action: 'edit' | 'remove'): void {
  if (interactionBlocked.value || !props.canEdit) return
  if (action === 'edit') emit('edit')
  else emit('remove')
}

function turn(delta: number): void {
  if (interactionBlocked.value || !pages.value.length) return
  const next = pageIndex.value + delta * step.value
  if (next < 0 || next >= pages.value.length) {
    if (!props.continuous || (next < 0 ? !props.hasPreviousEntry : !props.hasNextEntry)) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { changeEntry(delta); return }
    clearTimeout(turnTimer)
    clearTimeout(stationaryTimer)
    const index = delta > 0 ? Math.min(pageIndex.value + step.value - 1, pages.value.length - 1) : pageIndex.value
    boundaryTurning.value = true
    turningLeaf.value = {
      front: pages.value[index] ?? null, back: null, frontNumber: index + 1, backNumber: 0,
      stationary: null, stationaryNumber: 0, forward: delta > 0, key: ++revision.value,
    }
    stationaryVisible.value = false
    turnTimer = setTimeout(() => {
      boundaryTurning.value = false
      turningLeaf.value = null
      if (alive) changeEntry(delta)
    }, 600)
    return
  }
  clearTimeout(turnTimer)
  clearTimeout(stationaryTimer)
  const oldLeaf = spread.value && delta > 0 ? pageIndex.value + 1 : pageIndex.value
  const nextLeaf = spread.value && delta < 0 ? next + 1 : next
  const stationaryIndex = delta > 0 ? pageIndex.value : pageIndex.value + 1
  turningLeaf.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : {
    front: pages.value[oldLeaf] ?? null,
    back: spread.value ? pages.value[nextLeaf] ?? null : null,
    frontNumber: oldLeaf + 1,
    backNumber: nextLeaf + 1,
    stationary: pages.value[stationaryIndex] ?? null,
    stationaryNumber: stationaryIndex + 1,
    forward: delta > 0,
    key: ++revision.value,
  }
  stationaryVisible.value = turningLeaf.value !== null && spread.value
  pageIndex.value = next
  readingAnchor = anchorFor(pages.value[next]!)
  reportPosition()
  // Keep the resting half unchanged until the moving leaf passes the binding.
  stationaryTimer = setTimeout(() => { stationaryVisible.value = false }, 290)
  turnTimer = setTimeout(() => { turningLeaf.value = null; stationaryVisible.value = false }, 600)
}

function photoLoaded(id: string, event: Event): void {
  const image = event.target as HTMLImageElement
  if (!image.naturalWidth || !image.naturalHeight) return
  const ratio = image.naturalWidth / image.naturalHeight
  if (photoRatios.get(id) === ratio) return
  photoRatios.set(id, ratio)
  queuePagination()
}

function keydown(event: KeyboardEvent): void {
  if (props.suspended || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
  if (event.target instanceof Element && event.target.closest('input, textarea, select, a, [contenteditable="true"]')) return
  if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); turn(1) }
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); turn(-1) }
}

function touchStart(event: TouchEvent): void {
  touch = null
  if (event.touches.length !== 1 || event.target instanceof Element && event.target.closest('button, input, textarea, a')) return
  const point = event.touches[0]
  if (point) touch = { x: point.clientX, y: point.clientY, time: Date.now() }
}

function touchEnd(event: TouchEvent): void {
  const start = touch
  touch = null
  const point = event.changedTouches[0]
  if (!start || !point || Date.now() - start.time > 800) return
  const dx = point.clientX - start.x
  const dy = point.clientY - start.y
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1)
}

watch(() => props.entry, () => {
  resetPosition = true
  readingAnchor = undefined
  pageIndex.value = 0
  cancelTurn()
  queuePagination()
})
watch(() => [props.authorLabel, props.moodLabel, props.poetry, props.preferences?.fontSize, props.preferences?.lineHeight], () => {
  cancelTurn()
  queuePagination()
}, { flush: 'post' })
watch(() => props.suspended, (suspended) => { if (suspended) cancelTurn() })
// Page keys change on turns and anchor restoration. Observe the current leaf,
// rather than retaining a detached first page whose dimensions no longer change.
watch(pageArea, (element, previous) => {
  if (previous) observer?.unobserve(previous)
  if (element) observer?.observe(element)
}, { flush: 'post' })
onMounted(() => {
  observer = new ResizeObserver(queuePagination)
  if (reader.value) observer.observe(reader.value)
  if (pageArea.value) observer.observe(pageArea.value)
  window.addEventListener('resize', queuePagination)
  window.addEventListener('keydown', keydown)
  queuePagination()
  void document.fonts.ready.then(() => { if (alive) queuePagination() })
})
onBeforeUnmount(() => {
  alive = false
  cancelAnimationFrame(frame)
  clearTimeout(turnTimer)
  clearTimeout(stationaryTimer)
  observer?.disconnect()
  window.removeEventListener('resize', queuePagination)
  window.removeEventListener('keydown', keydown)
})
</script>

<template>
  <div ref="reader" class="book-reader" :class="{ 'is-compact': compact, 'is-poetry': poetry, 'is-dim': preferences?.paper === 'dim' }" :style="readingStyle" :data-layout="spread ? 'spread' : 'single'" :data-layout-error="layoutError || undefined">
    <div class="reader-spread" :class="{ 'is-spread': spread }" @touchstart.passive="touchStart" @touchend.passive="touchEnd" @touchcancel="touch = null">
      <article v-for="(paper, slot) in visiblePages" :key="`${pageIndex + slot}-${revision}`" class="reader-sheet" :class="{ 'reader-verso': slot === 0 && spread, 'reader-recto': slot === 1 || !spread, 'reader-empty': !paper }" :data-page="paper ? pageIndex + slot + 1 : undefined" :aria-label="paper ? `第 ${pageIndex + slot + 1} 页` : '空白书页'">
        <div class="reader-running" aria-hidden="true"><span>{{ bookTitle }}</span><span>{{ paper?.photoIndex !== undefined ? '夹在这里的时光' : entry.entry_date }}</span></div>
        <div :ref="(element) => { if (slot === 0) pageArea = element as HTMLElement }" class="reader-copy" :class="{ 'reader-photo-copy': paper?.photoIndex !== undefined && !paper.captionOnly }">
          <p v-if="layoutError" class="reader-layout-message">书页有些放不下了，请收起上方提示，或将屏幕转向。</p>
          <template v-else-if="paper">
            <div v-if="paper.first" class="reader-meta"><time>{{ entry.entry_date }}</time><span>{{ authorLabel }}</span><span v-if="moodLabel">{{ moodLabel }}</span></div>
            <h3 v-if="paper.title" class="reader-title">{{ paper.title }}</h3>
            <p v-if="paper.content" class="reading-content">{{ paper.content }}</p>
            <figure v-if="paper.photoIndex !== undefined && !paper.captionOnly" class="reader-photo-print">
              <button class="reader-photo-open" type="button" :style="{ width: `${paper.photoWidth}px`, height: `${paper.photoHeight}px` }" :aria-label="`查看照片 ${paper.photoIndex + 1}`" :disabled="interactionBlocked" @click="openPhoto(paper.photoIndex)"><img :src="entry.photos[paper.photoIndex]?.dataUrl" :alt="entry.photos[paper.photoIndex]?.caption || `照片 ${paper.photoIndex + 1}`" @load="photoLoaded(entry.photos[paper.photoIndex]!.id, $event)" /></button>
              <figcaption v-if="paper.caption" class="reader-caption">{{ paper.caption }}</figcaption>
            </figure>
            <p v-if="paper.captionOnly" class="reader-caption reader-caption-continuation">{{ paper.caption }}</p>
          </template>
          <span v-else class="reader-endmark" aria-hidden="true">·</span>
        </div>
        <footer class="reader-folio">
          <span v-if="paper" class="folio-number">{{ pageIndex + slot + 1 }}</span>
          <div v-if="pageIndex === 0 && slot === visiblePages.length - 1 && canEdit" class="reader-page-tools">
            <button type="button" title="删除这一页" aria-label="删除这一页" :disabled="interactionBlocked" @click="manageEntry('remove')"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.trash" /></svg></button>
            <button type="button" title="编辑这一页" aria-label="编辑这一页" :disabled="interactionBlocked" @click="manageEntry('edit')"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.edit" /></svg></button>
          </div>
        </footer>
      </article>
      <div v-for="layer in turnLayers" :key="`${turningLeaf!.key}-${layer.turning}`" :class="[layer.turning ? 'reader-turn-layer' : 'reader-stationary-layer', turningLeaf!.forward ? 'turn-forward' : 'turn-back', { 'turn-single': !spread }]" aria-hidden="true" inert>
        <div v-for="face in layer.faces" :key="face.side" class="reader-turn-face" :class="`turn-face-${face.side}`">
          <div class="turn-running"><span>{{ bookTitle }}</span><span>{{ face.paper?.photoIndex !== undefined ? '夹在这里的时光' : entry.entry_date }}</span></div>
          <div class="turn-copy" :class="{ 'turn-photo-copy': face.paper?.photoIndex !== undefined && !face.paper.captionOnly }">
            <template v-if="face.paper">
              <div v-if="face.paper.first" class="turn-meta"><span>{{ entry.entry_date }}</span><span>{{ authorLabel }}</span><span v-if="moodLabel">{{ moodLabel }}</span></div>
              <h3 v-if="face.paper.title" class="turn-title">{{ face.paper.title }}</h3>
              <p v-if="face.paper.content" class="turn-content">{{ face.paper.content }}</p>
              <figure v-if="face.paper.photoIndex !== undefined && !face.paper.captionOnly" class="turn-photo-print">
                <div class="turn-photo-frame" :style="{ width: `${face.paper.photoWidth}px`, height: `${face.paper.photoHeight}px` }"><img :src="entry.photos[face.paper.photoIndex]?.dataUrl" alt="" /></div>
                <figcaption v-if="face.paper.caption" class="turn-caption">{{ face.paper.caption }}</figcaption>
              </figure>
              <p v-if="face.paper.captionOnly" class="turn-caption">{{ face.paper.caption }}</p>
            </template>
          </div>
          <div class="turn-folio"><span v-if="face.paper">{{ face.number }}</span></div>
        </div>
      </div>
    </div>
    <nav class="reader-navigation" aria-label="翻书">
      <button class="reader-chapter" type="button" :disabled="!hasPreviousEntry || interactionBlocked" @click="changeEntry(-1)">{{ previousEntryText }}</button>
      <div class="reader-page-turns"><button type="button" title="上一页" aria-label="上一页" :disabled="pageIndex === 0 && !(continuous && hasPreviousEntry) || interactionBlocked" @click="turn(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.previous" /></svg></button><span class="reader-position" role="status" aria-live="polite">{{ position }}</span><button type="button" title="下一页" aria-label="下一页" :disabled="pageIndex + step >= pages.length && !(continuous && hasNextEntry) || interactionBlocked" @click="turn(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.next" /></svg></button></div>
      <button class="reader-chapter" type="button" :disabled="!hasNextEntry || interactionBlocked" @click="changeEntry(1)">{{ nextEntryText }}</button>
    </nav>
    <div ref="probe" class="reader-copy reader-measure" aria-hidden="true" inert></div>
  </div>
</template>

<style scoped>
.book-reader { position: relative; display: grid; grid-template-rows: minmax(0, 1fr) 52px; width: 100%; height: 100%; min-width: 0; min-height: 0; --reader-paper: #f6f3eb; --reader-ink: #343e34; --reader-title-ink: #2f3d32; --reader-muted: #687060; --reader-fiber: #ffffffaa; --reader-edge: #fff9; color: var(--reader-ink); letter-spacing: 0; }
.reader-spread { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); min-height: 0; perspective: 1800px; isolation: isolate; overflow: hidden; }
.reader-spread.is-spread { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.reader-spread.is-spread::after { content: ''; position: absolute; z-index: 5; inset: 0 auto 0 50%; width: 22px; transform: translateX(-50%); background: linear-gradient(90deg, transparent, #675b4510 28%, #675b452a 48%, #fff6 62%, transparent); pointer-events: none; }
.reader-sheet, .reader-turn-face { --leaf-shade: linear-gradient(transparent, transparent); position: relative; display: grid; grid-template-rows: 34px minmax(0, 1fr) 43px; min-width: 0; min-height: 0; margin: 0; padding: 14px 38px 8px; background: var(--leaf-shade), radial-gradient(circle at 20% 18%, #8f80650d 0 .8px, transparent 1.4px), radial-gradient(circle at 70% 68%, var(--reader-fiber) 0 .8px, transparent 1.5px), repeating-linear-gradient(0deg, #a79b7d05 0 1px, transparent 1px 4px), var(--reader-paper); background-size: auto, 17px 19px, 23px 27px, auto, auto; backface-visibility: hidden; }
.reader-verso { --leaf-shade: linear-gradient(90deg, transparent 90%, #675b450c 97%, #675b451c); box-shadow: inset 2px 0 4px var(--reader-edge); border-radius: 2px 0 0 2px; }
.reader-recto { --leaf-shade: linear-gradient(90deg, #675b4514, transparent 7%); box-shadow: inset -2px 0 4px var(--reader-edge); border-radius: 0 3px 3px 0; }
.reader-spread:not(.is-spread) .reader-recto { --leaf-shade: linear-gradient(90deg, #675b4509, transparent 5%); }
.reader-running, .turn-running { display: flex; justify-content: space-between; gap: 14px; align-items: center; min-width: 0; padding-bottom: 9px; border-bottom: 1px solid #6b77612e; font-size: 10px; line-height: 1.4; color: var(--reader-muted); }
.reader-running span, .turn-running span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reader-running span:last-child, .turn-running span:last-child { flex-shrink: 0; }
.reader-copy, .turn-copy { min-width: 0; min-height: 0; overflow: hidden; padding-top: 22px; font-family: Georgia, 'Noto Serif SC', 'Songti SC', 'SimSun', serif; font-size: var(--reader-font-size, 16px); line-height: var(--reader-line-height, 1.95); overflow-wrap: anywhere; }
.reader-meta, .turn-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0 0 13px; color: var(--reader-muted); font: 11px/1.8 system-ui, sans-serif; }
.reader-title, .turn-title { margin: 0 0 20px; color: var(--reader-title-ink); font: 500 26px/1.55 Georgia, 'Noto Serif SC', 'Songti SC', 'SimSun', serif; overflow-wrap: anywhere; }
.reading-content, .turn-content { margin: 0; color: var(--reader-ink); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
.reader-folio, .turn-folio { position: relative; display: flex; align-items: end; justify-content: center; min-width: 0; color: var(--reader-muted); font: 12px/28px Georgia, serif; }
.reader-page-tools { position: absolute; right: -10px; bottom: -5px; display: flex; gap: 0; }
.reader-page-tools button, .reader-page-turns button { display: inline-flex; justify-content: center; align-items: center; width: 44px; height: 44px; padding: 0; border: 0; color: inherit; background: transparent; cursor: pointer; }
.reader-page-tools button { width: 38px; height: 38px; }
.book-reader button:focus-visible { outline: 2px solid #427d73; outline-offset: -3px; }
.book-reader button:disabled { cursor: default; opacity: .3; }
.book-reader button:hover:not(:disabled) { color: var(--reader-ink); background: #b7c0ad20; }
.book-reader svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.reader-navigation { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 8px 0; border-top: 1px solid color-mix(in srgb, var(--reader-muted) 16%, transparent); border-radius: 0 0 3px 3px; background: var(--reader-paper); color: var(--reader-muted); }
.reader-chapter { border: 0; background: transparent; color: inherit; font-family: inherit; font-size: 11px; line-height: 1.4; min-height: 44px; padding: 8px; cursor: pointer; white-space: nowrap; }
.reader-page-turns { display: flex; align-items: center; justify-content: center; min-width: 0; }
.reader-position { font: 11px/1.5 system-ui, sans-serif; text-align: center; font-variant-numeric: tabular-nums; min-width: 130px; }
.reader-photo-copy, .turn-photo-copy { display: flex; flex-direction: column; }
.reader-photo-print, .turn-photo-print { display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 12px; flex: 1; min-height: 0; margin: 8px 0 0; padding: 0; }
.reader-photo-open, .turn-photo-frame { position: relative; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; min-width: 0; min-height: 0; max-width: 100%; padding: 7px; border: 0; background: #fff; box-shadow: 0 4px 10px #1e2e1e24; cursor: zoom-in; }
.book-reader .reader-photo-open:disabled { opacity: 1; }
.reader-photo-open::before, .turn-photo-frame::before { content: ''; position: absolute; z-index: 1; top: -6px; left: calc(50% - 18px); width: 36px; height: 12px; background: #c3cdb291; transform: rotate(-5deg); pointer-events: none; }
.reader-photo-open img, .turn-photo-frame img { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.reader-caption, .turn-caption { width: 100%; margin: 0; color: var(--reader-ink); font: 13px/1.8 Georgia, 'Noto Serif SC', 'Songti SC', 'SimSun', serif; white-space: pre-wrap; overflow-wrap: anywhere; }
.reader-caption-continuation { padding: 0; }
.reader-endmark { display: grid; height: 100%; place-items: center; font: 26px Georgia, serif; color: #a8ad9c; }
.reader-measure { position: absolute; z-index: -1; top: 0; left: 0; visibility: hidden; pointer-events: none; height: auto; min-height: 0; overflow: visible; }
.reader-turn-layer { position: absolute; z-index: 4; inset: 0 0 0 50%; transform-style: preserve-3d; pointer-events: none; }
.reader-turn-layer.turn-forward { transform-origin: left center; animation: leaf-forward 580ms cubic-bezier(.45,.05,.55,.95) both; }
.reader-turn-layer.turn-back { inset: 0 50% 0 0; transform-origin: right center; animation: leaf-back 580ms cubic-bezier(.45,.05,.55,.95) both; }
.reader-turn-layer.turn-single { inset: 0; }
.reader-stationary-layer { position: absolute; z-index: 3; inset: 0 50% 0 0; pointer-events: none; }
.reader-stationary-layer.turn-back { inset: 0 0 0 50%; }
.reader-stationary-layer.turn-forward .turn-face-front { --leaf-shade: linear-gradient(90deg, transparent 88%, #2036251a); }
.reader-turn-face { position: absolute; inset: 0; box-shadow: 0 0 16px #19251e30; }
.turn-face-front { --leaf-shade: linear-gradient(90deg, #2036251a, transparent 12%); }
.turn-face-back { transform: rotateY(180deg); --leaf-shade: linear-gradient(90deg, transparent 88%, #2036251a); }
.reader-layout-message { margin: 0; color: #68705d; font: 12px/1.7 system-ui, sans-serif; }
.book-reader.is-dim { --reader-paper: #303831; --reader-ink: #e1e4d8; --reader-title-ink: #edf0df; --reader-muted: #b8c0ad; --reader-fiber: #ffffff08; --reader-edge: #ffffff0a; }
.is-dim .reader-spread.is-spread::after { background: linear-gradient(90deg, transparent, #0003 35%, #0006 49%, #ffffff0a 68%, transparent); }
.is-dim .reader-running, .is-dim .turn-running { border-bottom-color: #b8c0ad35; }
@keyframes leaf-forward { from { transform: rotateY(0); } to { transform: rotateY(-180deg); } }
@keyframes leaf-back { from { transform: rotateY(0); } to { transform: rotateY(180deg); } }
@media (max-width: 759px), (max-height: 539px) {
  .reader-sheet, .reader-turn-face { padding: 10px 24px 5px; grid-template-rows: 29px minmax(0, 1fr) 38px; }
  .reader-copy, .turn-copy { padding-top: 18px; }
  .reader-title, .turn-title { font-size: 23px; line-height: 1.55; margin-bottom: 16px; }
  .reader-meta, .turn-meta { margin-bottom: 10px; }
}
@media (max-width: 359px) { .reader-sheet, .reader-turn-face { padding-inline: 19px; }.reader-position { min-width: 105px; font-size: 10px; }.reader-page-turns button { width: 36px; }.reader-navigation { padding-inline: 0; }.reader-chapter { padding-inline: 5px; font-size: 10px; } }
@media (max-height: 539px) { .book-reader { grid-template-rows: minmax(0, 1fr) 44px; }.reader-sheet, .reader-turn-face { padding-top: 4px; grid-template-rows: 24px minmax(0, 1fr) 28px; }.reader-copy, .turn-copy { padding-top: 10px; }.reader-title, .turn-title { font-size: 21px; margin-bottom: 12px; }.reader-page-tools { bottom: -8px; } }
.is-compact { grid-template-rows: minmax(0, 1fr) 36px; }
.is-compact .reader-sheet, .is-compact .reader-turn-face { grid-template-rows: minmax(0, 1fr) 22px; padding: 4px 15px; }
.is-compact .reader-running, .is-compact .turn-running { display: none; }
.is-compact .reader-copy, .is-compact .turn-copy { padding-top: 6px; }
.is-compact .reader-title, .is-compact .turn-title { font-size: 18px; line-height: 1.4; margin-bottom: 10px; }
.is-compact .reader-meta, .is-compact .turn-meta { font-size: 10px; line-height: 1.4; margin-bottom: 6px; }
.is-compact .reader-page-tools { bottom: -9px; }
.is-compact .reader-navigation { padding-top: 0; }.is-compact .reader-page-turns button, .is-compact .reader-chapter { height: 36px; min-height: 36px; }
@media (prefers-reduced-motion: reduce) { .reader-turn-layer, .reader-stationary-layer { display: none !important; animation: none !important; } }
</style>
