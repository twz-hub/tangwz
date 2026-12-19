<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import '@/styles/blog-print.css'
import { captureBlogReadingPassage, resolveBlogReadingPassage } from '@/lib/blog-reading-viewport'

/** Mount inside .post-page's article. Pass both refs so a replaced body ends the mode. */
const props = defineProps<{
  root?: HTMLElement | null
  body?: HTMLElement | null
  articleKey: string
  sourceUrl?: string
  positionLocked?: boolean
  /** Route changes cancel an explicit reflow before router/hash positioning wins. */
  navigationKey?: string
}>()
const emit = defineEmits<{
  'layout-start': [owner: symbol]
  'layout-end': [owner: symbol, result: { preserved: boolean }]
}>()

const active = ref(false)
const toggleButton = ref<HTMLButtonElement>()
const notice = ref('')
let ownedRoot: HTMLElement | undefined
let previousAttribute: string | null = null
let returnFocus: HTMLElement | undefined
let reflowRevision = 0
let pendingReflow: AbortController | undefined
let reflowSettled: (() => void) | undefined

const ready = computed(() => Boolean(props.articleKey && props.root?.matches('.post-page') && props.body && props.root.contains(props.body)))
const source = computed(() => {
  if (!props.articleKey) return ''
  try {
    const url = new URL(props.sourceUrl || (typeof window !== 'undefined' ? window.location.href : ''))
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    // Print a stable source, never navigation fragments, private queries or credentials.
    return `${url.origin}${url.pathname}`
  } catch { return '' }
})

function hasModal(root: HTMLElement): boolean {
  return Boolean(root.closest('[inert]') || root.ownerDocument.querySelector('[aria-modal="true"]:not([hidden]):not([aria-hidden="true"]), dialog[open]'))
}

function exitReadingMode(restoreFocus = true): void {
  const root = ownedRoot
  if (root) {
    root.removeEventListener('keydown', onKeydown)
    if (previousAttribute === null) root.removeAttribute('data-blog-reading-mode')
    else root.setAttribute('data-blog-reading-mode', previousAttribute)
  }
  ownedRoot = undefined
  active.value = false
  const target = returnFocus
  returnFocus = undefined
  // Never steal focus from a teleported dialog or another page on replacement/unmount.
  if (restoreFocus && root && target?.isConnected && !hasModal(root) && root.contains(root.ownerDocument.activeElement)) {
    target.focus({ preventScroll: true })
  }
}

/** Explicit mode changes preserve the same visible text after the Vue chrome patch.
 * A cancellable post-patch settle handles the shorter/longer status copy at phone widths;
 * it is not a continuous resize listener and a newer mode/page action wins. */
function reflowMode(change: () => void): void {
  const body = props.body
  const root = props.root
  const key = props.articleKey
  if (props.positionLocked || !body || !root || !ready.value || (!active.value && hasModal(root))) return
  const revision = ++reflowRevision
  pendingReflow?.abort()
  pendingReflow = undefined
  reflowSettled?.()
  reflowSettled = undefined
  const anchor = hasModal(root) ? null : captureBlogReadingPassage(body, window.innerHeight)
  const controller = new AbortController()
  const owner = Symbol('reading-mode-reflow')
  pendingReflow = controller
  let settled = false
  const finish = (preserved: boolean) => {
    if (settled) return
    settled = true
    if (reflowSettled === cancel) reflowSettled = undefined
    emit('layout-end', owner, { preserved })
  }
  const cancel = () => finish(false)
  reflowSettled = cancel
  emit('layout-start', owner)
  try { change() }
  catch (error) {
    controller.abort()
    if (pendingReflow === controller) pendingReflow = undefined
    finish(false)
    throw error
  }
  void nextTick().then(() => {
    if (controller.signal.aborted || revision !== reflowRevision || pendingReflow !== controller) return
    let preserved = false
    try {
      if (anchor && props.body === body && props.root === root && props.articleKey === key && root.contains(body) && !props.positionLocked && !hasModal(root)) {
        const destination = resolveBlogReadingPassage(anchor, window.innerHeight, window.scrollY)
        if (destination) {
          window.scrollTo({ top: destination.top, behavior: 'instant' })
          preserved = true
        }
      }
    } finally {
      if (pendingReflow === controller) pendingReflow = undefined
      finish(preserved)
    }
  }, () => {
    if (pendingReflow !== controller) return
    pendingReflow = undefined
    finish(false)
  })
}

function toggleReadingMode(): void {
  reflowMode(() => {
    if (active.value) { exitReadingMode(); return }
    const root = props.root!
    previousAttribute = root.getAttribute('data-blog-reading-mode')
    returnFocus = toggleButton.value
    ownedRoot = root
    root.setAttribute('data-blog-reading-mode', 'true')
    root.addEventListener('keydown', onKeydown)
    active.value = true
    notice.value = ''
  })
}

function onKeydown(event: KeyboardEvent): void {
  const root = ownedRoot
  if (!root || props.positionLocked || event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const target = event.target as HTMLElement | null
  if (!target || !root.contains(target) || target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="alertdialog"]') || hasModal(root)) return
  event.preventDefault()
  reflowMode(() => exitReadingMode())
}

function printArticle(): void {
  if (!ready.value || !props.root || hasModal(props.root)) return
  notice.value = ''
  try { window.print() }
  catch { notice.value = '浏览器未能打开打印对话框，请使用浏览器菜单重试。' }
}

function cancelReflow(): void {
  reflowRevision++
  pendingReflow?.abort()
  pendingReflow = undefined
  reflowSettled?.()
  reflowSettled = undefined
}
watch(() => props.navigationKey, cancelReflow, { flush: 'sync' })
watch([() => props.root, () => props.body, () => props.articleKey], () => {
  cancelReflow()
  exitReadingMode(false)
  notice.value = ''
}, { flush: 'sync' })
onBeforeUnmount(() => {
  cancelReflow()
  exitReadingMode(false)
})
</script>

<template>
  <div class="blog-reading-tools">
    <div class="reading-mode-controls" role="group" aria-label="阅读与打印">
      <button ref="toggleButton" type="button" :disabled="!ready || positionLocked" :aria-pressed="active" @click="toggleReadingMode">{{ active ? '退出阅读模式' : '阅读模式' }}</button>
      <button type="button" :disabled="!ready" @click="printArticle">打印文章</button>
    </div>
    <p class="reading-mode-hint" role="status" aria-live="polite">{{ active ? '阅读模式仅在当前文章生效，已收起延伸推荐；导航与文章操作仍可使用。按 Esc 或按钮退出。' : '阅读模式减少干扰，不会保存偏好；打印将使用浏览器对话框。' }}</p>
    <p v-if="notice" class="reading-mode-hint" role="status">{{ notice }}</p>
    <p v-if="source" class="blog-print-source">原文地址：{{ source }}</p>
  </div>
</template>

<style scoped>
.blog-reading-tools { margin-block: 18px; min-width: 0; }
.reading-mode-controls { display: flex; flex-wrap: wrap; gap: 10px; }
.reading-mode-controls button { min-height: 44px; padding: 9px 14px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; cursor: pointer; }
.reading-mode-controls button:is(:hover, [aria-pressed='true']) { border-color: var(--blog-accent); color: var(--blog-accent-soft); }
.reading-mode-controls button:focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 3px; }
.reading-mode-controls button:disabled { opacity: .6; cursor: default; }
.reading-mode-hint { margin-top: 8px; color: var(--blog-ink-muted); font-size: .82rem; line-height: 1.6; overflow-wrap: anywhere; }
</style>
