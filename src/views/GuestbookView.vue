<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import BackTop from '@/components/BackTop.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import PageFooter from '@/components/PageFooter.vue'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { fetchGuestbook, postGuestbook, type GuestbookMessage } from '@/lib/api'
import { safeStorage } from '@/utils'

const messages = ref<GuestbookMessage[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const refreshing = ref(false)

function savedNickname(): string {
  return safeStorage.get('tangwz:gb-nick') ?? ''
}

const nickname = ref(savedNickname())
const content = ref('')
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
  const previousIds = new Set(messages.value.map((message) => message.id))
  try {
    await postGuestbook(submittedNickname, submittedContent)
    if (disposed) return
    if (content.value === submittedContent) content.value = ''
    composerSuccess.value = '留言已发布'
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
          <label for="guestbook-message">留言内容</label>
          <span id="guestbook-count" class="count">{{ content.length }}/500</span>
        </div>
        <textarea
          id="guestbook-message"
          v-model="content"
          class="field"
          rows="3"
          maxlength="500"
          placeholder="写点什么…"
          aria-describedby="guestbook-count"
          @keydown="onComposerKeydown"
        ></textarea>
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

      <!-- 留言墙 -->
      <section v-reveal class="wall glass" :aria-busy="refreshing">
        <h2 class="wall-title">最近留言 <span v-if="!loading && (!loadFailed || messages.length)" class="count">已显示 {{ messages.length }} 条</span></h2>
        <p v-if="loading" class="empty">加载中…</p>
        <div v-if="!loading && loadFailed" class="empty" role="alert">
          {{ messages.length ? '留言刷新失败。' : '留言加载失败。' }}
          <button class="retry-btn" type="button" :disabled="refreshing" @click="loadMessages">重试</button>
        </div>
        <EmptyState v-if="!loading && !loadFailed && messages.length === 0" text="还没有留言，来做第一个吧" />
        <ul v-if="messages.length > 0" class="message-list">
          <li
            v-for="(message, i) in messages"
            :key="message.id"
            v-reveal
            class="message spotlight"
            :class="{ 'is-fresh': message.id === freshId }"
            :style="{ '--rd': `${(i % 6) * 0.05}s` }"
          >
            <div class="message-head">
              <span class="message-name">{{ message.nickname }}</span>
              <span class="message-time">{{ timeAgo(message.created_at) }}</span>
            </div>
            <p class="message-content">{{ message.content }}</p>
          </li>
        </ul>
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
  color: var(--text-dim);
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
  align-items: baseline;
  gap: 12px;
  color: var(--text-strong);
  font-weight: 600;
}

.field-heading { font-size: 15px; }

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

.field::placeholder {
  color: var(--text-dim);
}

.field:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

textarea.field {
  resize: vertical;
  line-height: 1.7;
}

.count {
  align-self: center;
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
  font-weight: 400;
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
  transition:
    filter 0.2s,
    transform 0.25s var(--ease-spring);
}

.btn:hover:not(:disabled) {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.error {
  color: var(--danger);
  background: rgba(127, 29, 29, 0.18);
}

.success {
  color: var(--success);
  background: rgba(6, 78, 59, 0.2);
}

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

.wall-title {
  font-size: 17px;
}

.empty {
  color: var(--text-dim);
  font-size: 13.5px;
}

.message-list {
  list-style: none;
  display: grid;
  gap: 10px;
}

.message {
  min-width: 0;
  padding: 14px 16px;
  border-radius: var(--radius-chip);
  background: rgba(8, 14, 32, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition:
    background 0.25s,
    border-color 0.25s;
}

.message:hover {
  border-color: rgba(255, 255, 255, 0.16);
}

.message-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  gap: 2px 10px;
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
  margin-top: 6px;
  font-size: 16px;
  color: var(--text-strong);
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 560px) {
  .composer,
  .wall {
    padding-left: 16px;
    padding-right: 16px;
  }

  .form-row {
    gap: 8px;
  }

  .field { font-size: 16px; }
}
</style>
