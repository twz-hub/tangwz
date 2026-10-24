<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  adminDeletePost,
  adminGetPost,
  adminListPosts,
  adminSavePost,
  type AdminPostSummary,
  type PostFull,
} from '@/lib/api'

const TOKEN_KEY = 'tangz-admin-token'

const token = ref(localStorage.getItem(TOKEN_KEY) ?? '')
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)

const posts = ref<AdminPostSummary[]>([])
const editing = ref<Partial<PostFull>>({ title: '', summary: '', tags: '', content_md: '', status: 'published' })
const saving = ref(false)
const message = ref('')

onMounted(() => {
  if (token.value) void login(token.value)
})

async function login(preset?: string): Promise<void> {
  const candidate = preset ?? tokenInput.value
  if (!candidate) return
  try {
    posts.value = await adminListPosts(candidate)
    token.value = candidate
    localStorage.setItem(TOKEN_KEY, candidate)
    loggedIn.value = true
    authError.value = ''
  } catch (error) {
    authError.value = error instanceof Error ? error.message : '登录失败'
  }
}

function logout(): void {
  token.value = ''
  localStorage.removeItem(TOKEN_KEY)
  loggedIn.value = false
  posts.value = []
}

function resetEditor(): void {
  editing.value = { title: '', summary: '', tags: '', content_md: '', status: 'published' }
  message.value = ''
}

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
        <p v-if="authError" class="error">{{ authError }}</p>
        <button class="btn primary" type="button" @click="login()">进入后台</button>
      </section>

      <!-- 登录后 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <h1 class="admin-title">文章管理</h1>
          <div class="header-actions">
            <button class="btn ghost" type="button" @click="resetEditor">新建</button>
            <button class="btn ghost" type="button" @click="logout">退出</button>
          </div>
        </header>

        <p v-if="message" class="message enter">{{ message }}</p>

        <div class="workspace">
          <!-- 编辑器 -->
          <section class="editor glass enter" style="--d: 0.16s">
            <input v-model="editing.title" class="field" placeholder="标题" />
            <div class="field-row">
              <input v-model="editing.slug" class="field" placeholder="slug（留空自动生成）" />
              <input v-model="editing.tags" class="field" placeholder="标签，逗号分隔" />
            </div>
            <textarea v-model="editing.summary" class="field" rows="2" placeholder="摘要（列表里展示）"></textarea>
            <textarea
              v-model="editing.content_md"
              class="field content"
              placeholder="正文，支持 Markdown"
            ></textarea>
            <div class="editor-actions">
              <button class="btn ghost" type="button" :disabled="saving" @click="save('draft')">
                存草稿
              </button>
              <button class="btn primary" type="button" :disabled="saving" @click="save('published')">
                发布
              </button>
              <span v-if="editing.slug" class="slug-hint">/blog/{{ editing.slug }}</span>
            </div>
          </section>

          <!-- 文章列表 -->
          <aside class="post-list glass enter" style="--d: 0.24s">
            <h2 class="list-title">全部文章（{{ posts.length }}）</h2>
            <p v-if="posts.length === 0" class="list-empty">还没有文章</p>
            <ul>
              <li v-for="post in posts" :key="post.slug" class="list-item">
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
</style>
