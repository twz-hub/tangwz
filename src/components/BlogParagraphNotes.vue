<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import {
  captureParagraphSelection, copyParagraphPath, deleteParagraphNote, paragraphForNote,
  paragraphSharePath, rangeForNote, readParagraphNotes, saveParagraphNote,
  type ParagraphNote, type QuoteSelection,
} from '@/lib/blog-paragraph-notes'

const props = defineProps<{ slug: string; body?: HTMLElement; path: string }>()
const inputId = `paragraph-note-${useId()}`
const input = ref<HTMLTextAreaElement>()
const notes = ref<ParagraphNote[]>([])
const selected = ref<QuoteSelection | null>(null)
const paragraph = ref('')
const draft = ref('')
const notice = ref('')
const sessionOnly = ref(false)
const sharing = ref(false)
const manualPath = ref('')
let generation = 0
let disposed = false
let shareController: AbortController | undefined
let detach = () => {}
const highlightName = 'blog-paragraph-quotes'
const highlighted = new Set<HTMLElement>()
type HighlightRegistry = { set: (name: string, value: unknown) => void; delete: (name: string) => void }
const highlights = (): HighlightRegistry | undefined => (globalThis as typeof globalThis & { CSS?: { highlights?: HighlightRegistry } }).CSS?.highlights
const HighlightClass = (globalThis as typeof globalThis & { Highlight?: new (...ranges: Range[]) => unknown }).Highlight
const sharePath = computed(() => paragraph.value ? paragraphSharePath(props.path, paragraph.value) : null)
const located = computed(() => notes.value.map(note => ({ note, found: Boolean(props.body && paragraphForNote(props.body, note)) })))

function clearHighlights(): void {
  highlights()?.delete(highlightName)
  for (const element of highlighted) element.classList.remove('has-local-quote')
  highlighted.clear()
}
function paint(): void {
  clearHighlights()
  if (!props.body) return
  const ranges: Range[] = []
  for (const note of notes.value) {
    const element = paragraphForNote(props.body, note)
    if (!element) continue
    // Paragraph edge remains a fallback in browsers without CSS Custom Highlights.
    element.classList.add('has-local-quote')
    highlighted.add(element)
    const range = rangeForNote(props.body, note)
    if (range) ranges.push(range)
  }
  if (HighlightClass && ranges.length) highlights()?.set(highlightName, new HighlightClass(...ranges))
}
function refresh(): void {
  const state = readParagraphNotes(props.slug)
  notes.value = state.notes
  sessionOnly.value = state.sessionOnly
  paint()
}
function onSelection(): void {
  const selection = props.body?.ownerDocument.getSelection()
  if (!selection || selection.isCollapsed) return // keep captured quote while using its form
  selected.value = props.body ? captureParagraphSelection(props.body, selection) : null
  paragraph.value = selected.value?.paragraph ?? ''
  manualPath.value = ''
}
function onParagraph(event: Event): void {
  const target = event.target
  if (!(target instanceof Element) || target.closest('a,button,img,code,pre,.article-image,input,textarea')) return
  const element = target.closest<HTMLElement>('p[data-paragraph][id]')
  if (!element || !props.body?.contains(element)) return
  if (props.body.ownerDocument.getSelection()?.isCollapsed !== false) {
    selected.value = null
    paragraph.value = element.id
    manualPath.value = ''
  }
}
watch([() => props.slug, () => props.body], () => {
  generation++
  shareController?.abort()
  shareController = undefined
  detach()
  clearHighlights()
  selected.value = null
  paragraph.value = ''
  draft.value = ''
  notice.value = ''
  manualPath.value = ''
  sharing.value = false
  refresh()
  const body = props.body
  if (!body) return
  const document = body.ownerDocument
  document.addEventListener('selectionchange', onSelection)
  body.addEventListener('click', onParagraph)
  detach = () => {
    document.removeEventListener('selectionchange', onSelection)
    body.removeEventListener('click', onParagraph)
  }
}, { immediate: true, flush: 'post' })
onMounted(onSelection)
onUnmounted(() => { disposed = true; generation++; shareController?.abort(); detach(); clearHighlights() })

function save(): void {
  const quote = selected.value
  if (!quote || !props.body || !paragraphForNote(props.body, quote)) {
    notice.value = '请先在本文一个段落内选择 1–600 字符的正文；原文变化后请重新选择。'
    return
  }
  if (!saveParagraphNote(props.slug, quote, draft.value)) {
    notice.value = '保存失败：笔记限 400 字符且不能有控制字符；每篇最多 20 条摘录，请先删除一条。'
    return
  }
  refresh()
  draft.value = ''
  notice.value = sessionOnly.value ? '摘录已保留在本次会话；浏览器存储不可用。' : '摘录已保存到当前浏览器。'
}
async function remove(id: string): Promise<void> {
  const expected = generation
  if (!deleteParagraphNote(props.slug, id)) return
  refresh()
  notice.value = '已删除这条本地摘录。'
  await nextTick()
  if (!disposed && expected === generation) input.value?.focus({ preventScroll: true })
}
async function share(): Promise<void> {
  const path = sharePath.value
  if (!path || sharing.value || disposed) return
  const expected = generation
  sharing.value = true
  manualPath.value = path
  const controller = new AbortController()
  shareController = controller
  const copied = await copyParagraphPath(path, controller.signal)
  if (disposed || generation !== expected) return
  shareController = undefined
  sharing.value = false
  notice.value = copied ? '段落相对链接已复制，包含当前查询条件。' : '自动复制失败，请选择下方链接手动复制。'
}
function go(note: ParagraphNote): void {
  const target = props.body && paragraphForNote(props.body, note)
  if (!target) { notice.value = '原文已变化，无法准确定位；摘录仍保留。'; return }
  target.scrollIntoView({ block: 'center', behavior: 'instant' })
  target.focus({ preventScroll: true })
}
</script>

<template>
  <section class="paragraph-notes" :aria-labelledby="`${inputId}-title`">
    <h2 :id="`${inputId}-title`">段落分享与摘录笔记</h2>
    <p>在正文中点击段落可分享；选择同一段落内的 1–600 字符可保存高亮摘录，附言可留空。通用阅读感想仍可记在文末“我的阅读笔记”。代码、图片说明及跨段选择不支持摘录。</p>
    <p>摘录与附言以明文仅存当前浏览器，不上传、不同步；每篇最多 20 条，总计 120 条／40 篇／100,000 个存储字符，超限会移除较早文章的摘录。存储受限时仅本次会话保留。原文修改或相同段落顺序变化可能使链接或高亮失效；摘录原文仍可查看。</p>
    <p>工具收起时移除高亮；浏览器不支持文字高亮时以段落边线提示。</p>
    <p v-if="sessionOnly" role="status">浏览器存储受限；本次更改仅在当前浏览会话中保留。</p>
    <button type="button" :disabled="!sharePath || sharing" @click="share">{{ sharing ? '正在复制…' : '复制所选段落链接' }}</button>
    <p v-if="!paragraph">请点击正文段落或选择段内文字。</p>
    <label v-if="manualPath" class="manual-link">段落相对链接（可手动复制）<input :value="manualPath" readonly @focus="($event.target as HTMLInputElement).select()" /></label>
    <form @submit.prevent="save">
      <blockquote v-if="selected">{{ selected.quote }}</blockquote>
      <label :for="inputId">给选中文字加一句笔记（可留空，最多 400 字符）</label>
      <textarea :id="inputId" ref="input" v-model="draft" rows="2" maxlength="400" :disabled="!selected" />
      <button type="submit" :disabled="!selected">保存本地摘录</button>
    </form>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <ul v-if="notes.length">
      <li v-for="{ note, found } in located" :key="note.id">
        <blockquote>{{ note.quote }}</blockquote>
        <p v-if="note.note" class="note-text">{{ note.note }}</p>
        <p v-if="!found">原文已变化，无法准确定位；摘录仍保留。</p>
        <button v-if="found" type="button" @click="go(note)">定位摘录</button>
        <button type="button" :aria-label="`删除摘录：${note.quote.slice(0, 20)}`" @click="remove(note.id)">删除摘录</button>
      </li>
    </ul>
    <p v-else>本文还没有摘录。</p>
  </section>
</template>

<style scoped>
.paragraph-notes { margin-top: 18px; padding: 16px; border: 1px solid var(--blog-line); border-radius: 10px; color: var(--blog-ink); overflow-wrap: anywhere; }
h2 { font-size: 1rem; color: var(--blog-ink-strong); }
p { margin-block: 8px; font-size: .85rem; line-height: 1.6; color: var(--blog-ink-muted); }
button { min-height: 44px; margin: 4px 8px 4px 0; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); cursor: pointer; }
button:hover { background: var(--glass-hover); }
button:disabled,textarea:disabled { opacity: .6; cursor: default; }
button:focus-visible,textarea:focus-visible,input:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
label { display: block; margin-top: 12px; font-size: .85rem; }
textarea,input { display: block; width: 100%; margin-top: 8px; padding: 10px; border: 1px solid var(--blog-line); border-radius: 6px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; }
textarea { resize: vertical; }
blockquote,.note-text { margin-block: 10px; white-space: pre-wrap; }
blockquote { padding-inline-start: 10px; border-inline-start: 2px solid var(--accent-soft); }
ul { list-style: none; padding: 0; }
li { border-top: 1px solid var(--blog-line); margin-top: 12px; padding-top: 8px; }
</style>
