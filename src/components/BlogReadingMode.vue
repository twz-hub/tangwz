<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import '@/styles/blog-print.css'

/** Mount inside .post-page's article. Pass both refs so a replaced body ends the mode. */
const props = defineProps<{
  root?: HTMLElement | null
  body?: HTMLElement | null
  articleKey: string
  sourceUrl?: string
}>()

const active = ref(false)
const toggleButton = ref<HTMLButtonElement>()
const notice = ref('')
let ownedRoot: HTMLElement | undefined
let previousAttribute: string | null = null
let returnFocus: HTMLElement | undefined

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

function toggleReadingMode(): void {
  if (active.value) { exitReadingMode(); return }
  const root = props.root
  if (!ready.value || !root || hasModal(root)) return
  previousAttribute = root.getAttribute('data-blog-reading-mode')
  returnFocus = toggleButton.value
  ownedRoot = root
  root.setAttribute('data-blog-reading-mode', 'true')
  root.addEventListener('keydown', onKeydown)
  active.value = true
  notice.value = ''
}

function onKeydown(event: KeyboardEvent): void {
  const root = ownedRoot
  if (!root || event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const target = event.target as HTMLElement | null
  if (!target || !root.contains(target) || target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="alertdialog"]') || hasModal(root)) return
  event.preventDefault()
  exitReadingMode()
}

function printArticle(): void {
  if (!ready.value || !props.root || hasModal(props.root)) return
  notice.value = ''
  try { window.print() }
  catch { notice.value = '浏览器未能打开打印对话框，请使用浏览器菜单重试。' }
}

watch([() => props.root, () => props.body, () => props.articleKey], () => {
  exitReadingMode(false)
  notice.value = ''
}, { flush: 'sync' })
onBeforeUnmount(() => exitReadingMode(false))
</script>

<template>
  <div class="blog-reading-tools">
    <div class="reading-mode-controls" role="group" aria-label="阅读与打印">
      <button ref="toggleButton" type="button" :disabled="!ready" :aria-pressed="active" @click="toggleReadingMode">{{ active ? '退出阅读模式' : '阅读模式' }}</button>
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
