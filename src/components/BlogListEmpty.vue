<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import EmptyState from './EmptyState.vue'
import { suggestLoadedBlogFilters } from '@/lib/blog-search-suggestions'
import type { SearchClause } from '@/lib/blog-search-filters'

const props = defineProps<{
  savedOnly: boolean
  hasSaved: boolean
  bookmarksUnavailable: boolean
  filtering: boolean
  hasPosts: boolean
  hasMore: boolean
  searching: boolean
  hasFacets: boolean
  query?: string
  hasResults?: boolean
  tags?: readonly { name: string; count: number }[]
  collections?: readonly { key: string; name: string; tag: string; kindLabel: string; count: number }[]
  clauses?: readonly SearchClause[]
  recover?: (clause: SearchClause) => readonly unknown[]
}>()
const emit = defineEmits<{ relax: []; showAll: []; edit: []; suggest: [suggestion: { kind: 'tag' | 'collection'; value: string }]; removeClause: [clause: SearchClause] }>()
// Reuse the parent's exact matcher, including local archive and bookmark scope.
// No planning runs until this existing empty-state chunk is actually mounted.
const recoveries = computed(() => {
  if (props.bookmarksUnavailable || props.hasResults || !props.recover) return []
  const choices = []
  for (const clause of (props.clauses ?? []).slice(0, 8)) {
    const count = props.recover(clause).length
    if (count) choices.push({ clause, count })
    if (choices.length === 3) break
  }
  return choices
})
const fieldLabels = { all: '全部范围', title: '标题', summary: '摘要', tags: '标签', author: '作者' }
const recoveryHost = ref<HTMLElement>()
watch(recoveries, next => {
  const active = document.activeElement
  const buttons = recoveryHost.value?.querySelectorAll<HTMLButtonElement>('.clause-recovery')
  const index = buttons ? Array.from(buttons).indexOf(active as HTMLButtonElement) : -1
  if (index < 0) return
  const focusedClause = buttons?.[index]?.dataset.recoveryClause
  if (!focusedClause || !next.some(row => recoveryClauseKey(row.clause) === focusedClause)) emit('edit')
})
let disposed = false
onScopeDispose(() => { disposed = true })
function recoveryClauseKey(clause: SearchClause): string {
  return JSON.stringify([clause.field, clause.excluded, clause.value])
}
function removeClause(clause: SearchClause): void {
  // Detached controls cannot remove a changed condition.
  if (!disposed && !props.bookmarksUnavailable && !props.hasResults && props.clauses?.includes(clause)
    && props.recover?.(clause).length) emit('removeClause', clause)
}
const suggestions = computed(() => {
  const query = props.query ?? ''
  if (props.bookmarksUnavailable || query.length > 80 || !query.trim() || props.hasResults || /[\ud800-\udfff]/u.test(query)) return []
  return suggestLoadedBlogFilters(query, false, props.tags ?? [], props.collections ?? [])
})
function suggestionKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(event.key)) return
  const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.suggestion-chip'))
  const current = buttons.indexOf(event.target as HTMLButtonElement)
  if (current < 0) return
  event.preventDefault()
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('edit')
    return
  }
  const last = buttons.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
    : event.key === 'ArrowDown' ? Math.min(last, current + 1) : Math.max(0, current - 1)
  buttons[next]?.focus({ preventScroll: true })
}
const message = computed(() => {
  if (props.savedOnly && props.bookmarksUnavailable) return '本机收藏状态尚未核实'
  if (props.savedOnly && !props.hasSaved) return '还没有收藏文章'
  if (props.filtering) return '已加载文章中没有匹配项'
  if (props.savedOnly) return props.hasMore ? '已加载范围内暂无收藏内容' : '收藏的文章目前没有公开内容'
  return '这里还没有公开的文章'
})
</script>

<template>
  <div>
    <EmptyState :text="message" />
    <p v-if="savedOnly && bookmarksUnavailable" role="status">存储恢复后，可重试读取收藏；此时列表不代表已核实的收藏内容。</p>
    <p v-else-if="filtering">试试其他年月、更短的关键词、换个已加载标签，或清除筛选重新浏览。</p>
    <div v-if="searching && !(savedOnly && bookmarksUnavailable)" class="search-recovery">
      <p>只查找标题、摘要、标签与作者，不搜索正文。<template v-if="hasMore">当前没有命中不代表全部文章都没有；继续查找仍只读取最多 3 批摘要。</template></p>
      <button v-if="hasFacets" class="tag-chip" type="button" @click="emit('relax')">保留关键词，移除标签／专栏／年月限制</button>
      <button v-if="savedOnly && hasSaved" class="tag-chip" type="button" @click="emit('showAll')">保留关键词，查看全部已加载文章</button>
      <button class="tag-chip" type="button" @click="emit('edit')">修改关键词</button>
    </div>
    <div v-if="recoveries.length" class="search-recovery">
      <p>逐项放宽附加条件：下列操作仅移除所示一条，其余关键词、标签、合集、收藏、年月与排序保持不变；只统计当前已加载摘要，不自动继续查找。</p>
      <ul ref="recoveryHost" class="search-suggestions" aria-label="可单独放宽的附加条件">
        <li v-for="{ clause, count } in recoveries" :key="recoveryClauseKey(clause)">
          <button class="tag-chip clause-recovery" type="button" :data-recovery-clause="recoveryClauseKey(clause)" @click="removeClause(clause)">仅移除「{{ clause.excluded ? '排除' : '包含' }} · {{ fieldLabels[clause.field] }} · {{ clause.value }}」· 已加载 {{ count }} 篇</button>
        </li>
      </ul>
    </div>
    <p v-if="savedOnly && !hasSaved && !bookmarksUnavailable">先浏览文章，点击书签即可加入本机收藏。</p>
    <p v-if="!savedOnly && !hasPosts">新的文字还在路上，可以先去主页逛逛。</p>
  </div>
  <ul v-if="suggestions.length" class="search-suggestions" aria-label="已加载标签建议" aria-description="上下键移动，Home／End 到首尾；Enter 或空格选用，Escape 返回搜索框。" @keydown="suggestionKeydown">
    <li v-for="suggestion in suggestions" :key="`${suggestion.kind}:${suggestion.value}`">
      <button class="tag-chip suggestion-chip" type="button" :aria-label="`按已加载${suggestion.kind === 'collection' ? '专栏或系列' : '标签'}筛选：${suggestion.label}，${suggestion.count} 篇`" @click="emit('suggest', suggestion)">
        <span>{{ suggestion.label }}</span><span class="tag-count">{{ suggestion.count }}</span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.search-suggestions { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.suggestion-chip { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-width: 0; min-height: 48px; text-align: start; overflow-wrap: anywhere; }
.tag-count { margin-inline-start: 4px; font-size: 12px; color: var(--blog-ink-muted); font-variant-numeric: tabular-nums; }
.search-recovery { display: grid; gap: 10px; margin: 12px 0 18px; font-size: 13px; overflow-wrap: anywhere; }
.tag-chip {
  min-height: 44px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}
.tag-chip.suggestion-chip { min-height: 48px; }
.tag-chip.clause-recovery { width: 100%; min-height: 48px; text-align: start; white-space: normal; overflow-wrap: anywhere; }
.tag-chip:hover { background: var(--glass-hover); }
.tag-chip:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
