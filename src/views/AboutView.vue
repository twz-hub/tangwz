<script setup lang="ts">
import { computed } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import { lixqConfig, tangwzConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const stack = ['Vue 3', 'Vite', 'TypeScript', 'Cloudflare Workers', 'Cloudflare D1', 'markdown-it']

const siteSettings = useSiteSettings()

const coupleProfile = useCoupleProfile()

const profiles = computed(() => [
  {
    name: tangwzConfig.name,
    avatar: siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || tangwzConfig.avatar,
    url: '/tangwz',
  },
  {
    name: lixqConfig.name,
    avatar: siteSettings.value?.lixq_avatar || coupleProfile.value?.avatar2 || lixqConfig.avatar,
    url: '/lixq',
  },
])
</script>

<template>
  <div class="about-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <header class="about-header enter-blur" style="--d: 0.1s">
        <h1 class="about-title">关于本站</h1>
        <p class="about-sub">一个小小的、属于我们两个人的角落</p>
      </header>

      <!-- 这个站 -->
      <section class="card glass enter" style="--d: 0.16s">
        <h2 class="card-title">这个站</h2>
        <p class="card-text">
          这里是 Tangwz 和 Lixq 的小站：没有广告，没有算法，只有想记录的生活、
          几个常用入口，和一颗一直在跳的心。
        </p>
        <p class="card-text">
          首页是两个人的门户，各自有一片小天地；
          情侣空间里藏着在一起的日子和只属于我们的动态；
          Blog 会慢慢把想写的东西都搬进来。
        </p>
      </section>

      <!-- 我们 -->
      <section class="card glass enter" style="--d: 0.22s">
        <h2 class="card-title">我们</h2>
        <div class="us-grid">
          <RouterLink
            v-for="profile in profiles"
            :key="profile.name"
            class="us-card"
            :to="profile.url"
          >
            <div class="us-avatar">
              <img v-if="profile.avatar" :src="profile.avatar" alt="" />
              <span v-else>{{ profile.name[0] }}</span>
            </div>
            <span class="us-name">{{ profile.name }}</span>
            <span class="us-go">进入主页 →</span>
          </RouterLink>
        </div>
      </section>

      <!-- 技术栈 -->
      <section class="card glass enter" style="--d: 0.28s">
        <h2 class="card-title">技术栈</h2>
        <div class="stack-chips">
          <span v-for="item in stack" :key="item" class="stack-chip">{{ item }}</span>
        </div>
        <p class="card-text">
          全站跑在 Cloudflare 免费额度里：前端部署在 Pages，后端是一个 Worker 配 D1 数据库，
          负责设备心跳、文章和留言的存取。
        </p>
      </section>

      <PageFooter class="enter" style="--d: 0.34s" />
    </main>
  </div>
</template>

<style scoped>
.about-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 4vh 16px 0;
}

.container {
  width: min(680px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  gap: 20px;
  align-content: start;
}

.about-title {
  font-size: 30px;
  font-weight: 700;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.about-sub {
  margin-top: 4px;
  font-size: 13.5px;
  color: var(--text-dim);
}

.card {
  padding: 24px 28px;
  display: grid;
  gap: 14px;
}

.card-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.card-text {
  font-size: 14.5px;
  color: var(--text-normal);
  line-height: 1.85;
}

.us-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 14px;
}

.us-card {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 20px 16px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring);
}

.us-card:hover {
  background: var(--glass-hover);
  transform: translateY(-3px);
}

.us-card:focus-visible {
  background: var(--glass-hover);
  transform: translateY(-3px);
}

.us-avatar {
  position: relative;
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 24px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12);
}

.us-avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.us-avatar span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.us-name {
  font-size: 15px;
  color: var(--text-strong);
}

.us-go {
  font-size: 12.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.us-card:hover .us-go {
  color: var(--accent);
}

.stack-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.stack-chip {
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 13px;
}

@media (max-width: 560px) {
  .card {
    padding-left: 18px;
    padding-right: 18px;
  }

  .us-grid {
    grid-template-columns: 1fr;
  }
}
</style>
