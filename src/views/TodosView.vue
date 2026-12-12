<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { safeStorage } from '@/utils'

import PageFooter from '@/components/PageFooter.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageNav from '@/components/PageNav.vue'
import {
  coupleCheckAuth,
  coupleCreateTodo,
  coupleDeleteTodo,
  coupleToggleTodo,
  fetchCoupleTodos,
  type CoupleAuthor,
  type CoupleTodo,
} from '@/lib/api'

const TOKEN_KEY = 'tangwz:couple-token'
const AUTHOR_KEY = 'tangwz:couple-author'
const ORDER_KEY = 'tangwz:todos-order'

function loadOrder(): number[] {
  try {
    const raw = safeStorage.get(ORDER_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []
  } catch {
    return []
  }
}

const customOrder = ref<number[]>(loadOrder())
const draggingId = ref<number | null>(null)
const dragOverId = ref<number | null>(null)

const token = ref(safeStorage.get(TOKEN_KEY) ?? '')
const author = ref<CoupleAuthor | null>(
  safeStorage.get(AUTHOR_KEY) as CoupleAuthor | null,
)
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)
const authenticating = ref(false)
let sessionId = 0

const todos = ref<CoupleTodo[]>([])
const content = ref('')
const composerError = ref('')
const adding = ref(false)
/** 正在翻转的待办 id：防连点翻转两次 */
const toggling = ref<Set<number>>(new Set())
const actionError = ref('')
const filterAuthor = ref<'all' | 'tangwz' | 'lixq'>('all')
let refreshId = 0
let listRevision = 0

const filterOptions = [
  { key: 'all', label: '全部' },
  { key: 'tangwz', label: 'Tangwz' },
  { key: 'lixq', label: 'Lixq' },
] as const

const done = computed(() => todos.value.filter((t) => t.done))
const filteredTodos = computed(() => filterAuthor.value === 'all'
  ? todos.value
  : todos.value.filter((t) => t.author === filterAuthor.value))
const visiblePending = computed(() => {
  const list = filteredTodos.value.filter((t) => !t.done)
  if (!customOrder.value.length) return list
  const rank = new Map(customOrder.value.map((id, idx) => [id, idx]))
  return [...list].sort((a, b) => {
    const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER
    return ra - rb
  })
})

function onDragStart(id: number): void {
  draggingId.value = id
}
function onDragOver(id: number): void {
  if (draggingId.value !== null && draggingId.value !== id) dragOverId.value = id
}
function onDrop(targetId: number): void {
  const fromId = draggingId.value
  draggingId.value = null
  dragOverId.value = null
  if (fromId === null || fromId === targetId) return
  const ids = visiblePending.value.map((t) => t.id)
  const fromIdx = ids.indexOf(fromId)
  const toIdx = ids.indexOf(targetId)
  if (fromIdx === -1 || toIdx === -1) return
  ids.splice(fromIdx, 1)
  ids.splice(toIdx, 0, fromId)
  customOrder.value = ids
  safeStorage.set(ORDER_KEY, JSON.stringify(ids))
}
function onDragEnd(): void {
  draggingId.value = null
  dragOverId.value = null
}
const visibleDone = computed(() => filteredTodos.value.filter((t) => t.done))
const progressPct = computed(() => todos.value.length ? Math.round((done.value.length / todos.value.length) * 100) : 0)

const payerNames = computed(() => ({
  tangwz: 'Tangwz',
  lixq: 'Lixq',
}))

onMounted(async () => {
  if (token.value) await login(token.value)
})
onUnmounted(() => { sessionId++ })

async function login(preset?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (preset ?? tokenInput.value).trim()
  if (!candidate) {
    authError.value = '请输入口令'
    return
  }
  authenticating.value = true
  const currentSession = ++sessionId
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (currentSession !== sessionId) return
    if (!who) {
      safeStorage.remove(TOKEN_KEY)
      safeStorage.remove(AUTHOR_KEY)
      token.value = ''
      author.value = null
      authError.value = '口令不对，再想想'
      return
    }
    token.value = candidate
    author.value = who
    safeStorage.set(TOKEN_KEY, candidate)
    safeStorage.set(AUTHOR_KEY, who)
    const nextTodos = await fetchCoupleTodos(candidate)
    if (currentSession !== sessionId) return
    todos.value = nextTodos
    loggedIn.value = true
    tokenInput.value = ''
    authError.value = ''
  } catch {
    if (currentSession === sessionId) authError.value = '服务暂时不可用，稍后再试'
  } finally {
    if (currentSession === sessionId) authenticating.value = false
  }
}

function lock(): void {
  sessionId++
  refreshId++
  authenticating.value = false
  adding.value = false
  toggling.value.clear()
  removing.value.clear()
  token.value = ''
  author.value = null
  safeStorage.remove(TOKEN_KEY)
  safeStorage.remove(AUTHOR_KEY)
  loggedIn.value = false
  todos.value = []
  tokenInput.value = ''
  content.value = ''
  composerError.value = ''
  actionError.value = ''
  filterAuthor.value = 'all'
}

async function refreshTodos(currentSession: number): Promise<void> {
  const id = ++refreshId
  while (currentSession === sessionId && id === refreshId) {
    const revision = listRevision
    const result = await fetchCoupleTodos(token.value)
    if (currentSession !== sessionId || id !== refreshId) return
    if (revision !== listRevision) continue
    todos.value = result
    return
  }
}

async function add(): Promise<void> {
  if (adding.value || !content.value.trim()) return
  const currentSession = sessionId
  const submitted = content.value
  adding.value = true
  composerError.value = ''
  try {
    await coupleCreateTodo(token.value, submitted)
    if (currentSession !== sessionId) return
    if (content.value === submitted) content.value = ''
    try {
      await refreshTodos(currentSession)
    } catch {
      if (currentSession === sessionId) actionError.value = '已添加，列表刷新失败，请重新解锁后查看'
    }
  } catch (error) {
    if (currentSession === sessionId) composerError.value = error instanceof Error ? error.message : '添加失败'
  } finally {
    if (currentSession === sessionId) adding.value = false
  }
}

/** 中文输入法按 Enter 上屏候选词时 keydown 带 isComposing（旧引擎是 229 码），不能当成提交 */
function onComposerEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  add()
}

/** 只能管理自己的条目 */
function isMine(todo: CoupleTodo): boolean {
  return todo.author === author.value
}

async function toggle(id: number): Promise<void> {
  if (toggling.value.has(id)) return
  const currentSession = sessionId
  const todo = todos.value.find((item) => item.id === id)
  if (!todo) return
  toggling.value.add(id)
  actionError.value = ''
  try {
    await coupleToggleTodo(token.value, id)
    if (currentSession !== sessionId) return
    ++listRevision
    todos.value = todos.value.map((item) => item.id === id ? { ...item, done: !todo.done } : item)
  } catch (error) {
    if (currentSession === sessionId) actionError.value = error instanceof Error ? error.message : '更新失败，请稍后再试'
  } finally {
    if (currentSession === sessionId) toggling.value.delete(id)
  }
}

/** 删除中的条目：防连点导致第二条 DELETE 404 误报"删除失败" */
const removing = ref<Set<number>>(new Set())

async function remove(id: number): Promise<void> {
  if (removing.value.has(id)) return
  if (!window.confirm('删掉这一条？')) return
  const currentSession = sessionId
  removing.value.add(id)
  actionError.value = ''
  try {
    await coupleDeleteTodo(token.value, id)
    if (currentSession !== sessionId) return
    ++listRevision
    todos.value = todos.value.filter((todo) => todo.id !== id)
  } catch (error) {
    if (currentSession === sessionId) actionError.value = error instanceof Error ? error.message : '删除失败，请稍后再试'
  } finally {
    if (currentSession === sessionId) removing.value.delete(id)
  }
}

function authorName(key: string): string {
  return key === 'lixq' ? payerNames.value.lixq : payerNames.value.tangwz
}
</script>

<template>
  <div class="todos-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <!-- 登录门 -->
      <form v-if="!loggedIn" class="login glass enter-blur" style="--d: 0.1s" @submit.prevent="login()">
        <h1 class="login-title">想做的事</h1>
        <p class="login-sub">两个人的愿望清单，输入口令解锁</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          autocomplete="current-password"
          aria-label="清单口令"
          :disabled="authenticating"
          placeholder="我们的口令"
        />
        <p v-if="authError" class="error" role="alert">{{ authError }}</p>
        <button class="btn primary" type="submit" :disabled="authenticating">
          {{ authenticating ? '解锁中…' : '解锁' }}
        </button>
      </form>

      <!-- 清单 -->
      <template v-else>
        <header class="page-header enter" style="--d: 0.1s">
          <div>
            <h1 class="page-title">想做的事</h1>
            <p class="page-sub">两个人一起，一件一件去实现</p>
          </div>
          <div class="header-actions">
            <span v-if="author" class="identity-badge" :data-author="author">
              当前：{{ authorName(author) }}
            </span>
            <button class="btn ghost" type="button" @click="lock">上锁</button>
          </div>
        </header>

        <!-- 进度总览 & 作者筛选 -->
        <section class="summary glass enter" style="--d: 0.13s">
          <div class="progress-head">
            <span>愿望进度</span>
            <span class="progress-stats">已完成 {{ done.length }} / {{ todos.length }} 项 · {{ progressPct }}%</span>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" :style="{ width: `${progressPct}%` }"></div>
          </div>
          <div class="filter-pills" role="group" aria-label="按作者筛选">
            <button
              v-for="opt in filterOptions"
              :key="opt.key"
              class="filter-pill"
              type="button"
              :aria-pressed="filterAuthor === opt.key"
              @click="filterAuthor = opt.key"
            >
              {{ opt.label }}
            </button>
          </div>
        </section>

        <!-- 添加 -->
        <section class="composer glass enter" style="--d: 0.16s">
          <div class="form-row">
            <input
              v-model="content"
              class="field"
              maxlength="100"
              aria-label="想做的事"
              placeholder="想去做什么？比如：一起去看一次极光"
              @keydown.enter="onComposerEnter"
            />
            <button class="btn primary" type="button" :disabled="adding" @click="add">加进去</button>
          </div>
        </section>
        <p v-if="composerError" class="error enter" role="alert">{{ composerError }}</p>
        <p v-if="actionError" class="error enter" role="alert">{{ actionError }}</p>

        <!-- 待完成 -->
        <section class="group glass enter" style="--d: 0.22s">
          <h2 class="group-title">还没做的（{{ visiblePending.length }}）</h2>
          <EmptyState v-if="visiblePending.length === 0" :text="filterAuthor === 'all' ? '都做完啦，再想点新花样' : `${authorName(filterAuthor)} 暂无待完成项`" />
          <ul v-else class="todo-list">
            <li
              v-for="todo in visiblePending"
              :key="todo.id"
              class="todo-item"
              :class="{ 'is-dragging': draggingId === todo.id, 'is-drag-over': dragOverId === todo.id }"
              draggable="true"
              @dragstart="onDragStart(todo.id)"
              @dragover.prevent="onDragOver(todo.id)"
              @drop.prevent="onDrop(todo.id)"
              @dragend="onDragEnd"
            >
              <button
                v-if="isMine(todo)"
                class="check"
                type="button"
                :disabled="toggling.has(todo.id)"
                :aria-label="'标记完成：' + todo.content"
                @click="toggle(todo.id)"
              >
                <span class="check-dot"></span>
              </button>
              <span v-else class="check-slot" aria-hidden="true">
                <span class="check-dot is-readonly"></span>
              </span>
              <span class="todo-content">{{ todo.content }}</span>
              <span class="todo-author" :data-author="todo.author">{{ authorName(todo.author) }}</span>
              <button v-if="isMine(todo)" class="mini danger" type="button" :aria-label="`删除待办：${todo.content}`" :disabled="removing.has(todo.id)" @click="remove(todo.id)">
                删除
              </button>
            </li>
          </ul>
        </section>

        <!-- 已完成 -->
        <section v-if="visibleDone.length > 0" class="group glass done-group enter" style="--d: 0.28s">
          <h2 class="group-title">已经做了的（{{ visibleDone.length }}）</h2>
          <ul class="todo-list">
            <li v-for="todo in visibleDone" :key="todo.id" class="todo-item is-done">
              <button
                v-if="isMine(todo)"
                class="check checked"
                type="button"
                :disabled="toggling.has(todo.id)"
                aria-label="恢复未完成"
                @click="toggle(todo.id)"
              >
                <span class="check-dot checked">✓</span>
              </button>
              <span v-else class="check-slot" aria-hidden="true">
                <span class="check-dot checked is-readonly">✓</span>
              </span>
              <span class="todo-content">{{ todo.content }}</span>
              <span class="todo-author" :data-author="todo.author">{{ authorName(todo.author) }}</span>
              <button v-if="isMine(todo)" class="mini danger" type="button" :aria-label="`删除待办：${todo.content}`" :disabled="removing.has(todo.id)" @click="remove(todo.id)">
                删除
              </button>
            </li>
          </ul>
        </section>

        <PageFooter class="enter" style="--d: 0.34s" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.todos-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 4vh 16px calc(12px + env(safe-area-inset-bottom, 0px));
}

.container {
  width: min(680px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  gap: 18px;
  align-content: start;
}

.login {
  width: min(420px, 100%);
  margin: 8vh auto 0;
  padding: 36px 32px;
  display: grid;
  gap: 14px;
  text-align: center;
}

.login-title { font-size: 24px; color: var(--text-strong); }
.login-sub { font-size: 13.5px; color: rgba(255, 255, 255, 0.7); margin-bottom: 6px; }

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.page-title {
  font-size: 30px;
  font-weight: 700;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.page-sub { margin-top: 4px; font-size: 13px; color: rgba(255, 255, 255, 0.7); }

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.identity-badge,
.todo-author {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: rgba(129, 140, 248, 0.16);
  color: #c7d2fe;
  border: 1px solid rgba(129, 140, 248, 0.28);
  flex-shrink: 0;
}

.identity-badge[data-author='lixq'],
.todo-author[data-author='lixq'] {
  background: rgba(244, 114, 182, 0.16);
  color: #fbcfe8;
  border-color: rgba(244, 114, 182, 0.3);
}

.summary {
  padding: 16px 20px;
  display: grid;
  gap: 10px;
}

.progress-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 13px;
  color: var(--text-strong);
  font-weight: 600;
}

.progress-stats {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-normal);
  font-variant-numeric: tabular-nums;
}

.progress-track {
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #818cf8, #e879f9 60%, #f472b6);
  transition: width 0.45s var(--ease-soft);
}

.filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.filter-pill {
  min-height: 36px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s, color 0.2s;
}

.filter-pill[aria-pressed='true'] {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.3);
  color: #fff;
  font-weight: 600;
}

.composer { padding: 18px 20px; }
.composer .form-row .field { min-width: 0; }

.field {
  min-height: 44px;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(2, 6, 23, 0.25);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--text-strong);
}

.field::placeholder { color: rgba(255, 255, 255, 0.56); }

.field:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

.btn {
  min-height: 44px;
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.2s, transform 0.25s var(--ease-spring);
}

.btn:hover:not(:disabled) { background: var(--glass-hover); transform: translateY(-1px); }

.btn.primary {
  background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef);
  border-color: rgba(255, 255, 255, 0.25);
  color: #fff;
  font-weight: 600;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    0 6px 18px rgba(99, 102, 241, 0.4);
}

.btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
.btn.ghost { font-size: 13px; padding: 8px 14px; }
.error { color: #fca5a5; font-size: 13px; }

.group {
  padding: 22px 26px;
  display: grid;
  gap: 12px;
  align-content: start;
}

.group-title {
  font-size: 13.5px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.72);
  letter-spacing: 0.06em;
}

.todo-list { list-style: none; display: grid; gap: 8px; }

.todo-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.todo-item.is-done .todo-content {
  color: rgba(255, 255, 255, 0.68);
  text-decoration: line-through;
}

.check,
.check-slot {
  width: 44px;
  height: 44px;
  margin: -6px 0 -6px -8px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  padding: 0;
  border: none;
  background: none;
}

.check { cursor: pointer; touch-action: manipulation; }

.check-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.34);
  color: #fff;
  font-size: 12px;
  line-height: 1;
  display: grid;
  place-items: center;
  transition: border-color 0.2s, background 0.2s, transform 0.15s;
}

.check:hover .check-dot { border-color: #f472b6; }
.check:active .check-dot { transform: scale(0.88); }

.check-dot.checked {
  background: linear-gradient(145deg, #818cf8, #ec4899);
  border-color: transparent;
  animation: check-pop 0.35s var(--ease-spring);
}

.check-dot.is-readonly {
  border-style: dashed;
  opacity: 0.5;
  animation: none;
}

@keyframes check-pop {
  0% { transform: scale(0.7); }
  60% { transform: scale(1.22); }
  100% { transform: scale(1); }
}

.todo-content {
  flex: 1;
  min-width: 0;
  font-size: 14.5px;
  color: var(--text-strong);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.mini {
  min-width: 44px;
  min-height: 44px;
  padding: 0 10px;
  margin: -6px -6px -6px 0;
  border: none;
  border-radius: 10px;
  background: none;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.68);
  cursor: pointer;
  flex-shrink: 0;
}

.mini:hover { color: var(--text-strong); }
.mini.danger:hover { color: #fca5a5; }

@media (max-width: 560px) {
  .login { padding: 28px 20px; }
  .page-title { font-size: 27px; }
  .summary, .composer, .group { padding-left: 16px; padding-right: 16px; }
  .todo-item { flex-wrap: wrap; gap: 4px 8px; }
  .todo-content { flex-basis: calc(100% - 44px); }
  .todo-author { margin-left: 36px; }
  .mini { margin-left: auto; }
}

@media (prefers-reduced-motion: reduce) {
  .progress-fill, .check-dot { transition: none; animation: none; }
}
.todo-item[draggable="true"]{cursor:grab}.todo-item.is-dragging{opacity:.45}.todo-item.is-drag-over{outline:1px dashed rgba(255,255,255,.45)}
</style>
