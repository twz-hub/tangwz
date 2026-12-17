<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import PageFooter from '@/components/PageFooter.vue'
import ProfileScope from '@/components/ProfileScope.vue'
import SiteList from '@/components/SiteList.vue'
import TimePanel from '@/components/TimePanel.vue'
import { resolveProfile } from '@/composables/useSiteConfig'
import { readHomeAppearance, type HomeAtmosphere } from '@/lib/home-appearance'
import { useMinimal } from '@/composables/useMinimal'

const route = useRoute()
const profileKey = computed(() => String(route.meta.profile ?? 'tangwz'))

const { minimal, toggle } = useMinimal()
const atmosphere = ref<HomeAtmosphere>('original')
const siteOrder = ref<string[]>([])
const appearanceKey = computed(() => `tangwz:home-appearance:${profileKey.value}`)
const defaultSites = computed(() => resolveProfile(profileKey.value).sites?.map(site => site.name) ?? [])
// Read existing local presentation only. Editing lives behind /admin.
watch([appearanceKey, defaultSites], ([key, names]) => {
  siteOrder.value = [...names]
  atmosphere.value = 'original'
  if (typeof window === 'undefined') return
  try {
    const loaded = readHomeAppearance(window.localStorage.getItem(key), names)
    siteOrder.value = loaded.order
    atmosphere.value = loaded.theme
  } catch { /* Storage restrictions keep the configured presentation. */ }
}, { immediate: true, flush: 'sync' })
const profiles = [
  { key: 'tangwz', name: resolveProfile('tangwz').name },
  { key: 'lixq', name: resolveProfile('lixq').name },
]
const identity = ref<HTMLElement>()
const clock = ref<HTMLElement>()
const devices = ref<HTMLElement>()
const sites = ref<HTMLElement>()
let layoutRevision = 0
let layoutAnimations: Animation[] = []
const profileDirection = ref('profile-next')
const changingProfile = ref(false)

const viewHash = computed(() => route.hash?.startsWith('#wall-') ? route.hash : '')

watch(profileKey, (next) => {
  changingProfile.value = true
  profileDirection.value = next === 'lixq' ? 'profile-next' : 'profile-previous'
  layoutRevision += 1
  clearLayoutAnimations()
})

function clearLayoutAnimations(): void {
  for (const animation of layoutAnimations) animation.cancel()
  layoutAnimations = []
}

async function toggleLayout(): Promise<void> {
  const revision = ++layoutRevision
  const elements = [identity.value, clock.value].filter((el): el is HTMLElement => Boolean(el))
  const positions = elements.map((el) => el.getBoundingClientRect())
  clearLayoutAnimations()
  toggle()
  await nextTick()
  if (revision !== layoutRevision || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  // 只移动外层，保留头像和卡片自己的 hover 动画及已加载数据。
  elements.forEach((el, index) => {
    if (!el.isConnected) return
    const before = positions[index]!
    const after = el.getBoundingClientRect()
    layoutAnimations.push(el.animate(
      [
        { transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    ))
  })
  if (!minimal.value) {
    for (const el of [devices.value, sites.value]) {
      if (!el) continue
      layoutAnimations.push(el.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 280, easing: 'ease-out' },
      ))
    }
  }
}

onUnmounted(() => {
  layoutRevision += 1
  clearLayoutAnimations()
})
</script>

<template>
  <div class="page home-page" :class="{ 'is-minimal': minimal }" :data-atmosphere="atmosphere" :data-page-loading="changingProfile">
    <header class="home-toolbar">
      <RouterLink class="toolbar-button glass-chip" to="/" aria-label="回到共同主页">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
        </svg>
        <span class="control-tooltip" aria-hidden="true">共同主页</span>
      </RouterLink>
      <nav class="profile-switch glass-chip" aria-label="个人主页">
        <span class="switch-indicator" :class="{ 'is-second': profileKey === 'lixq' }" aria-hidden="true"></span>
        <RouterLink
          v-for="profile in profiles"
          :key="profile.key"
          class="profile-option"
          :class="{ 'is-current': profileKey === profile.key }"
          :to="`/${profile.key}`"
          :aria-current="profileKey === profile.key ? 'page' : undefined"
        >
          {{ profile.name }}
        </RouterLink>
      </nav>
      <button
        class="toolbar-button minimal-toggle glass-chip"
        type="button"
        aria-label="极简模式"
        :aria-pressed="minimal"
        @click="toggleLayout"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path
            v-if="minimal"
            d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z"
          />
          <path
            v-else
            d="M3 7V3h4v2H5v2H3zm14-4h4v4h-2V5h-2V3zM3 17h2v2h2v2H3v-4zm16 0h2v4h-4v-2h2v-2zM9 9h6v6H9V9z"
          />
        </svg>
        <span class="control-tooltip" aria-hidden="true">{{ minimal ? '完整视图' : '极简视图' }}</span>
      </button>
    </header>
    <Transition :name="profileDirection" mode="out-in" @after-enter="changingProfile = false">
      <ProfileScope :key="profileKey" :profile="profileKey">
        <main class="container">
          <div class="col-side">
            <div ref="identity" class="m-hero">
              <HeroCard :management-hash="viewHash" />
            </div>
            <div v-show="!minimal" ref="devices" class="m-device">
              <DevicePanel class="enter" style="--d: 0.08s" />
            </div>
          </div>
          <div class="col-main">
            <div ref="clock" class="m-time">
              <TimePanel class="enter" style="--d: 0.06s" />
            </div>
            <div v-show="!minimal" ref="sites" class="m-sites">
              <SiteList :order="siteOrder" />
            </div>
          </div>
        </main>
        <PageFooter class="enter" style="--d: 0.2s" />
      </ProfileScope>
    </Transition>
  </div>
</template>

<style scoped>
/* Manual, static atmosphere: no calendar, animation, request or Backdrop mutation. */
.home-page[data-atmosphere='spring'] { --home-accent-soft: #f8c3dc; --home-mood: #b35281; --home-mood-end: #6f8662; }
.home-page[data-atmosphere='summer'] { --home-accent-soft: #afe9f2; --home-mood: #278baf; --home-mood-end: #397d79; }
.home-page[data-atmosphere='autumn'] { --home-accent-soft: #f7d2a6; --home-mood: #b16a38; --home-mood-end: #97666a; }
.home-page[data-atmosphere='winter'] { --home-accent-soft: #d4e5ff; --home-mood: #627db7; --home-mood-end: #5b9da8; }
.home-page[data-atmosphere='festive'] { --home-accent-soft: #ffe0b0; --home-mood: #ae4860; --home-mood-end: #b78d49; }
.home-page:not([data-atmosphere='original']) {
  background-image: radial-gradient(ellipse at 10% 15%, color-mix(in srgb, var(--home-mood) 22%, transparent), transparent 65%), radial-gradient(ellipse at 90% 85%, color-mix(in srgb, var(--home-mood-end) 18%, transparent), transparent 60%);
  background-attachment: fixed;
}
.home-page:not([data-atmosphere='original']) :deep(.site-tile) { border-top-color: var(--home-accent-soft); }
/* 身份与内容入口并列成版；信息按自然高度排布，不把文字拉进玻璃大壳。 */
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  /* 抬到背景层之上（Backdrop 是 fixed z-index:0） */
  position: relative;
  z-index: 1;
  font-family: var(--home-font-body);
}

.container {
  flex: 1;
  width: min(1016px, 100% - 64px);
  margin: 0 auto;
  padding: clamp(28px, 4vh, 48px) 0 var(--home-space-6);
  display: grid;
  /* 两列等宽（约 460px）并整体居中：右列不再吃满剩余宽度，自然靠向中间 */
  grid-template-columns: minmax(340px, 460px) minmax(340px, 460px);
  column-gap: 96px;
  row-gap: var(--home-space-7);
  justify-content: center;
  align-content: center;
}

.profile-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.profile-next-enter-active,
.profile-previous-enter-active {
  transition: opacity 0.2s ease, transform 0.2s var(--ease-soft);
}

.profile-next-leave-active,
.profile-previous-leave-active {
  transition: opacity 0.1s ease, transform 0.1s ease;
}

.profile-next-enter-from,
.profile-previous-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

.profile-next-leave-to,
.profile-previous-enter-from {
  opacity: 0;
  transform: translateX(-12px);
}

.col-side,
.col-main {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--home-space-6);
  min-width: 0;
}

.m-hero,
.m-device,
.m-time,
.m-sites {
  min-width: 0;
}

.is-minimal .container {
  grid-template-columns: minmax(0, 440px);
  gap: 24px;
  justify-content: center;
}

.home-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 12px;
  width: max-content;
  max-width: calc(100% - 24px);
  flex-wrap: wrap;
  margin: max(20px, env(safe-area-inset-top, 0px)) auto 0;
  position: relative;
  z-index: 10;
}

.toolbar-button {
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
  transition: color 0.2s, background 0.2s, transform 0.25s var(--ease-spring);
}

.toolbar-button[aria-pressed='true'] {
  color: #fff;
  outline: 1px solid rgba(255, 255, 255, 0.3);
}

.toolbar-button:active {
  transform: scale(0.92);
}

.profile-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 212px;
  min-height: 44px;
  padding: 0;
  border-radius: 999px;
}

.switch-indicator {
  position: absolute;
  inset: 4px auto 4px 4px;
  width: calc((100% - 8px) / 2);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  pointer-events: none;
  transition: transform 0.3s var(--ease-spring);
}

.switch-indicator.is-second {
  transform: translateX(100%);
}

.profile-option {
  position: relative;
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 44px;
  padding: 6px 8px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: 0;
  border-radius: 999px;
  overflow-wrap: anywhere;
  color: var(--text-dim);
  transition: color 0.2s, transform 0.2s;
}

.profile-option.is-current {
  color: #fff;
}

.profile-option:active {
  transform: scale(0.95);
}

.control-tooltip {
  position: absolute;
  top: calc(100% + 10px);
  left: 50%;
  transform: translate(var(--tooltip-x, -50%), -4px);
  opacity: 0;
  pointer-events: none;
  white-space: nowrap;
  padding: 5px 9px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(8, 11, 24, 0.94);
  font-size: 11px;
  color: var(--text-strong);
  transition: opacity 0.18s, transform 0.18s;
}

.toolbar-button:focus-visible .control-tooltip {
  opacity: 1;
  transform: translate(var(--tooltip-x, -50%), 0);
}

@media (hover: hover) and (pointer: fine) {
  .toolbar-button:hover {
    color: #fff;
    background: var(--glass-hover);
    transform: translateY(-2px);
  }

  .toolbar-button:hover .control-tooltip {
    opacity: 1;
    transform: translate(var(--tooltip-x, -50%), 0);
  }

  .profile-option:hover {
    color: #fff;
  }
}

@media (min-width: 1024px) and (max-height: 850px) {
  .home-toolbar {
    margin-top: 14px;
  }

  .container {
    padding-top: 16px;
    padding-bottom: 16px;
  }

  .m-device :deep(.devices) {
    padding: 20px 24px;
  }

  .m-device :deep(.device) {
    padding: 10px 0;
  }
}

@media (max-width: 1023px) {
  .container {
    grid-template-columns: 1fr;
    width: min(620px, 100% - 32px);
    align-content: start;
    padding-top: 26px;
    /* 常用入口紧随身份，减少手机访客到达内容所需的滚动。 */
    display: flex;
    flex-direction: column;
    row-gap: 28px;
  }

  /* 手机先身份、再六个入口；时间与设备保留自然高度。 */
  .col-side,
  .col-main {
    display: contents;
  }

  .m-hero {
    order: 1;
  }

  .m-time { order: 6; }
  .m-device { order: 7; }

  .m-sites {
    order: 2;
  }

  .is-minimal .container {
    justify-content: center;
  }
}

@media (max-width: 540px) {
  .container {
    width: min(100% - 24px, 440px);
    padding-top: 22px;
    row-gap: 24px;
  }

  .home-toolbar {
    gap: 10px;
  }

  .profile-switch {
    width: 190px;
  }
}

@media (max-width: 360px) {
  .home-toolbar {
    gap: 6px;
  }

  .toolbar-button:first-child .control-tooltip { left: 0; --tooltip-x: 0%; }
  .toolbar-button:last-child .control-tooltip { right: 0; left: auto; --tooltip-x: 0%; }


  .profile-option {
    padding: 5px 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .profile-next-enter-active,.profile-next-leave-active,.profile-previous-enter-active,.profile-previous-leave-active,.toolbar-button,.profile-option,.switch-indicator,.control-tooltip { transition: none; }
  .profile-next-enter-from,
  .profile-previous-leave-to,
  .profile-next-leave-to,
  .profile-previous-enter-from,
  .toolbar-button:hover,
  .toolbar-button:active,
  .profile-option:active {
    transform: none;
  }
}
</style>
