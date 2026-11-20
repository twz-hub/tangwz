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
import { useMinimal } from '@/composables/useMinimal'

const route = useRoute()
const profileKey = computed(() => String(route.meta.profile ?? 'tangwz'))

const { minimal, toggle } = useMinimal()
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
  <div class="page" :class="{ 'is-minimal': minimal }" :data-page-loading="changingProfile">
    <header class="home-toolbar enter" style="--d: 0s">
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
              <HeroCard />
            </div>
            <div v-show="!minimal" ref="devices" class="m-device">
              <DevicePanel class="enter" style="--d: 0.18s" />
            </div>
          </div>
          <div class="col-main">
            <div ref="clock" class="m-time">
              <TimePanel class="enter" style="--d: 0.16s" />
            </div>
            <div v-show="!minimal" ref="sites" class="m-sites">
              <SiteList />
            </div>
          </div>
        </main>
        <PageFooter class="enter" style="--d: 0.3s" />
      </ProfileScope>
    </Transition>
  </div>
</template>

<style scoped>
/*
 * 卡片按内容自然大小分配；两列拉伸到同高（四边对齐），
 * 列内用 space-between，高度差全部落进两卡之间的中缝——"中间可空，四边对齐"。
 */
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  /* 抬到背景层之上（Backdrop 是 fixed z-index:0） */
  position: relative;
  z-index: 1;
}

.container {
  flex: 1;
  width: min(1520px, 100% - 64px);
  margin: 0 auto;
  padding: clamp(20px, 4vh, 44px) 0 24px;
  display: grid;
  /* 两列等宽（约 460px）并整体居中：右列不再吃满剩余宽度，自然靠向中间 */
  grid-template-columns: minmax(340px, 460px) minmax(340px, 460px);
  gap: 96px;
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
  gap: 32px;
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
  margin: max(20px, env(safe-area-inset-top, 0px)) auto 0;
  position: relative;
  z-index: 10;
  animation-duration: 0.45s;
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
  transition: color 0.2s, background 0.2s, transform 0.25s var(--ease-spring), box-shadow 0.25s;
}

.toolbar-button[aria-pressed='true'] {
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.3), 0 6px 20px rgba(2, 6, 23, 0.25);
}

.toolbar-button:active {
  transform: scale(0.92);
}

.profile-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 212px;
  min-height: 44px;
  padding: 4px;
  border-radius: 999px;
}

.switch-indicator {
  position: absolute;
  inset: 4px auto 4px 4px;
  width: calc((100% - 8px) / 2);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.17), 0 2px 8px rgba(2, 6, 23, 0.12);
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
  min-height: 34px;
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

  /* 列容器退场，让四张卡直接参与 container 的排序 */
  .col-side,
  .col-main {
    display: contents;
  }

  .m-hero {
    order: 1;
  }

  .m-time {
    order: 3;
  }

  .m-device {
    order: 4;
  }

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

  .toolbar-button {
    width: 40px;
    height: 40px;
    flex-basis: 40px;
  }

  .toolbar-button:first-child .control-tooltip { left: 0; --tooltip-x: 0%; }
  .toolbar-button:last-child .control-tooltip { right: 0; left: auto; --tooltip-x: 0%; }

  .profile-switch {
    width: min(212px, calc(100vw - 116px));
    min-height: 40px;
  }

  .profile-option {
    min-height: 30px;
    padding: 5px 6px;
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .toolbar-button:hover,
  .toolbar-button:active,
  .profile-option:active {
    transform: none;
  }
}
</style>
