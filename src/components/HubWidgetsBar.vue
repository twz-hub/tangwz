<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { coupleConfig } from '@/config'
import {
  computeHubCountdownSummary,
  computeHubFocusStreak,
  filterHubQuotes,
  formatAmbientMixSummary,
  formatHubDashboardMarkdown,
  formatPomoClock,
  HUB_AMBIENT_SCENES,
  HUB_CAPSULE_STORAGE_KEY,
  HUB_HISTORY_STORAGE_KEY,
  HUB_MOOD_OPTIONS,
  HUB_POMO_PRESETS,
  HUB_QUOTES_V2,
  normalizeHubDailyState,
  recordFocusCompletion,
  removeHubCoupleCapsule,
  sanitizeHubCoupleCapsules,
  sanitizeHubFocusHistory,
  toggleQuoteFavorite,
  upsertHubCoupleCapsule,
  upsertHubFocusHistory,
  type HubAmbientSceneKey,
  type HubCoupleCapsule,
  type HubDailyState,
  type HubFocusHistoryEntry,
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
const GOAL_MINUTES_OPTIONS = [30, 60, 90, 120] as const
const CAPSULE_EMOJIS = ['✨', '☕', '💻', '🌙', '💌'] as const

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

function loadFocusHistory(initialDaily: HubDailyState): HubFocusHistoryEntry[] {
  const raw = safeStorage.get(HUB_HISTORY_STORAGE_KEY)
  let base: HubFocusHistoryEntry[] = []
  if (raw) {
    try {
      base = sanitizeHubFocusHistory(JSON.parse(raw))
    } catch {
      base = []
    }
  }
  const existingToday = base.find((item) => item.date === initialDaily.date)
  return upsertHubFocusHistory(base, initialDaily, existingToday?.targetMinutes ?? 60)
}

function loadCoupleCapsules(): HubCoupleCapsule[] {
  const raw = safeStorage.get(HUB_CAPSULE_STORAGE_KEY)
  if (!raw) return []
  try {
    return sanitizeHubCoupleCapsules(JSON.parse(raw))
  } catch {
    return []
  }
}

const dailyState = ref<HubDailyState>(loadDailyState())
const focusHistory = ref<HubFocusHistoryEntry[]>(loadFocusHistory(dailyState.value))
const targetMinutes = ref<number>(
  focusHistory.value.find((item) => item.date === dailyState.value.date)?.targetMinutes ?? 60,
)
const coupleCapsules = ref<HubCoupleCapsule[]>(loadCoupleCapsules())
const capsuleAuthor = ref<'tangwz' | 'lixq'>('tangwz')
const capsuleEmoji = ref<string>('✨')
const capsuleText = ref<string>('')
const ambientKey = ref<HubAmbientSceneKey>('off')
const copiedBrief = ref(false)

const favoriteQuoteIds = ref<string[]>(loadFavoriteQuotes())
const quoteCategory = ref<HubQuoteCategory>('all')
const favoritesOnly = ref(false)
const quoteIdx = ref(Math.floor(Math.random() * HUB_QUOTES_V2.length))
const drawerOpen = ref(false)

function syncFocusHistory(): void {
  const next = upsertHubFocusHistory(focusHistory.value, dailyState.value, targetMinutes.value)
  focusHistory.value = next
  safeStorage.set(HUB_HISTORY_STORAGE_KEY, JSON.stringify(next))
}

function persistDailyState(): void {
  safeStorage.set(DAILY_STORAGE_KEY, JSON.stringify(dailyState.value))
  syncFocusHistory()
}

function selectTargetMinutes(mins: number): void {
  targetMinutes.value = mins
  syncFocusHistory()
}

const focusStreak = computed(() =>
  computeHubFocusStreak(focusHistory.value, dailyState.value.date),
)

const currentAmbient = computed(
  () => HUB_AMBIENT_SCENES.find((s) => s.key === ambientKey.value) ?? HUB_AMBIENT_SCENES[0]!,
)

const ambientMixSummary = computed(() => formatAmbientMixSummary(ambientKey.value, 65))

function cycleAmbient(): void {
  const idx = HUB_AMBIENT_SCENES.findIndex((s) => s.key === ambientKey.value)
  const next = HUB_AMBIENT_SCENES[(idx + 1) % HUB_AMBIENT_SCENES.length] ?? HUB_AMBIENT_SCENES[0]!
  ambientKey.value = next.key
}

function selectAmbient(key: HubAmbientSceneKey): void {
  ambientKey.value = key
}

function cycleCapsuleEmoji(): void {
  const idx = CAPSULE_EMOJIS.indexOf(capsuleEmoji.value as (typeof CAPSULE_EMOJIS)[number])
  capsuleEmoji.value = CAPSULE_EMOJIS[(idx + 1) % CAPSULE_EMOJIS.length] ?? '✨'
}

function submitCoupleCapsule(): void {
  const trimmed = capsuleText.value.trim()
  if (!trimmed) return
  const next = upsertHubCoupleCapsule(coupleCapsules.value, {
    author: capsuleAuthor.value,
    statusText: trimmed,
    emoji: capsuleEmoji.value,
  })
  coupleCapsules.value = next
  capsuleText.value = ''
  safeStorage.set(HUB_CAPSULE_STORAGE_KEY, JSON.stringify(next))
}

function deleteCoupleCapsule(id: string): void {
  const next = removeHubCoupleCapsule(coupleCapsules.value, id)
  coupleCapsules.value = next
  safeStorage.set(HUB_CAPSULE_STORAGE_KEY, JSON.stringify(next))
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

const focusGoalPct = computed(() => {
  const target = Math.max(1, targetMinutes.value)
  return Math.min(100, Math.round((dailyState.value.focusMinutes / target) * 100))
})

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

const dashboardMarkdown = computed(() =>
  formatHubDashboardMarkdown({
    countdown: countdown.value,
    daily: dailyState.value,
    streak: focusStreak.value,
    quote: currentQuoteItem.value,
    capsules: coupleCapsules.value,
  }),
)

async function copyDashboardMarkdown(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(dashboardMarkdown.value)
    }
    copiedBrief.value = true
    window.setTimeout(() => {
      copiedBrief.value = false
    }, 1800)
  } catch {
    copiedBrief.value = false
  }
}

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
        <button
          type="button"
          class="hub-mood-pill"
          :title="ambientMixSummary"
          :aria-label="`切换氛围白噪音，当前 ${currentAmbient.label}`"
          @click="cycleAmbient"
        >
          <span aria-hidden="true">{{ currentAmbient.icon }}</span>
          <span>{{ currentAmbient.label }}</span>
        </button>
        <span class="hub-widget-summary" aria-live="polite">
          {{ currentMoodOption.label }} · {{ currentAmbient.label }}<template v-if="isCurrentQuoteFav"> · 已收藏语录</template><template v-else-if="favoriteQuoteIds.length > 0"> · {{ favoriteQuoteIds.length }} 条收藏</template><template v-if="favoritesOnly"> · 仅看收藏</template><template v-if="coupleCapsules.length > 0"> · {{ coupleCapsules.length }} 条胶囊</template><template v-else> · 暂无胶囊</template>
        </span>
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

      <div
        class="hub-widget hub-pomo-widget glass-chip"
        :title="`今日专注 ${dailyState.focusMinutes}/${targetMinutes} 分钟 (${focusGoalPct}%)`"
      >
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
        <span
          class="hub-pomo-goal-bar"
          role="progressbar"
          :aria-valuenow="focusGoalPct"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label="今日专注目标进度"
        >
          <span class="hub-pomo-goal-fill" :style="{ width: `${focusGoalPct}%` }"></span>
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

    <div v-if="drawerOpen" class="hub-widgets-drawer glass" aria-label="Hub 小组件三期面板">
      <div class="hub-drawer-grid">
        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">纪念日与百日里程碑</span>
            <button type="button" class="hub-mini-tab" @click="copyDashboardMarkdown">
              {{ copiedBrief ? '✓ 已复制简报' : '复制今日简报' }}
            </button>
          </div>
          <p class="hub-drawer-line">
            <span>第 {{ countdown.daysTogether }} 天 · {{ countdown.nextAnniversaryYears }} 周年（{{ countdown.nextAnniversaryDate }}）</span>
            <strong>{{ countdown.daysUntilAnniversary === 0 ? '就在今天' : `还有 ${countdown.daysUntilAnniversary} 天` }}</strong>
          </p>
          <p class="hub-drawer-line">
            <span>下一刻度 · {{ countdown.nextMilestoneDays }} 天</span>
            <strong>{{ countdown.daysUntilMilestone === 0 ? '已达成' : `剩 ${countdown.daysUntilMilestone} 天` }}</strong>
          </p>
          <div class="hub-progress-bar" role="progressbar" :aria-valuenow="countdown.milestoneProgressPct" aria-valuemin="0" aria-valuemax="100">
            <span class="hub-progress-fill" :style="{ width: `${countdown.milestoneProgressPct}%` }"></span>
          </div>
          <p class="hub-drawer-line hub-drawer-status-line">
            <span>今日状态</span>
            <span>{{ currentMoodOption.icon }} {{ currentMoodOption.label }} · {{ currentAmbient.icon }} {{ currentAmbient.label }}</span>
          </p>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">专注时钟与 7 日热力</span>
            <span class="hub-drawer-badge">连续 {{ focusStreak.streakDays }} 天 · 近7日 {{ focusStreak.weeklyMinutes }}m</span>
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
          <div class="hub-chip-row">
            <button
              v-for="mins in GOAL_MINUTES_OPTIONS"
              :key="mins"
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': targetMinutes === mins }"
              @click="selectTargetMinutes(mins)"
            >
              目标 {{ mins }}m
            </button>
          </div>
          <div class="hub-streak-bars" aria-label="近 7 日专注时长分布">
            <div
              v-for="day in focusStreak.last7Days"
              :key="day.date"
              class="hub-streak-col"
              :title="`${day.date}：${day.minutes} 分钟`"
            >
              <span
                class="hub-streak-bar"
                :class="{ 'is-met': day.metGoal }"
                :style="{ height: `${Math.max(15, Math.min(100, Math.round((day.minutes / Math.max(10, targetMinutes)) * 100)))}%` }"
              ></span>
              <span class="hub-streak-label">{{ day.label }}</span>
            </div>
          </div>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">语录频道与白噪音伴侣</span>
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
          <div class="hub-chip-row">
            <button
              v-for="scene in HUB_AMBIENT_SCENES"
              :key="scene.key"
              type="button"
              class="hub-mini-tab"
              :class="{ 'is-active': ambientKey === scene.key }"
              @click="selectAmbient(scene.key)"
            >
              {{ scene.icon }} {{ scene.label }}
            </button>
          </div>
        </div>

        <div class="hub-drawer-card glass-chip">
          <div class="hub-drawer-head">
            <span class="hub-drawer-title">今日心情与双人状态胶囊</span>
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
          <div class="hub-capsule-row">
            <button
              type="button"
              class="hub-mini-tab"
              @click="capsuleAuthor = capsuleAuthor === 'tangwz' ? 'lixq' : 'tangwz'"
            >
              {{ capsuleAuthor === 'tangwz' ? 'Tangwz' : 'Lixq' }}
            </button>
            <button type="button" class="hub-mini-tab" @click="cycleCapsuleEmoji">
              {{ capsuleEmoji }}
            </button>
            <input
              v-model="capsuleText"
              type="text"
              maxlength="60"
              class="hub-memo-input"
              placeholder="留个实时微状态胶囊…"
              aria-label="双人微状态胶囊输入"
              @keydown.enter.prevent="submitCoupleCapsule"
            />
            <button type="button" class="hub-mini-tab is-active" @click="submitCoupleCapsule">
              投递
            </button>
          </div>
          <div v-if="coupleCapsules.length > 0" class="hub-chip-row">
            <span v-for="cap in coupleCapsules" :key="cap.id" class="hub-mood-pill">
              <span>{{ cap.emoji }} {{ cap.author === 'tangwz' ? 'T' : 'L' }}: {{ cap.statusText }}</span>
              <button
                type="button"
                class="hub-quote-fav"
                aria-label="删除此条微状态胶囊"
                @click="deleteCoupleCapsule(cap.id)"
              >
                ×
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>

    <div class="hub-chip-row" role="status" aria-label="小组件状态摘要">
      <span class="hub-mood-pill">
        微状态胶囊 {{ coupleCapsules.length }} 条
      </span>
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
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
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

.hub-chip-row,
.hub-capsule-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.hub-capsule-row .hub-memo-input {
  flex: 1;
  min-width: 110px;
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

.hub-streak-bars {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  align-items: end;
  height: 36px;
  padding-top: 4px;
}

.hub-streak-col {
  display: grid;
  justify-items: center;
  align-items: end;
  gap: 2px;
  height: 100%;
}

.hub-streak-bar {
  width: 100%;
  max-width: 14px;
  border-radius: 3px;
  background: rgba(129, 140, 248, 0.38);
}

.hub-streak-bar.is-met {
  background: linear-gradient(180deg, #34d399, #818cf8);
}

.hub-streak-label {
  font-size: 9.5px;
  color: rgba(255, 255, 255, 0.56);
  font-variant-numeric: tabular-nums;
}

.hub-pomo-widget {
  position: relative;
  overflow: hidden;
  padding-bottom: 6px;
}

.hub-pomo-goal-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2.5px;
  background: rgba(255, 255, 255, 0.08);
  pointer-events: none;
}

.hub-pomo-goal-fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #34d399, #818cf8);
  transition: width 0.3s ease;
}

.hub-drawer-status-line {
  margin-top: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.72);
}
</style>
