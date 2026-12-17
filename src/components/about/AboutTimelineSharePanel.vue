<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import {
  buildAboutTimelineShareUrl,
  describeAboutTimelineShareFailure,
  describeAboutTimelineShareState,
  readAboutTimelineShareQuery,
  removeAboutTimelineShareQuery,
  validateAboutTimelineShareState,
  type AboutTimelineShareDecodeResult,
  type AboutTimelineShareState,
} from '@/lib/aboutTimelineShare'
import type { TimelineMilestone } from '@/lib/aboutTimeline'

const props = defineProps<{
  state: AboutTimelineShareState
  milestones: TimelineMilestone[]
}>()

const emit = defineEmits<{
  apply: [state: AboutTimelineShareState]
}>()
const route = useRoute()
const incoming = ref<AboutTimelineShareDecodeResult | null>(null)
const generatedUrl = ref('')
const feedback = ref('')
const processing = ref(false)
let feedbackTimer: ReturnType<typeof setTimeout> | null = null
let incomingHref = ''
let dismissedHref = ''
let lifecycleRevision = 0
let disposed = false

const incomingPreview = computed(() =>
  incoming.value?.ok ? describeAboutTimelineShareState(incoming.value.state, props.milestones) : [],
)
const invalidMessage = computed(() =>
  incoming.value && !incoming.value.ok
    ? describeAboutTimelineShareFailure(incoming.value.reason)
    : '',
)

function currentHref(): string {
  return typeof window === 'undefined' ? '' : window.location.href
}

function canInteract(event: MouseEvent): boolean {
  return event.isTrusted && !disposed && !(typeof document !== 'undefined' && document.hidden)
}

function clearFeedback(): void {
  if (feedbackTimer !== null) clearTimeout(feedbackTimer)
  feedbackTimer = null
  feedback.value = ''
}

function setFeedback(message: string): void {
  clearFeedback()
  if (disposed) return
  feedback.value = message
  feedbackTimer = setTimeout(() => {
    feedbackTimer = null
    if (!disposed) feedback.value = ''
  }, 3_000)
}

function invalidateGeneratedLink(): void {
  lifecycleRevision += 1
  processing.value = false
  generatedUrl.value = ''
}

function readIncomingLink(): void {
  invalidateGeneratedLink()
  clearFeedback()
  incoming.value = null
  incomingHref = ''
  const href = currentHref()
  if (!href || href === dismissedHref) return
  dismissedHref = ''
  let result: AboutTimelineShareDecodeResult
  try {
    result = readAboutTimelineShareQuery(new URL(href).search, props.milestones)
  } catch {
    result = { ok: false, reason: 'malformed' }
  }
  if (!result.ok && result.reason === 'missing') return
  incoming.value = result
  incomingHref = href
}

function createLink(event: MouseEvent): void {
  if (!canInteract(event)) return
  invalidateGeneratedLink()
  const url = buildAboutTimelineShareUrl(currentHref(), props.state, props.milestones)
  if (!url) {
    setFeedback('当前时间线状态无法安全编码，请先选择一个匹配的节点。')
    return
  }
  generatedUrl.value = url
  setFeedback('链接已生成；不含搜索文字，接收方的匹配范围可能比当前搜索结果更广。')
}

async function copyLink(event: MouseEvent): Promise<void> {
  if (!canInteract(event) || processing.value) return
  const target = generatedUrl.value
  if (!target || target !== buildAboutTimelineShareUrl(currentHref(), props.state, props.milestones)) {
    invalidateGeneratedLink()
    setFeedback('视图或地址已变化，请重新生成链接。')
    return
  }
  const revision = lifecycleRevision
  processing.value = true
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setFeedback('浏览器未提供剪贴板，请手动复制下方链接。')
      return
    }
    await navigator.clipboard.writeText(target)
    if (revision !== lifecycleRevision || disposed) return
    setFeedback('链接已复制。')
  } catch {
    if (revision === lifecycleRevision && !disposed) {
      setFeedback('复制失败，请手动复制下方链接。')
    }
  } finally {
    if (revision === lifecycleRevision) processing.value = false
  }
}

function clearIncomingState(message: string): void {
  invalidateGeneratedLink()
  incoming.value = null
  incomingHref = ''
  dismissedHref = currentHref()
  setFeedback(message)
}

function incomingAddressIsCurrent(): boolean {
  if (incomingHref && incomingHref === currentHref()) return true
  readIncomingLink()
  setFeedback('地址已变化，请重新检查链接预览。')
  return false
}

function applyIncoming(event: MouseEvent): void {
  if (!canInteract(event) || !incomingAddressIsCurrent()) return
  const result = incoming.value
  if (!result?.ok || !validateAboutTimelineShareState(result.state, props.milestones)) return
  const cleanedHref = removeAboutTimelineShareQuery(currentHref())
  if (!cleanedHref || typeof window === 'undefined') return
  try {
    // Clean first: a rejected history write must never partially apply a view.
    window.history.replaceState(window.history.state, '', cleanedHref)
  } catch {
    setFeedback('无法安全清理当前地址；未应用链接视图。')
    return
  }
  emit('apply', result.state)
  clearIncomingState('已应用链接视图；当前搜索词已清空，未包含的显示细节不会从链接恢复。')
}

function discardIncoming(event: MouseEvent): void {
  if (!canInteract(event) || !incomingAddressIsCurrent()) return
  clearIncomingState('暂不应用此视图；地址仍保留参数，可刷新后重新预览。')
}

function removeIncomingFromAddress(event: MouseEvent): void {
  if (!canInteract(event) || !incomingAddressIsCurrent()) return
  const nextHref = removeAboutTimelineShareQuery(currentHref())
  if (!nextHref || typeof window === 'undefined') return
  try {
    window.history.replaceState(window.history.state, '', nextHref)
    clearIncomingState('已从地址栏移除分享参数，当前时间线未应用该视图。')
  } catch {
    setFeedback('浏览器拒绝修改地址；页面状态未更改。')
  }
}

watch(
  () => props.state,
  () => {
    const hadGeneratedLink = Boolean(generatedUrl.value)
    invalidateGeneratedLink()
    if (hadGeneratedLink) setFeedback('视图状态已变化，请为新状态重新生成链接。')
  },
  { deep: true, flush: 'sync' },
)
watch(() => props.milestones, readIncomingLink, { deep: true, flush: 'sync' })
// Same-route SPA navigation does not fire popstate; observe router changes too.
watch(() => route.fullPath, readIncomingLink)

if (typeof window !== 'undefined') {
  readIncomingLink()
  window.addEventListener('popstate', readIncomingLink)
  window.addEventListener('hashchange', readIncomingLink)
}

onBeforeUnmount(() => {
  disposed = true
  invalidateGeneratedLink()
  clearFeedback()
  incoming.value = null
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', readIncomingLink)
    window.removeEventListener('hashchange', readIncomingLink)
  }
})
</script>

<template>
  <section class="share-panel glass-chip" aria-label="时间线视图分享">
    <div class="share-heading">
      <div>
        <h3>分享当前视图</h3>
        <p>链接包含筛选、展示模式与节点编号，不含搜索文字、节点正文或访问记录；这是公开可读的编码，不是加密。</p>
        <p>搜索条件不会传递；接收方预览后自行确认，可能看到比当前搜索更多的节点。</p>
      </div>
      <div class="share-actions">
        <button type="button" class="share-button" @click="createLink">生成链接</button>
        <button type="button" class="share-button" :disabled="!generatedUrl || processing" @click="copyLink">
          {{ processing ? '处理中…' : '复制链接' }}
        </button>
      </div>
    </div>
    <label v-if="generatedUrl" class="share-url-label">
      <span>可手动复制的链接</span>
      <input class="share-url" type="text" readonly :value="generatedUrl" aria-label="生成的时间线分享链接" />
    </label>
    <div v-if="incoming" class="incoming-preview">
      <template v-if="incoming.ok">
        <p class="incoming-note" role="status">发现待应用的视图链接；尚未应用链接设置，确认后会清空当前搜索词。</p>
        <h4>待应用视图预览</h4>
        <ul>
          <li v-for="line in incomingPreview" :key="line">{{ line }}</li>
        </ul>
      </template>
      <p v-else class="share-error" role="alert">{{ invalidMessage }}</p>
      <div class="share-actions">
        <button v-if="incoming.ok" type="button" class="share-button is-primary" @click="applyIncoming">应用此视图</button>
        <button type="button" class="share-button" @click="discardIncoming">暂不应用</button>
        <button type="button" class="share-button" @click="removeIncomingFromAddress">从地址栏移除</button>
      </div>
    </div>
    <p v-if="feedback" class="share-feedback" role="status">{{ feedback }}</p>
  </section>
</template>

<style scoped>
.share-panel { display: grid; min-width: 0; gap: 10px; padding: 12px 14px; border-radius: 14px; }
.share-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.share-heading > div { min-width: 0; }
.share-heading h3, .incoming-preview h4 { margin: 0; color: var(--text-strong); font-size: 13px; }
.share-heading p, .incoming-note, .share-feedback, .share-error { margin: 4px 0 0; color: var(--text-normal); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
.share-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.share-button { min-height: 44px; padding: 5px 11px; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; color: var(--text-normal); background: rgba(255,255,255,.045); cursor: pointer; }
.share-button:hover:not(:disabled) { color: var(--text-strong); border-color: rgba(165,180,252,.55); }
.share-button:focus-visible { color: var(--text-strong); border-color: rgba(165,180,252,.55); outline: 2px solid var(--accent); outline-offset: 2px; }
.share-button:disabled { opacity: .48; cursor: not-allowed; }
.share-button.is-primary { color: var(--text-strong); border-color: rgba(165,180,252,.55); background: rgba(99,102,241,.16); }
.share-url-label { display: grid; min-width: 0; gap: 5px; color: var(--text-normal); font-size: 12px; }
.share-url { box-sizing: border-box; width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid rgba(255,255,255,.12); border-radius: 9px; color: var(--text-strong); background: rgba(15,23,42,.55); font-size: 12px; }
.incoming-preview { display: grid; min-width: 0; gap: 8px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.1); }
.incoming-preview ul { display: grid; gap: 4px; margin: 0; padding-left: 20px; color: var(--text-normal); font-size: 12px; overflow-wrap: anywhere; }
.share-error { color: #fca5a5; }
@media (max-width: 560px) { .share-heading { align-items: flex-start; flex-direction: column; } .share-actions { width: 100%; } .share-button { flex: 1 1 auto; } }
</style>
