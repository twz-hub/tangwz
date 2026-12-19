import { onBeforeUnmount, onMounted, ref, shallowRef, type Component } from 'vue'

type GuideStage = 'idle' | 'loading' | 'ready' | 'error'

/** An explicitly opened guide is the only caller of the optional chunk loader. */
export function useAboutSiteGuidePanel(load: () => Promise<Component>) {
  const open = ref(false)
  const stage = ref<GuideStage>('idle')
  const component = shallowRef<Component>()
  const trigger = ref<HTMLElement | null>(null)
  const region = ref<HTMLElement | null>(null)
  let request = 0
  let disposed = false

  async function ensureLoaded(): Promise<void> {
    if (disposed || !open.value || stage.value === 'loading' || component.value) return
    const current = ++request
    stage.value = 'loading'
    try {
      const loaded = await load()
      if (disposed || !open.value || current !== request) return
      component.value = loaded
      stage.value = 'ready'
    } catch {
      if (disposed || !open.value || current !== request) return
      stage.value = 'error'
    }
  }

  function setOpen(value: boolean): void {
    if (disposed || value === open.value) return
    if (value && typeof document !== 'undefined' && document.hidden) return
    open.value = value
    if (value) {
      void ensureLoaded()
      return
    }
    request++
    if (stage.value === 'loading' || stage.value === 'error') stage.value = 'idle'
  }

  function retry(): Promise<void> {
    if (!open.value || disposed || stage.value !== 'error') return Promise.resolve()
    // The retry button is about to be replaced; retain a stable Escape target.
    if (typeof document !== 'undefined' && region.value?.contains(document.activeElement)) {
      region.value.focus({ preventScroll: true })
    }
    stage.value = 'idle'
    return ensureLoaded()
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!open.value || event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    if (trigger.value?.isConnected) trigger.value.focus({ preventScroll: true })
  }

  function onVisibilityChange(): void {
    if (document.hidden) setOpen(false)
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange)
  })
  onBeforeUnmount(() => {
    disposed = true
    request++
    open.value = false
    stage.value = 'idle'
    component.value = undefined
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return { open, stage, component, trigger, region, setOpen, retry, onKeydown }
}
