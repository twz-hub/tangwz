import type { ObjectDirective } from 'vue'

const pending = new Set<HTMLElement>()
const firstScreen = new Set<HTMLElement>()
const undecided = new Set<HTMLElement>()
let observer: IntersectionObserver | undefined
let fallback: number | undefined
let frame: number | undefined
let decideFrame: number | undefined
let motionPreference: MediaQueryList | undefined

function release(): void {
  observer?.disconnect()
  observer = undefined
  if (fallback !== undefined) window.clearTimeout(fallback)
  if (frame !== undefined) window.cancelAnimationFrame(frame)
  if (decideFrame !== undefined) window.cancelAnimationFrame(decideFrame)
  fallback = frame = decideFrame = undefined
  firstScreen.clear()
  undecided.clear()
  motionPreference?.removeEventListener('change', onMotionChange)
  motionPreference = undefined
  document.removeEventListener('focusin', onFocus)
}

function makeVisible(el: HTMLElement, immediate = false): void {
  if (immediate) el.classList.remove('reveal')
  el.classList.add('is-visible')
}

function show(el: HTMLElement, immediate = false): void {
  if (!pending.delete(el)) return
  firstScreen.delete(el)
  observer?.unobserve(el)
  makeVisible(el, immediate)
  if (pending.size === 0) release()
}

function onMotionChange(): void {
  if (!motionPreference?.matches) return
  for (const el of pending) show(el, true)
}

function onFocus(event: FocusEvent): void {
  let el = event.target instanceof Element ? event.target : null
  while (el) {
    if (el instanceof HTMLElement && pending.has(el)) show(el, true)
    el = el.parentElement
  }
}

function queueFirstScreen(): void {
  if (frame !== undefined || firstScreen.size === 0) return
  frame = window.requestAnimationFrame(() => {
    const batch = [...firstScreen]
    firstScreen.clear()
    frame = window.requestAnimationFrame(() => {
      frame = undefined
      for (const el of batch) show(el)
      queueFirstScreen()
    })
  })
}

function watchPending(): void {
  if (fallback !== undefined) return
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  motionPreference.addEventListener('change', onMotionChange)
  document.addEventListener('focusin', onFocus)
  // 一批元素共用兜底；即使 IO 或动画帧被浏览器延迟，也不会永久透明。
  fallback = window.setTimeout(() => {
    for (const el of pending) show(el, true)
  }, 6000)
}

/** 挂载当帧只入队，下一帧统一读几何再分流首屏/观察器：v-for 逐项「写类名→读 rect」会把列表渲染变成 N 次强制布局。 */
function decide(el: HTMLElement): void {
  if (!pending.has(el)) return
  if (el.contains(document.activeElement)) {
    show(el, true)
    return
  }
  if (el.getBoundingClientRect().top < window.innerHeight) {
    firstScreen.add(el)
    queueFirstScreen()
  } else {
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) show(entry.target as HTMLElement)
      }
    }, { rootMargin: '0px 0px -6% 0px' })
    observer.observe(el)
  }
}

function scheduleDecide(): void {
  if (decideFrame !== undefined) return
  decideFrame = window.requestAnimationFrame(() => {
    decideFrame = undefined
    const batch = [...undecided]
    undecided.clear()
    for (const el of batch) decide(el)
  })
}

/** 全站共用一个观察器；首屏合并成双帧队列，错峰仍由 CSS --rd 控制。 */
export const reveal: ObjectDirective<HTMLElement> = {
  mounted(el) {
    el.classList.add('reveal')
    const reduceMotion = motionPreference?.matches
      ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion || !('IntersectionObserver' in window)) {
      makeVisible(el, true)
      return
    }

    pending.add(el)
    watchPending()
    undecided.add(el)
    scheduleDecide()
  },
  beforeUnmount(el) {
    pending.delete(el)
    firstScreen.delete(el)
    undecided.delete(el)
    observer?.unobserve(el)
    if (pending.size === 0) release()
  },
}
