<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import type { CoupleMoment, PostSummary } from '@/lib/api'
import { fetchJson } from '@/utils'
import HomeActivityWall from '@/components/HomeActivityWall.vue'

const props = defineProps<{
  profileKey: string
  active: boolean
  posts: PostSummary[]
  postsStatus: 'loading' | 'ready' | 'empty' | 'error'
  attempt: number
}>()
const emit = defineEmits<{ settled: [success: boolean] }>()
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
    emit('settled', true)
  } catch {
    if (isCurrent()) {
      status.value = 'error'
      emit('settled', false)
    }
  } finally {
    if (controller === currentController) controller = undefined
  }
}

// Home only mounts the results after an explicit request. A new attempt means an explicit retry.
watch(() => props.attempt, (attempt) => {
  if (attempt > 0) void loadPublicUpdates()
}, { immediate: true })

function excerpt(value: string, limit: number): string {
  const chars = Array.from(value)
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : value
}

</script>

<template>
  <div class="timeline-content" :aria-busy="status === 'loading'">
    <p class="timeline-state" role="status">
      <template v-if="status === 'loading'">正在读取这一小页公开动态…</template>
      <template v-else-if="status === 'error'">公开动态暂时无法读取，可重试；下方仅保留本次已读取的文章。</template>
      <template v-else-if="status === 'empty'">本次动态页为空；下方仅展示已读取的文章，不自动补页。</template>
      <template v-else-if="status === 'ready'">本次已读取 {{ moments.length }} 条公开动态，不再补页或自动刷新。</template>
    </p>
    <template v-if="status !== 'idle'">
      <p v-if="postsStatus === 'loading'" class="timeline-state">文章摘要仍在读取，动态结果不受影响。</p>
      <p v-else-if="postsStatus === 'error'" class="timeline-state">文章摘要暂不可用，时间线仅含本次成功读取的动态。</p>
      <p v-else-if="postsStatus === 'empty'" class="timeline-state">本次没有公开文章摘要。</p>
      <HomeActivityWall :posts="posts" :moments="moments" :posts-status="postsStatus" />
    </template>
  </div>
</template>

<style scoped>
.timeline-state,.timeline-meta,.timeline-destination { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.timeline-state { margin-top: var(--home-space-2); }
.timeline-list { list-style: none; margin: var(--home-space-4) 0 0; padding: 0 0 0 var(--home-space-4); border-left: 1px solid var(--home-ink-line); }
.timeline-list li { min-width: 0; padding-bottom: var(--home-space-5); }
.timeline-meta { display: flex; flex-wrap: wrap; gap: 4px var(--home-space-3); }
.timeline-meta time { font-family: var(--home-font-mono); font-variant-numeric: tabular-nums; }
.timeline-link { display: flex; flex-wrap: wrap; align-items: center; gap: 4px var(--home-space-3); min-height: 44px; border-radius: 4px; color: var(--home-ink-strong); }
h3 { font-size: var(--home-size-body); font-weight: 500; }
.timeline-excerpt { white-space: pre-wrap; font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.timeline-content :is(p, h3, span, time) { min-width: 0; overflow-wrap: anywhere; }
.timeline-link:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.timeline-link:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  .timeline-link:hover { color: var(--home-accent-soft); }
}
</style>
