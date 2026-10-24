<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'

import { coupleConfig, lixqConfig, tangwzConfig } from '@/config'

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 3 12.28 3 8.5 3 5.42 5.42 3 8.5 3c1.74 0 3.41.81 4.5 2.09C13.91 3.81 15.58 3 17.32 3 20.4 3 22.9 5.42 22.9 8.5c0 3.78-2.4 6.86-7.55 11.54L12 21.35z'
const RSS_PATH =
  'M6.18 17.82a2.18 2.18 0 1 1-4.36 0 2.18 2.18 0 0 1 4.36 0zM2 8.5a13.5 13.5 0 0 1 13.5 13.5h-3A10.5 10.5 0 0 0 2 11.5v-3zm0-6.5a20 20 0 0 1 20 20h-3A17 17 0 0 0 2 5v-3z'
const GITHUB_PATH =
  'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'

const now = ref(new Date())
let timer: number | undefined
timer = window.setInterval(() => {
  now.value = new Date()
}, 60_000)
onUnmounted(() => window.clearInterval(timer))

/** 在一起的第 N 天：纪念日当天是第 1 天 */
const daysTogether = computed(() => {
  const [y, m, d] = coupleConfig.anniversary.split('-').map(Number)
  const anniversary = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
  const diff = now.value.setHours(0, 0, 0, 0) - anniversary.setHours(0, 0, 0, 0)
  return Math.max(1, Math.floor(diff / 86_400_000) + 1)
})

const profiles = [
  {
    name: tangwzConfig.name,
    avatar: tangwzConfig.avatar,
    letter: tangwzConfig.name[0] ?? 'T',
    quote: tangwzConfig.quote,
    url: '/tangwz',
  },
  {
    name: lixqConfig.name,
    avatar: lixqConfig.avatar,
    letter: lixqConfig.name[0] ?? 'L',
    quote: lixqConfig.quote,
    url: '/lixq',
  },
]

const quickLinks = [
  { name: 'Blog', icon: RSS_PATH, url: '/blog' },
  { name: '情侣空间', icon: HEART_PATH, url: '/love' },
  { name: 'GitHub', icon: GITHUB_PATH, url: 'https://github.com/' },
]
</script>

<template>
  <div class="hub-page">
    <main class="container">
      <h1 class="signature enter-blur" style="--d: 0.1s">
        {{ tangwzConfig.name }} <span class="amp" aria-hidden="true">&</span>
        {{ lixqConfig.name }}
      </h1>
      <p class="sub enter-blur" style="--d: 0.22s">欢迎来到我们的小小角落</p>

      <div class="profiles">
        <RouterLink
          class="profile-card glass enter-blur"
          style="--d: 0.34s"
          :to="profiles[0]!.url"
        >
          <div class="avatar">
            <img v-if="profiles[0]!.avatar" :src="profiles[0]!.avatar" alt="" />
            <span v-else>{{ profiles[0]!.letter }}</span>
          </div>
          <p class="profile-name">{{ profiles[0]!.name }}</p>
          <p class="profile-quote">「{{ profiles[0]!.quote }}」</p>
          <p class="profile-go">进入主页 →</p>
        </RouterLink>

        <!-- 两张卡片之间的心，点了就去情侣空间 -->
        <RouterLink
          class="heart enter-blur"
          style="--d: 0.55s"
          to="/love"
          :aria-label="`情侣空间 · 在一起 ${daysTogether} 天`"
          :title="`情侣空间 · 在一起 ${daysTogether} 天`"
        >
          <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <path :d="HEART_PATH" />
          </svg>
        </RouterLink>

        <RouterLink
          class="profile-card glass enter-blur"
          style="--d: 0.46s"
          :to="profiles[1]!.url"
        >
          <div class="avatar">
            <img v-if="profiles[1]!.avatar" :src="profiles[1]!.avatar" alt="" />
            <span v-else>{{ profiles[1]!.letter }}</span>
          </div>
          <p class="profile-name">{{ profiles[1]!.name }}</p>
          <p class="profile-quote">「{{ profiles[1]!.quote }}」</p>
          <p class="profile-go">进入主页 →</p>
        </RouterLink>
      </div>

      <nav class="quick-links enter" style="--d: 0.68s" aria-label="快捷入口">
        <RouterLink v-for="link in quickLinks" :key="link.name" class="chip" :to="link.url">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path :d="link.icon" />
          </svg>
          <span>{{ link.name }}</span>
        </RouterLink>
      </nav>
    </main>
  </div>
</template>

<style scoped>
.hub-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
}

.container {
  width: min(880px, 100%);
  display: grid;
  justify-items: center;
  gap: 28px;
}

.signature {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: clamp(38px, 6vw, 54px);
  font-weight: 400;
  line-height: 1.4;
  text-align: center;
  background: linear-gradient(
    115deg,
    #c7d2fe 0%,
    #a5b4fc 18%,
    #818cf8 34%,
    #e879f9 58%,
    #f5f3ff 64%,
    #f472b6 82%,
    #c4b5fd 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.4));
  animation: hub-shine 9s ease-in-out infinite alternate;
}

.amp {
  font-size: 0.6em;
  color: rgba(244, 114, 182, 0.9);
}

@keyframes hub-shine {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 100% 50%;
  }
}

.sub {
  margin-top: -14px;
  font-size: 14.5px;
  color: var(--text-dim);
  letter-spacing: 0.14em;
}

/* 两张个人主页卡片并列，心在中间 */
.profiles {
  position: relative;
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: stretch;
  gap: 26px;
  margin-top: 6px;
}

.profile-card {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 10px;
  padding: 34px 26px 28px;
  cursor: pointer;
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.profile-card:hover {
  background: var(--glass-hover);
  transform: translateY(-4px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    0 20px 52px rgba(2, 6, 23, 0.5);
}

.profile-card:hover .profile-go {
  color: var(--accent);
}

.avatar {
  position: relative;
  width: 84px;
  height: 84px;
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

.profile-name {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 25px;
  color: var(--text-strong);
}

.profile-quote {
  max-width: 240px;
  font-size: 13px;
  color: var(--text-dim);
}

.profile-go {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-dim);
  transition: color 0.2s;
}

/* 中间的心：跳动的粉色，点它去情侣空间 */
.heart {
  align-self: center;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: rgba(244, 114, 182, 0.12);
  border: 1px solid rgba(244, 114, 182, 0.3);
  color: #f472b6;
  filter: drop-shadow(0 0 16px rgba(244, 114, 182, 0.55));
  animation: hub-heart 1.6s ease-in-out infinite;
  transition: background 0.25s;
}

.heart:hover {
  background: rgba(244, 114, 182, 0.22);
}

@keyframes hub-heart {
  0%,
  100% {
    transform: scale(1);
  }
  25% {
    transform: scale(1.18);
  }
  45% {
    transform: scale(1.04);
  }
  65% {
    transform: scale(1.14);
  }
}

/* 快捷入口 */
.quick-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--text-normal);
  font-size: 13.5px;
  transition:
    background 0.2s,
    color 0.2s,
    transform 0.25s var(--ease-spring);
}

.chip:hover {
  background: var(--glass-hover);
  color: var(--text-strong);
  transform: translateY(-2px);
}

@media (max-width: 720px) {
  .profiles {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .heart {
    justify-self: center;
    transform: rotate(90deg);
  }

  .heart:hover {
    transform: rotate(90deg) scale(1.05);
  }
}
</style>
