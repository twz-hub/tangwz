<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  coupleCheckToken,
  coupleCreateMoment,
  coupleDeleteMoment,
  coupleListMoments,
  coupleUpdateMoment,
  adminSaveCoupleProfile,
  fetchCoupleProfile,
  type CoupleMoment,
  type CoupleProfile,
} from '@/lib/api'
import { siteConfig } from '@/config'

// 口令与 /love 展示页共用同一个 localStorage key，一边解锁两边生效
const TOKEN_KEY = 'tangwz:couple-token'

const couple = siteConfig.couple

const token = ref(localStorage.getItem(TOKEN_KEY) ?? '')
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)

const moments = ref<CoupleMoment[]>([])
const composerAuthor = ref(couple.names[0] ?? '')
const composerContent = ref('')
const composerError = ref('')
const posting = ref(false)
const editingId = ref<number | null>(null)
const editingContent = ref('')
const message = ref('')

// ---------- 空间设置（名字/头像/纪念日/情话） ----------
const profileForm = ref<CoupleProfile>({
  name1: '',
  name2: '',
  avatar1: '',
  avatar2: '',
  anniversary: '',
  quotes: '',
})
const profileMessage = ref('')

/** 用当前生效值预填表单：后端 profile 优先，没保存过就用 config 默认 */
async function loadProfileForm(): Promise<void> {
  const p = await fetchCoupleProfile().catch(() => null)
  profileForm.value = {
    name1: p?.name1 || siteConfig.couple.names[0] || '',
    name2: p?.name2 || siteConfig.couple.names[1] || '',
    avatar1: p?.avatar1 || siteConfig.couple.avatars[0] || '',
    avatar2: p?.avatar2 || siteConfig.couple.avatars[1] || '',
    anniversary: p?.anniversary || siteConfig.couple.anniversary,
    quotes: p?.quotes || siteConfig.couple.quotes.join('\n'),
  }
}

async function saveProfile(): Promise<void> {
  if (!profileForm.value.name1.trim() || !profileForm.value.name2.trim()) {
    profileMessage.value = '两个名字都要填'
    return
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profileForm.value.anniversary)) {
    profileMessage.value = '纪念日格式应为 YYYY-MM-DD'
    return
  }
  await adminSaveCoupleProfile(token.value, profileForm.value)
  profileMessage.value = '空间设置已保存，/love 页面即时生效'
  window.setTimeout(() => (profileMessage.value = ''), 2500)
}

/** 头像文件压成 256px 正方形 data URL 直接存库（小头像最省事，免对象存储） */
async function onAvatarPick(slot: 1 | 2, event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const bitmap = await createImageBitmap(file)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const scale = Math.max(size / bitmap.width, size / bitmap.height)
  const w = bitmap.width * scale
  const h = bitmap.height * scale
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  if (slot === 1) profileForm.value.avatar1 = dataUrl
  else profileForm.value.avatar2 = dataUrl
}

onMounted(async () => {
  if (token.value) {
    await login(token.value)
    await loadProfileForm()
  }
})

async function login(preset?: string): Promise<void> {
  const candidate = preset ?? tokenInput.value
  if (!candidate) return
  try {
    const ok = await coupleCheckToken(candidate)
    if (!ok) {
      authError.value = '口令不对，再想想'
      return
    }
    token.value = candidate
    localStorage.setItem(TOKEN_KEY, candidate)
    moments.value = await coupleListMoments()
    await loadProfileForm()
    loggedIn.value = true
    authError.value = ''
  } catch {
    authError.value = '服务暂时不可用，稍后再试'
  }
}

function logout(): void {
  token.value = ''
  localStorage.removeItem(TOKEN_KEY)
  loggedIn.value = false
  moments.value = []
}

async function post(): Promise<void> {
  if (!composerContent.value.trim()) return
  posting.value = true
  composerError.value = ''
  try {
    await coupleCreateMoment(token.value, composerAuthor.value, composerContent.value)
    composerContent.value = ''
    moments.value = await coupleListMoments()
  } catch (error) {
    composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    posting.value = false
  }
}

async function saveEdit(): Promise<void> {
  if (editingId.value == null || !editingContent.value.trim()) return
  await coupleUpdateMoment(token.value, editingId.value, editingContent.value)
  editingId.value = null
  moments.value = await coupleListMoments()
  message.value = '已保存'
  window.setTimeout(() => (message.value = ''), 2000)
}

async function remove(id: number): Promise<void> {
  if (!window.confirm('删掉这条动态？')) return
  await coupleDeleteMoment(token.value, id)
  if (editingId.value === id) editingId.value = null
  moments.value = await coupleListMoments()
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="admin-page">
    <main class="container">
      <RouterLink class="back enter" to="/">← 返回主页</RouterLink>

      <!-- 登录前 -->
      <section v-if="!loggedIn" class="login glass enter-blur" style="--d: 0.1s">
        <h1 class="login-title">情侣动态管理</h1>
        <p class="login-sub">输入你们共享的口令</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          placeholder="我们的口令"
          @keyup.enter="login()"
        />
        <p v-if="authError" class="error">{{ authError }}</p>
        <button class="btn primary" type="button" @click="login()">进入管理</button>
      </section>

      <!-- 登录后 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <div>
            <h1 class="admin-title">情侣动态管理</h1>
            <p class="admin-sub">共 {{ moments.length }} 条 · 修改会实时同步到 /love 页面</p>
          </div>
          <div class="header-actions">
            <RouterLink class="btn ghost" to="/love">去看展示页</RouterLink>
            <button class="btn ghost" type="button" @click="logout">退出</button>
          </div>
        </header>

        <p v-if="message" class="message enter">{{ message }}</p>

        <!-- 空间设置：/love 页面的每个数据都能在这里改 -->
        <section class="settings glass enter" style="--d: 0.16s">
          <h2 class="section-title">空间设置</h2>
          <div class="settings-grid">
            <label class="setting">
              <span class="setting-label">名字 1</span>
              <input v-model="profileForm.name1" class="field" placeholder="你的名字" />
            </label>
            <label class="setting">
              <span class="setting-label">名字 2</span>
              <input v-model="profileForm.name2" class="field" placeholder="TA 的名字" />
            </label>
            <label class="setting">
              <span class="setting-label">在一起的日子</span>
              <input v-model="profileForm.anniversary" class="field" type="date" />
            </label>
          </div>

          <div class="avatar-picks">
            <label class="avatar-pick">
              <img v-if="profileForm.avatar1" :src="profileForm.avatar1" alt="" />
              <span v-else class="pick-empty">头像 1<br />点击上传</span>
              <input type="file" accept="image/*" @change="onAvatarPick(1, $event)" />
            </label>
            <label class="avatar-pick">
              <img v-if="profileForm.avatar2" :src="profileForm.avatar2" alt="" />
              <span v-else class="pick-empty">头像 2<br />点击上传</span>
              <input type="file" accept="image/*" @change="onAvatarPick(2, $event)" />
            </label>
            <p class="avatar-tip">上传后会自动裁成 256px 正方形并压缩</p>
          </div>

          <label class="setting">
            <span class="setting-label">每日情话（每行一句，按天轮换）</span>
            <textarea v-model="profileForm.quotes" class="field" rows="5"></textarea>
          </label>

          <div class="settings-actions">
            <button class="btn primary" type="button" :disabled="posting" @click="saveProfile">
              保存设置
            </button>
            <span v-if="profileMessage" class="profile-message">{{ profileMessage }}</span>
          </div>
        </section>

        <!-- 动态发布与列表 -->
        <section class="composer glass enter" style="--d: 0.22s">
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
            rows="3"
            placeholder="记一点小事…"
            @keyup.enter.exact="post"
          ></textarea>
          <p v-if="composerError" class="error">{{ composerError }}</p>
        </section>

        <!-- 全量列表 -->
        <section class="moment-list glass enter" style="--d: 0.24s">
          <p v-if="moments.length === 0" class="empty">还没有动态</p>
          <ul>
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
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.admin-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 6vh 16px 5vh;
}

.container {
  width: min(760px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 20px;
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

.login {
  width: min(420px, 100%);
  margin: 8vh auto 0;
  padding: 36px 32px;
  display: grid;
  gap: 14px;
  text-align: center;
}

.login-title {
  font-size: 24px;
  color: var(--text-strong);
}

.login-sub {
  font-size: 13.5px;
  color: var(--text-dim);
  margin-bottom: 6px;
}

.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.admin-title {
  font-size: 26px;
  font-weight: 700;
  color: var(--text-strong);
}

.admin-sub {
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-dim);
}

.header-actions {
  display: flex;
  gap: 10px;
}

.message {
  padding: 10px 16px;
  border-radius: 12px;
  background: rgba(129, 140, 248, 0.12);
  border: 1px solid rgba(129, 140, 248, 0.25);
  color: var(--text-normal);
  font-size: 13.5px;
}

.error {
  color: #fca5a5;
  font-size: 13px;
}

/* ---------- 空间设置 ---------- */
.settings {
  padding: 24px 26px;
  display: grid;
  gap: 16px;
  align-content: start;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.setting {
  display: grid;
  gap: 6px;
}

.setting-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

.avatar-picks {
  display: flex;
  align-items: center;
  gap: 18px;
}

.avatar-pick {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px dashed rgba(255, 255, 255, 0.25);
  cursor: pointer;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.05);
  transition: border-color 0.2s;
}

.avatar-pick:hover {
  border-color: var(--accent);
}

.avatar-pick img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-pick input {
  display: none;
}

.pick-empty {
  font-size: 11.5px;
  color: var(--text-dim);
  text-align: center;
  line-height: 1.5;
}

.avatar-tip {
  font-size: 12px;
  color: var(--text-dim);
}

.settings-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.profile-message {
  font-size: 13px;
  color: #6ee7b7;
}

.composer,
.moment-list {
  padding: 24px 26px;
  display: grid;
  gap: 12px;
  align-content: start;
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

.btn {
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  text-align: center;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring);
}

.btn:hover:not(:disabled) {
  background: var(--glass-hover);
  transform: translateY(-1px);
}

.btn.primary {
  background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef);
  border-color: rgba(255, 255, 255, 0.25);
  color: #fff;
  font-weight: 600;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    0 6px 18px rgba(99, 102, 241, 0.4);
}

.btn.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.btn.small {
  padding: 5px 14px;
  font-size: 12.5px;
}

.moment-list ul {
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

.empty {
  color: var(--text-dim);
  font-size: 13.5px;
}
</style>
