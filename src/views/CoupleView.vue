<script setup lang="ts">
import { computed, ref } from 'vue'

import { siteConfig } from '@/config'

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 3 12.28 3 8.5 3 5.42 5.42 3 8.5 3c1.74 0 3.41.81 4.5 2.09C13.91 3.81 15.58 3 17.32 3 20.4 3 22.9 5.42 22.9 8.5c0 3.78-2.4 6.86-7.55 11.54L12 21.35z'

const couple = siteConfig.couple

const now = ref(new Date())
// 分钟级刷新即可（天数不会秒变，但跨天时自动更新）
let timer: number | undefined
timer = window.setInterval(() => {
  now.value = new Date()
}, 60_000)

// 组件卸载时清理（HMR 下保险）
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => window.clearInterval(timer), { once: true })
}

/** 在一起的第 N 天：纪念日当天是第 1 天 */
function parseAnniversary(): Date {
  const [y, m, d] = couple.anniversary.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

const anniversary = parseAnniversary()

const daysTogether = computed(() => {
  const diff = now.value.setHours(0, 0, 0, 0) - anniversary.setHours(0, 0, 0, 0)
  return Math.max(1, Math.floor(diff / 86_400_000) + 1)
})

const nextMilestone = computed(() => {
  const current = daysTogether.value
  return (Math.floor((current - 1) / 100) + 1) * 100
})

const milestoneDate = computed(() => {
  const date = new Date(anniversary.getTime())
  date.setDate(date.getDate() + (nextMilestone.value - 1))
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const daysToMilestone = computed(() => nextMilestone.value - daysTogether.value)

const anniversaryText = computed(
  () => `${anniversary.getFullYear()}年${anniversary.getMonth() + 1}月${anniversary.getDate()}日`,
)

/** 今日情话：按一年中的第几天轮换，每天固定一句 */
const todayQuote = computed(() => {
  const start = new Date(now.value.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.value.getTime() - start.getTime()) / 86_400_000)
  return couple.quotes[dayOfYear % couple.quotes.length]
})
</script>

<template>
  <div class="love-page">
    <main class="container">
      <RouterLink class="back enter" to="/">← 返回主页</RouterLink>

      <section class="love-card glass enter" style="--d: 0.1s">
        <div class="avatars">
          <div class="avatar enter-blur" style="--d: 0.2s">
            <img v-if="couple.avatars[0]" :src="couple.avatars[0]" alt="" />
            <span v-else>{{ couple.names[0]?.[0] }}</span>
          </div>
          <div class="heart enter-blur" style="--d: 0.35s" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
              <path :d="HEART_PATH" />
            </svg>
          </div>
          <div class="avatar enter-blur" style="--d: 0.3s">
            <img v-if="couple.avatars[1]" :src="couple.avatars[1]" alt="" />
            <span v-else class="placeholder-heart">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
                <path :d="HEART_PATH" />
              </svg>
            </span>
          </div>
        </div>

        <p class="names enter-blur" style="--d: 0.4s">
          <span>{{ couple.names[0] }}</span>
          <span class="amp" aria-hidden="true">&</span>
          <span>{{ couple.names[1] }}</span>
        </p>

        <p class="days-label enter-blur" style="--d: 0.5s">已经一起度过</p>
        <p class="days enter-blur" style="--d: 0.55s">
          <span class="days-number">{{ daysTogether }}</span>
          <span class="days-unit">天</span>
        </p>

        <p class="milestone enter-blur" style="--d: 0.62s">
          自 {{ anniversaryText }} 相遇 · 第 {{ nextMilestone }} 天在 {{ milestoneDate }}
          <span class="milestone-gap">（还有 {{ daysToMilestone }} 天）</span>
        </p>

        <p class="quote enter-blur" style="--d: 0.7s">「{{ todayQuote }}」</p>
      </section>

      <p class="hint enter" style="--d: 0.8s">
        在 config.ts 的 couple 里设置纪念日、名字和头像
      </p>
    </main>
  </div>
</template>

<style scoped>
.love-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 8vh 16px 5vh;
}

.container {
  width: min(560px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 16px;
}

.back {
  justify-self: start;
  font-size: 13.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.back:hover {
  color: var(--text-strong);
}

.love-card {
  padding: 42px 32px 36px;
  text-align: center;
}

.avatars {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
}

.avatar {
  width: 92px;
  height: 92px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 34px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.14),
    0 10px 28px rgba(129, 140, 248, 0.45);
}

.avatar img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.placeholder-heart {
  color: rgba(255, 255, 255, 0.9);
}

.heart {
  display: grid;
  place-items: center;
  color: #f472b6;
  filter: drop-shadow(0 0 14px rgba(244, 114, 182, 0.65));
  animation: heart-beat 1.6s ease-in-out infinite;
}

@keyframes heart-beat {
  0%,
  100% {
    transform: scale(1);
  }
  25% {
    transform: scale(1.22);
  }
  45% {
    transform: scale(1.05);
  }
  65% {
    transform: scale(1.18);
  }
}

.names {
  margin-top: 22px;
  font-size: 19px;
  color: var(--text-strong);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
}

.amp {
  color: var(--text-dim);
  font-family: 'Pacifico', cursive;
  font-size: 16px;
}

.days-label {
  margin-top: 30px;
  font-size: 13px;
  color: var(--text-dim);
  letter-spacing: 0.12em;
}

.days {
  margin-top: 2px;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
}

.days-number {
  font-size: 64px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.45));
}

.days-unit {
  font-size: 20px;
  color: var(--text-normal);
}

.milestone {
  margin-top: 18px;
  font-size: 13px;
  color: var(--text-dim);
}

.milestone-gap {
  color: rgba(244, 114, 182, 0.75);
}

.quote {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 15px;
  color: var(--text-normal);
}

.hint {
  text-align: center;
  font-size: 12px;
  color: var(--text-dim);
}
</style>
