<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import PageFooter from '@/components/PageFooter.vue'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { fetchGuestbook, postGuestbook, type GuestbookMessage } from '@/lib/api'
import {
  rankHotGuestbookMessages,
  type GuestbookReactionEntry as ReactionEntry,
  type GuestbookReactionMap as ReactionMap,
} from '@/lib/guestbook-hot'
import { getRepliesFor, groupGuestbookReplies } from '@/lib/guestbook-replies'
import { safeStorage } from '@/utils'

const AVATAR_TONES = [
  'linear-gradient(135deg, #818cf8, #6366f1)',
  'linear-gradient(135deg, #f472b6, #ec4899)',
  'linear-gradient(135deg, #38bdf8, #0284c7)',
  'linear-gradient(135deg, #34d399, #059669)',
  'linear-gradient(135deg, #fbbf24, #d97706)',
  'linear-gradient(135deg, #c084fc, #9333ea)',
]

function avatarTone(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_TONES[hash % AVATAR_TONES.length]!
}

function avatarInitial(name: string): string {
  const ch = Array.from(name.trim())[0]
  return ch ? ch.toUpperCase() : '匿'
}

const REACTION_EMOJIS = ['❤️', '👍', '🎉', '🤗', '✨'] as const
const GUESTBOOK_STICKERS = [
  { key: '抱抱', token: '[抱抱]', icon: '🫂', kaomoji: '(つ´ω`)つ' },
  { key: '比心', token: '[比心]', icon: '🫶', kaomoji: '(｡･ω･｡)ﾉ♡' },
  { key: '加油', token: '[加油]', icon: '💪', kaomoji: '٩(ˊᗜˋ*)و' },
  { key: '贴贴', token: '[贴贴]', icon: '✨', kaomoji: '(˘³˘)♥' },
  { key: '打卡', token: '[打卡]', icon: '📌', kaomoji: '(•̀ᴗ•́)و' },
  { key: '干杯', token: '[干杯]', icon: '🥂', kaomoji: '( ^_^)／▼' },
] as const
const STICKER_MAP = new Map<string, (typeof GUESTBOOK_STICKERS)[number]>(
  GUESTBOOK_STICKERS.map((s) => [s.token, s]),
)
const STICKER_RE = /(\[(?:抱抱|比心|加油|贴贴|打卡|干杯)\])/g

type MessagePart =
  | { type: 'text'; value: string }
  | { type: 'sticker'; sticker: (typeof GUESTBOOK_STICKERS)[number] }

function parseMessageParts(text: string): MessagePart[] {
  const parts: MessagePart[] = []
  for (const seg of text.split(STICKER_RE)) {
    if (!seg) continue
    const sticker = STICKER_MAP.get(seg)
    if (sticker) {
      parts.push({ type: 'sticker', sticker })
    } else {
      parts.push({ type: 'text', value: seg })
    }
  }
  return parts
}

function insertSticker(token: string): void {
  const cur = content.value
  const prefix = cur && !/\s$/.test(cur) ? ' ' : ''
  const next = `${cur}${prefix}${token} `
  if (next.length <= 500) {
    content.value = next
  }
  composerInput.value?.focus()
}
const REACTIONS_KEY = 'tangwz:guestbook-reactions'
const PINS_KEY = 'tangwz:guestbook-pins'

function loadReactions(): ReactionMap {
  try {
    const raw = safeStorage.get(REACTIONS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ReactionMap) : {}
  } catch {
    return {}
  }
}

function loadPins(): number[] {
  try {
    const raw = safeStorage.get(PINS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

const reactions = ref<ReactionMap>(loadReactions())
const pinnedIds = ref<number[]>(loadPins())

function isPinned(id: number): boolean {
  return pinnedIds.value.includes(id)
}

function togglePin(id: number): void {
  if (isPinned(id)) {
    pinnedIds.value = pinnedIds.value.filter((item) => item !== id)
  } else {
    pinnedIds.value = [id, ...pinnedIds.value]
  }
  safeStorage.set(PINS_KEY, JSON.stringify(pinnedIds.value))
}

function getReaction(messageId: number, emoji: string): ReactionEntry {
  return reactions.value[String(messageId)]?.[emoji] ?? { count: 0, reacted: false }
}

function toggleReaction(messageId: number, emoji: string): void {
  const key = String(messageId)
  const current = getReaction(messageId, emoji)
  const next: ReactionEntry = current.reacted
    ? { count: Math.max(0, current.count - 1), reacted: false }
    : { count: current.count + 1, reacted: true }
  reactions.value = {
    ...reactions.value,
    [key]: {
      ...(reactions.value[key] ?? {}),
      [emoji]: next,
    },
  }
  safeStorage.set(REACTIONS_KEY, JSON.stringify(reactions.value))
}

const messages = ref<GuestbookMessage[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const refreshing = ref(false)
const filterQuery = ref('')
const selectedAuthor = ref<string | null>(null)
const wallTab = ref<'all' | 'hot'>('all')
const sortOrder = ref<'newest' | 'oldest'>('newest')
const filterMode = ref<'all' | 'pinned' | 'reacted' | 'recent'>('all')
const filterModes = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '已置顶' },
  { id: 'reacted', label: '有回应' },
  { id: 'recent', label: '近 7 天' },
] as const
const composerInput = ref<HTMLTextAreaElement | null>(null)
const wallSection = ref<HTMLElement | null>(null)

interface AvatarWallAuthor {
  nickname: string
  count: number
  latestAt: number
  latestContent: string
  tone: string
  initial: string
}

const avatarWallAuthors = computed<AvatarWallAuthor[]>(() => {
  const map = new Map<string, AvatarWallAuthor>()
  for (const m of messages.value) {
    const name = m.nickname.trim() || '匿名'
    const existing = map.get(name)
    if (!existing) {
      map.set(name, {
        nickname: name,
        count: 1,
        latestAt: m.created_at,
        latestContent: m.content,
        tone: avatarTone(name),
        initial: avatarInitial(name),
      })
    } else {
      existing.count += 1
      if (m.created_at > existing.latestAt) {
        existing.latestAt = m.created_at
        existing.latestContent = m.content
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.latestAt - a.latestAt)
})

function toggleAuthorFilter(author: string): void {
  if (selectedAuthor.value === author) {
    selectedAuthor.value = null
    return
  }
  selectedAuthor.value = author
  wallSection.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function clearAllFilters(): void {
  filterQuery.value = ''
  selectedAuthor.value = null
  filterMode.value = 'all'
}

const groupedMessages = computed(() => groupGuestbookReplies(messages.value))
const expandedThreads = ref<Record<number, boolean>>({})

function repliesFor(id: number): GuestbookMessage[] {
  return getRepliesFor(groupedMessages.value.repliesByParent, id)
}

function visibleReplies(id: number): GuestbookMessage[] {
  const list = repliesFor(id)
  if (list.length <= 2 || expandedThreads.value[id]) return list
  return list.slice(0, 2)
}

function toggleThread(id: number): void {
  expandedThreads.value = {
    ...expandedThreads.value,
    [id]: !expandedThreads.value[id],
  }
}

const filteredMessages = computed(() => {
  const q = filterQuery.value.trim().toLowerCase()
  const author = selectedAuthor.value
  let base = groupedMessages.value.topLevel
  if (author) {
    base = base.filter((m) => (m.nickname.trim() || '匿名') === author)
  }
  if (q) {
    base = base.filter((m) =>
      m.content.toLowerCase().includes(q) || m.nickname.toLowerCase().includes(q),
    )
  }
  if (filterMode.value === 'pinned') {
    base = base.filter((m) => isPinned(m.id))
  } else if (filterMode.value === 'reacted') {
    base = base.filter((m) => REACTION_EMOJIS.some((emoji) => getReaction(m.id, emoji).count > 0))
  } else if (filterMode.value === 'recent') {
    const cutoff = now.value.getTime() - 7 * 86_400_000
    base = base.filter((m) => m.created_at >= cutoff)
  }
  return sortOrder.value === 'newest' ? base : [...base].reverse()
})

const pinnedMessages = computed(() => filteredMessages.value.filter((m) => isPinned(m.id)))
const unpinnedMessages = computed(() => filteredMessages.value.filter((m) => !isPinned(m.id)))
const hotMessages = computed(() =>
  rankHotGuestbookMessages(filteredMessages.value, {
    reactions: reactions.value,
    pinnedIds: pinnedIds.value,
    nowMs: now.value.getTime(),
    limit: 5,
  }),
)

const replyTarget = ref<{ id: number; nickname: string; content: string } | null>(null)

function replyTo(message: GuestbookMessage, isNested = false): void {
  const nick = message.nickname.trim() || '匿名'
  replyTarget.value = { id: message.id, nickname: nick, content: message.content }
  if (isNested) {
    const mention = `@${nick} `
    if (!content.value.startsWith(mention)) {
      content.value = `${mention}${content.value}`.slice(0, 500)
    }
  }
  composerInput.value?.focus()
}

function cancelReply(): void {
  replyTarget.value = null
}

function savedNickname(): string {
  return safeStorage.get('tangwz:gb-nick') ?? ''
}

const nickname = ref(savedNickname())
const content = ref('')

const SENSITIVE_TERMS: Array<{ label: string; pattern: RegExp }> = [
  { label: '外链网址', pattern: /https?:\/\/|www\./i },
  { label: '引流/广告词', pattern: /(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领)/i },
  { label: '不文明用语', pattern: /(?:傻逼|操你|妈的|去死|垃圾站)/i },
]

const sensitiveHints = computed(() => {
  const text = `${nickname.value} ${content.value}`.trim()
  if (!text) return []
  return SENSITIVE_TERMS.filter((item) => item.pattern.test(text)).map((item) => item.label)
})
const posting = ref(false)
const composerError = ref('')
const composerSuccess = ref('')
let disposed = false
let loadId = 0
/** 刚发布成功的留言 id：列表里高亮一次 */
const freshId = ref<number | null>(null)

function onComposerKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    void submit()
  }
}

const now = ref(new Date())
usePausableInterval(() => {
  now.value = new Date()
}, 60_000)

async function loadMessages(): Promise<boolean> {
  const id = ++loadId
  loading.value = messages.value.length === 0
  refreshing.value = true
  try {
    const result = await fetchGuestbook()
    if (disposed || id !== loadId) return false
    messages.value = result
    loadFailed.value = false
    return true
  } catch {
    if (!disposed && id === loadId) loadFailed.value = true
    return false
  } finally {
    if (!disposed && id === loadId) {
      loading.value = false
      refreshing.value = false
    }
  }
}

onMounted(() => void loadMessages())
onUnmounted(() => {
  disposed = true
  ++loadId
})

async function submit(): Promise<void> {
  if (posting.value) return
  composerSuccess.value = ''
  if (!content.value.trim()) {
    composerError.value = '写点什么再发布吧'
    return
  }
  posting.value = true
  composerError.value = ''
  const submittedContent = content.value
  const submittedNickname = nickname.value.trim()
  const submittedParentId = replyTarget.value?.id ?? null
  const previousIds = new Set(messages.value.map((message) => message.id))
  try {
    await postGuestbook(submittedNickname, submittedContent, submittedParentId)
    if (disposed) return
    if (content.value === submittedContent) content.value = ''
    replyTarget.value = null
    composerSuccess.value = submittedParentId ? '回复已发布' : '留言已发布'
    safeStorage.set('tangwz:gb-nick', submittedNickname)
    if (await loadMessages()) {
      freshId.value = messages.value.find((message) =>
        !previousIds.has(message.id) &&
        message.content === submittedContent.trim() &&
        message.nickname === (submittedNickname || '匿名'),
      )?.id ?? null
    } else if (!disposed) {
      composerSuccess.value = '留言已发布，列表暂未刷新。'
    }
  } catch (error) {
    if (!disposed) composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    if (!disposed) posting.value = false
  }
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((now.value.getTime() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="guestbook-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <header class="gb-header enter-blur" style="--d: 0.1s">
        <h1 class="gb-title">留言板</h1>
        <p class="gb-sub">路过就留句话吧，都会被好好收着</p>
      </header>

      <!-- 发布 -->
      <section class="composer glass enter" style="--d: 0.16s" :aria-busy="posting">
        <div class="field-heading">
          <label for="guestbook-message">{{ replyTarget ? `回复 @${replyTarget.nickname}` : '留言内容' }}</label>
          <span class="heading-meta">
            <span class="hint">Ctrl / ⌘ + Enter 发布</span>
            <span id="guestbook-count" class="count" :class="{ 'is-warn': content.length >= 450 }">{{ content.length }}/500</span>
          </span>
        </div>
        <div v-if="replyTarget" class="reply-banner" role="status">
          <span class="reply-banner-text">正在回复 <strong>@{{ replyTarget.nickname }}</strong>：{{ replyTarget.content }}</span>
          <button class="reply-banner-cancel" type="button" @click="cancelReply">取消回复</button>
        </div>
        <textarea
          ref="composerInput"
          id="guestbook-message"
          v-model="content"
          class="field"
          rows="3"
          maxlength="500"
          placeholder="写点什么…"
          aria-describedby="guestbook-count"
          @keydown="onComposerKeydown"
        ></textarea>
        <p v-if="sensitiveHints.length" class="gb-sensitive-hint" role="status">
          提示：检测到可能包含{{ sensitiveHints.join('、') }}，建议文明友好交流、避免外链或广告。
        </p>
        <div class="sticker-picker" role="group" aria-label="插入表情包">
          <span class="sticker-label">表情包</span>
          <button
            v-for="s in GUESTBOOK_STICKERS"
            :key="s.key"
            type="button"
            class="sticker-btn"
            :title="`${s.key} ${s.kaomoji}`"
            :aria-label="`插入${s.key}表情包`"
            @click="insertSticker(s.token)"
          >
            <span aria-hidden="true">{{ s.icon }}</span>
            <span>{{ s.key }}</span>
          </button>
        </div>
        <div class="form-row">
          <input
            v-model="nickname"
            class="field"
            type="text"
            maxlength="20"
            placeholder="昵称（可匿名）"
            aria-label="昵称"
          />
          <button class="btn primary" type="button" :disabled="posting" @click="submit">
            {{ posting ? '发布中…' : '发布留言' }}
          </button>
        </div>
        <p v-if="composerError" class="error" role="alert">{{ composerError }}</p>
        <p v-if="composerSuccess" class="success" role="status">{{ composerSuccess }}</p>
      </section>

      <!-- 留言头像墙 -->
      <section
        v-if="!loading && avatarWallAuthors.length > 0"
        v-reveal
        class="avatar-wall glass"
        aria-label="留言头像墙"
      >
        <div class="wall-title">
          <h2>留言头像墙</h2>
          <div class="wall-actions">
            <button
              v-if="selectedAuthor"
              class="glass-chip author-filter-chip"
              type="button"
              @click="selectedAuthor = null"
            >
              <span>筛选：{{ selectedAuthor }}</span>
              <span aria-hidden="true">×</span>
            </button>
            <span class="count">{{ avatarWallAuthors.length }} 位访客</span>
          </div>
        </div>
        <div class="avatar-wall-grid" role="group" aria-label="按访客筛选留言">
          <button
            v-for="author in avatarWallAuthors"
            :key="author.nickname"
            type="button"
            class="avatar-wall-item"
            :class="{ 'is-active': selectedAuthor === author.nickname }"
            :aria-pressed="selectedAuthor === author.nickname"
            :title="`${author.nickname} · ${author.count} 条留言 · 最近 ${timeAgo(author.latestAt)}`"
            :aria-label="`筛选 ${author.nickname} 的 ${author.count} 条留言`"
            @click="toggleAuthorFilter(author.nickname)"
          >
            <span class="wall-squircle" :style="{ background: author.tone }" aria-hidden="true">
              {{ author.initial }}
            </span>
            <span v-if="author.count > 1" class="wall-count" aria-hidden="true">{{ author.count }}</span>
            <span class="wall-tooltip" role="tooltip">
              <strong>{{ author.nickname }}</strong>
              <span>{{ author.count }} 条 · {{ timeAgo(author.latestAt) }}</span>
            </span>
          </button>
        </div>
      </section>

      <!-- 留言墙 -->
      <section ref="wallSection" v-reveal class="wall glass" :aria-busy="refreshing">
        <div class="wall-title">
          <div class="wall-heading-group">
            <h2>{{ wallTab === 'hot' ? '留言热榜' : '最近留言' }}</h2>
            <div v-if="messages.length > 0" class="wall-tabs" role="tablist" aria-label="留言视图切换">
              <button
                type="button"
                role="tab"
                class="wall-tab"
                :class="{ 'is-active': wallTab === 'all' }"
                :aria-selected="wallTab === 'all'"
                @click="wallTab = 'all'"
              >
                全部留言
              </button>
              <button
                type="button"
                role="tab"
                class="wall-tab"
                :class="{ 'is-active': wallTab === 'hot' }"
                :aria-selected="wallTab === 'hot'"
                @click="wallTab = 'hot'"
              >
                留言热榜
              </button>
            </div>
          </div>
          <div class="wall-actions">
            <span v-if="!loading && (!loadFailed || messages.length)" class="count">
              {{ wallTab === 'hot' ? `Top ${hotMessages.length}` : `已显示 ${filteredMessages.length} 条` }}
            </span>
            <template v-if="!loading && messages.length > 0">
              <button
                v-for="mode in filterModes"
                :key="mode.id"
                class="sort-btn"
                type="button"
                :class="{ active: filterMode === mode.id }"
                :aria-pressed="filterMode === mode.id"
                @click="filterMode = mode.id"
              >
                {{ mode.label }}
              </button>
            </template>
            <button
              v-if="wallTab === 'all' && messages.length > 1"
              class="sort-btn"
              type="button"
              :aria-pressed="sortOrder === 'oldest'"
              @click="sortOrder = sortOrder === 'newest' ? 'oldest' : 'newest'"
            >
              {{ sortOrder === 'newest' ? '最新在前' : '最早在前' }}
            </button>
            <button
              class="icon-btn"
              type="button"
              aria-label="刷新留言"
              title="刷新留言"
              :disabled="refreshing"
              @click="loadMessages"
            >
              <svg :class="{ spinning: refreshing }" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
              </svg>
            </button>
          </div>
        </div>
        <div v-if="!loading && messages.length > 3" class="wall-search">
          <input
            v-model="filterQuery"
            class="field search-field"
            type="search"
            aria-label="搜索留言"
            placeholder="搜索留言或昵称…"
          />
          <button v-if="filterQuery" class="clear-btn" type="button" @click="filterQuery = ''">清除</button>
        </div>
        <div v-if="loading" class="sk-list" role="status" aria-label="留言加载中">
          <div v-for="n in 3" :key="n" class="sk-card">
            <div class="sk-head">
              <span class="skeleton sk-av"></span>
              <span class="skeleton sk-name"></span>
            </div>
            <span class="skeleton sk-line"></span>
            <span class="skeleton sk-line short"></span>
          </div>
        </div>
        <div v-if="!loading && loadFailed" class="empty" role="alert">
          {{ messages.length ? '留言刷新失败。' : '留言加载失败。' }}
          <button class="retry-btn" type="button" :disabled="refreshing" @click="loadMessages">重试</button>
        </div>
        <EmptyState v-if="!loading && !loadFailed && messages.length === 0" text="还没有留言，来做第一个吧" />
        <div v-else-if="!loading && messages.length > 0 && filteredMessages.length === 0" class="empty">
          没有找到匹配的留言。
          <button class="retry-btn" type="button" @click="clearAllFilters">清除筛选</button>
        </div>
        <div v-if="wallTab === 'hot' && hotMessages.length > 0" class="hot-section" aria-label="留言热榜">
          <ul class="message-list">
            <li
              v-for="(item, i) in hotMessages"
              :key="`hot-${item.message.id}`"
              v-reveal
              class="message spotlight is-hot"
              :class="{ 'is-pinned': item.isPinned, 'is-fresh': item.message.id === freshId }"
              :style="{ '--rd': `${(i % 6) * 0.05}s` }"
            >
              <div class="message-head">
                <div class="message-author">
                  <span
                    class="hot-rank"
                    :class="`is-top-${item.rank}`"
                    :aria-label="`第 ${item.rank} 名`"
                  >
                    #{{ item.rank }}
                  </span>
                  <span class="message-avatar" :style="{ background: avatarTone(item.message.nickname) }" aria-hidden="true">
                    {{ avatarInitial(item.message.nickname) }}
                  </span>
                  <span class="message-name">{{ item.message.nickname }}</span>
                  <span v-if="item.isPinned" class="pin-badge">置顶</span>
                  <span class="hot-score-badge" :title="`综合热度 ${item.score}`">
                    热度 {{ item.score }}
                    <template v-if="item.reactionCount > 0"> · {{ item.reactionCount }} 回应</template>
                  </span>
                </div>
                <div class="message-meta">
                  <span class="message-time">{{ timeAgo(item.message.created_at) }}</span>
                  <button
                    class="pin-btn"
                    :class="{ 'is-pinned': item.isPinned }"
                    type="button"
                    :aria-pressed="item.isPinned"
                    :aria-label="item.isPinned ? `取消置顶 ${item.message.nickname} 的留言` : `置顶 ${item.message.nickname} 的留言`"
                    @click="togglePin(item.message.id)"
                  >
                    {{ item.isPinned ? '取消置顶' : '置顶' }}
                  </button>
                  <button
                    class="reply-btn"
                    type="button"
                    :aria-label="`回复 ${item.message.nickname}`"
                    @click="replyTo(item.message)"
                  >
                    回复
                  </button>
                </div>
              </div>
              <p class="message-content">
                <template v-for="(part, idx) in parseMessageParts(item.message.content)" :key="idx">
                  <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                    <span aria-hidden="true">{{ part.sticker.icon }}</span>
                    <span>{{ part.sticker.key }}</span>
                  </span>
                  <template v-else>{{ part.value }}</template>
                </template>
              </p>
              <div class="message-reactions" role="group" :aria-label="`${item.message.nickname} 留言的表情回应`">
                <button
                  v-for="emoji in REACTION_EMOJIS"
                  :key="emoji"
                  type="button"
                  class="reaction-btn"
                  :class="{ 'is-reacted': getReaction(item.message.id, emoji).reacted }"
                  :aria-pressed="getReaction(item.message.id, emoji).reacted"
                  :aria-label="`${emoji} 回应 (${getReaction(item.message.id, emoji).count})`"
                  @click="toggleReaction(item.message.id, emoji)"
                >
                  <span aria-hidden="true">{{ emoji }}</span>
                  <span v-if="getReaction(item.message.id, emoji).count > 0" class="reaction-count">
                    {{ getReaction(item.message.id, emoji).count }}
                  </span>
                </button>
              </div>
            </li>
          </ul>
        </div>
        <template v-else-if="wallTab === 'all'">
        <div v-if="pinnedMessages.length > 0" class="pinned-section" aria-label="置顶留言">
          <div class="pinned-heading">
            <span class="pin-badge">置顶留言</span>
            <span class="count">{{ pinnedMessages.length }} 条</span>
          </div>
          <ul class="message-list">
            <li
              v-for="(message, i) in pinnedMessages"
              :key="`pinned-${message.id}`"
              v-reveal
              class="message spotlight is-pinned"
              :class="{ 'is-fresh': message.id === freshId }"
              :style="{ '--rd': `${(i % 6) * 0.05}s` }"
            >
              <div class="message-head">
                <div class="message-author">
                  <span class="message-avatar" :style="{ background: avatarTone(message.nickname) }" aria-hidden="true">
                    {{ avatarInitial(message.nickname) }}
                  </span>
                  <span class="message-name">{{ message.nickname }}</span>
                  <span class="pin-badge">置顶</span>
                </div>
                <div class="message-meta">
                  <span class="message-time">{{ timeAgo(message.created_at) }}</span>
                  <button
                    class="pin-btn is-pinned"
                    type="button"
                    :aria-pressed="true"
                    :aria-label="`取消置顶 ${message.nickname} 的留言`"
                    @click="togglePin(message.id)"
                  >
                    取消置顶
                  </button>
                  <button
                    class="reply-btn"
                    type="button"
                    :aria-label="`回复 ${message.nickname}`"
                    @click="replyTo(message)"
                  >
                    回复
                  </button>
                </div>
              </div>
              <p class="message-content">
                <template v-for="(part, idx) in parseMessageParts(message.content)" :key="idx">
                  <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                    <span aria-hidden="true">{{ part.sticker.icon }}</span>
                    <span>{{ part.sticker.key }}</span>
                  </span>
                  <template v-else>{{ part.value }}</template>
                </template>
              </p>
              <div class="message-reactions" role="group" :aria-label="`${message.nickname} 留言的表情回应`">
                <button
                  v-for="emoji in REACTION_EMOJIS"
                  :key="emoji"
                  type="button"
                  class="reaction-btn"
                  :class="{ 'is-reacted': getReaction(message.id, emoji).reacted }"
                  :aria-pressed="getReaction(message.id, emoji).reacted"
                  :aria-label="`${emoji} 回应 (${getReaction(message.id, emoji).count})`"
                  @click="toggleReaction(message.id, emoji)"
                >
                  <span aria-hidden="true">{{ emoji }}</span>
                  <span v-if="getReaction(message.id, emoji).count > 0" class="reaction-count">
                    {{ getReaction(message.id, emoji).count }}
                  </span>
                </button>
              </div>
              <div v-if="repliesFor(message.id).length > 0" class="reply-thread">
                <ul class="reply-list">
                  <li v-for="reply in visibleReplies(message.id)" :key="reply.id" class="reply-item">
                    <div class="reply-head">
                      <span class="reply-author">{{ reply.nickname }}</span>
                      <span class="reply-meta">
                        <span class="message-time">{{ timeAgo(reply.created_at) }}</span>
                        <button
                          class="reply-btn"
                          type="button"
                          :aria-label="`回复 ${reply.nickname}`"
                          @click="replyTo(reply, true)"
                        >
                          回复
                        </button>
                      </span>
                    </div>
                    <p class="reply-content">
                      <template v-for="(part, idx) in parseMessageParts(reply.content)" :key="idx">
                        <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                          <span aria-hidden="true">{{ part.sticker.icon }}</span>
                          <span>{{ part.sticker.key }}</span>
                        </span>
                        <template v-else>{{ part.value }}</template>
                      </template>
                    </p>
                  </li>
                </ul>
                <button
                  v-if="repliesFor(message.id).length > 2"
                  class="reply-toggle"
                  type="button"
                  @click="toggleThread(message.id)"
                >
                  {{ expandedThreads[message.id] ? '收起回复' : `展开全部 ${repliesFor(message.id).length} 条回复` }}
                </button>
              </div>
            </li>
          </ul>
        </div>
        <ul v-if="unpinnedMessages.length > 0" class="message-list">
          <li
            v-for="(message, i) in unpinnedMessages"
            :key="message.id"
            v-reveal
            class="message spotlight"
            :class="{ 'is-fresh': message.id === freshId }"
            :style="{ '--rd': `${(i % 6) * 0.05}s` }"
          >
            <div class="message-head">
              <div class="message-author">
                <span class="message-avatar" :style="{ background: avatarTone(message.nickname) }" aria-hidden="true">
                  {{ avatarInitial(message.nickname) }}
                </span>
                <span class="message-name">{{ message.nickname }}</span>
              </div>
              <div class="message-meta">
                <span class="message-time">{{ timeAgo(message.created_at) }}</span>
                <button
                  class="pin-btn"
                  type="button"
                  :aria-pressed="false"
                  :aria-label="`置顶 ${message.nickname} 的留言`"
                  @click="togglePin(message.id)"
                >
                  置顶
                </button>
                <button
                  class="reply-btn"
                  type="button"
                  :aria-label="`回复 ${message.nickname}`"
                  @click="replyTo(message)"
                >
                  回复
                </button>
              </div>
            </div>
            <p class="message-content">{{ message.content }}</p>
            <div class="message-reactions" role="group" :aria-label="`${message.nickname} 留言的表情回应`">
              <button
                v-for="emoji in REACTION_EMOJIS"
                :key="emoji"
                type="button"
                class="reaction-btn"
                :class="{ 'is-reacted': getReaction(message.id, emoji).reacted }"
                :aria-pressed="getReaction(message.id, emoji).reacted"
                :aria-label="`${emoji} 回应 (${getReaction(message.id, emoji).count})`"
                @click="toggleReaction(message.id, emoji)"
              >
                <span aria-hidden="true">{{ emoji }}</span>
                <span v-if="getReaction(message.id, emoji).count > 0" class="reaction-count">
                  {{ getReaction(message.id, emoji).count }}
                </span>
              </button>
            </div>
            <div v-if="repliesFor(message.id).length > 0" class="reply-thread">
              <ul class="reply-list">
                <li v-for="reply in visibleReplies(message.id)" :key="reply.id" class="reply-item">
                  <div class="reply-head">
                    <span class="reply-author">{{ reply.nickname }}</span>
                    <span class="reply-meta">
                      <span class="message-time">{{ timeAgo(reply.created_at) }}</span>
                      <button
                        class="reply-btn"
                        type="button"
                        :aria-label="`回复 ${reply.nickname}`"
                        @click="replyTo(reply, true)"
                      >
                        回复
                      </button>
                    </span>
                  </div>
                  <p class="reply-content">{{ reply.content }}</p>
                </li>
              </ul>
              <button
                v-if="repliesFor(message.id).length > 2"
                class="reply-toggle"
                type="button"
                @click="toggleThread(message.id)"
              >
                {{ expandedThreads[message.id] ? '收起回复' : `展开全部 ${repliesFor(message.id).length} 条回复` }}
              </button>
            </div>
          </li>
        </ul>
        </template>
      </section>

      <PageFooter class="enter" style="--d: 0.3s" />
      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.guestbook-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 4vh 16px 0;
}

.container {
  width: min(680px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  align-content: start;
}

.gb-title {
  font-size: 30px;
  font-weight: 700;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.gb-sub {
  margin-top: 4px;
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.72);
}

.composer {
  padding: 20px 24px;
  display: grid;
  gap: 12px;
}

.field-heading,
.wall-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  color: var(--text-strong);
  font-weight: 600;
}

.field-heading { font-size: 15px; flex-wrap: wrap; }

.heading-meta,
.wall-actions {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.hint {
  font-size: 11.5px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.6);
}

.form-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
}

.form-row .field {
  min-width: 0;
  min-height: 44px;
  width: 100%;
}

.field {
  width: 100%;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(2, 6, 23, 0.25);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--text-strong);
}

.field::placeholder { color: rgba(255, 255, 255, 0.54); }

.field:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

textarea.field { resize: vertical; line-height: 1.7; }
.gb-sensitive-hint {
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.28);
}

.count {
  flex-shrink: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.68);
  font-variant-numeric: tabular-nums;
  font-weight: 400;
}

.count.is-warn {
  color: var(--accent-pink);
  font-weight: 600;
}

.btn {
  min-height: 44px;
  padding: 9px 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    0 6px 18px rgba(99, 102, 241, 0.4);
  transition: filter 0.2s, transform 0.25s var(--ease-spring);
}

.btn:hover:not(:disabled) { filter: brightness(1.08); transform: translateY(-1px); }
.btn:disabled { opacity: 0.55; cursor: wait; }

.icon-btn,
.clear-btn {
  min-width: 44px;
  min-height: 44px;
  padding: 0 10px;
  display: inline-grid;
  place-items: center;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 12.5px;
  cursor: pointer;
}

.icon-btn:hover:not(:disabled),
.clear-btn:hover {
  color: var(--text-strong);
  border-color: rgba(255, 255, 255, 0.24);
}

.spinning { animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.wall-search {
  display: flex;
  gap: 8px;
}

.search-field { min-height: 44px; }

.error { color: var(--danger); background: rgba(127, 29, 29, 0.18); }
.success { color: var(--success); background: rgba(6, 78, 59, 0.2); }

.error,
.success {
  padding: 6px 10px;
  border-inline-start: 2px solid currentColor;
  font-size: 13px;
}

.retry-btn {
  min-height: 44px;
  padding: 0 10px;
  border: none;
  background: none;
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.wall {
  padding: 22px 26px;
  display: grid;
  gap: 14px;
}

.wall-title h2 { font-size: 17px; }
.empty { color: rgba(255, 255, 255, 0.7); font-size: 13.5px; }

.sk-list,
.message-list {
  list-style: none;
  display: grid;
  gap: 10px;
}

.sk-card,
.message {
  min-width: 0;
  padding: 14px 16px;
  border-radius: var(--radius-chip);
  background: rgba(8, 14, 32, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: background 0.25s, border-color 0.25s;
}

.sk-card { display: grid; gap: 10px; }
.sk-head { display: flex; align-items: center; gap: 10px; }
.sk-av { width: 28px; height: 28px; border-radius: 50%; }
.sk-name { width: 96px; height: 14px; }
.sk-line { width: 100%; height: 14px; }
.sk-line.short { width: 64%; }

.message:hover { border-color: rgba(255, 255, 255, 0.16); }

.message-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  gap: 6px 10px;
}

.message-author {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.message-avatar {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.12);
}

.message-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--accent-soft);
}

.message-time {
  font-size: 12px;
  color: var(--text-normal);
}

.message-content {
  margin-top: 8px;
  font-size: 15.5px;
  color: var(--text-strong);
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 560px) {
  .composer,
  .wall { padding-left: 16px; padding-right: 16px; }
  .form-row { gap: 8px; }
  .field { font-size: 16px; }
  .btn { padding: 9px 14px; }
}

@media (max-width: 360px) {
  .hint { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .spinning { animation: none; }
}
.sort-btn,.reply-btn,.pin-btn,.reaction-btn{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:var(--text-muted);font-size:12px;padding:2px 8px;border-radius:999px;cursor:pointer;transition:transform .2s var(--ease-spring),color .2s,border-color .2s,background .2s}
.sort-btn:hover,.reply-btn:hover,.pin-btn:hover,.reaction-btn:hover{color:var(--text);border-color:rgba(255,255,255,.28)}
.pin-btn.is-pinned{color:#f9a8d4;border-color:rgba(244,114,182,.45);background:rgba(244,114,182,.14)}
.message-meta,.pinned-heading,.message-reactions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pinned-section{display:grid;gap:10px;padding:12px;border-radius:var(--radius-chip);background:rgba(244,114,182,.06);border:1px solid rgba(244,114,182,.22)}
.pinned-heading{justify-content:space-between}
.pin-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;color:#fbcfe8;background:rgba(236,72,153,.22);border:1px solid rgba(244,114,182,.35)}
.message.is-pinned{border-color:rgba(244,114,182,.28);background:rgba(24,16,42,.38)}
.message-reactions{margin-top:10px;gap:6px}
.reaction-btn{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;color:var(--text-normal)}
.reaction-btn:hover{transform:translateY(-1px)}
.reaction-btn.is-reacted{border-color:rgba(129,140,248,.55);background:rgba(99,102,241,.22);color:var(--text-strong)}
.reaction-btn:focus-visible,.pin-btn:focus-visible,.reply-btn:focus-visible,.sort-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.reaction-count{font-size:11.5px;font-variant-numeric:tabular-nums}

.avatar-wall {
  padding: 20px 24px;
  display: grid;
  gap: 14px;
}

.avatar-wall-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.avatar-wall-item {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3px;
  border-radius: 15px;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  transition: transform 0.2s var(--ease-spring), border-color 0.2s, box-shadow 0.2s;
}

.avatar-wall-item:hover {
  transform: translateY(-2px) scale(1.04);
}

.avatar-wall-item.is-active {
  border-color: rgba(244, 114, 182, 0.7);
  box-shadow: 0 0 0 2px rgba(244, 114, 182, 0.24);
}

.avatar-wall-item:focus-visible,
.author-filter-chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.wall-squircle {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  font-size: 16px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 4px 12px rgba(0, 0, 0, 0.18);
}

.wall-count {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: var(--text-strong);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.wall-tooltip {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translateX(-50%) translateY(4px);
  padding: 5px 9px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: var(--text-strong);
  font-size: 11.5px;
  white-space: nowrap;
  display: grid;
  gap: 1px;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  z-index: 10;
  transition: opacity 0.16s, transform 0.16s;
}

.wall-tooltip span {
  color: var(--text-muted);
  font-size: 10.5px;
}

.avatar-wall-item:hover .wall-tooltip,
.avatar-wall-item:focus-visible .wall-tooltip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

.author-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  font-size: 12px;
  color: var(--text-strong);
  cursor: pointer;
}
.wall-heading-group {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.wall-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.wall-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
  transition: color 0.18s ease, background 0.18s ease;
}

.wall-tab:hover {
  color: var(--text);
}

.wall-tab.is-active {
  color: #fff;
  background: rgba(99, 102, 241, 0.36);
}

.hot-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--text);
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.14);
}

.hot-rank.is-top-1 {
  color: #fef08a;
  background: rgba(234, 179, 8, 0.24);
  border-color: rgba(250, 204, 21, 0.45);
}

.hot-rank.is-top-2 {
  color: #e2e8f0;
  background: rgba(148, 163, 184, 0.24);
  border-color: rgba(203, 213, 225, 0.42);
}

.hot-rank.is-top-3 {
  color: #fed7aa;
  background: rgba(249, 115, 22, 0.22);
  border-color: rgba(251, 146, 60, 0.4);
}

.hot-score-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.reply-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.28);
  font-size: 12px;
}

.reply-banner-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}

.reply-banner-cancel,
.reply-toggle {
  border: 0;
  background: transparent;
  color: #a5b4fc;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
  flex-shrink: 0;
}

.reply-thread {
  margin-top: 10px;
  padding-left: 12px;
  border-left: 2px solid rgba(255, 255, 255, 0.12);
}

.reply-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.reply-item {
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
}

.reply-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.reply-author {
  font-size: 13px;
  font-weight: 600;
}

.reply-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.reply-content {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--text);
  white-space: pre-wrap;
  word-break: break-word;
}

.reply-toggle {
  margin-top: 6px;
}

.sticker-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}

.sticker-label {
  font-size: 12px;
  color: var(--text-dim);
}

.sticker-btn,
.gb-sticker-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text);
  font-size: 12px;
  line-height: 1.4;
}

.sticker-btn {
  cursor: pointer;
  transition: background 0.2s var(--ease-spring), border-color 0.2s;
}

.sticker-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.28);
}

.gb-sticker-badge {
  margin: 0 2px;
  vertical-align: middle;
  background: rgba(236, 72, 153, 0.14);
  border-color: rgba(236, 72, 153, 0.32);
}

</style>
