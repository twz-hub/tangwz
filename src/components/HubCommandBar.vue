<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { lixqConfig, tangwzConfig } from '@/config'
import { fetchPosts } from '@/lib/api'
import { buildRouteEntries, postsToSearchEntries, rankHubSearch, type HubSearchEntry } from '@/lib/hubSearch'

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
  pickerResult.value = pickerOptions[idx] ?? pickerOptions[0]!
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
</template>

<style scoped>
.hub-search,
.hub-tools {
  width: 100%;
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 18px;
}
.hub-search-bar,
.hub-tools-head,
.hub-tool-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.hub-tools-head {
  justify-content: space-between;
  font-size: 13px;
  color: var(--muted);
}
.hub-search-icon,
.hub-search-go,
.hub-search-sub,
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
.hub-search-kind {
  color: var(--muted);
  font-size: 11px;
  padding: 1px 6px;
  flex-shrink: 0;
}
.hub-search-clear,
.hub-tool-toggle,
.hub-tool-btn {
  cursor: pointer;
}
.hub-search-results,
.hub-tools-body {
  margin-top: 10px;
  display: grid;
  gap: 8px;
}
.hub-tools-body {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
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
.hub-search-copy,
.hub-tool-card {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.hub-tool-card {
  padding: 10px 12px;
  border-radius: 12px;
  gap: 8px;
}
.hub-search-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}
.hub-tool-input {
  width: 100%;
  padding: 6px 10px;
}
</style>
