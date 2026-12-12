<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getPlace, type Place, type PlaceSummary } from '@/lib/couple-travel'
import {
  extractTravelWallPhotos,
  filterTravelWallPhotos,
  groupWallPhotosByCity,
  summarizeTravelPhotoWall,
  type TravelWallPhotoItem,
} from '@/lib/travel-photo-wall'

const props = withDefaults(defineProps<{
  places: PlaceSummary[]
  loadedPlaces?: Place[]
  selectedPlace?: Place | null
  token: string
  disabled?: boolean
  authorName?: (author: string) => string
}>(), {
  loadedPlaces: () => [],
  selectedPlace: null,
  disabled: false,
  authorName: (who: string) => (who === 'lixq' ? 'Lixq' : 'Tangwz'),
})

const emit = defineEmits<{
  selectPlace: [place: PlaceSummary]
  openLightbox: [payload: { images: string[]; index: number }]
}>()

const BATCH_SIZE = 12
const expanded = ref(true)
const cacheMap = ref<Record<number, Place>>({})
const loadingBatch = ref(false)
const loadError = ref('')

const yearFilter = ref('all')
const cityFilter = ref('all')
const authorFilter = ref<'all' | 'tangwz' | 'lixq'>('all')
const searchQuery = ref('')
const sortMode = ref<'newest' | 'oldest' | 'city'>('newest')
const layoutMode = ref<'grid' | 'polaroid' | 'city'>('grid')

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

const allWallPhotos = computed<TravelWallPhotoItem[]>(() =>
  extractTravelWallPhotos(cachedPlacesList.value),
)

const stats = computed(() =>
  summarizeTravelPhotoWall(allWallPhotos.value, props.places),
)

const filteredPhotos = computed<TravelWallPhotoItem[]>(() =>
  filterTravelWallPhotos(allWallPhotos.value, {
    year: yearFilter.value,
    city: cityFilter.value,
    author: authorFilter.value,
    query: searchQuery.value,
    sort: sortMode.value,
  }),
)

const cityGroups = computed(() =>
  groupWallPhotosByCity(filteredPhotos.value),
)

const hasActiveFilter = computed(
  () =>
    yearFilter.value !== 'all' ||
    cityFilter.value !== 'all' ||
    authorFilter.value !== 'all' ||
    Boolean(searchQuery.value.trim()),
)

function resetFilters(): void {
  yearFilter.value = 'all'
  cityFilter.value = 'all'
  authorFilter.value = 'all'
  searchQuery.value = ''
  sortMode.value = 'newest'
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
  batchController?.abort()
})
</script>

<template>
  <section
    v-if="places.length > 0 || allWallPhotos.length > 0"
    class="tpw-card glass"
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
        </div>
        <p class="tpw-sub">
          共 {{ stats.placesWithPhotos }} 处带图足迹 · {{ stats.totalCities }} 座城市 ·
          {{ props.authorName('tangwz') }} {{ stats.byAuthor.tangwz }} 张 / {{ props.authorName('lixq') }} {{ stats.byAuthor.lixq }} 张
        </p>
      </div>

      <div class="tpw-header-actions">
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

    <div v-if="expanded" class="tpw-body">
      <p v-if="loadError" class="tpw-error" role="alert">
        <span>{{ loadError }}</span>
        <button type="button" class="tpw-link" :disabled="loadingBatch" @click="loadWallPhotos">重试</button>
      </p>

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
            </select>
          </label>

          <label class="tpw-field tpw-search">
            <span class="sr-only">搜索照片</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="搜索地点、城市或注释…"
              aria-label="搜索照片"
            />
          </label>
        </div>

        <div class="tpw-pills-row">
          <div class="tpw-pill-group" role="group" aria-label="按记录人筛选">
            <button
              type="button"
              class="tpw-pill"
              :class="{ 'is-active': authorFilter === 'all' }"
              @click="authorFilter = 'all'"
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
          </div>

          <button v-if="hasActiveFilter" type="button" class="tpw-link" @click="resetFilters">
            重置筛选
          </button>
        </div>
      </div>

      <!-- 已加载出照片时渲染画廊 -->
      <template v-if="filteredPhotos.length > 0">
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
                <button
                  type="button"
                  class="tpw-img-btn"
                  :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
                  @click="handlePhotoClick(photo)"
                >
                  <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
                </button>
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
            <button
              type="button"
              class="tpw-img-btn"
              :aria-label="`查看 ${photo.placeName} 的照片：${photo.caption || '无注释'}`"
              @click="handlePhotoClick(photo)"
            >
              <img :src="photo.dataUrl" :alt="photo.caption || photo.placeName" loading="lazy" />
              <span class="tpw-city-chip">{{ photo.city }}</span>
            </button>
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
              <small class="tpw-author">{{ props.authorName(photo.author) }}</small>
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
          <p>当前筛选条件下没有匹配的照片。</p>
          <button type="button" class="tpw-link" @click="resetFilters">查看全部照片</button>
        </template>
        <template v-else>
          <p>还没有带照片的足迹记录，在足迹详情里上传照片后会呈现在这里。</p>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tpw-card {
  margin: 14px 0;
  padding: 16px;
  border-radius: 18px;
}

.tpw-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.tpw-heading-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tpw-icon {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: var(--accent-pink, #f472b6);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.tpw-heading-row h3 {
  margin: 0;
  font-size: 1.02rem;
  color: var(--text-strong);
}

.tpw-badge {
  font-size: 0.76rem;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(236, 72, 153, 0.16);
  border: 1px solid rgba(236, 72, 153, 0.4);
  color: var(--text-strong);
}

.tpw-sub {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--text-dim);
}

.tpw-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tpw-action-btn {
  padding: 6px 13px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-strong);
  font-size: 0.8rem;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}

.tpw-action-btn.is-primary {
  background: linear-gradient(120deg, rgba(99, 102, 241, 0.36), rgba(236, 72, 153, 0.36));
  border-color: rgba(236, 72, 153, 0.52);
}

.tpw-action-btn:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.34);
}

.tpw-body {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tpw-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(248, 113, 113, 0.14);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: var(--danger);
  font-size: 0.82rem;
}

.tpw-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.tpw-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.tpw-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  color: var(--text-dim);
}

.tpw-field select,
.tpw-field input {
  padding: 5px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(13, 18, 42, 0.65);
  color: var(--text-strong);
  font-size: 0.8rem;
}

.tpw-search {
  flex: 1;
  min-width: 170px;
}

.tpw-search input {
  width: 100%;
}

.tpw-pills-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.tpw-pill-group {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tpw-pill {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-normal);
  font-size: 0.76rem;
  cursor: pointer;
}

.tpw-pill.is-active {
  border-color: rgba(236, 72, 153, 0.65);
  background: rgba(236, 72, 153, 0.18);
  color: var(--text-strong);
}

.tpw-link {
  background: transparent;
  border: none;
  color: var(--accent-soft);
  font-size: 0.8rem;
  cursor: pointer;
  text-decoration: underline;
}

.tpw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 12px;
}

.tpw-grid.is-polaroid .tpw-item {
  padding: 10px 10px 14px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  transition: transform 0.22s var(--ease-spring);
}

.tpw-grid.is-polaroid .tpw-item:nth-child(odd) {
  transform: rotate(-1deg);
}

.tpw-grid.is-polaroid .tpw-item:nth-child(even) {
  transform: rotate(1deg);
}

.tpw-grid.is-polaroid .tpw-item:hover {
  transform: translateY(-3px) rotate(0deg);
}

.tpw-item {
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.tpw-img-btn {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border: none;
  padding: 0;
  background: rgba(2, 6, 23, 0.5);
  cursor: zoom-in;
  overflow: hidden;
  border-radius: 10px;
}

.tpw-img-btn img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.3s ease;
}

.tpw-img-btn:hover img {
  transform: scale(1.04);
}

.tpw-city-chip {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(8, 11, 24, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.18);
  font-size: 0.72rem;
  color: #fff;
}

.tpw-caption {
  padding: 9px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tpw-meta-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.tpw-place-tag {
  background: transparent;
  border: none;
  padding: 0;
  color: var(--text-strong);
  font-weight: 600;
  font-size: 0.84rem;
  text-align: left;
  cursor: pointer;
}

.tpw-place-tag:hover {
  color: var(--accent-pink);
}

.tpw-meta-line time {
  font-size: 0.72rem;
  color: var(--text-dim);
}

.tpw-text {
  margin: 0;
  font-size: 0.78rem;
  color: var(--text-normal);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tpw-author {
  font-size: 0.7rem;
  color: var(--text-dim);
}

.tpw-city-groups {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tpw-city-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.tpw-city-header span {
  font-size: 0.76rem;
  color: var(--text-dim);
}

.tpw-empty {
  padding: 18px;
  border-radius: 14px;
  border: 1px dashed rgba(255, 255, 255, 0.16);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  font-size: 0.84rem;
  color: var(--text-dim);
}

.tpw-placeholder-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.tpw-placeholder-chip {
  padding: 6px 12px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.78rem;
  cursor: pointer;
}

.tpw-placeholder-chip span {
  color: var(--text-dim);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .tpw-grid {
    grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  }
}
</style>
