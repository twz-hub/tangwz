<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getPlace, type Place, type PlaceSummary } from '@/lib/couple-travel'
import { safeStorage } from '@/utils'
import {
  applyBatchTagsToPhotos,
  applyTravelPhotoCaptionTemplate,
  auditTravelPhotoWallCaptions,
  buildTravelPhotoCollections,
  buildTravelPhotoComparison,
  buildTravelAlbumHighlights,
  buildTravelCityPassports,
  buildTravelCouplePhotoBalance,
  buildTravelMemoryFlashbacks,
  buildTravelPhotoExportManifest,
  buildTravelPhotoMilestones,
  buildTravelPhotoShareBundle,
  buildTravelPhotoStoryChapters,
  buildTravelPhotoStorySequence,
  buildTravelSeasonSummary,
  buildTravelSlideshowDeck,
  buildTravelYearSummary,
  buildTravelCaptionCoverage,
  buildTravelCityComparison,
  buildTravelStorylineArc,
  buildTravelPhotoActivityCalendar,
  clusterTravelPhotosByProximity,
  computeSlideshowProgress,
  computeTravelPhotoCollageLayout,
  computeTravelPhotoTimeline,
  extractTravelWallPhotos,
  filterTravelWallPhotos,
  findOnThisDayTravelPhotos,
  formatTravelAlbumMarkdown,
  formatTravelPhotoWallMarkdown,
  groupTravelPhotosByMonth,
  groupWallPhotosByCity,
  makePhotoUniqueKey,
  pickRandomTravelPhoto,
  selectSmartAlbumCover,
  summarizeTravelPhotoInsights,
  summarizeTravelPhotoJourneys,
  summarizeTravelPhotoMetadata,
  summarizeTravelPhotoTagCloud,
  summarizeTravelPhotoWall,
  toggleFavoritePhotoId,
  TRAVEL_PHOTO_CAPTION_TEMPLATES,
  TRAVEL_SEASON_LABELS,
  TRAVEL_SLIDESHOW_INTERVALS,
  type TravelPhotoCaptionTemplateId,
  type TravelPhotoCollection,
  type TravelSeasonKey,
  type TravelSlideshowIntervalMs,
  type TravelWallPhotoItem,
} from '@/lib/travel-photo-wall'

const props = withDefaults(defineProps<{
  places: PlaceSummary[]
  loadedPlaces?: Place[]
  selectedPlace?: Place | null
  token: string
  disabled?: boolean
  authorName?: (author: string) => string
  linkedCity?: string
}>(), {
  loadedPlaces: () => [],
  selectedPlace: null,
  disabled: false,
  authorName: (who: string) => (who === 'lixq' ? 'Lixq' : 'Tangwz'),
  linkedCity: 'all',
})

const emit = defineEmits<{
  selectPlace: [place: PlaceSummary]
  openLightbox: [payload: { images: string[]; index: number }]
  'update:linkedCity': [city: string]
  switchToPlans: []
}>()

const FAV_STORAGE_KEY = 'tangwz:travel-wall-favs'
const BATCH_SIZE = 12
const expanded = ref(true)
const cacheMap = ref<Record<number, Place>>({})
const loadingBatch = ref(false)
const loadError = ref('')
const copyNotice = ref('')

const yearFilter = ref('all')
const cityFilter = ref(props.linkedCity || 'all')

watch(() => props.linkedCity, (next) => {
  const normalized = (next || '').trim() || 'all'
  if (cityFilter.value !== normalized) cityFilter.value = normalized
})

watch(cityFilter, (next) => {
  const normalized = (next || '').trim() || 'all'
  if ((props.linkedCity || 'all') !== normalized) emit('update:linkedCity', normalized)
})
const seasonFilter = ref<'all' | TravelSeasonKey>('all')
const tagFilter = ref('all')
const authorFilter = ref<'all' | 'tangwz' | 'lixq'>('all')
const onlyFavorited = ref(false)
const onlyCaptioned = ref(false)
const onlyUncaptioned = ref(false)
const activityYear = ref('')
const lastRandomKey = ref('')
const activeCollectionId = ref<string>('all')
const searchQuery = ref('')
const sortMode = ref<'newest' | 'oldest' | 'city' | 'place' | 'caption'>('newest')
const layoutMode = ref<'grid' | 'polaroid' | 'city' | 'timeline' | 'collage' | 'story' | 'cluster'>('grid')
const batchMode = ref(false)
const selectedKeys = ref<string[]>([])
const batchTagInput = ref('')
const customTagsMap = ref<Record<string, string[]>>({})
const compareOpen = ref(false)
const storyIntervalMs = ref<TravelSlideshowIntervalMs>(4000)
const storyShuffle = ref(false)
const gridDensity = ref<'comfortable' | 'compact'>('comfortable')

const hasActiveFilters = computed(() => (
  yearFilter.value !== 'all' ||
  cityFilter.value !== 'all' ||
  seasonFilter.value !== 'all' ||
  tagFilter.value !== 'all' ||
  authorFilter.value !== 'all' ||
  onlyFavorited.value ||
  onlyCaptioned.value ||
  onlyUncaptioned.value ||
  activeCollectionId.value !== 'all' ||
  searchQuery.value.trim().length > 0
))

function resetWallFilters() {
  yearFilter.value = 'all'
  cityFilter.value = 'all'
  seasonFilter.value = 'all'
  tagFilter.value = 'all'
  authorFilter.value = 'all'
  onlyFavorited.value = false
  onlyCaptioned.value = false
  onlyUncaptioned.value = false
  activeCollectionId.value = 'all'
  searchQuery.value = ''
}

function loadFavoritedIds(): string[] {
  try {
    const raw = safeStorage.get(FAV_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

const favoritedIds = ref<string[]>(loadFavoritedIds())
const favoritedSet = computed(() => new Set(favoritedIds.value))

function isPhotoFavorited(photo: TravelWallPhotoItem): boolean {
  const key = makePhotoUniqueKey(photo)
  return favoritedSet.value.has(key) || favoritedSet.value.has(photo.id)
}

function handleToggleFavorite(photo: TravelWallPhotoItem): void {
  const key = makePhotoUniqueKey(photo)
  const next = toggleFavoritePhotoId(favoritedIds.value, key)
  favoritedIds.value = next
  safeStorage.set(FAV_STORAGE_KEY, JSON.stringify(next))
}

let batchController: AbortController | undefined
let alive = true

function syncCacheFromProps(): void {
  let next: Record<number, Place> | null = null
  if (props.loadedPlaces && props.loadedPlaces.length) {
    for (const p of props.loadedPlaces) {
      if (p && p.id && cacheMap.value[p.id] !== p) {
        if (!next) next = { ...cacheMap.value }
        next[p.id] = p
      }
    }
  }
  if (props.selectedPlace && props.selectedPlace.id && cacheMap.value[props.selectedPlace.id] !== props.selectedPlace) {
    if (!next) next = { ...cacheMap.value }
    next[props.selectedPlace.id] = props.selectedPlace
  }
  if (next) cacheMap.value = next
}

watch(
  () => [props.loadedPlaces, props.selectedPlace] as const,
  () => syncCacheFromProps(),
  { immediate: true, deep: false },
)

const placesWithPhotos = computed(() =>
  props.places.filter((p) => (p.photo_count ?? 0) > 0),
)

const unloadedPlaces = computed(() =>
  placesWithPhotos.value.filter((p) => !cacheMap.value[p.id]),
)

const cachedPlacesList = computed<Place[]>(() => {
  const validIds = new Set(props.places.map((p) => p.id))
  const list: Place[] = []
  for (const place of Object.values(cacheMap.value)) {
    if (validIds.size === 0 || validIds.has(place.id)) {
      list.push(place)
    }
  }
  return list
})

const allWallPhotos = computed<TravelWallPhotoItem[]>(() => {
  const base = extractTravelWallPhotos(cachedPlacesList.value)
  const extraMap = customTagsMap.value
  if (!Object.keys(extraMap).length) return base
  return base.map((item) => {
    const extra = extraMap[makePhotoUniqueKey(item)]
    if (!extra?.length) return item
    const merged = [...item.tags]
    const seen = new Set(merged.map((t) => t.toLowerCase()))
    for (const tag of extra) {
      if (!seen.has(tag.toLowerCase())) {
        seen.add(tag.toLowerCase())
        merged.push(tag)
      }
    }
    return { ...item, tags: merged }
  })
})

const stats = computed(() =>
  summarizeTravelPhotoWall(allWallPhotos.value, props.places),
)

const storyCollections = computed<TravelPhotoCollection[]>(() =>
  buildTravelPhotoCollections(allWallPhotos.value, favoritedSet.value),
)

const filteredPhotos = computed<TravelWallPhotoItem[]>(() => {
  const base = filterTravelWallPhotos(allWallPhotos.value, {
    year: yearFilter.value,
    city: cityFilter.value,
    season: seasonFilter.value,
    tag: tagFilter.value,
    author: authorFilter.value,
    onlyFavorited: onlyFavorited.value,
    favoritedIds: favoritedSet.value,
    hasCaption: onlyCaptioned.value,
    query: searchQuery.value,
    sort: sortMode.value,
  })
  const col = storyCollections.value.find((c) => c.id === activeCollectionId.value)
  const collectionFiltered = !col
    ? base
    : (() => {
        const allowed = new Set(col.photoIds)
        return base.filter((p) => allowed.has(p.id) || allowed.has(makePhotoUniqueKey(p)))
      })()
  if (onlyUncaptioned.value) {
    return collectionFiltered.filter((p) => !(p.caption || '').trim())
  }
  return collectionFiltered
})

const cityGroups = computed(() =>
  groupWallPhotosByCity(filteredPhotos.value),
)

const timelineNodes = computed(() =>
  computeTravelPhotoTimeline(filteredPhotos.value, sortMode.value === 'oldest' ? 'asc' : 'desc'),
)

const journeySummary = computed(() =>
  summarizeTravelPhotoJourneys(filteredPhotos.value),
)

const metadataSummary = computed(() =>
  summarizeTravelPhotoMetadata(filteredPhotos.value, favoritedSet.value),
)

const storyChapters = computed(() =>
  buildTravelPhotoStoryChapters(filteredPhotos.value, {
    favoritedIds: favoritedSet.value,
  }),
)

const collageCells = computed(() =>
  computeTravelPhotoCollageLayout(filteredPhotos.value, favoritedSet.value),
)

const photoClusters = computed(() =>
  clusterTravelPhotosByProximity(filteredPhotos.value, {
    maxGapDays: 3,
    favoritedIds: favoritedSet.value,
  }),
)

const selectedKeySet = computed(() => new Set(selectedKeys.value))

const comparisonResult = computed(() =>
  buildTravelPhotoComparison(filteredPhotos.value, selectedKeys.value, {
    maxItems: 4,
    favoritedIds: favoritedSet.value,
  }),
)

watch(
  () => selectedKeys.value.length,
  (len) => {
    if (len < 2) compareOpen.value = false
  },
)

function toggleBatchSelect(photo: TravelWallPhotoItem): void {
  const key = makePhotoUniqueKey(photo)
  if (selectedKeySet.value.has(key)) {
    selectedKeys.value = selectedKeys.value.filter((k) => k !== key)
  } else {
    selectedKeys.value = [...selectedKeys.value, key]
  }
}

function selectAllFiltered(): void {
  selectedKeys.value = filteredPhotos.value.map((p) => makePhotoUniqueKey(p))
}

function clearBatchSelection(): void {
  selectedKeys.value = []
}

function batchFavoriteSelected(): void {
  if (!selectedKeys.value.length) return
  let next = [...favoritedIds.value]
  for (const key of selectedKeys.value) {
    if (!next.includes(key)) {
      next = [key, ...next]
    }
  }
  favoritedIds.value = next
  safeStorage.set(FAV_STORAGE_KEY, JSON.stringify(next))
  copyNotice.value = `已星标 ${selectedKeys.value.length} 张`
  setTimeout(() => {
    if (alive) copyNotice.value = ''
  }, 2400)
}

function applyBatchTagToSelected(): void {
  const rawTags = batchTagInput.value
    .split(/[\s,，]+/)
    .map((t) => t.trim().replace(/^#+/, ''))
    .filter(Boolean)
  if (!selectedKeys.value.length || !rawTags.length) return

  const updated = applyBatchTagsToPhotos(allWallPhotos.value, selectedKeys.value, {
    addTags: rawTags,
  })
  const nextMap: Record<string, string[]> = { ...customTagsMap.value }
  for (const item of updated) {
    const key = makePhotoUniqueKey(item)
    if (selectedKeySet.value.has(key)) {
      nextMap[key] = [...item.tags]
    }
  }
  customTagsMap.value = nextMap
  batchTagInput.value = ''
  copyNotice.value = `已为 ${selectedKeys.value.length} 张添加标签`
  setTimeout(() => {
    if (alive) copyNotice.value = ''
  }, 2400)
}

async function exportBatchManifestJson(): Promise<void> {
  const targets =
    batchMode.value && selectedKeys.value.length > 0
      ? filteredPhotos.value.filter((p) => selectedKeySet.value.has(makePhotoUniqueKey(p)))
      : filteredPhotos.value
  if (!targets.length) return
  const manifest = buildTravelPhotoExportManifest(targets)
  try {
    await navigator.clipboard.writeText(JSON.stringify(manifest, null, 2))
    copyNotice.value = `已复制 ${targets.length} 张清单 JSON`
    setTimeout(() => {
      if (alive) copyNotice.value = ''
    }, 2400)
  } catch {
    copyNotice.value = '复制未成功'
  }
}

const storyOpen = ref(false)
const storyIndex = ref(0)
const storyAutoPlay = ref(false)
const storyTemplate = ref<TravelPhotoCaptionTemplateId>('journal')
let storyTimer: ReturnType<typeof setInterval> | undefined

const storySlides = computed(() =>
  buildTravelPhotoStorySequence(filteredPhotos.value, {
    order: sortMode.value === 'oldest' ? 'chronological' : 'reverse',
    favoritedIds: favoritedSet.value,
  }),
)

const currentStorySlide = computed(() => {
  const list = storySlides.value
  if (!list.length) return null
  const idx = Math.max(0, Math.min(storyIndex.value, list.length - 1))
  return list[idx] ?? null
})

const storyFormattedCaption = computed(() => {
  const slide = currentStorySlide.value
  if (!slide) return ''
  return applyTravelPhotoCaptionTemplate(slide.photo, storyTemplate.value, props.authorName)
})

async function copyStoryCaption(): Promise<void> {
  if (!storyFormattedCaption.value) return
  try {
    await navigator.clipboard.writeText(storyFormattedCaption.value)
    copyNotice.value = '已复制故事文案'
    setTimeout(() => {
      if (alive) copyNotice.value = ''
    }, 2400)
  } catch {
    copyNotice.value = '复制未成功'
  }
}

async function copyShareBundle(): Promise<void> {
  const targets =
    batchMode.value && selectedKeys.value.length > 0
      ? filteredPhotos.value.filter((p) => selectedKeySet.value.has(makePhotoUniqueKey(p)))
      : filteredPhotos.value
  if (!targets.length) return
  const bundle = buildTravelPhotoShareBundle(targets, {
    title: '我们的旅行相册精选',
    authorName: props.authorName,
    favoritedIds: favoritedSet.value,
  })
  try {
    await navigator.clipboard.writeText(`${bundle.title}\n${bundle.summaryLine}\n\n${bundle.markdown}`)
    copyNotice.value = `已复制 ${bundle.itemCount} 张分享包`
    setTimeout(() => {
      if (alive) copyNotice.value = ''
    }, 2400)
  } catch {
    copyNotice.value = '复制未成功'
  }
}

function stopStoryTimer(): void {
  if (storyTimer) {
    clearInterval(storyTimer)
    storyTimer = undefined
  }
}

function toggleStoryPlayer(): void {
  if (storyOpen.value) {
    storyOpen.value = false
    storyAutoPlay.value = false
    stopStoryTimer()
  } else if (storySlides.value.length > 0) {
    storyIndex.value = 0
    storyOpen.value = true
  }
}

function stepStory(delta: number): void {
  const total = storySlides.value.length
  if (!total) return
  storyIndex.value = (storyIndex.value + delta + total) % total
}

function toggleStoryAutoPlay(): void {
  storyAutoPlay.value = !storyAutoPlay.value
  stopStoryTimer()
  if (storyAutoPlay.value && storySlides.value.length > 1) {
    storyTimer = setInterval(() => {
      if (alive && storyOpen.value) stepStory(1)
    }, storyIntervalMs.value)
  }
}

function setStoryInterval(ms: TravelSlideshowIntervalMs): void {
  storyIntervalMs.value = ms
  if (storyAutoPlay.value) {
    stopStoryTimer()
    if (storySlides.value.length > 1) {
      storyTimer = setInterval(() => {
        if (alive && storyOpen.value) stepStory(1)
      }, ms)
    }
  }
}

function toggleStoryShuffle(): void {
  storyShuffle.value = !storyShuffle.value
  storyIndex.value = 0
}

const storyDeck = computed(() =>
  buildTravelSlideshowDeck(filteredPhotos.value, { shuffle: storyShuffle.value }),
)
const storyProgress = computed(() =>
  computeSlideshowProgress(storyIndex.value, storyDeck.value.length),
)

const albumHighlights = computed(() =>
  buildTravelAlbumHighlights(filteredPhotos.value, favoritedIds.value),
)

const captionAudit = computed(() =>
  auditTravelPhotoWallCaptions(filteredPhotos.value),
)
const cityPassports = computed(() =>
  buildTravelCityPassports(filteredPhotos.value, favoritedSet.value),
)
const memoryFlashbacks = computed(() =>
  buildTravelMemoryFlashbacks(allWallPhotos.value),
)
const monthClusters = computed(() =>
  groupTravelPhotosByMonth(filteredPhotos.value),
)
const smartCoverPhoto = computed(() =>
  selectSmartAlbumCover(filteredPhotos.value, favoritedSet.value),
)
const tagCloudSummary = computed(() =>
  summarizeTravelPhotoTagCloud(filteredPhotos.value, 6),
)
const activityCalendar = computed(() =>
  buildTravelPhotoActivityCalendar(allWallPhotos.value, activityYear.value || undefined),
)
const photoInsights = computed(() =>
  summarizeTravelPhotoInsights(filteredPhotos.value, favoritedSet.value),
)
const photoMilestones = computed(() => buildTravelPhotoMilestones(allWallPhotos.value))
const achievedMilestoneCount = computed(() =>
  photoMilestones.value.filter((m) => m.achieved).length,
)
const onThisDayPhotos = computed(() => findOnThisDayTravelPhotos(allWallPhotos.value))
const seasonSummary = computed(() => buildTravelSeasonSummary(allWallPhotos.value))
const activeSeasonCount = computed(() =>
  seasonSummary.value.filter((s) => s.count > 0).length,
)
const couplePhotoBalance = computed(() => buildTravelCouplePhotoBalance(allWallPhotos.value))
const yearSummary = computed(() => buildTravelYearSummary(allWallPhotos.value))
const captionCoverage = computed(() => buildTravelCaptionCoverage(allWallPhotos.value))
const cityComparison = computed(() => buildTravelCityComparison(allWallPhotos.value))
const storylineArc = computed(() => buildTravelStorylineArc(allWallPhotos.value))

function toggleUncaptionedFilter(): void {
  onlyUncaptioned.value = !onlyUncaptioned.value
  if (onlyUncaptioned.value) {
    onlyCaptioned.value = false
  }
}

function handleRandomWalk(): void {
  const picked = pickRandomTravelPhoto(filteredPhotos.value, lastRandomKey.value)
  if (!picked) return
  lastRandomKey.value = makePhotoUniqueKey(picked.photo)
  emit('openLightbox', {
    images: filteredPhotos.value.map((p) => p.dataUrl),
    index: picked.index,
  })
}
const v10Copied = ref(false)
let v10CopyTimer: ReturnType<typeof setTimeout> | null = null

async function copyAlbumMarkdown(): Promise<void> {
  if (filteredPhotos.value.length === 0) return
  const md = formatTravelAlbumMarkdown(filteredPhotos.value, {
    favoritedIds: favoritedIds.value,
  })
  try {
    await navigator.clipboard.writeText(md)
    v10Copied.value = true
    if (v10CopyTimer) clearTimeout(v10CopyTimer)
    v10CopyTimer = setTimeout(() => {
      v10Copied.value = false
    }, 2000)
  } catch {
    v10Copied.value = false
  }
}

function handleStoryKeydown(event: KeyboardEvent): void {
  if (!storyOpen.value || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.target !== event.currentTarget && event.key !== 'Escape') return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    stepStory(-1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    stepStory(1)
  } else if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault()
    toggleStoryAutoPlay()
  } else if (event.key === 'Home') {
    event.preventDefault()
    storyIndex.value = 0
  } else if (event.key === 'End') {
    event.preventDefault()
    storyIndex.value = Math.max(0, storySlides.value.length - 1)
  } else if (event.key === 'f' || event.key === 'F' || event.key === 's' || event.key === 'S') {
    if (currentStorySlide.value) {
      event.preventDefault()
      handleToggleFavorite(currentStorySlide.value.photo)
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    toggleStoryPlayer()
  }
}

watch(storySlides, (list) => {
  if (!list.length) {
    storyOpen.value = false
    storyAutoPlay.value = false
    stopStoryTimer()
  } else if (storyIndex.value >= list.length) {
    storyIndex.value = 0
  }
})

const hasActiveFilter = computed(
  () =>
    yearFilter.value !== 'all' ||
    cityFilter.value !== 'all' ||
    seasonFilter.value !== 'all' ||
    tagFilter.value !== 'all' ||
    authorFilter.value !== 'all' ||
    onlyFavorited.value ||
    onlyCaptioned.value ||
    onlyUncaptioned.value ||
    activeCollectionId.value !== 'all' ||
    Boolean(searchQuery.value.trim()),
)

function resetFilters(): void {
  yearFilter.value = 'all'
  cityFilter.value = 'all'
  seasonFilter.value = 'all'
  tagFilter.value = 'all'
  authorFilter.value = 'all'
  onlyFavorited.value = false
  onlyCaptioned.value = false
  onlyUncaptioned.value = false
  activeCollectionId.value = 'all'
  searchQuery.value = ''
  sortMode.value = 'newest'
}

function selectCollection(colId: string): void {
  activeCollectionId.value = activeCollectionId.value === colId ? 'all' : colId
}

async function copyMarkdownIndex(): Promise<void> {
  if (!filteredPhotos.value.length) return
  const md = formatTravelPhotoWallMarkdown(filteredPhotos.value, {
    title: '我们的旅行相册精选',
    authorName: props.authorName,
    favoritedIds: favoritedSet.value,
  })
  try {
    await navigator.clipboard.writeText(md)
    copyNotice.value = `已复制 ${filteredPhotos.value.length} 张照片索引`
    setTimeout(() => {
      if (alive) copyNotice.value = ''
    }, 2400)
  } catch {
    copyNotice.value = '复制未成功'
  }
}

async function loadWallPhotos(): Promise<void> {
  if (loadingBatch.value || props.disabled || !props.token) return
  const targets = unloadedPlaces.value.slice(0, BATCH_SIZE)
  if (!targets.length) return

  batchController?.abort()
  const controller = new AbortController()
  batchController = controller
  loadingBatch.value = true
  loadError.value = ''

  try {
    const nextCache = { ...cacheMap.value }
    for (const summary of targets) {
      if (!alive || controller.signal.aborted) return
      const fullPlace = await getPlace(props.token, summary.id, controller.signal)
      if (!alive || controller.signal.aborted) return
      nextCache[fullPlace.id] = fullPlace
      cacheMap.value = { ...nextCache }
    }
  } catch (cause) {
    if (!alive || controller.signal.aborted) return
    loadError.value = cause instanceof Error ? cause.message : '照片墙读取未完成，请重试'
  } finally {
    if (batchController === controller) {
      loadingBatch.value = false
    }
  }
}

function handlePhotoClick(photo: TravelWallPhotoItem): void {
  const list = filteredPhotos.value
  const images = list.map((item) => item.dataUrl)
  const idx = list.findIndex((item) => item.id === photo.id && item.placeId === photo.placeId)
  emit('openLightbox', {
    images,
    index: idx >= 0 ? idx : 0,
  })
}

function handlePlaceClick(placeId: number): void {
  const target = props.places.find((p) => p.id === placeId)
  if (target) emit('selectPlace', target)
}

onBeforeUnmount(() => {
  alive = false
  stopStoryTimer()
  batchController?.abort()
})
</script>

<template>
  <section
    v-if="places.length > 0 || allWallPhotos.length > 0"
    class="tpw-card glass"
    :class="{ 'is-compact': gridDensity === 'compact' }"
    role="region"
    aria-label="旅行照片墙"
  >
    <header class="tpw-header">
      <div class="tpw-title-wrap">
        <div class="tpw-heading-row">
          <svg class="tpw-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Zm3 11 4.5-5.5 3.5 4.5 2.5-3L19 16H6Zm10.5-6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
          </svg>
          <h3>旅行照片墙</h3>
          <span class="tpw-badge">{{ allWallPhotos.length }} / {{ stats.totalPhotos }} 张</span>
          <span class="tpw-badge">{{ stats.totalCities }} 城</span>
          <span v-if="unloadedPlaces.length > 0" class="tpw-badge">待载 {{ unloadedPlaces.length }} 站</span>
          <span v-if="hasActiveFilters" class="tpw-badge">命中 {{ filteredPhotos.length }} 张</span>
          <span v-if="batchMode" class="tpw-badge">已选 {{ selectedKeys.length }} 张</span>
          <span v-if="favoritedIds.length > 0" class="tpw-badge is-fav">★ {{ favoritedIds.length }}</span>
        </div>
        <p class="tpw-sub">
          共 {{ stats.placesWithPhotos }} 处带图足迹 · {{ stats.totalCities }} 座城市 ·
          {{ props.authorName('tangwz') }} {{ stats.byAuthor.tangwz }} 张 / {{ props.authorName('lixq') }} {{ stats.byAuthor.lixq }} 张
        </p>
      </div>

      <div class="tpw-header-actions">
        <button
          v-if="hasActiveFilters"
          type="button"
          class="tpw-action-btn glass-chip"
          @click="resetWallFilters"
        >
          重置筛选
        </button>
        <button
          v-if="filteredPhotos.length > 0"
          type="button"
          class="tpw-action-btn glass-chip"
          :aria-pressed="storyOpen"
          @click="toggleStoryPlayer"
        >
          {{ storyOpen ? '关闭故事' : '播放故事' }}
        </button>
        <button
          v-if="filteredPhotos.length > 0"
          type="button"
          class="tpw-action-btn glass-chip"
          @click="copyMarkdownIndex"
        >
          {{ copyNotice || '导出相册索引' }}
        </button>
        <button
          v-if="unloadedPlaces.length > 0"
          type="button"
          class="tpw-action-btn is-primary"
          :disabled="disabled || loadingBatch || !token"
          @click="loadWallPhotos"
        >
          {{
            loadingBatch
              ? '正在读取照片…'
              : allWallPhotos.length > 0
                ? `加载其余足迹 (${unloadedPlaces.length})`
                : `读取照片墙 (${Math.min(unloadedPlaces.length, BATCH_SIZE)} 站)`
          }}
        </button>
        <button
          type="button"
          class="tpw-action-btn glass-chip"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? '收起照片墙' : '展开照片墙' }}
        </button>
      </div>
    </header>

    <div
      v-if="expanded && allWallPhotos.length > 0"
      class="tpw-view-summary glass-chip"
      role="status"
      aria-label="照片墙视图与筛选摘要"
    >
      <div class="tpw-view-summary-info">
        <span>当前显示 <strong>{{ filteredPhotos.length }}</strong> / {{ allWallPhotos.length }} 张</span>
        <button
          v-if="hasActiveFilters"
          type="button"
          class="tpw-pill is-reset"
          @click="resetWallFilters"
        >
          重置筛选
        </button>
      </div>
      <div class="tpw-view-density" role="group" aria-label="照片墙网格密度">
        <button
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': gridDensity === 'comfortable' }"
          :aria-pressed="gridDensity === 'comfortable'"
          @click="gridDensity = 'comfortable'"
        >
          舒适网格
        </button>
        <button
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': gridDensity === 'compact' }"
          :aria-pressed="gridDensity === 'compact'"
          @click="gridDensity = 'compact'"
        >
          紧凑网格
        </button>
      </div>
    </div>

    <div
      v-if="expanded && allWallPhotos.length > 0"
      class="tpw-album-stamps glass-chip"
      role="region"
      aria-label="相册城市印章与双人摄影统计"
    >
      <div class="tpw-stamps-list">
        <span class="tpw-stamps-label">城市印章</span>
        <button
          v-for="city in groupWallPhotosByCity(allWallPhotos).slice(0, 6)"
          :key="city.city"
          type="button"
          class="tpw-pill tpw-stamp-btn"
          :class="{ 'is-active': cityFilter === city.city }"
          :aria-pressed="cityFilter === city.city"
          @click="cityFilter = cityFilter === city.city ? 'all' : city.city"
        >
          {{ city.city }} · {{ city.photos.length }}
        </button>
      </div>
      <div class="tpw-couple-balance" aria-label="双人摄影贡献">
        <button
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': authorFilter === 'tangwz' }"
          :aria-pressed="authorFilter === 'tangwz'"
          @click="authorFilter = authorFilter === 'tangwz' ? 'all' : 'tangwz'"
        >
          {{ props.authorName('tangwz') }} {{ allWallPhotos.filter((p) => p.author === 'tangwz').length }}
        </button>
        <button
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': authorFilter === 'lixq' }"
          :aria-pressed="authorFilter === 'lixq'"
          @click="authorFilter = authorFilter === 'lixq' ? 'all' : 'lixq'"
        >
          {{ props.authorName('lixq') }} {{ allWallPhotos.filter((p) => p.author === 'lixq').length }}
        </button>
      </div>
    </div>

    <div v-if="storyOpen && storyDeck.length > 0" class="tpw-v9-slideshow-bar glass-chip" role="region" aria-label="幻灯片播放控制">
      <div class="tpw-v9-slideshow-controls">
        <button
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': storyShuffle }"
          :aria-pressed="storyShuffle"
          @click="toggleStoryShuffle"
        >
          {{ storyShuffle ? '随机播放中' : '顺序播放' }}
        </button>
        <button
          v-for="opt in TRAVEL_SLIDESHOW_INTERVALS"
          :key="opt.ms"
          type="button"
          class="tpw-pill"
          :class="{ 'is-active': storyIntervalMs === opt.ms }"
          :aria-pressed="storyIntervalMs === opt.ms"
          @click="setStoryInterval(opt.ms)"
        >
          {{ opt.label }}
        </button>
      </div>
      <div class="tpw-v9-slideshow-progress" aria-label="播放进度">
        <div class="tpw-v9-progress-track">
          <div class="tpw-v9-progress-fill" :style="{ width: `${storyProgress.percent}%` }" />
        </div>
        <span class="tpw-v5-summary">{{ storyProgress.current }} / {{ storyProgress.total }} ({{ storyProgress.percent }}%)</span>
      </div>
    </div>

    <div
      v-if="expanded && filteredPhotos.length > 0"
      class="tpw-v10-highlight-bar glass-chip"
      role="region"
      aria-label="相册亮点摘要"
    >
      <span class="tpw-v5-summary">
        {{ albumHighlights.cityCount }} 城 · {{ albumHighlights.placeCount }} 足迹
        <template v-if="albumHighlights.topCity"> · 最常去 {{ albumHighlights.topCity }}</template>
        <template v-if="albumHighlights.dateRange">
          · {{ albumHighlights.dateRange.start }} ~ {{ albumHighlights.dateRange.end }}
        </template>
        <template v-if="albumHighlights.topTags.length > 0">
          · #{{ albumHighlights.topTags.join(' #') }}
        </template>
        <template v-if="captionAudit.total > 0">
          · 配文 {{ photoInsights.captionRate }}% ({{ photoInsights.captionedCount }}/{{ photoInsights.totalCount }})
          · 图注 {{ captionAudit.coveragePercent }}%
        </template>
        <div v-if="activityCalendar.months.length > 0" class="tpw-v14-calendar" aria-label="年度拍摄热力">
          <button
            v-for="m in activityCalendar.months"
            :key="m.monthKey"
            type="button"
            class="tpw-v14-month-cell"
            :class="[`level-${m.level}`, { 'is-active': yearFilter === activityCalendar.year }]"
            :title="`${m.monthKey}：${m.count} 张${m.cities.length ? ' · ' + m.cities.join('、') : ''}`"
            :disabled="m.count === 0"
            @click="yearFilter = activityCalendar.year"
          >
            {{ m.label }}
          </button>
        </div>
        <template v-if="cityPassports.length > 0">
          · 印章 {{ cityPassports.length }} 城
        </template>
        <template v-if="memoryFlashbacks.length > 0">
          · 回忆 {{ memoryFlashbacks[0]!.label }} ({{ memoryFlashbacks[0]!.photos.length }})
        </template>
        <template v-if="monthClusters.length > 0">
          · 月度 {{ monthClusters.length }} 辑
        </template>
        <template v-if="photoMilestones.length > 0">
          · 里程碑 {{ achievedMilestoneCount }}/{{ photoMilestones.length }}
        </template>
        <template v-if="onThisDayPhotos.length > 0">
          · 那年今日 {{ onThisDayPhotos.length }} 张
        </template>
        <template v-if="activeSeasonCount > 0">
          · 四季 {{ activeSeasonCount }}/4
        </template>
        <template v-if="couplePhotoBalance.total > 0">
          · 双人 {{ couplePhotoBalance.tangwz }}:{{ couplePhotoBalance.lixq }}
        </template>
        <template v-if="yearSummary.length > 0">
          · 年迹 {{ yearSummary.length }} 年
        </template>
        <template v-if="captionCoverage.total > 0">
          · 配文率 {{ captionCoverage.coverageRate }}%
        </template>
        <template v-if="storylineArc.stops.length > 0">
          · 故事线 {{ storylineArc.stops.length }} 站
        </template>
        <template v-if="cityComparison.length > 0">
          · 城市对比 {{ cityComparison.length }} 城
        </template>
        <template v-if="smartCoverPhoto">
          · 封面 {{ smartCoverPhoto.city }}
        </template>
        <template v-if="tagCloudSummary.length > 0">
          · 热门 #{{ tagCloudSummary[0]!.tag }}
        </template>
      </span>
      <button type="button" class="tpw-pill" @click="copyAlbumMarkdown">
        {{ v10Copied ? '已复制手记 ✓' : '导出旅行手记 (MD)' }}
      </button>
    </div>

    <div v-if="expanded" class="tpw-body">
      <p v-if="loadError" class="tpw-error" role="alert">
        <span>{{ loadError }}</span>
        <button type="button" class="tpw-link" :disabled="loadingBatch" @click="loadWallPhotos">重试</button>
      </p>

      <!-- 四期新增：故事幻灯片播放器（支持键盘左右/空格/Esc） -->
      <section
        v-if="storyOpen && currentStorySlide"
        class="tpw-story-player glass-chip"
        tabindex="0"
        role="region"
        aria-label="旅行故事幻灯片"
        @keydown="handleStoryKeydown"
      >
        <Transition name="tpw-story-fade" mode="out-in">
          <img
            :key="`${currentStorySlide.photo.placeId}-${currentStorySlide.photo.id}`"
            :src="currentStorySlide.photo.dataUrl"
            :alt="currentStorySlide.caption"
            class="tpw-story-img"
            role="button"
            tabindex="0"
            :aria-label="`查看照片：${currentStorySlide.caption || currentStorySlide.title}`"
            @click="handlePhotoClick(currentStorySlide.photo)"
            @keydown.enter.prevent="handlePhotoClick(currentStorySlide.photo)"
            @keydown.space.prevent="handlePhotoClick(currentStorySlide.photo)"
          />
        </Transition>
        <div class="tpw-story-meta">
          <div class="tpw-meta-line">
            <strong>{{ currentStorySlide.title }}</strong>
            <span class="tpw-badge">{{ currentStorySlide.index + 1 }} / {{ currentStorySlide.total }}</span>
          </div>
          <p class="tpw-sub">{{ currentStorySlide.subtitle }}</p>
          <p class="tpw-text">{{ storyFormattedCaption }}</p>
          <div class="tpw-pill-group" role="group" aria-label="故事文案模板">
            <button
              v-for="tpl in TRAVEL_PHOTO_CAPTION_TEMPLATES"
              :key="tpl.id"
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': storyTemplate === tpl.id }"
              :title="tpl.description"
              :aria-pressed="storyTemplate === tpl.id"
              @click="storyTemplate = tpl.id"
            >
              {{ tpl.label }}
            </button>
            <button type="button" class="tpw-pill" @click="copyStoryCaption">复制故事文案</button>
          </div>
          <div class="tpw-header-actions">
            <button type="button" class="tpw-pill" aria-label="上一张故事照片" @click="stepStory(-1)">上一张</button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': storyAutoPlay }"
              :aria-pressed="storyAutoPlay"
              @click="toggleStoryAutoPlay"
            >
              {{ storyAutoPlay ? '暂停连播' : '自动连播' }}
            </button>
            <button type="button" class="tpw-pill" aria-label="下一张故事照片" @click="stepStory(1)">下一张</button>
            <button type="button" class="tpw-link" aria-label="关闭故事播放" @click="toggleStoryPlayer">退出</button>
          </div>
        </div>
      </section>

      <!-- 四期新增：城市足迹路线摘要 -->
      <p v-if="journeySummary.visitedCities.length > 1" class="tpw-journey-strip" aria-label="城市足迹路线">
        <span>足迹路线：{{ journeySummary.visitedCities.join(' → ') }}</span>
        <span>· 共 {{ journeySummary.totalTransitions }} 次跨城</span>
        <span v-if="journeySummary.longestStayCity">· 常驻 {{ journeySummary.longestStayCity }}</span>
      </p>

      <!-- 三期新增：智能主题故事影集栏 -->
      <div v-if="storyCollections.length > 0" class="tpw-collections" role="group" aria-label="智能故事影集">
        <button
          v-for="col in storyCollections"
          :key="col.id"
          type="button"
          class="tpw-collection-card glass-chip"
          :class="{ 'is-active': activeCollectionId === col.id }"
          :aria-pressed="activeCollectionId === col.id"
          @click="selectCollection(col.id)"
        >
          <img :src="col.coverDataUrl" :alt="col.title" class="tpw-col-thumb" loading="lazy" />
          <div class="tpw-col-info">
            <strong>{{ col.title }}</strong>
            <span>{{ col.subtitle }}</span>
          </div>
        </button>
      </div>

      <div class="tpw-toolbar" role="group" aria-label="照片墙筛选与视图">
        <div class="tpw-filters">
          <label class="tpw-field">
            <span>年份</span>
            <select v-model="yearFilter" aria-label="按年份筛选照片">
              <option value="all">全部年份</option>
              <option v-for="y in stats.years" :key="y" :value="y">{{ y }} 年</option>
            </select>
          </label>

          <label class="tpw-field">
            <span>季节</span>
            <select v-model="seasonFilter" aria-label="按季节筛选照片">
              <option value="all">全部季节</option>
              <option v-for="(label, sKey) in TRAVEL_SEASON_LABELS" :key="sKey" :value="sKey">
                {{ label }} ({{ stats.bySeason[sKey] }})
              </option>
            </select>
          </label>

          <label class="tpw-field">
            <span>城市</span>
            <select v-model="cityFilter" aria-label="按城市筛选照片">
              <option value="all">全部城市</option>
              <option v-for="c in stats.cities" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>

          <label class="tpw-field">
            <span>排序</span>
            <select v-model="sortMode" aria-label="照片排序方式">
              <option value="newest">最新优先</option>
              <option value="oldest">最早优先</option>
              <option value="city">按城市</option>
              <option value="place">按足迹名</option>
              <option value="caption">带图说优先</option>
            </select>
          </label>

          <label class="tpw-field tpw-search">
            <span class="sr-only">搜索照片</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="搜索地点、城市、#标签或注释…"
              aria-label="搜索照片"
            />
          </label>
        </div>

        <!-- 标签快捷筛选条 -->
        <div v-if="stats.tags.length > 0" class="tpw-tags-row" role="group" aria-label="照片标签筛选">
          <button
            type="button"
            class="tpw-pill"
            :class="{ 'is-active': tagFilter === 'all' }"
            @click="tagFilter = 'all'"
          >
            #全部标签
          </button>
          <button
            v-for="t in stats.tags.slice(0, 8)"
            :key="t.tag"
            type="button"
            class="tpw-pill"
            :class="{ 'is-active': tagFilter === t.tag }"
            @click="tagFilter = tagFilter === t.tag ? 'all' : t.tag"
          >
            #{{ t.tag }} ({{ t.count }})
          </button>
        </div>

        <div class="tpw-pills-row">
          <div class="tpw-pill-group" role="group" aria-label="按记录人与收藏筛选">
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': authorFilter === 'all' && !onlyFavorited }"
              @click="authorFilter = 'all'; onlyFavorited = false"
            >
              全部
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': authorFilter === 'tangwz' }"
              @click="authorFilter = 'tangwz'"
            >
              {{ props.authorName('tangwz') }}
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': authorFilter === 'lixq' }"
              @click="authorFilter = 'lixq'"
            >
              {{ props.authorName('lixq') }}
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': onlyFavorited }"
              :aria-pressed="onlyFavorited"
              @click="onlyFavorited = !onlyFavorited"
            >
              ★ 只看星标 ({{ favoritedIds.length }})
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': onlyCaptioned }"
              :aria-pressed="onlyCaptioned"
              @click="onlyCaptioned = !onlyCaptioned; if (onlyCaptioned) onlyUncaptioned = false"
            >
              仅看带图说
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': onlyUncaptioned }"
              :aria-pressed="onlyUncaptioned"
              @click="toggleUncaptionedFilter"
            >
              待补充图说 ({{ photoInsights.uncaptionedCount }})
            </button>
            <button
              type="button"
              class="tpw-pill"
              :disabled="filteredPhotos.length === 0"
              @click="handleRandomWalk"
            >
              随机漫步
            </button>
          </div>

          <div class="tpw-pill-group" role="group" aria-label="照片墙布局模式">
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'grid' }"
              @click="layoutMode = 'grid'"
            >
              网格画廊
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'polaroid' }"
              @click="layoutMode = 'polaroid'"
            >
              拍立得墙
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'city' }"
              @click="layoutMode = 'city'"
            >
              城市分组
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'timeline' }"
              @click="layoutMode = 'timeline'"
            >
              时光胶片轴
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'collage' }"
              @click="layoutMode = 'collage'"
            >
              拼贴画廊
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'story' }"
              @click="layoutMode = 'story'"
            >
              故事章节
            </button>
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': layoutMode === 'cluster' }"
              @click="layoutMode = 'cluster'"
            >
              行程聚类
            </button>
          </div>

          <button v-if="hasActiveFilter" type="button" class="tpw-link" @click="resetFilters">
            重置筛选
          </button>
        </div>

        <!-- 五期新增：故事摘要与批量操作条 -->
        <div v-if="filteredPhotos.length > 0" class="tpw-v5-bar" role="group" aria-label="相册摘要与批量操作">
          <span class="tpw-v5-summary">
            {{ storyChapters.length }} 个故事章节 · 图说完整度 {{ metadataSummary.captionRate }}%
            <template v-if="batchMode && selectedKeys.length > 0"> · 已选 {{ selectedKeys.length }} 张</template>
          </span>
          <div class="tpw-pill-group">
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': batchMode }"
              :aria-pressed="batchMode"
              @click="batchMode = !batchMode"
            >
              {{ batchMode ? '退出批量' : '批量选择' }}
            </button>
            <template v-if="batchMode">
              <button type="button" class="tpw-pill" @click="selectAllFiltered">全选 ({{ filteredPhotos.length }})</button>
              <button type="button" class="tpw-pill" :disabled="!selectedKeys.length" @click="clearBatchSelection">清空</button>
              <button type="button" class="tpw-pill" :disabled="!selectedKeys.length" @click="batchFavoriteSelected">批量星标</button>
              <input
                v-model="batchTagInput"
                type="text"
                class="tpw-batch-tag-input"
                placeholder="输入标签（空格分隔）"
                aria-label="批量添加标签"
                @keydown.enter.prevent="applyBatchTagToSelected"
              />
              <button
                type="button"
                class="tpw-pill"
                :class="{ 'is-active': compareOpen }"
                :disabled="selectedKeys.length < 2"
                :aria-pressed="compareOpen"
                @click="compareOpen = !compareOpen"
              >
                {{ compareOpen ? '收起对比' : `对比所选 (${Math.min(selectedKeys.length, 4)})` }}
              </button>
              <button
                type="button"
                class="tpw-pill"
                :disabled="!selectedKeys.length || !batchTagInput.trim()"
                @click="applyBatchTagToSelected"
              >
                批量加标签
              </button>
            </template>
            <button type="button" class="tpw-pill" @click="copyShareBundle">
              复制分享包
            </button>
            <button type="button" class="tpw-pill" @click="exportBatchManifestJson">
              导出清单 JSON
            </button>
          </div>
          <span class="sr-only" aria-live="polite">{{ copyNotice }}</span>
        </div>
      </div>

      <!-- 八期新增：多图并排对比面板 -->
      <section
        v-if="compareOpen && comparisonResult.photos.length >= 2"
        class="tpw-compare-panel glass-chip"
        role="region"
        aria-label="照片并排对比"
      >
        <header class="tpw-city-header">
          <div class="tpw-heading-row">
            <strong>照片并排对比 ({{ comparisonResult.photos.length }} 张)</strong>
            <span v-if="comparisonResult.dayGap !== null" class="tpw-badge">
              {{ comparisonResult.dayGap === 0 ? '同一天' : `相隔 ${comparisonResult.dayGap} 天` }}
            </span>
            <span class="tpw-badge">
              {{ comparisonResult.samePlace ? '同一足迹' : comparisonResult.sameCity ? '同城瞬间' : `${comparisonResult.cities.length} 座城市` }}
            </span>
            <span v-if="comparisonResult.sharedTags.length" class="tpw-badge">
              共同标签：{{ comparisonResult.sharedTags.slice(0, 3).map((t) => `#${t}`).join(' ') }}
            </span>
          </div>
          <button type="button" class="tpw-link" @click="compareOpen = false">关闭对比</button>
        </header>
        <div class="tpw-compare-grid">
          <article
            v-for="photo in comparisonResult.photos"
            :key="`cmp-${photo.placeId}-${photo.id}`"
            class="tpw-compare-card glass-chip"
          >
            <div class="tpw-img-wrap">
              <button
                type="button"
                class="tpw-img-btn"
                :aria-label="`放大查看 ${photo.placeName}`"
                @click="handlePhotoClick(photo)"
              >
                <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                <span class="tpw-city-chip">{{ photo.city }}</span>
              </button>
              <button
                type="button"
                class="tpw-fav-btn"
                :class="{ 'is-fav': isPhotoFavorited(photo) }"
                :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                @click.stop="handleToggleFavorite(photo)"
              >
                {{ isPhotoFavorited(photo) ? '★' : '☆' }}
              </button>
            </div>
            <div class="tpw-caption">
              <div class="tpw-meta-line">
                <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                  {{ photo.placeName }}
                </button>
                <time>{{ photo.visitedOn }}</time>
              </div>
              <p class="tpw-text">{{ photo.caption || photo.noteExcerpt || '无注释' }}</p>
              <div class="tpw-meta-line">
                <small class="tpw-author">{{ props.authorName(photo.author) }} · {{ TRAVEL_SEASON_LABELS[photo.season] }}</small>
                <small v-if="photo.tags.length" class="tpw-author">{{ photo.tags.slice(0, 2).map((t) => `#${t}`).join(' ') }}</small>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 已加载出照片时渲染画廊 -->
      <template v-if="filteredPhotos.length > 0">
        <!-- 城市分组视图 -->
        <div v-if="layoutMode === 'city'" class="tpw-city-groups">
          <section
            v-for="group in cityGroups"
            :key="group.city"
            class="tpw-city-section"
            :aria-label="`${group.city} 照片组`"
          >
            <header class="tpw-city-header">
              <strong>{{ group.city }}</strong>
              <span>{{ group.count }} 张照片 · 最近到访 {{ group.latestDate }}</span>
            </header>
            <div class="tpw-grid">
              <figure
                v-for="photo in group.photos"
                :key="`${photo.placeId}-${photo.id}`"
                class="tpw-item glass-chip"
              >
                <div class="tpw-img-wrap">
                  <button
                    type="button"
                    class="tpw-img-btn"
                    :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                    @click="handlePhotoClick(photo)"
                  >
                    <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                  </button>
                  <button
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': isPhotoFavorited(photo) }"
                    :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                    @click.stop="handleToggleFavorite(photo)"
                  >
                    {{ isPhotoFavorited(photo) ? '★' : '☆' }}
                  </button>
                </div>
                <figcaption class="tpw-caption">
                  <div class="tpw-meta-line">
                    <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                      {{ photo.placeName }}
                    </button>
                    <time>{{ photo.visitedOn }}</time>
                  </div>
                  <p v-if="photo.caption" class="tpw-text">{{ photo.caption }}</p>
                </figcaption>
              </figure>
            </div>
          </section>
        </div>

        <!-- 三期新增：时光胶片轴视图 -->
        <div v-else-if="layoutMode === 'timeline'" class="tpw-city-groups" aria-label="旅行照片时光胶片轴">
          <section
            v-for="node in timelineNodes"
            :key="node.periodKey"
            class="tpw-city-section"
            :aria-label="`${node.periodLabel} 照片集`"
          >
            <header class="tpw-city-header">
              <strong>{{ node.periodLabel }} · {{ TRAVEL_SEASON_LABELS[node.season] }}</strong>
              <span>{{ node.cities.join(' / ') }} · {{ node.count }} 张</span>
            </header>
            <div class="tpw-grid">
              <figure
                v-for="photo in node.photos"
                :key="`${photo.placeId}-${photo.id}`"
                class="tpw-item glass-chip"
              >
                <div class="tpw-img-wrap">
                  <button
                    type="button"
                    class="tpw-img-btn"
                    :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                    @click="handlePhotoClick(photo)"
                  >
                    <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                    <span class="tpw-city-chip">{{ photo.city }}</span>
                  </button>
                  <button
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': isPhotoFavorited(photo) }"
                    :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                    @click.stop="handleToggleFavorite(photo)"
                  >
                    {{ isPhotoFavorited(photo) ? '★' : '☆' }}
                  </button>
                </div>
                <figcaption class="tpw-caption">
                  <div class="tpw-meta-line">
                    <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                      {{ photo.placeName }}
                    </button>
                    <time>{{ photo.visitedOn }}</time>
                  </div>
                  <p v-if="photo.caption || photo.noteExcerpt" class="tpw-text">
                    {{ photo.caption || photo.noteExcerpt }}
                  </p>
                </figcaption>
              </figure>
            </div>
          </section>
        </div>

        <!-- 五期新增：故事章节视图 -->
        <div v-else-if="layoutMode === 'story'" class="tpw-story-chapters" aria-label="旅行故事章节">
          <article
            v-for="chapter in storyChapters"
            :key="chapter.id"
            class="tpw-chapter-card glass-chip"
          >
            <header class="tpw-chapter-header">
              <img :src="chapter.coverDataUrl" :alt="chapter.title" class="tpw-chapter-cover" loading="lazy" />
              <div class="tpw-chapter-meta">
                <strong>{{ chapter.title }}</strong>
                <p class="tpw-sub">{{ chapter.dateRange.start }} ~ {{ chapter.dateRange.end }} · {{ chapter.summary }}</p>
                <div v-if="chapter.tags.length" class="tpw-tags-row">
                  <span v-for="t in chapter.tags" :key="t" class="tpw-badge">#{{ t }}</span>
                </div>
              </div>
            </header>
            <div class="tpw-grid">
              <figure
                v-for="photo in chapter.photos"
                :key="`${photo.placeId}-${photo.id}`"
                class="tpw-item glass-chip"
              >
                <div class="tpw-img-wrap">
                  <button
                    type="button"
                    class="tpw-img-btn"
                    :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                    @click="batchMode ? toggleBatchSelect(photo) : handlePhotoClick(photo)"
                  >
                    <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                  </button>
                  <button
                    v-if="batchMode"
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': selectedKeySet.has(makePhotoUniqueKey(photo)) }"
                    :aria-label="selectedKeySet.has(makePhotoUniqueKey(photo)) ? '取消选中' : '选中照片'"
                    @click.stop="toggleBatchSelect(photo)"
                  >
                    {{ selectedKeySet.has(makePhotoUniqueKey(photo)) ? '✓' : '' }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': isPhotoFavorited(photo) }"
                    :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                    @click.stop="handleToggleFavorite(photo)"
                  >
                    {{ isPhotoFavorited(photo) ? '★' : '☆' }}
                  </button>
                </div>
                <figcaption class="tpw-caption">
                  <div class="tpw-meta-line">
                    <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                      {{ photo.placeName }}
                    </button>
                    <time>{{ photo.visitedOn }}</time>
                  </div>
                  <p v-if="photo.caption" class="tpw-text">{{ photo.caption }}</p>
                </figcaption>
              </figure>
            </div>
          </article>
        </div>

        <!-- 七期新增：行程聚类视图 -->
        <div v-else-if="layoutMode === 'cluster'" class="tpw-story-chapters" aria-label="行程聚类视图">
          <article
            v-for="cluster in photoClusters"
            :key="cluster.id"
            class="tpw-chapter-card glass-chip"
          >
            <header class="tpw-chapter-header">
              <img :src="cluster.coverDataUrl" :alt="cluster.city" class="tpw-chapter-cover" loading="lazy" />
              <div class="tpw-chapter-meta">
                <strong>{{ cluster.city }} · {{ cluster.photoCount }} 张瞬间</strong>
                <p class="tpw-sub">{{ cluster.startDate }} ~ {{ cluster.endDate }} · 涉及 {{ cluster.placeCount }} 处足迹</p>
                <div v-if="cluster.tags.length" class="tpw-tags-row">
                  <span v-for="t in cluster.tags" :key="t" class="tpw-badge">#{{ t }}</span>
                </div>
              </div>
            </header>
            <div class="tpw-grid">
              <figure
                v-for="photo in cluster.photos"
                :key="`${photo.placeId}-${photo.id}`"
                class="tpw-item glass-chip"
              >
                <div class="tpw-img-wrap">
                  <button
                    type="button"
                    class="tpw-img-btn"
                    :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                    @click="batchMode ? toggleBatchSelect(photo) : handlePhotoClick(photo)"
                  >
                    <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                  </button>
                  <button
                    v-if="batchMode"
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': selectedKeySet.has(makePhotoUniqueKey(photo)) }"
                    :aria-label="selectedKeySet.has(makePhotoUniqueKey(photo)) ? '取消选中' : '选中照片'"
                    @click.stop="toggleBatchSelect(photo)"
                  >
                    {{ selectedKeySet.has(makePhotoUniqueKey(photo)) ? '✓' : '' }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="tpw-fav-btn"
                    :class="{ 'is-fav': isPhotoFavorited(photo) }"
                    :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                    @click.stop="handleToggleFavorite(photo)"
                  >
                    {{ isPhotoFavorited(photo) ? '★' : '☆' }}
                  </button>
                </div>
                <figcaption class="tpw-caption">
                  <div class="tpw-meta-line">
                    <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                      {{ photo.placeName }}
                    </button>
                    <time>{{ photo.visitedOn }}</time>
                  </div>
                  <p v-if="photo.caption" class="tpw-text">{{ photo.caption }}</p>
                </figcaption>
              </figure>
            </div>
          </article>
        </div>

        <!-- 五期新增：拼贴画廊视图 -->
        <div v-else-if="layoutMode === 'collage'" class="tpw-collage-grid" aria-label="旅行照片拼贴画廊">
          <figure
            v-for="cell in collageCells"
            :key="`${cell.photo.placeId}-${cell.photo.id}`"
            class="tpw-item glass-chip"
            :class="`is-${cell.span}`"
          >
            <div class="tpw-img-wrap">
              <button
                type="button"
                class="tpw-img-btn"
                :aria-label="`查看 ${cell.photo.placeName} 的照片：${cell.photo.caption || '无注释'}`"
                @click="batchMode ? toggleBatchSelect(cell.photo) : handlePhotoClick(cell.photo)"
              >
                <img :src="cell.photo.dataUrl" :alt="cell.photo.caption || cell.photo.placeName" loading="lazy" />
                <span class="tpw-city-chip">{{ cell.photo.city }}</span>
              </button>
              <button
                v-if="batchMode"
                type="button"
                class="tpw-fav-btn"
                :class="{ 'is-fav': selectedKeySet.has(makePhotoUniqueKey(cell.photo)) }"
                :aria-label="selectedKeySet.has(makePhotoUniqueKey(cell.photo)) ? '取消选中' : '选中照片'"
                @click.stop="toggleBatchSelect(cell.photo)"
              >
                {{ selectedKeySet.has(makePhotoUniqueKey(cell.photo)) ? '✓' : '' }}
              </button>
              <button
                v-else
                type="button"
                class="tpw-fav-btn"
                :class="{ 'is-fav': isPhotoFavorited(cell.photo) }"
                :aria-label="isPhotoFavorited(cell.photo) ? '取消星标照片' : '星标珍藏照片'"
                @click.stop="handleToggleFavorite(cell.photo)"
              >
                {{ isPhotoFavorited(cell.photo) ? '★' : '☆' }}
              </button>
            </div>
            <figcaption class="tpw-caption">
              <div class="tpw-meta-line">
                <button type="button" class="tpw-place-tag" @click="handlePlaceClick(cell.photo.placeId)">
                  {{ cell.photo.placeName }}
                </button>
                <time>{{ cell.photo.visitedOn }}</time>
              </div>
              <p v-if="cell.photo.caption || cell.photo.noteExcerpt" class="tpw-text">
                {{ cell.photo.caption || cell.photo.noteExcerpt }}
              </p>
            </figcaption>
          </figure>
        </div>

        <!-- 网格 / 拍立得视图 -->
        <div
          v-else
          class="tpw-grid"
          :class="{ 'is-polaroid': layoutMode === 'polaroid' }"
        >
          <figure
            v-for="photo in filteredPhotos"
            :key="`${photo.placeId}-${photo.id}`"
            class="tpw-item glass-chip"
          >
            <div class="tpw-img-wrap">
              <button
                type="button"
                class="tpw-img-btn"
                :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                @click="batchMode ? toggleBatchSelect(photo) : handlePhotoClick(photo)"
              >
                <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                <span class="tpw-city-chip">{{ photo.city }}</span>
              </button>
              <button
                v-if="batchMode"
                type="button"
                class="tpw-fav-btn"
                :class="{ 'is-fav': selectedKeySet.has(makePhotoUniqueKey(photo)) }"
                :aria-label="selectedKeySet.has(makePhotoUniqueKey(photo)) ? '取消选中' : '选中照片'"
                @click.stop="toggleBatchSelect(photo)"
              >
                {{ selectedKeySet.has(makePhotoUniqueKey(photo)) ? '✓' : '' }}
              </button>
              <button
                v-else
                type="button"
                class="tpw-fav-btn"
                :class="{ 'is-fav': isPhotoFavorited(photo) }"
                :aria-label="isPhotoFavorited(photo) ? '取消星标照片' : '星标珍藏照片'"
                @click.stop="handleToggleFavorite(photo)"
              >
                {{ isPhotoFavorited(photo) ? '★' : '☆' }}
              </button>
            </div>
            <figcaption class="tpw-caption">
              <div class="tpw-meta-line">
                <button type="button" class="tpw-place-tag" @click="handlePlaceClick(photo.placeId)">
                  {{ photo.placeName }}
                </button>
                <time>{{ photo.visitedOn }}</time>
              </div>
              <p v-if="photo.caption || photo.noteExcerpt" class="tpw-text">
                {{ photo.caption || photo.noteExcerpt }}
              </p>
              <div class="tpw-meta-line">
                <small class="tpw-author">{{ props.authorName(photo.author) }} · {{ TRAVEL_SEASON_LABELS[photo.season] }}</small>
                <small v-if="photo.tags.length" class="tpw-author">#{{ photo.tags[0] }}</small>
              </div>
            </figcaption>
          </figure>
        </div>
      </template>

      <!-- 尚未加载详情或筛选为空时的占位卡片 -->
      <div v-else class="tpw-empty">
        <template v-if="allWallPhotos.length === 0 && placesWithPhotos.length > 0">
          <p>共有 {{ placesWithPhotos.length }} 处足迹包含 {{ stats.totalPhotos }} 张照片，点击下方按钮或站点即可展开照片墙。</p>
          <div class="tpw-placeholder-list">
            <button
              v-for="p in placesWithPhotos.slice(0, 8)"
              :key="p.id"
              type="button"
              class="tpw-placeholder-chip glass-chip"
              :disabled="disabled"
              @click="emit('selectPlace', p)"
            >
              <strong>{{ p.name }}</strong>
              <span>{{ p.city }} · {{ p.photo_count }} 张</span>
            </button>
          </div>
          <button
            type="button"
            class="tpw-action-btn is-primary"
            :disabled="disabled || loadingBatch || !token"
            @click="loadWallPhotos"
          >
            {{ loadingBatch ? '正在读取照片…' : '读取照片墙' }}
          </button>
        </template>
        <template v-else-if="hasActiveFilter">
          <div class="tpw-linkage-empty" role="status">
            <p v-if="cityFilter !== 'all'">
              已联动城市「<strong>{{ cityFilter }}</strong>」，当前暂无匹配照片。
            </p>
            <p v-else>当前筛选条件下没有匹配的照片。</p>
            <div class="tpw-linkage-actions">
              <button type="button" class="tpw-link" @click="resetFilters">清除筛选 / 查看全部照片</button>
              <button v-if="cityFilter !== 'all'" type="button" class="tpw-pill" @click="emit('switchToPlans')">
                切回行程时间线
              </button>
            </div>
          </div>
        </template>
        <template v-else>
          <p>还没有带照片的足迹记录，在足迹详情里上传照片后会呈现在这里。</p>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tpw-card { margin: 14px 0; padding: 16px; border-radius: 18px; }
.tpw-header, .tpw-pills-row, .tpw-meta-line, .tpw-city-header {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
}
.tpw-heading-row, .tpw-header-actions, .tpw-filters, .tpw-pill-group, .tpw-tags-row {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.tpw-icon { width: 18px; height: 18px; fill: none; stroke: var(--accent-pink, #f472b6); stroke-width: 1.8; }
.tpw-heading-row h3 { margin: 0; font-size: 1.02rem; color: var(--text-strong); }
.tpw-badge {
  font-size: 0.75rem; padding: 2px 9px; border-radius: 999px;
  background: rgba(236, 72, 153, 0.16); border: 1px solid rgba(236, 72, 153, 0.4); color: var(--text-strong);
}
.tpw-badge.is-fav { background: rgba(245, 158, 11, 0.18); border-color: rgba(245, 158, 11, 0.45); color: #fde68a; }
.tpw-sub { margin: 4px 0 0; font-size: 0.8rem; color: var(--text-dim); }
.tpw-action-btn {
  padding: 6px 13px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05); color: var(--text-strong); font-size: 0.8rem; cursor: pointer;
}
.tpw-action-btn.is-primary {
  background: linear-gradient(120deg, rgba(99, 102, 241, 0.36), rgba(236, 72, 153, 0.36));
  border-color: rgba(236, 72, 153, 0.52);
}
.tpw-body, .tpw-city-groups { margin-top: 14px; display: flex; flex-direction: column; gap: 14px; }
.tpw-collections { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 8px; }
.tpw-collection-card {
  display: flex; align-items: center; gap: 9px; padding: 7px 10px; border-radius: 12px;
  text-align: left; cursor: pointer; color: var(--text-normal);
}
.tpw-collection-card.is-active { border-color: rgba(236, 72, 153, 0.65); background: rgba(236, 72, 153, 0.14); }
.tpw-col-thumb { width: 40px; height: 40px; border-radius: 8px; object-fit: cover; flex-shrink: 0; }
.tpw-col-info { min-width: 0; display: grid; gap: 2px; font-size: 0.76rem; }
.tpw-col-info strong { color: var(--text-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpw-col-info span { color: var(--text-dim); font-size: 0.7rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpw-error {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 12px; border-radius: 10px; background: rgba(248, 113, 113, 0.14);
  border: 1px solid rgba(248, 113, 113, 0.35); color: var(--danger); font-size: 0.82rem;
}
.tpw-toolbar {
  display: flex; flex-direction: column; gap: 10px; padding: 12px;
  border-radius: 14px; background: rgba(2, 6, 23, 0.28); border: 1px solid rgba(255, 255, 255, 0.08);
}
.tpw-field { display: inline-flex; align-items: center; gap: 6px; font-size: 0.8rem; color: var(--text-dim); }
.tpw-field select, .tpw-field input {
  padding: 5px 10px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(13, 18, 42, 0.65); color: var(--text-strong); font-size: 0.8rem;
}
.tpw-search { flex: 1; min-width: 170px; }
.tpw-search input { width: 100%; }
.tpw-pill {
  padding: 4px 11px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.03); color: var(--text-normal); font-size: 0.76rem; cursor: pointer;
}
.tpw-pill.is-active { border-color: rgba(236, 72, 153, 0.65); background: rgba(236, 72, 153, 0.18); color: var(--text-strong); }
.tpw-link { background: transparent; border: none; color: var(--accent-soft); font-size: 0.8rem; cursor: pointer; text-decoration: underline; }
.tpw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; }
.tpw-grid.is-polaroid .tpw-item {
  padding: 10px 10px 14px; background: rgba(255, 255, 255, 0.06); border-radius: 14px;
  transition: transform 0.22s var(--ease-spring);
}
.tpw-grid.is-polaroid .tpw-item:nth-child(odd) { transform: rotate(-1deg); }
.tpw-grid.is-polaroid .tpw-item:nth-child(even) { transform: rotate(1deg); }
.tpw-grid.is-polaroid .tpw-item:hover { transform: translateY(-3px) rotate(0deg); }
.tpw-item { overflow: hidden; display: flex; flex-direction: column; }
.tpw-img-wrap { position: relative; }
.tpw-img-btn {
  position: relative; width: 100%; aspect-ratio: 4 / 3; border: none; padding: 0;
  background: rgba(2, 6, 23, 0.5); cursor: zoom-in; overflow: hidden; border-radius: 10px;
}
.tpw-img-btn img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.3s ease; }
.tpw-img-btn:hover img { transform: scale(1.04); }
.tpw-fav-btn {
  position: absolute; top: 8px; right: 8px; width: 26px; height: 26px; border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.22); background: rgba(8, 11, 24, 0.68);
  color: rgba(255, 255, 255, 0.78); font-size: 0.82rem; cursor: pointer; display: grid; place-items: center;
}
.tpw-fav-btn.is-fav { color: #fbbf24; border-color: rgba(251, 191, 36, 0.55); }
.tpw-city-chip {
  position: absolute; left: 8px; bottom: 8px; padding: 2px 8px; border-radius: 999px;
  background: rgba(8, 11, 24, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); font-size: 0.72rem; color: #fff;
}
.tpw-caption { padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 4px; }
.tpw-place-tag {
  background: transparent; border: none; padding: 0; color: var(--text-strong);
  font-weight: 600; font-size: 0.84rem; text-align: left; cursor: pointer;
}
.tpw-place-tag:hover { color: var(--accent-pink); }
.tpw-meta-line time, .tpw-author, .tpw-city-header span { font-size: 0.72rem; color: var(--text-dim); }
.tpw-text {
  margin: 0; font-size: 0.78rem; color: var(--text-normal);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.tpw-city-header { margin-bottom: 8px; padding-bottom: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.1); }
.tpw-empty {
  padding: 18px; border-radius: 14px; border: 1px dashed rgba(255, 255, 255, 0.16);
  text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px;
  font-size: 0.84rem; color: var(--text-dim);
}
.tpw-placeholder-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.tpw-placeholder-chip { padding: 6px 12px; display: inline-flex; align-items: center; gap: 8px; font-size: 0.78rem; cursor: pointer; }
.tpw-placeholder-chip span { color: var(--text-dim); }
.tpw-story-player {
  display: grid; grid-template-columns: minmax(140px, 220px) 1fr; gap: 12px;
  padding: 12px; border-radius: 14px; align-items: center;
}
.tpw-story-img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 10px; cursor: zoom-in; }
.tpw-story-meta { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.tpw-journey-strip {
  margin: 0; padding: 6px 10px; border-radius: 10px; font-size: 0.76rem; color: var(--text-dim);
  background: rgba(255, 255, 255, 0.03); display: flex; flex-wrap: wrap; gap: 6px;
}
.tpw-card :is(button, select, input, [tabindex]):focus-visible {
  outline: 2px solid var(--accent-pink, #f472b6); outline-offset: 2px;
}
.tpw-v5-bar {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
  padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.tpw-v5-summary { font-size: 0.76rem; color: var(--text-dim); }
.tpw-story-chapters { display: flex; flex-direction: column; gap: 14px; }
.tpw-chapter-card { padding: 12px; border-radius: 14px; display: flex; flex-direction: column; gap: 10px; }
.tpw-chapter-header { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.tpw-chapter-cover { width: 64px; height: 64px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
.tpw-chapter-meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.tpw-chapter-meta strong { color: var(--text-strong); font-size: 0.92rem; }
.tpw-collage-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); grid-auto-flow: dense; gap: 12px;
}
.tpw-collage-grid .tpw-item.is-hero { grid-column: span 2; grid-row: span 2; }
.tpw-collage-grid .tpw-item.is-wide { grid-column: span 2; }
.tpw-collage-grid .tpw-item.is-tall { grid-row: span 2; }
@media (max-width: 640px) {
  .tpw-collage-grid .tpw-item.is-hero,
  .tpw-collage-grid .tpw-item.is-wide { grid-column: span 1; }
}
.tpw-story-fade-enter-active, .tpw-story-fade-leave-active { transition: opacity 0.22s ease, transform 0.22s ease; }
.tpw-story-fade-enter-from { opacity: 0; transform: translateX(8px); }
.tpw-story-fade-leave-to { opacity: 0; transform: translateX(-8px); }
.tpw-batch-tag-input {
  padding: 4px 9px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(13, 18, 42, 0.65); color: var(--text-strong); font-size: 0.76rem; width: 135px;
}
.tpw-compare-panel { padding: 12px; border-radius: 14px; display: flex; flex-direction: column; gap: 10px; }
.tpw-compare-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.tpw-compare-card { overflow: hidden; display: flex; flex-direction: column; border-radius: 12px; }
.tpw-v9-slideshow-bar {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 12px;
}
.tpw-v9-slideshow-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tpw-v9-slideshow-progress { display: flex; align-items: center; gap: 8px; min-width: 140px; }
.tpw-v9-progress-track {
  width: 84px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden;
}
.tpw-v9-progress-fill {
  height: 100%; border-radius: 999px; background: linear-gradient(90deg, #6366f1, #ec4899); transition: width 0.25s ease;
}
.tpw-v10-highlight-bar {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 12px;
}
.tpw-v14-calendar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.tpw-v14-month-cell {
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.65);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
  cursor: pointer;
  transition: transform 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}
.tpw-v14-month-cell:disabled {
  opacity: 0.4;
  cursor: default;
}
.tpw-v14-month-cell.level-1 {
  background: rgba(99, 102, 241, 0.22);
  border-color: rgba(99, 102, 241, 0.35);
  color: #e0e7ff;
}
.tpw-v14-month-cell.level-2 {
  background: rgba(168, 85, 247, 0.32);
  border-color: rgba(168, 85, 247, 0.5);
  color: #f3e8ff;
}
.tpw-v14-month-cell.level-3 {
  background: rgba(236, 72, 153, 0.4);
  border-color: rgba(236, 72, 153, 0.65);
  color: #fce7f3;
}
.tpw-v14-month-cell:not(:disabled):hover {
  transform: translateY(-1px);
}
.tpw-view-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  font-size: 12px;
  margin-bottom: 10px;
}
.tpw-view-summary-info,
.tpw-view-density {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.tpw-card.is-compact .tpw-grid {
  grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  gap: 8px;
}
.tpw-album-stamps {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  font-size: 12px;
  margin-bottom: 10px;
}
.tpw-stamps-list,
.tpw-couple-balance {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.tpw-stamps-label {
  font-weight: 600;
  opacity: 0.78;
}
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); border: 0; }
</style>
