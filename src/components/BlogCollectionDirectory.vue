<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PostSummary } from '@/lib/api'
import { loadedBlogCollectionDirectory } from '@/lib/blog-collection-directory'

const props = defineProps<{
  posts: readonly PostSummary[]
  collection: { tag: string; kindLabel: string; name: string }
  formatDate: (ts: number) => string
}>()

// The parent keys this instance by tag. Loading another page keeps the expanded rows.
const directory = computed(() => loadedBlogCollectionDirectory(props.posts, props.collection.tag))
const limit = ref(12)
</script>

<template>
  <details class="archive-disclosure collection-directory">
    <summary>{{ collection.kindLabel }}专题目录 · {{ collection.name }}（已加载 {{ directory.length }} 篇）</summary>
    <p>按发布日期从早到晚排列，非章节顺序。仅含已加载公开摘要，可能缺少部分文章。目录独立于关键词、收藏和年月筛选。</p>
    <ol class="collection-directory-list" aria-label="已加载合集专题目录">
      <li v-for="item in directory.slice(0, limit)" :key="item.slug">
        <RouterLink :to="{ name: 'blog-post', params: { slug: item.slug } }">{{ item.title || item.slug }}</RouterLink>
        <span>{{ formatDate(item.created_at) }}</span>
      </li>
    </ol>
    <p v-if="!directory.length">已加载范围尚无此合集文章，加载更多后再看看。</p>
    <button v-if="directory.length > limit" class="tag-chip" type="button" @click="limit += 12">展开更多已加载目录项</button>
  </details>
</template>

<style scoped>
summary, button, a { min-height: 44px; cursor: pointer; overflow-wrap: anywhere; }
summary { padding: 10px 12px; line-height: 24px; }
summary:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
p, span { color: var(--blog-ink-muted); font-size: 12.5px; line-height: 1.6; }
ol { padding-inline-start: 24px; }
li { padding-block: 4px; }
a { display: inline-flex; align-items: center; margin-inline-end: 12px; color: var(--blog-ink-strong); }
button { padding: 4px 12px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04); color: var(--text-normal); font-size: 12.5px; }
button:hover { background: var(--glass-hover); }
</style>
