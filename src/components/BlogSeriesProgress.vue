<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { readReadingMemory, READING_MEMORY_KEY } from '@/lib/blog-reading-memory'
import { deriveBlogSeriesProgress } from '@/lib/blog-series-progress'

const props = defineProps<{ posts: readonly { slug: string; title: string; isCurrent?: boolean }[] }>()
const titleId = useId()
const scopeId = useId()
const progress = shallowRef<ReturnType<typeof deriveBlogSeriesProgress>>()
const view = ref('all')
const visibleItems = computed(() => progress.value?.items.filter(item => view.value === 'all'
  || (view.value === 'saved' ? item.record !== null : view.value === 'absent' ? !item.record && !item.unavailable : item.unavailable)) ?? [])
function changeView(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (['all', 'saved', 'absent', 'unavailable'].includes(value)) view.value = value
}
function refresh(): void {
  progress.value = deriveBlogSeriesProgress(props.posts, readReadingMemory)
}
function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== READING_MEMORY_KEY) return
  try {
    if (event.storageArea !== window.localStorage) return
  } catch { return }
  // Read the current bounded snapshot via the existing reader, never the event payload.
  refresh()
}
watch(() => props.posts, refresh, { immediate: true })
onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))
const target = (slug: string) => ({ name: 'blog-post', params: { slug } })
</script>

<template>
  <section v-if="progress" class="series-progress" :aria-labelledby="titleId" :aria-describedby="scopeId">
    <header><h3 :id="titleId">本系列的本机阅读位置</h3><button type="button" @click="refresh">刷新本机位置</button></header>
    <p :id="scopeId">仅查询目录中的 {{ progress.total }} 篇，有本机位置记录 {{ progress.recorded }} / {{ progress.total }} 篇。位置不代表读完；没有记录也不代表未读。只读本浏览器最近保留的进度，不新增记录或请求。</p>
    <p v-if="progress.sessionOnly" role="status">存储不可用或记录无效，仅显示本次会话仍可读取的位置。</p>
    <p v-if="progress.unavailable" role="status">部分本机位置暂不可读取，请刷新重试；不会视为没有阅读记录。</p>
    <nav class="progress-actions" aria-label="按本机系列位置继续阅读">
      <RouterLink v-if="progress.resume" :to="target(progress.resume.slug)">继续上次保留位置：{{ progress.resume.title || progress.resume.slug }}</RouterLink>
      <RouterLink v-if="progress.explore" :to="target(progress.explore.slug)">浏览无本机记录的一篇：{{ progress.explore.title || progress.explore.slug }}</RouterLink>
    </nav>
    <label :for="`${titleId}-view`">按本机记录状态浏览
      <select :id="`${titleId}-view`" :value="view" @change="changeView">
        <option value="all">全部目录项</option><option value="saved">有位置记录</option>
        <option value="absent">无位置记录</option><option value="unavailable">暂不可读取</option>
      </select>
    </label>
    <p role="status">当前显示 {{ visibleItems.length }} / {{ progress.total }} 项；筛选只改变列表，不会重新读取或写入记录。</p>
    <ul class="progress-list" role="list" aria-label="系列目录本机位置记录">
      <li v-for="item in visibleItems" :key="item.slug">
        <RouterLink :to="target(item.slug)">{{ item.title || item.slug }}{{ item.isCurrent ? '（当前文章）' : '' }}</RouterLink>
        <span>{{ item.unavailable ? '位置暂不可读取' : item.percent === null ? '无本机位置记录' : `位置 ${item.percent}%` }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.series-progress { margin-block: 16px; padding-block: 12px; border-block: 1px solid var(--blog-line); min-width: 0; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
h3 { margin: 0; margin-right: auto; font-size: .95rem; }
p { margin-block: 10px; font-size: .82rem; color: var(--blog-ink-muted); line-height: 1.65; overflow-wrap: anywhere; }
button, a { min-height: 44px; display: inline-flex; align-items: center; color: var(--blog-ink-strong); font: inherit; font-size: .85rem; overflow-wrap: anywhere; }
button { padding: 6px 10px; border: 1px solid var(--blog-line); border-radius: 8px; background: transparent; cursor: pointer; }
.progress-actions { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.progress-list { padding: 0; list-style: none; font-size: .82rem; }
li { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; margin-block: 8px; overflow-wrap: anywhere; }
li > span:last-child { color: var(--blog-ink-muted); }
a:focus-visible, button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
