<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'

const props = defineProps<{
  label: string
  scope: string
  articleKey: string
  returnTarget?: HTMLElement
}>()
const emit = defineEmits<{ open: []; close: []; focusReading: [] }>()
const id = useId()
const details = ref<HTMLDetailsElement>()
const summary = ref<HTMLElement>()
const expanded = ref(false)
let disposed = false
let revision = 0

function close(restoreFocus = false): void {
  revision++
  const wasOpen = expanded.value
  expanded.value = false
  if (details.value) details.value.open = false
  // Notify synchronously, before any outstanding tool import may resolve.
  if (wasOpen) emit('close')
  if (restoreFocus && !disposed) summary.value?.focus({ preventScroll: true })
}

function activate(event: MouseEvent): void {
  // Native keyboard activation also dispatches a click. Keep one activation
  // path so the children unmount immediately, not at a later toggle event.
  event.preventDefault()
  if (disposed || document.hidden) return
  if (expanded.value) {
    close()
    return
  }
  revision++
  expanded.value = true
  emit('open')
  if (details.value) details.value.open = true
}

function reconcile(): void {
  if (!details.value?.open) {
    close()
    return
  }
  // Do not open tools as a side effect of a restored/programmatic open attr.
  if (!expanded.value && details.value) details.value.open = false
}

function escape(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
    event.key !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !expanded.value) return
  // An editor, native chooser or nested modal owns its Escape handling.
  if ((event.target as HTMLElement | null)?.closest?.(
    'input,textarea,select,[contenteditable="true"],[role="dialog"],[aria-modal="true"]',
  )) return
  event.preventDefault()
  event.stopPropagation()
  close(true)
}

async function returnToReading(): Promise<void> {
  const target = props.returnTarget
  if (!target?.isConnected || disposed) return
  close()
  emit('focusReading')
  const current = revision
  // Folding tools changes the body's top. Focus only after that reflow.
  await nextTick()
  if (disposed || document.hidden || current !== revision || target !== props.returnTarget || !target.isConnected) return
  target.focus()
}

function hide(): void {
  if (document.hidden) close()
}
function pagehide(): void {
  close()
}
watch(() => props.articleKey, () => close(), { flush: 'sync' })
onMounted(() => {
  document.addEventListener('visibilitychange', hide)
  window.addEventListener('pagehide', pagehide)
})
onUnmounted(() => {
  disposed = true
  close()
  document.removeEventListener('visibilitychange', hide)
  window.removeEventListener('pagehide', pagehide)
})
</script>

<template>
  <details ref="details" class="blog-tool-disclosure" @toggle="reconcile" @keydown="escape">
    <summary ref="summary" :aria-controls="`${id}-tools`" :aria-expanded="expanded" @click="activate">
      {{ label }}
    </summary>
    <div v-if="expanded" :id="`${id}-tools`" class="tool-content" :aria-describedby="`${id}-scope`">
      <p :id="`${id}-scope`" class="tool-scope">{{ scope }}</p>
      <slot />
      <div class="tool-footer">
        <button v-if="returnTarget" type="button" @click="returnToReading">收起工具，回到正文</button>
        <button type="button" @click="close(true)">收起阅读工具</button>
      </div>
    </div>
  </details>
</template>

<style scoped>
.blog-tool-disclosure {
  min-width: 0;
  margin-top: 16px;
  border-block: 1px solid var(--blog-line);
  color: var(--blog-ink);
}
summary {
  min-height: 44px;
  padding: 10px 0;
  line-height: 24px;
  font-size: .88rem;
  color: var(--blog-ink-muted);
  overflow-wrap: anywhere;
  cursor: pointer;
}
summary:hover {
  color: var(--blog-ink-strong);
}
summary:focus-visible,
button:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 3px;
}
.tool-content {
  min-width: 0;
  padding-bottom: 14px;
}
.tool-scope {
  margin-bottom: 12px;
  font-size: .82rem;
  line-height: 1.65;
  color: var(--blog-ink-muted);
  overflow-wrap: anywhere;
}
.tool-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
button {
  min-width: 0;
  max-width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--blog-line);
  border-radius: 8px;
  color: var(--blog-ink-strong);
  background: var(--surface-0);
  line-height: 1.5;
  overflow-wrap: anywhere;
  cursor: pointer;
}
button:hover {
  background: var(--glass-hover);
}
@media (max-width: 560px) {
  .tool-footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
@media print {
  .blog-tool-disclosure {
    display: none;
  }
}
</style>
