<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref } from 'vue'

import Lightbox from '@/components/Lightbox.vue'
import SocialLinks from '@/components/SocialLinks.vue'
import { PROFILE_KEY, useSiteConfig } from '@/composables/useSiteConfig'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useMinimal } from '@/composables/useMinimal'
import { fetchJson } from '@/utils'

const siteConfig = useSiteConfig()
const siteSettings = useSiteSettings()
const profileKey = inject(PROFILE_KEY, 'tangwz')
const { minimal } = useMinimal()

/** 头像：系统设置里保存过的优先，否则用 config 默认 */
const avatarImg = computed(() => {
  const s = siteSettings.value
  if (profileKey === 'lixq') return s?.lixq_avatar || siteConfig.avatar
  return s?.tangwz_avatar || siteConfig.avatar
})

const quote = ref(siteConfig.quote)
const avatarOpen = ref(false)
const quoteController = new AbortController()

// 一言接口开启时，拉取随机句子替换固定标语；失败就保持兜底文案
onMounted(async () => {
  if (!siteConfig.useHitokoto) return
  try {
    interface HitokotoResponse {
      hitokoto: string
    }
    const data = await fetchJson<HitokotoResponse>(
      'https://v1.hitokoto.cn/?max_length=30',
      3500,
      { signal: quoteController.signal },
    )
    if (data.hitokoto) {
      quote.value = data.hitokoto
    }
  } catch {
    /* 网络失败时静默回退到固定标语 */
  }
})

onUnmounted(() => quoteController.abort())
</script>

<template>
  <!-- 无卡片外壳：内容直接浮在背景上方，像浮在水面上 -->
  <section class="hero">
    <div class="avatar-shell enter-blur" style="--d: 0.04s">
      <button
        v-if="avatarImg"
        v-tilt
        class="avatar hero-avatar"
        type="button"
        :aria-label="`查看 ${siteConfig.name} 的头像`"
        aria-haspopup="dialog"
        @click="avatarOpen = true"
      >
        <img class="avatar-img" :src="avatarImg" alt="" decoding="async" />
        <span class="avatar-hint" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5a6.5 6.5 0 10-6.5 6.5 6.47 6.47 0 004.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zM9.5 14a4.5 4.5 0 110-9 4.5 4.5 0 010 9zm.5-7H9v2H7v1h2v2h1v-2h2V9h-2V7z" />
          </svg>
        </span>
      </button>
      <div v-else class="avatar" aria-hidden="true">{{ siteConfig.name[0] }}</div>
    </div>
    <h1 class="name">{{ siteConfig.name }}</h1>
    <!-- 签名飘线：入场时按笔画自我描绘，像落款收笔 -->
    <svg class="name-flourish" viewBox="0 0 220 20" fill="none" aria-hidden="true">
      <defs>
        <linearGradient :id="`flourish-gradient-${profileKey}`" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#818cf8" />
          <stop offset="0.5" stop-color="#e879f9" />
          <stop offset="1" stop-color="#f472b6" />
        </linearGradient>
      </defs>
      <path
        d="M6 13 C 48 20, 96 3, 132 8 C 166 12, 196 6, 214 11"
        pathLength="100"
        :stroke="`url(#flourish-gradient-${profileKey})`"
        stroke-width="3.5"
        stroke-linecap="round"
      />
    </svg>
    <p class="quote enter-blur" style="--d: 0.14s">「{{ quote }}」</p>
    <SocialLinks
      v-if="siteConfig.socials.length"
      v-show="!minimal"
      class="hero-socials enter"
      style="--d: 0.2s"
    />
    <Lightbox v-if="avatarOpen && avatarImg" :images="[avatarImg]" :index="0" @close="avatarOpen = false" />
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  padding: 16px 8px 10px;
  text-align: center;
}

.avatar-shell {
  width: 96px;
  height: 96px;
  margin: 0 auto 20px;
  animation-duration: 0.55s;
}

.avatar {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 0;
  overflow: hidden;
  font-size: 44px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.14),
    0 12px 32px rgba(129, 140, 248, 0.5);
}

.hero-avatar {
  cursor: zoom-in;
  touch-action: manipulation;
  transform: perspective(700px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition: transform 0.3s var(--ease-spring), box-shadow 0.3s;
}

.hero-avatar:focus-visible {
  outline-offset: 7px;
  border-radius: 50%;
}

.hero-avatar:active {
  transform: scale(0.96);
}

.avatar-hint {
  position: absolute;
  right: 9px;
  bottom: 9px;
  z-index: 1;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(8, 11, 24, 0.6);
  color: #fff;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.2s, transform 0.2s;
}

.hero-avatar:focus-visible .avatar-hint {
  opacity: 1;
  transform: translateY(0);
}

/* 照片头像：盖住渐变底，顶部加一层玻璃弧光保留"玻璃球"质感 */
.avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(130% 85% at 50% 0%, rgba(255, 255, 255, 0.28), transparent 58%);
}

/* 艺术字：手写连笔（Pacifico）+ 液态渐变（内藏一道流动亮带）+ 双层景深光晕 */
.name {
  margin-top: 12px;
  font-family: 'Pacifico', 'Segoe Script', 'Comic Sans MS', cursive;
  font-size: 46px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0;
  /* 独立 rotate 属性，不占用动画/过渡的 transform；微微倾斜更奔放 */
  rotate: -2deg;
  background: linear-gradient(
    115deg,
    #c7d2fe 0%,
    #a5b4fc 16%,
    #818cf8 32%,
    #c084fc 46%,
    #e879f9 58%,
    #f5f3ff 63%,
    #f472b6 80%,
    #c4b5fd 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 1px 2px rgba(99, 102, 241, 0.35))
    drop-shadow(0 8px 26px rgba(167, 139, 250, 0.42));
  /* 签名先落定，再缓慢流动，切换主页时不必等长时间空场。 */
  animation:
    rise-in-blur 0.6s var(--ease-soft) 0.08s both,
    name-shine 9s ease-in-out 0.8s infinite alternate;
  transition: rotate 0.45s var(--ease-spring);
}

/* 签名飘线：随入场按笔画描出，之后静静躺在名字下 */
.name-flourish {
  display: block;
  width: min(230px, 78%);
  margin: -10px auto 0;
  rotate: -2deg;
  overflow: visible;
}

.name-flourish path {
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  filter: drop-shadow(0 0 6px rgba(167, 139, 250, 0.5));
  animation: flourish-draw 0.8s var(--ease-soft) 0.35s forwards;
}

@keyframes flourish-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes name-shine {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 100% 50%;
  }
}

.quote {
  max-width: 360px;
  margin: 20px auto 0;
  font-size: 15px;
  color: var(--text-dim);
  line-height: 1.8;
  text-shadow: 0 1px 10px rgba(2, 6, 23, 0.45);
  overflow-wrap: anywhere;
  animation-duration: 0.6s;
}

.hero-socials {
  margin-top: 28px;
  animation-duration: 0.6s;
}

@media (hover: hover) and (pointer: fine) {
  .hero-avatar:hover {
    box-shadow:
      0 0 0 5px rgba(255, 255, 255, 0.22),
      0 16px 38px rgba(129, 140, 248, 0.48);
  }

  .hero-avatar:hover .avatar-hint {
    opacity: 1;
    transform: translateY(0);
  }

  .name:hover {
    rotate: 0deg;
  }
}

@media (hover: none) {
  .avatar-hint {
    opacity: 1;
    transform: none;
  }
}

@media (min-width: 1024px) and (max-height: 850px) {
  .hero {
    padding: 0 8px;
  }

  .avatar-shell {
    width: 80px;
    height: 80px;
    margin-bottom: 12px;
  }

  .name {
    margin-top: 0;
    font-size: 40px;
    line-height: 1.4;
  }

  .name-flourish {
    width: 200px;
  }

  .quote {
    margin-top: 12px;
    font-size: 14px;
  }

  .hero-socials {
    margin-top: 18px;
  }
}

@media (max-width: 540px) {
  .avatar-shell {
    width: 82px;
    height: 82px;
  }

  .avatar {
    font-size: 36px;
  }

  .name {
    font-size: 40px;
  }

  .hero-socials {
    margin-top: 22px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-avatar {
    transform: none;
  }
}
</style>
