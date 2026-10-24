<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import SocialLinks from '@/components/SocialLinks.vue'
import { blogConfig, coupleConfig } from '@/config'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { fetchPosts, type PostSummary } from '@/lib/api'

const siteConfig = useSiteConfig()

const posts = ref<PostSummary[]>([])
const loading = ref(true)
const errorText = ref('')
const search = ref('')
const activeTag = ref('')

const now = ref(new Date())
let timer: number | undefined
timer = window.setInterval(() => {
  now.value = new Date()
}, 60_000)
onUnmounted(() => window.clearInterval(timer))

onMounted(async () => {
  try {
    posts.value = (await fetchPosts(50)).posts
  } catch {
    errorText.value = '文章服务暂时不可用，稍后再来看看。'
  } finally {
    loading.value = false
  }
})

/** 展开后的标签计数 */
const allTags = computed(() => {
  const counts = new Map<string, number>()
  for (const post of posts.value) {
    for (const tag of post.tags.split(',')) {
      const name = tag.trim()
      if (!name) continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
})

const filteredPosts = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return posts.value.filter((post) => {
    if (activeTag.value && !post.tags.split(',').map((t) => t.trim()).includes(activeTag.value)) {
      return false
    }
    if (!keyword) return true
    return (
      post.title.toLowerCase().includes(keyword) ||
      post.summary.toLowerCase().includes(keyword) ||
      post.tags.toLowerCase().includes(keyword)
    )
  })
})

function toggleTag(name: string): void {
  activeTag.value = activeTag.value === name ? '' : name
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

function daysSince(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const since = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1)
  const diff = now.value.setHours(0, 0, 0, 0) - since.setHours(0, 0, 0, 0)
  return Math.max(1, Math.floor(diff / 86_400_000) + 1)
}

const runDays = computed(() => daysSince(blogConfig.since))
const loveDays = computed(() => daysSince(coupleConfig.anniversary))

const latestUpdate = computed(() => {
  if (posts.value.length === 0) return '—'
  const latest = Math.max(...posts.value.map((p) => p.updated_at))
  return formatDate(latest)
})
</script>

<template>
  <div class="blog-page">
    <main class="shell">
      <!-- 顶栏：品牌（隐藏管理入口）+ 搜索 + 回主页/情侣空间 -->
      <header class="topbar glass enter" style="--d: 0.05s">
        <RouterLink class="brand" to="/admin" aria-label="管理">
          <img v-if="siteConfig.avatar" class="brand-avatar" :src="siteConfig.avatar" alt="" />
          <span class="brand-name">Blog</span>
        </RouterLink>
        <input
          v-model="search"
          class="search"
          type="search"
          placeholder="搜索文章…"
          aria-label="搜索文章"
        />
        <RouterLink class="icon-btn" to="/love" aria-label="情侣空间" title="情侣空间">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 3 12.28 3 8.5 3 5.42 5.42 3 8.5 3c1.74 0 3.41.81 4.5 2.09C13.91 3.81 15.58 3 17.32 3 20.4 3 22.9 5.42 22.9 8.5c0 3.78-2.4 6.86-7.55 11.54L12 21.35z" />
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
        <aside class="sidebar glass enter" style="--d: 0.12s">
          <nav class="side-nav">
            <RouterLink class="side-link" to="/tangwz">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" /></svg>
              Tangwz 主页
            </RouterLink>
            <RouterLink class="side-link" to="/love">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 3 12.28 3 8.5 3 5.42 5.42 3 8.5 3c1.74 0 3.41.81 4.5 2.09C13.91 3.81 15.58 3 17.32 3 20.4 3 22.9 5.42 22.9 8.5c0 3.78-2.4 6.86-7.55 11.54L12 21.35z" /></svg>
              情侣空间
            </RouterLink>
            <a class="side-link" href="https://github.com/" target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>
              GitHub
            </a>
          </nav>

          <div class="side-section">
            <h3 class="side-title">分类</h3>
            <p v-if="allTags.length === 0" class="side-empty">暂无</p>
            <button
              v-for="tag in allTags"
              :key="tag.name"
              class="cat-row"
              :class="{ 'is-active': activeTag === tag.name }"
              type="button"
              @click="toggleTag(tag.name)"
            >
              <span class="cat-name">{{ tag.name }}</span>
              <span class="cat-count">{{ tag.count }}</span>
            </button>
          </div>

          <div class="side-section">
            <h3 class="side-title">标签</h3>
            <div class="tag-chips">
              <button
                v-for="tag in allTags"
                :key="tag.name"
                class="tag-chip"
                :class="{ 'is-active': activeTag === tag.name }"
                type="button"
                @click="toggleTag(tag.name)"
              >
                {{ tag.name }}
              </button>
            </div>
          </div>

          <div class="side-now">
            <h3 class="side-title">此刻</h3>
            <p class="now-text">{{ blogConfig.now }}</p>
          </div>
        </aside>

        <!-- 主区 -->
        <div class="main">
          <!-- 个人卡 -->
          <section class="profile glass enter" style="--d: 0.16s">
            <img v-if="siteConfig.avatar" class="profile-avatar" :src="siteConfig.avatar" alt="" />
            <div class="profile-text">
              <h1 class="profile-name">{{ siteConfig.name }} の Blog</h1>
              <p class="profile-motto">「{{ siteConfig.quote }}」</p>
            </div>
            <SocialLinks class="profile-socials" />
          </section>

          <!-- 统计 -->
          <section class="stats glass enter" style="--d: 0.22s">
            <div class="stat">
              <span class="stat-num">{{ posts.length }}</span>
              <span class="stat-label">文章</span>
            </div>
            <div class="stat">
              <span class="stat-num">{{ allTags.length }}</span>
              <span class="stat-label">标签</span>
            </div>
            <div class="stat">
              <span class="stat-num">{{ runDays }}</span>
              <span class="stat-label">运行天数</span>
            </div>
            <div class="stat">
              <span class="stat-num">{{ loveDays }}</span>
              <span class="stat-label">在一起</span>
            </div>
          </section>

          <!-- 站点信息 -->
          <section class="info glass enter" style="--d: 0.28s">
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
              <div class="info-cell">
                <span class="info-label">博客主题</span>
                <span class="info-value">Tangwz Glass</span>
              </div>
            </div>
          </section>

          <!-- 建站历程 -->
          <section class="history glass enter" style="--d: 0.34s">
            <h2 class="section-title">建站历程</h2>
            <ul class="history-list">
              <li v-for="(line, index) in blogConfig.history" :key="index" class="history-item">
                <span class="history-dot" aria-hidden="true"></span>
                <span class="history-text">{{ line }}</span>
              </li>
            </ul>
          </section>

          <!-- 文章列表 -->
          <section class="posts glass enter" style="--d: 0.4s">
            <header class="posts-header">
              <h2 class="section-title">全部文章</h2>
              <span class="posts-count">
                {{ filteredPosts.length }} 篇
                <template v-if="activeTag">· {{ activeTag }}</template>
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

            <p v-if="loading" class="state">加载中…</p>
            <p v-else-if="errorText" class="state">{{ errorText }}</p>
            <p v-else-if="filteredPosts.length === 0" class="state">没有匹配的文章。</p>
            <ul v-else class="post-list">
              <li v-for="post in filteredPosts" :key="post.slug">
                <RouterLink class="post-card" :to="`/blog/${post.slug}`">
                  <h3 class="post-title">{{ post.title }}</h3>
                  <p v-if="post.summary" class="post-summary">{{ post.summary }}</p>
                  <p class="post-meta">
                    <span>{{ formatDate(post.created_at) }}</span>
                    <template v-if="post.tags">
                      <span class="meta-dot" aria-hidden="true">·</span>
                      <span>{{ post.tags.split(',').map((t) => t.trim()).filter(Boolean).join(' / ') }}</span>
                    </template>
                  </p>
                </RouterLink>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.blog-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 4vh 16px 5vh;
}

.shell {
  width: min(1180px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 20px;
}

/* ---------- 顶栏 ---------- */
.topbar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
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

.search {
  flex: 1;
  max-width: 460px;
  margin: 0 auto;
  padding: 9px 16px;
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

.icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-normal);
  transition:
    background 0.2s,
    color 0.2s;
}

.icon-btn:hover {
  background: var(--glass-hover);
  color: var(--text-strong);
}

/* ---------- 双栏 ---------- */
.columns {
  display: grid;
  grid-template-columns: 264px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

/* ---------- 侧栏 ---------- */
.sidebar {
  padding: 18px;
  display: grid;
  gap: 18px;
  position: sticky;
  top: 24px;
}

.side-nav {
  display: grid;
  gap: 4px;
}

.side-link {
  display: flex;
  align-items: center;
  gap: 10px;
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
  letter-spacing: 0.08em;
}

.side-empty {
  font-size: 12.5px;
  color: var(--text-dim);
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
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
  min-width: 200px;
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
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  padding: 20px 10px;
}

.stat {
  display: grid;
  justify-items: center;
  gap: 2px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
}

.stat:last-child {
  border-right: none;
}

.stat-num {
  font-size: 26px;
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
  letter-spacing: 0.08em;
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

.history {
  padding: 22px 26px;
  display: grid;
  gap: 14px;
}

.history-list {
  list-style: none;
  display: grid;
  gap: 12px;
}

.history-item {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.history-dot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 8px rgba(129, 140, 248, 0.6);
  transform: translateY(-2px);
}

.history-text {
  font-size: 14px;
  color: var(--text-normal);
  line-height: 1.7;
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
  gap: 12px;
}

.posts-count {
  font-size: 12.5px;
  color: var(--text-dim);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.clear-btn {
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
  padding: 20px;
  text-align: center;
  color: var(--text-dim);
}

.post-list {
  list-style: none;
  display: grid;
  gap: 14px;
}

.post-card {
  display: block;
  padding: 18px 22px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring);
}

.post-card:hover {
  background: var(--glass-hover);
  transform: translateY(-2px);
}

.post-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--text-strong);
}

.post-summary {
  margin-top: 6px;
  font-size: 13.5px;
  color: var(--text-normal);
}

.post-meta {
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-dot {
  color: var(--text-dim);
}

/* ---------- 移动端 ---------- */
@media (max-width: 900px) {
  .columns {
    grid-template-columns: 1fr;
  }

  .sidebar {
    position: static;
  }

  .stats {
    grid-template-columns: repeat(2, 1fr);
    gap: 14px 0;
  }

  .stat:nth-child(2) {
    border-right: none;
  }
}
</style>
