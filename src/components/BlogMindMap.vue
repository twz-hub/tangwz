<script setup lang="ts">
import { defineComponent, h, nextTick, onBeforeUnmount, shallowRef, watch, type PropType } from 'vue'
import { buildBlogMindMap, type MindMapHeading, type MindMapOutline } from '@/lib/blog-mind-map'

const props = defineProps<{ slug: string; body: HTMLElement | null; content: string }>()
// The parent owns router/hash updates and focusing/scrolling the original heading.
// IDs remain opaque strings: never interpolate them into a document selector.
const emit = defineEmits<{ navigate: [id: string] }>()
const outline = shallowRef<MindMapOutline>({ roots: [], count: 0, truncated: false, titlesTruncated: false })
const error = shallowRef(false)
let generation = 0
let disposed = false

function rebuild(): void {
  try {
    outline.value = buildBlogMindMap(props.body)
    error.value = false
  } catch {
    outline.value = { roots: [], count: 0, truncated: false, titlesTruncated: false }
    error.value = true
  }
}
rebuild()
watch([() => props.slug, () => props.body, () => props.content], async () => {
  const expected = ++generation
  outline.value = { roots: [], count: 0, truncated: false, titlesTruncated: false }
  error.value = false
  // Content props can change before v-html patches the article DOM.
  await nextTick()
  if (!disposed && expected === generation) rebuild()
}, { flush: 'sync' })
onBeforeUnmount(() => {
  disposed = true
  generation++
  outline.value = { roots: [], count: 0, truncated: false, titlesTruncated: false }
  error.value = false
})

function navigate(id: string): void {
  const includes = (nodes: MindMapHeading[]): boolean => nodes.some(node => node.id === id || includes(node.children))
  if (!disposed && props.body?.isConnected && includes(outline.value.roots)) emit('navigate', id)
}

// Native nested lists preserve the outline for assistive technology without
// imposing a custom ARIA tree keyboard model. The depth is at most four levels.
const MindMapBranches = defineComponent({
  name: 'MindMapBranches',
  props: { nodes: { type: Array as PropType<MindMapHeading[]>, required: true } },
  emits: { navigate: (_id: string) => true },
  setup(branchProps, { emit: branchEmit }) {
    const branch = (nodes: MindMapHeading[]): ReturnType<typeof h> => h('ul', { class: 'mind-map-branches', role: 'list' }, nodes.map(node =>
      h('li', { key: node.id }, [
        h('button', { type: 'button', onClick: () => branchEmit('navigate', node.id) }, node.title),
        ...(node.children.length ? [branch(node.children)] : []),
      ]),
    ))
    return () => branch(branchProps.nodes)
  },
})
</script>

<template>
  <section class="blog-mind-map" aria-label="文章思维导图">
    <h2>文章思维导图</h2>
    <p>按正文现有的一至四级标题组织；连线仅表示标题层级，不推断概念关系。选择标题可返回原文。</p>
    <p v-if="error" role="status">暂时无法读取标题，请收起后重试。</p>
    <nav v-else-if="outline.count" aria-label="文章标题层级">
      <MindMapBranches :nodes="outline.roots" @navigate="navigate" />
    </nav>
    <p v-else>本文没有可导航的一至四级标题。</p>
    <p v-if="outline.titlesTruncated">过长标题已缩略至 240 个字符以内；完整标题请在原文阅读。</p>
    <p v-if="outline.truncated" role="status">导图已截断：最多展示前 80 个有效标题，且只扫描正文前 20,000 个节点；后续内容请在原文阅读。</p>
  </section>
</template>

<style scoped>
.blog-mind-map { min-width: 0; margin-top: 18px; padding: 16px; border: 1px solid var(--blog-line); border-radius: 10px; color: var(--blog-ink); overflow-wrap: anywhere; }
h2 { margin: 0; font-size: 1rem; color: var(--blog-ink-strong); }
p { margin-block: 10px; font-size: .85rem; line-height: 1.6; color: var(--blog-ink-muted); }
nav { min-width: 0; }
/* One neutral connector color. Labels carry all information; color encodes none. */
:deep(.mind-map-branches) { list-style: none; margin: 0; padding: 0; min-width: 0; }
:deep(.mind-map-branches .mind-map-branches) { margin-inline-start: 12px; padding-inline-start: 16px; border-inline-start: 1px solid var(--blog-line); }
:deep(.mind-map-branches li) { position: relative; min-width: 0; padding-block: 4px; }
:deep(.mind-map-branches .mind-map-branches > li::before) { content: ''; position: absolute; inset-inline-start: -16px; top: 26px; width: 16px; border-block-start: 1px solid var(--blog-line); pointer-events: none; }
:deep(.mind-map-branches button) { display: block; min-height: 44px; min-width: 44px; max-width: 100%; padding: 10px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; line-height: 1.5; text-align: start; white-space: normal; overflow-wrap: anywhere; cursor: pointer; }
:deep(.mind-map-branches button:hover) { background: var(--glass-hover); }
:deep(.mind-map-branches button:focus-visible) { outline: 2px solid var(--blog-ink-strong); outline-offset: 2px; }
@media (max-width: 480px) {
  .blog-mind-map { padding: 12px; }
  :deep(.mind-map-branches .mind-map-branches) { margin-inline-start: 4px; padding-inline-start: 12px; }
  :deep(.mind-map-branches .mind-map-branches > li::before) { inset-inline-start: -12px; width: 12px; }
}
@media (forced-colors: active) {
  :deep(.mind-map-branches .mind-map-branches), :deep(.mind-map-branches .mind-map-branches > li::before), :deep(.mind-map-branches button) { border-color: CanvasText; }
}
@media print { .blog-mind-map { display: none !important; } }
</style>
