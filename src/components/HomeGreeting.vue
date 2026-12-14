<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

function greetingForHour(hour: number): string {
  if (hour < 5) return '夜深了，欢迎来坐坐。'
  if (hour < 11) return '早上好，欢迎来坐坐。'
  if (hour < 14) return '中午好，欢迎来坐坐。'
  if (hour < 18) return '下午好，欢迎来坐坐。'
  return '晚上好，欢迎来坐坐。'
}

const greeting = ref(greetingForHour(new Date().getHours()))
let timer: number | undefined
let active = false

function clearTimer(): void {
  if (timer !== undefined) window.clearTimeout(timer)
  timer = undefined
}

function refreshGreeting(): void {
  clearTimer()
  if (!active || document.hidden) return
  const now = new Date()
  greeting.value = greetingForHour(now.getHours())
  // 下一本地整点更新；恢复可见时重新读取设备时钟，不累计后台时间。
  const untilNextHour = 3_600_000 - (now.getMinutes() * 60_000 + now.getSeconds() * 1000 + now.getMilliseconds())
  timer = window.setTimeout(refreshGreeting, untilNextHour)
}

onMounted(() => {
  active = true
  document.addEventListener('visibilitychange', refreshGreeting)
  refreshGreeting()
})

onUnmounted(() => {
  active = false
  clearTimer()
  document.removeEventListener('visibilitychange', refreshGreeting)
})
</script>

<template>
  <p class="home-greeting" title="问候按访客设备的本地时间显示">{{ greeting }}</p>
</template>

<style scoped>
.home-greeting {
  margin: 0 0 var(--home-space-3);
  color: var(--home-ink-muted);
  font-size: var(--home-size-meta);
  line-height: var(--home-leading-body);
  text-shadow: 0 2px 8px var(--home-ink-shadow);
}
</style>
