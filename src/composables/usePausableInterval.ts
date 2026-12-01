import { onMounted, onUnmounted, watch } from 'vue'

/**
 * 可暂停的 interval：页面隐藏时自动暂停，回到前台立即补执行一次再恢复。
 * 统一收口 TimePanel 时钟、DevicePanel 轮询、各页 60s 刷新——避免后台标签页空转。
 */
export function usePausableInterval(callback: () => void | Promise<void>, ms: number, enabled?: () => boolean): void {
  let timer: number | undefined
  let active = false
  let running = false

  const tick = async (): Promise<void> => {
    if (!active || document.hidden || running || (enabled && !enabled())) return
    running = true
    try {
      await callback()
    } catch (error) {
      console.error('定时刷新失败', error)
    } finally {
      running = false
    }
  }

  const onVisibility = (): void => {
    window.clearInterval(timer)
    timer = undefined
    if (active && !document.hidden && (!enabled || enabled())) {
      void tick()
      timer = window.setInterval(() => void tick(), ms)
    }
  }

  if (enabled) watch(enabled, onVisibility)
  onMounted(() => {
    active = true
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
  })

  onUnmounted(() => {
    active = false
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
