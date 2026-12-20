<script setup lang="ts">
import { computed } from 'vue'
import EmptyState from './EmptyState.vue'

const props = defineProps<{
  savedOnly: boolean
  hasSaved: boolean
  bookmarksUnavailable: boolean
  filtering: boolean
  hasPosts: boolean
  hasMore: boolean
  searching: boolean
  hasFacets: boolean
}>()
const emit = defineEmits<{ relax: []; showAll: []; edit: [] }>()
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
    <p v-if="savedOnly && !hasSaved && !bookmarksUnavailable">先浏览文章，点击书签即可加入本机收藏。</p>
    <p v-if="!savedOnly && !hasPosts">新的文字还在路上，可以先去主页逛逛。</p>
  </div>
</template>

<style scoped>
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
}
.tag-chip:hover { background: var(--glass-hover); }
.tag-chip:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
