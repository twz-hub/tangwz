<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import { coupleConfig } from '@/config'
import {
  coupleCheckToken,
  coupleCreateExpense,
  coupleDeleteExpense,
  fetchCoupleExpenses,
  type CoupleExpense,
} from '@/lib/api'

const TOKEN_KEY = 'tangwz:couple-token'

const token = ref(localStorage.getItem(TOKEN_KEY) ?? '')
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)

const expenses = ref<CoupleExpense[]>([])
const payer = ref<'tangwz' | 'lixq'>('tangwz')
const amount = ref('')
const note = ref('')
const composerError = ref('')
const posting = ref(false)

const payerNames = computed(() => ({
  tangwz: coupleConfig.names[0] ?? 'Tangwz',
  lixq: coupleConfig.names[1] ?? 'Lixq',
}))

onMounted(async () => {
  if (token.value) await login(token.value)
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
    expenses.value = await fetchCoupleExpenses(candidate)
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
  expenses.value = []
}

async function loadExpenses(): Promise<void> {
  expenses.value = await fetchCoupleExpenses(token.value)
}

async function addExpense(): Promise<void> {
  const yuan = Number(amount.value)
  if (!Number.isFinite(yuan) || yuan <= 0) {
    composerError.value = '金额要大于 0'
    return
  }
  posting.value = true
  composerError.value = ''
  try {
    await coupleCreateExpense(token.value, payer.value, Math.round(yuan * 100), note.value)
    amount.value = ''
    note.value = ''
    await loadExpenses()
  } catch (error) {
    composerError.value = error instanceof Error ? error.message : '记账失败'
  } finally {
    posting.value = false
  }
}

async function remove(id: number): Promise<void> {
  if (!window.confirm('删掉这笔账？')) return
  await coupleDeleteExpense(token.value, id)
  await loadExpenses()
}

function formatYuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`
}

function isThisMonth(ts: number): boolean {
  const d = new Date(ts)
  const n = new Date()
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth()
}

const monthExpenses = computed(() => expenses.value.filter((e) => isThisMonth(e.created_at)))
const monthTotal = computed(() => monthExpenses.value.reduce((s, e) => s + e.amount, 0))
const monthByPayer = computed(() => ({
  tangwz: monthExpenses.value.filter((e) => e.payer === 'tangwz').reduce((s, e) => s + e.amount, 0),
  lixq: monthExpenses.value.filter((e) => e.payer === 'lixq').reduce((s, e) => s + e.amount, 0),
}))

/** AA 结算提示：垫付多的一方，另一方应转差额的一半 */
const settlement = computed(() => {
  const t = monthByPayer.value.tangwz / 100
  const l = monthByPayer.value.lixq / 100
  if (t + l <= 0) return null
  if (Math.abs(t - l) < 0.005) return { text: `本月 ${payerNames.value.tangwz} 和 ${payerNames.value.lixq} 账目正好持平` }
  return t > l
    ? { text: `本月 ${payerNames.value.lixq} 应转给 ${payerNames.value.tangwz} ¥${((t - l) / 2).toFixed(2)}` }
    : { text: `本月 ${payerNames.value.tangwz} 应转给 ${payerNames.value.lixq} ¥${((l - t) / 2).toFixed(2)}` }
})

function payerName(key: string): string {
  return key === 'tangwz' ? payerNames.value.tangwz : payerNames.value.lixq
}

function formatDay(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="expenses-page">
    <main class="container">
      <RouterLink class="back enter" to="/">← 返回主页</RouterLink>

      <!-- 登录门 -->
      <section v-if="!loggedIn" class="login glass enter-blur" style="--d: 0.1s">
        <h1 class="login-title">共同记账</h1>
        <p class="login-sub">账本是私密的，输入你们共享的口令</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          placeholder="我们的口令"
          @keyup.enter="login()"
        />
        <p v-if="authError" class="error">{{ authError }}</p>
        <button class="btn primary" type="button" @click="login()">进入记账本</button>
      </section>

      <!-- 记账本 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <div>
            <h1 class="admin-title">共同记账</h1>
            <p class="admin-sub">本月已记 {{ monthExpenses.length }} 笔</p>
          </div>
          <div class="header-actions">
            <RouterLink class="btn ghost" to="/love">去情侣空间</RouterLink>
            <button class="btn ghost" type="button" @click="logout">上锁</button>
          </div>
        </header>

        <!-- 统计 -->
        <section class="stats glass enter" style="--d: 0.16s">
          <div class="stat-cell">
            <span class="stat-num">{{ formatYuan(monthTotal) }}</span>
            <span class="stat-label">本月支出</span>
          </div>
          <div class="stat-cell">
            <span class="stat-num">{{ formatYuan(monthByPayer.tangwz) }}</span>
            <span class="stat-label">{{ payerNames.tangwz }} 垫付</span>
          </div>
          <div class="stat-cell">
            <span class="stat-num">{{ formatYuan(monthByPayer.lixq) }}</span>
            <span class="stat-label">{{ payerNames.lixq }} 垫付</span>
          </div>
        </section>

        <!-- 结算提示 -->
        <p v-if="settlement" class="settle glass enter" style="--d: 0.2s">
          {{ settlement.text }}
        </p>

        <!-- 记一笔 -->
        <section class="composer glass enter" style="--d: 0.24s">
          <div class="composer-row">
            <select v-model="payer" class="field payer" aria-label="谁付的">
              <option value="tangwz">{{ payerNames.tangwz }}</option>
              <option value="lixq">{{ payerNames.lixq }}</option>
            </select>
            <input v-model="amount" class="field amount" type="number" min="0.01" step="0.01" placeholder="金额 ¥" />
            <input v-model="note" class="field note" maxlength="60" placeholder="备注（买了什么）" />
            <button class="btn primary" type="button" :disabled="posting" @click="addExpense">
              记一笔
            </button>
          </div>
          <p v-if="composerError" class="error">{{ composerError }}</p>
        </section>

        <!-- 本月账目 -->
        <section class="list glass enter" style="--d: 0.28s">
          <h2 class="list-title">本月账目</h2>
          <p v-if="monthExpenses.length === 0" class="empty">本月还没有账目。</p>
          <ul>
            <li v-for="expense in monthExpenses" :key="expense.id" class="expense-row">
              <span class="payer-chip">{{ payerName(expense.payer) }}</span>
              <span class="expense-note">{{ expense.note || '—' }}</span>
              <span class="expense-date">{{ formatDay(expense.created_at) }}</span>
              <span class="expense-amount">{{ formatYuan(expense.amount) }}</span>
              <button class="mini danger" type="button" @click="remove(expense.id)">删除</button>
            </li>
          </ul>
        </section>
      </template>

      <PageFooter class="enter" style="--d: 0.34s" />
    </main>
  </div>
</template>

<style scoped>
.expenses-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 4vh 16px 0;
}

.container {
  width: min(760px, 100%);
  margin: 0 auto;
  flex: 1;
  display: grid;
  gap: 20px;
  align-content: start;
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

.btn {
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  text-align: center;
  flex-shrink: 0;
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

.btn.ghost {
  text-decoration: none;
  font-size: 13px;
  padding: 8px 14px;
}

.stats {
  padding: 20px 22px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.stat-cell {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 16px 12px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.stat-num {
  font-size: 24px;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.stat-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

.settle {
  padding: 14px 20px;
  border-radius: var(--radius-chip);
  background: rgba(244, 114, 182, 0.1);
  border: 1px solid rgba(244, 114, 182, 0.28);
  color: var(--text-strong);
  font-size: 14px;
  text-align: center;
}

.composer {
  padding: 20px 24px;
  display: grid;
  gap: 12px;
}

.composer-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.composer-row .payer {
  flex: 0 0 auto;
  width: 120px;
  appearance: none;
  cursor: pointer;
}

.composer-row .amount {
  flex: 0 0 130px;
}

.composer-row .note {
  flex: 1;
  min-width: 160px;
}

.error {
  color: #fca5a5;
  font-size: 13px;
}

.list {
  padding: 22px 26px;
  display: grid;
  gap: 12px;
}

.list-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.empty {
  color: var(--text-dim);
  font-size: 13.5px;
}

.list ul {
  list-style: none;
  display: grid;
  gap: 8px;
}

.expense-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.payer-chip {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(129, 140, 248, 0.15);
  border: 1px solid rgba(129, 140, 248, 0.3);
  color: var(--text-strong);
  flex-shrink: 0;
}

.expense-note {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--text-normal);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.expense-date {
  font-size: 12px;
  color: var(--text-dim);
  flex-shrink: 0;
}

.expense-amount {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
}

.mini {
  border: none;
  background: none;
  font-size: 12px;
  color: var(--text-dim);
  cursor: pointer;
  flex-shrink: 0;
}

.mini:hover {
  color: var(--text-strong);
}

.mini.danger:hover {
  color: #fca5a5;
}

@media (max-width: 640px) {
  .composer-row .note {
    flex-basis: 100%;
  }
}
</style>
