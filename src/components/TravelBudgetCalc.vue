<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import {
  BUDGET_CATEGORIES,
  BUDGET_CURRENCIES,
  BUDGET_PAYMENT_METHODS,
  BUDGET_TEMPLATES,
  buildTravelBudgetV6Summary,
  buildTravelBudgetV13Summary,
  computeBudgetSettlement,
  computeDailyBurnSchedule,
  computeRemainingSafeSpend,
  convertToCny,
  exportBudgetCsvReport,
  formatBudgetMarkdownReport,
  generateBudgetOptimizationSuggestions,
  getBudgetStorageKey,
  getCurrencyMeta,
  getItemActualCny,
  getItemEstimatedCny,
  normalizeBudgetItem,
  summarizeBudget,
  summarizeCurrencyExposure,
  summarizePaymentMethods,
  type BudgetCategory,
  type BudgetCurrencyCode,
  type BudgetItem,
  type BudgetPayer,
  type BudgetPaymentMethod,
  type BudgetSplitMode,
  type BudgetState,
  type BudgetTemplate,
} from '@/lib/travel-budget'
import { safeStorage } from '@/utils'

export type { BudgetCategory, BudgetItem, BudgetState }

const CATEGORIES = BUDGET_CATEGORIES

const props = withDefaults(
  defineProps<{
    tripId?: number | null
    tripTitle?: string
  }>(),
  {
    tripId: null,
    tripTitle: '',
  },
)

const profile = useCoupleProfile()
const authorNames = computed<[string, string]>(() => [
  profile.value?.name1 || 'Tangwz',
  profile.value?.name2 || 'Lixq',
])

const storageKey = computed(() => getBudgetStorageKey(props.tripId))

const expanded = ref(true)
const activeSubTab = ref<'items' | 'daily' | 'settlement' | 'alerts'>('items')
const targetBudget = ref<number>(3000)
const peopleCount = ref<number>(2)
const tripDays = ref<number>(3)
const elapsedDays = ref<number>(0)
const items = ref<BudgetItem[]>([])
const categoryCaps = reactive<Partial<Record<BudgetCategory, number>>>({})

const filterCategory = ref<'all' | BudgetCategory>('all')
const filterPayer = ref<'all' | BudgetPayer>('all')
const filterStatus = ref<'all' | 'unpaid' | 'over'>('all')
const copyFeedback = ref('')

const editingId = ref<string | null>(null)
const draft = reactive<{
  name: string
  category: BudgetCategory
  currency: BudgetCurrencyCode
  estimated: string
  actual: string
  payer: BudgetPayer
  splitMode: BudgetSplitMode
  tangwzRatio: number
  dayIndex: number
  paid: boolean
  paymentMethod: BudgetPaymentMethod
  refundable: boolean
  note: string
}>({
  name: '',
  category: '交通',
  currency: 'CNY',
  estimated: '',
  actual: '',
  payer: 'tangwz',
  splitMode: 'aa',
  tangwzRatio: 50,
  dayIndex: 0,
  paid: false,
  paymentMethod: 'wechat',
  refundable: false,
  note: '',
})

const DAY_OPTIONS = [
  { value: 0, label: '全程' },
  { value: 1, label: 'Day 1' },
  { value: 2, label: 'Day 2' },
  { value: 3, label: 'Day 3' },
  { value: 4, label: 'Day 4' },
  { value: 5, label: 'Day 5' },
  { value: 6, label: 'Day 6' },
  { value: 7, label: 'Day 7' },
]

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

function clearCategoryCaps(): void {
  for (const cat of CATEGORIES) {
    delete categoryCaps[cat]
  }
}

function loadState(): void {
  const raw = safeStorage.get(storageKey.value)
  clearCategoryCaps()
  if (!raw) {
    targetBudget.value = 3000
    peopleCount.value = 2
    items.value = []
    resetDraft()
    return
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BudgetState>
    targetBudget.value =
      typeof parsed.targetBudget === 'number' && parsed.targetBudget >= 0 ? parsed.targetBudget : 3000
    peopleCount.value =
      typeof parsed.peopleCount === 'number' && parsed.peopleCount >= 1
        ? Math.floor(parsed.peopleCount)
        : 2
    items.value = Array.isArray(parsed.items)
      ? parsed.items
          .filter((it): it is BudgetItem => Boolean(it && typeof it.id === 'string' && typeof it.name === 'string'))
          .map((it) => normalizeBudgetItem(it))
      : []
    if (parsed.categoryCaps && typeof parsed.categoryCaps === 'object') {
      for (const cat of CATEGORIES) {
        const capVal = parsed.categoryCaps[cat]
        if (typeof capVal === 'number' && Number.isFinite(capVal) && capVal > 0) {
          categoryCaps[cat] = Math.round(capVal * 100) / 100
        }
      }
    }
  } catch {
    targetBudget.value = 3000
    peopleCount.value = 2
    items.value = []
  }
  resetDraft()
}

function saveState(): void {
  const capsToSave: Partial<Record<BudgetCategory, number>> = {}
  for (const cat of CATEGORIES) {
    const c = categoryCaps[cat]
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      capsToSave[cat] = toAmount(c)
    }
  }
  const payload: BudgetState = {
    targetBudget: toAmount(targetBudget.value),
    peopleCount: Math.max(1, Math.floor(peopleCount.value || 2)),
    items: items.value,
    categoryCaps: capsToSave,
  }
  safeStorage.set(storageKey.value, JSON.stringify(payload))
}

function resetDraft(): void {
  editingId.value = null
  draft.name = ''
  draft.category = '交通'
  draft.currency = 'CNY'
  draft.estimated = ''
  draft.actual = ''
  draft.payer = 'tangwz'
  draft.splitMode = 'aa'
  draft.tangwzRatio = 50
  draft.dayIndex = 0
  draft.paid = false
  draft.paymentMethod = 'wechat'
  draft.refundable = false
  draft.note = ''
}

const draftCurrencyMeta = computed(() => getCurrencyMeta(draft.currency))
const draftPreviewCny = computed(() => {
  if (draft.currency === 'CNY') return null
  const est = toAmount(draft.estimated)
  const act = toAmount(draft.actual)
  const base = act > 0 ? act : est
  if (base <= 0) return null
  return convertToCny(base, draft.currency)
})

function submitItem(): void {
  const name = draft.name.trim()
  if (!name) return
  const estimated = toAmount(draft.estimated)
  const actual = toAmount(draft.actual)
  const shared = draft.splitMode !== 'payer_only'

  const normalized = normalizeBudgetItem({
    id: editingId.value ?? newId(),
    name,
    category: draft.category,
    currency: draft.currency,
    estimated,
    actual,
    shared,
    payer: draft.payer,
    splitMode: draft.splitMode,
    tangwzRatio: draft.tangwzRatio,
    dayIndex: draft.dayIndex,
    paid: draft.paid,
    paymentMethod: draft.paymentMethod,
    refundable: draft.refundable,
    note: draft.note,
  })

  if (editingId.value) {
    const idx = items.value.findIndex((it) => it.id === editingId.value)
    if (idx >= 0) {
      items.value.splice(idx, 1, normalized)
    }
  } else {
    items.value.push(normalized)
  }
  saveState()
  resetDraft()
}

function startEdit(item: BudgetItem): void {
  editingId.value = item.id
  draft.name = item.name
  draft.category = item.category
  draft.currency = item.currency ?? 'CNY'
  draft.estimated = item.estimated ? String(item.estimated) : ''
  draft.actual = item.actual ? String(item.actual) : ''
  draft.payer = item.payer ?? 'tangwz'
  draft.splitMode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
  draft.tangwzRatio = item.tangwzRatio ?? 50
  draft.dayIndex = item.dayIndex ?? 0
  draft.paid = Boolean(item.paid)
  draft.paymentMethod = item.paymentMethod ?? 'wechat'
  draft.refundable = Boolean(item.refundable)
  draft.note = item.note ?? ''
  activeSubTab.value = 'items'
}

function toggleItemPaid(item: BudgetItem): void {
  item.paid = !item.paid
  saveState()
}

function removeItem(id: string): void {
  items.value = items.value.filter((it) => it.id !== id)
  if (editingId.value === id) resetDraft()
  saveState()
}

function applyTemplate(tpl: BudgetTemplate, replace = false): void {
  const created = tpl.items.map((raw) =>
    normalizeBudgetItem({
      id: newId(),
      name: raw.name,
      category: raw.category,
      estimated: raw.estimated,
      actual: raw.actual ?? 0,
      currency: raw.currency ?? 'CNY',
      payer: raw.payer ?? 'tangwz',
      splitMode: raw.splitMode ?? 'aa',
      shared: (raw.splitMode ?? 'aa') !== 'payer_only',
      dayIndex: raw.dayIndex ?? 0,
      paid: false,
      note: raw.note ?? '',
    }),
  )
  if (replace || items.value.length === 0) {
    items.value = created
    targetBudget.value = tpl.recommendedBudget
  } else {
    items.value.push(...created)
  }
  saveState()
  activeSubTab.value = 'items'
}

const summary = computed(() =>
  summarizeBudget(items.value, targetBudget.value, peopleCount.value, categoryCaps),
)

const totalEstimated = computed(() => summary.value.totalEstimated)
const totalActual = computed(() => summary.value.totalActual)
const perPersonCost = computed(() => summary.value.perPersonCost)
const budgetDiff = computed(() => summary.value.budgetDiff)
const isOverBudget = computed(() => summary.value.isOverBudget)
const v6Summary = computed(() =>
  buildTravelBudgetV6Summary(
    items.value,
    targetBudget.value,
    tripDays.value,
    elapsedDays.value,
    authorNames.value,
  ),
)
const budgetUsagePct = computed(() => summary.value.budgetUsagePct)
const categoryBreakdown = computed(() => summary.value.breakdown)

const settlement = computed(() => computeBudgetSettlement(items.value, authorNames.value))
const dailyBurn = computed(() => computeDailyBurnSchedule(items.value, targetBudget.value, tripDays.value))
const paymentMethodsSummary = computed(() => summarizePaymentMethods(items.value))
const optimizationSuggestions = computed(() =>
  generateBudgetOptimizationSuggestions(items.value, targetBudget.value, peopleCount.value, categoryCaps),
)
const budgetHealthSummary = computed(() => {
  const days = Math.max(1, tripDays.value || 1)
  const people = Math.max(1, peopleCount.value || 1)
  const dailyPerPerson = totalActual.value / days / people
  const pct = budgetUsagePct.value
  const statusLabel = isOverBudget.value ? '超支预警' : pct >= 85 ? '接近上限' : '预算健康'
  const topCat = categoryBreakdown.value.length
    ? [...categoryBreakdown.value].sort((a, b) => b.value - a.value)[0]
    : null
  return {
    dailyPerPerson,
    pct,
    statusLabel,
    topCategory: topCat ? `${topCat.category} (${topCat.pct}%)` : '暂无支出',
  }
})

async function copyCsvBill(): Promise<void> {
  const csv = exportBudgetCsvReport(items.value, authorNames.value)
  try {
    await navigator.clipboard.writeText(csv)
    copyFeedback.value = '已复制 CSV'
    setTimeout(() => {
      copyFeedback.value = ''
    }, 2200)
  } catch {
    copyFeedback.value = '复制失败'
  }
}

const hasActiveFilters = computed(
  () => filterCategory.value !== 'all' || filterPayer.value !== 'all' || filterStatus.value !== 'all',
)

function resetFilters(): void {
  filterCategory.value = 'all'
  filterPayer.value = 'all'
  filterStatus.value = 'all'
}

function getItemOverrunCny(item: BudgetItem): number {
  const est = getItemEstimatedCny(item)
  const act = getItemActualCny(item)
  if (act > 0 && est > 0 && act > est) {
    return Math.round((act - est) * 100) / 100
  }
  return 0
}

const perPersonDailyAllowance = computed(() => {
  const days = Math.max(1, Math.floor(tripDays.value || 1))
  const people = Math.max(1, Math.floor(peopleCount.value || 1))
  return Math.round((toAmount(targetBudget.value) / days / people) * 100) / 100
})

const topSpendingCategory = computed(() => {
  const list = categoryBreakdown.value
  return list.length ? list[0] : null
})

const filteredItems = computed(() => {
  return items.value.filter((it) => {
    if (filterCategory.value !== 'all' && it.category !== filterCategory.value) return false
    const payer = it.payer ?? 'tangwz'
    if (filterPayer.value !== 'all' && payer !== filterPayer.value) return false
    if (filterStatus.value === 'unpaid' && it.paid) return false
    if (filterStatus.value === 'over') {
      const est = getItemEstimatedCny(it)
      const act = getItemActualCny(it)
      if (!(act > 0 && est > 0 && act > est)) return false
    }
    return true
  })
})

function selectCategoryFromBreakdown(cat: BudgetCategory): void {
  filterCategory.value = filterCategory.value === cat ? 'all' : cat
  activeSubTab.value = 'items'
}

function formatItemSplitLabel(item: BudgetItem): string {
  const mode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
  if (mode === 'aa') return 'AA均摊'
  if (mode === 'payer_only') return '自理'
  return `${authorNames.value[0]} ${item.tangwzRatio ?? 50}%`
}

function updateCategoryCap(cat: BudgetCategory, event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  const val = toAmount(raw)
  if (val > 0) {
    categoryCaps[cat] = val
  } else {
    delete categoryCaps[cat]
  }
  saveState()
}

async function copyMarkdownBill(): Promise<void> {
  const md = formatBudgetMarkdownReport(
    props.tripTitle || '我们的旅程',
    items.value,
    targetBudget.value,
    peopleCount.value,
    authorNames.value,
  )
  try {
    await navigator.clipboard.writeText(md)
    copyFeedback.value = '已复制账单'
    setTimeout(() => {
      copyFeedback.value = ''
    }, 2200)
  } catch {
    copyFeedback.value = '复制失败'
  }
}

watch(() => props.tripId, loadState, { immediate: true })
watch([targetBudget, peopleCount], saveState)

const remainingSafeSpend = computed(() =>
  computeRemainingSafeSpend(items.value, targetBudget.value, tripDays.value, elapsedDays.value),
)
const currencyExposure = computed(() =>
  summarizeCurrencyExposure(items.value).filter((c) => c.currency !== 'CNY'),
)
const v13Summary = computed(() =>
  buildTravelBudgetV13Summary(
    items.value,
    targetBudget.value,
    tripDays.value,
    elapsedDays.value,
    authorNames.value,
    categoryCaps,
    5,
    peopleCount.value,
  ),
)
const v12Summary = computed(() => v13Summary.value.v12)
const v11Summary = computed(() => v12Summary.value.v11)
const v10Summary = computed(() => v11Summary.value.v10)
const v9Summary = computed(() => v10Summary.value.v9)
const v8Summary = computed(() => v9Summary.value.v8)
const v7Summary = computed(() => v8Summary.value.v7)
</script>

<template>
  <section class="travel-budget" aria-label="旅行预算计算器">
    <div class="travel-editor-heading">
      <div class="travel-budget-head-title">
        <h4>旅行预算计算器</h4>
        <span class="travel-budget-alert-pill" role="status">
          {{ budgetHealthSummary.statusLabel }} · {{ Math.round(budgetUsagePct) }}%
        </span>
        <span v-if="summary.alertCategories.length" class="travel-budget-alert-pill" role="status">
          ⚠️ {{ summary.alertCategories.join(' / ') }} 占比偏高
        </span>
      </div>
      <div class="travel-budget-head-actions">
        <button class="travel-link" type="button" @click="copyCsvBill">
          导出 CSV
        </button>
        <button class="travel-link" type="button" @click="copyMarkdownBill">
          {{ copyFeedback || '复制 Markdown 账单' }}
        </button>
        <button class="travel-link" type="button" @click="expanded = !expanded">
          {{ expanded ? '收起预算' : '展开预算' }}
        </button>
      </div>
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
        <label class="field is-compact">
          行程天数
          <input v-model.number="tripDays" type="number" min="1" max="30" step="1" />
        </label>
      </div>

      <div class="travel-budget-stats">
        <div class="travel-budget-stat glass-chip">
          <span>预估总计 (折算¥)</span>
          <strong>¥{{ formatMoney(totalEstimated) }}</strong>
        </div>
        <div class="travel-budget-stat glass-chip">
          <span>实际支出 (折算¥)</span>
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
        <div class="travel-budget-stat glass-chip">
          <span>人均日均预算 ({{ peopleCount }}人·{{ tripDays }}天)</span>
          <strong>
            ¥{{ formatMoney(perPersonDailyAllowance) }}
            <small>· 剩余日均 ¥{{ formatMoney(remainingSafeSpend.safeDailySpendCny) }}</small>
          </strong>
        </div>
      </div>

      <div v-if="targetBudget > 0" class="travel-budget-meter" aria-label="预算使用进度">
        <div class="travel-budget-meter-head">
          <span>
            预算使用率 ({{ totalActual > 0 ? '按实际' : '按预估' }}) · 已付 ¥{{ formatMoney(summary.paidTotal) }} / 待付 ¥{{ formatMoney(summary.unpaidTotal) }}
          </span>
          <span v-if="topSpendingCategory" class="travel-budget-top-cat-pill">
            最高支出：{{ topSpendingCategory.category }} ¥{{ formatMoney(topSpendingCategory.value) }} ({{ topSpendingCategory.pct }}%)
          </span>
          <span>{{ budgetUsagePct }}%</span>
        </div>
        <div class="travel-progress">
          <span :class="{ 'is-over': isOverBudget }" :style="{ width: `${budgetUsagePct}%` }" />
        </div>
        <div v-if="categoryBreakdown.length" class="travel-budget-cat-strip" aria-label="分类支出占比">
          <button
            v-for="cat in categoryBreakdown"
            :key="cat.category"
            type="button"
            class="travel-budget-cat-pill"
            :class="{ active: filterCategory === cat.category }"
            @click="selectCategoryFromBreakdown(cat.category)"
          >
            {{ cat.category }} ¥{{ formatMoney(cat.value) }} ({{ cat.pct }}%)
          </button>
        </div>
      </div>

      <div class="travel-budget-subtabs" role="tablist" aria-label="预算四期视图切换">
        <button
          type="button"
          role="tab"
          class="travel-budget-subtab"
          :class="{ active: activeSubTab === 'items' }"
          :aria-selected="activeSubTab === 'items'"
          @click="activeSubTab = 'items'"
        >
          明细与记账 ({{ items.length }})
        </button>
        <button
          type="button"
          role="tab"
          class="travel-budget-subtab"
          :class="{ active: activeSubTab === 'daily' }"
          :aria-selected="activeSubTab === 'daily'"
          @click="activeSubTab = 'daily'"
        >
          日程消耗与渠道
        </button>
        <button
          type="button"
          role="tab"
          class="travel-budget-subtab"
          :class="{ active: activeSubTab === 'settlement' }"
          :aria-selected="activeSubTab === 'settlement'"
          @click="activeSubTab = 'settlement'"
        >
          双人AA结算单
        </button>
        <button
          type="button"
          role="tab"
          class="travel-budget-subtab"
          :class="{ active: activeSubTab === 'alerts' }"
          :aria-selected="activeSubTab === 'alerts'"
          @click="activeSubTab = 'alerts'"
        >
          智能建议与模板
        </button>
      </div>

      <!-- 分类占比条（在所有或概览下展示） -->
      <div v-if="items.length" class="travel-budget-health-strip" aria-label="预算健康度概览">
        <span>状态：<strong>{{ budgetHealthSummary.statusLabel }}</strong> ({{ budgetHealthSummary.pct }}%)</span>
        <span>人均日均：<strong>¥{{ formatMoney(budgetHealthSummary.dailyPerPerson) }}</strong></span>
        <span>最大支出：<strong>{{ budgetHealthSummary.topCategory }}</strong></span>
      </div>
      <div v-if="items.length" class="travel-budget-bars">
        <div
          v-for="row in categoryBreakdown"
          :key="row.category"
          class="travel-budget-bar-row"
          :class="{ 'is-cap-over': row.isOverCap }"
        >
          <span class="travel-budget-cat">
            {{ row.category }}
            <em v-if="row.isOverCap" class="travel-budget-warn-dot" title="超出分类预算警戒线">!</em>
          </span>
          <div class="travel-budget-bar-track" aria-hidden="true">
            <span :class="{ 'is-over-cap': row.isOverCap }" :style="{ width: `${row.pct}%` }" />
          </div>
          <span class="travel-budget-bar-val">
            ¥{{ formatMoney(row.value) }} ({{ row.pct }}%)
            <small v-if="row.cap">/ 限¥{{ formatMoney(row.cap) }}</small>
          </span>
        </div>
      </div>

      <!-- TAB 1: 明细与记账 -->
      <div v-if="activeSubTab === 'items'" class="travel-budget-section">
        <form class="travel-budget-form" @submit.prevent="submitItem">
          <div class="form-row">
            <select v-model="draft.category" class="field is-compact" aria-label="预算分类">
              <option v-for="cat in CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
            </select>
            <select v-model.number="draft.dayIndex" class="field is-compact" aria-label="所属日程">
              <option v-for="d in DAY_OPTIONS" :key="d.value" :value="d.value">{{ d.label }}</option>
            </select>
            <input
              v-model="draft.name"
              class="field"
              maxlength="80"
              placeholder="项目名称，如往返机票、海景民宿"
              required
              aria-label="预算项目名称"
            />
          </div>

          <div class="form-row">
            <select v-model="draft.currency" class="field is-compact" aria-label="记账币种">
              <option v-for="cur in BUDGET_CURRENCIES" :key="cur.code" :value="cur.code">
                {{ cur.code }} ({{ cur.symbol }})
              </option>
            </select>
            <input
              v-model="draft.estimated"
              class="field"
              type="number"
              min="0"
              step="0.01"
              :placeholder="`预估金额 (${draftCurrencyMeta.symbol})`"
              aria-label="预估金额"
            />
            <input
              v-model="draft.actual"
              class="field"
              type="number"
              min="0"
              step="0.01"
              :placeholder="`实际金额 (${draftCurrencyMeta.symbol})`"
              aria-label="实际金额"
            />
            <span v-if="draftPreviewCny !== null" class="travel-budget-fx-hint">
              ≈ ¥{{ formatMoney(draftPreviewCny) }}
            </span>
          </div>

          <div class="form-row">
            <select v-model="draft.payer" class="field is-compact" aria-label="垫付付款人">
              <option value="tangwz">{{ authorNames[0] }} 付款</option>
              <option value="lixq">{{ authorNames[1] }} 付款</option>
            </select>
            <select v-model="draft.paymentMethod" class="field is-compact" aria-label="支付渠道">
              <option v-for="pm in BUDGET_PAYMENT_METHODS" :key="pm.code" :value="pm.code">{{ pm.label }}</option>
            </select>
            <select v-model="draft.splitMode" class="field is-compact" aria-label="分摊方式">
              <option value="aa">AA 均摊 (50/50)</option>
              <option value="payer_only">付款人自理</option>
              <option value="custom">自定义比例</option>
            </select>
            <label v-if="draft.splitMode === 'custom'" class="field is-compact travel-budget-ratio-field">
              <span>{{ authorNames[0] }}%</span>
              <input v-model.number="draft.tangwzRatio" type="number" min="0" max="100" step="5" aria-label="自定义分摊比例" />
            </label>
            <button
              type="button"
              class="check-chip"
              :class="{ on: draft.refundable }"
              @click="draft.refundable = !draft.refundable"
            >
              {{ draft.refundable ? '支持退改' : '不可退改' }}
            </button>
            <button
              type="button"
              class="check-chip"
              :class="{ on: draft.paid }"
              @click="draft.paid = !draft.paid"
            >
              {{ draft.paid ? '已结清' : '待支付' }}
            </button>
            <button v-if="editingId" class="travel-link" type="button" @click="resetDraft">取消</button>
            <button class="travel-primary" type="submit">{{ editingId ? '保存修改' : '添加一笔' }}</button>
          </div>
        </form>

        <div v-if="items.length" class="travel-budget-filter-bar">
          <select v-model="filterCategory" class="field is-compact" aria-label="按分类筛选明细">
            <option value="all">全部分类</option>
            <option v-for="cat in CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
          </select>
          <select v-model="filterPayer" class="field is-compact" aria-label="按付款人筛选明细">
            <option value="all">全部付款人</option>
            <option value="tangwz">{{ authorNames[0] }}</option>
            <option value="lixq">{{ authorNames[1] }}</option>
          </select>
          <select v-model="filterStatus" class="field is-compact" aria-label="按账单状态筛选">
            <option value="all">全部状态</option>
            <option value="unpaid">仅看未付</option>
            <option value="over">仅看超支项</option>
          </select>
          <span class="travel-budget-filter-count">显示 {{ filteredItems.length }} / {{ items.length }} 笔</span>
          <button
            v-if="hasActiveFilters"
            type="button"
            class="travel-link travel-budget-filter-reset"
            @click="resetFilters"
          >
            重置筛选
          </button>
        </div>

        <p v-if="!items.length" class="travel-state">
          还没有预算明细，添加一笔或切换到「分类预警与模板」一键套用行程模板吧。
        </p>
        <p v-else-if="!filteredItems.length" class="travel-state">当前筛选条件下没有匹配的预算明细。</p>
        <ul v-else class="travel-budget-list">
          <li v-for="item in filteredItems" :key="item.id">
            <div class="travel-budget-item-info">
              <button
                type="button"
                class="travel-budget-paid-dot"
                :class="{ 'is-paid': item.paid }"
                :title="item.paid ? '标记为未付' : '标记为已付'"
                :aria-label="item.paid ? '标记为未付' : '标记为已付'"
                @click="toggleItemPaid(item)"
              >
                {{ item.paid ? '✓' : '○' }}
              </button>
              <span class="travel-chip">{{ item.category }}</span>
              <span v-if="item.dayIndex && item.dayIndex > 0" class="travel-budget-day-tag">Day {{ item.dayIndex }}</span>
              <strong>{{ item.name }}</strong>
              <span v-if="getItemOverrunCny(item) > 0" class="travel-budget-overrun-badge">
                超支 +¥{{ formatMoney(getItemOverrunCny(item)) }}
              </span>
              <small>
                {{ item.payer === 'lixq' ? authorNames[1] : authorNames[0] }}垫付 · {{ formatItemSplitLabel(item) }}
              </small>
            </div>
            <div class="travel-budget-item-amounts">
              <span v-if="item.currency && item.currency !== 'CNY'" class="travel-budget-orig-cur">
                {{ getCurrencyMeta(item.currency).symbol }}{{ formatMoney(item.actual > 0 ? item.actual : item.estimated) }}
              </span>
              <span>预估 ¥{{ formatMoney(getItemEstimatedCny(item)) }}</span>
              <span>实际 ¥{{ formatMoney(getItemActualCny(item)) }}</span>
              <button class="travel-link" type="button" @click="startEdit(item)">编辑</button>
              <button class="travel-link" type="button" @click="removeItem(item.id)">删除</button>
            </div>
          </li>
        </ul>
      </div>

      <!-- TAB 1.5: 四期 日程消耗与支付渠道 -->
      <div v-else-if="activeSubTab === 'daily'" class="travel-budget-section">
        <div class="travel-budget-stats">
          <div class="travel-budget-stat glass-chip">
            <span>全程固定项</span>
            <strong>¥{{ formatMoney(dailyBurn.sharedTripFixedCny) }}</strong>
          </div>
          <div class="travel-budget-stat glass-chip">
            <span>日均可支配额度</span>
            <strong>¥{{ formatMoney(dailyBurn.dailyAllowanceCny) }}</strong>
          </div>
          <div class="travel-budget-stat glass-chip">
            <span>按当前速率预测总支出</span>
            <strong>¥{{ formatMoney(dailyBurn.projectedTotalCny) }}</strong>
          </div>
          <div v-if="dailyBurn.peakDay" class="travel-budget-stat glass-chip">
            <span>单日峰值 ({{ dailyBurn.peakDay.label }})</span>
            <strong>¥{{ formatMoney(dailyBurn.peakDay.activeCny) }}</strong>
          </div>
          <div class="travel-budget-stat glass-chip">
            <span>
              剩余 {{ remainingSafeSpend.remainingDays }} 天安全日均
              <input
                v-model.number="elapsedDays"
                type="number"
                min="0"
                :max="tripDays"
                aria-label="已过天数"
                title="已过天数"
                style="width: 3em; margin-left: 4px"
              />
            </span>
            <strong>
              ¥{{ formatMoney(remainingSafeSpend.safeDailySpendCny) }}
              <small>· {{ remainingSafeSpend.statusLabel }}</small>
            </strong>
          </div>
        </div>
        <div v-if="currencyExposure.length" class="travel-budget-daily-summary">
          <div v-for="ce in currencyExposure" :key="ce.currency" class="travel-budget-stat glass-chip">
            <span>{{ ce.currency }} 敞口 ({{ ce.count }}笔)</span>
            <strong>{{ ce.symbol }}{{ formatMoney(ce.originalTotal) }} ≈ ¥{{ formatMoney(ce.cnyTotal) }}</strong>
          </div>
        </div>
        <ul class="travel-budget-list">
          <li v-for="row in dailyBurn.rows" :key="row.dayIndex">
            <div class="travel-budget-item-info">
              <span class="travel-budget-day-tag">{{ row.label }}</span>
              <strong>当日 ¥{{ formatMoney(row.activeCny) }} ({{ row.itemCount }}笔)</strong>
              <small>累计 ¥{{ formatMoney(row.cumulativeCny) }}</small>
            </div>
            <div class="travel-budget-item-amounts">
              <span :class="{ 'travel-budget-alert-pill': row.isOverDailyCap }">
                {{ row.isOverDailyCap ? `超日均 ¥${formatMoney(Math.abs(row.varianceCny))}` : `日结余 ¥${formatMoney(row.varianceCny)}` }}
              </span>
            </div>
          </li>
        </ul>
        <div v-if="paymentMethodsSummary.length" class="travel-budget-caps">
          <h5>支付渠道与可退改分布</h5>
          <div class="travel-budget-tpl-grid">
            <div v-for="pm in paymentMethodsSummary" :key="pm.method" class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>{{ pm.label }}</strong>
                <span>{{ pm.pct }}% ({{ pm.count }}笔)</span>
              </div>
              <p>共 ¥{{ formatMoney(pm.amountCny) }} · 可退改 ¥{{ formatMoney(pm.refundableCny) }}</p>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 2: 双人AA结算单 -->
      <div v-else-if="activeSubTab === 'settlement'" class="travel-budget-settlement-card">
        <div class="travel-budget-settlement-grid">
          <div class="travel-budget-stat glass-chip">
            <span>{{ authorNames[0] }} 已垫付</span>
            <strong>¥{{ formatMoney(settlement.tangwzPaid) }}</strong>
            <small>应分摊 ¥{{ formatMoney(settlement.tangwzShare) }}</small>
          </div>
          <div class="travel-budget-stat glass-chip">
            <span>{{ authorNames[1] }} 已垫付</span>
            <strong>¥{{ formatMoney(settlement.lixqPaid) }}</strong>
            <small>应分摊 ¥{{ formatMoney(settlement.lixqShare) }}</small>
          </div>
          <div class="travel-budget-stat glass-chip">
            <span>日均预算 / 剩余可用</span>
            <strong>¥{{ formatMoney(v6Summary.dailyForecast.dailyAllowanceCny) }} / ¥{{ formatMoney(v6Summary.dailyForecast.safeDailySpendCny) }}</strong>
            <small>{{ v6Summary.dailyForecast.statusLabel }} · 实预差 {{ v6Summary.varianceCny >= 0 ? '+' : '' }}¥{{ formatMoney(v6Summary.varianceCny) }}</small>
          </div>
        </div>
        <div class="travel-budget-settlement-banner" :class="{ 'is-settled': settlement.amount === 0 }">
          <span class="travel-budget-settlement-label">双人结算结论</span>
          <strong class="travel-budget-settlement-text">{{ settlement.settlementText }}</strong>
        </div>
      </div>

      <!-- TAB 3: 分类预警与模板 -->
      <div v-else class="travel-budget-alerts-panel">
        <div class="travel-budget-settlement-banner" style="margin-bottom: 12px">
          <span class="travel-budget-settlement-label">
            预算健康度 {{ v7Summary.health.grade }} ({{ v7Summary.health.score }}分)
          </span>
          <strong class="travel-budget-settlement-text">{{ v7Summary.health.headline }}</strong>
        </div>
        <div class="travel-budget-templates" style="margin-bottom: 12px">
          <h5>八期预算趋势预测与待付概览</h5>
          <div class="travel-budget-tpl-grid">
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>预测总支出</strong>
                <span>¥{{ formatMoney(v8Summary.runway.projectedTotalCny) }}</span>
              </div>
              <p>
                日均消耗 ¥{{ formatMoney(v8Summary.runway.burnRatePerDayCny) }} · 剩余日均可用 ¥{{
                  formatMoney(v8Summary.runway.recommendedDailyCapCny)
                }}
              </p>
            </div>
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>待付款项 ({{ v8Summary.pending.unpaidCount }} 笔)</strong>
                <span>¥{{ formatMoney(v8Summary.pending.unpaidTotalCny) }}</span>
              </div>
              <p>
                可退款 {{ v8Summary.pending.refundableCount }} 笔 · 合计 ¥{{
                  formatMoney(v8Summary.pending.refundableTotalCny)
                }}
              </p>
            </div>
          </div>
        </div>
        <div v-if="v9Summary.categoryVariances.length" class="travel-budget-templates" style="margin-bottom: 12px">
          <h5>
            九期分类偏差与健康度 · {{ v9Summary.health.grade }} ({{ v9Summary.health.score }}分 ·
            {{ v9Summary.health.label }})
          </h5>
          <div class="travel-budget-tpl-grid">
            <div
              v-for="cv in v9Summary.categoryVariances.slice(0, 4)"
              :key="cv.category"
              class="travel-budget-tpl-card"
            >
              <div class="travel-budget-tpl-top">
                <strong>{{ cv.category }} ({{ cv.itemCount }} 项)</strong>
                <span>{{ cv.varianceCny >= 0 ? '+' : '' }}¥{{ formatMoney(cv.varianceCny) }}</span>
              </div>
              <p>
                实际/有效 ¥{{ formatMoney(cv.activeCny) }} · 预估 ¥{{ formatMoney(cv.estimatedCny) }}
                <template v-if="cv.capCny !== null"> · 上限 {{ cv.capUsagePct }}%</template>
              </p>
            </div>
          </div>
        </div>
        <div
          v-if="items.length"
          class="travel-budget-templates"
          style="margin-bottom: 12px"
        >
          <h5>十二期结余预测与人均分摊</h5>
          <div class="travel-budget-tpl-grid">
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>预计总支出</strong>
                <span>¥{{ formatMoney(v12Summary.forecast.projectedTotalCny) }}</span>
              </div>
              <p>{{ v12Summary.forecast.headline }}</p>
            </div>
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>人均支出（{{ v12Summary.forecast.peopleCount }} 人）</strong>
                <span>¥{{ formatMoney(v12Summary.forecast.perPersonActiveCny) }}</span>
              </div>
              <p>
                日均 ¥{{ formatMoney(v12Summary.forecast.dailyBurnRateCny) }} · 已付 ¥{{
                  formatMoney(v12Summary.forecast.paidTotalCny)
                }}
              </p>
            </div>
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>付款进度</strong>
                <span>{{ v13Summary.paymentReadiness.completionPct }}%</span>
              </div>
              <p>{{ v13Summary.paymentReadiness.headline }}</p>
            </div>
          </div>
        </div>
        <div
          v-if="v11Summary.overrunAlert.categoryShares.length"
          class="travel-budget-templates"
          style="margin-bottom: 12px"
        >
          <h5>十一期超支分级预警与分类占比</h5>
          <div class="travel-budget-tpl-grid">
            <div class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>总预算状态（{{ v11Summary.overrunAlert.overallTier.toUpperCase() }}）</strong>
                <span>{{ v11Summary.overrunAlert.usagePct }}%</span>
              </div>
              <p>{{ v11Summary.overrunAlert.headline }}</p>
            </div>
            <div
              v-for="cs in v11Summary.overrunAlert.categoryShares.slice(0, 3)"
              :key="cs.category"
              class="travel-budget-tpl-card"
            >
              <div class="travel-budget-tpl-top">
                <strong>{{ cs.category }} · {{ cs.sharePct }}%</strong>
                <span>¥{{ formatMoney(cs.activeCny) }}</span>
              </div>
              <p>{{ cs.reason }}</p>
            </div>
          </div>
        </div>
        <div
          v-if="v10Summary.fxBuffer.totalDeltaCny > 0 || v10Summary.reallocations.length"
          class="travel-budget-templates"
          style="margin-bottom: 12px"
        >
          <h5>十期汇率缓冲与预算调拨</h5>
          <div class="travel-budget-tpl-grid">
            <div v-if="v10Summary.fxBuffer.totalDeltaCny > 0" class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>外币 +{{ v10Summary.fxBuffer.bufferPct }}% 汇率缓冲</strong>
                <span>+¥{{ formatMoney(v10Summary.fxBuffer.totalDeltaCny) }}</span>
              </div>
              <p>
                缓冲后总预算 ¥{{ formatMoney(v10Summary.fxBuffer.bufferedCny) }}（基准 ¥{{
                  formatMoney(v10Summary.fxBuffer.baseCny)
                }}）
              </p>
            </div>
            <div
              v-for="(re, rIdx) in v10Summary.reallocations.slice(0, 3)"
              :key="rIdx"
              class="travel-budget-tpl-card"
            >
              <div class="travel-budget-tpl-top">
                <strong>{{ re.fromCategory }} → {{ re.toCategory }}</strong>
                <span>¥{{ formatMoney(re.amountCny) }}</span>
              </div>
              <p>{{ re.reason }}</p>
            </div>
          </div>
        </div>
        <div v-if="optimizationSuggestions.length" class="travel-budget-templates">
          <h5>四期智能预算诊断与调优建议</h5>
          <div class="travel-budget-tpl-grid">
            <div v-for="(sug, sIdx) in optimizationSuggestions" :key="sIdx" class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>{{ sug.title }}</strong>
                <span>{{ sug.category }}</span>
              </div>
              <p>{{ sug.suggestion }}</p>
            </div>
          </div>
        </div>
        <div class="travel-budget-templates">
          <h5>一键套用旅行预算模板</h5>
          <div class="travel-budget-tpl-grid">
            <div v-for="tpl in BUDGET_TEMPLATES" :key="tpl.key" class="travel-budget-tpl-card">
              <div class="travel-budget-tpl-top">
                <strong>{{ tpl.name }}</strong>
                <span>建议 ¥{{ formatMoney(tpl.recommendedBudget) }}</span>
              </div>
              <p>{{ tpl.description }}</p>
              <div class="travel-budget-tpl-actions">
                <button type="button" class="travel-link" @click="applyTemplate(tpl, false)">追加明细</button>
                <button type="button" class="travel-primary" @click="applyTemplate(tpl, true)">覆盖套用</button>
              </div>
            </div>
          </div>
        </div>

        <div class="travel-budget-caps">
          <h5>分类预算上限设置（留空默认超总预算 40% 预警）</h5>
          <div class="travel-budget-caps-grid">
            <label v-for="row in categoryBreakdown" :key="row.category" class="travel-budget-cap-field">
              <span>{{ row.category }} (当前 ¥{{ formatMoney(row.value) }})</span>
              <input
                :value="categoryCaps[row.category] ?? ''"
                type="number"
                min="0"
                step="50"
                placeholder="默认 40% 预警"
                :aria-label="`${row.category}预算上限`"
                @change="updateCategoryCap(row.category, $event)"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.travel-budget-head-title,
.travel-budget-head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.travel-budget-alert-pill {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(244, 63, 94, 0.18);
  color: #fda4af;
  border: 1px solid rgba(251, 113, 133, 0.35);
}

.travel-budget-health-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 8px 12px;
  margin-bottom: 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12px;
  color: var(--ink-muted, #cbd5e1);
}

.travel-budget-subtabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.travel-budget-subtab {
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  border: 1px solid rgba(190, 226, 210, 0.18);
  background: rgba(255, 255, 255, 0.04);
  color: #d5ebe0;
  cursor: pointer;
}

.travel-budget-subtab.active {
  background: rgba(139, 224, 196, 0.18);
  border-color: rgba(139, 224, 196, 0.48);
  color: #ffffff;
  font-weight: 600;
}

.travel-budget-warn-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  margin-left: 3px;
  border-radius: 999px;
  background: #e11d48;
  color: #fff;
  font-style: normal;
  font-size: 10px;
  font-weight: 700;
}

.travel-budget-bar-track span.is-over-cap {
  background: linear-gradient(90deg, #e11d48, #fda4af);
}

.travel-budget-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.travel-budget-fx-hint {
  font-size: 12px;
  color: #8be0c4;
  white-space: nowrap;
  align-self: center;
}

.travel-budget-ratio-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.travel-budget-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.travel-budget-filter-count {
  margin-left: auto;
  font-size: 12px;
  color: #b9d0c4;
}

.travel-budget-paid-dot {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid rgba(190, 226, 210, 0.28);
  background: rgba(255, 255, 255, 0.04);
  color: #b9d0c4;
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.travel-budget-paid-dot.is-paid {
  background: rgba(139, 224, 196, 0.22);
  border-color: #8be0c4;
  color: #8be0c4;
}

.travel-budget-day-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(99, 102, 241, 0.2);
  color: #c7d2fe;
}

.travel-budget-orig-cur {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: #fde68a;
}

.travel-budget-settlement-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.travel-budget-settlement-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.travel-budget-settlement-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(139, 224, 196, 0.35);
  background: rgba(139, 224, 196, 0.09);
}

.travel-budget-settlement-label {
  font-size: 12px;
  color: #b9d0c4;
}

.travel-budget-settlement-text {
  font-size: 15px;
  color: #8be0c4;
}

.travel-budget-alerts-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.travel-budget-templates h5,
.travel-budget-caps h5 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #d5ebe0;
}

.travel-budget-tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 10px;
}

.travel-budget-tpl-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(190, 226, 210, 0.14);
  background: rgba(255, 255, 255, 0.03);
}

.travel-budget-tpl-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
  font-size: 13px;
}

.travel-budget-tpl-top span {
  font-size: 12px;
  color: #8be0c4;
}

.travel-budget-tpl-card p {
  margin: 0;
  font-size: 12px;
  color: #b9d0c4;
  line-height: 1.4;
}

.travel-budget-tpl-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.travel-budget-caps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 8px;
}

.travel-budget-cap-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #b9d0c4;
}

.travel-budget-cap-field input {
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(190, 226, 210, 0.18);
  background: rgba(15, 23, 42, 0.45);
  color: #fff;
  font-size: 12px;
}

.travel-budget-top-cat-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(139, 224, 196, 0.12);
  border: 1px solid rgba(139, 224, 196, 0.28);
  color: #b9e8d6;
}

.travel-budget-overrun-badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(248, 113, 113, 0.16);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: #fca5a5;
}

.travel-budget-filter-reset {
  font-size: 12px;
  margin-left: auto;
}
</style>
