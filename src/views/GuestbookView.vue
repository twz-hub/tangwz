<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import PageFooter from '@/components/PageFooter.vue'
import GuestbookThreadNode from '@/components/guestbook/GuestbookThreadNode.vue'
import { fetchGuestbook, postGuestbook, type GuestbookMessage } from '@/lib/api'
import { getRepliesFor, groupGuestbookReplies } from '@/lib/guestbook-replies'
import { selectVisibleGuestbookThreads } from '@/lib/guestbook-filters'
import {
  MODERATION_HIDE_WALL_STORAGE_KEY,
  MODERATION_STATE_STORAGE_KEY,
  filterModeratedMessages,
  type ModerationStateMap,
} from '@/lib/guestbook-moderation'
import {
  GUESTBOOK_STICKERS_V2,
  parseGuestbookStickers as parseMessageParts,
} from '@/lib/guestbook-stickers'
import { safeStorage } from '@/utils'

const GuestbookModerationPanel = defineAsyncComponent(() => import('@/components/guestbook/GuestbookModerationPanel.vue'))
const route = useRoute()
const showModeration = computed(() => route.query.moderation === '1')
const GUESTBOOK_STICKERS = GUESTBOOK_STICKERS_V2.slice(0, 6)

const messages = ref<GuestbookMessage[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const refreshing = ref(false)
const nickname = ref(safeStorage.get('tangwz:gb-nick') ?? '')
const content = ref('')
const posting = ref(false)
const composerInput = ref<HTMLTextAreaElement | null>(null)
const composerError = ref('')
const composerSuccess = ref('')
const replyTarget = ref<GuestbookMessage | null>(null)
let disposed = false
let loadId = 0

function loadModerationMap(): ModerationStateMap {
  try {
    const raw = safeStorage.get(MODERATION_STATE_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

const moderationMap = ref<ModerationStateMap>(loadModerationMap())
const hideFlaggedOnWall = ref(safeStorage.get(MODERATION_HIDE_WALL_STORAGE_KEY) !== '0')
const groupedMessages = computed(() => groupGuestbookReplies(messages.value))
const visibleThreads = computed(() => {
  const visibleIds = new Set(filterModeratedMessages(messages.value, moderationMap.value, {
    includePending: !hideFlaggedOnWall.value,
  }).map((message) => message.id))
  return selectVisibleGuestbookThreads(groupedMessages.value, (message) => visibleIds.has(message.id))
})

function repliesFor(id: number): GuestbookMessage[] {
  return getRepliesFor(visibleThreads.value.repliesByParent, id)
}

function updateModerationMap(next: ModerationStateMap): void {
  moderationMap.value = next
  safeStorage.set(MODERATION_STATE_STORAGE_KEY, JSON.stringify(next))
}

function updateHideFlagged(value: boolean): void {
  hideFlaggedOnWall.value = value
  safeStorage.set(MODERATION_HIDE_WALL_STORAGE_KEY, value ? '1' : '0')
}

function onModeratedDeleted(ids: number[]): void {
  const deletedIds = new Set(ids)
  messages.value = messages.value.filter((message) => !deletedIds.has(message.id))
}

function insertSticker(token: string): void {
  const prefix = content.value && !/\s$/.test(content.value) ? ' ' : ''
  const next = `${content.value}${prefix}${token} `
  if (next.length <= 500) content.value = next
  composerInput.value?.focus()
}

function replyTo(message: GuestbookMessage, isNested = false): void {
  replyTarget.value = message
  if (isNested) {
    const mention = `@${message.nickname.trim() || '匿名'} `
    if (!content.value.startsWith(mention)) content.value = `${mention}${content.value}`.slice(0, 500)
  }
  composerInput.value?.focus()
}

function cancelReply(): void {
  replyTarget.value = null
}

function onComposerKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    void submit()
  }
}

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
  const submittedTarget = replyTarget.value
  const submittedParentId = submittedTarget?.id ?? null
  const publishedLabel = submittedParentId ? '回复' : '留言'
  try {
    await postGuestbook(submittedNickname, submittedContent, submittedParentId)
    if (disposed) return
    if (content.value === submittedContent && replyTarget.value === submittedTarget) {
      content.value = ''
      replyTarget.value = null
    }
    composerSuccess.value = `${publishedLabel}已发布`
    safeStorage.set('tangwz:gb-nick', submittedNickname)
    if (!await loadMessages() && !disposed) {
      composerSuccess.value = `${publishedLabel}已发布，列表暂未刷新。`
    }
  } catch (error) {
    if (!disposed) composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    if (!disposed) posting.value = false
  }
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
}
</script>

<template>
  <div class="guestbook-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <header class="gb-header enter-blur" style="--d: 0.1s">
        <h1 class="gb-title">留言板</h1>
      </header>

      <section class="composer glass enter" style="--d: 0.16s" :aria-busy="posting" aria-labelledby="guestbook-compose-title">
        <div class="field-heading">
          <h2 id="guestbook-compose-title">写留言</h2>
          <span id="guestbook-count" class="count" :class="{ 'is-warn': content.length >= 450 }">{{ content.length }}/500</span>
        </div>
        <div v-if="replyTarget" class="reply-banner" role="status">
          <span class="reply-banner-text">回复 <strong>@{{ replyTarget.nickname.trim() || '匿名' }}</strong>：{{ replyTarget.content }}</span>
          <button class="text-btn" type="button" @click="cancelReply">取消回复</button>
        </div>
        <label class="sr-only" for="guestbook-message">留言内容</label>
        <textarea
          ref="composerInput"
          id="guestbook-message"
          v-model="content"
          class="field"
          rows="4"
          maxlength="500"
          placeholder="写点什么…"
          aria-describedby="guestbook-count"
          @keydown="onComposerKeydown"
        ></textarea>
        <div class="sticker-picker" role="group" aria-label="插入表情包">
          <button
            v-for="sticker in GUESTBOOK_STICKERS"
            :key="sticker.key"
            type="button"
            class="sticker-btn"
            :aria-label="`插入${sticker.key}表情包`"
            @click="insertSticker(sticker.token)"
          >
            <span aria-hidden="true">{{ sticker.icon }}</span>
            <span>{{ sticker.key }}</span>
          </button>
        </div>
        <div class="form-row">
          <label class="sr-only" for="guestbook-nickname">昵称</label>
          <input
            id="guestbook-nickname"
            v-model="nickname"
            class="field"
            type="text"
            autocomplete="nickname"
            maxlength="20"
            placeholder="昵称（可匿名）"
            aria-label="昵称"
          />
          <button class="publish-btn" type="button" :disabled="posting" @click="submit">
            {{ posting ? '发布中…' : '发布留言' }}
          </button>
        </div>
        <p v-if="composerError" class="error" role="alert">{{ composerError }}</p>
        <p v-if="composerSuccess" class="success" role="status">{{ composerSuccess }}</p>
      </section>

      <section class="wall glass enter" style="--d: 0.22s" :aria-busy="refreshing" aria-labelledby="guestbook-list-title">
        <div class="wall-title">
          <h2 id="guestbook-list-title">最近留言</h2>
          <button class="icon-btn" type="button" aria-label="刷新留言" title="刷新留言" :disabled="refreshing" @click="loadMessages">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
            </svg>
          </button>
        </div>
        <p v-if="loading" class="guestbook-page-loading" role="status" aria-label="留言加载中" aria-live="polite" aria-atomic="true">正在读取留言…</p>
        <div v-if="!loading && loadFailed" class="empty" role="alert">
          {{ messages.length ? '留言刷新失败。' : '留言加载失败。' }}
          <button class="text-btn" type="button" :disabled="refreshing" @click="loadMessages">重试</button>
        </div>
        <EmptyState v-if="!loading && !loadFailed && visibleThreads.topLevel.length === 0" text="还没有留言，来做第一个吧" />
        <ul v-if="visibleThreads.topLevel.length > 0" class="message-list" aria-label="留言列表">
          <li v-for="message in visibleThreads.topLevel" :key="message.id" :data-message-id="message.id" class="message">
            <div class="message-head">
              <strong class="message-name">{{ message.nickname.trim() || '匿名' }}</strong>
              <div class="message-meta">
                <time class="message-time" :datetime="new Date(message.created_at).toISOString()">{{ formatDate(message.created_at) }}</time>
                <button class="text-btn" type="button" :aria-label="`回复 ${message.nickname.trim() || '匿名'}`" @click="replyTo(message)">回复</button>
              </div>
            </div>
            <p class="message-content">
              <template v-for="(part, index) in parseMessageParts(message.content)" :key="index">
                <span v-if="part.type === 'sticker'" class="gb-sticker-badge" :title="part.sticker.kaomoji">
                  <span aria-hidden="true">{{ part.sticker.icon }}</span>
                  <span>{{ part.sticker.key }}</span>
                </span>
                <template v-else>{{ part.value }}</template>
              </template>
            </p>
            <GuestbookThreadNode
              v-if="repliesFor(message.id).length > 0"
              :root-message="message"
              :replies="repliesFor(message.id)"
              :format-date="formatDate"
              @reply="replyTo"
            />
          </li>
        </ul>
      </section>

      <section v-if="showModeration" class="moderation glass" aria-labelledby="guestbook-moderation-title">
        <h2 id="guestbook-moderation-title">留言审核</h2>
        <GuestbookModerationPanel
          :messages="messages"
          :moderation-map="moderationMap"
          :hide-flagged-on-wall="hideFlaggedOnWall"
          @update:moderation-map="updateModerationMap"
          @update:hide-flagged-on-wall="updateHideFlagged"
          @deleted="onModeratedDeleted"
          @refresh="loadMessages"
        />
      </section>

      <PageFooter class="enter" style="--d: 0.3s" />
      <BackTop />
    </main>
  </div>
</template>

<style scoped>
.guestbook-page {
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  padding: 4vh 24px 0;
}

.container {
  display: grid;
  width: min(1080px, 100%);
  min-width: 0;
  margin: 0 auto;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
  align-content: start;
}

.gb-header { padding: 8px 4px; }
.gb-title {
  font-size: clamp(28px, 4vw, 36px);
  font-weight: 700;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
}

.composer, .wall, .moderation {
  display: grid;
  min-width: 0;
  padding: 28px 32px;
  gap: 20px;
}

.field-heading, .wall-title, .message-head, .reply-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

h2 { font-size: 18px; font-weight: 600; color: var(--text-strong); }
.count, .message-time { font-size: 13px; color: rgba(255, 255, 255, .82); font-variant-numeric: tabular-nums; }
.count.is-warn { color: var(--accent-pink); }
.field {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid var(--glass-border);
  background: rgba(2, 6, 23, .18);
  color: var(--text-strong);
  font: inherit;
}
.field::placeholder { color: var(--text-normal); }
textarea.field { resize: vertical; line-height: 1.85; }
.form-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; }
.sticker-picker { display: flex; min-width: 0; gap: 8px; overflow-x: auto; padding: 4px; margin: -4px; }
.sticker-btn, .publish-btn, .icon-btn, .text-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  border-radius: 12px;
  color: var(--text-normal);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.sticker-btn { flex: 0 0 auto; gap: 6px; padding: 0 12px; border: 1px solid var(--glass-border); background: rgba(255, 255, 255, .04); }
.publish-btn { padding: 0 24px; border: 1px solid rgba(255, 255, 255, .25); background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef); color: #fff; font-weight: 600; }
.icon-btn { padding: 0; border: 1px solid var(--glass-border); background: rgba(255, 255, 255, .04); }
.text-btn { padding: 0 8px; border: 0; background: transparent; color: var(--accent-soft); white-space: nowrap; }
button:disabled { opacity: .55; cursor: wait; }
.message-list { display: grid; list-style: none; margin: 0; padding: 0; gap: 20px; }
.message { min-width: 0; padding: 22px 24px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, .1); background: rgba(255, 255, 255, .025); }
.message-head { flex-wrap: wrap; }
.message-name { min-width: 0; font-size: 15px; color: var(--accent-soft); overflow-wrap: anywhere; }
.message-meta { display: flex; align-items: center; gap: 16px; margin-inline-start: auto; }
.message-content { margin-top: 8px; color: var(--text-strong); font-size: 16px; line-height: 1.85; white-space: pre-wrap; overflow-wrap: anywhere; }
.gb-sticker-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border: 1px solid rgba(244, 114, 182, .35); border-radius: 8px; background: rgba(236, 72, 153, .1); color: #fbcfe8; font-size: 14px; white-space: normal; vertical-align: baseline; }
.reply-banner { padding: 8px 12px; border-radius: 12px; background: rgba(99, 102, 241, .14); font-size: 14px; color: var(--text-normal); }
.reply-banner-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reply-banner .text-btn { flex-shrink: 0; }
.empty, .guestbook-page-loading { color: var(--text-normal); font-size: 14px; line-height: 1.8; }
.error, .success { padding: 8px 12px; border-inline-start: 2px solid currentColor; font-size: 14px; line-height: 1.8; }
.error { color: var(--danger); background: rgba(127, 29, 29, .18); }
.success { color: var(--success); background: rgba(6, 78, 59, .2); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.guestbook-page :deep(button:focus-visible), .guestbook-page :deep(a:focus-visible), .field:focus-visible { outline: 2px solid #fbbf24; outline-offset: 2px; }

@media (hover: hover) {
  .sticker-btn:hover, .icon-btn:hover, .text-btn:hover { background: var(--glass-hover); color: var(--text-strong); }
}

@media (max-width: 560px) {
  .guestbook-page { padding: 24px 12px 0; }
  .container { gap: 20px; }
  .composer, .wall, .moderation { padding: 20px 16px; gap: 16px; }
  .message { padding: 16px; }
  .message-meta { flex-wrap: wrap; gap: 8px; }
  .form-row { gap: 8px; }
  .publish-btn { padding-inline: 16px; }
}
</style>
