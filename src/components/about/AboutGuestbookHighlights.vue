<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { fetchGuestbook } from '@/lib/api'
import CopyActionFeedback from '@/components/CopyActionFeedback.vue'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'
import {
  buildGuestbookFriendRoll,
  formatFeaturedGuestbookMarkdown,
  pickSpotlightGuestbookItem,
  selectFeaturedGuestbook,
  type FeaturedFilterTab,
  type FeaturedSortMode,
  type GuestbookHighlightTheme,
} from '@/lib/aboutGuestbookHighlights'
import { safeStorage } from '@/utils'

const router = useRouter()
const messages = ref<Awaited<ReturnType<typeof fetchGuestbook>>>([])
const loading = ref(true)
const loaded = ref(false)
const loadError = ref('')
let requestRevision = 0
let mounted = true
const activeTab = ref<FeaturedFilterTab>('all')
const activeTheme = ref<GuestbookHighlightTheme>('all')
const searchQuery = ref('')
const sortMode = ref<FeaturedSortMode>('score')
const spotlightSeed = ref(0)
const {
  state: copyState,
  message: copyMessage,
  manualText: copyManualText,
  copyText,
  reset: resetCopy,
} = useCopyActionFeedback()

const tabs: Array<{ id: FeaturedFilterTab; label: string }> = [
  { id: 'all', label: '全部精选' },
  { id: 'pinned', label: '站长置顶' },
  { id: 'hot', label: '高赞互动' },
  { id: 'warm', label: '暖心寄语' },
]

const themes: Array<{ id: GuestbookHighlightTheme; label: string }> = [
  { id: 'all', label: '全部主题' },
  { id: 'blessing', label: '真挚祝福' },
  { id: 'tech', label: '技术交流' },
  { id: 'design', label: '设计夸夸' },
  { id: 'daily', label: '日常打卡' },
]

function loadLocalPinnedIds(): number[] {
  try {
    const raw = safeStorage.get('tangwz:guestbook-pins')
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []
  } catch {
    return []
  }
}

function loadLocalReactions(): Record<string, Record<string, { count: number; reacted?: boolean }>> {
  try {
    const raw = safeStorage.get('tangwz:guestbook-reactions')
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function loadHighlights(): Promise<void> {
  const request = ++requestRevision
  loading.value = true
  loadError.value = ''
  try {
    const result = await fetchGuestbook()
    if (!mounted || request !== requestRevision) return
    messages.value = result
    loaded.value = true
  } catch {
    if (!mounted || request !== requestRevision) return
    loadError.value = '暂时无法加载留言精选，请检查网络后重试。'
  } finally {
    if (mounted && request === requestRevision) loading.value = false
  }
}

onMounted(() => { void loadHighlights() })
onBeforeUnmount(() => {
  mounted = false
  requestRevision++
  resetCopy()
})

const reactionsMap = computed(() => loadLocalReactions())

const summary = computed(() =>
  selectFeaturedGuestbook(messages.value, {
    pinnedIds: loadLocalPinnedIds(),
    reactions: reactionsMap.value,
    filter: activeTab.value,
    theme: activeTheme.value,
    query: searchQuery.value,
    sort: sortMode.value,
    limit: 6,
  }),
)

const friendRoll = computed(() =>
  buildGuestbookFriendRoll(messages.value, reactionsMap.value, 6),
)

const spotlightItem = computed(() =>
  pickSpotlightGuestbookItem(summary.value.items, spotlightSeed.value),
)

watch([activeTab, activeTheme, searchQuery, sortMode], () => resetCopy())

function shuffleSpotlight() {
  spotlightSeed.value += 1
}

async function copyFeaturedDigest(): Promise<void> {
  if (!loaded.value) return
  const markdown = formatFeaturedGuestbookMarkdown(summary.value)
  await copyText(markdown, {
    success: '精选留言已复制。',
    manual: '无法自动复制，请手动复制下方精选留言。',
  })
}
</script>

<template>
  <section class="glass gb-highlights">
    <div class="gb-head">
      <div>
        <div class="gb-kicker">GUESTBOOK HIGHLIGHTS · 访客回响</div>
        <h2 class="gb-title">留言精选墙</h2>
        <p class="gb-sub">
          精选来自留言板的高赞祝福、深度交流与站长置顶留言
        </p>
      </div>
      <div v-if="loaded" class="gb-stats">
        <span class="glass-chip stat-pill">
          总留言 <strong>{{ summary.totalMessages }}</strong>
        </span>
        <span class="glass-chip stat-pill">
          访客 <strong>{{ summary.uniqueAuthors }}</strong>
        </span>
        <span class="glass-chip stat-pill">
          置顶 <strong>{{ summary.pinnedCount }}</strong>
        </span>
        <span class="glass-chip stat-pill">
          回应 <strong>{{ summary.totalReactions }}</strong>
        </span>
      </div>
    </div>

    <div v-if="loaded && spotlightItem" class="gb-spotlight-bar">
      <div class="spotlight-quote">
        <span class="quote-badge">今日回响</span>
        <span class="quote-text">“{{ spotlightItem.content }}”</span>
        <span class="quote-author">—— {{ spotlightItem.nickname }} · {{ spotlightItem.themeLabel }}</span>
      </div>
      <button type="button" class="glass-chip shuffle-btn" @click="shuffleSpotlight">
        换一条留声
      </button>
    </div>

    <div v-if="loaded" class="gb-toolbar">
      <div class="gb-tabs" role="group" aria-label="留言精选筛选">
        <button
          v-for="t in tabs"
          :key="t.id"
          type="button"
          class="glass-chip tab-btn"
          :class="{ on: activeTab === t.id }"
          :aria-pressed="activeTab === t.id"
          @click="activeTab = t.id"
        >
          {{ t.label }}
        </button>
      </div>
      <div class="gb-actions">
        <button
          type="button"
          class="glass-chip go-btn"
          @click="copyFeaturedDigest"
        >
          {{ copyState === 'copied' ? '已复制精选集' : '复制精选集' }}
        </button>
        <button
          type="button"
          class="glass-chip go-btn spotlight"
          @click="router.push('/guestbook')"
        >
          前往留言板 →
        </button>
      </div>
    </div>

    <CopyActionFeedback
      v-if="loaded"
      :state="copyState"
      :message="copyMessage"
      :text="copyManualText"
      @dismiss="resetCopy"
    />

    <div v-if="loaded" class="gb-subtoolbar">
      <div class="gb-themes" role="group" aria-label="留言主题筛选">
        <button
          v-for="th in themes"
          :key="th.id"
          type="button"
          class="glass-chip theme-btn"
          :class="{ on: activeTheme === th.id }"
          :aria-pressed="activeTheme === th.id"
          @click="activeTheme = th.id"
        >
          {{ th.label }}
        </button>
      </div>
      <div class="gb-filter-inputs">
        <input
          v-model.trim="searchQuery"
          type="search"
          class="field gb-search-input"
          placeholder="搜索昵称或关键词…"
          aria-label="搜索精选留言"
        />
        <select v-model="sortMode" class="field gb-sort-select" aria-label="排序方式">
          <option value="score">按综合热度</option>
          <option value="newest">按最新时间</option>
          <option value="reactions">按互动回应</option>
        </select>
      </div>
    </div>

    <div v-if="loading" class="gb-empty" role="status" aria-live="polite">正在加载精选留言…</div>
    <div v-else-if="loadError" class="gb-empty gb-load-error" role="alert">
      <p>{{ loadError }}</p>
      <button type="button" class="glass-chip go-btn" @click="loadHighlights">重试</button>
    </div>
    <div v-else-if="loaded && !summary.items.length" class="gb-empty">
      暂无符合当前筛选的精选留言，欢迎去留言板写下第一条足迹。
    </div>
    <div v-else-if="loaded" class="gb-grid">
      <article
        v-for="item in summary.items"
        :key="item.id"
        class="gb-card spotlight"
        :class="{ 'is-pinned': item.isPinned }"
      >
        <div class="card-top">
          <div class="author-wrap">
            <span class="author-avatar">{{ item.initial }}</span>
            <div>
              <div class="author-name">{{ item.nickname }}</div>
              <div class="author-date">{{ item.dateLabel }}</div>
            </div>
          </div>
          <div class="card-badges">
            <span class="theme-pill">{{ item.themeLabel }}</span>
            <span class="badge-pill">{{ item.reasonLabel }}</span>
          </div>
        </div>

        <p class="card-excerpt">{{ item.content }}</p>

        <div class="card-foot">
          <span class="mini-tag">热度 {{ item.score }}</span>
          <span v-if="item.reactionCount + item.replyCount > 0" class="likes-pill">
            ♥ {{ item.reactionCount }} · 💬 {{ item.replyCount }}
          </span>
        </div>
      </article>
    </div>

    <div v-if="loaded && friendRoll.length" class="gb-friend-roll">
      <span class="roll-label">常客留声榜</span>
      <div class="roll-chips">
        <span
          v-for="fr in friendRoll"
          :key="fr.nickname"
          class="glass-chip roll-chip"
        >
          <span class="roll-avatar">{{ fr.initial }}</span>
          <span class="roll-name">{{ fr.nickname }}</span>
          <span class="roll-count">{{ fr.messageCount }}条</span>
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.gb-highlights {
  padding: 28px 32px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.gb-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}

.gb-kicker {
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  color: rgba(165, 180, 252, 0.85);
  font-weight: 600;
}

.gb-title {
  font-size: 1.25rem;
  font-weight: 700;
  margin-top: 4px;
}

.gb-sub {
  font-size: 0.85rem;
  color: var(--text-muted);
  margin-top: 4px;
}

.gb-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.stat-pill {
  padding: 5px 11px;
  font-size: 0.76rem;
  color: var(--text-muted);
}

.stat-pill strong {
  color: var(--text);
  margin-left: 4px;
}

.gb-spotlight-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  flex-wrap: wrap;
}

.spotlight-quote {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.82rem;
}

.quote-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.7rem;
  background: rgba(244, 114, 182, 0.16);
  color: #fbcfe8;
}

.quote-text {
  color: rgba(255, 255, 255, 0.92);
}

.quote-author {
  color: var(--text-muted);
  font-size: 0.76rem;
}

.shuffle-btn {
  padding: 4px 10px;
  font-size: 0.74rem;
  color: var(--text-muted);
  cursor: pointer;
}

.gb-toolbar,
.gb-subtoolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.gb-tabs,
.gb-themes,
.gb-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tab-btn,
.theme-btn {
  padding: 5px 12px;
  font-size: 0.78rem;
  color: var(--text-muted);
  cursor: pointer;
}

.tab-btn.on,
.theme-btn.on {
  color: #fff;
  border-color: rgba(99, 102, 241, 0.55);
  box-shadow: 0 0 16px -4px rgba(99, 102, 241, 0.45);
}

.gb-filter-inputs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.gb-search-input {
  width: 170px;
  padding: 5px 10px;
  font-size: 0.78rem;
}

.gb-sort-select {
  padding: 5px 10px;
  font-size: 0.78rem;
}

.go-btn {
  padding: 6px 13px;
  font-size: 0.78rem;
  color: #c7d2fe;
  cursor: pointer;
}

.gb-empty {
  padding: 24px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.88rem;
}

.gb-load-error p {
  margin: 0;
}

.gb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}

.gb-card {
  padding: 16px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.02);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gb-card.is-pinned {
  border-color: rgba(236, 72, 153, 0.35);
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.author-wrap {
  display: flex;
  align-items: center;
  gap: 9px;
}

.author-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.82rem;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
}

.author-name {
  font-size: 0.86rem;
  font-weight: 600;
}

.author-date {
  font-size: 0.72rem;
  color: var(--text-muted);
}

.card-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.theme-pill {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 0.68rem;
  color: #c7d2fe;
  border: 1px solid rgba(165, 180, 252, 0.28);
}

.badge-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.7rem;
  color: #f9a8d4;
  border: 1px solid rgba(236, 72, 153, 0.3);
}

.card-excerpt {
  font-size: 0.85rem;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.88);
  flex: 1;
}

.card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mini-tag {
  font-size: 0.7rem;
  color: var(--text-muted);
}

.likes-pill {
  font-size: 0.75rem;
  color: #f472b6;
  font-weight: 600;
}

.gb-friend-roll {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.roll-label {
  font-size: 0.74rem;
  color: var(--text-muted);
  font-weight: 600;
}

.roll-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.roll-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  font-size: 0.73rem;
}

.roll-avatar {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.65rem;
  background: rgba(99, 102, 241, 0.35);
  color: #fff;
}

.roll-count {
  color: var(--text-muted);
  font-size: 0.68rem;
}
</style>
