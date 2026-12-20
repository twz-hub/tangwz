<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { articleSearchQuery, markArticleSearch } from '@/lib/blog-article-search'

const props = defineProps<{ body?: HTMLElement | null; query: unknown; articleKey: string; disabled?: boolean }>()
const emit = defineEmits<{ ready: [] }>()
const query = computed(() => articleSearchQuery(props.query))
const count = ref(0)
const active = ref(-1)
const limited = ref(false)
let result: ReturnType<typeof markArticleSearch> | undefined
function clear(): void {
  result?.clear(); result = undefined; count.value = 0; active.value = -1; limited.value = false
}
let keyboardBody: HTMLElement | null = null
function keydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.key !== 'F3') return
  event.preventDefault()
  move(event.shiftKey ? -1 : 1)
}
function bodyKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (!target || typeof target.closest !== 'function' || !keyboardBody?.contains(target)) return
  const mark = target.closest('mark') as HTMLElement | null
  if (!mark || !result?.marks.includes(mark)) return
  keydown(event)
}
function scan(): void {
  const nextBody = query.value ? props.body ?? null : null
  if (keyboardBody !== nextBody) {
    keyboardBody?.removeEventListener('keydown', bodyKeydown)
    keyboardBody = nextBody
    keyboardBody?.addEventListener('keydown', bodyKeydown)
  }
  clear()
  if (props.body && query.value) {
    result = markArticleSearch(props.body, query.value)
    count.value = result.hits.length
    limited.value = result.limited
  }
  emit('ready')
}
watch([() => props.body, query, () => props.articleKey], scan, { immediate: true, flush: 'post' })
function move(direction: number): void {
  if (props.disabled || !result?.hits.length) return
  const hits = result.hits
  if (active.value >= 0) for (const mark of hits[active.value] ?? []) {
    mark.removeAttribute('aria-current')
    mark.removeAttribute('data-search-active')
  }
  active.value = active.value < 0 ? direction < 0 ? hits.length - 1 : 0 : (active.value + direction + hits.length) % hits.length
  const hit = hits[active.value]
  const primary = hit?.find(mark => mark.isConnected)
  if (!primary || !hit) return
  for (const mark of hit) {
    mark.setAttribute('data-search-active', 'true')
    if (mark === primary) mark.setAttribute('aria-current', 'true')
  }
  primary.scrollIntoView({ block: 'center', behavior: 'instant' })
  primary.focus({ preventScroll: true })
}
onBeforeUnmount(() => {
  keyboardBody?.removeEventListener('keydown', bodyKeydown)
  keyboardBody = null
  clear()
})
</script>

<template>
  <section v-if="query" class="article-search" aria-label="搜索结果正文定位" @keydown="keydown">
    <p>查找“{{ query }}” · <span role="status" aria-live="polite">{{ count ? `${active < 0 ? '尚未定位' : active + 1} / ${count} 处正文命中` : '正文中没有可定位命中，搜索结果可能来自标题、标签或摘要。' }}</span></p>
    <div v-if="count" class="article-search-actions">
      <button type="button" :disabled="disabled" @click="move(-1)">上一处</button>
      <button type="button" :disabled="disabled" @click="move(1)">{{ active < 0 ? '定位首处命中' : '下一处' }}</button>
      <span>查找区或正文命中获得焦点时可用 F3 / Shift+F3</span>
    </div>
    <p v-if="limited">正文较长，仅标记有限范围内最多 200 处命中。</p>
    <p>关键词在搜索列表中只匹配标题、摘要、标签和作者；本文正文定位按原文片段进行字面搜索。</p>
    <p>点击定位后才跳转，不覆盖书签、链接锚点或刷新后的阅读位置。</p>
  </section>
</template>

<style scoped>
.article-search { margin-block: 16px; padding: 12px 16px; border-inline-start: 3px solid var(--blog-accent); background: var(--surface-1); color: var(--blog-ink); font-size: .875rem; overflow-wrap: anywhere; }
p { margin: 4px 0; }
.article-search-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
button { min-height: 44px; padding: 8px 12px; background: transparent; color: var(--blog-ink-strong); border: 1px solid var(--blog-line); border-radius: 6px; cursor: pointer; font: inherit; }
button:focus-visible { outline: 2px solid var(--blog-accent); outline-offset: 3px; }
button:disabled { opacity: .5; cursor: default; }
:global(.markdown .article-search-hit) { background: var(--blog-accent-soft); color: var(--surface-0); scroll-margin-block: 120px; }
:global(.markdown .article-search-hit[data-search-active='true']) { outline: 2px solid var(--blog-ink-strong); outline-offset: 3px; }
@media print { .article-search { display: none; } }
</style>
