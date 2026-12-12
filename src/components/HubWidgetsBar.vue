<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { coupleConfig } from '@/config'
import {
  computeHubCountdownSummary,
  filterHubQuotes,
  formatPomoClock,
  HUB_MOOD_OPTIONS,
  HUB_POMO_PRESETS,
  HUB_QUOTES_V2,
  normalizeHubDailyState,
  recordFocusCompletion,
  toggleQuoteFavorite,
  type HubDailyState,
  type HubMoodKey,
  type HubPomoPresetKey,
  type HubQuoteCategory,
} from '@/lib/hubWidgets'
import { safeStorage } from '@/utils'

const props = defineProps<{
  anniversary?: string
}>()

const DAILY_STORAGE_KEY = 'tangwz:hub-daily-state'
const QUOTE_FAV_STORAGE_KEY = 'tangwz:hub-quote-favorites'

function getTodayDateKey(): string {
  const now = new Date()
  const y = String(now.getFullYear())
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function loadDailyState(): HubDailyState {
  const todayKey = getTodayDateKey()
  const raw = safeStorage.get(DAILY_STORAGE_KEY)
  if (!raw) return normalizeHubDailyState(null, todayKey)
  try {
    return normalizeHubDailyState(JSON.parse(raw), todayKey)
  } catch {
    return normalizeHubDailyState(null, todayKey)
  }
}

function loadFavoriteQuotes(): string[] {
  const raw = safeStorage.get(QUOTE_FAV_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
    }
  } catch {
    // 忽略损坏缓存
  }
  return []
}

const dailyState = ref<HubDailyState>(loadDailyState())
const favoriteQuoteIds = ref<string[]>(loadFavoriteQuotes())
const quoteCategory = ref<HubQuoteCategory>('all')
const favoritesOnly = ref(false)
const quoteIdx = ref(Math.floor(Math.random() * HUB_QUOTES_V2.length))
const drawerOpen = ref(false)

function persistDailyState(): void {
  safeStorage.set(DAILY_STORAGE_KEY, JSON.stringify(dailyState.value))
}

function selectMood(mood: HubMoodKey): void {
  dailyState.value = {
    ...dailyState.value,
    date: getTodayDateKey(),
    mood,
  }
  persistDailyState()
}

function cycleMood(): void {
  const idx = HUB_MOOD_OPTIONS.findIndex((m) => m.key === dailyState.value.mood)
  const next = HUB_MOOD_OPTIONS[(idx + 1) % HUB_MOOD_OPTIONS.length] ?? HUB_MOOD_OPTIONS[0]!
  selectMood(next.key)
}

function updateMemo(value: string): void {
  dailyState.value = {
    ...dailyState.value,
    date: getTodayDateKey(),
    memo: value.slice(0, 80),
  }
  persistDailyState()
}

const currentMoodOption = computed(
  () => HUB_MOOD_OPTIONS.find((m) => m.key === dailyState.value.mood) ?? HUB_MOOD_OPTIONS[1]!,
)

const todayLabel = computed(() => {
  const now = new Date()
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()] ?? ''
  const h = now.getHours()
  const greet = h < 6 ? '夜深了' : h < 12 ? '早安' : h < 18 ? '午安' : '晚安'
  return `${now.getMonth() + 1}月${now.getDate()}日 周${week} · ${greet}`
})

const filteredQuotes = computed(() => {
  const list = filterHubQuotes(quoteCategory.value, favoritesOnly.value, favoriteQuoteIds.value)
  return list.length > 0 ? list : [...HUB_QUOTES_V2]
})

const currentQuoteItem = computed(() => {
  const list = filteredQuotes.value
  return list[quoteIdx.value % list.length] ?? HUB_QUOTES_V2[0]!
})

const isCurrentQuoteFav = computed(() =>
  favoriteQuoteIds.value.includes(currentQuoteItem.value.id),
)

function nextQuote(): void {
  const len = Math.max(1, filteredQuotes.value.length)
  quoteIdx.value = (quoteIdx.value + 1) % len
}

function toggleCurrentQuoteFav(): void {
  const next = toggleQuoteFavorite(favoriteQuoteIds.value, currentQuoteItem.value.id)
  favoriteQuoteIds.value = next
  safeStorage.set(QUOTE_FAV_STORAGE_KEY, JSON.stringify(next))
}

function setQuoteFilter(cat: HubQuoteCategory, favOnly = false): void {
  quoteCategory.value = cat
  favoritesOnly.value = favOnly
  quoteIdx.value = 0
}

const activePresetKey = ref<HubPomoPresetKey>('focus-25')
const activePreset = computed(
  () => HUB_POMO_PRESETS.find((p) => p.key === activePresetKey.value) ?? HUB_POMO_PRESETS[0]!,
)
const pomoLeft = ref(activePreset.value.seconds)
const pomoRunning = ref(false)
let pomoTimer: number | null = null

const pomoText = computed(() => formatPomoClock(pomoLeft.value))

function selectPreset(key: HubPomoPresetKey): void {
  if (pomoTimer !== null) window.clearInterval(pomoTimer)
  pomoTimer = null
  pomoRunning.value = false
  activePresetKey.value = key
  const found = HUB_POMO_PRESETS.find((p) => p.key === key) ?? HUB_POMO_PRESETS[0]!
  pomoLeft.value = found.seconds
}

function completePomoSession(): void {
  if (activePreset.value.mode === 'focus') {
    const todayKey = getTodayDateKey()
    const updated = recordFocusCompletion(
      {
        date: dailyState.value.date,
        sessions: dailyState.value.focusSessions,
        focusMinutes: dailyState.value.focusMinutes,
      },
      todayKey,
      activePreset.value.seconds,
    )
    dailyState.value = {
      ...dailyState.value,
      date: updated.date,
      focusSessions: updated.sessions,
      focusMinutes: updated.focusMinutes,
    }
    persistDailyState()
  }
}

function togglePomo(): void {
  if (pomoRunning.value) {
    if (pomoTimer !== null) window.clearInterval(pomoTimer)
    pomoTimer = null
    pomoRunning.value = false
    return
  }
  if (pomoLeft.value <= 0) {
    pomoLeft.value = activePreset.value.seconds
  }
  pomoRunning.value = true
  pomoTimer = window.setInterval(() => {
    if (pomoLeft.value > 1) {
      pomoLeft.value -= 1
    } else {
      pomoLeft.value = 0
      if (pomoTimer !== null) window.clearInterval(pomoTimer)
      pomoTimer = null
      pomoRunning.value = false
      completePomoSession()
    }
  }, 1000)
}

function resetPomo(): void {
  if (pomoTimer !== null) window.clearInterval(pomoTimer)
  pomoTimer = null
  pomoRunning.value = false
  pomoLeft.value = activePreset.value.seconds
}

const countdown = computed(() =>
  computeHubCountdownSummary(props.anniversary || coupleConfig.anniversary),
)

onBeforeUnmount(() => {
  if (pomoTimer !== null) window.clearInterval(pomoTimer)
})
</script>

<template>
  <section class="hub-widgets-wrap enter" style="--d: 0.54s" aria-label="Hub 小组件">
    <div class="hub-widgets">
      <div class="hub-widget glass-chip">
        <span class="hub-widget-dot" aria-hidden="true"></span>
        <span>{{ todayLabel }}</span>
        <button
          type="button"
          class="hub-mood-pill"
          :title="`切换今日心情（当前：${currentMoodOption.label}）`"
          :aria-label="`切换今日心情，当前 ${currentMoodOption.label}`"
          @click="cycleMood"
        >
          <span aria-hidden="true">{{ currentMoodOption.icon }}</span>
          <span>{{ currentMoodOption.label }}</span>
        </button>
      </div>

      <div class="hub-widget glass-chip">
        <button
          type="button"
          class="hub-widget-btn spotlight"
          title="点击切换下一句语录"
          @click="nextQuote"
        >
          <span>{{ currentQuoteItem.text }}</span>
        </button>
        <button
          type="button"
          class="hub-quote-fav"
          :class="{ 'is-fav': isCurrentQuoteFav }"
          :aria-pressed="isCurrentQuoteFav"
          :aria-label="isCurrentQuoteFav ? '取消收藏此句语录' : '收藏此句语录'"
          :title="isCurrentQuoteFav ? '已收藏' : '收藏语录'"
          @click="toggleCurrentQuoteFav"
        >
          {{ isCurrentQuoteFav ? '★' : '☆' }}
        </button>
      </div>

      <div class="hub-widget glass-chip">
        <button
          type="button"
          class="hub-pomo-btn"
          :aria-label="pomoRunning ? '暂停专注计时' : '开始专注计时'"
          @click="togglePomo"
        >
          {{ pomoRunning ? '⏸' : '▶' }} {{ pomoText }}
        </button>
        <button
          v-if="pomoLeft !== activePreset.seconds"
          type="button"
          class="hub-pomo-reset"
          aria-label="重置专注计时"
          @click="resetPomo"
        >
          ↺
        </button>
        <span
          v-if="dailyState.focusSessions > 0"
          class="hub-pomo-badge"
          :title="`今日已完成 ${dailyState.focusSessions} 次专注，共 ${dailyState.focusMinutes} 分钟`"
        >
          ×{{ dailyState.focusSessions }}
        </span>
      </div>

      <button
        type="button"
        class="hub-widget hub-widget-btn glass-chip spotlight"
        :aria-expanded="drawerOpen"
        title="展开纪念日里程碑、番茄钟预设与今日微便签"
        @click="drawerOpen = !drawerOpen"
      >
        <span class="hub-countdown-mini">
          <template v-if="countdown.daysUntilAnniversary === 0">
            🎉 {{ countdown.nextAnniversaryYears }} 周年快乐
          </template>
          <template v-else>
            距 {{ countdown.nextMilestoneDays }} 天还有 {{ countdown.daysUntilMilestone }}d
          </template>
        </span>
        <span class="hub-drawer-caret" aria-hidden="true">{{ drawerOpen ? '▴' : '▾' }}</span>
      </button>
    </div>

    <div v-if="drawerOpen" class="hub-widgets-drawer glass" aria-label="Hub 小组件二期面板">
      <div class="hub-drawer-grid">
        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">纪念日与百日里程碑</span>
            <span class="hub-drawer-badge">第 {{ countdown.daysTogether }} 天</span>
          </div>
          <p class="hub-drawer-line">
            <span>{{ countdown.nextAnniversaryYears }} 周年（{{ countdown.nextAnniversaryDate }}）</span>
            <strong>{{ countdown.daysUntilAnniversary === 0 ? '就在今天' : `还有 ${countdown.daysUntilAnniversary} 天` }}</strong>
          </p>
          <p class="hub-drawer-line">
            <span>下一刻度 · {{ countdown.nextMilestoneDays }} 天</span>
            <strong>{{ countdown.daysUntilMilestone === 0 ? '已达成' : `剩 ${countdown.daysUntilMilestone} 天` }}</strong>
          </p>
          <div class="hub-progress-bar" role="progressbar" :aria-valuenow="countdown.milestoneProgressPct" aria-valuemin="0" aria-valuemax="100">
            <span class="hub-progress-fill" :style="{ width: `${countdown.milestoneProgressPct}%` }"></span>
          </div>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">专注时钟预设</span>
            <span class="hub-drawer-badge">今日 {{ dailyState.focusSessions }} 次 · {{ dailyState.focusMinutes }}m</span>
          </div>
          <div class="hub-chip-row">
            <button
              v-for="preset in HUB_POMO_PRESETS"
              :key="preset.key"
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': activePresetKey === preset.key }"
              @click="selectPreset(preset.key)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">语录频道</span>
            <span class="hub-drawer-badge">收藏 {{ favoriteQuoteIds.length }}</span>
          </div>
          <div class="hub-chip-row">
            <button
              v-for="cat in ([
                { key: 'all', label: '全部' },
                { key: 'warm', label: '治愈' },
                { key: 'love', label: '心动' },
                { key: 'calm', label: '松弛' },
              ] as const)"
              :key="cat.key"
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': !favoritesOnly && quoteCategory === cat.key }"
              @click="setQuoteFilter(cat.key, false)"
            >
              {{ cat.label }}
            </button>
            <button
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': favoritesOnly }"
              @click="setQuoteFilter('all', !favoritesOnly)"
            >
              ★ 收藏夹
            </button>
          </div>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">今日心情与微便签</span>
            <span class="hub-drawer-badge">{{ dailyState.memo.length }}/80</span>
          </div>
          <div class="hub-chip-row">
            <button
              v-for="mood in HUB_MOOD_OPTIONS"
              :key="mood.key"
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': dailyState.mood === mood.key }"
              @click="selectMood(mood.key)"
            >
              {{ mood.icon }} {{ mood.label }}
            </button>
          </div>
          <input
            :value="dailyState.memo"
            type="text"
            maxlength="80"
            class="hub-memo-input"
            placeholder="记一句今天的小闪光或提醒（自动保存）…"
            aria-label="今日随手微便签"
            @input="updateMemo(($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hub-widgets-wrap {
  width: 100%;
  display: grid;
  justify-items: center;
  gap: 10px;
}

.hub-widgets {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.hub-widget {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.84);
}

.hub-widget-btn,
.hub-pomo-btn,
.hub-pomo-reset,
.hub-quote-fav,
.hub-mood-pill {
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.hub-pomo-btn,
.hub-pomo-reset {
  padding: 0;
  font-variant-numeric: tabular-nums;
}

.hub-widget-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
}

.hub-mood-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.hub-quote-fav {
  padding: 0 2px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.hub-quote-fav.is-fav {
  color: #fbbf24;
}

.hub-pomo-badge {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
  font-variant-numeric: tabular-nums;
}

.hub-countdown-mini {
  font-variant-numeric: tabular-nums;
}

.hub-drawer-caret {
  font-size: 10px;
  opacity: 0.7;
}

.hub-widgets-drawer {
  width: 100%;
  padding: 12px 14px;
  border-radius: 18px;
}

.hub-drawer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 8px;
}

.hub-drawer-card {
  padding: 10px 12px;
  border-radius: 12px;
  display: grid;
  gap: 6px;
  font-size: 12px;
}

.hub-drawer-head,
.hub-drawer-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.hub-drawer-title {
  font-weight: 600;
  color: var(--text-strong);
}

.hub-drawer-badge {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.68);
  font-variant-numeric: tabular-nums;
}

.hub-drawer-line {
  color: rgba(255, 255, 255, 0.78);
  font-variant-numeric: tabular-nums;
}

.hub-progress-bar {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}

.hub-progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #818cf8, #f472b6);
}

.hub-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.hub-mini-tab {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.76);
  border-radius: 8px;
  padding: 3px 8px;
  font-size: 11.5px;
  cursor: pointer;
}

.hub-mini-tab.is-active,
.hub-mini-tab:hover {
  color: var(--text-strong);
  border-color: rgba(244, 114, 182, 0.45);
  background: rgba(244, 114, 182, 0.14);
}

.hub-memo-input {
  width: 100%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(2, 6, 23, 0.28);
  color: var(--text-strong);
  border-radius: 8px;
  padding: 5px 9px;
  font-size: 12px;
  outline: none;
}

.hub-memo-input:focus {
  border-color: rgba(129, 140, 248, 0.55);
}
</style>
