<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { boundVersionInput, compareMarkdownVersions, splitVersionRows, VERSION_MAX_LINES, VERSION_MAX_UNITS, type VersionComparison } from '@/lib/blog-version-compare'

const props = defineProps<{ slug: string; content: string }>()
const id = useId()
const textarea = ref<HTMLTextAreaElement | null>(null)
const inputKey = ref(0)
const draft = ref('')
const inputClipped = ref(false)
const result = shallowRef<VersionComparison | null>(null)
const mode = ref<'unified' | 'split'>('unified')
const notice = ref('')
let composing = false
let disposed = false
const rows = computed(() => !result.value ? [] : mode.value === 'split' ? splitVersionRows(result.value.rows) : result.value.rows)

function reset(): void {
  if (textarea.value) textarea.value.value = ''
  // Replace the native field as well so a late IME event can't repopulate it.
  textarea.value = null
  inputKey.value++
  composing = false
  draft.value = ''
  inputClipped.value = false
  result.value = null
  notice.value = ''
  mode.value = 'unified'
}

async function clear(): Promise<void> {
  if (disposed) return
  reset()
  const key = inputKey.value
  notice.value = '已清空旧稿和比较结果。'
  await nextTick()
  if (!disposed && inputKey.value === key) textarea.value?.focus({ preventScroll: true })
}

function commitInput(input: HTMLTextAreaElement): void {
  const bounded = boundVersionInput(input.value)
  if (bounded !== input.value) {
    input.value = bounded
    inputClipped.value = true
  }
  if (bounded !== draft.value) {
    draft.value = bounded
    result.value = null
    notice.value = ''
  }
  if (!bounded) inputClipped.value = false
}

function onInput(event: Event): void {
  if (disposed || !textarea.value || event.target !== textarea.value || (event as InputEvent).isComposing || composing) return
  commitInput(textarea.value)
}

function onCompositionStart(event: CompositionEvent): void {
  if (!disposed && textarea.value && event.target === textarea.value) composing = true
}

function onCompositionEnd(event: CompositionEvent): void {
  if (disposed || !composing || !textarea.value || event.target !== textarea.value) return
  composing = false
  commitInput(textarea.value)
}

function compare(): void {
  if (disposed || composing || !draft.value) return
  const next = compareMarkdownVersions(draft.value, props.content)
  result.value = next
  const limited = [inputClipped.value || next.oldTruncated ? '旧稿' : '', next.currentTruncated ? '当前稿' : ''].filter(Boolean)
  notice.value = (limited.length ? `${limited.join('和')}超出限制，结果仅比较保留的前部。` : '')
    + (next.added || next.removed ? `新增 ${next.added} 行，删除 ${next.removed} 行。` : '比较范围内未发现行差异。')
}

function onKeydown(event: KeyboardEvent): void {
  // Enter in the textarea remains a newline/IME confirmation, never a submit.
  if ((event.isComposing || event.keyCode === 229 || composing)
    && (event.key === 'Enter' || event.key === ' ') && (event.target as HTMLElement)?.closest('button')) {
    event.preventDefault()
    event.stopPropagation()
  }
}

watch([() => props.slug, () => props.content], reset, { flush: 'sync' })
onBeforeUnmount(() => { disposed = true; reset() })
</script>

<template>
  <section class="version-compare" :aria-labelledby="`${id}-heading`" @keydown="onKeydown">
    <h2 :id="`${id}-heading`">文章版本比较</h2>
    <p :id="`${id}-help`">这里只提供当前文章的 Markdown，不提供自动修订历史。请自行粘贴旧稿的 Markdown 源文；点击比较后才计算差异。文字只留在此面板，不联网、不保存，也不会改动文章。</p>
    <p :id="`${id}-limits`">每稿最多 {{ VERSION_MAX_UNITS }} 个 UTF-16 单位（部分表情占 2 个）和 {{ VERSION_MAX_LINES }} 行，超限只比较前部。统一换行符后按整行精确比对：改写记为删除再新增，不推断语义或识别移动。重复行可能有多种对齐，并排只按变动块内的顺序配行。</p>
    <label :for="`${id}-input`">粘贴旧稿（Markdown 纯文本）</label>
    <textarea :key="inputKey" :id="`${id}-input`" ref="textarea" :value="draft" :aria-describedby="`${id}-help ${id}-limits ${id}-count`" rows="6" autocomplete="off" spellcheck="false" @input="onInput" @compositionstart="onCompositionStart" @compositionend="onCompositionEnd"></textarea>
    <p :id="`${id}-count`" role="status">已输入 {{ draft.length }} / {{ VERSION_MAX_UNITS }} 个 UTF-16 单位<span v-if="inputClipped">；旧稿输入超限，已截取。</span></p>
    <div class="version-actions">
      <button type="button" :disabled="!draft" @click="compare">比较版本</button>
      <button type="button" @click="clear">清空旧稿与结果</button>
    </div>
    <p role="status">{{ notice }}</p>
    <template v-if="result">
      <fieldset v-if="rows.length" class="version-modes">
        <legend>差异布局</legend>
        <label><input v-model="mode" :name="`${id}-layout`" type="radio" value="unified" /> 统一</label>
        <label><input v-model="mode" :name="`${id}-layout`" type="radio" value="split" /> 并排</label>
      </fieldset>
      <ol v-if="rows.length" class="version-diff" :class="`is-${mode}`" role="list" aria-label="Markdown 行差异">
        <li v-for="(row, index) in rows" :key="index" class="version-row">
          <div v-if="mode === 'split' || !row.current" class="version-cell" :class="row.old && !row.unchanged ? 'is-removed' : ''">
            <span v-if="row.old" class="version-line-label">{{ row.unchanged ? '未变' : '− 删除' }} · 旧稿第 {{ row.old.number }} 行</span>
            <span v-else class="version-line-label">旧稿 · 无对应行</span>
            <code v-if="row.old" dir="auto">{{ row.old.text || '（空行）' }}</code>
          </div>
          <div v-if="mode === 'split' || row.current" class="version-cell" :class="row.current && !row.unchanged ? 'is-added' : ''">
            <span v-if="row.current" class="version-line-label">{{ row.unchanged ? '未变' : '+ 新增' }} · <template v-if="mode === 'unified' && row.unchanged && row.old">旧稿第 {{ row.old.number }} 行 / </template>当前稿第 {{ row.current.number }} 行</span>
            <span v-else class="version-line-label">当前稿 · 无对应行</span>
            <code v-if="row.current" dir="auto">{{ row.current.text || '（空行）' }}</code>
          </div>
        </li>
      </ol>
    </template>
  </section>
</template>

<style scoped>
.version-compare { margin-block: 16px; min-width: 0; color: var(--blog-ink-muted); font-size: .9rem; line-height: 1.65; overflow-wrap: anywhere; }
.version-compare h2 { font-size: 1.15rem; color: var(--blog-ink-strong); }
.version-compare textarea { display: block; box-sizing: border-box; width: 100%; margin-top: 4px; resize: vertical; }
.version-compare :is(button, textarea) { min-height: 44px; min-width: 0; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); font: inherit; }
.version-compare :is(button, textarea, input):focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.version-compare button { cursor: pointer; }
.version-compare button:disabled { opacity: .65; cursor: default; }
.version-actions, .version-modes { display: flex; gap: 8px; flex-wrap: wrap; }
.version-modes { min-inline-size: 0; padding: 0; border: 0; }
.version-modes label { min-height: 44px; display: inline-flex; align-items: center; gap: 4px; padding-inline-end: 12px; cursor: pointer; }
.version-diff { list-style: none; margin: 8px 0 0; padding: 0; }
.version-row { display: grid; grid-template-columns: minmax(0, 1fr); }
.is-split .version-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.version-cell { min-width: 0; padding: 6px 10px; border: 1px solid var(--blog-line); color: var(--blog-ink-strong); }
.version-cell.is-added { background: rgb(34 197 94 / .1); }
.version-cell.is-removed { background: rgb(244 63 94 / .1); }
.version-line-label { display: block; font-size: .8rem; font-weight: 600; }
.version-cell code { display: block; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 640px) {
  .is-split .version-row { grid-template-columns: minmax(0, 1fr); }
  .is-split .version-row + .version-row { margin-top: 8px; }
}
@media print { .version-compare { display: none; } }
</style>
