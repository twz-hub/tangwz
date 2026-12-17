import { onBeforeUnmount, ref } from 'vue'

export type CopyActionState = 'idle' | 'copying' | 'copied' | 'manual' | 'error'
export type CopyActionResult = 'copied' | 'manual' | 'failed' | 'stale'

export interface CopyActionMessages {
  success: string
  manual: string
  empty?: string
}

/**
 * Clipboard writes are an enhancement, not a requirement for copying useful text.
 * When the browser blocks the API, keep the exact payload visible and selectable.
 * The generation guard prevents a late permission prompt from replacing newer UI.
 */
export function useCopyActionFeedback() {
  const state = ref<CopyActionState>('idle')
  const message = ref('')
  const manualText = ref('')
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  function reset(): void {
    revision++
    clearTimer()
    state.value = 'idle'
    message.value = ''
    manualText.value = ''
  }

  function showManual(text: string, fallbackMessage: string): void {
    state.value = 'manual'
    message.value = fallbackMessage
    manualText.value = text
  }

  async function copyText(text: string, messages: CopyActionMessages): Promise<CopyActionResult> {
    if (disposed) return 'stale'
    reset()
    const requestRevision = revision
    const payload = typeof text === 'string' ? text : ''
    if (!payload.trim()) {
      state.value = 'error'
      message.value = messages.empty || '没有可复制的内容。'
      return 'failed'
    }

    state.value = 'copying'
    message.value = '正在尝试复制…'
    let copied = false
    try {
      let clipboard: Pick<Clipboard, 'writeText'> | undefined
      if (typeof navigator !== 'undefined') clipboard = navigator.clipboard
      if (typeof clipboard?.writeText === 'function') {
        await clipboard.writeText(payload)
        copied = true
      }
    } catch {
      // Permission denial and unsupported contexts share the same manual path.
    }

    if (disposed || requestRevision !== revision) return 'stale'
    if (!copied) {
      showManual(payload, messages.manual)
      return 'manual'
    }

    state.value = 'copied'
    message.value = messages.success
    timer = setTimeout(() => {
      if (disposed || requestRevision !== revision) return
      timer = undefined
      state.value = 'idle'
      message.value = ''
    }, 2600)
    return 'copied'
  }

  onBeforeUnmount(() => {
    disposed = true
    reset()
  })

  return { state, message, manualText, copyText, reset }
}
