import { onMounted, onUnmounted, ref } from 'vue'

export function useCalendarToday() {
  const today = ref(new Date())
  let midnightTimer: ReturnType<typeof setTimeout> | undefined

  function refresh(): void {
    today.value = new Date()
    if (midnightTimer !== undefined) {
      clearTimeout(midnightTimer)
      midnightTimer = undefined
    }
    if (document.hidden) return
    const nextMidnight = new Date()
    nextMidnight.setHours(24, 0, 0, 0)
    midnightTimer = setTimeout(refresh, Math.max(1, nextMidnight.getTime() - Date.now() + 50))
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', refresh)
    refresh()
  })

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', refresh)
    if (midnightTimer !== undefined) clearTimeout(midnightTimer)
  })

  return today
}
