import { onMounted, onUnmounted } from 'vue'

/**
 * 可暂停的 interval：页面隐藏时自动暂停，回到前台立即补执行一次再恢复。
 * 统一收口 TimePanel 时钟、DevicePanel 轮询、各页 60s 刷新——避免后台标签页空转。
 */
export function usePausableInterval(callback: () => void, ms: number): void {
  let timer: number | undefined

  const tick = (): void => {
    if (!document.hidden) callback()
  }

  const onVisibility = (): void => {
    if (document.hidden) {
      window.clearInterval(timer)
      timer = undefined
    } else {
      tick()
      timer = window.setInterval(tick, ms)
    }
  }

  onMounted(() => {
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
  })

  onUnmounted(() => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
