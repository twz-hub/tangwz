<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'

import {
  coupleCreateMoment,
  coupleDeleteMoment,
  coupleListMoments,
  coupleUpdateMoment,
  type CoupleMoment,
} from '@/lib/api'
import { siteConfig } from '@/config'

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 3 12.28 3 8.5 3 5.42 5.42 3 8.5 3c1.74 0 3.41.81 4.5 2.09C13.91 3.81 15.58 3 17.32 3 20.4 3 22.9 5.42 22.9 8.5c0 3.78-2.4 6.86-7.55 11.54L12 21.35z'

const couple = siteConfig.couple

const now = ref(new Date())
// 分钟级刷新即可（天数不会秒变，但跨天时自动更新）
let timer: number | undefined
timer = window.setInterval(() => {
  now.value = new Date()
}, 60_000)

onUnmounted(() => window.clearInterval(timer))

/** 在一起的第 N 天：纪念日当天是第 1 天 */
function parseAnniversary(): Date {
  const [y, m, d] = couple.anniversary.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

const anniversary = parseAnniversary()

const daysTogether = computed(() => {
  const diff = now.value.setHours(0, 0, 0, 0) - anniversary.setHours(0, 0, 0, 0)
  return Math.max(1, Math.floor(diff / 86_400_000) + 1)
})

const nextMilestone = computed(() => {
  const current = daysTogether.value
  return (Math.floor((current - 1) / 100) + 1) * 100
})

const milestoneDate = computed(() => {
  const date = new Date(anniversary.getTime())
  date.setDate(date.getDate() + (nextMilestone.value - 1))
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const daysToMilestone = computed(() => nextMilestone.value - daysTogether.value)

const anniversaryText = computed(
  () => `${anniversary.getFullYear()}年${anniversary.getMonth() + 1}月${anniversary.getDate()}日`,
)

/** 今日情话：按一年中的第几天轮换，每天固定一句 */
const todayQuote = computed(() => {
  const start = new Date(now.value.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.value.getTime() - start.getTime()) / 86_400_000)
  return couple.quotes[dayOfYear % couple.quotes.length]
})

// ---------- 动态（共享口令解锁后增删改） ----------
const TOKEN_KEY = 'tangwz:couple-token'

const coupleToken = ref(localStorage.getItem(TOKEN_KEY) ?? '')
const unlocked = ref(false)
const moments = ref<CoupleMoment[]>([])
const lockInput = ref('')
const lockError = ref('')
const composerAuthor = ref(couple.names[0] ?? '')
const composerContent = ref('')
const composerError = ref('')
const posting = ref(false)
const editingId = ref<number | null>(null)
const editingContent = ref('')

async function unlock(): Promise<void> {
  if (!lockInput.value) return
  try {
    moments.value = await coupleListMoments(lockInput.value)
    coupleToken.value = lockInput.value
    localStorage.setItem(TOKEN_KEY, lockInput.value)
    unlocked.value = true
    lockError.value = ''
  } catch {
    lockError.value = '口令不对，再想想'
  }
}

function lock(): void {
  unlocked.value = false
  localStorage.removeItem(TOKEN_KEY)
  moments.value = []
}

async function post(): Promise<void> {
  if (!composerContent.value.trim()) return
  posting.value = true
  composerError.value = ''
  try {
    await coupleCreateMoment(coupleToken.value, composerAuthor.value, composerContent.value)
    composerContent.value = ''
    moments.value = await coupleListMoments(coupleToken.value)
  } catch (error) {
    composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    posting.value = false
  }
}

async function saveEdit(): Promise<void> {
  if (editingId.value == null || !editingContent.value.trim()) return
  await coupleUpdateMoment(coupleToken.value, editingId.value, editingContent.value)
  editingId.value = null
  moments.value = await coupleListMoments(coupleToken.value)
}

async function remove(id: number): Promise<void> {
  if (!window.confirm('删掉这条动态？')) return
  await coupleDeleteMoment(coupleToken.value, id)
  moments.value = await coupleListMoments(coupleToken.value)
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((now.value.getTime() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="love-page">
    <main class="container">
      <RouterLink class="back enter" to="/">← 返回主页</RouterLink>

      <section class="love-card glass enter" style="--d: 0.1s">
        <div class="avatars">
          <div class="avatar enter-blur" style="--d: 0.2s">
            <img v-if="couple.avatars[0]" :src="couple.avatars[0]" alt="" />
            <span v-else>{{ couple.names[0]?.[0] }}</span>
          </div>
          <div class="heart enter-blur" style="--d: 0.35s" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
              <path :d="HEART_PATH" />
            </svg>
          </div>
          <div class="avatar enter-blur" style="--d: 0.3s">
            <img v-if="couple.avatars[1]" :src="couple.avatars[1]" alt="" />
            <span v-else class="placeholder-heart">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
                <path :d="HEART_PATH" />
              </svg>
            </span>
          </div>
        </div>

        <p class="names enter-blur" style="--d: 0.4s">
          <span>{{ couple.names[0] }}</span>
          <span class="amp" aria-hidden="true">&</span>
          <span>{{ couple.names[1] }}</span>
        </p>

        <p class="days-label enter-blur" style="--d: 0.5s">已经一起度过</p>
        <p class="days enter-blur" style="--d: 0.55s">
          <span class="days-number">{{ daysTogether }}</span>
          <span class="days-unit">天</span>
        </p>

        <p class="milestone enter-blur" style="--d: 0.62s">
          自 {{ anniversaryText }} 相遇 · 第 {{ nextMilestone }} 天在 {{ milestoneDate }}
          <span class="milestone-gap">（还有 {{ daysToMilestone }} 天）</span>
        </p>

        <p class="quote enter-blur" style="--d: 0.7s">「{{ todayQuote }}」</p>
      </section>

      <!-- 我们的动态：口令解锁后才能看和写 -->
      <section class="moments glass enter" style="--d: 0.78s">
        <header class="moments-header">
          <h2 class="moments-title">我们的动态</h2>
          <button v-if="unlocked" class="unlock-btn" type="button" @click="lock">上锁</button>
        </header>

        <!-- 未解锁 -->
        <div v-if="!unlocked" class="unlock-row">
          <input
            v-model="lockInput"
            class="field"
            type="password"
            placeholder="我们的口令"
            @keyup.enter="unlock"
          />
          <button class="btn primary" type="button" @click="unlock">解锁</button>
        </div>
        <p v-if="!unlocked && lockError" class="error">{{ lockError }}</p>

        <!-- 已解锁：发布 + 列表 -->
        <template v-if="unlocked">
          <div class="composer">
            <div class="composer-row">
              <select v-model="composerAuthor" class="field author" aria-label="发布身份">
                <option v-for="name in couple.names" :key="name" :value="name">{{ name }}</option>
              </select>
              <button class="btn primary" type="button" :disabled="posting" @click="post">
                发布
              </button>
            </div>
            <textarea
              v-model="composerContent"
              class="field"
              rows="2"
              placeholder="记一点小事…"
              @keyup.enter.exact="post"
            ></textarea>
            <p v-if="composerError" class="error">{{ composerError }}</p>
          </div>

          <p v-if="moments.length === 0" class="empty">还没有动态，写下第一条吧。</p>

          <ul class="moment-list">
            <li v-for="moment in moments" :key="moment.id" class="moment">
              <div class="moment-head">
                <span class="moment-author">{{ moment.author }}</span>
                <span class="moment-time">{{ timeAgo(moment.created_at) }}</span>
                <span class="moment-actions">
                  <button
                    class="mini"
                    type="button"
                    @click="
                      editingId = editingId === moment.id ? null : moment.id;
                      editingContent = moment.content
                    "
                  >
                    {{ editingId === moment.id ? '取消' : '编辑' }}
                  </button>
                  <button class="mini danger" type="button" @click="remove(moment.id)">删除</button>
                </span>
              </div>
              <p v-if="editingId === moment.id" class="moment-content">
                <textarea v-model="editingContent" class="field" rows="2"></textarea>
                <button class="btn primary small" type="button" @click="saveEdit">保存</button>
              </p>
              <p v-else class="moment-content">{{ moment.content }}</p>
            </li>
          </ul>
        </template>
      </section>

      <p class="hint enter" style="--d: 0.85s">在 config.ts 的 couple 里设置纪念日、名字和头像</p>
    </main>
  </div>
</template>

<style scoped>
.love-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 8vh 16px 5vh;
}

.container {
  width: min(560px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 16px;
}

.back {
  justify-self: start;
  font-size: 13.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.back:hover {
  color: var(--text-strong);
}

.love-card {
  padding: 42px 32px 36px;
  text-align: center;
}

.avatars {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
}

.avatar {
  width: 92px;
  height: 92px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 34px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.14),
    0 10px 28px rgba(129, 140, 248, 0.45);
}

.avatar img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.placeholder-heart {
  color: rgba(255, 255, 255, 0.9);
}

.heart {
  display: grid;
  place-items: center;
  color: #f472b6;
  filter: drop-shadow(0 0 14px rgba(244, 114, 182, 0.65));
  animation: heart-beat 1.6s ease-in-out infinite;
}

@keyframes heart-beat {
  0%,
  100% {
    transform: scale(1);
  }
  25% {
    transform: scale(1.22);
  }
  45% {
    transform: scale(1.05);
  }
  65% {
    transform: scale(1.18);
  }
}

.names {
  margin-top: 22px;
  font-size: 19px;
  color: var(--text-strong);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
}

.amp {
  color: var(--text-dim);
  font-family: 'Pacifico', cursive;
  font-size: 16px;
}

.days-label {
  margin-top: 30px;
  font-size: 13px;
  color: var(--text-dim);
  letter-spacing: 0.12em;
}

.days {
  margin-top: 2px;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
}

.days-number {
  font-size: 64px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.45));
}

.days-unit {
  font-size: 20px;
  color: var(--text-normal);
}

.milestone {
  margin-top: 18px;
  font-size: 13px;
  color: var(--text-dim);
}

.milestone-gap {
  color: rgba(244, 114, 182, 0.75);
}

.quote {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 15px;
  color: var(--text-normal);
}

/* ---------- 动态区 ---------- */
.moments {
  padding: 24px 28px;
  display: grid;
  gap: 14px;
}

.moments-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.moments-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.unlock-btn {
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--text-dim);
  cursor: pointer;
}

.unlock-btn:hover {
  color: var(--text-strong);
}

.unlock-row {
  display: flex;
  gap: 10px;
}

.composer {
  display: grid;
  gap: 10px;
}

.composer-row {
  display: flex;
  gap: 10px;
}

.composer-row .author {
  flex: 1;
  appearance: none;
  cursor: pointer;
}

.moment-list {
  list-style: none;
  display: grid;
  gap: 10px;
}

.moment {
  padding: 12px 16px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.moment-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.moment-author {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--accent);
}

.moment-time {
  flex: 1;
  font-size: 12px;
  color: var(--text-dim);
}

.moment-actions {
  display: flex;
  gap: 6px;
}

.mini {
  border: none;
  background: none;
  font-size: 12px;
  color: var(--text-dim);
  cursor: pointer;
}

.mini:hover {
  color: var(--text-strong);
}

.mini.danger:hover {
  color: #fca5a5;
}

.moment-content {
  margin-top: 8px;
  font-size: 14.5px;
  color: var(--text-normal);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.moment-content .field {
  margin-bottom: 8px;
}

.btn.small {
  padding: 5px 14px;
  font-size: 12.5px;
}

.hint {
  text-align: center;
  font-size: 12px;
  color: var(--text-dim);
}
</style>
