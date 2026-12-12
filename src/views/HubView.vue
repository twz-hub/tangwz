<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { lixqConfig, tangwzConfig, coupleConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { fetchPosts } from '@/lib/api'
import { buildRouteEntries, postsToSearchEntries, rankHubSearch, type HubSearchEntry } from '@/lib/hubSearch'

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
const router = useRouter()
const searchInputRef = ref<HTMLInputElement | null>(null)
const searchQuery = ref('')
const activeIndex = ref(0)
const postEntries = ref<HubSearchEntry[]>([])
const postsLoaded = ref(false)
const postsLoading = ref(false)
let postsAbort: AbortController | null = null

async function ensurePostsLoaded(): Promise<void> {
  if (postsLoaded.value || postsLoading.value) return
  postsLoading.value = true
  postsAbort = new AbortController()
  try {
    const { posts } = await fetchPosts(50, 0, postsAbort.signal)
    postEntries.value = postsToSearchEntries(posts)
    postsLoaded.value = true
  } catch {
    // 离线或 API 不可用时静默降级，仍可搜索站内入口
  } finally {
    postsLoading.value = false
    postsAbort = null
  }
}

const searchEntries = computed<HubSearchEntry[]>(() => [
  ...buildRouteEntries(tangwzConfig.name, lixqConfig.name),
  ...postEntries.value,
])

const filteredEntries = computed(() => rankHubSearch(searchEntries.value, searchQuery.value))

watch(searchQuery, (val) => {
  if (val.trim()) void ensurePostsLoaded()
})

watch(filteredEntries, (list) => {
  if (activeIndex.value >= list.length) activeIndex.value = 0
})

function onGlobalKeydown(event: KeyboardEvent): void {
  const isCmdK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
  const target = event.target as HTMLElement | null
  const isTyping =
    target?.tagName === 'INPUT'
    || target?.tagName === 'TEXTAREA'
    || target?.tagName === 'SELECT'
    || Boolean(target?.isContentEditable)
  const isSlash = event.key === '/' && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey
  if (isCmdK || isSlash) {
    event.preventDefault()
    searchInputRef.value?.focus()
    void ensurePostsLoaded()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  postsAbort?.abort()
})

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    searchQuery.value = ''
    activeIndex.value = 0
    searchInputRef.value?.blur()
    return
  }
  const list = filteredEntries.value
  if (list.length === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % list.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + list.length) % list.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const target = list[activeIndex.value] ?? list[0]
    if (target) void router.push(target.to)
  }
}

const toolOpen = ref(false)
const pickerOptions = ['火锅', '烤肉', '日料', '轻食', '家常菜', '面条', '奶茶散步']
const pickerResult = ref('')
const quickNote = ref('')

function rollPicker(): void {
  const idx = Math.floor(Math.random() * pickerOptions.length)
  pickerResult.value = pickerOptions[idx] ?? pickerOptions[0]
}

const HUB_QUOTES = [
  '把普通的日子过得闪闪发光',
  '慢慢来，一切都会如期而至',
  '风吹过的时候，记得抬头看看天',
  '今天也要好好吃饭，好好休息',
  '山海自有归期，风雨自有相逢',
]
const quoteIdx = ref(Math.floor(Math.random() * HUB_QUOTES.length))
const currentQuote = computed(() => HUB_QUOTES[quoteIdx.value] ?? HUB_QUOTES[0])
function nextQuote(): void {
  quoteIdx.value = (quoteIdx.value + 1) % HUB_QUOTES.length
}

const todayLabel = computed(() => {
  const now = new Date()
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()] ?? ''
  const h = now.getHours()
  const greet = h < 6 ? '夜深了' : h < 12 ? '早安' : h < 18 ? '午安' : '晚安'
  return `${now.getMonth() + 1}月${now.getDate()}日 周${week} · ${greet}`
})

const POMO_SECONDS = 25 * 60
const pomoLeft = ref(POMO_SECONDS)
const pomoRunning = ref(false)
let pomoTimer: number | null = null

const pomoText = computed(() => {
  const m = String(Math.floor(pomoLeft.value / 60)).padStart(2, '0')
  const s = String(pomoLeft.value % 60).padStart(2, '0')
  return `${m}:${s}`
})

function togglePomo(): void {
  if (pomoRunning.value) {
    if (pomoTimer !== null) window.clearInterval(pomoTimer)
    pomoTimer = null
    pomoRunning.value = false
    return
  }
  if (pomoLeft.value <= 0) pomoLeft.value = POMO_SECONDS
  pomoRunning.value = true
  pomoTimer = window.setInterval(() => {
    if (pomoLeft.value > 0) {
      pomoLeft.value -= 1
    } else {
      if (pomoTimer !== null) window.clearInterval(pomoTimer)
      pomoTimer = null
      pomoRunning.value = false
    }
  }, 1000)
}

function resetPomo(): void {
  if (pomoTimer !== null) window.clearInterval(pomoTimer)
  pomoTimer = null
  pomoRunning.value = false
  pomoLeft.value = POMO_SECONDS
}

onBeforeUnmount(() => {
  if (pomoTimer !== null) window.clearInterval(pomoTimer)
})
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

      <section class="hub-widgets enter" style="--d: 0.54s" aria-label="Hub 小组件">
        <div class="hub-widget glass-chip">
          <span class="hub-widget-dot" aria-hidden="true"></span>
          <span>{{ todayLabel }}</span>
        </div>
        <button type="button" class="hub-widget hub-widget-btn glass-chip spotlight" title="点击切换一句" @click="nextQuote">
          <span>{{ currentQuote }}</span>
        </button>
        <div class="hub-widget glass-chip">
          <button type="button" class="hub-pomo-btn" :aria-label="pomoRunning ? '暂停专注计时' : '开始专注计时'" @click="togglePomo">
            {{ pomoRunning ? '⏸' : '▶' }} {{ pomoText }}
          </button>
          <button v-if="pomoLeft !== POMO_SECONDS" type="button" class="hub-pomo-reset" aria-label="重置专注计时" @click="resetPomo">↺</button>
        </div>
      </section>

      <nav class="quick-links enter" style="--d: 0.58s" aria-label="公开入口">
        <RouterLink
          v-for="item in quickLinks"
          :key="item.to"
          class="quick-link glass-chip spotlight"
          :to="item.to"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="item.icon" />
          </svg>
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <section class="hub-search glass enter" style="--d: 0.62s" aria-label="Hub 搜索">
        <div class="hub-search-bar">
          <svg class="hub-search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref="searchInputRef"
            v-model="searchQuery"
            type="search"
            class="hub-search-input"
            placeholder="搜索入口或文章：Tangwz / Blog / 情侣空间 / 旅行 / 小窝…"
            aria-label="搜索 Hub 入口与文章"
            @focus="ensurePostsLoaded"
            @keydown="onSearchKeydown"
          />
          <kbd v-if="!searchQuery" class="hub-search-kbd" aria-hidden="true">/ · ⌘K</kbd>
          <button
            v-else
            type="button"
            class="hub-search-clear"
            aria-label="清空搜索"
            @click="searchQuery = ''"
          >
            清空
          </button>
        </div>
        <div v-if="searchQuery.trim()" class="hub-search-results" role="listbox" aria-label="搜索结果">
          <RouterLink
            v-for="(entry, idx) in filteredEntries"
            :key="entry.id"
            class="hub-search-item glass-chip"
            :class="{ 'is-active': idx === activeIndex }"
            :to="entry.to"
            role="option"
            :aria-selected="idx === activeIndex"
          >
            <div class="hub-search-copy">
              <span class="hub-search-title">
                <span class="hub-search-kind">{{ entry.kind === 'post' ? '文章' : '页面' }}</span>
                <span>{{ entry.title }}</span>
              </span>
              <span class="hub-search-sub">{{ entry.subtitle }}</span>
            </div>
            <span class="hub-search-go" aria-hidden="true">→</span>
          </RouterLink>
          <p v-if="filteredEntries.length === 0" class="hub-search-empty">没有找到匹配的入口</p>
        </div>
      </section>
      <section class="hub-tools glass" aria-label="小工具集">
        <div class="hub-tools-head">
          <span>小工具集</span>
          <button type="button" class="hub-tool-toggle" :aria-expanded="toolOpen" @click="toolOpen = !toolOpen">
            {{ toolOpen ? '收起' : '展开' }}
          </button>
        </div>
        <div v-if="toolOpen" class="hub-tools-body">
          <div class="hub-tool-card glass-chip">
            <span class="hub-tool-title">今天吃什么</span>
            <div class="hub-tool-row">
              <button type="button" class="hub-tool-btn" @click="rollPicker">随机抽一个</button>
              <strong v-if="pickerResult">{{ pickerResult }}</strong>
            </div>
          </div>
          <div class="hub-tool-card glass-chip">
            <span class="hub-tool-title">字数速算（{{ quickNote.length }} 字）</span>
            <input v-model="quickNote" type="text" class="hub-tool-input" placeholder="粘贴或输入文本统计字数…" aria-label="字数统计输入框" />
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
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
.profile-card:focus-visible,
.heart:focus-visible,
.quick-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.quick-link {
  min-height: 44px;
}
.hub-search {
  margin-top: 16px;
  padding: 10px 14px;
  border-radius: 18px;
}
.hub-search-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.hub-search-icon {
  color: var(--muted);
  flex-shrink: 0;
}
.hub-search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  color: inherit;
  font-size: 13px;
  line-height: 1.5;
  outline: none;
}
.hub-search-input::placeholder {
  color: var(--muted);
}
.hub-search-kbd,
.hub-search-kind {
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: var(--muted);
  font-size: 11px;
  flex-shrink: 0;
}
.hub-search-kbd {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  padding: 2px 7px;
}
.hub-search-clear {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  border-radius: 8px;
  padding: 3px 9px;
  font-size: 12px;
  cursor: pointer;
}
.hub-search-results {
  margin-top: 10px;
  display: grid;
  gap: 6px;
}
.hub-search-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border-radius: 12px;
  text-decoration: none;
  color: inherit;
  transition: transform 0.18s var(--ease-spring), border-color 0.18s ease;
}
.hub-search-item:hover,
.hub-search-item.is-active {
  border-color: rgba(255, 255, 255, 0.28);
  transform: translateY(-1px);
}
.hub-search-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.hub-search-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
}
.hub-search-kind {
  border-radius: 999px;
  padding: 1px 6px;
}
.hub-search-sub {
  font-size: 11.5px;
  color: var(--muted);
}
.hub-search-go {
  color: var(--muted);
  font-size: 13px;
  flex-shrink: 0;
}
.hub-search-empty {
  margin: 4px 2px 2px;
  font-size: 12.5px;
  color: var(--muted);
}
.hub-tools {
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 18px;
}
.hub-tools-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--muted);
}
.hub-tool-toggle,
.hub-tool-btn {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.hub-tools-body {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}
.hub-tool-card {
  padding: 10px 12px;
  border-radius: 12px;
  display: grid;
  gap: 8px;
}
.hub-tool-title {
  font-size: 12px;
  color: var(--muted);
}
.hub-tool-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.hub-tool-input {
  width: 100%;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  color: inherit;
  font-size: 12.5px;
  padding: 6px 10px;
}
.hub-widgets {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  max-width: 100%;
}
.hub-widget {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.82);
}
.hub-widget-btn {
  cursor: pointer;
  border: 0;
  color: rgba(255, 255, 255, 0.82);
  font: inherit;
}
.hub-widget-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
}
.hub-pomo-btn,
.hub-pomo-reset {
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
  font-variant-numeric: tabular-nums;
}
.hub-pomo-reset {
  opacity: 0.7;
  margin-left: 2px;
}
</style>
