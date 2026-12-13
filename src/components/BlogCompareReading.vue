<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { alignCompareParagraphs, boundCompareInput, COMPARE_MAX_CHARACTERS, extractCompareProse, parseCompareText, type CompareText } from '@/lib/blog-compare'

const props = defineProps<{ slug: string; title: string; body: HTMLElement | null; content: string }>()
const id = useId()
const draft = ref('')
const current = ref<CompareText | null>(null)
const pasted = ref<CompareText | null>(null)
const notice = ref('')
const textarea = ref<HTMLTextAreaElement>()
const rows = computed(() => current.value && pasted.value ? alignCompareParagraphs(current.value, pasted.value) : [])
let composing = false
let disposed = false

function resetPreview(): void {
  current.value = null
  pasted.value = null
  notice.value = ''
}

function reset(): void {
  composing = false
  draft.value = ''
  resetPreview()
  // Also clear a composition's uncommitted native value on an identity change.
  if (textarea.value) textarea.value.value = ''
}

function clear(): void {
  if (disposed) return
  reset()
  notice.value = '已清空粘贴文字与对照结果。'
  textarea.value?.focus({ preventScroll: true })
}

function updateInput(event: Event): void {
  if (disposed) return
  const input = event.target as HTMLTextAreaElement
  const bounded = boundCompareInput(input.value)
  draft.value = bounded
  resetPreview()
  if (bounded !== input.value) {
    input.value = bounded
    notice.value = '粘贴文字已截取至 12,000 个 UTF-16 单位以内。'
  }
}

function onInput(event: Event): void {
  // Wait for committed IME text; a route reset invalidates the old composition.
  if (disposed || (event as InputEvent).isComposing || composing) return
  updateInput(event)
}

function onCompositionStart(): void { if (!disposed) { composing = true; resetPreview() } }
function onCompositionEnd(event: CompositionEvent): void {
  if (!composing || disposed) return
  composing = false
  updateInput(event)
}

function compare(): void {
  if (disposed || composing) return
  resetPreview()
  if (!props.body?.isConnected) { notice.value = '正文尚未就绪，请稍后重试。'; return }
  const other = parseCompareText(draft.value)
  if (!other.paragraphs.length) { notice.value = '请先粘贴需要对照的纯文字。'; return }
  try {
    const prose = extractCompareProse(props.body)
    if (!prose.paragraphs.length) { notice.value = '当前正文没有可提取的可见文字（代码、图片与图注不提取）。'; return }
    current.value = prose
    pasted.value = other
    notice.value = prose.truncated || other.truncated
      ? '已生成限量对照，至少一侧达到限制，仅显示前部内容；请继续阅读原文。'
      : '已按段落顺序对照；段落位置不代表含义相同。'
  } catch { notice.value = '无法提取正文文字，请稍后重试。' }
}

function onKeydown(event: KeyboardEvent): void {
  // Keep multiline textarea editing and native controls; never submit on Enter.
  if (!(event.isComposing || event.keyCode === 229 || composing)) return
  if ((event.target as HTMLElement)?.closest('button') && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    event.stopPropagation()
  }
}

watch([() => props.slug, () => props.body, () => props.content, () => props.title], reset, { flush: 'sync' })
onBeforeUnmount(() => { disposed = true; reset() })
</script>

<template>
  <section class="compare-reading" :aria-labelledby="`${id}-heading`" @keydown="onKeydown">
    <h2 :id="`${id}-heading`">双栏对照阅读</h2>
    <p :id="`${id}-help`">将当前正文的可见文字与您粘贴的纯文字按段落顺序并排阅读；不是翻译、语义匹配或差异检测，不会获取第二篇文章。不保存、不联网、不自动开始；换文章或关闭面板后清空。</p>
    <p :id="`${id}-limits`">每侧最多 12,000 个 UTF-16 单位（多数汉字占 1，部分表情占 2）、80 段。正文最多检查 10,000 个节点、扫描 48,000 个文字单位；代码、图片、图注及隐藏内容不提取。粘贴文字按换行分段，超过限制只显示前部。</p>
    <label :for="`${id}-input`">粘贴对照文字（仅纯文字）</label>
    <textarea ref="textarea" :id="`${id}-input`" :value="draft" :maxlength="COMPARE_MAX_CHARACTERS" :aria-describedby="`${id}-help ${id}-limits ${id}-count`" rows="6" autocomplete="off" spellcheck="false" @input="onInput" @compositionstart="onCompositionStart" @compositionend="onCompositionEnd"></textarea>
    <p :id="`${id}-count`">已输入 {{ draft.length }} / {{ COMPARE_MAX_CHARACTERS }} 个 UTF-16 单位</p>
    <div class="compare-controls" role="group" aria-label="对照阅读控制">
      <button type="button" :disabled="!body || !draft.trim()" @click="compare">生成对照</button>
      <button type="button" @click="clear">清空文字与对照</button>
    </div>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <table v-if="rows.length" class="compare-table" role="table">
      <caption>《{{ title }}》与粘贴文字 · 按段落序号对照，空缺表示该侧没有对应序号的段落</caption>
      <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">当前正文（纯文字快照）</th><th scope="col" role="columnheader">粘贴文字</th></tr></thead>
      <tbody role="rowgroup">
        <tr v-for="(row, index) in rows" :key="index" role="row">
          <td role="cell"><span class="compare-cell-label" aria-hidden="true">当前正文 · {{ index + 1 }}</span><p>{{ row.current || '（本侧无此段落）' }}</p></td>
          <td role="cell"><span class="compare-cell-label" aria-hidden="true">粘贴文字 · {{ index + 1 }}</span><p>{{ row.pasted || '（本侧无此段落）' }}</p></td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.compare-reading { margin-block: 16px; min-width: 0; color: var(--blog-ink-muted); font-size: .9rem; line-height: 1.7; overflow-wrap: anywhere; }
.compare-reading h2 { font-size: 1.15rem; color: var(--blog-ink-strong); }
.compare-reading label { display: block; margin-block: 10px 4px; }
.compare-reading textarea { display: block; box-sizing: border-box; width: 100%; resize: vertical; }
.compare-controls { display: flex; flex-wrap: wrap; gap: 10px; margin-block: 10px; }
.compare-reading :is(button,textarea) { min-height: 44px; min-width: 0; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); font: inherit; }
.compare-reading button { cursor: pointer; }
.compare-reading :is(button,textarea):focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.compare-reading :disabled { opacity: .65; cursor: default; }
.compare-table { width: 100%; table-layout: fixed; border-collapse: collapse; color: var(--blog-ink-strong); }
.compare-table caption { text-align: start; margin-block: 12px; color: var(--blog-ink-muted); }
.compare-table :is(th,td) { width: 50%; vertical-align: top; text-align: start; padding: 12px; border: 1px solid var(--blog-line); }
.compare-table td p { margin: 0; white-space: pre-wrap; }
.compare-cell-label { display: none; }
@media (max-width: 640px) {
  .compare-table, .compare-table tbody { display: block; }
  .compare-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .compare-table tbody tr { display: grid; grid-template-columns: minmax(0, 1fr); margin-block: 16px; }
  .compare-table td { box-sizing: border-box; width: 100%; min-width: 0; }
  .compare-cell-label { display: block; margin-bottom: 4px; color: var(--blog-ink-muted); font-size: .8rem; }
}
@media print { .compare-reading { display: none; } }
</style>
