<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
  coupleListMomentsPaged,
  fetchCoupleDates,
  type CoupleDate,
  type CoupleMoment,
} from '@/lib/api'
import { calendarDay, calendarDateToLocalDate, buildDateDisplays, formatChineseDate } from '@/lib/coupleCountdown'
import Lightbox from '@/components/Lightbox.vue'
import { coupleConfig } from '@/config'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { usePausableInterval } from '@/composables/usePausableInterval'
import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'

const HEART_PATH =
  'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z'

const now = ref(new Date())
const siteSettings = useSiteSettings()
// 分钟级刷新即可（天数不会秒变，但跨天时自动更新）
usePausableInterval(() => {
  now.value = new Date()
}, 60_000)

// ---------- 数据：后端 profile 优先，config 作为未保存时的兜底 ----------
// 用全站共享副本：App 挂载已拉过一次，这里直接复用（后台保存后也全局同步），不再重复发请求
const profile = useCoupleProfile()

const names = computed<[string, string]>(() => {
  const p = profile.value
  return [
    p?.name1 || coupleConfig.names[0] || '',
    p?.name2 || coupleConfig.names[1] || '',
  ]
})

const avatars = computed<[string, string]>(() => {
  const p = profile.value
  // 逐字段兜底：后端存了空头像时先回落系统设置头像（双写镜像的另一份），再回落 config 默认
  const s = siteSettings.value
  return [
    p?.avatar1 || s?.tangwz_avatar || coupleConfig.avatars[0] || '',
    p?.avatar2 || s?.lixq_avatar || coupleConfig.avatars[1] || '',
  ]
})

const anniversary = computed<Date>(() => {
  return calendarDateToLocalDate(profile.value?.anniversary ?? '')
    ?? calendarDateToLocalDate(coupleConfig.anniversary)!
})

const quotes = computed<string[]>(() => {
  const p = profile.value
  if (p?.quotes) return p.quotes.split('\n').map((s) => s.trim()).filter(Boolean)
  return coupleConfig.quotes
})

const anniversaryText = computed(() => formatChineseDate(anniversary.value))

const todayDay = computed(() => calendarDay(now.value))
const daysTogether = computed(() => Math.max(1, todayDay.value - calendarDay(anniversary.value) + 1))
const nextMilestone = computed(() => (Math.floor((daysTogether.value - 1) / 100) + 1) * 100)
const milestoneDate = computed(() => {
  const date = new Date(anniversary.value.getTime())
  date.setDate(date.getDate() + nextMilestone.value - 1)
  return formatChineseDate(date)
})
const daysToMilestone = computed(() => nextMilestone.value - daysTogether.value)

/** 天数进场从当前值数到目标：缓出曲线 1.1s；值变化时重新计数，冻结时自愈 */
const animatedDays = ref(0)
let daysRafId = 0
let daysSafetyTimer = 0
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function animateDaysTo(target: number): void {
  if (target <= 0) return
  cancelAnimationFrame(daysRafId)
  window.clearTimeout(daysSafetyTimer)
  if (reducedMotion.matches || document.hidden || animatedDays.value === target) {
    animatedDays.value = target
    return
  }
  const from = animatedDays.value
  const duration = 1100
  const start = performance.now()
  const finish = (): void => {
    animatedDays.value = target
  }
  const tick = (t: number): void => {
    const p = Math.min(1, (t - start) / duration)
    const eased = 1 - Math.pow(1 - p, 3)
    animatedDays.value = Math.round(from + (target - from) * eased)
    if (p < 1) daysRafId = requestAnimationFrame(tick)
    else finish()
  }
  daysRafId = requestAnimationFrame(tick)
  // 兜底：后台标签页等 rAF 暂停的场景，到点直接落定
  daysSafetyTimer = window.setTimeout(finish, duration + 600)
}

watch(daysTogether, (target) => animateDaysTo(target), { immediate: true })

// 冻结自愈：回前台时若数字与真实值不符（手机切后台冻结过动画），立即落定
function onDaysVisibility(): void {
  if (!document.hidden && animatedDays.value !== daysTogether.value) {
    cancelAnimationFrame(daysRafId)
    window.clearTimeout(daysSafetyTimer)
    animatedDays.value = daysTogether.value
  }
}

function onMotionChange(): void {
  if (reducedMotion.matches) animateDaysTo(daysTogether.value)
}

onMounted(() => {
  document.addEventListener('visibilitychange', onDaysVisibility)
  reducedMotion.addEventListener('change', onMotionChange)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(daysRafId)
  window.clearTimeout(daysSafetyTimer)
  document.removeEventListener('visibilitychange', onDaysVisibility)
  reducedMotion.removeEventListener('change', onMotionChange)
})

/** 今日情话：按一年中的第几天轮换，每天固定一句 */
const todayQuote = computed(() => {
  const dayOfYear = todayDay.value - calendarDay(new Date(now.value.getFullYear(), 0, 1)) + 1
  const list = quotes.value
  return list.length > 0 ? list[dayOfYear % list.length] : ''
})

// ---------- 动态（公开只读；写入在 /admin/love 管理台）----------
const moments = ref<CoupleMoment[]>([])
const photosOnly = ref(false)
const authorFilter = ref<'all' | 'tangwz' | 'lixq'>('all')
const momentList = ref<HTMLUListElement>()
const momentFilter = ref<HTMLElement>()
const matchesMomentFilter = (moment: CoupleMoment): boolean => {
  if (photosOnly.value && !moment.images?.length) return false
  if (authorFilter.value !== 'all' && moment.author.toLowerCase() !== authorFilter.value) return false
  return true
}
const visibleMoments = computed(() => moments.value.filter(matchesMomentFilter))
const momentEmptyText = computed(() => {
  const authorName = authorFilter.value === 'tangwz'
    ? names.value[0] || 'Tangwz'
    : authorFilter.value === 'lixq' ? names.value[1] || 'Lixq' : ''
  if (!photosOnly.value && !authorName) return '没有符合当前筛选的动态。'
  if (photosOnly.value && !authorName) {
    return hasMore.value ? '已加载的动态里还没有照片。' : '还没有带照片的动态。'
  }
  const prefix = hasMore.value ? '已加载的动态里还没有' : '还没有'
  const subject = photosOnly.value ? `${authorName}发布的照片动态` : `${authorName}的动态`
  return `${prefix}${subject}。`
})
const loadFailed = ref(false)
const momentsLoading = ref(true)
const momentPageError = ref(false)
const PAGE_SIZE = 20
const hasMore = ref(false)
const loadingMore = ref(false)
let disposed = false
let momentsRequestActive = false

async function loadMoments(): Promise<void> {
  if (disposed || momentsRequestActive) return
  momentsRequestActive = true
  momentsLoading.value = true
  loadFailed.value = false
  try {
    const result = await coupleListMomentsPaged(PAGE_SIZE)
    if (disposed) return
    moments.value = result
    hasMore.value = result.length === PAGE_SIZE
  } catch {
    if (!disposed) loadFailed.value = true
  } finally {
    momentsRequestActive = false
    if (!disposed) momentsLoading.value = false
  }
}

async function loadMoreMoments(event: MouseEvent): Promise<void> {
  const oldest = moments.value[moments.value.length - 1]?.id
  if (!oldest || !hasMore.value || loadingMore.value || disposed) return
  const trigger = event.currentTarget
  const keyboard = event.detail === 0
  loadingMore.value = true
  momentPageError.value = false
  try {
    const older = await coupleListMomentsPaged(PAGE_SIZE, oldest)
    if (disposed) return
    const existing = new Set(moments.value.map((moment) => moment.id))
    const uniqueOlder = older.filter((moment) => !existing.has(moment.id))
    const restoreFocus = keyboard && document.activeElement === trigger
    moments.value.push(...uniqueOlder)
    hasMore.value = older.length === PAGE_SIZE && uniqueOlder.length > 0
    if (restoreFocus) {
      const first = uniqueOlder.find(matchesMomentFilter)
      await nextTick()
      if (disposed || (document.activeElement !== trigger && document.activeElement !== document.body)) return
      const row = first && momentList.value?.querySelector<HTMLElement>(`[data-moment-id="${first.id}"]`)
      if (row) (photosOnly.value ? row.querySelector<HTMLButtonElement>('button') : row)?.focus()
      else if (!hasMore.value) momentFilter.value?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
    }
  } catch {
    if (!disposed) momentPageError.value = true
  } finally {
    if (!disposed) loadingMore.value = false
  }
}

// ---------- 纪念日 ----------
const dates = ref<CoupleDate[]>([])
const datesLoading = ref(true)
const datesFailed = ref(false)
let datesRequestActive = false

async function loadDates(): Promise<void> {
  if (disposed || datesRequestActive) return
  datesRequestActive = true
  datesLoading.value = true
  datesFailed.value = false
  try {
    const result = await fetchCoupleDates()
    if (!disposed) dates.value = result
  } catch {
    if (!disposed) datesFailed.value = true
  } finally {
    datesRequestActive = false
    if (!disposed) datesLoading.value = false
  }
}

onMounted(() => {
  void loadMoments()
  void loadDates()
})

onBeforeUnmount(() => {
  disposed = true
})

/** 倒计时：repeat 的取今年/明年的月日，固定日期可显示"已过去" */
const dateDisplays = computed(() => buildDateDisplays(anniversary.value, dates.value, now.value))

// ---------- 图片查看器 ----------
const lightbox = ref<{ images: string[]; index: number } | null>(null)

function openLightbox(images: string[], index: number): void {
  lightbox.value = { images, index }
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((now.value.getTime() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="love-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <div class="love-layout">
        <div class="love-left">
      <section class="love-card glass liquid-glass enter" style="--d: 0.1s">
        <div class="avatars">
          <div class="avatar enter-blur" style="--d: 0.2s">
            <img v-if="avatars[0]" :src="avatars[0]" alt="" />
            <span v-else>{{ names[0]?.[0] }}</span>
          </div>
          <!-- 管理入口就藏在这颗爱心里：点它进管理台 -->
          <RouterLink
            class="heart enter-blur"
            style="--d: 0.35s"
            to="/admin/love"
            aria-label="管理"
          >
            <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
              <path :d="HEART_PATH" />
            </svg>
          </RouterLink>
          <div class="avatar enter-blur" style="--d: 0.3s">
            <img v-if="avatars[1]" :src="avatars[1]" alt="" />
            <span v-else class="placeholder-heart">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
                <path :d="HEART_PATH" />
              </svg>
            </span>
          </div>
        </div>

        <p class="names enter-blur" style="--d: 0.4s">
          <span>{{ names[0] }}</span>
          <span class="amp" aria-hidden="true">&</span>
          <span>{{ names[1] }}</span>
        </p>

        <p class="days-label enter-blur" style="--d: 0.5s">已经一起度过</p>
        <p class="days enter-blur" style="--d: 0.55s">
          <span class="days-number">{{ animatedDays }}</span>
          <span class="days-unit">天</span>
        </p>

        <p class="milestone enter-blur" style="--d: 0.62s">
          自 {{ anniversaryText }} 相遇 · 第 {{ nextMilestone }} 天在 {{ milestoneDate }}
          <span class="milestone-gap">（还有 {{ daysToMilestone }} 天）</span>
        </p>

        <p v-if="todayQuote" class="quote enter-blur" style="--d: 0.7s">「{{ todayQuote }}」</p>
      </section>

      <nav class="together-links" aria-label="两个人的生活">
        <RouterLink class="liquid-glass" to="/trips"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" /></svg><span>一起出发</span><small>计划与足迹</small></RouterLink>
        <RouterLink class="liquid-glass" to="/memories"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15" /></svg><span>年度回忆册</span><small>挑选并珍藏</small></RouterLink>
      </nav>
        </div>

        <div class="love-right">
          <!-- 纪念日倒数：恋爱纪念日与"在一起天数"同源自动倒数，其余为手动添加 -->
          <section v-reveal class="dates glass liquid-glass">
            <h2 class="moments-title">纪念日</h2>
            <p v-if="datesLoading" class="empty" role="status">其他纪念日加载中…</p>
            <p v-else-if="datesFailed" class="empty" role="alert">
              其他纪念日加载失败。
              <button class="btn ghost" type="button" @click="loadDates">重试</button>
            </p>
            <ul class="date-list">
              <li
                v-for="item in dateDisplays"
                :key="item.title + item.date"
                class="date-row spotlight"
                :class="{ 'is-highlight': item.isHighlight, 'is-past': item.status === 'past' }"
              >
                <div class="date-main">
                  <span class="date-title">{{ item.title }}</span>
                  <span v-if="item.badge" class="date-badge">{{ item.badge }}</span>
                </div>
                <span class="date-info">{{ item.date }}</span>
                <span
                  class="date-count"
                  :class="{
                    'is-today': item.status === 'today',
                    'is-tomorrow': item.status === 'tomorrow',
                    'is-soon': item.status === 'upcoming' && item.daysRemaining <= 7,
                    'is-past': item.status === 'past',
                  }"
                >
                  {{ item.label }}
                </span>
              </li>
            </ul>
          </section>

      <!-- 我们的动态：公开只读；写入在 /admin/love 管理台 -->
      <section v-reveal class="moments glass liquid-glass">
        <header class="feed-heading">
          <h2 class="moments-title">我们的动态</h2>
          <div v-if="moments.length" ref="momentFilter" class="moment-filter" role="group" aria-label="动态筛选">
            <button type="button" :aria-pressed="authorFilter === 'all' && !photosOnly" @click="authorFilter = 'all'; photosOnly = false">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h10" /></svg>
              全部动态
            </button>
            <button type="button" :aria-pressed="authorFilter === 'tangwz'" @click="authorFilter = authorFilter === 'tangwz' ? 'all' : 'tangwz'">
              {{ names[0] }}
            </button>
            <button type="button" :aria-pressed="authorFilter === 'lixq'" @click="authorFilter = authorFilter === 'lixq' ? 'all' : 'lixq'">
              {{ names[1] }}
            </button>
            <button type="button" :aria-pressed="photosOnly" @click="photosOnly = !photosOnly">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="8" cy="9" r="1" /><path d="m4 17 4-4 3 3 5-6 5 6" /></svg>
              只看照片
            </button>
          </div>
        </header>

        <p v-if="loadFailed" class="empty" role="alert">
          动态加载失败。
          <button class="btn ghost" type="button" @click="loadMoments">重试</button>
        </p>
        <p v-else-if="momentsLoading" class="empty" role="status">动态加载中…</p>
        <EmptyState v-else-if="moments.length === 0" text="还没有动态" />
        <p v-else-if="!visibleMoments.length" class="empty" role="status">
          {{ momentEmptyText }}
        </p>
        <ul v-else ref="momentList" class="moment-list">
          <li v-for="moment in visibleMoments" :key="moment.id" :data-moment-id="moment.id" tabindex="-1" class="moment spotlight">
            <div class="moment-head">
              <span class="moment-author">{{ moment.author }}</span>
              <span class="moment-time">{{ timeAgo(moment.created_at) }}</span>
            </div>
            <p v-if="moment.content" class="moment-content">{{ moment.content }}</p>
            <div v-if="moment.images?.length" class="moment-images" :data-count="moment.images.length">
              <button
                v-for="(img, i) in moment.images"
                :key="i"
                type="button"
                :aria-label="`放大${moment.author}的照片，第 ${i + 1} 张，共 ${moment.images.length} 张`"
                aria-haspopup="dialog"
                @click="openLightbox(moment.images, i)"
              >
                <img :src="img" alt="" loading="lazy" />
              </button>
            </div>
          </li>
        </ul>
        <p v-if="momentPageError" class="empty" role="alert">加载更早的动态失败，请重试。</p>
        <div v-if="hasMore" class="load-more">
          <button class="btn ghost" type="button" :aria-disabled="loadingMore" @click="loadMoreMoments">
            {{ loadingMore ? '加载中…' : momentPageError ? '重试加载' : '加载更早的动态' }}
          </button>
        </div>
      </section>
        </div>
      </div>

      <Lightbox
        v-if="lightbox"
        :images="lightbox.images"
        :index="lightbox.index"
        @close="lightbox = null"
      />

      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.together-links { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.together-links a { display: grid; grid-template-columns: 24px minmax(0, 1fr); align-items: center; gap: 7px 12px; min-height: 68px; padding: 14px 16px; color: var(--text-strong); border-radius: 20px; text-decoration: none; transition: transform 0.2s var(--ease-spring), border-color 0.2s; }
.together-links a:hover { transform: translateY(-2px); border-color: rgba(255, 255, 255, 0.24); }
.together-links svg { grid-row: span 2; width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.6; }
.together-links small { grid-column: 2; color: var(--text-dim); font-size: 11px; }
.together-links a:focus-visible { outline: 2px solid #79c8b6; outline-offset: 3px; }
.liquid-glass {
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(18, 22, 36, 0.52);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
}
.love-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 8vh 16px 5vh;
}
.container,
.love-layout,
.love-left,
.love-right,
.moments,
.dates,
.moment-list,
.date-list,
.moment-images {
  display: grid;
}
.container {
  width: min(1240px, 100%);
  margin: 0 auto;
  gap: 16px;
}
.love-layout {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 16px;
}
.love-left,
.love-right {
  min-width: 0;
  gap: 16px;
}
.love-card {
  padding: 42px 32px 36px;
  text-align: center;
}
.avatars,
.names,
.days {
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatars { gap: 28px; }
.avatar {
  position: relative;
  width: 92px;
  height: 92px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 34px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.14), 0 10px 28px rgba(129, 140, 248, 0.45);
}
.avatar img { position: absolute; width: 100%; height: 100%; object-fit: cover; }
.avatar span { position: absolute; inset: 0; display: grid; place-items: center; }
.heart {
  display: grid;
  place-items: center;
  color: #f472b6;
  filter: drop-shadow(0 0 14px rgba(244, 114, 182, 0.65));
  animation: heart-beat 1.6s ease-in-out infinite;
  cursor: pointer;
}
@keyframes heart-beat {
  0%, 100% { transform: scale(1); }
  25% { transform: scale(1.22); }
  45% { transform: scale(1.05); }
  65% { transform: scale(1.18); }
}
.names { margin-top: 22px; font-size: 19px; color: var(--text-strong); gap: 12px; }
.amp { color: var(--text-dim); font-family: 'Pacifico', cursive; font-size: 16px; }
.days-label { margin-top: 30px; font-size: 13px; color: var(--text-dim); letter-spacing: 0.12em; }
.days { margin-top: 2px; align-items: baseline; gap: 8px; }
.days-number {
  font-size: 64px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.45));
}
.days-unit { font-size: 20px; color: var(--text-normal); }
.milestone,
.moments-title,
.empty,
.moment-time,
.date-info {
  color: var(--text-dim);
}
.milestone { margin-top: 18px; font-size: 13px; }
.milestone-gap { color: rgba(244, 114, 182, 0.75); }
.quote {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 15px;
  color: var(--text-normal);
}
.moments,
.dates {
  padding: 24px 28px;
  align-content: start;
  gap: 14px;
}
.moments-title { font-size: 14px; font-weight: 600; letter-spacing: 0.08em; }
.feed-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.moment-filter {
  display: inline-flex;
  max-width: 100%;
  padding: 2px;
  border-radius: 14px;
  background: rgb(12 15 24 / 0.48);
}
.moment-filter button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 44px;
  padding: 0 9px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: #d4d8e2;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.moment-filter button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.14);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.24);
  color: #fff;
  font-weight: 600;
}
.moment-filter button:focus-visible { outline: 2px solid #fff; outline-offset: -3px; }
.moment-filter svg { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; }
.empty { font-size: 13.5px; }
.moment-list,
.date-list {
  list-style: none;
  gap: 10px;
}
.moment,
.date-row {
  padding: 12px 16px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.moment[tabindex='-1']:focus-visible,
.moment-images button:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 1px;
}
.moment-head,
.date-main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.moment-author { font-size: 13.5px; font-weight: 600; color: var(--accent); }
.moment-time, .date-info { font-size: 12px; }
.moment-time, .date-main { flex: 1; min-width: 0; }
.moment-content {
  margin-top: 8px;
  font-size: 14.5px;
  color: var(--text-normal);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}
.moment-images { margin-top: 10px; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.moment-images button {
  position: relative;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.04);
  cursor: zoom-in;
}
.moment-images button { aspect-ratio: 4 / 3; min-width: 0; }
.moment-images[data-count='1'] button { grid-column: span 2; aspect-ratio: 16 / 9; }
.moment-images[data-count='3'] button:first-child { grid-row: span 2; aspect-ratio: auto; }
.moment-images img { width: 100%; height: 100%; object-fit: cover; display: block; }
.moment-images img { position: absolute; inset: 0; }
.load-more { display: flex; justify-content: center; }
.btn.ghost {
  padding: 9px 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-normal);
  cursor: pointer;
}
.date-row { position: relative; display: flex; align-items: center; gap: 12px; overflow: hidden; }
.date-row.is-highlight { border-color: rgba(244, 114, 182, 0.28); background: rgba(244, 114, 182, 0.06); }
.date-row.is-past { opacity: 0.78; }
.date-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.date-title { font-size: 14px; color: var(--text-strong); }
.date-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); color: var(--text-dim); }
.date-count { font-size: 12.5px; color: var(--accent); font-variant-numeric: tabular-nums; }
.date-count.is-today, .date-count.is-soon, .date-count.is-tomorrow { color: #f472b6; font-weight: 600; }
.date-count.is-past { color: var(--text-dim); }
@media (max-width: 900px) {
  .love-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 560px) {
  .love-card, .moments, .dates { padding-inline: 18px; }
  .avatars { gap: 18px; }
  .avatar { width: 78px; height: 78px; }
  .days-number { font-size: 54px; }
  .date-row { flex-wrap: wrap; }
  .date-count { width: 100%; }
}
</style>
