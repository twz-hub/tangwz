<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, shallowRef, type Component } from 'vue'
import SocialLinks from '@/components/SocialLinks.vue'
import { PROFILE_KEY, useSiteConfig } from '@/composables/useSiteConfig'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { useMinimal } from '@/composables/useMinimal'
import { fetchJson } from '@/utils'

const props = defineProps<{ managementHash?: string }>()
const siteConfig = useSiteConfig()
const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()
const profileKey = inject(PROFILE_KEY, 'tangwz')
const { minimal } = useMinimal()

/** 头像兜底链：系统设置 → 情侣空间槽位 → config 默认（两处存储由 Worker 双写镜像） */
const avatarImg = computed(() => {
  const s = siteSettings.value
  const c = coupleProfile.value
  if (profileKey === 'lixq') return s?.lixq_avatar || c?.avatar2 || siteConfig.avatar
  return s?.tangwz_avatar || c?.avatar1 || siteConfig.avatar
})

const quote = ref(siteConfig.quote)
const avatarOpen = ref(false)
const Lightbox = shallowRef<Component>()
const avatarLoading = ref(false)
const avatarError = ref(false)
let disposed = false
async function openAvatar(event?: Event): Promise<void> {
  if (disposed || avatarLoading.value || !avatarImg.value) return
  const trigger = event?.currentTarget as HTMLElement | undefined
  trigger?.focus({ preventScroll: true })
  avatarError.value = false
  if (!Lightbox.value) {
    avatarLoading.value = true
    try {
      const viewer = await import('@/components/Lightbox.vue')
      if (disposed) return
      Lightbox.value = viewer.default
    } catch {
      if (!disposed) avatarError.value = true
      return
    } finally {
      if (!disposed) avatarLoading.value = false
    }
  }
  if (!disposed && avatarImg.value && (!trigger || document.activeElement === trigger)) avatarOpen.value = true
}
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

onUnmounted(() => { disposed = true; quoteController.abort() })
</script>

<template>
  <!-- 无卡片外壳：内容直接浮在背景上方，像浮在水面上 -->
  <section class="hero">
    <div class="identity-header">
      <div class="avatar-shell">
        <button
          v-if="avatarImg"
          v-tilt
          class="avatar hero-avatar"
          type="button"
          :aria-label="`查看 ${siteConfig.name} 的头像`"
          aria-haspopup="dialog"
          :aria-busy="avatarLoading"
          @click="openAvatar"
        >
          <img class="avatar-img" :src="avatarImg" alt="" width="88" height="88" loading="eager" fetchpriority="high" decoding="async" />
          <span class="avatar-hint" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
              <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5a6.5 6.5 0 10-6.5 6.5 6.47 6.47 0 004.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zM9.5 14a4.5 4.5 0 110-9 4.5 4.5 0 010 9zm.5-7H9v2H7v1h2v2h1v-2h2V9h-2V7z" />
            </svg>
          </span>
        </button>
        <div v-else class="avatar" aria-hidden="true">{{ siteConfig.name[0] }}</div>
      </div>
      <div class="identity-copy">
        <p class="identity-caption">{{ siteConfig.title }}</p>
        <h1 class="name"><RouterLink class="management-name" :to="{ path: '/admin', query: { profile: profileKey, ...(props.managementHash ? { view: props.managementHash } : {}) } }" :aria-label="`${siteConfig.name} · 进入管理后台`" title="进入管理后台">{{ siteConfig.name }}</RouterLink></h1>
        <!-- 静态签名飘线：让落款安静地留在名字下，不持续闪动。 -->
        <svg class="name-flourish" viewBox="0 0 220 20" fill="none" aria-hidden="true">
          <defs>
            <linearGradient :id="`flourish-gradient-${profileKey}`" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#c7d2fe" />
              <stop offset="0.5" stop-color="#f5d0fe" />
              <stop offset="1" stop-color="#fbcfe8" stop-opacity="0.25" />
            </linearGradient>
          </defs>
          <path
            d="M6 13 C 48 20, 96 3, 132 8 C 166 12, 196 6, 214 11"
            :stroke="`url(#flourish-gradient-${profileKey})`"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </svg>
      </div>
    </div>
    <blockquote v-if="quote" class="quote">
      <p>{{ quote }}</p>
    </blockquote>
    <div v-if="siteConfig.socials.length" v-show="!minimal" class="socials-row enter" style="--d: 0.06s">
      <SocialLinks class="hero-socials" />
    </div>
    <p v-if="avatarLoading || avatarError" role="status" tabindex="-1">{{ avatarLoading ? '头像查看器载入中…' : '头像查看器暂时无法载入，请再次点击头像重试。' }}</p>
    <Lightbox v-if="avatarOpen && avatarImg && Lightbox" :images="[avatarImg]" :index="0" @close="avatarOpen = false" />
  </section>
</template>

<style scoped>
/* Editorial identity, not a card: all three tiers remain open to the wallpaper. */
.hero {
  position: relative;
  min-width: 0;
  padding: 12px 8px 8px;
  color: var(--home-ink-strong);
  text-align: left;
}

.identity-header {
  display: flex;
  align-items: center;
  gap: 26px;
  min-width: 0;
}

.avatar-shell {
  flex: 0 0 88px;
  width: 88px;
  height: 88px;
}

.avatar {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.25);
  overflow: hidden;
  font-family: var(--home-font-display);
  font-size: 40px;
  font-weight: 400;
  letter-spacing: 0;
  color: #fff;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
  background: rgba(255, 255, 255, 0.08);
}

.hero-avatar {
  cursor: zoom-in;
  touch-action: manipulation;
  transform: perspective(700px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition: transform 0.3s var(--ease-spring);
}

.hero-avatar:focus-visible {
  outline: 2px solid var(--home-ink-strong);
  outline-offset: 7px;
  border-radius: 50%;
}

.hero-avatar:active {
  transform: scale(0.96);
}

.avatar-hint {
  position: absolute;
  right: 5px;
  bottom: 5px;
  z-index: 1;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(8, 11, 24, 0.7);
  color: #fff;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.2s, transform 0.2s;
}

.hero-avatar:focus-visible .avatar-hint {
  opacity: 1;
  transform: translateY(0);
}

.avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.45s var(--ease-soft);
}


.identity-copy {
  flex: 1;
  min-width: 0;
}

.identity-caption {
  margin: 0 0 3px;
  color: var(--home-ink);
  font-size: var(--home-size-meta);
  font-weight: 500;
  line-height: var(--home-leading-body);
  letter-spacing: 0.12em;
  text-shadow: 0 2px 8px var(--home-ink-shadow);
  overflow-wrap: anywhere;
}

/* A still, legible signature: no animated gradient or retained animation layer. */
.name {
  margin: 0;
  max-width: 100%;
  font-family: var(--home-font-display);
  font-size: 54px;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: 0;
  rotate: -2deg;
  color: var(--home-ink-strong);
  text-shadow: 0 2px 8px var(--home-ink-shadow);
  overflow-wrap: anywhere;
}

.management-name { color: inherit; cursor: pointer; text-decoration: none; text-decoration-color: transparent; text-decoration-thickness: 1px; text-underline-offset: 5px; transition: text-decoration-color .18s ease; }
.management-name:focus-visible { border-radius: 4px; outline: 2px solid var(--home-accent-focus); outline-offset: 5px; }
@media (hover: hover) and (pointer: fine) { .management-name:hover { text-decoration: underline; text-decoration-color: rgba(255,255,255,.55); } }

.name-flourish {
  display: block;
  width: min(220px, 92%);
  height: auto;
  margin: -5px 0 0;
  rotate: -2deg;
  overflow: visible;
  opacity: 0.8;
}

.quote {
  max-width: 360px;
  margin: 30px 0 0;
  padding: 0 0 0 20px;
  border-inline-start: 1px solid var(--home-ink-line);
  color: var(--home-ink-strong);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.95;
  letter-spacing: 0.025em;
  text-wrap: pretty;
  text-shadow: 0 2px 8px #000, 0 0 24px var(--home-ink-shadow);
  overflow-wrap: anywhere;
}

.quote p {
  margin: 0;
}

.socials-row {
  margin-top: 26px;
  padding-top: 20px;
  border-top: 1px solid var(--home-ink-line);
  animation-duration: 0.6s;
  animation-fill-mode: backwards;
}

.hero-socials {
  justify-content: flex-start;
  gap: 10px;
}

@media (hover: hover) and (pointer: fine) {
  .hero-avatar:hover .avatar-img {
    transform: scale(1.045);
  }

  .hero-avatar:hover .avatar-hint {
    opacity: 1;
    transform: translateY(0);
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
    padding-block: 0;
  }

  .avatar-shell {
    flex-basis: 76px;
    width: 76px;
    height: 76px;
  }

  .name {
    font-size: 46px;
  }

  .quote {
    margin-top: 24px;
    font-size: 15px;
  }

  .socials-row {
    margin-top: 22px;
    padding-top: 18px;
  }
}

@media (max-width: 540px) {
  .hero {
    padding: 8px 4px;
  }

  .identity-header {
    gap: 20px;
  }

  .avatar-shell {
    flex-basis: 68px;
    width: 68px;
    height: 68px;
  }

  .avatar {
    font-size: 32px;
  }

  .identity-caption {
    letter-spacing: 0.08em;
  }

  .name {
    font-size: clamp(36px, 10vw, 46px);
  }

  .quote {
    margin-top: 26px;
    padding-inline-start: 16px;
    font-size: 15px;
  }

  .socials-row {
    margin-top: 24px;
    padding-top: 18px;
  }

  .hero-socials {
    gap: 8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .socials-row {
    animation: none;
  }

  .hero-avatar,
  .hero-avatar:hover,
  .hero-avatar:active,
  .hero-avatar:hover .avatar-img,
  .hero-avatar:focus-visible .avatar-hint,
  .hero-avatar:hover .avatar-hint,
  .avatar-hint {
    transform: none;
    transition: none;
  }

  .avatar-img {
    transition: none;
  }
}
</style>
