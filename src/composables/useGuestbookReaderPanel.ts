import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, type Component } from 'vue'

/** The reader's optional code is requested only by an explicit open/retry action. */
export function useGuestbookReaderPanel(load: () => Promise<Component>) {
  const open = ref(false)
  const stage = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const component = shallowRef<Component>()
  const trigger = ref<HTMLElement | null>(null)
  const region = ref<HTMLElement | null>(null)
  let revision = 0
  let disposed = false

  async function ensureLoaded(): Promise<void> {
    if (disposed || !open.value || stage.value === 'loading' || component.value
      || (typeof document !== 'undefined' && document.hidden)) return
    const request = ++revision
    const active = typeof document === 'undefined' ? null : document.activeElement
    const restorePanelFocus = active !== null && Boolean(region.value?.contains(active))
    stage.value = 'loading'
    try {
      if (restorePanelFocus) {
        await nextTick()
        if (disposed || !open.value || request !== revision
          || (typeof document !== 'undefined' && document.hidden)) return
        if (region.value?.isConnected) region.value.focus({ preventScroll: true })
      }
      const loaded = await load()
      if (disposed || !open.value || request !== revision
        || (typeof document !== 'undefined' && document.hidden)) return
      component.value = loaded
      stage.value = 'ready'
    } catch {
      if (disposed || !open.value || request !== revision) return
      stage.value = 'error'
    }
  }

  async function close(restoreFocus = false): Promise<void> {
    if (!open.value) return
    const active = typeof document === 'undefined' ? null : document.activeElement
    const returnFocus = restoreFocus || (active !== null && Boolean(region.value?.contains(active)))
    open.value = false
    const request = ++revision
    if (stage.value === 'loading' || stage.value === 'error') stage.value = 'idle'
    await nextTick()
    if (disposed || open.value || request !== revision || !returnFocus
      || (typeof document !== 'undefined' && document.hidden)) return
    if (trigger.value?.isConnected) trigger.value.focus({ preventScroll: true })
  }

  function toggle(): void {
    if (disposed || (typeof document !== 'undefined' && document.hidden)) return
    if (open.value) {
      void close()
    } else {
      open.value = true
      void ensureLoaded()
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!open.value || event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    void close(true)
  }

  function onVisibilityChange(): void {
    if (document.hidden) void close()
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange))
  onBeforeUnmount(() => {
    disposed = true
    revision++
    open.value = false
    component.value = undefined
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return { open, stage, component, trigger, region, toggle, close, retry: ensureLoaded, onKeydown }
}
