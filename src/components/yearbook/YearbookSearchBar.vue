<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { safeStorage } from '@/utils'
import {
  DEFAULT_YEARBOOK_SEARCH_PRESETS,
  extractYearbookActiveFilters,
  parseYearbookSearchQuery,
  rankYearbookSavedSearches,
  recordYearbookSearchHistory,
  removeYearbookFilterToken,
  removeYearbookSavedSearch,
  suggestYearbookSearchRecovery,
  toggleYearbookSavedSearchPin,
  upsertYearbookSavedSearch,
  yearbookSeasonLabels,
  yearbookSourceLabels,
  type YearbookSavedSearch,
  type YearbookSeason,
  type YearbookSortMode,
  type YearbookSource,
} from '@/lib/yearbook-search'

const SAVED_SEARCHES_KEY = 'tangwz:yb-saved-searches-v3'
const SEARCH_HISTORY_KEY = 'tangwz:yb-search-history-v3'

const props = withDefaults(
  defineProps<{
    modelValue: string
    sortMode?: YearbookSortMode
    totalCount: number
    matchedCount: number
    suggestions?: {
      tags: string[]
      authors: string[]
      months: string[]
    }
  }>(),
  {
    sortMode: 'date-desc',
    suggestions: () => ({ tags: [], authors: [], months: [] }),
  },
)

const emit = defineEmits<{
  'update:modelValue': [val: string]
  'update:sortMode': [val: YearbookSortMode]
}>()

const searchSummary = computed(() => {
  const hasQuery = props.modelValue.trim().length > 0
  const hitRate =
    props.totalCount > 0 ? Math.round((props.matchedCount / props.totalCount) * 100) : 0
  const sortLabel =
    props.sortMode === 'date-asc'
      ? '最早优先'
      : props.sortMode === 'photos-desc'
        ? '照片最多'
        : props.sortMode === 'relevance'
          ? '相关度'
          : '最新优先'
  return {
    hasQuery,
    hitRate,
    sortLabel,
  }
})

const showSyntaxHelp = ref(false)
const showPresetsPanel = ref(false)
const customPresetLabel = ref('')
const savedSearches = ref<YearbookSavedSearch[]>([])
const searchHistory = ref<string[]>([])

const sortOptions: ReadonlyArray<{ key: YearbookSortMode; label: string }> = [
  { key: 'date-desc', label: '最新优先' },
  { key: 'date-asc', label: '最早优先' },
  { key: 'relevance', label: '相关度' },
  { key: 'photos-desc', label: '照片最多' },
]

const seasonQuickOptions: ReadonlyArray<{ season: YearbookSeason; label: string; token: string }> = [
  { season: 'spring', label: '🌸 春季', token: 'season:spring' },
  { season: 'summer', label: '☀️ 夏季', token: 'season:summer' },
  { season: 'autumn', label: '🍁 秋季', token: 'season:autumn' },
  { season: 'winter', label: '❄️ 冬季', token: 'season:winter' },
]

onMounted(() => {
  try {
    const rawSaved = safeStorage.get(SAVED_SEARCHES_KEY)
    if (rawSaved) {
      const parsedSaved = JSON.parse(rawSaved)
      if (Array.isArray(parsedSaved)) {
        savedSearches.value = parsedSaved.filter(
          (entry) => entry && typeof entry.id === 'string' && typeof entry.query === 'string',
        )
      }
    }
  } catch {
    savedSearches.value = []
  }

  try {
    const rawHist = safeStorage.get(SEARCH_HISTORY_KEY)
    if (rawHist) {
      const parsedHist = JSON.parse(rawHist)
      if (Array.isArray(parsedHist)) {
        searchHistory.value = parsedHist.filter((item) => typeof item === 'string' && item.trim())
      }
    }
  } catch {
    searchHistory.value = []
  }
})

function persistSavedSearches(next: YearbookSavedSearch[]): void {
  savedSearches.value = next
  safeStorage.set(SAVED_SEARCHES_KEY, JSON.stringify(next))
}

function persistSearchHistory(next: string[]): void {
  searchHistory.value = next
  safeStorage.set(SEARCH_HISTORY_KEY, JSON.stringify(next))
}

function pushToHistory(q: string): void {
  const clean = q.trim()
  if (!clean) return
  persistSearchHistory(recordYearbookSearchHistory(searchHistory.value, clean, 8))
}

const parsed = computed(() => parseYearbookSearchQuery(props.modelValue))
const hasQuery = computed(() => props.modelValue.trim().length > 0)
const matchRatePct = computed(() => {
  if (!props.totalCount) return 0
  return Math.min(100, Math.round((props.matchedCount / props.totalCount) * 100))
})
const activeFilterChips = computed(() =>
  hasQuery.value ? extractYearbookActiveFilters(props.modelValue) : [],
)
const recoverySuggestions = computed(() =>
  hasQuery.value && props.matchedCount === 0
    ? suggestYearbookSearchRecovery(props.modelValue)
    : [],
)

function removeFilterChip(rawToken: string): void {
  emit('update:modelValue', removeYearbookFilterToken(props.modelValue, rawToken))
}

const allPresets = computed<YearbookSavedSearch[]>(() => {
  const custom = savedSearches.value
  const customIds = new Set(custom.map((c) => c.id))
  const defaults = DEFAULT_YEARBOOK_SEARCH_PRESETS.filter((d) => !customIds.has(d.id))
  return rankYearbookSavedSearches([...custom, ...defaults], searchHistory.value)
})

const pinnedPresets = computed<YearbookSavedSearch[]>(() =>
  savedSearches.value.filter((s) => s.pinned),
)

function updateQuery(next: string, recordHist = false): void {
  emit('update:modelValue', next)
  if (recordHist && next.trim()) {
    pushToHistory(next)
  }
}

function handleInput(event: Event): void {
  updateQuery((event.target as HTMLInputElement).value)
}

function handleInputCommit(): void {
  if (props.modelValue.trim()) {
    pushToHistory(props.modelValue)
  }
}

function clearQuery(): void {
  updateQuery('')
}

function selectSort(mode: YearbookSortMode): void {
  emit('update:sortMode', mode)
}

function applyPreset(preset: YearbookSavedSearch): void {
  updateQuery(preset.query, true)
  if (preset.sortMode) {
    selectSort(preset.sortMode)
  }
}

function saveCurrentAsPreset(): void {
  const q = props.modelValue.trim()
  if (!q) return
  const label = customPresetLabel.value.trim() || `⭐ ${q.slice(0, 18)}`
  const next = upsertYearbookSavedSearch(savedSearches.value, {
    label,
    query: q,
    sortMode: props.sortMode ?? 'date-desc',
    pinned: true,
  })
  persistSavedSearches(next)
  customPresetLabel.value = ''
  pushToHistory(q)
}

function deleteSavedPreset(id: string): void {
  persistSavedSearches(removeYearbookSavedSearch(savedSearches.value, id))
}

function togglePresetPin(id: string): void {
  persistSavedSearches(toggleYearbookSavedSearchPin(savedSearches.value, id))
}

function clearSearchHistory(): void {
  persistSearchHistory([])
}

function isTokenActive(token: string): boolean {
  const lower = token.toLowerCase()
  const p = parsed.value
  if (lower === 'has:photo' || lower === 'has:photos') {
    return p.hasPhotos === true && p.minPhotos === undefined
  }
  if (lower.startsWith('photos:') || lower.startsWith('minphotos:')) {
    const num = Number(lower.split(':')[1]?.replace(/^(?:>=|>|=)/, '') ?? '')
    return p.minPhotos === num
  }
  if (lower.startsWith('season:')) {
    const val = lower.slice(7) as YearbookSeason
    return p.season === val
  }
  if (lower.startsWith('from:') || lower.startsWith('after:') || lower.startsWith('since:')) {
    const val = lower.split(':')[1] ?? ''
    return p.dateFrom === val
  }
  if (lower.startsWith('to:') || lower.startsWith('before:') || lower.startsWith('until:')) {
    const val = lower.split(':')[1] ?? ''
    return p.dateTo === val
  }
  if (lower.startsWith('-#') || lower.startsWith('!#')) {
    return p.excludedTags.includes(lower.slice(2))
  }
  if (lower.startsWith('-tag:') || lower.startsWith('!tag:')) {
    return p.excludedTags.includes(lower.slice(5))
  }
  if ((lower.startsWith('-') || lower.startsWith('!')) && lower.length > 1) {
    return p.excludedKeywords.includes(lower.slice(1))
  }
  if (lower.startsWith('#')) {
    const tag = lower.slice(1)
    return p.tags.includes(tag)
  }
  if (lower.startsWith('tag:')) {
    const tag = lower.slice(4)
    return p.tags.includes(tag)
  }
  if (lower.startsWith('author:') || lower.startsWith('by:')) {
    const val = lower.split(':')[1] ?? ''
    return p.author === val
  }
  if (lower.startsWith('source:')) {
    const val = lower.slice(7) as YearbookSource
    return p.source === val
  }
  if (lower.startsWith('month:')) {
    const rawM = lower.slice(6).replace(/月$/, '')
    const norm = rawM.padStart(2, '0')
    return p.month === norm
  }
  return p.keywords.includes(lower)
}

function toggleSyntaxToken(token: string): void {
  if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
    const inner = token.slice(1, -1).toLowerCase()
    const next = props.modelValue
      .replace(/"([^"]+)"|'([^']+)'/g, (full, dq: string | undefined, sq: string | undefined) => {
        const phrase = (dq ?? sq ?? '').trim().toLowerCase()
        return phrase === inner ? ' ' : full
      })
      .replace(/\s+/g, ' ')
      .trim()
    updateQuery(next, true)
    return
  }

  const rawTokens = props.modelValue.trim().split(/\s+/).filter(Boolean)
  const lowerToken = token.toLowerCase()

  const isSameCategory = (existing: string): boolean => {
    const ex = existing.toLowerCase()
    if (ex === lowerToken) return true
    if (
      (lowerToken === 'has:photo' || lowerToken === 'has:photos') &&
      (ex === 'has:photo' || ex === 'has:photos')
    ) {
      return true
    }
    if (
      (lowerToken.startsWith('photos:') || lowerToken.startsWith('minphotos:')) &&
      (ex.startsWith('photos:') || ex.startsWith('minphotos:'))
    ) {
      return true
    }
    if (lowerToken.startsWith('season:') && ex.startsWith('season:')) return true
    if (
      (lowerToken.startsWith('from:') || lowerToken.startsWith('after:') || lowerToken.startsWith('since:')) &&
      (ex.startsWith('from:') || ex.startsWith('after:') || ex.startsWith('since:'))
    ) {
      return true
    }
    if (
      (lowerToken.startsWith('to:') || lowerToken.startsWith('before:') || lowerToken.startsWith('until:')) &&
      (ex.startsWith('to:') || ex.startsWith('before:') || ex.startsWith('until:'))
    ) {
      return true
    }
    if (lowerToken.startsWith('-#') && (ex === `-tag:${lowerToken.slice(2)}` || ex === `!#${lowerToken.slice(2)}`)) {
      return true
    }
    if (lowerToken.startsWith('#') && ex === `tag:${lowerToken.slice(1)}`) return true
    if (lowerToken.startsWith('tag:') && ex === `#${lowerToken.slice(4)}`) return true
    if (
      (lowerToken.startsWith('author:') || lowerToken.startsWith('by:')) &&
      (ex.startsWith('author:') || ex.startsWith('by:'))
    ) {
      return true
    }
    if (lowerToken.startsWith('source:') && ex.startsWith('source:')) return true
    if (lowerToken.startsWith('month:') && ex.startsWith('month:')) return true
    return false
  }

  const active = isTokenActive(token)
  if (active) {
    const nextTokens = rawTokens.filter((t) => !isSameCategory(t))
    updateQuery(nextTokens.join(' '), true)
  } else {
    const filtered = rawTokens.filter((t) => {
      const ex = t.toLowerCase()
      if (lowerToken.startsWith('author:') || lowerToken.startsWith('by:')) {
        return !ex.startsWith('author:') && !ex.startsWith('by:')
      }
      if (lowerToken.startsWith('source:')) {
        return !ex.startsWith('source:')
      }
      if (lowerToken.startsWith('month:')) {
        return !ex.startsWith('month:')
      }
      if (lowerToken.startsWith('season:')) {
        return !ex.startsWith('season:')
      }
      if (lowerToken.startsWith('photos:') || lowerToken.startsWith('minphotos:')) {
        return !ex.startsWith('photos:') && !ex.startsWith('minphotos:')
      }
      if (lowerToken.startsWith('from:') || lowerToken.startsWith('after:') || lowerToken.startsWith('since:')) {
        return !ex.startsWith('from:') && !ex.startsWith('after:') && !ex.startsWith('since:')
      }
      if (lowerToken.startsWith('to:') || lowerToken.startsWith('before:') || lowerToken.startsWith('until:')) {
        return !ex.startsWith('to:') && !ex.startsWith('before:') && !ex.startsWith('until:')
      }
      return true
    })
    filtered.push(token)
    updateQuery(filtered.join(' '), true)
  }
}

const activeFilterPills = computed(() => {
  const p = parsed.value
  const pills: Array<{ key: string; label: string; token: string }> = []
  if (p.minPhotos !== undefined) {
    pills.push({
      key: `photos:${p.minPhotos}`,
      label: `照片 ≥ ${p.minPhotos} 张`,
      token: `photos:>=${p.minPhotos}`,
    })
  } else if (p.hasPhotos) {
    pills.push({ key: 'photo', label: '含照片', token: 'has:photo' })
  }
  if (p.season) {
    pills.push({
      key: `season:${p.season}`,
      label: `季节: ${yearbookSeasonLabels[p.season] ?? p.season}`,
      token: `season:${p.season}`,
    })
  }
  if (p.dateFrom) {
    pills.push({
      key: `from:${p.dateFrom}`,
      label: `起: ${p.dateFrom}`,
      token: `from:${p.dateFrom}`,
    })
  }
  if (p.dateTo) {
    pills.push({
      key: `to:${p.dateTo}`,
      label: `止: ${p.dateTo}`,
      token: `to:${p.dateTo}`,
    })
  }
  if (p.author) {
    pills.push({ key: `author:${p.author}`, label: `作者: ${p.author}`, token: `author:${p.author}` })
  }
  if (p.source) {
    pills.push({
      key: `source:${p.source}`,
      label: `来源: ${yearbookSourceLabels[p.source] ?? p.source}`,
      token: `source:${p.source}`,
    })
  }
  if (p.month) {
    pills.push({
      key: `month:${p.month}`,
      label: `${Number(p.month)}月`,
      token: `month:${p.month}`,
    })
  }
  for (const phrase of p.exactPhrases) {
    pills.push({ key: `phrase:${phrase}`, label: `精确: "${phrase}"`, token: `"${phrase}"` })
  }
  for (const tag of p.tags) {
    pills.push({ key: `tag:${tag}`, label: `#${tag}`, token: `#${tag}` })
  }
  for (const exTag of p.excludedTags) {
    pills.push({ key: `ex-tag:${exTag}`, label: `排除 #${exTag}`, token: `-#${exTag}` })
  }
  for (const exKw of p.excludedKeywords) {
    pills.push({ key: `ex-kw:${exKw}`, label: `排除 "${exKw}"`, token: `-${exKw}` })
  }
  return pills
})
</script>

<template>
  <section class="yb-search-bar glass" aria-label="年鉴高级搜索与排序">
    <div v-if="totalCount > 0" class="yb-sb-meta" aria-label="年鉴搜索命中概览">
      <span>命中 {{ matchedCount }}/{{ totalCount }} · {{ searchSummary.hitRate }}% · {{ searchSummary.sortLabel }}</span>
    </div>
    <div class="yb-sb-main">
      <div class="yb-sb-input-wrap">
        <svg class="yb-sb-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          :value="modelValue"
          type="search"
          class="yb-sb-input"
          placeholder="搜索标题、#标签、-排除词，或输入 season:spring photos:>=3 from:2026-05…"
          aria-label="搜索年鉴记录"
          @input="handleInput"
          @change="handleInputCommit"
        />
        <span
          class="yb-sb-count"
          :class="{ 'is-empty': hasQuery && matchedCount === 0 }"
          role="status"
          aria-live="polite"
        >
          <template v-if="hasQuery">
            匹配 {{ matchedCount }} / {{ totalCount }} 条（{{ matchRatePct }}%）
          </template>
          <template v-else>共 {{ totalCount }} 条</template>
        </span>
        <button
          type="button"
          class="yb-sb-clear"
          :class="{ 'is-active': modelValue.toLowerCase().includes('has:photo') }"
          :aria-pressed="modelValue.toLowerCase().includes('has:photo')"
          title="快速筛选仅含照片的年鉴记录"
          @click="toggleSyntaxToken('has:photo')"
        >
          仅看含图
        </button>
        <button
          type="button"
          class="yb-sb-clear"
          :class="{ 'is-active': sortMode === 'date-asc' }"
          :aria-pressed="sortMode === 'date-asc'"
          title="切换年鉴时间线正序/倒序"
          @click="emit('update:sortMode', sortMode === 'date-asc' ? 'date-desc' : 'date-asc')"
        >
          {{ sortMode === 'date-asc' ? '时间线：正序' : '时间线：倒序' }}
        </button>
        <span class="yb-sb-count" title="当前排序方式">
          排序：{{ searchSummary.sortLabel }}
        </span>
        <span v-if="activeFilterChips.length > 0" class="yb-sb-count" title="已启用筛选条件数">
          已选 {{ activeFilterChips.length }} 项筛选
        </span>
        <span v-if="savedSearches.length > 0" class="yb-sb-count" title="已保存的检索条件">
          已存 {{ savedSearches.length }} 条
        </span>
        <span v-if="searchHistory.length > 0" class="yb-sb-count" title="最近搜索历史条数">
          历史 {{ searchHistory.length }} 条
        </span>
        <span v-if="hasQuery && matchedCount > 0 && matchedCount < totalCount" class="yb-sb-count" title="当前筛选之外的条目数">
          未匹配 {{ totalCount - matchedCount }} 条
        </span>
        <span v-if="hasQuery && matchedCount === 0" class="yb-sb-count" title="当前搜索无匹配">
          无匹配结果
        </span>
        <button
          type="button"
          class="yb-sb-clear"
          :class="{ 'is-active': isTokenActive('has:photo') }"
          :aria-pressed="isTokenActive('has:photo')"
          title="快速筛选包含照片的回忆"
          @click="toggleSyntaxToken('has:photo')"
        >
          📷 含图
        </button>
        <button
          v-if="hasQuery"
          type="button"
          class="yb-sb-clear"
          aria-label="清空搜索"
          @click="clearQuery"
        >
          清空
        </button>

      <div v-if="activeFilterChips.length > 0" class="yb-sb-active-chips" aria-label="当前筛选条件">
        <button
          v-for="chip in activeFilterChips"
          :key="chip.id"
          type="button"
          class="yb-sb-chip yb-sb-active-chip"
          :title="`移除 ${chip.label}`"
          @click="removeFilterChip(chip.rawToken)"
        >
          <span>{{ chip.label }}</span>
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <div v-if="recoverySuggestions.length > 0" class="yb-sb-recovery" role="status">
        <span class="yb-sb-recovery-label">未找到匹配，试试：</span>
        <button
          v-for="rec in recoverySuggestions"
          :key="rec.query"
          type="button"
          class="yb-sb-chip"
          @click="emit('update:modelValue', rec.query)"
        >
          {{ rec.label }}
        </button>
      </div>
        <button
          type="button"
          class="yb-sb-help-btn"
          :class="{ active: showPresetsPanel }"
          :aria-expanded="showPresetsPanel"
          aria-label="智能预设与历史"
          title="查看保存的搜索预设与最近搜索"
          @click="showPresetsPanel = !showPresetsPanel"
        >
          预设
        </button>
        <button
          type="button"
          class="yb-sb-help-btn"
          :class="{ active: showSyntaxHelp }"
          :aria-expanded="showSyntaxHelp"
          aria-label="搜索语法提示"
          title="查看高级搜索语法"
          @click="showSyntaxHelp = !showSyntaxHelp"
        >
          语法
        </button>
      </div>

      <div class="yb-sb-sort" role="group" aria-label="排序方式">
        <span class="yb-sb-sort-label">排序</span>
        <button
          v-for="opt in sortOptions"
          :key="opt.key"
          type="button"
          class="yb-sb-sort-btn glass-chip"
          :class="{ active: sortMode === opt.key }"
          :aria-pressed="sortMode === opt.key"
          @click="selectSort(opt.key)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div v-if="activeFilterPills.length" class="yb-sb-active-row" aria-label="已生效的结构化筛选">
      <span class="yb-sb-row-label">已选条件</span>
      <button
        v-for="pill in activeFilterPills"
        :key="pill.key"
        type="button"
        class="yb-sb-active-pill"
        :title="`点击移除 ${pill.label}`"
        @click="toggleSyntaxToken(pill.token)"
      >
        <span>{{ pill.label }}</span>
        <span aria-hidden="true" class="yb-sb-pill-x">×</span>
      </button>
    </div>

    <div class="yb-sb-quick-row" role="group" aria-label="快捷筛选标签">
      <span class="yb-sb-row-label">快捷筛选</span>
      <button
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive('has:photo') }"
        :aria-pressed="isTokenActive('has:photo')"
        @click="toggleSyntaxToken('has:photo')"
      >
        📷 有照片
      </button>

      <button
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive('photos:>=3') }"
        :aria-pressed="isTokenActive('photos:>=3')"
        @click="toggleSyntaxToken('photos:>=3')"
      >
        🖼️ 多图(3+)
      </button>

      <button
        v-for="sOpt in seasonQuickOptions"
        :key="sOpt.season"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(sOpt.token) }"
        :aria-pressed="isTokenActive(sOpt.token)"
        @click="toggleSyntaxToken(sOpt.token)"
      >
        {{ sOpt.label }}
      </button>

      <button
        v-for="author in suggestions?.authors ?? []"
        :key="`author-${author}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`author:${author}`) }"
        :aria-pressed="isTokenActive(`author:${author}`)"
        @click="toggleSyntaxToken(`author:${author}`)"
      >
        @{{ author }}
      </button>

      <button
        v-for="tag in suggestions?.tags ?? []"
        :key="`tag-${tag}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`#${tag}`) }"
        :aria-pressed="isTokenActive(`#${tag}`)"
        @click="toggleSyntaxToken(`#${tag}`)"
      >
        #{{ tag }}
      </button>

      <button
        v-for="m in (suggestions?.months ?? []).slice(0, 4)"
        :key="`month-${m}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`month:${m}`) }"
        :aria-pressed="isTokenActive(`month:${m}`)"
        @click="toggleSyntaxToken(`month:${m}`)"
      >
        {{ Number(m) }}月
      </button>
    </div>

    <div v-if="pinnedPresets.length" class="yb-sb-quick-row" role="group" aria-label="置顶搜索预设">
      <span class="yb-sb-row-label">置顶预设</span>
      <button
        v-for="preset in pinnedPresets"
        :key="`pin-${preset.id}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: modelValue.trim() === preset.query }"
        @click="applyPreset(preset)"
      >
        📌 {{ preset.label }}
      </button>
    </div>

    <div
      v-if="showPresetsPanel"
      class="yb-sb-presets-panel"
      role="region"
      aria-label="智能预设与搜索历史"
    >
      <div class="yb-sb-preset-group">
        <span class="yb-sb-row-label">智能预设</span>
        <div class="yb-sb-preset-list">
          <div
            v-for="preset in allPresets"
            :key="preset.id"
            class="yb-sb-preset-pill-wrap"
          >
            <button
              type="button"
              class="yb-sb-chip glass-chip"
              :class="{ active: modelValue.trim() === preset.query }"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
            <button
              v-if="savedSearches.some((s) => s.id === preset.id)"
              type="button"
              class="yb-sb-preset-del"
              :aria-label="preset.pinned ? `取消置顶 ${preset.label}` : `置顶 ${preset.label}`"
              :title="preset.pinned ? '取消置顶' : '置顶到快捷栏'"
              @click.stop="togglePresetPin(preset.id)"
            >
              {{ preset.pinned ? '★' : '☆' }}
            </button>
            <button
              v-if="savedSearches.some((s) => s.id === preset.id)"
              type="button"
              class="yb-sb-preset-del"
              :aria-label="`删除预设 ${preset.label}`"
              title="删除自定义预设"
              @click.stop="deleteSavedPreset(preset.id)"
            >
              ×
            </button>
          </div>
        </div>
      </div>

      <div v-if="hasQuery" class="yb-sb-save-row">
        <input
          v-model="customPresetLabel"
          type="text"
          class="yb-sb-save-input"
          placeholder="输入预设名称（可选）…"
          aria-label="自定义搜索预设名称"
          maxlength="24"
        />
        <button
          type="button"
          class="yb-sb-clear"
          @click="saveCurrentAsPreset"
        >
          + 保存当前查询为预设
        </button>
      </div>

      <div v-if="searchHistory.length" class="yb-sb-preset-group">
        <span class="yb-sb-row-label">最近搜索</span>
        <div class="yb-sb-preset-list">
          <button
            v-for="hist in searchHistory"
            :key="hist"
            type="button"
            class="yb-sb-chip glass-chip"
            @click="updateQuery(hist, true)"
          >
            🕒 {{ hist }}
          </button>
          <button
            type="button"
            class="yb-sb-clear"
            @click="clearSearchHistory"
          >
            清空历史
          </button>
        </div>
      </div>
    </div>

    <div v-if="showSyntaxHelp" class="yb-sb-syntax-help" role="region" aria-label="搜索语法说明">
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('#旅行')">
        <code>#旅行</code> 或 <code>tag:旅行</code> 按标签
      </button>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('-加班')">
        <code>-加班</code> 或 <code>-#焦虑</code> 排除词/标签
      </button>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('season:spring')">
        <code>season:春|夏|秋|冬</code> 按季节
      </button>
      <span class="yb-sb-syntax-item"><code>from:YYYY-MM-DD</code> <code>to:YYYY-MM-DD</code> 日期区间</span>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('photos:>=3')">
        <code>photos:>=3</code> 最少照片数
      </button>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('author:tangwz')">
        <code>author:tangwz</code> 按作者
      </button>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('source:diary')">
        <code>source:diary|daily|album|moment</code> 按来源
      </button>
      <span class="yb-sb-syntax-item"><code>"精确短语"</code> 完整短语匹配</span>
      <button type="button" class="yb-sb-syntax-item yb-sb-syntax-btn" @click="toggleSyntaxToken('has:photo')">
        <code>month:08</code> 按月份 · <code>has:photo</code> 含图
      </button>
    </div>

    <div class="yb-sb-summary-bar" role="status" aria-label="检索状态摘要">
      <span class="yb-sb-summary-item">
        {{ searchSummary.hasQuery ? `命中 ${matchedCount} / ${totalCount} 条（${searchSummary.hitRate}%）` : `全库共 ${totalCount} 条年鉴记录` }}
      </span>
      <span class="yb-sb-summary-item">排序：{{ searchSummary.sortLabel }}</span>
      <button
        v-if="searchSummary.hasQuery"
        type="button"
        class="yb-sb-clear"
        @click="emit('update:modelValue', '')"
      >
        重置筛选
      </button>
    </div>
  </section>
</template>

<style scoped>
.yb-search-bar {
  display: grid;
  gap: 0.55rem;
  padding: 0.75rem 0.9rem;
  border-radius: 14px;
}

.yb-sb-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.yb-sb-input-wrap {
  flex: 1 1 320px;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(8, 11, 24, 0.38);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.35);
}

.yb-sb-input-wrap:focus-within {
  border-color: rgba(129, 140, 248, 0.65);
  box-shadow:
    inset 0 1px 3px rgba(0, 0, 0, 0.35),
    0 0 0 2px rgba(129, 140, 248, 0.2);
}

.yb-sb-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  opacity: 0.65;
}

.yb-sb-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 0.86rem;
  outline: none;
}

.yb-sb-input::placeholder {
  color: rgba(255, 255, 255, 0.45);
}

.yb-sb-count {
  flex-shrink: 0;
  font-size: 0.75rem;
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}

.yb-sb-count.is-empty {
  color: #fca5a5;
  opacity: 0.95;
}

.yb-sb-syntax-btn {
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  font: inherit;
  border-radius: 8px;
  padding: 2px 6px;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.yb-sb-syntax-btn:hover {
  background: rgba(129, 140, 248, 0.16);
  border-color: rgba(129, 140, 248, 0.45);
}

.yb-sb-clear,
.yb-sb-help-btn {
  flex-shrink: 0;
  padding: 0.18rem 0.52rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 0.74rem;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.yb-sb-clear:hover,
.yb-sb-help-btn:hover,
.yb-sb-help-btn.active {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(129, 140, 248, 0.5);
}

.yb-sb-sort {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
}

.yb-sb-sort-label,
.yb-sb-row-label {
  font-size: 0.74rem;
  opacity: 0.68;
  margin-right: 0.15rem;
}

.yb-sb-sort-btn,
.yb-sb-chip {
  padding: 0.22rem 0.62rem;
  border-radius: 999px;
  font-size: 0.76rem;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
}

.yb-sb-sort-btn.active,
.yb-sb-chip.active {
  background: rgba(129, 140, 248, 0.24);
  border-color: rgba(244, 114, 182, 0.55);
  font-weight: 600;
}

.yb-sb-active-row,
.yb-sb-quick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.yb-sb-active-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(244, 114, 182, 0.45);
  background: rgba(244, 114, 182, 0.16);
  color: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}

.yb-sb-pill-x {
  opacity: 0.75;
  font-weight: 700;
}

.yb-sb-presets-panel {
  display: grid;
  gap: 0.45rem;
  padding-top: 0.4rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.yb-sb-preset-group,
.yb-sb-save-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.yb-sb-preset-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.32rem;
}

.yb-sb-preset-pill-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
}

.yb-sb-preset-del {
  padding: 0.08rem 0.38rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 0.72rem;
  cursor: pointer;
}

.yb-sb-save-input {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(8, 11, 24, 0.32);
  color: inherit;
  font-size: 0.75rem;
  outline: none;
}

.yb-sb-save-input:focus-visible {
  border-color: rgba(244, 114, 182, 0.55);
  box-shadow: 0 0 0 3px rgba(244, 114, 182, 0.16);
}

.yb-sb-syntax-help {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.75rem;
  padding-top: 0.35rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.74rem;
  opacity: 0.82;
}

.yb-sb-syntax-item code {
  padding: 0.08rem 0.32rem;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.09);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.72rem;
}
</style>
