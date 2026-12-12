<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from 'vue'
import type { CoupleMoment, PostSummary } from '@/lib/api'
import { resolveProfile } from '@/composables/useSiteConfig'
import { fetchJson } from '@/utils'

const props = defineProps<{
  profileKey: string
  active: boolean
  posts: PostSummary[]
  postsStatus: 'loading' | 'ready' | 'empty' | 'error'
}>()
const titleId = useId()
const scopeId = useId()
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const MOMENT_LIMIT = 2
// 与 coupleListMomentsPaged 相同的公开 GET；该函数尚不接收 signal，故在此使用统一 fetchJson。
// 服务端仍返回 images（每条最多约 1.6 MB）。不渲染、不预取，也不把图片字节留在响应后的状态中。
type MomentExcerpt = Pick<CoupleMoment, 'id' | 'author' | 'content' | 'created_at'>
const moments = ref<MomentExcerpt[]>([])
const status = ref<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
let controller: AbortController | undefined
let revision = 0
let disposed = false

function reset(): void {
  revision += 1
  controller?.abort()
  controller = undefined
  moments.value = []
  status.value = 'idle'
}

watch(() => [props.profileKey, props.active], reset, { flush: 'sync' })
onUnmounted(() => {
  disposed = true
  reset()
})

async function loadPublicUpdates(): Promise<void> {
  // 一次成功读取后不补页、不自动刷新；仅失败可显式重试。同步守卫也阻止快速连点。
  if (disposed || !props.active || (status.value !== 'idle' && status.value !== 'error')) return
  const requestRevision = ++revision
  const requestProfile = props.profileKey
  const currentController = new AbortController()
  controller = currentController
  status.value = 'loading'
  const isCurrent = (): boolean => !disposed && props.active
    && !currentController.signal.aborted && revision === requestRevision
    && props.profileKey === requestProfile
  try {
    const data = await fetchJson<{ moments: CoupleMoment[] }>(
      `${API_BASE}/api/couple/moments?limit=${MOMENT_LIMIT}`,
      8000,
      { signal: currentController.signal, credentials: 'omit' },
    )
    if (!isCurrent()) return
    if (!Array.isArray(data.moments)) throw new Error('Invalid public updates')
    const page = data.moments.slice(0, MOMENT_LIMIT)
    if (page.some(moment => !moment || !Number.isSafeInteger(moment.id) || moment.id <= 0
      || typeof moment.author !== 'string' || typeof moment.content !== 'string'
      || typeof moment.created_at !== 'number')) throw new Error('Invalid public update')
    const ids = new Set<number>()
    moments.value = page.filter(moment => {
      if (ids.has(moment.id)) return false
      ids.add(moment.id)
      return true
    }).map(moment => ({
      id: moment.id,
      author: moment.author,
      content: excerpt(moment.content, 280),
      created_at: moment.created_at,
    }))
    status.value = moments.value.length ? 'ready' : 'empty'
  } catch {
    if (isCurrent()) status.value = 'error'
  } finally {
    if (controller === currentController) controller = undefined
  }
}

function excerpt(value: string, limit: number): string {
  const chars = Array.from(value)
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : value
}

function validDate(timestamp: number): Date | undefined {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return undefined
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime()) ? date : undefined
}
function dateLabel(timestamp: number): string {
  const date = validDate(timestamp)
  if (!date) return '日期未提供'
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}
function authorLabel(author: string, kind: 'post' | 'moment'): string {
  if (author === 'tangwz' || author === 'lixq') return resolveProfile(author).name
  return kind === 'post' ? '博客作者' : '动态作者'
}

const entries = computed(() => [
  ...props.posts.slice(0, 3).map(post => ({
    key: `post:${post.slug}`, kind: 'post' as const, author: post.author,
    title: post.title, text: post.summary, timestamp: post.created_at,
    to: { name: 'blog-post', params: { slug: post.slug } },
  })),
  ...moments.value.map(moment => ({
    key: `moment:${moment.id}`, kind: 'moment' as const, author: moment.author,
    title: '公开动态', text: moment.content || '这条公开动态没有文字；首页不展示照片。',
    timestamp: moment.created_at, to: '/love',
  })),
].sort((a, b) => (validDate(b.timestamp)?.getTime() ?? 0) - (validDate(a.timestamp)?.getTime() ?? 0)))
</script>

<template>
  <section class="home-timeline" :aria-labelledby="titleId">
    <header class="timeline-header">
      <div>
        <p class="timeline-eyebrow">公开内容 · 有限时间线</p>
        <h2 :id="titleId">最近的片段</h2>
      </div>
      <button
        v-if="status === 'idle' || status === 'loading' || status === 'error'"
        type="button"
        class="timeline-load"
        :disabled="status === 'loading' || !active"
        :aria-describedby="scopeId"
        @click="loadPublicUpdates"
      >{{ status === 'loading' ? '正在读取…' : status === 'error' ? '重试公开动态' : '加载公开动态' }}</button>
    </header>
    <p :id="scopeId" class="timeline-scope">
      点击后合并上方最多 3 篇公开文章与两人最新一页动态（最多 2 条），按发布时间排列，不代表完整历史。不读取私密内容。
      首页不显示或预加载动态照片，但现有接口仍会随响应传输图片数据，每条最多约 1.6 MB；省流时可不加载。
    </p>
    <div class="timeline-content" :aria-busy="status === 'loading'">
      <p class="timeline-state" role="status">
        <template v-if="status === 'idle'">公开动态尚未读取，由你决定是否加载。</template>
        <template v-else-if="status === 'loading'">正在读取这一小页公开动态…</template>
        <template v-else-if="status === 'error'">公开动态暂时无法读取，可重试；下方仅保留本次已读取的文章。</template>
        <template v-else-if="status === 'empty'">本次动态页为空；下方仅展示已读取的文章，不自动补页。</template>
        <template v-else>本次已读取 {{ moments.length }} 条公开动态，不再补页或自动刷新。</template>
      </p>
      <template v-if="status !== 'idle'">
        <p v-if="postsStatus === 'loading'" class="timeline-state">文章摘要仍在读取，动态结果不受影响。</p>
        <p v-else-if="postsStatus === 'error'" class="timeline-state">文章摘要暂不可用，时间线仅含本次成功读取的动态。</p>
        <p v-else-if="postsStatus === 'empty'" class="timeline-state">本次没有公开文章摘要。</p>
        <ol v-if="entries.length" class="timeline-list">
          <li v-for="entry in entries" :key="entry.key">
            <div class="timeline-meta">
              <span>{{ entry.kind === 'post' ? '博客文章' : '情侣空间 · 公开动态' }}</span>
              <span>{{ authorLabel(entry.author, entry.kind) }}</span>
              <time :datetime="validDate(entry.timestamp)?.toISOString()">{{ dateLabel(entry.timestamp) }}</time>
            </div>
            <RouterLink class="timeline-link" :to="entry.to">
              <h3>{{ entry.title }}</h3>
              <span v-if="entry.kind === 'moment'" class="timeline-destination">前往情侣空间</span>
            </RouterLink>
            <p v-if="entry.text" class="timeline-excerpt">{{ entry.text }}</p>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>

<style scoped>
.home-timeline {
  grid-column: 1 / -1;
  min-width: 0;
  contain: layout style;
  padding-top: var(--home-space-5);
  border-top: 1px solid var(--home-ink-line);
  color: var(--home-ink);
  text-shadow: 0 2px 12px var(--home-ink-shadow);
}
.timeline-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--home-space-3); }
.timeline-eyebrow { margin-bottom: var(--home-space-2); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
h2 { color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; line-height: var(--home-leading-tight); }
.timeline-load {
  min-height: 44px;
  max-width: 100%;
  padding: 8px 14px;
  border: 1px solid var(--home-ink-line);
  border-radius: 6px;
  background: transparent;
  color: var(--home-ink);
  font: inherit;
  cursor: pointer;
}
.timeline-load:disabled { cursor: default; }
.timeline-scope,.timeline-state,.timeline-meta,.timeline-destination { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.timeline-scope { margin-top: var(--home-space-3); }
.timeline-state { margin-top: var(--home-space-2); }
.timeline-list { list-style: none; margin: var(--home-space-4) 0 0; padding: 0 0 0 var(--home-space-4); border-left: 1px solid var(--home-ink-line); }
.timeline-list li { min-width: 0; padding-bottom: var(--home-space-5); }
.timeline-meta { display: flex; flex-wrap: wrap; gap: 4px var(--home-space-3); }
.timeline-meta time { font-family: var(--home-font-mono); font-variant-numeric: tabular-nums; }
.timeline-link { display: flex; flex-wrap: wrap; align-items: center; gap: 4px var(--home-space-3); min-height: 44px; border-radius: 4px; color: var(--home-ink-strong); }
h3 { font-size: var(--home-size-body); font-weight: 500; }
.timeline-excerpt { white-space: pre-wrap; font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.home-timeline :is(p, h2, h3, span, time, button) { min-width: 0; overflow-wrap: anywhere; }
.timeline-load:focus-visible,.timeline-link:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.timeline-load:active,.timeline-link:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  .timeline-load:not(:disabled):hover,.timeline-link:hover { color: var(--home-accent-soft); }
}
</style>
