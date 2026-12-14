<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { useMinimal } from '@/composables/useMinimal'
import { lixqConfig, tangwzConfig } from '@/config'
import { fetchPosts, type PostSummary } from '@/lib/api'
import {
  HUB_COMMAND_MACROS,
  HUB_KEYBOARD_HINTS,
  HUB_USAGE_COUNTS_STORAGE_KEY,
  buildHubSearchV14,
  buildQuickActionEntries,
  buildRouteEntries,
  describeHubSearchQuery,
  evaluateHubInstantCommand,
  extractPopularPostTags,
  highlightSearchMatch,
  loadPinnedQueries,
  loadSearchHistory,
  postsToSearchEntries,
  recordEntryUsage,
  recordSearchHistory,
  saveSearchHistory,
  togglePinnedQuery,
  type HubSearchEntry,
  type HubSearchScope,
  type HubSearchSortMode,
} from '@/lib/hubSearch'
import { safeStorage } from '@/utils'

import HubDataCards from '@/components/HubDataCards.vue'

const router = useRouter()
const { toggle: toggleMinimal } = useMinimal()
const searchInputRef = ref<HTMLInputElement | null>(null)
const searchQuery = ref('')
const searchFocused = ref(false)
const activeScope = ref<HubSearchScope>('all')
const sortMode = ref<HubSearchSortMode>('relevance')
const showSyntaxHelp = ref(false)
const instantCopied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const activeIndex = ref(0)
const rawPosts = ref<PostSummary[]>([])
const postEntries = ref<HubSearchEntry[]>([])
const postsLoaded = ref(false)
const postsLoading = ref(false)
let postsAbort: AbortController | null = null

const PINNED_STORAGE_KEY = 'tangwz:hub-pinned-shortcuts'
const RECENT_STORAGE_KEY = 'tangwz:hub-recent-routes'
const SEARCH_HISTORY_KEY = 'tangwz:hub-search-history'
const RECENT_COMMANDS_STORAGE_KEY = 'tangwz:hub-recent-commands'
const PINNED_COMMANDS_STORAGE_KEY = 'tangwz:hub-pinned-commands'
const COMMAND_HISTORY_STORAGE_KEY = 'tangwz:hub-command-history'

interface HubCommandHistoryItem {
  id: string
  title: string
  executedAt: string
}

function loadCommandHistory(): HubCommandHistoryItem[] {
  const raw = safeStorage.get(COMMAND_HISTORY_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is HubCommandHistoryItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as HubCommandHistoryItem).id === 'string' &&
        typeof (item as HubCommandHistoryItem).title === 'string' &&
        typeof (item as HubCommandHistoryItem).executedAt === 'string',
    )
  } catch {
    return []
  }
}

type ShortcutCategory = 'all' | 'pinned' | 'core' | 'life'

interface HubShortcutItem {
  id: string
  title: string
  subtitle: string
  to: string
  category: 'core' | 'life'
  icon: string
}

const DEFAULT_PINNED_IDS = ['tangwz', 'lixq', 'love', 'trips', 'memories', 'todos']

function readStringArray(key: string, fallback: string[]): string[] {
  const raw = safeStorage.get(key)
  if (!raw) return [...fallback]
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
    }
  } catch {
    // 忽略损坏的本地缓存
  }
  return [...fallback]
}

const pinnedIds = ref<string[]>(readStringArray(PINNED_STORAGE_KEY, DEFAULT_PINNED_IDS))
const recentRoutes = ref<string[]>(readStringArray(RECENT_STORAGE_KEY, []))
const recentCommands = ref<string[]>(readStringArray(RECENT_COMMANDS_STORAGE_KEY, []))
const pinnedCommands = ref<string[]>(readStringArray(PINNED_COMMANDS_STORAGE_KEY, []))
const commandHistory = ref<HubCommandHistoryItem[]>(loadCommandHistory())
const hubStatusCopied = ref(false)
const searchHistory = ref<string[]>(loadSearchHistory(6))
const pinnedQueries = ref<string[]>(loadPinnedQueries(8))
const usageCounts = ref<Record<string, number>>((() => {
  try {
    const raw = safeStorage.get(HUB_USAGE_COUNTS_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, number>) : {}
  } catch {
    return {}
  }
})())
const activeCategory = ref<ShortcutCategory>('all')

const queryDescription = computed(() => describeHubSearchQuery(searchQuery.value))

function removeFilterToken(token: string): void {
  const next = searchQuery.value
    .split(/\s+/)
    .filter((part) => part && part.toLowerCase() !== token.toLowerCase())
    .join(' ')
  searchQuery.value = next
}

const allShortcuts = computed<HubShortcutItem[]>(() => [
  {
    id: 'tangwz',
    title: `${tangwzConfig.name} 主页`,
    subtitle: '/tangwz',
    to: '/tangwz',
    category: 'core',
    icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  },
  {
    id: 'lixq',
    title: `${lixqConfig.name} 主页`,
    subtitle: '/lixq',
    to: '/lixq',
    category: 'core',
    icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  },
  {
    id: 'love',
    title: '情侣空间',
    subtitle: '/love',
    to: '/love',
    category: 'core',
    icon: 'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 .94 3.56 2.25.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z',
  },
  {
    id: 'trips',
    title: '一起出发',
    subtitle: '/trips',
    to: '/trips',
    category: 'life',
    icon: 'M3 17h18M5 17l2-9h10l2 9M9 8V5h6v3',
  },
  {
    id: 'memories',
    title: '年度回忆册',
    subtitle: '/memories',
    to: '/memories',
    category: 'life',
    icon: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z',
  },
  {
    id: 'todos',
    title: '想做的事',
    subtitle: '/todos',
    to: '/todos',
    category: 'life',
    icon: 'm9 12 2 2 4-4m5 2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  },
  {
    id: 'nest',
    title: '我们的小窝',
    subtitle: '/nest',
    to: '/nest',
    category: 'life',
    icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z',
  },
  {
    id: 'admin',
    title: '撰写/管理',
    subtitle: '/admin',
    to: '/admin',
    category: 'core',
    icon: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z',
  },
])

function isPinned(id: string): boolean {
  return pinnedIds.value.includes(id)
}

function isRecent(to: string): boolean {
  return recentRoutes.value.includes(to)
}

function togglePin(id: string): void {
  const next = isPinned(id)
    ? pinnedIds.value.filter((item) => item !== id)
    : [...pinnedIds.value, id]
  pinnedIds.value = next
  safeStorage.set(PINNED_STORAGE_KEY, JSON.stringify(next))
}

function recordRecentRoute(to: string): void {
  const next = [to, ...recentRoutes.value.filter((item) => item !== to)].slice(0, 6)
  recentRoutes.value = next
  safeStorage.set(RECENT_STORAGE_KEY, JSON.stringify(next))
}

function isCommandPinned(id: string): boolean {
  return pinnedCommands.value.includes(id)
}

function toggleCommandPin(id: string): void {
  const next = isCommandPinned(id)
    ? pinnedCommands.value.filter((item) => item !== id)
    : [...pinnedCommands.value, id]
  pinnedCommands.value = next
  safeStorage.set(PINNED_COMMANDS_STORAGE_KEY, JSON.stringify(next))
}

function recordRecentCommand(id: string, title = id): void {
  const next = [id, ...recentCommands.value.filter((item) => item !== id)].slice(0, 8)
  recentCommands.value = next
  safeStorage.set(RECENT_COMMANDS_STORAGE_KEY, JSON.stringify(next))

  const now = new Date()
  const executedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
  const nextHistory = [
    { id, title, executedAt },
    ...commandHistory.value.filter((item) => item.id !== id),
  ].slice(0, 10)
  commandHistory.value = nextHistory
  safeStorage.set(COMMAND_HISTORY_STORAGE_KEY, JSON.stringify(nextHistory))
}

function replayCommandHistoryItem(item: HubCommandHistoryItem): void {
  const target = searchEntries.value.find((e) => e.id === item.id)
  if (target) {
    executeEntry(target)
  } else {
    recordRecentCommand(item.id, item.title)
  }
}

function clearCommandHistory(): void {
  commandHistory.value = []
  safeStorage.set(COMMAND_HISTORY_STORAGE_KEY, JSON.stringify([]))
}

async function copyHubStatus(): Promise<void> {
  const summary = `Hub 状态: 置顶快捷 ${pinnedIds.value.length} 项 | 最近命令 ${recentCommands.value.length} 项 | 收藏命令 ${pinnedCommands.value.length} 项`
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(summary)
    }
    hubStatusCopied.value = true
    setTimeout(() => {
      hubStatusCopied.value = false
    }, 1800)
  } catch {
    // 忽略无剪贴板权限环境
  }
}

function saveQueryHistory(q: string): void {
  const next = recordSearchHistory(searchHistory.value, q, 6)
  searchHistory.value = next
  saveSearchHistory(next)
}

function clearSearchHistory(): void {
  searchHistory.value = []
  safeStorage.remove(SEARCH_HISTORY_KEY)
}

const isCurrentQueryPinned = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return false
  return pinnedQueries.value.some((item) => item.trim().toLowerCase() === q)
})

function handleTogglePinQuery(q = searchQuery.value): void {
  pinnedQueries.value = togglePinnedQuery(pinnedQueries.value, q, 8)
}

function applyQuickQuery(q: string): void {
  searchQuery.value = q
  searchFocused.value = true
  searchInputRef.value?.focus()
  void ensurePostsLoaded()
}

function navigateShortcut(to: string): void {
  recordRecentRoute(to)
  void router.push(to)
}

const orderedShortcuts = computed<HubShortcutItem[]>(() => {
  const pinnedSet = new Set(pinnedIds.value)
  const list = allShortcuts.value.filter((item) => {
    if (activeCategory.value === 'pinned') return pinnedSet.has(item.id)
    if (activeCategory.value === 'core' || activeCategory.value === 'life') {
      return item.category === activeCategory.value
    }
    return true
  })
  return [...list].sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 0 : 1
    const bPin = pinnedSet.has(b.id) ? 0 : 1
    return aPin - bPin
  })
})

async function ensurePostsLoaded(): Promise<void> {
  if (postsLoaded.value || postsLoading.value) return
  postsLoading.value = true
  postsAbort = new AbortController()
  try {
    const { posts } = await fetchPosts(50, 0, postsAbort.signal)
    rawPosts.value = posts
    postEntries.value = postsToSearchEntries(posts)
    postsLoaded.value = true
  } catch {
    // 离线或 API 不可用时静默降级，仍可搜索站内入口
  } finally {
    postsLoading.value = false
    postsAbort = null
  }
}

const extendedQuickActions: HubSearchEntry[] = [
  { id: 'cmd-nav-travel', kind: 'action', title: '前往旅行足迹 (Travel)', subtitle: '/trips', to: '/trips', keywords: ['travel', 'trips', '旅行'] },
  { id: 'cmd-nav-yearbook', kind: 'action', title: '前往年度回忆册 (Yearbook)', subtitle: '/memories', to: '/memories', keywords: ['yearbook', 'memories', '回忆'] },
  { id: 'cmd-nav-couple', kind: 'action', title: '前往情侣空间 (Couple)', subtitle: '/love', to: '/love', keywords: ['couple', 'love', '情侣'] },
  { id: 'cmd-nav-todos', kind: 'action', title: '前往待办清单 (Todos)', subtitle: '/todos', to: '/todos', keywords: ['todos', 'todo', '待办'] },
  { id: 'cmd-nav-guestbook', kind: 'action', title: '前往留言板 (Guestbook)', subtitle: '/tangwz#guestbook', to: '/tangwz#guestbook', keywords: ['guestbook', '留言'] },
  { id: 'cmd-copy-hub-status', kind: 'action', title: '复制 Hub 状态 (Copy Hub Status)', subtitle: '复制当前快捷入口与命令统计', to: '/', action: 'copy-hub-status' as HubSearchEntry['action'], keywords: ['status', 'copy', '状态'] },
]

const searchEntries = computed<HubSearchEntry[]>(() => [
  ...buildRouteEntries(tangwzConfig.name, lixqConfig.name),
  ...buildQuickActionEntries(),
  ...extendedQuickActions,
  ...postEntries.value,
])

const popularTags = computed(() => extractPopularPostTags(rawPosts.value, 6))

const instantAnswer = computed(() => evaluateHubInstantCommand(searchQuery.value))

async function copyInstantResult(): Promise<void> {
  const ans = instantAnswer.value
  if (!ans) return
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(ans.copyText)
    }
    instantCopied.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      instantCopied.value = false
    }, 1800)
  } catch {
    // 忽略无剪贴板权限环境
  }
}

const effectiveSearchInput = computed(() => {
  const q = searchQuery.value.trim()
  if (q) return q
  if (activeScope.value === 'action') return '>'
  return ''
})

const searchV10State = computed(() =>
  buildHubSearchV14(searchEntries.value, effectiveSearchInput.value, {
    scope: activeScope.value,
    recentRoutes: recentRoutes.value,
    pinnedIds: pinnedIds.value,
    usageCounts: usageCounts.value,
    sortMode: sortMode.value,
    limit: 12,
  }),
)

const scopeCountMap = computed<Record<HubSearchScope, number>>(() => {
  const map: Record<HubSearchScope, number> = { all: 0, route: 0, post: 0, action: 0 }
  for (const chip of searchV10State.value.scopeChips) {
    map[chip.scope] = chip.count
  }
  return map
})

const usedFuzzySearch = computed(() => searchV10State.value.usedFuzzy)
const querySuggestion = computed(() => searchV10State.value.suggestion)
const searchIntent = computed(() => searchV10State.value.intent)
const naturalAction = computed(() => searchV10State.value.naturalAction)
const groupedSections = computed(() => searchV10State.value.groupedNav.sections)

const filteredEntries = computed(() =>
  searchV10State.value.groupedNav.flatItems.map((item) => item.entry),
)

const showSearchPanel = computed(
  () =>
    searchFocused.value
    || Boolean(searchQuery.value.trim())
    || activeScope.value !== 'all'
    || showSyntaxHelp.value,
)

watch(searchQuery, (val) => {
  if (val.trim()) void ensurePostsLoaded()
})

watch(filteredEntries, (list) => {
  if (activeIndex.value >= list.length) activeIndex.value = 0
})

const toolOpen = ref(false)
const pickerOptions = ['火锅', '烤肉', '日料', '轻食', '家常菜', '面条', '奶茶散步']
const pickerResult = ref('')
const quickNote = ref('')

function rollPicker(): void {
  const idx = Math.floor(Math.random() * pickerOptions.length)
  pickerResult.value = pickerOptions[idx] ?? pickerOptions[0]!
}

function executeEntry(entry: HubSearchEntry): void {
  usageCounts.value = recordEntryUsage(usageCounts.value, entry.id)
  recordRecentCommand(entry.id, entry.title)
  if (searchQuery.value.trim()) {
    saveQueryHistory(searchQuery.value)
  }
  if (entry.kind === 'action') {
    if ((entry.action as string) === 'copy-hub-status') {
      void copyHubStatus()
      searchQuery.value = ''
      searchFocused.value = false
      return
    }
    if (entry.action === 'toggle-minimal') {
      toggleMinimal()
      searchQuery.value = ''
      searchFocused.value = false
      return
    }
    if (entry.action === 'roll-food') {
      toolOpen.value = true
      rollPicker()
      searchQuery.value = ''
      searchFocused.value = false
      return
    }
  }
  recordRecentRoute(entry.to)
  searchFocused.value = false
  void router.push(entry.to)
}

function kindBadgeLabel(kind: HubSearchEntry['kind']): string {
  if (kind === 'post') return '文章'
  if (kind === 'action') return '指令'
  return '页面'
}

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
    searchFocused.value = true
    searchInputRef.value?.focus()
    void ensurePostsLoaded()
    return
  }
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !isTyping) {
    const digit = Number.parseInt(event.key, 10)
    if (digit >= 1 && digit <= 6) {
      const targetShortcut = orderedShortcuts.value[digit - 1]
      if (targetShortcut) {
        event.preventDefault()
        navigateShortcut(targetShortcut.to)
      }
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  postsAbort?.abort()
  if (copyTimer) clearTimeout(copyTimer)
})

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    searchQuery.value = ''
    activeScope.value = 'all'
    activeIndex.value = 0
    showSyntaxHelp.value = false
    searchFocused.value = false
    searchInputRef.value?.blur()
    return
  }
  const list = filteredEntries.value
  if (list.length === 0) {
    if (event.key === 'Enter' && instantAnswer.value) {
      event.preventDefault()
      void copyInstantResult()
    }
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % list.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + list.length) % list.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const target = list[activeIndex.value] ?? list[0]
    if (target) executeEntry(target)
  }
}
</script>

<template>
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
        placeholder="搜索入口、拼音缩写 (qlkj/lyb)、=算式、纪念日 或 > 快捷指令…"
        aria-label="搜索 Hub 入口与文章"
        @focus="searchFocused = true; ensurePostsLoaded()"
        @keydown="onSearchKeydown"
      />
      <span v-if="searchQuery.trim() && queryDescription" class="hub-search-kbd">
        {{ queryDescription }}
      </span>
      <span v-if="searchQuery.trim()" class="hub-search-kbd" aria-label="命令栏匹配结果数">
        {{ filteredEntries.length }} 条
      </span>
      <button
        v-if="searchQuery.trim()"
        type="button"
        class="hub-search-kbd"
        aria-label="清空命令栏"
        @click="searchQuery = ''; searchInputRef?.focus()"
      >
        清空
      </button>
      <span v-if="postsLoaded && searchFocused" class="hub-search-kbd" title="已索引文章数">
        {{ postEntries.length }} 篇已索引
      </span>
      <button
        type="button"
        class="hub-shortcut-tab"
        :class="{ 'is-active': searchQuery.startsWith('>') }"
        :aria-pressed="searchQuery.startsWith('>')"
        aria-label="切换快捷指令模式"
        title="输入 > 快捷指令"
        @click="searchQuery = searchQuery.startsWith('>') ? '' : '>'; searchFocused = true; searchInputRef?.focus()"
      >
        &gt; 指令
      </button>
      <button
        type="button"
        class="hub-shortcut-tab"
        :class="{ 'is-active': showSyntaxHelp }"
        :aria-pressed="showSyntaxHelp"
        aria-label="展开或收起搜索语法指南"
        title="搜索语法与速查指南"
        @click="showSyntaxHelp = !showSyntaxHelp; searchFocused = true"
      >
        ?
      </button>
      <kbd v-if="!searchQuery && !searchFocused" class="hub-search-kbd" aria-hidden="true">/ · ⌘K</kbd>
      <button
        v-else
        type="button"
        class="hub-search-clear"
        aria-label="清空并收起搜索"
        @click="searchQuery = ''; activeScope = 'all'; showSyntaxHelp = false; searchFocused = false"
      >
        {{ searchQuery ? '清空' : '收起' }}
      </button>
    </div>

    <div v-if="queryDescription.hasFilters || usedFuzzySearch" class="hub-assist-row" aria-label="已激活的过滤条件">
      <span v-if="usedFuzzySearch" class="hub-shortcut-tab is-active" title="已启用拼写/序列模糊容错匹配">模糊容错</span>
      <span v-if="queryDescription.hasFilters" class="hub-shortcuts-title">过滤条件：</span>
      <button
        v-for="chip in queryDescription.chips"
        :key="chip.token"
        type="button"
        class="hub-shortcut-tab is-active"
        :title="`移除 ${chip.label}`"
        @click="removeFilterToken(chip.token)"
      >
        {{ chip.label }} ×
      </button>
    </div>

    <!-- 四期：语法速查指南折叠面板 -->
    <div class="hub-search-status-strip" aria-label="搜索状态与快捷键提示">
      <span>范围：<strong>{{ activeScope === 'all' ? '全站' : activeScope }}</strong></span>
      <span>已索引文章：<strong>{{ postEntries.length }} 篇</strong></span>
      <span>已钉选：<strong>{{ pinnedIds.length }} 项</strong></span>
      <span>快捷键：<strong>↑↓ 选择 · Enter 直达</strong></span>
    </div>

    <div v-if="!searchQuery && searchHistory.length" class="hub-search-history-strip" aria-label="最近搜索">
      <span class="hub-shortcuts-title">最近搜索：</span>
      <button
        v-for="item in searchHistory"
        :key="item"
        type="button"
        class="hub-shortcut-tab"
        @click="applyQuickQuery(item)"
      >
        {{ item }}
      </button>
      <button type="button" class="hub-shortcut-tab" @click="clearSearchHistory">
        清空
      </button>
    </div>

    <div v-if="showSyntaxHelp" class="hub-syntax-sheet glass-chip" aria-label="搜索语法速查指南">
      <div class="hub-assist-row">
        <span class="hub-shortcuts-title">四期命令语法速查：</span>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('10000 jpy to cny')">
          <code>10000 jpy</code> 外币/单位换算
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('#6366f1')">
          <code>#6366f1</code> HEX色彩速查
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('= 520 * 13.14')">
          <code>= 算式</code> 四则计算
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('纪念日')">
          <code>纪念日</code> 相伴天数与百日倒数
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('macro:trip')">
          <code>macro:trip</code> 组合宏指令
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('cat:life -后台')">
          <code>cat:life -排除词</code> 复合过滤
        </button>
      </div>
      <div v-if="showSearchPanel" class="hub-assist-row" aria-label="键盘快捷键提示">
        <span v-for="hint in HUB_KEYBOARD_HINTS" :key="hint.keys" class="hub-shortcuts-title">
          <kbd class="hub-search-kbd">{{ hint.keys }}</kbd> {{ hint.label }}
        </span>
      </div>
    </div>

    <div v-if="showSearchPanel" class="hub-search-meta">
      <div class="hub-shortcuts-tabs" role="tablist" aria-label="搜索范围筛选">
        <button
          v-for="tab in ([
            { key: 'all', label: '全部' },
            { key: 'route', label: '页面' },
            { key: 'post', label: '文章' },
            { key: 'action', label: '指令 (>)' },
          ] as const)"
          :key="tab.key"
          type="button"
          role="tab"
          class="hub-shortcut-tab"
          :class="{ 'is-active': activeScope === tab.key }"
          :aria-selected="activeScope === tab.key"
          @click="activeScope = tab.key"
        >
          {{ tab.label }}<template v-if="effectiveSearchInput"> ({{ scopeCountMap[tab.key] }})</template>
        </button>
      </div>

      <div class="hub-shortcuts-tabs" aria-label="排序与收藏操作">
        <template v-if="effectiveSearchInput">
          <button
            v-for="sTab in ([
              { key: 'relevance', label: '相关度' },
              { key: 'newest', label: '最新发布' },
              { key: 'kind', label: '类型分组' },
            ] as const)"
            :key="sTab.key"
            type="button"
            class="hub-shortcut-tab"
            :class="{ 'is-active': sortMode === sTab.key }"
            :aria-pressed="sortMode === sTab.key"
            @click="sortMode = sTab.key"
          >
            {{ sTab.label }}
          </button>
          <button
            v-if="searchQuery.trim()"
            type="button"
            class="hub-shortcut-tab"
            :class="{ 'is-active': isCurrentQueryPinned }"
            :aria-pressed="isCurrentQueryPinned"
            @click="handleTogglePinQuery()"
          >
            {{ isCurrentQueryPinned ? '★ 已收藏搜索' : '☆ 收藏搜索' }}
          </button>
        </template>
        <span v-if="postsLoading" class="hub-shortcuts-hint" role="status">
          正在加载文章索引…
        </span>
        <span v-else-if="postsLoaded && postEntries.length > 0 && !effectiveSearchInput" class="hub-shortcuts-hint">
          已索引 {{ postEntries.length }} 篇文章
        </span>
        <span v-if="effectiveSearchInput" class="hub-shortcuts-hint">
          匹配 {{ filteredEntries.length }} 项
        </span>
        <span
          v-if="effectiveSearchInput && searchIntent.intent !== 'general'"
          class="hub-shortcuts-hint"
        >
          {{ searchIntent.label }}
        </span>
        <button
          v-if="querySuggestion"
          type="button"
          class="hub-shortcut-tab"
          @click="applyQuickQuery(querySuggestion.suggestion)"
        >
          你是不是想找：{{ querySuggestion.matchedToken }}
        </button>
      </div>
    </div>

    <!-- 三期：内联即时计算与纪念日速查结果卡 -->
    <div v-if="instantAnswer" class="hub-instant-card glass-chip" role="status" aria-live="polite">
      <div class="hub-search-copy">
        <span class="hub-search-title">
          <span class="hub-search-kind" data-kind="action">即时结果</span>
          <span>{{ instantAnswer.title }}</span>
        </span>
        <strong class="hub-instant-val">{{ instantAnswer.primaryValue }}</strong>
        <span class="hub-search-sub">{{ instantAnswer.subtitle }}</span>
      </div>
      <span v-if="searchQuery.trim() && queryDescription" class="hub-search-kbd">
        {{ queryDescription }}
      </span>
      <span v-if="searchQuery.trim()" class="hub-search-kbd" aria-label="命令栏匹配结果数">
        {{ filteredEntries.length }} 条
      </span>
      <button
        v-if="searchQuery.trim()"
        type="button"
        class="hub-search-kbd"
        aria-label="清空命令栏"
        @click="searchQuery = ''; searchInputRef?.focus()"
      >
        清空
      </button>
      <span v-if="postsLoaded && searchFocused" class="hub-search-kbd" title="已索引文章数">
        {{ postEntries.length }} 篇已索引
      </span>
      <button
        type="button"
        class="hub-shortcut-tab"
        @click="copyInstantResult"
      >
        {{ instantCopied ? '已复制 ✓' : '点击复制结果' }}
      </button>
    </div>

    <div v-if="showSearchPanel && !effectiveSearchInput" class="hub-search-assist">
      <div v-if="pinnedQueries.length > 0" class="hub-assist-row">
        <span class="hub-shortcuts-hint">收藏搜索：</span>
        <button
          v-for="pinQ in pinnedQueries"
          :key="pinQ"
          type="button"
          class="hub-shortcut-tab is-active"
          @click="applyQuickQuery(pinQ)"
        >
          ★ {{ pinQ }}
        </button>
      </div>
      <div v-if="searchHistory.length > 0" class="hub-assist-row">
        <span class="hub-shortcuts-hint">最近搜索：</span>
        <button
          v-for="item in searchHistory"
          :key="item"
          type="button"
          class="hub-shortcut-tab"
          @click="applyQuickQuery(item)"
        >
          {{ item }}
        </button>
        <button type="button" class="hub-shortcut-tab" aria-label="清空搜索历史" @click="clearSearchHistory">
          清空历史
        </button>
      </div>
      <div class="hub-assist-row">
        <span class="hub-shortcuts-hint">快捷探索：</span>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('> ')">
          &gt; 快捷指令
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('纪念日')">
          ♥ 恋爱纪念日
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('= 520 * 13.14')">
          = 算式速算
        </button>
        <button type="button" class="hub-shortcut-tab" @click="applyQuickQuery('10000 jpy')">
          ¥ 汇率换算
        </button>
        <button
          v-for="mac in HUB_COMMAND_MACROS"
          :key="mac.id"
          type="button"
          class="hub-shortcut-tab"
          :title="mac.description"
          @click="applyQuickQuery(mac.trigger)"
        >
          ⚡ {{ mac.label }}
        </button>
        <button
          v-for="item in popularTags"
          :key="item.tag"
          type="button"
          class="hub-shortcut-tab"
          @click="applyQuickQuery(`#${item.tag}`)"
        >
          #{{ item.tag }} ({{ item.count }})
        </button>
      </div>
    </div>

    <div v-if="effectiveSearchInput" class="hub-search-results" role="listbox" aria-label="搜索结果">
      <div v-if="naturalAction" class="hub-assist-row">
        <span class="hub-shortcuts-hint">{{ naturalAction.reason }}</span>
        <button
          type="button"
          class="hub-shortcut-tab is-active"
          @click="executeEntry(naturalAction.entry)"
        >
          ⚡ {{ naturalAction.entry.title }}
        </button>
      </div>
      <template v-for="section in groupedSections" :key="section.kind">
        <div class="hub-shortcuts-hint" style="padding: 4px 4px 2px;">{{ section.label }} ({{ section.items.length }})</div>
        <button
          v-for="navItem in section.items"
          :key="navItem.entry.id"
          type="button"
          class="hub-search-item glass-chip"
          :class="{ 'is-active': navItem.flatIndex === activeIndex }"
          role="option"
          :aria-selected="navItem.flatIndex === activeIndex"
          @click="executeEntry(navItem.entry)"
        >
          <div class="hub-search-copy">
            <span class="hub-search-title">
              <span class="hub-search-kind" :data-kind="navItem.entry.kind">{{ kindBadgeLabel(navItem.entry.kind) }}</span>
              <span v-if="isRecent(navItem.entry.to) || recentCommands.includes(navItem.entry.id)" class="hub-shortcut-recent">最近</span>
              <button
                v-if="navItem.entry.kind === 'action'"
                type="button"
                class="hub-pin-btn"
                :aria-label="isCommandPinned(navItem.entry.id) ? '取消收藏命令' : '收藏命令'"
                :aria-pressed="isCommandPinned(navItem.entry.id)"
                @click.stop="toggleCommandPin(navItem.entry.id)"
              >
                {{ isCommandPinned(navItem.entry.id) ? '★' : '☆' }}
              </button>
              <span>
                <template v-for="(seg, sIdx) in highlightSearchMatch(navItem.entry.title, searchQuery)" :key="sIdx">
                  <mark v-if="seg.matched" class="hub-hl">{{ seg.text }}</mark>
                  <span v-else>{{ seg.text }}</span>
                </template>
              </span>
            </span>
            <span class="hub-search-sub">
              <template v-for="(seg, sIdx) in highlightSearchMatch(navItem.entry.subtitle, searchQuery)" :key="sIdx">
                <mark v-if="seg.matched" class="hub-hl">{{ seg.text }}</mark>
                <span v-else>{{ seg.text }}</span>
              </template>
            </span>
          </div>
          <kbd v-if="navItem.flatIndex === activeIndex" class="hub-search-kbd" aria-hidden="true">↵</kbd>
          <span v-else class="hub-search-go" aria-hidden="true">{{ navItem.entry.shortcutHint || '→' }}</span>
        </button>
      </template>
      <div v-if="filteredEntries.length > 0" class="hub-search-footer" aria-label="键盘操作提示">
        <span class="hub-shortcuts-hint">第 {{ activeIndex + 1 }} / {{ filteredEntries.length }} 项</span>
        <span class="hub-shortcuts-hint">
          <kbd class="hub-search-kbd">↑↓</kbd> 切换 · <kbd class="hub-search-kbd">Enter</kbd> 打开 · <kbd class="hub-search-kbd">Esc</kbd> 收起
        </span>
      </div>
      <div v-if="filteredEntries.length === 0 && !instantAnswer" class="hub-search-empty-wrap">
        <p class="hub-search-empty">没有找到匹配的入口或文章</p>
        <div v-if="searchV10State.refineHints.length > 0" class="hub-assist-row">
          <span class="hub-shortcuts-hint">试试调整：</span>
          <button
            v-for="hint in searchV10State.refineHints"
            :key="hint.query"
            type="button"
            class="hub-shortcut-tab"
            @click="applyQuickQuery(hint.query)"
          >
            {{ hint.label }}
          </button>
        </div>
        <div v-if="searchV10State.fallbacks.length > 0" class="hub-assist-row">
          <span class="hub-shortcuts-hint">猜你想找：</span>
          <button
            v-for="fb in searchV10State.fallbacks"
            :key="fb.id"
            type="button"
            class="hub-shortcut-tab"
            @click="executeEntry(fb)"
          >
            {{ fb.title }}
          </button>
        </div>
      </div>
    </div>
  </section>

  <section class="hub-shortcuts glass enter" style="--d: 0.66s" aria-label="Hub 快捷入口">
    <div class="hub-shortcuts-head">
      <div class="hub-shortcuts-title-wrap">
        <span class="hub-shortcuts-title">快捷直达</span>
        <span class="hub-shortcuts-hint">Alt+1~6 速达 · ★ 置顶常用</span>
      </div>
      <div class="hub-shortcuts-tabs" role="tablist" aria-label="快捷入口分类">
        <button
          v-for="tab in ([
            { key: 'all', label: '全部' },
            { key: 'pinned', label: `置顶 (${pinnedIds.length})` },
            { key: 'core', label: '主页与空间' },
            { key: 'life', label: '记录与清单' },
          ] as const)"
          :key="tab.key"
          type="button"
          role="tab"
          class="hub-shortcut-tab"
          :class="{ 'is-active': activeCategory === tab.key }"
          :aria-selected="activeCategory === tab.key"
          @click="activeCategory = tab.key"
        >
          {{ tab.label }}<template v-if="effectiveSearchInput && tab.key === 'all'"> ({{ scopeCountMap.all }})</template>
        </button>
      </div>
    </div>

    <div v-if="orderedShortcuts.length > 0" class="hub-shortcuts-grid">
      <div
        v-for="(item, idx) in orderedShortcuts"
        :key="item.id"
        class="hub-shortcut-card glass-chip spotlight"
        :class="{ 'is-pinned': isPinned(item.id) }"
      >
        <RouterLink
          class="hub-shortcut-link"
          :to="item.to"
          :aria-label="`前往 ${item.title} (${item.subtitle})`"
          @click="recordRecentRoute(item.to)"
        >
          <span class="hub-shortcut-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path :d="item.icon" />
            </svg>
          </span>
          <span class="hub-shortcut-main">
            <span class="hub-shortcut-name-row">
              <span class="hub-shortcut-name">{{ item.title }}</span>
              <span v-if="isRecent(item.to)" class="hub-shortcut-recent">最近</span>
            </span>
            <span class="hub-shortcut-sub">{{ item.subtitle }}</span>
          </span>
        </RouterLink>
        <div class="hub-shortcut-actions">
          <kbd v-if="idx < 6" class="hub-search-kbd" aria-hidden="true">Alt+{{ idx + 1 }}</kbd>
          <button
            type="button"
            class="hub-shortcut-pin"
            :class="{ 'is-pinned': isPinned(item.id) }"
            :aria-pressed="isPinned(item.id)"
            :aria-label="isPinned(item.id) ? `取消置顶 ${item.title}` : `置顶 ${item.title}`"
            :title="isPinned(item.id) ? '取消置顶' : '置顶常用'"
            @click.stop="togglePin(item.id)"
          >
            {{ isPinned(item.id) ? '★' : '☆' }}
          </button>
        </div>
      </div>
    </div>
    <p v-else class="hub-search-empty">暂无置顶入口，点击卡片右侧 ☆ 即可收藏常用入口</p>
  </section>

  <HubDataCards />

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
    <div class="hub-command-history glass-chip" aria-label="命令执行历史">
      <div class="hub-history-head">
        <span class="hub-tool-title">命令执行历史（{{ commandHistory.length }}）</span>
        <button
          v-if="commandHistory.length"
          type="button"
          class="hub-tool-btn"
          @click="clearCommandHistory"
        >
          清空
        </button>
      </div>
      <ul v-if="commandHistory.length" class="hub-history-list">
        <li v-for="item in commandHistory" :key="`${item.id}-${item.executedAt}`" class="hub-history-item">
          <span class="hub-history-title">{{ item.title }}</span>
          <span class="hub-history-time">{{ item.executedAt }}</span>
          <button type="button" class="hub-tool-btn" @click="replayCommandHistoryItem(item)">重放</button>
        </li>
      </ul>
      <p v-else class="hub-history-empty">暂无命令执行记录</p>
    </div>
  </section>
</template>

<style scoped>
.hub-search,
.hub-shortcuts,
.hub-tools {
  width: 100%;
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 18px;
}
.hub-search-bar,
.hub-search-meta,
.hub-shortcuts-head,
.hub-tools-head,
.hub-tool-row,
.hub-assist-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hub-search-meta,
.hub-shortcuts-head,
.hub-tools-head {
  justify-content: space-between;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--muted);
}
.hub-search-meta,
.hub-search-assist,
.hub-syntax-sheet,
.hub-instant-card {
  margin-top: 10px;
}
.hub-syntax-sheet,
.hub-instant-card {
  padding: 10px 12px;
  border-radius: 12px;
}
.hub-instant-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-color: rgba(196, 181, 253, 0.35);
}
.hub-instant-val {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
}
.hub-search-assist {
  display: grid;
  gap: 6px;
}
.hub-assist-row {
  flex-wrap: wrap;
}
.hub-shortcuts-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.hub-shortcuts-title {
  color: var(--text-strong);
  font-weight: 500;
}
.hub-shortcuts-hint,
.hub-search-icon,
.hub-search-go,
.hub-search-sub,
.hub-shortcut-sub,
.hub-search-empty,
.hub-tool-title {
  color: var(--muted);
  font-size: 12px;
}
.hub-search-icon,
.hub-search-go {
  flex-shrink: 0;
}
.hub-search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  color: inherit;
  font-size: 13px;
  outline: none;
}
.hub-search-input::placeholder {
  color: var(--muted);
}
.hub-search-kbd,
.hub-search-kind,
.hub-search-clear,
.hub-shortcut-tab,
.hub-shortcut-pin,
.hub-tool-toggle,
.hub-tool-btn,
.hub-tool-input {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 12px;
}
.hub-search-kbd,
.hub-search-kind,
.hub-shortcut-recent {
  color: var(--muted);
  font-size: 11px;
  padding: 1px 6px;
  flex-shrink: 0;
}
.hub-search-kind[data-kind='action'] {
  color: #c4b5fd;
  border-color: rgba(196, 181, 253, 0.35);
}
.hub-hl {
  background: rgba(244, 114, 182, 0.25);
  color: #fbcfe8;
  border-radius: 3px;
  padding: 0 2px;
}
.hub-shortcut-recent {
  border-radius: 999px;
  border: 1px solid rgba(244, 114, 182, 0.35);
  color: #fbcfe8;
  background: rgba(244, 114, 182, 0.12);
}
.hub-shortcuts-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}
.hub-shortcut-tab {
  padding: 3px 9px;
  font-size: 11.5px;
  color: var(--muted);
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease;
}
.hub-shortcut-tab.is-active,
.hub-shortcut-tab:hover {
  color: var(--text-strong);
  border-color: rgba(255, 255, 255, 0.28);
}
.hub-search-clear,
.hub-shortcut-pin,
.hub-tool-toggle,
.hub-tool-btn {
  cursor: pointer;
}
.hub-search-results,
.hub-shortcuts-grid,
.hub-tools-body {
  margin-top: 10px;
  display: grid;
  gap: 8px;
}
.hub-search-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 4px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.hub-shortcuts-grid {
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
}
.hub-tools-body {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.hub-search-item,
.hub-shortcut-card {
  width: 100%;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 12px;
  text-decoration: none;
  color: inherit;
  transition: transform 0.18s var(--ease-spring), border-color 0.18s ease;
}
.hub-search-item:hover,
.hub-search-item.is-active,
.hub-shortcut-card:hover {
  border-color: rgba(255, 255, 255, 0.28);
  transform: translateY(-1px);
}
.hub-shortcut-card.is-pinned {
  border-color: rgba(244, 114, 182, 0.24);
}
.hub-shortcut-link {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  color: inherit;
  text-decoration: none;
}
.hub-shortcut-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.88);
}
.hub-shortcut-main,
.hub-search-copy,
.hub-tool-card {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.hub-shortcut-name-row,
.hub-search-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  min-width: 0;
}
.hub-shortcut-name {
  font-weight: 500;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hub-shortcut-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}
.hub-shortcut-pin {
  padding: 2px 6px;
  font-size: 12px;
  line-height: 1.2;
  color: var(--muted);
}
.hub-shortcut-pin.is-pinned {
  color: #f472b6;
  border-color: rgba(244, 114, 182, 0.38);
}
.hub-tool-card {
  padding: 10px 12px;
  border-radius: 12px;
  gap: 8px;
}
.hub-tool-input {
  width: 100%;
  padding: 6px 10px;
}
</style>
