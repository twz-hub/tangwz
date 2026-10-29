<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

import {
  adminDeletePost,
  adminGetPost,
  adminListPosts,
  adminSavePost,
  ApiError,
  type AdminPostSummary,
  type PostFull,
} from '@/lib/api'
import { coupleCheckAuth, type CoupleAuthor } from '@/lib/api'
import { applySiteSettings, useSiteSettings } from '@/composables/useSiteSettings'
import { saveSiteSettings, type SiteSettings } from '@/lib/api'
import { blogConfig, lixqConfig, tangwzConfig } from '@/config'
import { uploadImage } from '@/lib/api'
import { fileToPhotoBlob, fileToPhotoDataUrl, fileToSquircleDataUrl, imageFilesFrom } from '@/utils'

const TOKEN_KEY = 'tangwz:admin-token'
const LEGACY_TOKEN_KEY = 'tangz-admin-token'

const token = ref(localStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(LEGACY_TOKEN_KEY) ?? '')
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)

const posts = ref<AdminPostSummary[]>([])
const editing = ref<Partial<PostFull>>({ title: '', summary: '', tags: '', content_md: '', status: 'published' })
const saving = ref(false)
const message = ref('')

// ---------- 正文插图：选图 / 粘贴截图 / 拖拽，压成 data URL 插到光标处 ----------
const contentRef = ref<HTMLTextAreaElement>()
const imageInputRef = ref<HTMLInputElement>()
const imageBusy = ref(false)

function insertAtCursor(snippet: string): void {
  const ta = contentRef.value
  const md = editing.value.content_md ?? ''
  if (!ta) {
    editing.value.content_md = md + snippet
    return
  }
  const start = ta.selectionStart ?? md.length
  const end = ta.selectionEnd ?? start
  editing.value.content_md = md.slice(0, start) + snippet + md.slice(end)
  void nextTick(() => {
    ta.focus()
    const pos = start + snippet.length
    ta.setSelectionRange(pos, pos)
  })
}

/** 单张图：优先 R2 图床返回 URL，未启用时降级压缩 data URL 直接嵌正文 */
async function toImageUrl(file: File): Promise<string> {
  try {
    const blob = await fileToPhotoBlob(file)
    return await uploadImage(token.value, blob)
  } catch {
    return fileToPhotoDataUrl(file)
  }
}

async function insertImages(files: File[]): Promise<void> {
  if (files.length === 0) return
  imageBusy.value = true
  message.value = ''
  try {
    for (const file of files) {
      const url = await toImageUrl(file)
      insertAtCursor(`\n![图片](${url})\n`)
    }
  } catch {
    message.value = '图片读取失败'
  } finally {
    imageBusy.value = false
  }
}

function onImageInput(event: Event): void {
  void insertImages(imageFilesFrom((event.target as HTMLInputElement).files))
  ;(event.target as HTMLInputElement).value = ''
}

function onContentPaste(event: ClipboardEvent): void {
  const files = imageFilesFrom(event.clipboardData?.files)
  if (files.length > 0) {
    event.preventDefault()
    void insertImages(files)
  }
}

function onEditorDrop(event: DragEvent): void {
  const files = imageFilesFrom(event.dataTransfer?.files)
  if (files.length > 0) {
    event.preventDefault()
    void insertImages(files)
  }
}

/** 登录身份：couple 口令 → 各自只看自己的文章；管理令牌 → 全部 */
const myAuthor = ref<CoupleAuthor | 'all'>('all')
const myPosts = computed(() =>
  myAuthor.value === 'all' ? posts.value : posts.value.filter((p) => p.author === myAuthor.value),
)
const whoLabel = computed(() =>
  myAuthor.value === 'all' ? '管理员' : myAuthor.value === 'tangwz' ? 'Tangwz' : 'Lixq',
)

// ---------- 系统设置（头像/城市/公告/此刻） ----------
const siteSettings = useSiteSettings()
const settingsForm = ref<SiteSettings>({
  tangwz_avatar: '',
  lixq_avatar: '',
  tangwz_city: '',
  lixq_city: '',
  notice: '',
  now_text: '',
})
const settingsMessage = ref('')
const settingsSaving = ref(false)

/** 用当前生效值预填：后端设置优先，没保存过用 config 默认 */
function loadSettingsForm(): void {
  settingsForm.value = {
    tangwz_avatar: siteSettings.value?.tangwz_avatar || tangwzConfig.avatar,
    lixq_avatar: siteSettings.value?.lixq_avatar || '',
    tangwz_city: siteSettings.value?.tangwz_city || tangwzConfig.city,
    lixq_city: siteSettings.value?.lixq_city || lixqConfig.city,
    notice: siteSettings.value?.notice || blogConfig.notice,
    now_text: siteSettings.value?.now_text || blogConfig.now,
  }
}

// 直开 /admin 时站点设置可能晚于本组件加载，到达后重预填
watch(siteSettings, () => loadSettingsForm())

async function saveSettings(): Promise<void> {
  settingsSaving.value = true
  settingsMessage.value = ''
  try {
    // 按登录身份提交：头像/城市各自只能改自己的，公告/此刻全站共用
    const payload: Partial<SiteSettings> = {
      notice: settingsForm.value.notice,
      now_text: settingsForm.value.now_text,
    }
    if (myAuthor.value !== 'lixq') {
      payload.tangwz_avatar = settingsForm.value.tangwz_avatar
      payload.tangwz_city = settingsForm.value.tangwz_city
    }
    if (myAuthor.value !== 'tangwz') {
      payload.lixq_avatar = settingsForm.value.lixq_avatar
      payload.lixq_city = settingsForm.value.lixq_city
    }
    await saveSiteSettings(token.value, payload)
    const merged: SiteSettings = {
      tangwz_avatar: payload.tangwz_avatar ?? siteSettings.value?.tangwz_avatar ?? '',
      lixq_avatar: payload.lixq_avatar ?? siteSettings.value?.lixq_avatar ?? '',
      tangwz_city: payload.tangwz_city ?? siteSettings.value?.tangwz_city ?? '',
      lixq_city: payload.lixq_city ?? siteSettings.value?.lixq_city ?? '',
      notice: payload.notice ?? '',
      now_text: payload.now_text ?? '',
    }
    applySiteSettings(merged)
    settingsMessage.value = '系统设置已保存，全站即时生效'
    window.setTimeout(() => (settingsMessage.value = ''), 2500)
  } catch (error) {
    settingsMessage.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    settingsSaving.value = false
  }
}

async function onAvatarPick(slot: 'tangwz' | 'lixq', event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const dataUrl = await fileToSquircleDataUrl(file)
    if (slot === 'tangwz') settingsForm.value.tangwz_avatar = dataUrl
    else settingsForm.value.lixq_avatar = dataUrl
  } catch {
    settingsMessage.value = '图片读取失败'
  }
}

async function login(preset?: string): Promise<void> {
  const candidate = preset ?? tokenInput.value
  if (!candidate) {
    authError.value = '请输入管理令牌'
    return
  }
  authError.value = ''
  try {
    const [nextPosts, who] = await Promise.all([
      adminListPosts(candidate),
      coupleCheckAuth(candidate),
    ])
    posts.value = nextPosts
    // 解析登录身份：情侣口令只管理自己的文章，管理令牌看全部
    myAuthor.value = who ?? 'all'
    token.value = candidate
    localStorage.setItem(TOKEN_KEY, candidate)
    localStorage.removeItem(LEGACY_TOKEN_KEY)
    loggedIn.value = true
    authError.value = ''
    restoreDraft()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // 凭据失效：清干净本地状态，让用户重新输入
      token.value = ''
      myAuthor.value = 'all'
      posts.value = []
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(LEGACY_TOKEN_KEY)
      authError.value = error.message
    } else {
      authError.value = error instanceof Error ? error.message : '登录失败'
    }
  }
}

function logout(): void {
  token.value = ''
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(LEGACY_TOKEN_KEY)
  loggedIn.value = false
  posts.value = []
  myAuthor.value = 'all'
  tokenInput.value = ''
}

function resetEditor(): void {
  editing.value = { title: '', summary: '', tags: '', content_md: '', status: 'published' }
  message.value = ''
  window.localStorage.removeItem(DRAFT_KEY)
}

// ---------- 写作辅助：Ctrl+S 保存 + 未发布草稿自动暂存（防误关丢稿） ----------
const DRAFT_KEY = 'tangwz:post-draft'

/** 有实质内容且未在编辑已发布文章时暂存；切换文章/发布成功后清除 */
watch(
  editing,
  (value) => {
    const hasBody = Boolean(value.title?.trim() || value.content_md?.trim())
    if (hasBody && !value.slug) {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(value))
    }
  },
  { deep: true },
)

/** 进页面时若上次有没发出去的草稿，静默恢复 */
function restoreDraft(): void {
  const raw = window.localStorage.getItem(DRAFT_KEY)
  if (!raw) return
  try {
    const draft = JSON.parse(raw) as Partial<PostFull>
    if (draft.title?.trim() || draft.content_md?.trim()) {
      editing.value = { ...draft, slug: '' }
      message.value = '已恢复上次未发布的草稿'
    }
  } catch {
    window.localStorage.removeItem(DRAFT_KEY)
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (editing.value.title?.trim() && editing.value.content_md?.trim()) {
      void save('published')
    } else {
      message.value = '标题和内容齐了才能保存（Ctrl+S）'
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  if (token.value) {
    // 自动登录成功后由 login() 尾部恢复草稿；此处仅预填系统设置
    void login(token.value)
    loadSettingsForm()
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
})

async function loadEditor(slug: string): Promise<void> {
  try {
    editing.value = await adminGetPost(token.value, slug)
    message.value = ''
  } catch (error) {
    message.value = error instanceof Error ? error.message : '加载失败'
  }
}

async function save(status: 'published' | 'draft'): Promise<void> {
  if (!editing.value.title?.trim() || !editing.value.content_md?.trim()) {
    message.value = '标题和内容不能为空'
    return
  }
  saving.value = true
  message.value = ''
  try {
    const result = await adminSavePost(token.value, {
      slug: editing.value.slug || '',
      title: editing.value.title ?? '',
      summary: editing.value.summary ?? '',
      content_md: editing.value.content_md ?? '',
      tags: editing.value.tags ?? '',
      status,
    })
    editing.value = { ...editing.value, slug: result.slug, status }
    window.localStorage.removeItem(DRAFT_KEY)
    message.value = `已保存（${status === 'draft' ? '草稿' : '已发布'}）`
    posts.value = await adminListPosts(token.value)
  } catch (error) {
    message.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function remove(slug: string): Promise<void> {
  if (!window.confirm(`确定删除「${slug}」？`)) return
  try {
    await adminDeletePost(token.value, slug)
    if (editing.value.slug === slug) resetEditor()
    posts.value = await adminListPosts(token.value)
  } catch (error) {
    message.value = error instanceof Error ? error.message : '删除失败'
  }
}

function formatDate(ts: number): string {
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
        <h1 class="login-title">后台管理</h1>
        <p class="login-sub">输入管理令牌以编辑文章</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          placeholder="管理令牌"
          @keyup.enter="login()"
        />
        <p v-if="authError" class="error" role="alert">{{ authError }}</p>
        <button class="btn primary" type="button" @click="login()">进入后台</button>
      </section>

      <!-- 登录后 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <h1 class="admin-title">
            文章管理
            <span class="who-chip">{{ whoLabel }}</span>
          </h1>
          <div class="header-actions">
            <button class="btn ghost" type="button" @click="resetEditor">新建</button>
            <button class="btn ghost" type="button" @click="logout">退出</button>
          </div>
        </header>

        <p v-if="message" class="message enter" role="status">{{ message }}</p>

        <!-- 系统设置：头像按登录身份只显示自己的，公告/此刻全站共用 -->
        <section class="settings glass enter" style="--d: 0.16s">
          <h2 class="section-title">系统设置</h2>
          <p v-if="myAuthor !== 'all'" class="section-hint">
            已登录 {{ whoLabel }}，只能更换自己的头像；公告与此刻为全站共用
          </p>
          <div class="settings-avatars">
            <div v-if="myAuthor !== 'lixq'" class="avatar-pick">
              <img v-if="settingsForm.tangwz_avatar" :src="settingsForm.tangwz_avatar" alt="" />
              <span v-else class="pick-empty">Tangwz 头像<br />点击上传</span>
              <label class="pick-actions">
                <input type="file" accept="image/*" @change="onAvatarPick('tangwz', $event)" />
                更换
              </label>
            </div>
            <div v-if="myAuthor !== 'tangwz'" class="avatar-pick">
              <img v-if="settingsForm.lixq_avatar" :src="settingsForm.lixq_avatar" alt="" />
              <span v-else class="pick-empty">Lixq 头像<br />点击上传</span>
              <label class="pick-actions">
                <input type="file" accept="image/*" @change="onAvatarPick('lixq', $event)" />
                更换
              </label>
            </div>
            <div class="settings-fields">
              <label class="setting">
                <span class="setting-label">天气城市（各自主页显示各自的）</span>
                <input
                  v-if="myAuthor !== 'lixq'"
                  v-model="settingsForm.tangwz_city"
                  class="field"
                  placeholder="如：北京"
                />
                <input v-else v-model="settingsForm.lixq_city" class="field" placeholder="如：上海" />
              </label>
              <label class="setting">
                <span class="setting-label">博客侧栏公告</span>
                <input v-model="settingsForm.notice" class="field" placeholder="欢迎来到我的小世界" />
              </label>
              <label class="setting">
                <span class="setting-label">此刻</span>
                <input v-model="settingsForm.now_text" class="field" placeholder="正在慢慢打理这座小岛。" />
              </label>
            </div>
          </div>
          <div class="settings-actions">
            <button class="btn primary" type="button" :disabled="settingsSaving" @click="saveSettings">
              保存系统设置
            </button>
            <span v-if="settingsMessage" class="settings-message">{{ settingsMessage }}</span>
          </div>
        </section>

        <div class="workspace">
          <!-- 编辑器 -->
          <section
            class="editor glass enter"
            style="--d: 0.16s"
            @dragover.prevent
            @drop.prevent="onEditorDrop"
          >
            <input v-model="editing.title" class="field" placeholder="标题" />
            <div class="field-row">
              <input v-model="editing.slug" class="field" placeholder="slug（留空自动生成）" />
              <input v-model="editing.tags" class="field" placeholder="标签，逗号分隔" />
            </div>
            <textarea v-model="editing.summary" class="field" rows="2" placeholder="摘要（列表里展示）"></textarea>
            <textarea
              ref="contentRef"
              v-model="editing.content_md"
              class="field content"
              placeholder="正文，支持 Markdown（可粘贴截图、拖图片进来）"
              @paste="onContentPaste"
            ></textarea>
            <div class="editor-actions">
              <button
                class="btn ghost"
                type="button"
                :disabled="imageBusy"
                @click="imageInputRef?.click()"
              >
                {{ imageBusy ? '处理中…' : '图片' }}
              </button>
              <button class="btn ghost" type="button" :disabled="saving" @click="save('draft')">
                存草稿
              </button>
              <button class="btn primary" type="button" :disabled="saving" @click="save('published')">
                发布
              </button>
              <span v-if="editing.slug" class="slug-hint">/blog/{{ editing.slug }}</span>
            </div>
            <input
              ref="imageInputRef"
              type="file"
              accept="image/*"
              multiple
              hidden
              @change="onImageInput"
            />
          </section>

          <!-- 文章列表（按登录身份过滤） -->
          <aside class="post-list glass enter" style="--d: 0.24s">
            <h2 class="list-title">
              {{ myAuthor === 'all' ? '全部文章' : '我的文章' }}（{{ myPosts.length }}）
            </h2>
            <p v-if="myPosts.length === 0" class="list-empty">还没有文章</p>
            <ul>
              <li v-for="post in myPosts" :key="post.slug" class="list-item">
                <div class="item-info">
                  <span class="item-title">{{ post.title }}</span>
                  <span class="item-meta">
                    {{ post.status === 'draft' ? '草稿' : '已发布' }} · {{ formatDate(post.updated_at) }}
                  </span>
                </div>
                <div class="item-actions">
                  <button class="btn tiny" type="button" @click="loadEditor(post.slug)">编辑</button>
                  <button class="btn tiny danger" type="button" @click="remove(post.slug)">删除</button>
                </div>
              </li>
            </ul>
          </aside>
        </div>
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
  width: min(1080px, 100%);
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

/* ---------- 系统设置 ---------- */
.settings {
  padding: 22px 26px;
  display: grid;
  gap: 16px;
}

.section-hint {
  margin-top: -8px;
  font-size: 12.5px;
  color: var(--text-dim);
}

.who-chip {
  display: inline-block;
  vertical-align: middle;
  margin-left: 10px;
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--accent);
  background: rgba(129, 140, 248, 0.14);
  border: 1px solid rgba(129, 140, 248, 0.3);
}

.settings-avatars {
  display: flex;
  align-items: flex-start;
  gap: 30px;
}

.avatar-pick {
  display: grid;
  justify-items: center;
  gap: 6px;
}

.avatar-pick img {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.pick-empty {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  border: 1px dashed rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.05);
  font-size: 11px;
  color: var(--text-dim);
  text-align: center;
  line-height: 1.5;
}

.pick-actions {
  position: relative;
  font-size: 12px;
  color: var(--accent);
  cursor: pointer;
}

.pick-actions input {
  display: none;
}

.settings-fields {
  flex: 1;
  display: grid;
  gap: 12px;
  min-width: 220px;
}

.setting {
  display: grid;
  gap: 6px;
}

.setting-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

.settings-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.settings-message {
  font-size: 13px;
  color: #6ee7b7;
}

.admin-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-strong);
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

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr);
  gap: 20px;
  align-items: start;
}

.editor,
.post-list {
  padding: 24px 26px;
  display: grid;
  gap: 12px;
}

.editor {
  align-content: start;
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

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.field.content {
  min-height: 320px;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 13.5px;
}

.editor-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.slug-hint {
  font-size: 12.5px;
  color: var(--text-dim);
}

.btn {
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.btn:hover:not(:disabled) {
  background: var(--glass-hover);
  transform: translateY(-1px);
}

.btn:disabled {
  opacity: 0.55;
  cursor: wait;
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

.btn.tiny {
  padding: 4px 10px;
  font-size: 12px;
  border-radius: 9px;
}

.btn.danger:hover {
  color: #fca5a5;
  border-color: rgba(248, 113, 113, 0.4);
}

.list-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.list-empty {
  color: var(--text-dim);
  font-size: 13.5px;
}

.post-list ul {
  list-style: none;
  display: grid;
  gap: 10px;
}

.list-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.item-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.item-title {
  font-size: 14px;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-meta {
  font-size: 12px;
  color: var(--text-dim);
}

.item-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

@media (max-width: 860px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .admin-header {
    align-items: flex-start;
    gap: 12px;
  }

  .admin-title {
    font-size: 24px;
  }

  .settings,
  .editor,
  .post-list {
    padding-left: 16px;
    padding-right: 16px;
  }

  .settings-avatars {
    gap: 18px;
    flex-wrap: wrap;
  }

  .settings-actions,
  .header-actions {
    flex-wrap: wrap;
  }

  /* 手机上 slug/标签两框各占整行，正文编辑器少留内边距 */
  .field-row {
    grid-template-columns: 1fr;
  }

  .editor .field.content {
    font-size: 12.5px;
  }
}
</style>
