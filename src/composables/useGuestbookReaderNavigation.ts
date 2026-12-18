import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface ReaderNavigationOptions {
  ids: () => readonly number[]
  enabled: () => boolean
  context: () => unknown
  resolve: (id: number) => HTMLElement | null
  prepare?: (id: number) => void
  label: (id: number) => string
}

/** Explicit reader jumps only: filtering and data refresh never steal focus. */
export function useGuestbookReaderNavigation(options: ReaderNavigationOptions) {
  const activeId = ref<number | null>(null)
  const pending = ref(false)
  const message = ref('')
  let revision = 0
  let disposed = false

  const ids = computed(() => {
    const seen = new Set<number>()
    return options.ids().filter((id) => {
      if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) return false
      seen.add(id)
      return true
    })
  })
  const position = computed(() => activeId.value === null ? 0 : ids.value.indexOf(activeId.value) + 1)
  const total = computed(() => ids.value.length)
  const available = computed(() => options.enabled() && total.value > 0)

  function cancel(): void {
    revision++
    pending.value = false
    activeId.value = null
    message.value = ''
  }

  function isCurrent(request: number, id: number): boolean {
    return !disposed && request === revision && options.enabled()
      && ids.value.includes(id)
      && (typeof document === 'undefined' || !document.hidden)
  }

  function unavailable(): false {
    activeId.value = null
    pending.value = false
    message.value = '目标不在当前可见结果中；筛选条件未改变。'
    return false
  }

  function reducedMotion(): boolean {
    try {
      return typeof window === 'undefined'
        || typeof window.matchMedia !== 'function'
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      return true
    }
  }

  function usable(target: HTMLElement | null): target is HTMLElement {
    if (!target?.isConnected || typeof target.focus !== 'function') return false
    if (target.closest('[hidden], [inert]')) return false
    // A target hidden by a collapsed disclosure or CSS must not receive focus.
    return target.getClientRects().length > 0
  }

  async function goTo(id: number): Promise<boolean> {
    if (disposed) return false
    const request = ++revision
    pending.value = false
    message.value = ''
    if (!isCurrent(request, id)) return unavailable()
    pending.value = true
    try {
      options.prepare?.(id)
      // Expansion changes Vue's DOM asynchronously, including the three-reply preview.
      await nextTick()
      if (!isCurrent(request, id)) return false
      const target = options.resolve(id)
      if (!usable(target)) return unavailable()
      target.focus({ preventScroll: true })
      if (!isCurrent(request, id)) return false
      if (typeof document !== 'undefined' && document.activeElement !== target) return unavailable()
      target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' })
      activeId.value = id
      pending.value = false
      message.value = `已定位${options.label(id)}（${position.value}/${total.value}）。`
      return true
    } catch {
      if (isCurrent(request, id)) return unavailable()
      return false
    } finally {
      if (request === revision) pending.value = false
    }
  }

  function step(direction: 'prev' | 'next' = 'next'): Promise<boolean> {
    if (!available.value) {
      cancel()
      return Promise.resolve(unavailable())
    }
    const current = activeId.value === null ? -1 : ids.value.indexOf(activeId.value)
    const index = current < 0
      ? (direction === 'next' ? 0 : ids.value.length - 1)
      : (current + (direction === 'next' ? 1 : -1) + ids.value.length) % ids.value.length
    return goTo(ids.value[index]!)
  }

  watch(() => [options.enabled(), options.context(), ids.value.join(',')], cancel, { flush: 'sync' })
  function visibilityChanged(): void {
    if (document.hidden) cancel()
  }
  onMounted(() => document.addEventListener('visibilitychange', visibilityChanged))
  onBeforeUnmount(() => {
    disposed = true
    cancel()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibilityChanged)
  })

  return { activeId, pending, message, position, total, available, goTo, step, cancel }
}
