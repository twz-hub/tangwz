<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
  coupleListMomentsPaged,
  fetchCoupleDates,
  fetchCoupleWishes,
  type CoupleDate,
  type CoupleMoment,
  type CoupleWish,
} from '@/lib/api'
import {
  calendarDay,
  computeYearMonthDayBreakdown,
  computeMilestoneInfo,
  computeNextAnniversary,
  buildDateDisplays,
  formatChineseDate,
} from '@/lib/coupleCountdown'
import {
  collectAlbumPhotos,
  filterAlbumPhotos,
  formatAlbumDate,
  type AlbumAuthorFilter,
  type AlbumPhoto,
} from '@/lib/coupleAlbum'
import Lightbox, { type LightboxCaption } from '@/components/Lightbox.vue'
import CoupleMomentArchive from '@/components/CoupleMomentArchive.vue'
import CouplePhoto from '@/components/CouplePhoto.vue'
import { coupleConfig } from '@/config'
import {
  emptyMomentArchiveControls,
  hasMomentArchiveControls,
  projectMomentArchive,
} from '@/lib/couple-moment-archive'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { usePausableInterval } from '@/composables/usePausableInterval'
import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import { safeStorage } from '@/utils'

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
  const raw = profile.value?.anniversary || coupleConfig.anniversary
  const [y, m, d] = raw.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
})

const quotes = computed<string[]>(() => {
  const p = profile.value
  if (p?.quotes) return p.quotes.split('\n').map((s) => s.trim()).filter(Boolean)
  return coupleConfig.quotes
})

const anniversaryText = computed(() => formatChineseDate(anniversary.value))

const todayDay = computed(() => calendarDay(now.value))
const daysTogether = computed(() => Math.max(1, todayDay.value - calendarDay(anniversary.value) + 1))
const ymdBreakdown = computed(() => computeYearMonthDayBreakdown(anniversary.value, now.value))
const nextAnniversary = computed(() => computeNextAnniversary(anniversary.value, now.value))
const milestone = computed(() => computeMilestoneInfo(anniversary.value, daysTogether.value))
const REMINDER_STORAGE_KEY = 'tangwz:couple-anniversary-reminder'
const anniversaryReminderEnabled = ref(safeStorage.get(REMINDER_STORAGE_KEY) === '1')
const reminderSessionOnly = ref(false)
const anniversaryReminderActive = computed(
  () => anniversaryReminderEnabled.value && nextAnniversary.value.daysRemaining <= 30,
)

function toggleAnniversaryReminder(): void {
  anniversaryReminderEnabled.value = !anniversaryReminderEnabled.value
  reminderSessionOnly.value = !safeStorage.set(REMINDER_STORAGE_KEY, anniversaryReminderEnabled.value ? '1' : '0')
}

const hundredDayCycle = computed(() => {
  const total = Math.max(1, daysTogether.value)
  const cycleIndex = Math.floor((total - 1) / 100) + 1
  const daysInCycle = ((total - 1) % 100) + 1
  const nextMilestone = cycleIndex * 100
  const daysRemaining = nextMilestone - total
  const progressPct = Math.min(100, Math.max(0, Math.round((daysInCycle / 100) * 100)))
  return {
    cycleIndex,
    daysInCycle,
    nextMilestone,
    daysRemaining,
    progressPct,
  }
})

const selectedCountdownKey = ref<string>('anniversary')

interface LinkedCountdownItem {
  key: string
  title: string
  daysRemaining: number
  statusLabel: string
  isCelebratory: boolean
}

const linkedCountdowns = computed<LinkedCountdownItem[]>(() => {
  const items: LinkedCountdownItem[] = [
    {
      key: 'anniversary',
      title: `第 ${nextAnniversary.value.yearsCount} 周年`,
      daysRemaining: nextAnniversary.value.daysRemaining,
      statusLabel: nextAnniversary.value.daysRemaining === 0
        ? `今天是第 ${nextAnniversary.value.yearsCount} 周年！`
        : nextAnniversary.value.daysRemaining <= 7
          ? `周年庆倒计时 · 还有 ${nextAnniversary.value.daysRemaining} 天`
          : `相伴周年蓄力中 · 还有 ${nextAnniversary.value.daysRemaining} 天`,
      isCelebratory: nextAnniversary.value.daysRemaining <= 7,
    },
    {
      key: 'hundred-day',
      title: `第 ${hundredDayCycle.value.nextMilestone} 天`,
      daysRemaining: hundredDayCycle.value.daysRemaining,
      statusLabel: hundredDayCycle.value.daysRemaining === 0
        ? `今天达成第 ${hundredDayCycle.value.nextMilestone} 天里程碑！`
        : hundredDayCycle.value.daysRemaining <= 7
          ? `百日里程碑将至 · 还有 ${hundredDayCycle.value.daysRemaining} 天`
          : `第 ${hundredDayCycle.value.cycleIndex} 个百日周期 · 还有 ${hundredDayCycle.value.daysRemaining} 天`,
      isCelebratory: hundredDayCycle.value.daysRemaining <= 7,
    },
  ]
  for (const d of dateDisplays.value) {
    if (d.status !== 'past') {
      items.push({
        key: `date:${d.title}:${d.date}`,
        title: d.title,
        daysRemaining: d.daysRemaining,
        statusLabel: d.daysRemaining === 0
          ? `就是今天 · ${d.title}快乐！`
          : d.daysRemaining <= 7
            ? `即将到来 · ${d.label}`
            : `期待倒数 · ${d.label}`,
        isCelebratory: d.daysRemaining <= 7,
      })
    }
  }
  return items
})

const activeLinkedCountdown = computed<LinkedCountdownItem>(() => {
  return linkedCountdowns.value.find((item) => item.key === selectedCountdownKey.value) ?? linkedCountdowns.value[0]!
})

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
const momentArchiveControls = ref(emptyMomentArchiveControls())
const momentList = ref<HTMLUListElement>()
const momentFilter = ref<HTMLElement>()
const albumGrid = ref<HTMLElement>()
const albumTitle = ref<HTMLElement>()
const momentArchiveHasConditions = computed(() => hasMomentArchiveControls(momentArchiveControls.value)
  || authorFilter.value !== 'all' || photosOnly.value)
const allMomentsFilterActive = computed(() => authorFilter.value === 'all' && !photosOnly.value
  && !momentArchiveHasConditions.value)
const momentArchive = computed(() => projectMomentArchive(moments.value, {
  ...momentArchiveControls.value,
  author: authorFilter.value,
  photosOnly: photosOnly.value,
}))
const visibleMoments = computed(() => momentArchive.value.visible)
const visibleMomentCount = computed(() => visibleMoments.value.length)
const loadFailed = ref(false)
const momentsLoading = ref(true)
const momentsLoaded = ref(false)
const momentPageError = ref(false)
const PAGE_SIZE = 20
const hasMore = ref(false)
const loadingMore = ref(false)
let disposed = false
let momentsRequestActive = false

async function loadMoments(): Promise<void> {
  if (disposed || momentsRequestActive || loadingMore.value) return
  momentsRequestActive = true
  momentsLoading.value = true
  loadFailed.value = false
  try {
    const result = await coupleListMomentsPaged(PAGE_SIZE)
    if (disposed) return
    moments.value = result
    momentsLoaded.value = true
    momentPageError.value = false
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
  if (!oldest || !hasMore.value || loadingMore.value || momentsRequestActive || disposed) return
  const trigger = event.currentTarget as HTMLElement | null
  const fromAlbum = trigger?.hasAttribute('data-album-page') ?? false
  const previousPhotoCount = visibleAlbumPhotos.value.length
  const keyboard = event.detail === 0
  loadingMore.value = true
  momentPageError.value = false
  try {
    const older = await coupleListMomentsPaged(PAGE_SIZE, oldest)
    if (disposed) return
    const existing = new Set(moments.value.map((moment) => moment.id))
    const uniqueOlder = older.filter((moment) => !existing.has(moment.id))
    const restoreFocus = keyboard && document.activeElement === trigger
    const firstVisibleOlder = projectMomentArchive(uniqueOlder, {
      ...momentArchiveControls.value,
      author: authorFilter.value,
      photosOnly: photosOnly.value,
    }).visible[0]
    moments.value.push(...uniqueOlder)
    hasMore.value = older.length === PAGE_SIZE && uniqueOlder.length > 0
    if (restoreFocus) {
      await nextTick()
      if (disposed || (document.activeElement !== trigger && document.activeElement !== document.body)) return
      if (fromAlbum) {
        const photo = albumGrid.value?.querySelectorAll<HTMLButtonElement>('button')[previousPhotoCount]
        if (photo) photo.focus()
        else if (!hasMore.value) albumTitle.value?.focus()
      } else {
        const row = firstVisibleOlder && momentList.value?.querySelector<HTMLElement>(`[data-moment-id="${firstVisibleOlder.id}"]`)
        if (row) (photosOnly.value ? row.querySelector<HTMLButtonElement>('button') : row)?.focus()
        else if (!hasMore.value) momentFilter.value?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
      }
    }
  } catch {
    if (!disposed) momentPageError.value = true
  } finally {
    if (!disposed) loadingMore.value = false
  }
}

// ---------- 纪念日与心愿 ----------
const dates = ref<CoupleDate[]>([])
const wishes = ref<CoupleWish[]>([])
const datesLoading = ref(true)
const datesFailed = ref(false)
const datesLoaded = ref(false)
const wishesLoading = ref(true)
const wishesFailed = ref(false)
const wishesLoaded = ref(false)
const wishReadStatus = ref<HTMLElement>()
let datesRequestActive = false
let wishesRequestActive = false

async function loadDates(): Promise<void> {
  if (disposed || datesRequestActive) return
  datesRequestActive = true
  datesLoading.value = true
  datesFailed.value = false
  try {
    const result = await fetchCoupleDates()
    if (!disposed) {
      dates.value = result
      datesLoaded.value = true
    }
  } catch {
    if (!disposed) datesFailed.value = true
  } finally {
    datesRequestActive = false
    if (!disposed) datesLoading.value = false
  }
}

async function loadWishes(event?: Event): Promise<void> {
  if (disposed || wishesRequestActive) return
  const trigger = event?.currentTarget as HTMLElement | null | undefined
  const focusedTrigger = trigger && document.activeElement === trigger ? trigger : null
  let restoreFocus = false
  wishesRequestActive = true
  wishesLoading.value = true
  // Keep a failed read's retry node mounted while the retry is pending.
  try {
    const result = await fetchCoupleWishes()
    if (!disposed) {
      restoreFocus = Boolean(focusedTrigger && document.activeElement === focusedTrigger)
      wishes.value = result
      wishesLoaded.value = true
      wishesFailed.value = false
    }
  } catch {
    if (!disposed) wishesFailed.value = true
  } finally {
    wishesRequestActive = false
    if (!disposed) wishesLoading.value = false
  }
  if (restoreFocus && focusedTrigger) {
    await nextTick()
    if (!disposed && !wishesRequestActive && !focusedTrigger.isConnected
      && document.activeElement === document.body && wishReadStatus.value?.isConnected) {
      wishReadStatus.value.focus()
    }
  }
}

onMounted(() => {
  void loadMoments()
  void loadDates()
  void loadWishes()
})

onBeforeUnmount(() => {
  disposed = true
})

/** 倒计时：repeat 的取今年/明年的月日，固定日期可显示"已过去" */
const dateDisplays = computed(() => buildDateDisplays(anniversary.value, dates.value, now.value))

const pendingWishes = computed(() => wishes.value.filter((w) => !w.done))
const completedWishes = computed(() => wishes.value.filter((w) => w.done))
const doneWishCount = computed(() => completedWishes.value.length)
const wishReadText = computed(() => {
  if (wishesLoading.value) return wishesLoaded.value ? '正在重读心愿，保留上次读取的内容。' : '心愿加载中…'
  if (wishesFailed.value) return wishesLoaded.value ? '显示上次成功读取的心愿。' : '尚未成功读取公开心愿。'
  if (!wishesLoaded.value) return '尚未读取公开心愿。'
  if (!wishes.value.length) return '还没有公开的心愿。'
  if (!pendingWishes.value.length) return '已公开的心愿都已实现，可展开查看。'
  return `待实现 ${pendingWishes.value.length} 个 · 已实现 ${doneWishCount.value} 个。`
})

// ---------- Couple 相册（聚合动态中的照片）----------
const albumAuthorFilter = ref<AlbumAuthorFilter>('all')

const allAlbumPhotos = computed<AlbumPhoto[]>(() => collectAlbumPhotos(moments.value))

const visibleAlbumPhotos = computed<AlbumPhoto[]>(() =>
  filterAlbumPhotos(allAlbumPhotos.value, albumAuthorFilter.value),
)

const albumStatus = computed(() => {
  if (!momentsLoaded.value) return loadFailed.value ? 'failed' : 'loading'
  if (!allAlbumPhotos.value.length) return 'empty'
  if (!visibleAlbumPhotos.value.length) return 'filtered'
  return 'ready'
})
const albumScopeText = computed(() => {
  if (!momentsLoaded.value) return '照片来自公开动态；尚未成功读取动态。'
  const scope = `已读取 ${moments.value.length} 条公开动态中的 ${allAlbumPhotos.value.length} 张照片。`
  if (loadingMore.value) return `${scope} 正在读取更早动态，已有照片保留。`
  if (momentPageError.value) return `${scope} 更早动态读取失败，不代表没有更多照片。`
  return hasMore.value
    ? `${scope} 还有更早动态未读取。`
    : `${scope} 本次分页未返回更多记录。`
})
const albumEmptyText = computed(() => hasMore.value || momentPageError.value
  ? '已读取的动态中没有照片；更早记录尚未完整读取。'
  : '本次读取的公开动态中没有照片。')

interface StoryFrame {
  id: string
  title: string
  date: string
  caption: string
  src: string
}

const storyFrames = computed<StoryFrame[]>(() => visibleAlbumPhotos.value.map((photo, index) => ({
  id: `${photo.momentId}-${index}`,
  title: `${photo.author} 的照片 · ${index + 1} / ${visibleAlbumPhotos.value.length}`,
  date: formatAlbumDate(photo.createdAt) || '日期不可用',
  caption: photo.content || '这条动态没有文字说明。',
  src: photo.src,
})))

const storyIndex = ref(0)
const activeMilestoneIndex = ref(0)
const storyOpen = ref(false)
const storyAutoPlay = ref(false)
const prefersReducedMotion = ref(reducedMotion.matches)
const currentStoryFrame = computed<StoryFrame | null>(() =>
  storyFrames.value[storyIndex.value] ?? null,
)
const canBrowseStory = computed(() => storyOpen.value && storyFrames.value.length > 1)
const canAutoPlayStory = computed(() => canBrowseStory.value && !prefersReducedMotion.value
  && !momentsLoading.value && !loadingMore.value)

// A filter or new page is a new photo sequence; do not silently keep playing it.
watch(visibleAlbumPhotos, () => {
  storyIndex.value = 0
  storyAutoPlay.value = false
  if (!visibleAlbumPhotos.value.length) storyOpen.value = false
}, { flush: 'sync' })
watch([momentsLoading, loadingMore], () => {
  storyAutoPlay.value = false
}, { flush: 'sync' })

function onStoryToggle(event: Event): void {
  storyOpen.value = (event.currentTarget as HTMLDetailsElement).open
  if (!storyOpen.value) storyAutoPlay.value = false
}

function stopStoryPlayback(): void {
  storyAutoPlay.value = false
}

function onStoryVisibility(): void {
  if (document.hidden) stopStoryPlayback()
}

function onStoryMotionChange(): void {
  prefersReducedMotion.value = reducedMotion.matches
  if (prefersReducedMotion.value) stopStoryPlayback()
}

onMounted(() => {
  document.addEventListener('visibilitychange', onStoryVisibility)
  reducedMotion.addEventListener('change', onStoryMotionChange)
})
onBeforeUnmount(() => {
  stopStoryPlayback()
  document.removeEventListener('visibilitychange', onStoryVisibility)
  reducedMotion.removeEventListener('change', onStoryMotionChange)
})

function prevStoryFrame(): void {
  if (!canBrowseStory.value) return
  stopStoryPlayback()
  storyIndex.value = (storyIndex.value - 1 + storyFrames.value.length) % storyFrames.value.length
}

function nextStoryFrame(): void {
  if (!canBrowseStory.value) return
  stopStoryPlayback()
  storyIndex.value = (storyIndex.value + 1) % storyFrames.value.length
}

function toggleStoryAutoPlay(): void {
  if (!canAutoPlayStory.value || document.hidden) {
    stopStoryPlayback()
    return
  }
  storyAutoPlay.value = !storyAutoPlay.value
}

usePausableInterval(() => {
  if (storyAutoPlay.value && canAutoPlayStory.value && !document.hidden && !lightbox.value) {
    storyIndex.value = (storyIndex.value + 1) % storyFrames.value.length
  }
}, 4500)

const storyMilestones = computed(() => [
  { id: 'ms-start', label: '相遇纪念日', date: anniversaryText.value, countdownKey: 'anniversary' },
  { id: 'ms-hundred', label: `第 ${hundredDayCycle.value.nextMilestone} 天`, date: `还有 ${hundredDayCycle.value.daysRemaining} 天`, countdownKey: 'hundred-day' },
  { id: 'ms-milestone', label: `第 ${milestone.value.next} 天里程碑`, date: milestone.value.dateText },
])

function selectMilestoneNode(index: number, countdownKey?: string): void {
  activeMilestoneIndex.value = index
  // Date-derived milestones are not evidence of a corresponding photo.
  if (countdownKey && linkedCountdowns.value.some((item) => item.key === countdownKey)) {
    selectedCountdownKey.value = countdownKey
  }
}

function openAlbumLightbox(index: number): void {
  const photos = visibleAlbumPhotos.value
  if (!photos.length) return
  const images = photos.map((p) => p.src)
  const captions: LightboxCaption[] = photos.map((p) => ({
    text: p.content,
    author: p.author,
    date: formatAlbumDate(p.createdAt),
  }))
  openLightbox(images, index, captions, true)
}

// ---------- 图片查看器 ----------
const lightbox = ref<{
  images: string[]
  index: number
  captions?: LightboxCaption[]
  thumbnails?: boolean
} | null>(null)

function openLightbox(
  images: string[],
  index: number,
  captions?: LightboxCaption[],
  thumbnails = false,
): void {
  stopStoryPlayback()
  lightbox.value = { images, index, captions, thumbnails }
}

function clearMomentArchiveAuthor(): void {
  authorFilter.value = 'all'
}

function clearMomentArchivePhotos(): void {
  photosOnly.value = false
}

function resetMomentArchive(): void {
  momentArchiveControls.value = emptyMomentArchiveControls()
  authorFilter.value = 'all'
  photosOnly.value = false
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

        <p class="together-breakdown enter-blur" style="--d: 0.58s">
          <span>{{ ymdBreakdown.text }}</span>
          <span class="breakdown-sep" aria-hidden="true">·</span>
          <span>
            <template v-if="nextAnniversary.daysRemaining === 0">今天是第 {{ nextAnniversary.yearsCount }} 周年！</template>
            <template v-else>距第 {{ nextAnniversary.yearsCount }} 周年还有 {{ nextAnniversary.daysRemaining }} 天</template>
          </span>
          <button
            type="button"
            class="glass-chip couple-reminder-toggle"
            :aria-pressed="anniversaryReminderEnabled"
            @click="toggleAnniversaryReminder"
          >
            {{ anniversaryReminderEnabled ? '已显示本页周年提示' : '显示本页周年提示' }}
          </button>
          <span v-if="anniversaryReminderActive" class="couple-reminder-badge" role="status">
            周年倒计时（30天内）
          </span>
        </p>
        <p class="local-reminder-note" role="status">
          仅在本页显示，不发送系统通知。{{ reminderSessionOnly ? '浏览器未能保存，选择仅在本次页面有效。' : '不跨设备同步。' }}
        </p>

        <div class="milestone-box enter-blur" style="--d: 0.62s">
          <p class="milestone">
            <span>自 {{ anniversaryText }} 相遇 · 第 {{ milestone.next }} 天在 {{ milestone.dateText }}</span>
            <span class="milestone-gap">（还有 {{ milestone.daysRemaining }} 天）</span>
            <a href="#couple-album" class="glass-chip couple-album-link">查看已加载照片</a>
          </p>
          <div class="milestone-bar" role="progressbar" :aria-valuenow="milestone.progressPct" aria-valuemin="0" aria-valuemax="100" :aria-label="`距离第 ${milestone.next} 天里程碑进度 ${milestone.progressPct}%`">
            <div class="milestone-fill" :style="{ width: `${milestone.progressPct}%` }"></div>
          </div>
          <div class="hundred-cycle-box">
            <div class="hundred-cycle-head">
              <span>第 {{ hundredDayCycle.cycleIndex }} 个百日周期</span>
              <span>已走过 {{ hundredDayCycle.daysInCycle }} / 100 天（{{ hundredDayCycle.progressPct }}%）</span>
              <span>距第 {{ hundredDayCycle.nextMilestone }} 天还有 {{ hundredDayCycle.daysRemaining }} 天</span>
            </div>
            <div
              class="milestone-bar hundred-cycle-bar"
              role="progressbar"
              :aria-valuenow="hundredDayCycle.progressPct"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-label="`第 ${hundredDayCycle.cycleIndex} 个百日周期进度 ${hundredDayCycle.progressPct}%`"
            >
              <div class="milestone-fill hundred-cycle-fill" :style="{ width: `${hundredDayCycle.progressPct}%` }"></div>
            </div>
          </div>
        </div>

        <p v-if="todayQuote" class="quote enter-blur" style="--d: 0.7s">「{{ todayQuote }}」</p>
      </section>

      <!-- 心愿清单 -->
      <section v-reveal class="wishes glass liquid-glass" role="region" aria-labelledby="couple-wishes-title">
        <header class="moments-header">
          <h2 id="couple-wishes-title" class="moments-title">心愿清单</h2>
        </header>
        <p ref="wishReadStatus" class="empty wish-read-status" role="status" aria-atomic="true" tabindex="-1">{{ wishReadText }}</p>
        <div v-if="wishesFailed" class="wish-read-error">
          <p v-if="!wishesLoading" class="empty" role="alert">{{ wishesLoaded ? '心愿重新读取失败，已有内容仍可阅读。' : '心愿加载失败，请重试。' }}</p>
          <button class="btn ghost" type="button" :aria-disabled="wishesLoading" @click="loadWishes">
            {{ wishesLoading ? '正在重试读取心愿…' : '重试读取心愿' }}
          </button>
        </div>
        <template v-if="wishesLoaded && wishes.length">
          <ul v-if="pendingWishes.length" class="wish-list" aria-label="待实现的心愿">
            <li v-for="wish in pendingWishes" :key="wish.id" class="wish-item spotlight">
              <span class="wish-marker" aria-hidden="true"></span>
              <span class="wish-content">{{ wish.content }}</span>
            </li>
          </ul>
          <details v-if="doneWishCount" class="wish-completed">
            <summary class="wish-completed-summary">已实现 {{ doneWishCount }} 个心愿</summary>
            <ul class="wish-list" aria-label="已实现的心愿">
              <li v-for="wish in completedWishes" :key="wish.id" class="wish-item spotlight">
                <span class="wish-marker" aria-hidden="true"></span>
                <span class="wish-content">{{ wish.content }}</span>
              </li>
            </ul>
          </details>
        </template>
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
            <div class="countdown-linkage" role="region" aria-label="纪念日联动倒数">
              <div class="linkage-tabs" role="tablist" aria-label="选择联动倒数目标">
                <button
                  v-for="item in linkedCountdowns.slice(0, 4)"
                  :key="item.key"
                  type="button"
                  role="tab"
                  class="linkage-tab"
                  :class="{ 'is-active': activeLinkedCountdown.key === item.key }"
                  :aria-selected="activeLinkedCountdown.key === item.key"
                  @click="selectedCountdownKey = item.key"
                >
                  {{ item.title }}
                </button>
              </div>
              <div class="linkage-banner" :class="{ 'is-celebratory': activeLinkedCountdown.isCelebratory }">
                <span class="linkage-days">{{ activeLinkedCountdown.daysRemaining === 0 ? 'TODAY' : `${activeLinkedCountdown.daysRemaining} 天` }}</span>
                <span class="linkage-status">{{ activeLinkedCountdown.statusLabel }}</span>
              </div>
            </div>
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
                <span
                  v-if="item.status !== 'past'"
                  class="date-progress"
                  aria-hidden="true"
                >
                  <span class="date-progress-fill" :style="{ width: `${Math.round(item.progress * 100)}%` }"></span>
                </span>
              </li>
            </ul>
            <p v-if="datesLoaded && !datesLoading && !datesFailed && dates.length === 0" class="empty" role="status">
              还没有额外添加的纪念日；上方显示的是相遇日期。
            </p>
          </section>

      <!-- 我们的动态：公开只读；写入在 /admin/love 管理台 -->
      <section id="couple-moments" v-reveal class="moments glass liquid-glass">
        <header class="feed-heading">
          <h2 class="moments-title">我们的动态</h2>
          <div v-if="moments.length" ref="momentFilter" class="moment-filter" role="group" aria-label="动态筛选">
            <button type="button" :aria-pressed="allMomentsFilterActive" @click="resetMomentArchive">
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

        <p v-if="loadFailed && !momentsLoaded" class="empty" role="alert">
          动态加载失败。
          <button class="btn ghost" type="button" @click="loadMoments">重试</button>
        </p>
        <p v-else-if="!momentsLoaded" class="empty" role="status">动态加载中…</p>
        <EmptyState v-else-if="moments.length === 0" text="还没有动态，故事会慢慢留下来" />
        <template v-else>
          <CoupleMomentArchive
            v-model="momentArchiveControls"
            :projection="momentArchive"
            :has-more="hasMore"
            :loading="loadingMore"
            :page-failed="momentPageError"
            :author-label="authorFilter === 'all' ? '' : (authorFilter === 'tangwz' ? names[0] : names[1])"
            :photos-only="photosOnly"
            @clear-author="clearMomentArchiveAuthor"
            @clear-photos="clearMomentArchivePhotos"
            @reset="resetMomentArchive"
          />
          <p v-if="loadFailed" class="empty" role="alert">
            未能更新动态，仍显示上次读取的记录。
            <button type="button" class="btn ghost" @click="loadMoments">重试更新</button>
          </p>
          <p v-if="momentsLoading" class="empty" role="status">更新动态中；上一批已加载记录与条件仍保留…</p>
          <div v-if="visibleMomentCount === 0" class="archive-empty">
            <p class="empty" role="status">
              {{ momentArchive.error ? '日期条件无效，已暂停结果筛选。' : hasMore ? '当前已加载记录没有命中；更早记录尚未读取。' : `已读取记录中没有符合条件的动态（已加载 ${momentArchive.loadedCount} 条）。` }}
            </p>
            <button v-if="momentArchiveHasConditions" type="button" class="btn ghost" @click="resetMomentArchive">清除作者、照片和档案条件</button>
          </div>
          <ul v-else ref="momentList" class="moment-list">
            <li v-for="moment in visibleMoments" :key="moment.id" :data-moment-id="moment.id" tabindex="-1" class="moment spotlight">
            <div class="moment-head">
              <span class="moment-author">{{ moment.author }}</span>
              <span class="moment-time">{{ timeAgo(moment.created_at) }}</span>
            </div>
            <p v-if="moment.content" class="moment-content">{{ moment.content }}</p>
            <div v-if="moment.images?.length" class="moment-images" :data-count="moment.images.length">
              <div v-for="(img, i) in moment.images" :key="i" class="moment-photo">
                <CouplePhoto
                  :src="img"
                  alt=""
                  :label="`放大${moment.author}的照片，第 ${i + 1} 张，共 ${moment.images.length} 张`"
                  @open="openLightbox(moment.images, i)"
                />
              </div>
            </div>
          </li>
        </ul>
        <p v-if="momentPageError" class="empty" role="alert">加载更早的动态失败，请使用下方按钮重试；当前已加载记录和筛选条件保持不变。</p>
          <div v-if="hasMore" class="load-more">
            <button class="btn ghost" type="button" :aria-disabled="loadingMore || momentsLoading" @click="loadMoreMoments">
              {{ loadingMore ? '加载中…' : momentPageError ? '重试加载' : '加载更早的动态' }}
            </button>
          </div>
        </template>
      </section>
        </div>
      </div>

      <section id="couple-album" v-reveal class="album glass liquid-glass" aria-labelledby="couple-album-title" :aria-busy="momentsLoading || loadingMore">
        <header class="feed-heading">
          <div class="album-heading-main">
            <h2 id="couple-album-title" ref="albumTitle" class="moments-title" tabindex="-1">Couple 相册</h2>
            <span v-if="allAlbumPhotos.length" class="album-count">
              {{ visibleAlbumPhotos.length }} / {{ allAlbumPhotos.length }} 张
            </span>
          </div>
          <div v-if="allAlbumPhotos.length" class="moment-filter" role="group" aria-label="相册筛选">
            <button type="button" :aria-pressed="albumAuthorFilter === 'all'" @click="albumAuthorFilter = 'all'">
              全部
            </button>
            <button
              type="button"
              :aria-pressed="albumAuthorFilter === 'tangwz'"
              @click="albumAuthorFilter = albumAuthorFilter === 'tangwz' ? 'all' : 'tangwz'"
            >
              {{ names[0] }}
            </button>
            <button
              type="button"
              :aria-pressed="albumAuthorFilter === 'lixq'"
              @click="albumAuthorFilter = albumAuthorFilter === 'lixq' ? 'all' : 'lixq'"
            >
              {{ names[1] }}
            </button>
          </div>
        </header>

        <p class="album-scope">{{ albumScopeText }}</p>
        <p v-if="momentsLoaded && loadFailed" class="empty" role="alert">照片来源更新失败，以下仍基于上次成功读取的动态。</p>
        <p v-if="albumStatus === 'loading'" class="empty" role="status">正在读取公开动态中的照片…</p>
        <p v-else-if="albumStatus === 'failed'" class="empty" role="alert">
          照片来源动态读取失败，暂时无法判断是否有照片。
          <button type="button" class="btn ghost" @click="loadMoments">重试读取动态</button>
        </p>
        <EmptyState v-else-if="albumStatus === 'empty'" :text="albumEmptyText" />
        <div v-else-if="albumStatus === 'filtered'" class="archive-empty">
          <p class="empty" role="status">当前已加载照片中没有所选作者的照片。</p>
          <button type="button" class="btn ghost" @click="albumAuthorFilter = 'all'">查看全部已加载照片</button>
        </div>
        <template v-else>
          <details class="story-mode-panel" @toggle="onStoryToggle">
            <summary>逐张浏览已加载照片 · {{ visibleAlbumPhotos.length }} 张</summary>
            <template v-if="storyOpen && currentStoryFrame">
              <div class="story-mode-head">
                <div>
                  <h3 class="story-mode-title">{{ currentStoryFrame.title }}</h3>
                  <p class="story-mode-date">{{ currentStoryFrame.date }}</p>
                </div>
                <div class="story-mode-controls">
                  <button type="button" class="story-btn" :disabled="!canBrowseStory" aria-label="上一张照片" @click="prevStoryFrame">上一张</button>
                  <button
                    type="button"
                    class="story-btn"
                    :aria-pressed="storyAutoPlay"
                    :disabled="!canAutoPlayStory"
                    @click="toggleStoryAutoPlay"
                  >{{ storyAutoPlay ? '暂停自动轮播' : '开启自动轮播' }}</button>
                  <button type="button" class="story-btn" :disabled="!canBrowseStory" aria-label="下一张照片" @click="nextStoryFrame">下一张</button>
                </div>
              </div>
              <div class="story-photo">
                <CouplePhoto
                  :key="currentStoryFrame.id"
                  :src="currentStoryFrame.src"
                  :alt="currentStoryFrame.caption"
                  :label="`放大${currentStoryFrame.title}`"
                  @open="openAlbumLightbox(storyIndex)"
                />
              </div>
              <p class="story-mode-caption">{{ currentStoryFrame.caption }}</p>
              <p v-if="prefersReducedMotion" class="album-scope">已按减少动态效果设置停用自动轮播，仍可手动翻看。</p>
            </template>
          </details>
          <div ref="albumGrid" class="album-grid">
            <div v-for="(photo, i) in visibleAlbumPhotos" :key="`${photo.momentId}-${i}`" class="album-tile">
              <CouplePhoto
                :src="photo.src"
                :alt="photo.content || `${photo.author}的照片`"
                :label="`查看${photo.author}的照片，第 ${i + 1} 张，共 ${visibleAlbumPhotos.length} 张`"
                @open="openAlbumLightbox(i)"
              >
                <span class="album-meta">
                  <span class="album-author">{{ photo.author }}</span>
                  <span class="album-time">{{ timeAgo(photo.createdAt) }}</span>
                </span>
              </CouplePhoto>
            </div>
          </div>
        </template>
        <div v-if="momentsLoaded && hasMore" class="load-more">
          <button class="btn ghost" type="button" data-album-page :aria-disabled="loadingMore || momentsLoading" @click="loadMoreMoments">
            {{ loadingMore ? '正在读取更早动态…' : momentPageError ? '重试读取更早动态中的照片' : '读取更早动态中的照片' }}
          </button>
        </div>
        <details class="album-dates">
          <summary>相伴日期概览</summary>
          <p class="album-scope">根据相遇日期计算，不表示某天存在照片，也不会筛选照片。</p>
          <ol class="story-timeline" aria-label="里程碑时间线">
            <li v-for="(node, idx) in storyMilestones" :key="node.id">
              <button
                type="button"
                class="story-timeline-node"
                :class="{ active: activeMilestoneIndex === idx }"
                :aria-current="activeMilestoneIndex === idx ? 'step' : undefined"
                @click="selectMilestoneNode(idx, node.countdownKey)"
              >
                <span class="story-timeline-label">{{ node.label }}</span>
                <span class="story-timeline-date">{{ node.date }}</span>
              </button>
            </li>
          </ol>
        </details>
      </section>

      <Lightbox
        v-if="lightbox"
        :images="lightbox.images"
        :index="lightbox.index"
        :captions="lightbox.captions"
        :thumbnails="lightbox.thumbnails"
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
.hundred-cycle-box {
  width: min(360px, 100%);
  display: grid;
  gap: 6px;
  margin-top: 6px;
}
.hundred-cycle-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px 10px;
  font-size: 12px;
  color: var(--text-dim);
}
.hundred-cycle-fill {
  background: linear-gradient(90deg, #818cf8, #e879f9, #f472b6);
}
.countdown-linkage {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.linkage-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.linkage-tab {
  min-height: 44px;
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.linkage-tab.is-active {
  background: rgba(244, 114, 182, 0.2);
  border-color: rgba(244, 114, 182, 0.55);
  color: #fff;
  font-weight: 600;
}
.linkage-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: var(--text-normal);
}
.linkage-banner.is-celebratory .linkage-days {
  color: #f472b6;
}
.linkage-days {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--text-strong);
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
.milestone-box,
.moments,
.dates,
.wishes,
.album,
.moment-list,
.date-list,
.wish-list,
.moment-images,
.album-grid {
  display: grid;
}
.container {
  width: min(1240px, 100%);
  margin: 0 auto;
  gap: 16px;
}
.love-layout {
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
  align-items: start;
  gap: 20px;
}
.love-left,
.love-right {
  min-width: 0;
  gap: 16px;
  min-height: 760px;
}
.love-left {
  grid-template-rows: auto minmax(160px, 1fr) auto;
}
.love-right {
  grid-template-rows: minmax(248px, auto) minmax(496px, 1fr);
}
.love-card {
  padding: 42px 32px 36px;
  text-align: center;
}
.avatars,
.names,
.days,
.together-breakdown {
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
.together-breakdown {
  margin-top: 10px;
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12.5px;
  color: var(--text-normal);
}
.breakdown-sep,
.milestone,
.moments-title,
.empty,
.moment-time,
.date-info,
.wish-done,
.album-count {
  color: var(--text-dim);
}
.milestone-box { margin-top: 16px; gap: 8px; justify-items: center; }
.milestone { font-size: 13px; }
.milestone-gap { color: rgba(244, 114, 182, 0.75); }
.milestone-bar {
  width: min(320px, 100%);
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.milestone-fill,
.date-progress-fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--accent), #f472b6);
}
.quote {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 15px;
  color: var(--text-normal);
}
.moments,
.dates,
.wishes,
.album {
  padding: 24px 28px;
  align-content: start;
  gap: 14px;
}
.moments-title { font-size: 14px; font-weight: 600; letter-spacing: 0.08em; }
.feed-heading,
.moments-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.moment-filter {
  display: inline-flex;
  flex-wrap: wrap;
  min-width: 0;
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
.date-list,
.wish-list {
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
.moment-head,
.date-main,
.album-heading-main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.moment-author { font-size: 13.5px; font-weight: 600; color: var(--accent); }
.moment-time, .date-info, .wish-done, .album-count { font-size: 12px; }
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
.moment-photo,
.album-tile {
  position: relative;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.04);
  cursor: zoom-in;
}
.moment-photo { aspect-ratio: 4 / 3; min-width: 0; }
.moment-images[data-count='1'] .moment-photo { grid-column: span 2; aspect-ratio: 16 / 9; }
.moment-images[data-count='3'] .moment-photo:first-child { grid-row: span 2; aspect-ratio: auto; }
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
.date-title, .album-author { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.date-title { font-size: 14px; color: var(--text-strong); }
.date-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); color: var(--text-dim); }
.date-count { font-size: 12.5px; color: var(--accent); font-variant-numeric: tabular-nums; }
.date-count.is-today, .date-count.is-soon, .date-count.is-tomorrow { color: #f472b6; font-weight: 600; }
.date-count.is-past { color: var(--text-dim); }
.date-progress { position: absolute; inset: auto 0 0; height: 2px; background: rgba(255, 255, 255, 0.04); }
.wish-item { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: 14.5px; color: var(--text-normal); }
.wish-marker { flex: none; width: 6px; height: 6px; border-radius: 50%; background: #f472b6; transform: translateY(-2px); }
.wish-content { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.wish-completed { min-width: 0; }
.wish-completed-summary { min-height: 44px; padding-block: 10px; color: var(--text-normal); font-size: 13.5px; overflow-wrap: anywhere; cursor: pointer; }
.wish-completed .wish-list { margin-top: 8px; }
.wish-read-error { display: grid; gap: 8px; justify-items: start; }
.wish-read-error button[aria-disabled='true'] { opacity: 0.65; cursor: wait; }
.wish-completed-summary:focus-visible, .wish-read-status:focus, .wish-read-error button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
@media (forced-colors: active) {
  .wish-completed-summary:focus-visible, .wish-read-status:focus, .wish-read-error button:focus-visible { outline-color: Highlight; }
}
.album-grid { grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 12px; }
.album-tile { aspect-ratio: 1; }
.album-meta {
  position: absolute;
  inset: auto 0 0;
  padding: 20px 10px 8px;
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.92);
  background: linear-gradient(to top, rgba(10, 12, 20, 0.72), transparent);
  opacity: 0;
  pointer-events: none;
}
.album-tile:hover .album-meta, .album-tile:focus-within .album-meta { opacity: 1; }
@media (max-width: 900px) {
  .love-layout { grid-template-columns: minmax(0, 1fr); }
  .love-left, .love-right { min-height: 0; grid-template-rows: auto; }
}
@media (max-width: 560px) {
  .love-card, .moments, .dates, .wishes, .album { padding-inline: 18px; }
  .avatars { gap: 18px; }
  .avatar { width: 78px; height: 78px; }
  .days-number { font-size: 54px; }
  .date-row { flex-wrap: wrap; }
  .date-count { width: 100%; }
  .album-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
}
.story-mode-panel {
  margin-bottom: 16px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  display: grid;
  gap: 10px;
}

.story-mode-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.story-mode-title {
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
}

.story-mode-date,
.story-mode-caption {
  margin: 2px 0 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.74);
}

.story-mode-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.story-btn {
  min-height: 44px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-strong);
  font-size: 12.5px;
  cursor: pointer;
}

.story-btn[aria-pressed='true'] {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(244, 114, 182, 0.18);
}

.story-timeline {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0;
}

.story-timeline > li {
  flex: 1 1 140px;
  min-width: 0;
}

.story-timeline-node {
  width: 100%;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-strong);
  text-align: left;
  display: grid;
  gap: 2px;
  cursor: pointer;
}

.story-timeline-node.active {
  border-color: rgba(244, 114, 182, 0.65);
  background: rgba(244, 114, 182, 0.14);
}

.story-timeline-label {
  font-size: 12.5px;
  font-weight: 600;
}

.story-timeline-date {
  font-size: 11.5px;
  opacity: 0.72;
}
.local-reminder-note,
.album-scope {
  margin: 0;
  color: var(--text-dim);
  font-size: 12px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.local-reminder-note {
  margin-top: 8px;
}
#couple-album,
#couple-moments {
  scroll-margin-top: 24px;
}
.story-mode-panel summary,
.album-dates summary {
  min-height: 44px;
  padding-block: 10px;
  color: var(--text-normal);
  font-size: 13px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.album-dates[open] > :not(summary) {
  margin-top: 10px;
}
.story-photo {
  width: min(100%, 640px);
  aspect-ratio: 4 / 3;
  justify-self: center;
  overflow: hidden;
  border-radius: 12px;
  background: rgb(12 15 24 / 0.48);
}
.story-mode-panel,
.story-mode-head > div,
.story-mode-caption,
.story-mode-title {
  min-width: 0;
  overflow-wrap: anywhere;
}
.story-mode-caption {
  white-space: pre-wrap;
}
.story-btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.story-btn:focus-visible,
.btn.ghost:focus-visible,
.couple-album-link:focus-visible,
.story-mode-panel summary:focus-visible,
.album-dates summary:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 3px;
}
.couple-album-link,
.btn.ghost {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.moment-filter button {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}
@media (max-width: 560px) {
  .story-mode-controls {
    width: 100%;
  }
  .story-mode-controls .story-btn {
    flex: 1 1 90px;
  }
  .story-mode-panel {
    padding-inline: 10px;
  }
  .local-reminder-note {
    line-height: 1.8;
  }
  .load-more .btn {
    width: 100%;
  }
}
@media (hover: none) {
  .album-meta {
    opacity: 1;
  }
}
</style>
