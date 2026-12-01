<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter, type LocationQueryValue } from 'vue-router'

import SocialLinks from '@/components/SocialLinks.vue'
import PageFooter from '@/components/PageFooter.vue'
import EmptyState from '@/components/EmptyState.vue'
import BlogFeedLinks from '@/components/BlogFeedLinks.vue'
import { blogConfig, coupleConfig } from '@/config'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { usePausableInterval } from '@/composables/usePausableInterval'
import {
  clearBlogBrowseSnapshot,
  saveBlogBrowseSnapshot,
  takeBlogBrowseSnapshot,
  trackBlogBrowseNavigation,
} from '@/composables/blogBrowseCache'
import { fetchPosts, type PostSummary } from '@/lib/api'

const siteConfig = useSiteConfig()
const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()
const route = useRoute()
const router = useRouter()
trackBlogBrowseNavigation(router)
const restored = takeBlogBrowseSnapshot()

function queryText(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

const restoreFilters = restored && (route.fullPath === restored.listPath
  || (!('q' in route.query) && !('tag' in route.query)))
const posts = shallowRef<PostSummary[]>(restored?.posts ?? [])
const loading = ref(!restored)
const loadingMore = ref(false)
const hasMore = ref(restored?.hasMore ?? false)
const loadMoreError = ref(restored?.loadMoreError ?? '')
const errorText = ref('')
const search = ref(restoreFilters ? restored?.search ?? '' : queryText(route.query.q))
const activeTag = ref(restoreFilters ? restored?.activeTag ?? '' : queryText(route.query.tag))
const filtersOpen = ref(restored?.filtersOpen ?? false)
const searchInput = ref<HTMLInputElement>()
const filterToggle = ref<HTMLButtonElement>()
const filtering = computed(() => Boolean(search.value.trim() || activeTag.value))
let nextOffset = restored?.nextOffset ?? 0
let disposed = false
let queryTimer: ReturnType<typeof setTimeout> | undefined
let syncingQuery: { q: string; tag: string } | undefined
const requests = new AbortController()

function cancelQueryTimer(): void {
  clearTimeout(queryTimer)
  queryTimer = undefined
}

async function syncQuery(): Promise<void> {
  cancelQueryTimer()
  if (disposed || route.name !== 'blog') return
  const next = { q: search.value, tag: activeTag.value }
  if (next.q === queryText(route.query.q) && next.tag === queryText(route.query.tag)) return
  syncingQuery = next
  try {
    await router.replace({
      query: { ...route.query, q: next.q || undefined, tag: next.tag || undefined },
      hash: route.hash,
    })
  } catch {
    // 地址同步失败不影响当前筛选或清空用户输入。
  } finally {
    if (syncingQuery === next) syncingQuery = undefined
  }
}

function scheduleQuery(): void {
  cancelQueryTimer()
  queryTimer = setTimeout(() => void syncQuery(), 180)
}

watch(() => [route.query.q, route.query.tag], () => {
  if (route.name !== 'blog') return
  const q = queryText(route.query.q)
  const tag = queryText(route.query.tag)
  if (syncingQuery?.q === q && syncingQuery.tag === tag) return
  cancelQueryTimer()
  search.value = q
  activeTag.value = tag
})

function clearSearch(): void {
  search.value = ''
  searchInput.value?.focus()
}

function closeMobileFilters(restoreFocus = false): void {
  filtersOpen.value = false
  if (restoreFocus) filterToggle.value?.focus({ preventScroll: true })
}

const now = ref(new Date())
usePausableInterval(() => {
  now.value = new Date()
}, 60_000)

async function loadInitial(): Promise<void> {
  loading.value = true
  errorText.value = ''
  try {
    const page = await fetchPosts(50, 0, requests.signal)
    if (disposed) return
    posts.value = page.posts
    hasMore.value = page.hasMore
    nextOffset = page.posts.length
  } catch {
    if (disposed) return
    errorText.value = '文章服务暂时不可用，稍后再来看看。'
  } finally {
    if (!disposed) loading.value = false
  }
  if (filtering.value && !disposed) void loadMore()
}

onMounted(() => {
  if (!restored) void loadInitial()
  else if (filtering.value && !loadMoreError.value) void loadMore()
  if (restoreFilters) void syncQuery()
})
onBeforeRouteLeave((to, from) => {
  cancelQueryTimer()
  if (to.name === 'blog-post' && !loading.value && !errorText.value) {
    saveBlogBrowseSnapshot({
      listPath: from.fullPath,
      posts: posts.value,
      nextOffset,
      hasMore: hasMore.value,
      search: search.value,
      activeTag: activeTag.value,
      filtersOpen: filtersOpen.value,
      loadMoreError: loadMoreError.value,
    })
  } else clearBlogBrowseSnapshot()
})
onUnmounted(() => {
  disposed = true
  cancelQueryTimer()
  requests.abort()
})

async function loadMore(): Promise<void> {
  if (disposed || loading.value || loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  loadMoreError.value = ''
  try {
    do {
      const page = await fetchPosts(50, nextOffset, requests.signal)
      if (disposed) return
      const existing = new Set(posts.value.map((post) => post.slug))
      const nextPosts = page.posts.filter((post) => !existing.has(post.slug))
      if (nextPosts.length) posts.value = [...posts.value, ...nextPosts]
      // 分页偏移按服务端返回数量前进，避免去重后反复读取重叠页。
      nextOffset += page.posts.length
      // 异常重复页停止自动循环，并保留重试入口，不能把未完成搜索当作无结果。
      if (page.hasMore && nextPosts.length === 0) throw new Error('重复分页')
      hasMore.value = page.hasMore
    } while (filtering.value && hasMore.value)
  } catch {
    if (disposed) return
    loadMoreError.value = '更多文章暂时加载失败，请稍后再试。'
  } finally {
    if (!disposed) loadingMore.value = false
  }
}

// 搜索和标签筛选覆盖全部文章；普通浏览仍按需分页。
watch([search, activeTag], () => {
  scheduleQuery()
  if (filtering.value) void loadMore()
})

/** 展开后的标签计数 */
const allTags = computed(() => {
  const counts = new Map<string, number>()
  for (const post of posts.value) {
    for (const name of new Set(post.tags.split(',').map((tag) => tag.trim()))) {
      if (!name) continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
})

const searchIndex = new WeakMap<PostSummary, { tags: string[]; fields: string[] }>()
const filteredPosts = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const tag = activeTag.value
  if (!keyword && !tag) return posts.value
  return posts.value.filter((post) => {
    let entry = searchIndex.get(post)
    if (!entry) {
      entry = { tags: post.tags.split(',').map((item) => item.trim()), fields: [post.title.toLowerCase(), post.summary.toLowerCase(), post.tags.toLowerCase()] }
      searchIndex.set(post, entry)
    }
    return (!tag || entry.tags.includes(tag)) && (!keyword || entry.fields.some((field) => field.includes(keyword)))
  })
})

function toggleTag(name: string): void {
  activeTag.value = activeTag.value === name ? '' : name
  if (window.matchMedia('(max-width: 900px)').matches) closeMobileFilters()
}

function formatDate(ts: number | null | undefined): string {
  // 缺失或为 0 的时间戳不显示，避免渲染成 1970年1月1日
  if (!ts || !Number.isFinite(ts) || ts <= 0) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

function formatTags(tags: string): string {
  return tags.split(',').map((t) => t.trim()).filter(Boolean).join(' / ')
}

/** 文章作者显示名 */
function authorName(key: string): string {
  return key === 'lixq'
    ? coupleProfile.value?.name2 || coupleConfig.names[1] || 'Lixq'
    : coupleProfile.value?.name1 || coupleConfig.names[0] || 'Tangwz'
}

function daysSince(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const since = Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1)
  const today = Date.UTC(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const diff = today - since
  return Math.max(1, Math.floor(diff / 86_400_000) + 1)
}

const runDays = computed(() => daysSince(blogConfig.since))

const latestUpdate = computed(() => {
  if (posts.value.length === 0) return '—'
  const latest = Math.max(...posts.value.map((p) => p.updated_at || p.created_at || 0))
  return formatDate(latest) || '—'
})

/** 系统设置里保存过的覆盖 config 默认值，再兜底情侣空间槽位 */
const brandAvatar = computed(() => siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || siteConfig.avatar)
const notice = computed(() => siteSettings.value?.notice || blogConfig.notice)
const nowText = computed(() => siteSettings.value?.now_text || blogConfig.now)
</script>

<template>
  <div class="blog-page" :data-page-loading="loading">
    <main class="shell">
      <!-- 顶栏：品牌（隐藏管理入口）+ 搜索 + 回主页/情侣空间 -->
      <header class="topbar glass enter" style="--d: 0.05s">
        <RouterLink class="brand" to="/admin" aria-label="管理">
          <img v-if="brandAvatar" class="brand-avatar" :src="brandAvatar" alt="" />
          <span class="brand-name">Blog</span>
        </RouterLink>
        <div class="search-field">
          <input
            ref="searchInput"
            v-model="search"
            class="search"
            type="search"
            placeholder="搜索文章…"
            aria-label="搜索文章"
          />
          <button
            v-if="search"
            class="search-clear"
            type="button"
            aria-label="清空搜索"
            title="清空搜索"
            @click="clearSearch"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>
        <button
          ref="filterToggle"
          class="icon-btn filter-toggle"
          :class="{ 'is-active': filtering }"
          type="button"
          aria-label="筛选文章"
          title="筛选文章"
          :aria-expanded="filtersOpen"
          :aria-pressed="filtering"
          aria-controls="blog-filters"
          @click="filtersOpen = !filtersOpen"
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
            <path d="M3 4v2l7 8v6l4 2v-8l7-8V4H3zm2.7 2h12.6L12 13.2 5.7 6z" />
          </svg>
        </button>
        <RouterLink class="icon-btn" to="/love" aria-label="情侣空间" title="情侣空间">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z" />
          </svg>
        </RouterLink>
        <RouterLink class="icon-btn" to="/" aria-label="回到共同主页" title="回到共同主页">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
          </svg>
        </RouterLink>
      </header>

      <div class="columns">
        <!-- 侧栏 -->
        <aside
          id="blog-filters"
          class="sidebar glass enter"
          :class="{ 'is-open': filtersOpen }"
          style="--d: 0.12s"
          aria-label="文章筛选与导航"
          @keydown.esc.prevent="closeMobileFilters(true)"
        >
          <nav class="side-nav">
            <RouterLink class="side-link" to="/tangwz">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" /></svg>
              Tangwz 主页
            </RouterLink>
            <RouterLink class="side-link" to="/love">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z" /></svg>
              情侣空间
            </RouterLink>
            <RouterLink class="side-link" to="/guestbook">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" /></svg>
              留言板
            </RouterLink>
            <RouterLink class="side-link" to="/about">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" /></svg>
              关于
            </RouterLink>
          </nav>

          <BlogFeedLinks />

          <!-- 公告 -->
          <div class="side-notice enter" style="--d: 0.08s">
            <h3 class="side-title">公告</h3>
            <p class="notice-text">{{ notice }}</p>
          </div>

          <div class="side-section">
            <h3 class="side-title">分类</h3>
            <p v-if="!loading && !errorText && allTags.length === 0" class="side-empty">暂无分类</p>
            <button
              v-for="tag in allTags"
              :key="tag.name"
              class="cat-row"
              :class="{ 'is-active': activeTag === tag.name }"
              :aria-pressed="activeTag === tag.name"
              type="button"
              @click="toggleTag(tag.name)"
            >
              <span class="cat-name">{{ tag.name }}</span>
              <span class="cat-count">{{ tag.count }}</span>
            </button>
          </div>

          <div class="side-section">
            <h3 class="side-title">标签</h3>
            <p v-if="!loading && !errorText && allTags.length === 0" class="side-empty">暂无标签</p>
            <div class="tag-chips">
              <button
                v-for="tag in allTags"
                :key="tag.name"
                class="tag-chip"
                :class="{ 'is-active': activeTag === tag.name }"
                :aria-pressed="activeTag === tag.name"
                type="button"
                @click="toggleTag(tag.name)"
              >
                {{ tag.name }}
              </button>
            </div>
          </div>

          <div class="side-now">
            <h3 class="side-title">此刻</h3>
            <p class="now-text">{{ nowText }}</p>
          </div>
        </aside>

        <!-- 主区 -->
        <div class="main">
          <!-- 个人卡 -->
          <section class="profile glass enter" style="--d: 0.16s">
            <img v-if="brandAvatar" class="profile-avatar" :src="brandAvatar" alt="" />
            <div class="profile-text">
              <h1 class="profile-name">{{ siteConfig.name }} の Blog</h1>
              <p class="profile-motto">「{{ siteConfig.quote }}」</p>
            </div>
            <SocialLinks class="profile-socials" />
          </section>

          <!-- 文章列表 -->
          <section class="posts glass enter" style="--d: 0.22s" :aria-busy="loading || loadingMore">
            <header class="posts-header">
              <h2 class="section-title">全部文章</h2>
              <span class="posts-count" aria-live="polite" aria-atomic="true">
                {{ filteredPosts.length }}{{ hasMore ? '+' : '' }} 篇
                <template v-if="activeTag">· {{ activeTag }}</template>
                <span v-if="search" class="query-label">· “{{ search }}”</span>
                <button
                  v-if="activeTag || search"
                  class="clear-btn"
                  type="button"
                  @click="activeTag = ''; search = ''"
                >
                  清除筛选
                </button>
              </span>
            </header>

            <div v-if="loading" class="post-list" aria-hidden="true">
              <div v-for="n in 3" :key="n" class="post-card is-ghost">
                <span class="skeleton sk-title"></span>
                <span class="skeleton sk-line"></span>
                <span class="skeleton sk-line is-short"></span>
              </div>
            </div>
            <div v-else-if="errorText" class="state" role="alert">
              <p>{{ errorText }}</p>
              <button class="btn ghost" type="button" @click="loadInitial">重试</button>
            </div>
            <p v-else-if="filteredPosts.length === 0 && filtering && hasMore" class="state" role="status">
              {{ loadingMore ? '正在搜索更多文章…' : '搜索尚未完成，请继续加载。' }}
            </p>
            <EmptyState
              v-else-if="filteredPosts.length === 0"
              :text="search || activeTag ? '没有匹配的文章，换个词试试' : '还没有文章——点左上角的站名进后台，写下第一篇吧'"
            />
            <ul v-else class="post-list">
              <li v-for="(post, i) in filteredPosts" :key="post.slug">
                <RouterLink
                  v-reveal
                  class="post-card spotlight"
                  :to="`/blog/${post.slug}`"
                  :style="{ '--rd': `${(i % 6) * 0.06}s` }"
                >
                  <h3 class="post-title">{{ post.title }}</h3>
                  <p v-if="post.summary" class="post-summary">{{ post.summary }}</p>
                  <p class="post-meta">
                    <span class="post-author">{{ authorName(post.author) }}</span>
                    <template v-if="formatDate(post.created_at)">
                      <span class="meta-dot" aria-hidden="true">·</span>
                      <span>{{ formatDate(post.created_at) }}</span>
                    </template>
                    <template v-if="formatTags(post.tags)">
                      <span class="meta-dot" aria-hidden="true">·</span>
                      <span>{{ formatTags(post.tags) }}</span>
                    </template>
                  </p>
                </RouterLink>
              </li>
            </ul>
            <p v-if="loadMoreError" class="state" role="alert">{{ loadMoreError }}</p>
            <div v-if="!loading && !errorText && hasMore" class="load-more" :aria-busy="loadingMore">
              <button class="btn ghost" type="button" :disabled="loadingMore" @click="loadMore">
                {{ loadingMore ? (filtering ? '搜索中…' : '加载中…') : (loadMoreError ? '重试加载' : '加载更多文章') }}
              </button>
            </div>
          </section>

          <!-- 统计 -->
          <section class="stats glass enter" style="--d: 0.28s">
            <div class="stats-grid">
              <div class="stat-cell">
                <span class="stat-num">{{ posts.length }}{{ hasMore ? '+' : '' }}</span>
                <span class="stat-label">文章</span>
              </div>
              <div class="stat-cell">
                <span class="stat-num">{{ allTags.length }}{{ hasMore ? '+' : '' }}</span>
                <span class="stat-label">标签</span>
              </div>
              <div class="stat-cell">
                <span class="stat-num">{{ runDays }}</span>
                <span class="stat-label">运行天数</span>
              </div>
            </div>
          </section>

          <!-- 站点信息 -->
          <section class="info glass enter" style="--d: 0.34s">
            <h2 class="section-title">站点信息</h2>
            <div class="info-grid">
              <div class="info-cell">
                <span class="info-label">建站日期</span>
                <span class="info-value">{{ blogConfig.since }}</span>
              </div>
              <div class="info-cell">
                <span class="info-label">最近更新</span>
                <span class="info-value">{{ latestUpdate }}</span>
              </div>
              <div class="info-cell">
                <span class="info-label">运行时间</span>
                <span class="info-value">{{ runDays }} 天</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>

    <PageFooter class="enter" style="--d: 0.5s" />
  </div>
</template>

<style scoped>
.blog-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 1;
  padding: 4vh 16px 0;
}

.shell {
  width: min(1180px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  gap: 20px;
  align-content: start;
}

/* ---------- 顶栏 ---------- */
.topbar {
  position: sticky;
  top: 16px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  background: rgba(13, 18, 42, 0.72);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: var(--radius-chip);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.12),
    0 10px 30px rgba(2, 6, 23, 0.35);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.brand-avatar {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  object-fit: cover;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12);
}

.brand-name {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 21px;
  color: var(--text-strong);
}

.search-field {
  position: relative;
  flex: 1;
  min-width: 0;
  max-width: 460px;
  margin: 0 auto;
}

.search {
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 9px 44px 9px 16px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(2, 6, 23, 0.25);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--text-strong);
}

.search::placeholder {
  color: var(--text-dim);
}

.search:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

.search::-webkit-search-cancel-button {
  -webkit-appearance: none;
}

.search-clear {
  position: absolute;
  top: 0;
  right: 0;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
}

.search-clear:focus-visible {
  outline-offset: -5px;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background 0.2s,
    color 0.2s;
}

.icon-btn:focus-visible,
.icon-btn.is-active,
.icon-btn[aria-expanded='true'] {
  background: var(--glass-hover);
  color: var(--text-strong);
}

.filter-toggle {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .icon-btn:hover,
  .search-clear:hover {
    background: var(--glass-hover);
    color: var(--text-strong);
  }
}

/* ---------- 双栏 ---------- */
.columns {
  display: grid;
  grid-template-columns: 264px minmax(0, 1fr);
  gap: 20px;
  /* 侧栏与主列等高，底边对齐 */
  align-items: stretch;
}

/* 侧栏在长文章列表旁保持可见，移动端回到自然流。 */
@media (min-width: 901px) {
  .sidebar {
    position: sticky;
    top: 92px;
    max-height: calc(100vh - 118px);
    overflow: auto;
  }
}

/* ---------- 侧栏 ---------- */
.sidebar {
  min-width: 0;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.side-nav {
  display: grid;
  gap: 4px;
}

.side-link {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13.5px;
  color: var(--text-normal);
  transition:
    background 0.2s,
    color 0.2s;
}

.side-link:hover {
  background: var(--glass-hover);
  color: var(--text-strong);
}

.side-notice {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(129, 140, 248, 0.1);
  border: 1px solid rgba(129, 140, 248, 0.22);
}

.notice-text {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-normal);
  line-height: 1.7;
}

.side-section {
  display: grid;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.side-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0;
}

.side-empty {
  font-size: 12.5px;
  color: var(--text-dim);
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 6px 10px;
  border: none;
  border-radius: 9px;
  background: none;
  color: var(--text-normal);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s;
}

.cat-row:hover {
  background: var(--glass-hover);
}

.cat-row.is-active {
  background: rgba(129, 140, 248, 0.15);
  color: var(--text-strong);
}

.cat-count {
  font-size: 11.5px;
  color: var(--text-dim);
  background: rgba(255, 255, 255, 0.06);
  border-radius: 999px;
  padding: 1px 8px;
}

.tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag-chip {
  min-height: 44px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background 0.2s,
    color 0.2s;
}

.tag-chip:hover {
  background: var(--glass-hover);
}

.tag-chip.is-active {
  background: rgba(129, 140, 248, 0.2);
  border-color: rgba(129, 140, 248, 0.4);
  color: var(--text-strong);
}

.side-now {
  /* 钉在侧栏底部，内容少时也和右列对齐 */
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.now-text {
  margin-top: 8px;
  font-size: 13px;
  color: var(--text-normal);
  line-height: 1.7;
}

/* ---------- 主区卡片 ---------- */
.main {
  display: grid;
  gap: 20px;
  min-width: 0;
}

.profile {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 22px 26px;
  flex-wrap: wrap;
}

.profile-avatar {
  width: 64px;
  height: 64px;
  border-radius: 16px;
  object-fit: cover;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12);
}

.profile-text {
  flex: 1;
  min-width: min(200px, 100%);
}

.profile-name {
  font-size: 21px;
  font-weight: 700;
  color: var(--text-strong);
}

.profile-motto {
  margin-top: 4px;
  font-size: 13.5px;
  color: var(--text-dim);
}

.profile-socials {
  gap: 10px;
}

/* ---------- 统计 ---------- */
.stats {
  padding: 20px 22px;
  display: grid;
  gap: 14px;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.stat-cell {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 18px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.stat-num {
  font-size: 28px;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.stat-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

/* ---------- 站点信息 / 历程 ---------- */
.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0;
}

.info {
  padding: 22px 26px;
  display: grid;
  gap: 14px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.info-cell {
  padding: 14px 18px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: grid;
  gap: 4px;
}

.info-label {
  font-size: 12px;
  color: var(--text-dim);
}

.info-value {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
}

/* ---------- 文章列表 ---------- */
.posts {
  padding: 22px 26px;
  display: grid;
  gap: 16px;
}

.posts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.posts-count {
  font-size: 12.5px;
  color: var(--text-dim);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.query-label {
  max-width: min(34vw, 260px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.clear-btn {
  min-height: 44px;
  padding: 6px 4px;
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--accent);
  cursor: pointer;
}

.clear-btn:hover {
  text-decoration: underline;
}

.state {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 20px;
  text-align: center;
  color: var(--text-dim);
}

.post-list {
  list-style: none;
  display: grid;
  min-width: 0;
  gap: 14px;
}

.post-card {
  display: block;
  padding: 18px 22px;
  border-radius: var(--radius-chip);
  /* A restrained dark veil keeps white metadata legible over the daytime video
     without turning the whole blog shell into opaque cards. */
  background: rgba(8, 14, 32, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.1);
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.post-card:hover {
  background: var(--glass-hover);
  transform: translateY(-2px);
  box-shadow: 0 14px 34px rgba(2, 6, 23, 0.4);
}

.post-card:focus-visible {
  background: var(--glass-hover);
  transform: translateY(-2px);
  box-shadow: 0 14px 34px rgba(2, 6, 23, 0.4);
}

/* 加载中的骨架卡 */
.post-card.is-ghost {
  display: grid;
  gap: 12px;
  pointer-events: none;
}

.sk-title {
  width: 45%;
  height: 16px;
}

.sk-line {
  width: 92%;
  height: 12px;
}

.sk-line.is-short {
  width: 30%;
  height: 11px;
}

.post-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--text-strong);
  text-shadow: 0 1px 12px rgba(4, 10, 26, 0.38);
}

.post-title,
.post-summary,
.profile-name,
.profile-motto,
.notice-text,
.now-text,
.cat-name,
.tag-chip {
  overflow-wrap: anywhere;
}

.post-summary {
  margin-top: 6px;
  font-size: 13.5px;
  color: var(--text-normal);
  text-shadow: 0 1px 10px rgba(4, 10, 26, 0.34);
}

.post-author {
  color: var(--text-strong);
  font-weight: 600;
}

.post-meta {
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-dim);
  text-shadow: 0 1px 8px rgba(4, 10, 26, 0.3);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  gap: 8px;
}

.load-more {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}

.btn.ghost {
  min-height: 44px;
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-normal);
  cursor: pointer;
  transition: background 0.2s, color 0.2s, transform 0.25s var(--ease-spring);
}

.btn.ghost:hover:not(:disabled) {
  background: var(--glass-hover);
  color: var(--text-strong);
  transform: translateY(-1px);
}

.meta-dot {
  color: var(--text-dim);
}

/* ---------- 移动端 ---------- */
@media (max-width: 900px) {
  .topbar {
    top: 10px;
    flex-wrap: wrap;
    gap: 8px;
  }

  .brand {
    margin-right: auto;
    gap: 8px;
  }

  .brand-avatar {
    width: 36px;
    height: 36px;
  }

  .search-field {
    order: 3;
    flex-basis: 100%;
    max-width: none;
  }

  .search {
    font-size: 16px;
  }

  .filter-toggle {
    display: grid;
  }

  .columns {
    grid-template-columns: 1fr;
  }

  .sidebar {
    position: static;
    display: none;
  }

  .sidebar.is-open {
    display: flex;
    max-height: min(52dvh, 420px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .profile {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 16px;
    padding-top: 18px;
    padding-bottom: 18px;
  }

  .profile-avatar {
    width: 48px;
    height: 48px;
    border-radius: 12px;
  }

  .profile-text {
    min-width: 0;
  }

  .profile-socials {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }

  .profile-name {
    font-size: 19px;
  }

  .profile-motto {
    line-height: 1.65;
  }

  .stats-grid {
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
}

@media (max-width: 520px) {
  .blog-page {
    padding-top: 16px;
  }

  .brand-name {
    font-size: 19px;
  }

  .profile,
  .stats,
  .info,
  .posts {
    padding-left: 18px;
    padding-right: 18px;
  }

  .profile-socials {
    width: 100%;
    justify-content: flex-start;
  }

  .stats-grid {
    gap: 7px;
  }

  .stat-cell {
    padding: 13px 6px;
  }

  .stat-num {
    font-size: 23px;
  }

  .info-grid {
    grid-template-columns: 1fr;
  }

  .post-meta {
    flex-wrap: wrap;
    row-gap: 3px;
  }

  .post-card {
    padding: 16px;
  }
}
</style>
