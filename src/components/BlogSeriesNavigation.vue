<script setup lang="ts">
import { computed, defineAsyncComponent, ref, useId, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { PostSummary } from '@/lib/api'
import { deriveBlogSeries, rankLoadedBlogRecommendations, type BlogSeriesCurrentPost } from '@/lib/blog-series-navigation'

const BlogSeriesProgress = defineAsyncComponent(() => import('@/components/BlogSeriesProgress.vue'))
const props = defineProps<{
  slug: string
  title: string
  tags: string
  createdAt: number
  posts: PostSummary[]
  loading?: boolean
  error?: boolean
}>()

const titleId = useId()
const selectId = useId()
const scopeId = useId()
const selectedTag = ref('')
const progressOpen = ref(false)
const recommendationsOpen = ref(false)
const current = computed<BlogSeriesCurrentPost>(() => ({
  slug: props.slug,
  title: props.title,
  tags: props.tags,
  createdAt: props.createdAt,
}))
const recommendations = computed(() => rankLoadedBlogRecommendations(current.value, props.posts))
const groups = computed(() => deriveBlogSeries(current.value, props.posts))
const selectedGroup = computed(() => groups.value.find(group => group.tag === selectedTag.value) ?? groups.value[0])
const selectedPosition = computed(() => {
  const posts = selectedGroup.value?.posts ?? []
  const index = posts.findIndex(item => item.isCurrent)
  return index < 0 ? null : {
    current: index + 1,
    total: posts.length,
    previous: posts[index - 1],
    next: posts[index + 1],
  }
})

watch(() => props.slug, () => {
  selectedTag.value = ''
  progressOpen.value = false
  recommendationsOpen.value = false
}, { flush: 'sync' })
watch(groups, value => {
  if (!value.some(group => group.tag === selectedTag.value)) selectedTag.value = value[0]?.tag ?? ''
}, { immediate: true })

function selectSeries(event: Event): void {
  const input = event.target as HTMLSelectElement
  if (groups.value.some(group => group.tag === input.value)) selectedTag.value = input.value
  else input.value = selectedGroup.value?.tag ?? ''
}
</script>

<template>
  <section class="series-navigation" :aria-labelledby="titleId" :aria-busy="!!loading">
    <details class="series-disclosure" open>
      <summary class="series-summary">
        <span :id="titleId">系列目录</span>
        <span class="series-summary-hint">已加载范围</span>
      </summary>
      <div class="series-content">
        <p v-if="loading" class="series-state" role="status">正在整理已加载的近期文章摘要；不会额外请求。</p>
        <p v-if="error" class="series-state" role="status">近期文章摘要加载失败。以下目录仅来自当前文章与已成功加载的摘要。</p>
        <p v-if="!groups.length && !loading" class="series-state" role="status">当前文章没有可用的系列目录。</p>
        <template v-if="groups.length">
          <label class="series-picker" :for="selectId">
            选择系列
            <select :id="selectId" :aria-describedby="scopeId" :value="selectedGroup?.tag ?? ''" @change="selectSeries">
              <option v-for="group in groups" :key="group.tag" :value="group.tag">{{ group.label }} · 已加载 {{ group.posts.length }} 项</option>
            </select>
          </label>
          <template v-if="selectedGroup">
            <p :id="scopeId" class="series-scope">{{ selectedGroup.scopeLabel }}。{{ selectedGroup.orderLabel }}；日期顺序不代表编辑章节顺序。不会推断未加载文章或完整篇数。</p>
            <p v-if="selectedPosition" class="series-position" role="status">当前文章位于本系列已加载目录第 {{ selectedPosition.current }} / {{ selectedPosition.total }} 项；按发布日期排序，不代表章节顺序或完整系列进度。</p>
            <nav v-if="selectedPosition" class="series-adjacent" aria-label="本系列已加载目录相邻文章">
              <RouterLink v-if="selectedPosition.previous" class="series-link series-step" :to="selectedPosition.previous.to">
                <span>已加载上一项</span>
                <span>{{ selectedPosition.previous.title || selectedPosition.previous.slug }}</span>
              </RouterLink>
              <span v-else class="series-boundary">已加载目录中没有上一项</span>
              <RouterLink v-if="selectedPosition.next" class="series-link series-step" :to="selectedPosition.next.to">
                <span>已加载下一项</span>
                <span>{{ selectedPosition.next.title || selectedPosition.next.slug }}</span>
              </RouterLink>
              <span v-else class="series-boundary">已加载目录中没有下一项</span>
            </nav>
            <ol class="series-list" role="list" aria-label="本系列已加载文章目录">
              <li v-for="(item, index) in selectedGroup.posts" :key="item.slug" :class="{ 'is-current': item.isCurrent }">
                <span class="series-index" aria-hidden="true">{{ index + 1 }}</span>
                <span v-if="item.isCurrent" class="series-current" aria-current="page">
                  <span class="series-entry-title">{{ item.title || item.slug }}</span>
                  <span class="series-current-label">正在阅读</span>
                </span>
                <RouterLink v-else :to="item.to" class="series-link">{{ item.title || item.slug }}</RouterLink>
                <time v-if="item.createdAt !== null" class="series-date" :datetime="new Date(item.createdAt).toISOString()">{{ new Date(item.createdAt).toLocaleDateString() }}</time>
                <span v-else class="series-date">日期未知</span>
              </li>
            </ol>
            <button type="button" class="progress-toggle" :aria-expanded="progressOpen" @click="progressOpen = !progressOpen">{{ progressOpen ? '收起' : '查看' }}本系列本机阅读位置</button>
            <BlogSeriesProgress v-if="progressOpen" :key="selectedGroup.tag" :posts="selectedGroup.posts" />
            <RouterLink class="series-collection" :to="selectedGroup.collectionTo">查看此系列标签下的文章</RouterLink>
          </template>
        </template>
        <section v-if="recommendations.length" class="series-recommendations" aria-label="已加载摘要的延伸推荐">
          <button type="button" class="progress-toggle" :aria-expanded="recommendationsOpen" @click="recommendationsOpen = !recommendationsOpen">{{ recommendationsOpen ? '收起' : '查看' }}延伸推荐（{{ recommendations.length }} 篇）</button>
          <p class="series-scope" v-if="recommendationsOpen">仅比较已加载的最多 12 篇公开摘要，最多推荐 3 篇；同系列或专栏优先，再按共同主题数、发布日期与文章标识排序，不额外请求。</p>
          <ul v-if="recommendationsOpen" role="list">
            <li v-for="recommendation in recommendations" :key="recommendation.post.slug">
              <RouterLink class="series-link" :to="{ name: 'blog-post', params: { slug: recommendation.post.slug } }">{{ recommendation.post.title || recommendation.post.slug }}</RouterLink>
              <span class="series-scope">{{ recommendation.reason }}</span>
            </li>
          </ul>
        </section>
      </div>
    </details>
  </section>
</template>

<style scoped>
.series-navigation { min-width: 0; margin-block: 20px; color: var(--blog-ink); }
.series-disclosure { border: 1px solid var(--blog-line); border-radius: 12px; background: var(--surface-0, rgba(9,14,28,.5)); }
.series-summary { display: flex; min-height: 44px; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding: 10px 14px; color: var(--blog-ink-strong); cursor: pointer; font-weight: 650; }
.series-summary-hint { color: var(--blog-ink-muted); font-size: .78rem; font-weight: 400; }
.series-content { padding: 0 14px 16px; }
.series-picker { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; color: var(--blog-ink-muted); font-size: .85rem; }
.series-picker select { min-width: min(100%, 220px); max-width: 100%; min-height: 44px; padding: 7px 10px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0, #111827); color: var(--blog-ink-strong); font: inherit; }
.series-scope, .series-state { margin: 10px 0; color: var(--blog-ink-muted); font-size: .82rem; line-height: 1.6; overflow-wrap: anywhere; }
.series-list { display: grid; gap: 2px; margin: 10px 0; padding: 0; list-style: none; }
.series-list li { display: grid; grid-template-columns: 2ch minmax(0, 1fr) auto; align-items: center; gap: 4px 12px; min-width: 0; padding: 4px; border-radius: 8px; }
.series-list li.is-current { background: color-mix(in srgb, var(--blog-line) 35%, transparent); }
.series-index { color: var(--blog-ink-muted); font-size: .78rem; font-variant-numeric: tabular-nums; text-align: right; }
.series-current { display: flex; min-height: 44px; min-width: 0; flex-wrap: wrap; align-items: center; gap: 4px 10px; color: var(--blog-ink-strong); font-weight: 700; overflow-wrap: anywhere; }
.series-current-label { color: var(--blog-ink-muted); font-size: .78rem; font-weight: 500; }
.series-entry-title { overflow-wrap: anywhere; }
.series-link, .series-collection { min-height: 44px; display: inline-flex; align-items: center; color: var(--blog-ink-strong); text-underline-offset: .2em; overflow-wrap: anywhere; }
.series-adjacent { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.series-step { flex: 1 1 180px; min-width: 44px; flex-direction: column; align-items: flex-start; justify-content: center; gap: 4px; padding: 8px; }
.series-step > span:first-child, .series-boundary { color: var(--blog-ink-muted); font-size: .82rem; }
.series-boundary { flex: 1 1 180px; align-self: center; overflow-wrap: anywhere; }
.series-date { color: var(--blog-ink-muted); font-size: .78rem; font-variant-numeric: tabular-nums; }
.series-collection { margin-top: 4px; }
.progress-toggle { display: block; min-height: 44px; margin-block: 10px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: transparent; font: inherit; cursor: pointer; }
.progress-toggle:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.series-recommendations { border-top: 1px solid var(--blog-line); margin-top: 16px; padding-top: 12px; }
.series-recommendations h3 { font-size: .95rem; }
.series-recommendations ul { padding: 0; list-style: none; }
.series-recommendations li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.series-summary:focus-visible, select:focus-visible, a:focus-visible { outline: 2px solid var(--blog-ink-strong); outline-offset: 3px; }
@media (max-width: 520px) { .series-list li { grid-template-columns: 2ch minmax(0, 1fr); } .series-date { grid-column: 2; } }
@media (max-width: 420px) { .series-summary { align-items: flex-start; flex-direction: column; } }
@media print { .series-navigation { display: none !important; } }
</style>
