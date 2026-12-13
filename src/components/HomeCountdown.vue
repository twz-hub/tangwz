<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { getHomeCountdownRemaining, normalizeHomeCountdown, type HomeCountdownConfig } from '@/lib/home-countdown'

const props = withDefaults(defineProps<{ active?: boolean; profileKey?: string }>(), { active: true })
const config = useSiteConfig() as ReturnType<typeof useSiteConfig> & { countdown?: HomeCountdownConfig }
const titleId = useId()
const countdown = computed(() => normalizeHomeCountdown(config.countdown))
const now = ref(Date.now())
const remaining = computed(() => countdown.value
  ? getHomeCountdownRemaining(countdown.value.targetMs, now.value)
  : null)
let mounted = false
let timer: number | undefined

function clearTimer(): void {
  if (timer !== undefined) window.clearTimeout(timer)
  timer = undefined
}

function refresh(): void {
  clearTimer()
  if (!mounted || !props.active || document.hidden) return
  now.value = Date.now()
  const target = countdown.value?.targetMs
  if (target === undefined || target <= now.value) return
  // Read the clock afresh after suspension; never accumulate elapsed timer ticks.
  timer = window.setTimeout(refresh, Math.min(1000, target - now.value))
}

watch([countdown, () => props.active], refresh, { flush: 'sync' })
onMounted(() => {
  mounted = true
  document.addEventListener('visibilitychange', refresh)
  refresh()
})
onUnmounted(() => {
  mounted = false
  clearTimer()
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<template>
  <section class="home-countdown" :aria-labelledby="titleId">
    <h2 :id="titleId">{{ countdown?.title ?? '倒计时' }}</h2>
    <template v-if="countdown && remaining">
      <p class="countdown-target">目标时间：<time :datetime="countdown.target">{{ countdown.target }}</time></p>
      <p class="countdown-remaining" aria-live="off">
        <template v-if="remaining.reached">目标时间已到</template>
        <template v-else>还有 {{ remaining.days }} 天 {{ remaining.hours }} 小时 {{ remaining.minutes }} 分 {{ remaining.seconds }} 秒</template>
      </p>
      <p class="countdown-note">按访客设备时钟计算。</p>
    </template>
    <p v-else class="countdown-note">{{ config.countdown == null ? '尚未设置公开倒计时。' : '倒计时配置无效，请设置标题和带时区的有效日期。' }}</p>
  </section>
</template>

<style scoped>
.home-countdown {
  min-width: 0;
  color: var(--home-ink);
  text-shadow: 0 2px 12px var(--home-ink-shadow);
  overflow-wrap: anywhere;
}
h2 { margin: 0 0 var(--home-space-2); color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; line-height: var(--home-leading-tight); }
p { margin: var(--home-space-2) 0 0; line-height: var(--home-leading-body); }
.countdown-target,.countdown-note { color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.countdown-remaining { font-size: var(--home-size-body); font-variant-numeric: tabular-nums; }
time { white-space: normal; }
@media (max-width: 480px) {
  .countdown-remaining { line-height: 1.8; }
}
@media (prefers-reduced-motion: reduce) {
  .home-countdown,.home-countdown * { animation: none; transition: none; }
}
@media print {
  .home-countdown { display: none; }
}
</style>
