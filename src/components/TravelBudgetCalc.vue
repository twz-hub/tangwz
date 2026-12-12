<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { safeStorage } from '@/utils'

export type BudgetCategory = '交通' | '住宿' | '餐饮' | '门票' | '购物' | '其他'

export interface BudgetItem {
  id: string
  name: string
  category: BudgetCategory
  estimated: number
  actual: number
  shared: boolean
}

export interface BudgetState {
  targetBudget: number
  peopleCount: number
  items: BudgetItem[]
}

const CATEGORIES: BudgetCategory[] = ['交通', '住宿', '餐饮', '门票', '购物', '其他']

const props = withDefaults(defineProps<{
  tripId?: number | null
  tripTitle?: string
}>(), {
  tripId: null,
  tripTitle: '',
})

const storageKey = computed(() =>
  props.tripId != null ? `tangwz:travel-budget:${props.tripId}` : 'tangwz:travel-budget:draft',
)

const expanded = ref(true)
const targetBudget = ref<number>(3000)
const peopleCount = ref<number>(2)
const items = ref<BudgetItem[]>([])

const editingId = ref<string | null>(null)
const draft = reactive<{
  name: string
  category: BudgetCategory
  estimated: string
  actual: string
  shared: boolean
}>({
  name: '',
  category: '交通',
  estimated: '',
  actual: '',
  shared: true,
})

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function toAmount(val: string | number): number {
  const n = typeof val === 'number' ? val : Number.parseFloat(val)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.round(n * 100) / 100
}

function formatMoney(val: number): string {
  return val.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function loadState(): void {
  const raw = safeStorage.get(storageKey.value)
  if (!raw) {
    targetBudget.value = 3000
    peopleCount.value = 2
    items.value = []
    resetDraft()
    return
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BudgetState>
    targetBudget.value = typeof parsed.targetBudget === 'number' && parsed.targetBudget >= 0 ? parsed.targetBudget : 3000
    peopleCount.value = typeof parsed.peopleCount === 'number' && parsed.peopleCount >= 1 ? Math.floor(parsed.peopleCount) : 2
    items.value = Array.isArray(parsed.items)
      ? parsed.items
          .filter((it): it is BudgetItem => Boolean(it && typeof it.id === 'string' && typeof it.name === 'string'))
          .map((it) => ({
            id: it.id,
            name: it.name,
            category: CATEGORIES.includes(it.category) ? it.category : '其他',
            estimated: toAmount(it.estimated),
            actual: toAmount(it.actual),
            shared: it.shared !== false,
          }))
      : []
  } catch {
    targetBudget.value = 3000
    peopleCount.value = 2
    items.value = []
  }
  resetDraft()
}

function saveState(): void {
  const payload: BudgetState = {
    targetBudget: toAmount(targetBudget.value),
    peopleCount: Math.max(1, Math.floor(peopleCount.value || 2)),
    items: items.value,
  }
  safeStorage.set(storageKey.value, JSON.stringify(payload))
}

function resetDraft(): void {
  editingId.value = null
  draft.name = ''
  draft.category = '交通'
  draft.estimated = ''
  draft.actual = ''
  draft.shared = true
}

function submitItem(): void {
  const name = draft.name.trim()
  if (!name) return
  const estimated = toAmount(draft.estimated)
  const actual = toAmount(draft.actual)

  if (editingId.value) {
    const idx = items.value.findIndex((it) => it.id === editingId.value)
    if (idx >= 0) {
      items.value.splice(idx, 1, {
        id: editingId.value,
        name,
        category: draft.category,
        estimated,
        actual,
        shared: draft.shared,
      })
    }
  } else {
    items.value.push({
      id: newId(),
      name,
      category: draft.category,
      estimated,
      actual,
      shared: draft.shared,
    })
  }
  saveState()
  resetDraft()
}

function startEdit(item: BudgetItem): void {
  editingId.value = item.id
  draft.name = item.name
  draft.category = item.category
  draft.estimated = item.estimated ? String(item.estimated) : ''
  draft.actual = item.actual ? String(item.actual) : ''
  draft.shared = item.shared
}

function removeItem(id: string): void {
  items.value = items.value.filter((it) => it.id !== id)
  if (editingId.value === id) resetDraft()
  saveState()
}

const totalEstimated = computed(() =>
  Math.round(items.value.reduce((sum, it) => sum + it.estimated, 0) * 100) / 100,
)

const totalActual = computed(() =>
  Math.round(items.value.reduce((sum, it) => sum + it.actual, 0) * 100) / 100,
)

// 用于对比目标预算的基准：有实际支出时以实际为准，否则以预估为准
const activeTotal = computed(() => (totalActual.value > 0 ? totalActual.value : totalEstimated.value))

const perPersonCost = computed(() => {
  const count = Math.max(1, peopleCount.value || 1)
  const total = items.value.reduce((sum, it) => {
    const base = it.actual > 0 ? it.actual : it.estimated
    return sum + (it.shared ? base / count : base)
  }, 0)
  return Math.round(total * 100) / 100
})

const budgetDiff = computed(() => Math.round((targetBudget.value - activeTotal.value) * 100) / 100)
const isOverBudget = computed(() => targetBudget.value > 0 && budgetDiff.value < 0)
const budgetUsagePct = computed(() => {
  if (targetBudget.value <= 0) return 0
  return Math.min(100, Math.round((activeTotal.value / targetBudget.value) * 100))
})

const categoryBreakdown = computed(() => {
  const total = activeTotal.value
  return CATEGORIES.map((cat) => {
    const catItems = items.value.filter((it) => it.category === cat)
    const estimated = Math.round(catItems.reduce((s, it) => s + it.estimated, 0) * 100) / 100
    const actual = Math.round(catItems.reduce((s, it) => s + it.actual, 0) * 100) / 100
    const value = actual > 0 ? actual : estimated
    const pct = total > 0 ? Math.round((value / total) * 100) : 0
    return { category: cat, estimated, actual, value, pct, count: catItems.length }
  })
})

watch(() => props.tripId, loadState, { immediate: true })
watch([targetBudget, peopleCount], saveState)
</script>

<template>
  <section class="travel-budget" aria-label="旅行预算计算器">
    <div class="travel-editor-heading">
      <h4>旅行预算计算器</h4>
      <button class="travel-link" type="button" @click="expanded = !expanded">
        {{ expanded ? '收起预算' : '展开预算' }}
      </button>
    </div>

    <div v-if="expanded" class="travel-budget-body">
      <div class="travel-budget-config form-row">
        <label class="field">
          目标预算 (¥)
          <input v-model.number="targetBudget" type="number" min="0" step="50" placeholder="3000" />
        </label>
        <label class="field is-compact">
          同行人数 (AA)
          <input v-model.number="peopleCount" type="number" min="1" max="20" step="1" />
        </label>
      </div>

      <div class="travel-budget-stats">
        <div class="travel-budget-stat glass-chip">
          <span>预估总计</span>
          <strong>¥{{ formatMoney(totalEstimated) }}</strong>
        </div>
        <div class="travel-budget-stat glass-chip">
          <span>实际支出</span>
          <strong>¥{{ formatMoney(totalActual) }}</strong>
        </div>
        <div class="travel-budget-stat glass-chip">
          <span>人均 ({{ peopleCount }}人AA)</span>
          <strong>¥{{ formatMoney(perPersonCost) }}</strong>
        </div>
        <div class="travel-budget-stat glass-chip" :class="isOverBudget ? 'is-over' : 'is-ok'">
          <span>{{ isOverBudget ? '已超支' : '预算结余' }}</span>
          <strong>¥{{ formatMoney(Math.abs(budgetDiff)) }}</strong>
        </div>
      </div>

      <div v-if="targetBudget > 0" class="travel-budget-meter" aria-label="预算使用进度">
        <div class="travel-budget-meter-head">
          <span>预算使用率 ({{ totalActual > 0 ? '按实际' : '按预估' }})</span>
          <span>{{ budgetUsagePct }}%</span>
        </div>
        <div class="travel-progress">
          <span :class="{ 'is-over': isOverBudget }" :style="{ width: `${budgetUsagePct}%` }" />
        </div>
      </div>

      <div v-if="items.length" class="travel-budget-bars">
        <div v-for="row in categoryBreakdown" :key="row.category" class="travel-budget-bar-row">
          <span class="travel-budget-cat">{{ row.category }}</span>
          <div class="travel-budget-bar-track" aria-hidden="true">
            <span :style="{ width: `${row.pct}%` }" />
          </div>
          <span class="travel-budget-bar-val">¥{{ formatMoney(row.value) }} ({{ row.pct }}%)</span>
        </div>
      </div>

      <form class="travel-budget-form" @submit.prevent="submitItem">
        <div class="form-row">
          <select v-model="draft.category" class="field is-compact" aria-label="预算分类">
            <option v-for="cat in CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
          </select>
          <input v-model="draft.name" class="field" maxlength="80" placeholder="项目名称，如高铁票、海景民宿" required aria-label="预算项目名称" />
        </div>
        <div class="form-row">
          <input v-model="draft.estimated" class="field" type="number" min="0" step="0.01" placeholder="预估金额 (¥)" aria-label="预估金额" />
          <input v-model="draft.actual" class="field" type="number" min="0" step="0.01" placeholder="实际金额 (¥)" aria-label="实际金额" />
          <button type="button" class="check-chip" :class="{ on: draft.shared }" @click="draft.shared = !draft.shared">
            {{ draft.shared ? 'AA均摊' : '个人独享' }}
          </button>
          <button v-if="editingId" class="travel-link" type="button" @click="resetDraft">取消</button>
          <button class="travel-primary" type="submit">{{ editingId ? '保存修改' : '添加一笔' }}</button>
        </div>
      </form>

      <p v-if="!items.length" class="travel-state">还没有预算明细，添加一笔来规划这次旅行吧。</p>
      <ul v-else class="travel-budget-list">
        <li v-for="item in items" :key="item.id">
          <div class="travel-budget-item-info">
            <span class="travel-chip">{{ item.category }}</span>
            <strong>{{ item.name }}</strong>
            <small>{{ item.shared ? 'AA' : '独享' }}</small>
          </div>
          <div class="travel-budget-item-amounts">
            <span>预估 ¥{{ formatMoney(item.estimated) }}</span>
            <span>实际 ¥{{ formatMoney(item.actual) }}</span>
            <button class="travel-link" type="button" @click="startEdit(item)">编辑</button>
            <button class="travel-link" type="button" @click="removeItem(item.id)">删除</button>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>
