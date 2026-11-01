import type { ObjectDirective } from 'vue'

const cleanup = new WeakMap<HTMLElement, () => void>()

/** 只在精细指针上运行，几何尺寸按进入时读取，每帧至多更新一次。 */
export const tilt: ObjectDirective<HTMLElement> = {
  mounted(el) {
    const enabled = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    let rect: DOMRect | undefined
    let frame = 0
    let x = 0
    let y = 0

    const reset = (): void => {
      window.cancelAnimationFrame(frame)
      frame = 0
      rect = undefined
      el.style.removeProperty('--tilt-x')
      el.style.removeProperty('--tilt-y')
      el.classList.remove('is-tilting')
    }

    const move = (event: PointerEvent): void => {
      if (!enabled.matches || event.pointerType !== 'mouse' || document.hidden) return
      rect ??= el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      x = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1))
      y = Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height * 2 - 1))
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        el.style.setProperty('--tilt-x', `${(-y * 3).toFixed(2)}deg`)
        el.style.setProperty('--tilt-y', `${(x * 3).toFixed(2)}deg`)
        el.classList.add('is-tilting')
      })
    }

    el.addEventListener('pointermove', move, { passive: true })
    el.addEventListener('pointerleave', reset)
    el.addEventListener('pointercancel', reset)
    window.addEventListener('blur', reset)
    window.addEventListener('resize', reset, { passive: true })
    document.addEventListener('visibilitychange', reset)
    enabled.addEventListener('change', reset)
    cleanup.set(el, () => {
      reset()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', reset)
      el.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
      window.removeEventListener('resize', reset)
      document.removeEventListener('visibilitychange', reset)
      enabled.removeEventListener('change', reset)
    })
  },
  beforeUnmount(el) {
    cleanup.get(el)?.()
    cleanup.delete(el)
  },
}
