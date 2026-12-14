<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { safeStorage } from '@/utils'
import {
  HUB_FAVORITE_ENTRIES_STORAGE_KEY,
  HUB_WIDGET_CARDS_STORAGE_KEY,
  moveHubWidgetCard,
  sanitizeFavoriteEntries,
  sanitizeHubWidgetCards,
  sortEntriesWithFavorites,
  toggleFavoriteEntry,
  toggleHubWidgetCard,
  type HubWidgetCardConfig,
  type HubWidgetCardId,
} from '@/lib/hubWidgetsConfig'

import { lixqConfig, tangwzConfig, coupleConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const HubCommandBar = defineAsyncComponent(() => import('@/components/hubAsyncPanels').then((m) => m.HubCommandBar))
const HubWidgetsBar = defineAsyncComponent(() => import('@/components/hubAsyncPanels').then((m) => m.HubWidgetsBar))
const HubDataCards = defineAsyncComponent(() => import('@/components/hubAsyncPanels').then((m) => m.HubDataCards))

const HEART_PATH =
  'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z'
const quickLinks = [
  { label: 'Blog', to: '/blog', icon: 'M4 5h16M4 12h16M4 19h10' },
  { label: '小窝', to: '/nest', icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z' },
  { label: '留言板', to: '/guestbook', icon: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H8l-4 4V6a1 1 0 0 1 1-1Z' },
  { label: '关于', to: '/about', icon: 'M12 16v-4m0-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z' },
]
const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()

const showWidgetConfig = ref(false)
const widgetCards = ref<HubWidgetCardConfig[]>((() => {
  try {
    const raw = safeStorage.get(HUB_WIDGET_CARDS_STORAGE_KEY)
    return raw ? sanitizeHubWidgetCards(JSON.parse(raw)) : sanitizeHubWidgetCards(null)
  } catch {
    return sanitizeHubWidgetCards(null)
  }
})())

function toggleWidgetCardVisibility(id: HubWidgetCardId): void {
  widgetCards.value = toggleHubWidgetCard(widgetCards.value, id)
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

function moveWidgetCardOrder(id: HubWidgetCardId, direction: 'up' | 'down'): void {
  widgetCards.value = moveHubWidgetCard(widgetCards.value, id, direction)
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

type HubLayoutPresetId = 'panoramic' | 'minimal' | 'data-first'

const HUB_LAYOUT_PRESETS: Array<{ id: HubLayoutPresetId; label: string }> = [
  { id: 'panoramic', label: '默认全景' },
  { id: 'minimal', label: '专注极简' },
  { id: 'data-first', label: '数据优先' },
]

const activeLayoutPreset = ref<HubLayoutPresetId>('panoramic')
const refreshTick = ref(0)
const lastRefreshedAt = ref('')

function applyLayoutPreset(presetId: HubLayoutPresetId): void {
  activeLayoutPreset.value = presetId
  const byId = new Map(widgetCards.value.map((c) => [c.id, c]))
  const buildList = (order: HubWidgetCardId[], visibleSet: Set<HubWidgetCardId>): HubWidgetCardConfig[] => {
    const rest = widgetCards.value.filter((c) => !order.includes(c.id))
    const ordered = order.map((id) => byId.get(id)).filter((c): c is HubWidgetCardConfig => Boolean(c))
    return [...ordered, ...rest].map((c) => ({ ...c, visible: visibleSet.has(c.id) }))
  }
  if (presetId === 'panoramic') {
    widgetCards.value = buildList(['widgets-bar', 'data-cards', 'quick-links', 'command-bar'], new Set(['widgets-bar', 'data-cards', 'quick-links', 'command-bar']))
  } else if (presetId === 'minimal') {
    widgetCards.value = buildList(['command-bar', 'quick-links', 'widgets-bar', 'data-cards'], new Set(['command-bar', 'quick-links']))
  } else {
    widgetCards.value = buildList(['data-cards', 'widgets-bar', 'command-bar', 'quick-links'], new Set(['data-cards', 'widgets-bar', 'command-bar', 'quick-links']))
  }
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

function refreshAllWidgets(): void {
  refreshTick.value += 1
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  lastRefreshedAt.value = `${hh}:${mm}:${ss}`
}

const favoriteEntries = ref<string[]>((() => {
  try {
    const raw = safeStorage.get(HUB_FAVORITE_ENTRIES_STORAGE_KEY)
    return raw ? sanitizeFavoriteEntries(JSON.parse(raw)) : []
  } catch {
    return []
  }
})())

function toggleQuickLinkFavorite(to: string): void {
  favoriteEntries.value = toggleFavoriteEntry(favoriteEntries.value, to)
  safeStorage.set(HUB_FAVORITE_ENTRIES_STORAGE_KEY, JSON.stringify(favoriteEntries.value))
}

const orderedQuickLinks = computed(() => sortEntriesWithFavorites(quickLinks, favoriteEntries.value))

const daysTogether = computed(() => {
  const raw = coupleProfile.value?.anniversary || coupleConfig.anniversary
  const [y, m, d] = raw.split('-').map(Number)
  const now = new Date()
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceUtc = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)
  return Math.max(1, Math.floor((todayUtc - sinceUtc) / 86_400_000) + 1)
})
const profiles = computed(() => [
  {
    name: tangwzConfig.name,
    avatar: siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || tangwzConfig.avatar,
    letter: tangwzConfig.name[0] ?? 'T',
    quote: tangwzConfig.quote,
    url: '/tangwz',
  },
  {
    name: lixqConfig.name,
    avatar: siteSettings.value?.lixq_avatar || coupleProfile.value?.avatar2 || lixqConfig.avatar,
    letter: lixqConfig.name[0] ?? 'L',
    quote: lixqConfig.quote,
    url: '/lixq',
  },
])
</script>

<template>
  <div class="hub-page">
    <main class="container">
      <header class="heading enter-blur" style="--d: 0.1s">
        <h1 class="signature">
          <span>{{ tangwzConfig.name }}</span>
          <span class="amp" aria-hidden="true">&</span>
          <span>{{ lixqConfig.name }}</span>
        </h1>
        <svg class="signature-flourish" viewBox="0 0 220 20" fill="none" aria-hidden="true">
          <path d="M6 13 C48 20 96 3 132 8 C166 12 196 6 214 11" pathLength="100" />
        </svg>
        <p class="sub">欢迎来到我们的小小角落</p>
        <p class="hub-milestone" aria-label="相伴天数">
          <span class="milestone-dot" aria-hidden="true"></span>
          <span>在一起第 {{ daysTogether }} 天</span>
        </p>
      </header>

      <div class="profiles">
        <template v-for="(profile, index) in profiles" :key="profile.url">
          <!-- 入场与指针位移分层，玻璃卡片不经过 blur 入场。 -->
          <div class="cell enter" :style="{ '--d': `${0.28 + index * 0.12}s` }">
            <RouterLink
              v-tilt
              class="profile-card glass spotlight"
              :data-profile="profile.url.slice(1)"
              :to="profile.url"
              :aria-label="`${profile.name} 的主页`"
            >
              <div class="avatar">
                <img v-if="profile.avatar" :src="profile.avatar" alt="" decoding="async" />
                <span v-else>{{ profile.letter }}</span>
              </div>
              <div class="profile-copy">
                <h2 class="profile-name">{{ profile.name }}</h2>
                <p class="profile-quote">{{ profile.quote }}</p>
                <span class="profile-go" aria-hidden="true">进入主页 <span class="go-arrow">→</span></span>
              </div>
            </RouterLink>
          </div>

          <div v-if="index === 0" class="heart-cell enter" style="--d: 0.5s">
            <RouterLink class="heart" to="/love" aria-label="情侣空间" title="情侣空间">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true">
                <path :d="HEART_PATH" />
              </svg>
              <span class="heart-label">情侣空间</span>
            </RouterLink>
          </div>
        </template>
      </div>

      <div class="hub-config-bar enter" style="--d: 0.52s">
        <button
          type="button"
          class="quick-link glass-chip spotlight"
          :aria-expanded="showWidgetConfig"
          @click="showWidgetConfig = !showWidgetConfig"
        >
          <span>{{ showWidgetConfig ? '收起小组件配置' : '自定义小组件' }}</span>
        </button>
        <button
          type="button"
          class="quick-link glass-chip spotlight"
          aria-label="刷新全部组件数据"
          @click="refreshAllWidgets"
        >
          <span>刷新全部组件数据</span>
        </button>
        <span v-if="lastRefreshedAt" class="hub-refresh-status" role="status">
          已于 {{ lastRefreshedAt }} 刷新
        </span>
      </div>

      <div class="hub-preset-bar enter" style="--d: 0.54s" role="group" aria-label="布局预设切换">
        <button
          v-for="preset in HUB_LAYOUT_PRESETS"
          :key="preset.id"
          type="button"
          class="quick-link glass-chip"
          :class="{ 'is-active': activeLayoutPreset === preset.id }"
          :aria-pressed="activeLayoutPreset === preset.id"
          @click="applyLayoutPreset(preset.id)"
        >
          <span>{{ preset.label }}</span>
        </button>
      </div>

      <section v-if="showWidgetConfig" class="hub-widget-config glass" aria-label="Hub 小组件配置">
        <div
          v-for="(card, idx) in widgetCards"
          :key="card.id"
          class="hub-widget-config-row"
        >
          <label class="hub-widget-config-label">
            <input
              type="checkbox"
              :checked="card.visible"
              @change="toggleWidgetCardVisibility(card.id)"
            />
            <span>{{ card.label }}</span>
          </label>
          <div class="hub-widget-config-actions">
            <button
              type="button"
              class="quick-link glass-chip"
              :disabled="idx === 0"
              :aria-label="`上移 ${card.label}`"
              @click="moveWidgetCardOrder(card.id, 'up')"
            >
              ↑
            </button>
            <button
              type="button"
              class="quick-link glass-chip"
              :disabled="idx === widgetCards.length - 1"
              :aria-label="`下移 ${card.label}`"
              @click="moveWidgetCardOrder(card.id, 'down')"
            >
              ↓
            </button>
          </div>
        </div>
      </section>

      <template v-for="card in widgetCards" :key="card.id">
        <HubWidgetsBar
          v-if="card.id === 'widgets-bar' && card.visible"
          :key="`widgets-${refreshTick}`"
          :anniversary="coupleProfile?.anniversary || coupleConfig.anniversary"
        />

        <HubDataCards v-else-if="card.id === 'data-cards' && card.visible" :key="`data-${refreshTick}`" />

        <nav
          v-else-if="card.id === 'quick-links' && card.visible"
          class="quick-links enter"
          style="--d: 0.58s"
          aria-label="公开入口"
        >
          <div
            v-for="item in orderedQuickLinks"
            :key="item.to"
            class="quick-link-wrap"
          >
            <RouterLink
              class="quick-link glass-chip spotlight"
              :to="item.to"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path :d="item.icon" />
              </svg>
              <span>{{ item.label }}</span>
            </RouterLink>
            <button
              type="button"
              class="quick-link-fav"
              :aria-pressed="favoriteEntries.includes(item.to)"
              :aria-label="`${favoriteEntries.includes(item.to) ? '取消收藏' : '收藏'} ${item.label}`"
              @click="toggleQuickLinkFavorite(item.to)"
            >
              {{ favoriteEntries.includes(item.to) ? '★' : '☆' }}
            </button>
          </div>
        </nav>

        <HubCommandBar v-else-if="card.id === 'command-bar' && card.visible" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.hub-page :deep(button:focus-visible),
.hub-page :deep(a:focus-visible),
.hub-page :deep(input:focus-visible) {
  outline: 2px solid #a5b4fc;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .hub-page :deep(button),
  .hub-page :deep(a) {
    min-height: 44px;
    min-width: 44px;
  }
}
.hub-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  padding: 48px 24px;
}

.container {
  width: min(880px, 100%);
  min-width: 0;
  display: grid;
  justify-items: center;
  gap: 32px;
}

.heading {
  position: relative;
  width: 100%;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}

.signature {
  max-width: 100%;
  display: flex;
  align-items: baseline;
  justify-content: center;
  flex-wrap: wrap;
  column-gap: 18px;
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 56px;
  font-weight: 400;
  letter-spacing: 0;
  line-height: 1.6;
  background: linear-gradient(115deg, #dbeafe, #c7d2fe 28%, #fbcfe8 58%, #fff 72%, #e9d5ff);
  background-size: 180% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 16px rgba(199, 210, 254, 0.24));
  animation: hub-shine 12s ease-in-out infinite alternate;
}

.signature span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.amp {
  font-size: 0.6em;
  opacity: 0.75;
}

.signature-flourish {
  width: 176px;
  height: 16px;
  margin: -12px 0 2px;
  overflow: visible;
  color: rgba(233, 213, 255, 0.7);
}

.signature-flourish path {
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  animation: hub-sign 0.9s var(--ease-soft) 0.32s forwards;
}

@keyframes hub-sign {
  to { stroke-dashoffset: 0; }
}

@keyframes hub-shine {
  from { background-position: 0% 50%; }
  to { background-position: 100% 50%; }
}

.sub {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.76);
  letter-spacing: 0;
  text-shadow: 0 2px 10px rgba(2, 6, 23, 0.7);
}

.hub-milestone {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 2px;
  padding: 5px 13px;
  border-radius: 999px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.86);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  font-variant-numeric: tabular-nums;
}

.milestone-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-2, #f472b6);
  box-shadow: 0 0 8px rgba(244, 114, 182, 0.75);
}

.profiles {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 56px minmax(0, 1fr);
  align-items: stretch;
  gap: 24px;
}

.cell {
  display: grid;
  min-width: 0;
}

.profile-card {
  --portrait-ink: 176 223 225;
  --card-lift: 0px;
  --card-scale: 1;
  position: relative;
  min-width: 0;
  min-height: 302px;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 22px;
  padding: 34px 28px;
  cursor: pointer;
  touch-action: manipulation;
  transform: perspective(1000px) translateY(var(--card-lift))
    rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) scale(var(--card-scale));
  transition:
    transform 0.4s var(--ease-spring),
    border-color 0.3s,
    box-shadow 0.3s;
}

.profile-card[data-profile='lixq'] { --portrait-ink: 244 201 173; }

.profile-card::after {
  background: linear-gradient(155deg, rgb(var(--portrait-ink) / 0.13), transparent 48%, rgb(8 15 20 / 0.18));
  animation: none;
}

.profile-card:focus-visible {
  --card-lift: -4px;
  outline: 2px solid rgba(255, 255, 255, 0.8);
  outline-offset: 5px;
  border-color: rgba(255, 255, 255, 0.2);
}

.avatar {
  position: relative;
  width: 96px;
  height: 96px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 38px;
  font-weight: 400;
  color: #fff;
  background: linear-gradient(145deg, rgba(199, 210, 254, 0.16), rgba(251, 207, 232, 0.06));
  border: 1px solid rgb(var(--portrait-ink) / 0.62);
  box-shadow:
    0 0 0 5px rgb(var(--portrait-ink) / 0.09),
    0 12px 30px rgba(2, 6, 23, 0.38);
  transition: transform 0.4s var(--ease-spring), box-shadow 0.3s;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.25);
  pointer-events: none;
}

.profile-copy {
  min-width: 0;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}

.profile-name {
  max-width: 100%;
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 30px;
  font-weight: 400;
  letter-spacing: 0;
  line-height: 1.5;
  color: var(--text-strong);
  overflow-wrap: anywhere;
  text-shadow: 0 2px 12px rgba(2, 6, 23, 0.6);
}

.profile-quote {
  max-width: 260px;
  min-height: 48px;
  font-size: 13px;
  line-height: 1.85;
  color: rgba(255, 255, 255, 0.84);
  text-wrap: balance;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.6);
  overflow-wrap: anywhere;
}

.profile-go {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
  font-size: 12.5px;
  letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.72);
  transition: color 0.25s;
}

.go-arrow {
  display: inline-block;
  transition: transform 0.28s var(--ease-spring);
}

.profile-card:focus-visible .profile-go,
.profile-card:hover .profile-go {
  color: var(--text-strong);
}

.profile-card:focus-visible .go-arrow,
.profile-card:hover .go-arrow {
  transform: translateX(3px);
}

.quick-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  max-width: 100%;
}

.quick-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 15px;
  border-radius: 999px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.82);
  text-shadow: 0 1px 6px rgba(2, 6, 23, 0.6);
  touch-action: manipulation;
  transition:
    transform 0.25s var(--ease-spring),
    border-color 0.25s,
    color 0.25s;
}

.quick-link:hover {
  color: var(--text-strong);
  border-color: rgba(255, 255, 255, 0.26);
  transform: translateY(-2px);
}

.quick-link:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.85);
  outline-offset: 2px;
}

.profile-card:focus-visible .avatar {
  transform: translateY(-4px) scale(1.035);
}

.heart-cell {
  position: relative;
  align-self: center;
  justify-self: center;
}

.heart-cell::before,
.heart-cell::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 24px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.24));
  pointer-events: none;
}

.heart-cell::before {
  right: calc(100% + 1px);
}

.heart-cell::after {
  left: calc(100% + 1px);
  rotate: 180deg;
}

.heart {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: var(--accent-pink);
  background: transparent;
  box-shadow: 0 8px 24px rgba(2, 6, 23, 0.22);
  touch-action: manipulation;
  transition: border-color 0.3s, box-shadow 0.3s, transform 0.3s var(--ease-spring);
}

.heart svg {
  filter: drop-shadow(0 2px 7px rgba(244, 114, 182, 0.45));
  animation: hub-heart 3.6s ease-in-out infinite;
}

.heart-label {
  position: absolute;
  top: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  color: #f5e1de;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  text-shadow: 0 1px 6px #131519;
}

.heart:focus-visible {
  outline: 2px solid #fbcfe8;
  outline-offset: 5px;
  border-color: rgba(251, 207, 232, 0.65);
}

.heart:focus-visible svg {
  animation-play-state: paused;
}

@keyframes hub-heart {
  0%, 65%, 100% { transform: scale(1); }
  77% { transform: scale(1.09); }
  88% { transform: scale(1.025); }
}

@media (hover: hover) and (pointer: fine) {
  .profile-card:hover {
    --card-lift: -5px;
    border-color: rgba(255, 255, 255, 0.2);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.3),
      inset 0 -1px 0 rgba(255, 255, 255, 0.07),
      0 24px 52px rgba(2, 6, 23, 0.46);
  }

  .profile-card:hover .avatar {
    transform: translateY(-4px) scale(1.035);
    box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.07), 0 16px 32px rgba(2, 6, 23, 0.42);
  }

  .heart:hover {
    transform: translateY(-2px);
    border-color: rgba(251, 207, 232, 0.6);
    box-shadow: 0 8px 28px rgba(244, 114, 182, 0.15);
  }

  .heart:hover svg {
    animation-play-state: paused;
  }
}

.profile-card:active {
  --card-lift: 0px;
  --card-scale: 0.985;
  transition-duration: 0.12s;
}

.heart:active {
  transform: scale(0.95);
}

@media (max-width: 720px) {
  .hub-page {
    padding: 32px 20px;
  }

  .container {
    width: min(520px, 100%);
    gap: 24px;
  }

  .signature {
    font-size: 42px;
    column-gap: 14px;
  }

  .profiles {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .profile-card {
    min-height: 142px;
    grid-template-columns: 76px minmax(0, 1fr);
    align-items: center;
    justify-items: start;
    gap: 20px;
    padding: 24px;
  }

  .avatar {
    width: 76px;
    height: 76px;
    font-size: 30px;
  }

  .profile-copy {
    justify-items: start;
    text-align: left;
    gap: 6px;
  }

  .profile-name {
    font-size: 25px;
  }

  .profile-quote {
    max-width: none;
    min-height: 0;
  }

  .heart-cell::before,
  .heart-cell::after {
    left: 50%;
    width: 1px;
    height: 12px;
    background: linear-gradient(180deg, transparent, rgba(255, 255, 255, 0.24));
  }

  .heart-cell::before {
    top: auto;
    right: auto;
    bottom: calc(100% + 1px);
  }

  .heart-cell::after {
    top: calc(100% + 1px);
  }

  .heart {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding-inline: 15px;
    width: auto;
    height: 44px;
    border-radius: 999px;
    background: rgb(22 17 24 / 0.3);
  }

  .heart-label {
    position: static;
    transform: none;
  }

  .heart svg {
    width: 23px;
    height: 23px;
  }
}

@media (max-width: 480px) {
  .hub-page {
    padding: 24px 12px;
  }

  .container {
    gap: 20px;
  }

  .heading {
    gap: 6px;
  }

  .signature {
    font-size: 36px;
    column-gap: 12px;
  }

  .signature-flourish {
    width: 132px;
    height: 12px;
    margin-top: -8px;
    margin-bottom: 0;
  }

  .sub {
    font-size: 13px;
  }

  .profile-card {
    min-height: 132px;
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 14px;
    padding: 18px;
  }

  .avatar {
    width: 64px;
    height: 64px;
    font-size: 27px;
  }

  .profile-name {
    font-size: 23px;
  }

  .profile-quote {
    font-size: 12px;
    line-height: 1.8;
  }

}

@media (max-width: 360px) {
  .signature {
    font-size: 32px;
    column-gap: 10px;
  }

  .profile-card {
    gap: 10px;
    padding: 18px 14px;
  }

  .quick-links {
    gap: 8px;
  }

  .quick-link {
    padding: 0 12px;
    font-size: 12.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .profile-card,
  .profile-card .avatar,
  .profile-card:hover .avatar,
  .profile-card:focus-visible .avatar,
  .go-arrow,
  .quick-link,
  .heart,
  .heart:hover,
  .heart:active {
    transform: none;
    transition: none;
  }

  .signature,
  .heart svg {
    animation: none;
  }

  .signature-flourish path {
    stroke-dashoffset: 0;
    animation: none;
  }
}
</style>
