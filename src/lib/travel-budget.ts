export const BUDGET_CATEGORIES = ['交通', '住宿', '餐饮', '门票', '购物', '其他'] as const
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number]

export type BudgetCurrencyCode = 'CNY' | 'JPY' | 'USD' | 'HKD' | 'EUR' | 'THB'

export type BudgetPaymentMethod = 'wechat' | 'alipay' | 'card' | 'cash'

export const BUDGET_PAYMENT_METHODS: readonly { code: BudgetPaymentMethod; label: string }[] = [
  { code: 'wechat', label: '微信支付' },
  { code: 'alipay', label: '支付宝' },
  { code: 'card', label: '信用卡/银联' },
  { code: 'cash', label: '外币/现金' },
] as const

export interface CurrencyMeta {
  code: BudgetCurrencyCode
  symbol: string
  label: string
  defaultRateToCny: number
}

export const BUDGET_CURRENCIES: readonly CurrencyMeta[] = [
  { code: 'CNY', symbol: '¥', label: '人民币 (CNY)', defaultRateToCny: 1 },
  { code: 'JPY', symbol: 'JP¥', label: '日元 (JPY)', defaultRateToCny: 0.048 },
  { code: 'USD', symbol: '$', label: '美元 (USD)', defaultRateToCny: 7.2 },
  { code: 'HKD', symbol: 'HK$', label: '港币 (HKD)', defaultRateToCny: 0.92 },
  { code: 'EUR', symbol: '€', label: '欧元 (EUR)', defaultRateToCny: 7.8 },
  { code: 'THB', symbol: '฿', label: '泰铢 (THB)', defaultRateToCny: 0.21 },
] as const

export type BudgetPayer = 'tangwz' | 'lixq'
export type BudgetSplitMode = 'aa' | 'payer_only' | 'custom'

export interface BudgetItem {
  id: string
  name: string
  category: BudgetCategory
  estimated: number
  actual: number
  shared: boolean
  currency?: BudgetCurrencyCode
  rateToCny?: number
  payer?: BudgetPayer
  splitMode?: BudgetSplitMode
  tangwzRatio?: number
  dayIndex?: number
  paid?: boolean
  note?: string
  paymentMethod?: BudgetPaymentMethod
  refundable?: boolean
  receiptRef?: string
}

export interface DailyBurnRateRow {
  dayIndex: number
  label: string
  estimatedCny: number
  actualCny: number
  activeCny: number
  cumulativeCny: number
  dailyAllowanceCny: number
  varianceCny: number
  isOverDailyCap: boolean
  itemCount: number
}

export interface DailyBurnSummary {
  tripDays: number
  dailyAllowanceCny: number
  sharedTripFixedCny: number
  rows: DailyBurnRateRow[]
  peakDay: DailyBurnRateRow | null
  projectedTotalCny: number
}

export interface PaymentMethodSummaryItem {
  method: BudgetPaymentMethod
  label: string
  amountCny: number
  count: number
  pct: number
  refundableCny: number
}

export interface BudgetOptimizationSuggestion {
  category: BudgetCategory | '总预算'
  severity: 'high' | 'medium' | 'low'
  excessCny: number
  title: string
  suggestion: string
}

export interface RemainingSafeSpendResult {
  tripDays: number
  elapsedDays: number
  remainingDays: number
  targetBudgetCny: number
  activeTotalCny: number
  remainingBudgetCny: number
  safeDailySpendCny: number
  status: 'healthy' | 'caution' | 'over'
  statusLabel: string
}

export interface CurrencyExposureItem {
  currency: BudgetCurrencyCode
  symbol: string
  originalTotal: number
  cnyTotal: number
  count: number
}

export interface BudgetState {
  targetBudget: number
  peopleCount: number
  items: BudgetItem[]
  categoryCaps?: Partial<Record<BudgetCategory, number>>
}

export interface BudgetCategoryBreakdownItem {
  category: BudgetCategory
  estimated: number
  actual: number
  value: number
  pct: number
  count: number
  cap: number | null
  isOverCap: boolean
}

export interface BudgetSummaryResult {
  totalEstimated: number
  totalActual: number
  activeTotal: number
  perPersonCost: number
  budgetDiff: number
  isOverBudget: boolean
  budgetUsagePct: number
  paidTotal: number
  unpaidTotal: number
  alertCategories: BudgetCategory[]
  breakdown: BudgetCategoryBreakdownItem[]
}

export interface BudgetSettlementResult {
  tangwzPaid: number
  lixqPaid: number
  totalPaid: number
  tangwzShare: number
  lixqShare: number
  netDiff: number
  from: string | null
  to: string | null
  amount: number
  settlementText: string
}

export interface BudgetTemplateItem {
  name: string
  category: BudgetCategory
  estimated: number
  actual?: number
  currency?: BudgetCurrencyCode
  payer?: BudgetPayer
  splitMode?: BudgetSplitMode
  dayIndex?: number
  note?: string
}

export interface BudgetTemplate {
  key: string
  name: string
  description: string
  recommendedBudget: number
  items: BudgetTemplateItem[]
}

export const BUDGET_TEMPLATES: readonly BudgetTemplate[] = [
  {
    key: 'weekend_couple',
    name: '周末双人短途',
    description: '2 天 1 晚周边高铁轻旅行，含往返交通、民宿与特色餐饮',
    recommendedBudget: 2000,
    items: [
      { name: '双人往返高铁票', category: '交通', estimated: 520, payer: 'tangwz', splitMode: 'aa', dayIndex: 1 },
      { name: '设计师景观民宿 (1晚)', category: '住宿', estimated: 680, payer: 'lixq', splitMode: 'aa', dayIndex: 1 },
      { name: '当地老字号正餐 & 夜市', category: '餐饮', estimated: 420, payer: 'tangwz', splitMode: 'aa', dayIndex: 1 },
      { name: '古镇联票与游船体验', category: '门票', estimated: 220, payer: 'lixq', splitMode: 'aa', dayIndex: 2 },
      { name: '伴手礼与咖啡甜点', category: '购物', estimated: 160, payer: 'lixq', splitMode: 'aa', dayIndex: 2 },
    ],
  },
  {
    key: 'island_vacation',
    name: '海岛慢享度假',
    description: '4 天 3 晚阳光海滩慢节奏度假，涵盖机票、海景房与出海体验',
    recommendedBudget: 6800,
    items: [
      { name: '双人往返机票及接送机', category: '交通', estimated: 2400, payer: 'tangwz', splitMode: 'aa', dayIndex: 1 },
      { name: '一线海景度假酒店 (3晚)', category: '住宿', estimated: 2400, payer: 'lixq', splitMode: 'aa', dayIndex: 1 },
      { name: '海鲜市场大餐与日落酒吧', category: '餐饮', estimated: 1100, payer: 'tangwz', splitMode: 'aa', dayIndex: 2 },
      { name: '双体帆船出海浮潜一日游', category: '门票', estimated: 680, payer: 'lixq', splitMode: 'aa', dayIndex: 3 },
      { name: '防晒用品与海岛纪念品', category: '购物', estimated: 220, payer: 'lixq', splitMode: 'aa', dayIndex: 4 },
    ],
  },
  {
    key: 'cultural_roam',
    name: '跨城文化漫游',
    description: '5 天 4 晚名城古迹与美术馆巡礼，深度体验在地人文风物',
    recommendedBudget: 5200,
    items: [
      { name: '城际高铁与市内交通卡', category: '交通', estimated: 1350, payer: 'tangwz', splitMode: 'aa', dayIndex: 1 },
      { name: '历史街区精品酒店 (4晚)', category: '住宿', estimated: 1960, payer: 'lixq', splitMode: 'aa', dayIndex: 1 },
      { name: '非遗风味餐厅与探店茶歇', category: '餐饮', estimated: 1050, payer: 'tangwz', splitMode: 'aa', dayIndex: 2 },
      { name: '博物院特展及古建联票', category: '门票', estimated: 480, payer: 'lixq', splitMode: 'aa', dayIndex: 3 },
      { name: '文创周边与独立书店淘书', category: '购物', estimated: 360, payer: 'tangwz', splitMode: 'aa', dayIndex: 4 },
    ],
  },
] as const

const CURRENCY_MAP: Record<BudgetCurrencyCode, CurrencyMeta> = {
  CNY: BUDGET_CURRENCIES[0]!,
  JPY: BUDGET_CURRENCIES[1]!,
  USD: BUDGET_CURRENCIES[2]!,
  HKD: BUDGET_CURRENCIES[3]!,
  EUR: BUDGET_CURRENCIES[4]!,
  THB: BUDGET_CURRENCIES[5]!,
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0
  return Math.round(val * 100) / 100
}

export function getCurrencyMeta(code?: BudgetCurrencyCode): CurrencyMeta {
  if (code && code in CURRENCY_MAP) return CURRENCY_MAP[code]
  return CURRENCY_MAP.CNY
}

export function getBudgetStorageKey(tripId?: number | null): string {
  return tripId != null ? `tangwz:travel-budget:${tripId}` : 'tangwz:travel-budget:draft'
}

export function convertToCny(
  amount: number,
  currency: BudgetCurrencyCode = 'CNY',
  customRate?: number,
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  if (currency === 'CNY' && (customRate === undefined || customRate === 1)) {
    return roundMoney(amount)
  }
  const rate =
    typeof customRate === 'number' && Number.isFinite(customRate) && customRate > 0
      ? customRate
      : getCurrencyMeta(currency).defaultRateToCny
  return roundMoney(amount * rate)
}

export function getItemEstimatedCny(item: BudgetItem): number {
  return convertToCny(item.estimated, item.currency ?? 'CNY', item.rateToCny)
}

export function getItemActualCny(item: BudgetItem): number {
  return convertToCny(item.actual, item.currency ?? 'CNY', item.rateToCny)
}

export function getItemActiveCny(item: BudgetItem): number {
  const actualCny = getItemActualCny(item)
  return actualCny > 0 ? actualCny : getItemEstimatedCny(item)
}

export function normalizeBudgetItem(raw: Partial<BudgetItem> & { id: string; name: string }): BudgetItem {
  const category = BUDGET_CATEGORIES.includes(raw.category as BudgetCategory)
    ? (raw.category as BudgetCategory)
    : '其他'
  const currency =
    raw.currency && raw.currency in CURRENCY_MAP ? raw.currency : 'CNY'
  const defaultRate = getCurrencyMeta(currency).defaultRateToCny
  const rateToCny =
    typeof raw.rateToCny === 'number' && Number.isFinite(raw.rateToCny) && raw.rateToCny > 0
      ? raw.rateToCny
      : defaultRate
  const payer: BudgetPayer = raw.payer === 'lixq' ? 'lixq' : 'tangwz'
  const splitMode: BudgetSplitMode =
    raw.splitMode === 'aa' || raw.splitMode === 'payer_only' || raw.splitMode === 'custom'
      ? raw.splitMode
      : raw.shared === false
        ? 'payer_only'
        : 'aa'
  const shared = splitMode !== 'payer_only'
  let tangwzRatio = 50
  if (splitMode === 'payer_only') {
    tangwzRatio = payer === 'tangwz' ? 100 : 0
  } else if (splitMode === 'custom') {
    tangwzRatio =
      typeof raw.tangwzRatio === 'number' && Number.isFinite(raw.tangwzRatio)
        ? Math.min(100, Math.max(0, Math.round(raw.tangwzRatio)))
        : 50
  }
  const dayIndex =
    typeof raw.dayIndex === 'number' && Number.isInteger(raw.dayIndex) && raw.dayIndex >= 1 && raw.dayIndex <= 30
      ? raw.dayIndex
      : 0
  const paymentMethod: BudgetPaymentMethod =
    raw.paymentMethod === 'alipay'
    || raw.paymentMethod === 'card'
    || raw.paymentMethod === 'cash'
    || raw.paymentMethod === 'wechat'
      ? raw.paymentMethod
      : 'wechat'

  return {
    id: raw.id,
    name: raw.name.trim(),
    category,
    estimated: roundMoney(Math.max(0, Number(raw.estimated) || 0)),
    actual: roundMoney(Math.max(0, Number(raw.actual) || 0)),
    shared,
    currency,
    rateToCny,
    payer,
    splitMode,
    tangwzRatio,
    dayIndex,
    paid: Boolean(raw.paid),
    note: typeof raw.note === 'string' ? raw.note.trim() : '',
    paymentMethod,
    refundable: Boolean(raw.refundable),
    receiptRef: typeof raw.receiptRef === 'string' ? raw.receiptRef.trim() : '',
  }
}

export function summarizeBudget(
  items: readonly BudgetItem[],
  targetBudget: number,
  peopleCount: number,
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): BudgetSummaryResult {
  const safeTarget = roundMoney(Math.max(0, Number(targetBudget) || 0))
  const count = Math.max(1, Math.floor(Number(peopleCount) || 1))

  const totalEstimated = roundMoney(
    items.reduce((sum, it) => sum + getItemEstimatedCny(it), 0),
  )
  const totalActual = roundMoney(
    items.reduce((sum, it) => sum + getItemActualCny(it), 0),
  )
  const activeTotal = totalActual > 0 ? totalActual : totalEstimated

  const perPersonCost = roundMoney(
    items.reduce((sum, it) => {
      const base = getItemActiveCny(it)
      const isShared = it.splitMode ? it.splitMode !== 'payer_only' : it.shared !== false
      return sum + (isShared ? base / count : base)
    }, 0),
  )

  const budgetDiff = roundMoney(safeTarget - activeTotal)
  const isOverBudget = safeTarget > 0 && budgetDiff < 0
  const budgetUsagePct =
    safeTarget > 0 ? Math.min(100, Math.round((activeTotal / safeTarget) * 100)) : 0

  let paidTotal = 0
  let unpaidTotal = 0
  for (const it of items) {
    const val = getItemActiveCny(it)
    if (it.paid) paidTotal += val
    else unpaidTotal += val
  }
  paidTotal = roundMoney(paidTotal)
  unpaidTotal = roundMoney(unpaidTotal)

  const alertCategories: BudgetCategory[] = []
  const breakdown: BudgetCategoryBreakdownItem[] = BUDGET_CATEGORIES.map((cat) => {
    const catItems = items.filter((it) => it.category === cat)
    const estimated = roundMoney(catItems.reduce((s, it) => s + getItemEstimatedCny(it), 0))
    const actual = roundMoney(catItems.reduce((s, it) => s + getItemActualCny(it), 0))
    const value = actual > 0 ? actual : estimated
    const pct = activeTotal > 0 ? Math.round((value / activeTotal) * 100) : 0

    const rawCap = categoryCaps?.[cat]
    const cap = typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0 ? roundMoney(rawCap) : null
    const autoThresholdExceeded = safeTarget > 0 ? value > safeTarget * 0.4 : pct > 40 && value > 0
    const isOverCap = cap !== null ? value > cap : autoThresholdExceeded

    if (isOverCap && value > 0) {
      alertCategories.push(cat)
    }

    return {
      category: cat,
      estimated,
      actual,
      value,
      pct,
      count: catItems.length,
      cap,
      isOverCap,
    }
  })

  return {
    totalEstimated,
    totalActual,
    activeTotal,
    perPersonCost,
    budgetDiff,
    isOverBudget,
    budgetUsagePct,
    paidTotal,
    unpaidTotal,
    alertCategories,
    breakdown,
  }
}

export function computeBudgetSettlement(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): BudgetSettlementResult {
  const [name1, name2] = authorNames
  let tangwzPaid = 0
  let lixqPaid = 0
  let tangwzShare = 0
  let lixqShare = 0

  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (amountCny <= 0) continue

    const payer: BudgetPayer = it.payer === 'lixq' ? 'lixq' : 'tangwz'
    if (payer === 'tangwz') tangwzPaid += amountCny
    else lixqPaid += amountCny

    const mode: BudgetSplitMode =
      it.splitMode ?? (it.shared === false ? 'payer_only' : 'aa')

    if (mode === 'aa') {
      const half = amountCny / 2
      tangwzShare += half
      lixqShare += half
    } else if (mode === 'payer_only') {
      if (payer === 'tangwz') tangwzShare += amountCny
      else lixqShare += amountCny
    } else {
      const ratio =
        typeof it.tangwzRatio === 'number' && Number.isFinite(it.tangwzRatio)
          ? Math.min(100, Math.max(0, it.tangwzRatio))
          : 50
      const tPart = (amountCny * ratio) / 100
      tangwzShare += tPart
      lixqShare += amountCny - tPart
    }
  }

  tangwzPaid = roundMoney(tangwzPaid)
  lixqPaid = roundMoney(lixqPaid)
  const totalPaid = roundMoney(tangwzPaid + lixqPaid)
  tangwzShare = roundMoney(tangwzShare)
  lixqShare = roundMoney(lixqShare)

  // netDiff > 0 means Tangwz paid more than Tangwz's share, so Lixq owes Tangwz
  const netDiff = roundMoney(tangwzPaid - tangwzShare)
  const absAmount = roundMoney(Math.abs(netDiff))

  if (absAmount < 0.01) {
    return {
      tangwzPaid,
      lixqPaid,
      totalPaid,
      tangwzShare,
      lixqShare,
      netDiff: 0,
      from: null,
      to: null,
      amount: 0,
      settlementText: '双方账目已平，无需转账',
    }
  }

  if (netDiff > 0) {
    return {
      tangwzPaid,
      lixqPaid,
      totalPaid,
      tangwzShare,
      lixqShare,
      netDiff,
      from: name2,
      to: name1,
      amount: absAmount,
      settlementText: `${name2} 需转给 ${name1} ¥${absAmount.toFixed(2)}`,
    }
  }

  return {
    tangwzPaid,
    lixqPaid,
    totalPaid,
    tangwzShare,
    lixqShare,
    netDiff,
    from: name1,
    to: name2,
    amount: absAmount,
    settlementText: `${name1} 需转给 ${name2} ¥${absAmount.toFixed(2)}`,
  }
}

export function formatBudgetMarkdownReport(
  title: string,
  items: readonly BudgetItem[],
  targetBudget: number,
  peopleCount: number,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): string {
  const [name1, name2] = authorNames
  const heading = title.trim() ? `${title.trim()} · 旅行预算账单` : '旅行预算与结算单'
  const summary = summarizeBudget(items, targetBudget, peopleCount)
  const settlement = computeBudgetSettlement(items, authorNames)

  const lines: string[] = [
    `# ${heading}`,
    '',
    `- **目标预算**：¥${summary.totalEstimated > 0 || targetBudget > 0 ? targetBudget.toFixed(2) : '0.00'}`,
    `- **预估总计**：¥${summary.totalEstimated.toFixed(2)} | **实际支出**：¥${summary.totalActual.toFixed(2)}`,
    `- **已结清**：¥${summary.paidTotal.toFixed(2)} | **待支付**：¥${summary.unpaidTotal.toFixed(2)}`,
    `- **预算状态**：${summary.isOverBudget ? `已超支 ¥${Math.abs(summary.budgetDiff).toFixed(2)}` : `结余 ¥${summary.budgetDiff.toFixed(2)}`}（人均 ¥${summary.perPersonCost.toFixed(2)}）`,
    '',
    '## 双人 AA 结算单',
    `- **${name1} 已垫付**：¥${settlement.tangwzPaid.toFixed(2)}（应摊 ¥${settlement.tangwzShare.toFixed(2)}）`,
    `- **${name2} 已垫付**：¥${settlement.lixqPaid.toFixed(2)}（应摊 ¥${settlement.lixqShare.toFixed(2)}）`,
    `- **结算结论**：**${settlement.settlementText}**`,
    '',
    '## 分类占比汇总',
    '| 分类 | 笔数 | 折合人民币 (¥) | 占比 | 状态 |',
    '| :--- | :---: | :---: | :---: | :--- |',
  ]

  for (const row of summary.breakdown) {
    if (row.count === 0 && row.value === 0) continue
    const statusText = row.isOverCap ? '⚠️ 超警戒线' : '正常'
    lines.push(`| ${row.category} | ${row.count} | ¥${row.value.toFixed(2)} | ${row.pct}% | ${statusText} |`)
  }

  if (items.length > 0) {
    lines.push(
      '',
      '## 费用明细列表',
      '| 日程 | 分类 | 项目 | 原币金额 | 折算 (¥) | 付款人 | 分摊 | 状态 |',
      '| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |',
    )
    for (const it of items) {
      const dayLabel = it.dayIndex && it.dayIndex > 0 ? `Day ${it.dayIndex}` : '全程'
      const curMeta = getCurrencyMeta(it.currency)
      const baseRaw = it.actual > 0 ? it.actual : it.estimated
      const cnyVal = getItemActiveCny(it)
      const payerLabel = it.payer === 'lixq' ? name2 : name1
      const mode = it.splitMode ?? (it.shared === false ? 'payer_only' : 'aa')
      const splitLabel =
        mode === 'aa' ? 'AA均摊' : mode === 'payer_only' ? '付款人自理' : `${name1} ${it.tangwzRatio ?? 50}%`
      const paidLabel = it.paid ? '已付' : '未付'
      lines.push(
        `| ${dayLabel} | ${it.category} | ${it.name} | ${curMeta.symbol}${baseRaw.toFixed(2)} | ¥${cnyVal.toFixed(2)} | ${payerLabel} | ${splitLabel} | ${paidLabel} |`,
      )
    }
  }

  return lines.join('\n')
}

export function computeDailyBurnSchedule(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays = 3,
): {
  tripDays: number
  dailyAllowanceCny: number
  sharedTripFixedCny: number
  rows: DailyBurnRateRow[]
  peakDay: DailyBurnRateRow | null
  projectedTotalCny: number
} {
  let maxDayInItems = 0
  for (const it of items) {
    if (it.dayIndex && it.dayIndex > maxDayInItems) maxDayInItems = it.dayIndex
  }
  const days = Math.max(1, Math.min(30, Math.max(Math.floor(tripDays || 1), maxDayInItems)))
  const safeTarget = roundMoney(Math.max(0, Number(targetBudget) || 0))

  let sharedTripFixedCny = 0
  for (const it of items) {
    if (!it.dayIndex || it.dayIndex <= 0) {
      sharedTripFixedCny += getItemActiveCny(it)
    }
  }
  sharedTripFixedCny = roundMoney(sharedTripFixedCny)

  const remainingForDays = Math.max(0, safeTarget - sharedTripFixedCny)
  const dailyAllowanceCny = roundMoney(remainingForDays / days)

  const rows: DailyBurnRateRow[] = []
  let cumulativeCny = sharedTripFixedCny
  let peakDay: DailyBurnRateRow | null = null
  let activeDaysCount = 0
  let activeDaysSum = 0

  for (let d = 1; d <= days; d++) {
    const dayItems = items.filter((it) => it.dayIndex === d)
    const estimatedCny = roundMoney(dayItems.reduce((s, it) => s + getItemEstimatedCny(it), 0))
    const actualCny = roundMoney(dayItems.reduce((s, it) => s + getItemActualCny(it), 0))
    const activeCny = roundMoney(dayItems.reduce((s, it) => s + getItemActiveCny(it), 0))
    cumulativeCny = roundMoney(cumulativeCny + activeCny)
    const varianceCny = roundMoney(dailyAllowanceCny - activeCny)
    const isOverDailyCap = dailyAllowanceCny > 0 && activeCny > dailyAllowanceCny

    if (activeCny > 0) {
      activeDaysCount += 1
      activeDaysSum += activeCny
    }

    const row: DailyBurnRateRow = {
      dayIndex: d,
      label: `Day ${d}`,
      estimatedCny,
      actualCny,
      activeCny,
      cumulativeCny,
      dailyAllowanceCny,
      varianceCny,
      isOverDailyCap,
      itemCount: dayItems.length,
    }
    rows.push(row)
    if (!peakDay || row.activeCny > peakDay.activeCny) {
      if (row.activeCny > 0) peakDay = row
    }
  }

  const avgDailyActive = activeDaysCount > 0 ? activeDaysSum / activeDaysCount : 0
  const projectedTotalCny = roundMoney(sharedTripFixedCny + avgDailyActive * days)

  return {
    tripDays: days,
    dailyAllowanceCny,
    sharedTripFixedCny,
    rows,
    peakDay,
    projectedTotalCny,
  }
}

export function summarizePaymentMethods(items: readonly BudgetItem[]): PaymentMethodSummaryItem[] {
  const map = new Map<BudgetPaymentMethod, { amountCny: number; count: number; refundableCny: number }>()
  for (const m of BUDGET_PAYMENT_METHODS) {
    map.set(m.code, { amountCny: 0, count: 0, refundableCny: 0 })
  }
  let total = 0
  for (const it of items) {
    const method: BudgetPaymentMethod =
      it.paymentMethod && map.has(it.paymentMethod) ? it.paymentMethod : 'wechat'
    const cny = getItemActiveCny(it)
    if (cny <= 0) continue
    total += cny
    const bucket = map.get(method)!
    bucket.amountCny = roundMoney(bucket.amountCny + cny)
    bucket.count += 1
    if (it.refundable) {
      bucket.refundableCny = roundMoney(bucket.refundableCny + cny)
    }
  }
  return BUDGET_PAYMENT_METHODS.map((m) => {
    const stat = map.get(m.code)!
    return {
      method: m.code,
      label: m.label,
      amountCny: stat.amountCny,
      count: stat.count,
      pct: total > 0 ? Math.round((stat.amountCny / total) * 100) : 0,
      refundableCny: stat.refundableCny,
    }
  }).filter((row) => row.count > 0 || row.amountCny > 0)
}

export function generateBudgetOptimizationSuggestions(
  items: readonly BudgetItem[],
  targetBudget: number,
  peopleCount: number,
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): BudgetOptimizationSuggestion[] {
  const summary = summarizeBudget(items, targetBudget, peopleCount, categoryCaps)
  const suggestions: BudgetOptimizationSuggestion[] = []

  if (summary.isOverBudget) {
    const excess = roundMoney(Math.abs(summary.budgetDiff))
    suggestions.push({
      category: '总预算',
      severity: excess > targetBudget * 0.2 ? 'high' : 'medium',
      excessCny: excess,
      title: `总支出超出目标预算 ¥${excess.toFixed(2)}`,
      suggestion: '建议优先核查未支付的大额可选消费，或启用阶梯压缩方案将弹性项下调 15%。',
    })
  }

  for (const row of summary.breakdown) {
    if (!row.isOverCap || row.value <= 0) continue
    const capVal = row.cap ?? roundMoney(Math.max(targetBudget, summary.activeTotal) * 0.4)
    const excess = roundMoney(Math.max(0, row.value - capVal))
    const tipMap: Record<BudgetCategory, string> = {
      交通: '可对比早鸟高铁/联程机票或市内交通周游券，减少单次打车支出。',
      住宿: '可考虑核心商圈地铁沿线 2 站内精品民宿，或混合搭配海景房与舒适房。',
      餐饮: '建议每日安排 1 顿特色正餐搭配当地小吃/市集，兼顾风味与性价比。',
      门票: '提前预订城市联票或双人套票，部分博物馆/公园可预约免费场次。',
      购物: '建议为伴手礼设定单人封顶额度，优先选购轻便纪念品。',
      其他: '建议合并零散杂项支出，预留 5%~8% 机动应急金即可。',
    }
    suggestions.push({
      category: row.category,
      severity: row.pct >= 50 ? 'high' : 'medium',
      excessCny: excess,
      title: `${row.category}占比达 ${row.pct}%${excess > 0 ? `（超警戒线 ¥${excess.toFixed(2)}）` : ''}`,
      suggestion: tipMap[row.category],
    })
  }

  if (suggestions.length === 0 && summary.activeTotal > 0) {
    suggestions.push({
      category: '总预算',
      severity: 'low',
      excessCny: 0,
      title: '当前各项支出结构健康均衡',
      suggestion: `预算使用率 ${summary.budgetUsagePct}%，建议继续保持按日记录实际开销与可退改标记。`,
    })
  }

  return suggestions
}

export function exportBudgetCsvReport(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): string {
  const [name1, name2] = authorNames
  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '')
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const headers = [
    '日程',
    '分类',
    '项目名称',
    '币种',
    '预估原币',
    '实际原币',
    '折算人民币(¥)',
    '付款人',
    '支付渠道',
    '分摊方式',
    '状态',
    '可退改',
    '备注',
  ]
  const rows: string[] = [headers.join(',')]

  for (const it of items) {
    const dayLabel = it.dayIndex && it.dayIndex > 0 ? `Day ${it.dayIndex}` : '全程'
    const cur = it.currency ?? 'CNY'
    const cnyVal = getItemActiveCny(it)
    const payerLabel = it.payer === 'lixq' ? name2 : name1
    const methodMeta = BUDGET_PAYMENT_METHODS.find((m) => m.code === it.paymentMethod)
    const methodLabel = methodMeta ? methodMeta.label : '微信支付'
    const mode = it.splitMode ?? (it.shared === false ? 'payer_only' : 'aa')
    const splitLabel =
      mode === 'aa' ? 'AA均摊' : mode === 'payer_only' ? '自理' : `${name1} ${it.tangwzRatio ?? 50}%`
    const paidLabel = it.paid ? '已付' : '未付'
    const refundLabel = it.refundable ? '可退' : '不可退'

    rows.push(
      [
        dayLabel,
        it.category,
        it.name,
        cur,
        it.estimated.toFixed(2),
        it.actual.toFixed(2),
        cnyVal.toFixed(2),
        payerLabel,
        methodLabel,
        splitLabel,
        paidLabel,
        refundLabel,
        it.note ?? '',
      ]
        .map(escapeCsv)
        .join(','),
    )
  }

  return rows.join('\n')
}

export function computeRemainingSafeSpend(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
): RemainingSafeSpendResult {
  const safeTripDays = Math.max(1, Math.min(30, Math.floor(tripDays || 1)))
  const safeElapsed = Math.max(0, Math.min(safeTripDays, Math.floor(elapsedDays || 0)))
  const remainingDays = Math.max(0, safeTripDays - safeElapsed)
  const target = roundMoney(Math.max(0, targetBudget || 0))

  let activeTotalCny = 0
  for (const it of items) {
    activeTotalCny = roundMoney(activeTotalCny + getItemActiveCny(it))
  }

  const remainingBudgetCny = roundMoney(target - activeTotalCny)
  const safeDailySpendCny =
    remainingDays > 0 ? roundMoney(Math.max(0, remainingBudgetCny) / remainingDays) : 0

  let status: 'healthy' | 'caution' | 'over' = 'healthy'
  let statusLabel = '预算充裕'
  if (remainingBudgetCny < 0) {
    status = 'over'
    statusLabel = '已超预算'
  } else if (target > 0 && remainingBudgetCny <= target * 0.15) {
    status = 'caution'
    statusLabel = '接近上限'
  }

  return {
    tripDays: safeTripDays,
    elapsedDays: safeElapsed,
    remainingDays,
    targetBudgetCny: target,
    activeTotalCny,
    remainingBudgetCny,
    safeDailySpendCny,
    status,
    statusLabel,
  }
}

export function summarizeCurrencyExposure(items: readonly BudgetItem[]): CurrencyExposureItem[] {
  const map = new Map<BudgetCurrencyCode, { originalTotal: number; cnyTotal: number; count: number }>()

  for (const it of items) {
    const code: BudgetCurrencyCode = it.currency && it.currency in CURRENCY_MAP ? it.currency : 'CNY'
    const orig = it.actual > 0 ? it.actual : it.estimated
    const cny = getItemActiveCny(it)
    const prev = map.get(code) ?? { originalTotal: 0, cnyTotal: 0, count: 0 }
    prev.originalTotal = roundMoney(prev.originalTotal + orig)
    prev.cnyTotal = roundMoney(prev.cnyTotal + cny)
    prev.count += 1
    map.set(code, prev)
  }

  const result: CurrencyExposureItem[] = []
  for (const meta of BUDGET_CURRENCIES) {
    const stat = map.get(meta.code)
    if (!stat || stat.count === 0) continue
    result.push({
      currency: meta.code,
      symbol: meta.symbol,
      originalTotal: stat.originalTotal,
      cnyTotal: stat.cnyTotal,
      count: stat.count,
    })
  }
  return result
}

export interface SplitSettlementSummary {
  tangwzPaidCny: number
  lixqPaidCny: number
  tangwzShareCny: number
  lixqShareCny: number
  netBalanceCny: number
  debtor: 'tangwz' | 'lixq' | 'settled'
  transferCny: number
  summaryText: string
}

export interface DailyBudgetForecast extends RemainingSafeSpendResult {
  dailyAllowanceCny: number
  dailyVarianceCny: number
}

export interface TravelBudgetV6Summary {
  totalCny: number
  estimatedCny: number
  actualCny: number
  varianceCny: number
  dailyForecast: DailyBudgetForecast
  settlement: SplitSettlementSummary
  currencyExposure: CurrencyExposureItem[]
}

export function computeSplitSettlement(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): SplitSettlementSummary {
  const base = computeBudgetSettlement(items, authorNames)
  const netBalanceCny = roundMoney(base.tangwzPaid - base.tangwzShare)
  const debtor: 'tangwz' | 'lixq' | 'settled' =
    netBalanceCny > 0 ? 'lixq' : netBalanceCny < 0 ? 'tangwz' : 'settled'
  const transferCny = roundMoney(Math.abs(netBalanceCny))
  const summaryText =
    debtor === 'settled'
      ? '双方已结清，无需转账'
      : debtor === 'lixq'
        ? `${authorNames[1]} 需向 ${authorNames[0]} 结算 ¥${transferCny.toFixed(2)}`
        : `${authorNames[0]} 需向 ${authorNames[1]} 结算 ¥${transferCny.toFixed(2)}`
  return {
    tangwzPaidCny: base.tangwzPaid,
    lixqPaidCny: base.lixqPaid,
    tangwzShareCny: base.tangwzShare,
    lixqShareCny: base.lixqShare,
    netBalanceCny,
    debtor,
    transferCny,
    summaryText,
  }
}

export function forecastRemainingDailyBudget(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
): DailyBudgetForecast {
  const safe = computeRemainingSafeSpend(items, targetBudget, tripDays, elapsedDays)
  const dailyAllowanceCny = roundMoney(safe.targetBudgetCny / safe.tripDays)
  const dailyVarianceCny = roundMoney(safe.safeDailySpendCny - dailyAllowanceCny)
  return {
    ...safe,
    dailyAllowanceCny,
    dailyVarianceCny,
  }
}

export function buildTravelBudgetV6Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): TravelBudgetV6Summary {
  let estimatedCny = 0
  let actualCny = 0
  let totalCny = 0
  for (const it of items) {
    estimatedCny = roundMoney(estimatedCny + getItemEstimatedCny(it))
    actualCny = roundMoney(actualCny + getItemActualCny(it))
    totalCny = roundMoney(totalCny + getItemActiveCny(it))
  }
  const varianceCny = roundMoney(actualCny - estimatedCny)
  const dailyForecast = forecastRemainingDailyBudget(items, targetBudget, tripDays, elapsedDays)
  const settlement = computeSplitSettlement(items, authorNames)
  const currencyExposure = summarizeCurrencyExposure(items)

  return {
    totalCny,
    estimatedCny,
    actualCny,
    varianceCny,
    dailyForecast,
    settlement,
    currencyExposure,
  }
}

export type CategoryRiskLevel = 'ok' | 'warning' | 'over'

export interface CategoryVarianceItem {
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  activeCny: number
  varianceCny: number
  variancePct: number
  capCny: number | null
  capUsagePct: number | null
  riskLevel: CategoryRiskLevel
}

export interface BudgetHealthResult {
  score: number
  grade: 'A' | 'B' | 'C' | 'D'
  pacingStatus: 'under' | 'on_track' | 'over'
  usagePct: number
  progressPct: number
  headline: string
}

export interface TravelBudgetV7Summary {
  v6: TravelBudgetV6Summary
  categoryVariance: CategoryVarianceItem[]
  health: BudgetHealthResult
  alertCount: number
}

export function analyzeCategoryVariance(
  items: readonly BudgetItem[],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): CategoryVarianceItem[] {
  const map = new Map<BudgetCategory, { est: number; act: number; active: number }>()
  for (const cat of BUDGET_CATEGORIES) {
    map.set(cat, { est: 0, act: 0, active: 0 })
  }
  for (const it of items) {
    const bucket = map.get(it.category) ?? map.get('其他')!
    bucket.est = roundMoney(bucket.est + getItemEstimatedCny(it))
    bucket.act = roundMoney(bucket.act + getItemActualCny(it))
    bucket.active = roundMoney(bucket.active + getItemActiveCny(it))
  }

  const rows: CategoryVarianceItem[] = []
  for (const cat of BUDGET_CATEGORIES) {
    const stat = map.get(cat)!
    if (stat.est === 0 && stat.act === 0 && stat.active === 0) continue
    const varianceCny = stat.act > 0 ? roundMoney(stat.act - stat.est) : 0
    const variancePct =
      stat.est > 0 && stat.act > 0 ? Math.round(((stat.act - stat.est) / stat.est) * 100) : 0
    const rawCap = categoryCaps?.[cat]
    const capCny = typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0 ? roundMoney(rawCap) : null
    const capUsagePct = capCny !== null ? Math.round((stat.active / capCny) * 100) : null

    let riskLevel: CategoryRiskLevel = 'ok'
    if ((capCny !== null && stat.active > capCny) || (stat.est > 0 && stat.act > stat.est * 1.15)) {
      riskLevel = 'over'
    } else if ((capUsagePct !== null && capUsagePct >= 80) || varianceCny > 0) {
      riskLevel = 'warning'
    }

    rows.push({
      category: cat,
      estimatedCny: stat.est,
      actualCny: stat.act,
      activeCny: stat.active,
      varianceCny,
      variancePct,
      capCny,
      capUsagePct,
      riskLevel,
    })
  }
  return rows
}

export function computeBudgetHealthScore(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): BudgetHealthResult {
  const safeTarget = targetBudget > 0 ? roundMoney(targetBudget) : 0
  const safeDays = Math.max(1, Math.floor(tripDays || 1))
  const safeElapsed = Math.min(safeDays, Math.max(0, Math.floor(elapsedDays || 0)))
  const totalActive = roundMoney(items.reduce((sum, it) => sum + getItemActiveCny(it), 0))

  const usagePct = safeTarget > 0 ? Math.round((totalActive / safeTarget) * 100) : 0
  const progressPct = Math.round((safeElapsed / safeDays) * 100)

  let score = 100
  if (safeTarget > 0 && totalActive > safeTarget) {
    const overPct = ((totalActive - safeTarget) / safeTarget) * 100
    score -= Math.min(50, Math.round(overPct * 1.2))
  } else if (safeTarget > 0 && safeElapsed > 0 && usagePct > progressPct + 15) {
    score -= Math.min(25, Math.round((usagePct - progressPct) * 0.6))
  }

  const varianceRows = analyzeCategoryVariance(items, categoryCaps)
  const overCats = varianceRows.filter((r) => r.riskLevel === 'over').length
  const warnCats = varianceRows.filter((r) => r.riskLevel === 'warning').length
  score -= overCats * 12 + warnCats * 5
  score = Math.max(0, Math.min(100, score))

  const grade: 'A' | 'B' | 'C' | 'D' =
    score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D'

  const pacingStatus: 'under' | 'on_track' | 'over' =
    safeTarget > 0 && totalActive > safeTarget
      ? 'over'
      : safeElapsed > 0 && usagePct > progressPct + 15
        ? 'over'
        : safeElapsed > 0 && usagePct + 10 < progressPct
          ? 'under'
          : 'on_track'

  const headline =
    pacingStatus === 'over'
      ? `预算节奏偏快（已用 ${usagePct}%），建议关注超支分类`
      : pacingStatus === 'under'
        ? `预算控制宽松（已用 ${usagePct}%），结余充足`
        : `预算节奏健康（已用 ${usagePct}%）`

  return {
    score,
    grade,
    pacingStatus,
    usagePct,
    progressPct,
    headline,
  }
}

export function buildTravelBudgetV7Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): TravelBudgetV7Summary {
  const v6 = buildTravelBudgetV6Summary(items, targetBudget, tripDays, elapsedDays, authorNames)
  const categoryVariance = analyzeCategoryVariance(items, categoryCaps)
  const health = computeBudgetHealthScore(items, targetBudget, tripDays, elapsedDays, categoryCaps)
  const alertCount = categoryVariance.filter((r) => r.riskLevel !== 'ok').length

  return {
    v6,
    categoryVariance,
    health,
    alertCount,
  }
}

export interface BudgetRunwayForecast {
  tripDays: number
  elapsedDays: number
  remainingDays: number
  targetBudgetCny: number
  actualSpentCny: number
  unpaidPlannedCny: number
  burnRatePerDayCny: number
  projectedTotalCny: number
  projectedVarianceCny: number
  projectedStatus: 'under' | 'on_track' | 'over'
  recommendedDailyCapCny: number
}

export interface PendingPaymentItem {
  id: string
  name: string
  category: BudgetCategory
  amountCny: number
  refundable: boolean
}

export interface PendingPaymentsSummary {
  unpaidCount: number
  unpaidTotalCny: number
  refundableCount: number
  refundableTotalCny: number
  topPending: PendingPaymentItem[]
}

export interface TravelBudgetV8Summary {
  v7: TravelBudgetV7Summary
  runway: BudgetRunwayForecast
  pending: PendingPaymentsSummary
}

export function forecastBudgetRunway(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
): BudgetRunwayForecast {
  const safeDays = Math.max(1, Math.floor(tripDays || 1))
  const safeElapsed = Math.min(safeDays, Math.max(0, Math.floor(elapsedDays || 0)))
  const remainingDays = Math.max(0, safeDays - safeElapsed)
  const safeTarget = targetBudget > 0 ? roundMoney(targetBudget) : 0

  let actualSpentCny = 0
  let unpaidPlannedCny = 0
  let totalActiveCny = 0

  for (const it of items) {
    const active = getItemActiveCny(it)
    const actual = getItemActualCny(it)
    totalActiveCny = roundMoney(totalActiveCny + active)
    if (it.paid || actual > 0) {
      actualSpentCny = roundMoney(actualSpentCny + (actual > 0 ? actual : active))
    } else {
      unpaidPlannedCny = roundMoney(unpaidPlannedCny + active)
    }
  }

  const burnRatePerDayCny =
    safeElapsed > 0 ? roundMoney(actualSpentCny / safeElapsed) : roundMoney(totalActiveCny / safeDays)

  const projectedTotalCny =
    safeElapsed > 0
      ? roundMoney(Math.max(totalActiveCny, actualSpentCny + burnRatePerDayCny * remainingDays))
      : totalActiveCny

  const projectedVarianceCny = roundMoney(projectedTotalCny - safeTarget)
  const projectedStatus: 'under' | 'on_track' | 'over' =
    safeTarget > 0 && projectedTotalCny > safeTarget * 1.05
      ? 'over'
      : safeTarget > 0 && projectedTotalCny < safeTarget * 0.9
        ? 'under'
        : 'on_track'

  const recommendedDailyCapCny =
    remainingDays > 0 ? roundMoney(Math.max(0, safeTarget - actualSpentCny) / remainingDays) : 0

  return {
    tripDays: safeDays,
    elapsedDays: safeElapsed,
    remainingDays,
    targetBudgetCny: safeTarget,
    actualSpentCny,
    unpaidPlannedCny,
    burnRatePerDayCny,
    projectedTotalCny,
    projectedVarianceCny,
    projectedStatus,
    recommendedDailyCapCny,
  }
}

export function summarizePendingPayments(items: readonly BudgetItem[]): PendingPaymentsSummary {
  let unpaidCount = 0
  let unpaidTotalCny = 0
  let refundableCount = 0
  let refundableTotalCny = 0
  const pendingList: PendingPaymentItem[] = []

  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (it.refundable) {
      refundableCount += 1
      refundableTotalCny = roundMoney(refundableTotalCny + amountCny)
    }
    if (!it.paid) {
      unpaidCount += 1
      unpaidTotalCny = roundMoney(unpaidTotalCny + amountCny)
      pendingList.push({
        id: it.id,
        name: it.name,
        category: it.category,
        amountCny,
        refundable: Boolean(it.refundable),
      })
    }
  }

  pendingList.sort((a, b) => b.amountCny - a.amountCny)

  return {
    unpaidCount,
    unpaidTotalCny,
    refundableCount,
    refundableTotalCny,
    topPending: pendingList.slice(0, 5),
  }
}

export function buildTravelBudgetV8Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): TravelBudgetV8Summary {
  const v7 = buildTravelBudgetV7Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
  )
  const runway = forecastBudgetRunway(items, targetBudget, tripDays, elapsedDays)
  const pending = summarizePendingPayments(items)

  return {
    v7,
    runway,
    pending,
  }
}

export interface CategoryVarianceV9Item {
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  activeCny: number
  varianceCny: number
  variancePct: number
  capCny: number | null
  capUsagePct: number | null
  status: 'under' | 'on_track' | 'over'
  itemCount: number
}

export interface BudgetHealthScoreV9 {
  score: number
  grade: 'A' | 'B' | 'C' | 'D'
  label: '健康' | '可控' | '预警' | '超支'
  reasons: string[]
}

export interface TravelBudgetV9Summary {
  v8: TravelBudgetV8Summary
  categoryVariances: CategoryVarianceV9Item[]
  health: BudgetHealthScoreV9
}

export function analyzeCategoryVariances(
  items: readonly BudgetItem[],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): CategoryVarianceV9Item[] {
  const map = new Map<
    BudgetCategory,
    { estimatedCny: number; actualCny: number; activeCny: number; itemCount: number }
  >()

  for (const cat of BUDGET_CATEGORIES) {
    map.set(cat, { estimatedCny: 0, actualCny: 0, activeCny: 0, itemCount: 0 })
  }

  for (const it of items) {
    const bucket = map.get(it.category)
    if (!bucket) continue
    bucket.estimatedCny = roundMoney(bucket.estimatedCny + getItemEstimatedCny(it))
    bucket.actualCny = roundMoney(bucket.actualCny + getItemActualCny(it))
    bucket.activeCny = roundMoney(bucket.activeCny + getItemActiveCny(it))
    bucket.itemCount += 1
  }

  const result: CategoryVarianceV9Item[] = []
  for (const cat of BUDGET_CATEGORIES) {
    const bucket = map.get(cat)!
    const rawCap = categoryCaps?.[cat]
    const capCny = typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0 ? roundMoney(rawCap) : null
    if (bucket.itemCount === 0 && capCny === null) continue

    const varianceCny = roundMoney(bucket.activeCny - bucket.estimatedCny)
    const variancePct =
      bucket.estimatedCny > 0 ? roundMoney((varianceCny / bucket.estimatedCny) * 100) : 0
    const capUsagePct =
      capCny !== null && capCny > 0 ? roundMoney((bucket.activeCny / capCny) * 100) : null

    const isOverCap = capCny !== null && bucket.activeCny > capCny
    const isOverEst = bucket.estimatedCny > 0 && bucket.activeCny > bucket.estimatedCny * 1.1
    const isUnderEst = bucket.estimatedCny > 0 && bucket.activeCny < bucket.estimatedCny * 0.9

    const status: 'under' | 'on_track' | 'over' =
      isOverCap || isOverEst ? 'over' : isUnderEst ? 'under' : 'on_track'

    result.push({
      category: cat,
      estimatedCny: bucket.estimatedCny,
      actualCny: bucket.actualCny,
      activeCny: bucket.activeCny,
      varianceCny,
      variancePct,
      capCny,
      capUsagePct,
      status,
      itemCount: bucket.itemCount,
    })
  }

  result.sort((a, b) => {
    const diff = Math.abs(b.varianceCny) - Math.abs(a.varianceCny)
    return diff !== 0 ? diff : b.activeCny - a.activeCny
  })

  return result
}

export function computeBudgetHealthScoreV9(
  v8: TravelBudgetV8Summary,
  categoryVariances: readonly CategoryVarianceV9Item[],
): BudgetHealthScoreV9 {
  let score = 100
  const reasons: string[] = []

  if (v8.runway.projectedStatus === 'over') {
    score -= 25
    reasons.push(`预测总支出超出目标预算 ¥${roundMoney(Math.max(0, v8.runway.projectedVarianceCny))}`)
  } else if (v8.runway.targetBudgetCny > 0 && v8.runway.projectedVarianceCny > 0) {
    score -= 10
    reasons.push('预测总支出略高于目标预算')
  }

  const overCategories = categoryVariances.filter((c) => c.status === 'over')
  if (overCategories.length > 0) {
    const penalty = Math.min(30, overCategories.length * 10)
    score -= penalty
    reasons.push(`${overCategories.map((c) => c.category).join('、')} 分类出现超支或超预估`)
  }

  if (
    v8.runway.targetBudgetCny > 0 &&
    v8.pending.unpaidTotalCny > v8.runway.targetBudgetCny * 0.5
  ) {
    score -= 10
    reasons.push('待付款项占总预算比例较高')
  }

  score = Math.max(0, Math.min(100, score))

  const grade: 'A' | 'B' | 'C' | 'D' =
    score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D'
  const label: '健康' | '可控' | '预警' | '超支' =
    grade === 'A' ? '健康' : grade === 'B' ? '可控' : grade === 'C' ? '预警' : '超支'

  if (reasons.length === 0) {
    reasons.push('各项支出与预算节奏保持良好')
  }

  return { score, grade, label, reasons }
}

export function buildTravelBudgetV9Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): TravelBudgetV9Summary {
  const v8 = buildTravelBudgetV8Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
  )
  const categoryVariances = analyzeCategoryVariances(items, categoryCaps)
  const health = computeBudgetHealthScoreV9(v8, categoryVariances)

  return {
    v8,
    categoryVariances,
    health,
  }
}

export interface CurrencyBufferV10Item {
  currency: BudgetCurrencyCode
  itemCount: number
  baseCny: number
  bufferedCny: number
  bufferDeltaCny: number
}

export interface CurrencyBufferV10Summary {
  bufferPct: number
  baseCny: number
  bufferedCny: number
  totalDeltaCny: number
  currencies: CurrencyBufferV10Item[]
}

export interface CategoryReallocationV10Item {
  fromCategory: BudgetCategory
  toCategory: BudgetCategory
  amountCny: number
  reason: string
}

export interface TravelBudgetV10Summary {
  v9: TravelBudgetV9Summary
  fxBuffer: CurrencyBufferV10Summary
  reallocations: CategoryReallocationV10Item[]
}

export function simulateCurrencyBufferV10(
  items: readonly BudgetItem[],
  bufferPct = 5,
): CurrencyBufferV10Summary {
  const safePct = Number.isFinite(bufferPct) && bufferPct >= 0 ? roundMoney(bufferPct) : 5
  const factor = 1 + safePct / 100
  const byCurrency = new Map<BudgetCurrencyCode, { itemCount: number; baseCny: number }>()

  let baseCny = 0
  let bufferedCny = 0

  for (const it of items) {
    const cur = it.currency ?? 'CNY'
    const active = getItemActiveCny(it)
    baseCny = roundMoney(baseCny + active)

    if (cur === 'CNY') {
      bufferedCny = roundMoney(bufferedCny + active)
      continue
    }

    const bucket = byCurrency.get(cur) ?? { itemCount: 0, baseCny: 0 }
    bucket.itemCount += 1
    bucket.baseCny = roundMoney(bucket.baseCny + active)
    byCurrency.set(cur, bucket)
    bufferedCny = roundMoney(bufferedCny + active * factor)
  }

  const currencies: CurrencyBufferV10Item[] = []
  for (const [currency, bucket] of byCurrency.entries()) {
    const curBuffered = roundMoney(bucket.baseCny * factor)
    currencies.push({
      currency,
      itemCount: bucket.itemCount,
      baseCny: bucket.baseCny,
      bufferedCny: curBuffered,
      bufferDeltaCny: roundMoney(curBuffered - bucket.baseCny),
    })
  }

  currencies.sort((a, b) => b.bufferDeltaCny - a.bufferDeltaCny)

  return {
    bufferPct: safePct,
    baseCny,
    bufferedCny,
    totalDeltaCny: roundMoney(bufferedCny - baseCny),
    currencies,
  }
}

export function suggestCategoryReallocationsV10(
  categoryVariances: readonly CategoryVarianceV9Item[],
): CategoryReallocationV10Item[] {
  const donors = categoryVariances
    .filter((c) => c.status === 'under' && c.varianceCny < 0)
    .map((c) => ({ category: c.category, surplus: roundMoney(-c.varianceCny) }))
    .filter((d) => d.surplus > 0)

  const receivers = categoryVariances
    .filter((c) => c.status === 'over')
    .map((c) => {
      const capGap = c.capCny !== null ? c.activeCny - c.capCny : 0
      const need = roundMoney(Math.max(capGap, c.varianceCny, 0))
      return { category: c.category, need }
    })
    .filter((r) => r.need > 0)

  const result: CategoryReallocationV10Item[] = []
  let dIdx = 0
  let rIdx = 0

  while (dIdx < donors.length && rIdx < receivers.length) {
    const donor = donors[dIdx]
    const receiver = receivers[rIdx]
    const amountCny = roundMoney(Math.min(donor.surplus, receiver.need))

    if (amountCny > 0) {
      result.push({
        fromCategory: donor.category,
        toCategory: receiver.category,
        amountCny,
        reason: `${donor.category}结余 ¥${amountCny} 可调拨至${receiver.category}以缓解超支`,
      })
      donor.surplus = roundMoney(donor.surplus - amountCny)
      receiver.need = roundMoney(receiver.need - amountCny)
    }

    if (donor.surplus <= 0) dIdx += 1
    if (receiver.need <= 0) rIdx += 1
  }

  return result
}

export function buildTravelBudgetV10Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
): TravelBudgetV10Summary {
  const v9 = buildTravelBudgetV9Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
  )
  const fxBuffer = simulateCurrencyBufferV10(items, fxBufferPct)
  const reallocations = suggestCategoryReallocationsV10(v9.categoryVariances)

  return {
    v9,
    fxBuffer,
    reallocations,
  }
}

export type BudgetOverrunTierV11 = 'safe' | 'warning' | 'danger' | 'critical'

export interface CategoryShareAlertV11Item {
  category: BudgetCategory
  activeCny: number
  sharePct: number
  estimatedCny: number
  overrunPct: number
  tier: BudgetOverrunTierV11
  reason: string
}

export interface OverrunTierSummaryV11 {
  overallTier: BudgetOverrunTierV11
  usagePct: number
  remainingCny: number
  headline: string
  categoryShares: CategoryShareAlertV11Item[]
}

export interface TravelBudgetV11Summary {
  v10: TravelBudgetV10Summary
  overrunAlert: OverrunTierSummaryV11
}

function resolveOverrunTierV11(ratioPct: number): BudgetOverrunTierV11 {
  if (ratioPct >= 115) return 'critical'
  if (ratioPct >= 100) return 'danger'
  if (ratioPct >= 85) return 'warning'
  return 'safe'
}

export function analyzeBudgetOverrunV11(
  items: readonly BudgetItem[],
  targetBudget: number,
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): OverrunTierSummaryV11 {
  const safeTarget = Number.isFinite(targetBudget) && targetBudget > 0 ? roundMoney(targetBudget) : 0
  const byCategory = new Map<BudgetCategory, { activeCny: number; estimatedCny: number }>()

  let totalActive = 0
  for (const it of items) {
    const active = getItemActiveCny(it)
    const estimated = getItemEstimatedCny(it)
    totalActive = roundMoney(totalActive + active)
    const prev = byCategory.get(it.category) ?? { activeCny: 0, estimatedCny: 0 }
    prev.activeCny = roundMoney(prev.activeCny + active)
    prev.estimatedCny = roundMoney(prev.estimatedCny + estimated)
    byCategory.set(it.category, prev)
  }

  const usagePct = safeTarget > 0 ? roundMoney((totalActive / safeTarget) * 100) : 0
  const remainingCny = roundMoney(safeTarget - totalActive)

  let overallTier: BudgetOverrunTierV11 = 'safe'
  if (safeTarget > 0) {
    if (usagePct >= 100) overallTier = 'critical'
    else if (usagePct >= 95) overallTier = 'danger'
    else if (usagePct >= 80) overallTier = 'warning'
  }

  const headlineMap: Record<BudgetOverrunTierV11, string> = {
    safe: `预算健康（已用 ${usagePct}%，余 ¥${Math.max(0, remainingCny)}）`,
    warning: `接近上限（已用 ${usagePct}%，余 ¥${Math.max(0, remainingCny)}）`,
    danger: `高风险预警（已用 ${usagePct}%，仅余 ¥${Math.max(0, remainingCny)}）`,
    critical: `预算已超支（已用 ${usagePct}%，超出 ¥${Math.abs(remainingCny)}）`,
  }

  const categoryShares: CategoryShareAlertV11Item[] = []
  for (const [category, bucket] of byCategory.entries()) {
    const sharePct = totalActive > 0 ? roundMoney((bucket.activeCny / totalActive) * 100) : 0
    const cap = categoryCaps?.[category]
    const hasCap = typeof cap === 'number' && Number.isFinite(cap) && cap > 0
    const baseline = hasCap ? cap : bucket.estimatedCny
    const ratioPct = baseline > 0 ? (bucket.activeCny / baseline) * 100 : bucket.activeCny > 0 ? 100 : 0
    const overrunPct = baseline > 0 && bucket.activeCny > baseline ? roundMoney(((bucket.activeCny - baseline) / baseline) * 100) : 0
    const tier = resolveOverrunTierV11(ratioPct)
    const reason =
      overrunPct > 0
        ? `${category}占比 ${sharePct}%，超出${hasCap ? '上限' : '预估'} ${overrunPct}%`
        : `${category}占比 ${sharePct}%，支出可控`

    categoryShares.push({
      category,
      activeCny: bucket.activeCny,
      sharePct,
      estimatedCny: bucket.estimatedCny,
      overrunPct,
      tier,
      reason,
    })
  }

  categoryShares.sort((a, b) => b.activeCny - a.activeCny)

  return {
    overallTier,
    usagePct,
    remainingCny,
    headline: headlineMap[overallTier],
    categoryShares,
  }
}

export function buildTravelBudgetV11Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
): TravelBudgetV11Summary {
  const v10 = buildTravelBudgetV10Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
  )
  const overrunAlert = analyzeBudgetOverrunV11(items, targetBudget, categoryCaps)

  return {
    v10,
    overrunAlert,
  }
}

export type ForecastStatusV12 = 'on_track' | 'tight' | 'over_projected'

export interface EndOfTripForecastV12 {
  tripDays: number
  elapsedDays: number
  remainingDays: number
  peopleCount: number
  targetBudgetCny: number
  activeTotalCny: number
  paidTotalCny: number
  unpaidTotalCny: number
  dailyBurnRateCny: number
  projectedTotalCny: number
  projectedVarianceCny: number
  perPersonActiveCny: number
  perPersonProjectedCny: number
  status: ForecastStatusV12
  headline: string
}

export interface TravelBudgetV12Summary {
  v11: TravelBudgetV11Summary
  forecast: EndOfTripForecastV12
}

export function forecastEndOfTripBudgetV12(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  peopleCount = 2,
): EndOfTripForecastV12 {
  const safeTripDays = Number.isFinite(tripDays) && tripDays > 0 ? Math.floor(tripDays) : 1
  const rawElapsed = Number.isFinite(elapsedDays) && elapsedDays > 0 ? Math.floor(elapsedDays) : 0
  const safeElapsedDays = Math.min(safeTripDays, rawElapsed)
  const remainingDays = Math.max(0, safeTripDays - safeElapsedDays)
  const safePeople = Number.isFinite(peopleCount) && peopleCount > 0 ? Math.floor(peopleCount) : 1
  const safeTarget = Number.isFinite(targetBudget) && targetBudget > 0 ? roundMoney(targetBudget) : 0

  let activeTotalCny = 0
  let paidTotalCny = 0
  for (const it of items) {
    const active = getItemActiveCny(it)
    activeTotalCny = roundMoney(activeTotalCny + active)
    if (it.paid) {
      paidTotalCny = roundMoney(paidTotalCny + active)
    }
  }
  const unpaidTotalCny = roundMoney(activeTotalCny - paidTotalCny)

  const divisorDays = safeElapsedDays > 0 ? safeElapsedDays : safeTripDays
  const dailyBurnRateCny = roundMoney(activeTotalCny / divisorDays)
  const projectedTotalCny =
    safeElapsedDays > 0 && remainingDays > 0
      ? roundMoney(activeTotalCny + dailyBurnRateCny * remainingDays)
      : activeTotalCny
  const projectedVarianceCny = roundMoney(safeTarget - projectedTotalCny)

  const perPersonActiveCny = roundMoney(activeTotalCny / safePeople)
  const perPersonProjectedCny = roundMoney(projectedTotalCny / safePeople)

  let status: ForecastStatusV12 = 'on_track'
  if (safeTarget > 0) {
    if (projectedTotalCny > safeTarget) status = 'over_projected'
    else if (projectedTotalCny >= safeTarget * 0.9) status = 'tight'
  }

  const headline =
    safeTarget <= 0
      ? `日均 ¥${dailyBurnRateCny} · 人均 ¥${perPersonActiveCny}`
      : projectedVarianceCny >= 0
        ? `按当前节奏预计结余 ¥${projectedVarianceCny}（人均 ¥${perPersonProjectedCny}）`
        : `按当前节奏预计超支 ¥${Math.abs(projectedVarianceCny)}（人均 ¥${perPersonProjectedCny}）`

  return {
    tripDays: safeTripDays,
    elapsedDays: safeElapsedDays,
    remainingDays,
    peopleCount: safePeople,
    targetBudgetCny: safeTarget,
    activeTotalCny,
    paidTotalCny,
    unpaidTotalCny,
    dailyBurnRateCny,
    projectedTotalCny,
    projectedVarianceCny,
    perPersonActiveCny,
    perPersonProjectedCny,
    status,
    headline,
  }
}

export function buildTravelBudgetV12Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV12Summary {
  const v11 = buildTravelBudgetV11Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
  )
  const forecast = forecastEndOfTripBudgetV12(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    peopleCount,
  )

  return {
    v11,
    forecast,
  }
}

export interface UnpaidItemBriefV13 {
  id: string
  name: string
  category: BudgetCategory
  amountCny: number
  refundable: boolean
}

export interface PaymentReadinessV13 {
  totalItems: number
  paidCount: number
  unpaidCount: number
  paidTotalCny: number
  unpaidTotalCny: number
  completionPct: number
  refundableUnpaidCny: number
  nonRefundablePaidCny: number
  topUnpaidItems: UnpaidItemBriefV13[]
  headline: string
}

export interface TravelBudgetV13Summary {
  v12: TravelBudgetV12Summary
  paymentReadiness: PaymentReadinessV13
}

export function analyzePaymentReadinessV13(
  items: readonly BudgetItem[],
): PaymentReadinessV13 {
  let paidCount = 0
  let unpaidCount = 0
  let paidTotalCny = 0
  let unpaidTotalCny = 0
  let refundableUnpaidCny = 0
  let nonRefundablePaidCny = 0
  const unpaidList: UnpaidItemBriefV13[] = []

  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (it.paid) {
      paidCount += 1
      paidTotalCny = roundMoney(paidTotalCny + amountCny)
      if (!it.refundable) {
        nonRefundablePaidCny = roundMoney(nonRefundablePaidCny + amountCny)
      }
    } else {
      unpaidCount += 1
      unpaidTotalCny = roundMoney(unpaidTotalCny + amountCny)
      if (it.refundable) {
        refundableUnpaidCny = roundMoney(refundableUnpaidCny + amountCny)
      }
      unpaidList.push({
        id: it.id,
        name: it.name,
        category: it.category,
        amountCny,
        refundable: Boolean(it.refundable),
      })
    }
  }

  unpaidList.sort((a, b) => b.amountCny - a.amountCny)
  const topUnpaidItems = unpaidList.slice(0, 3)

  const totalCny = roundMoney(paidTotalCny + unpaidTotalCny)
  const completionPct =
    totalCny > 0 ? Math.min(100, Math.round((paidTotalCny / totalCny) * 100)) : 100

  const headline =
    items.length === 0
      ? '暂无预算项目'
      : unpaidCount === 0
        ? `全部 ${paidCount} 项已结清（¥${paidTotalCny}）`
        : `已付 ¥${paidTotalCny}（${completionPct}%）· 待付 ¥${unpaidTotalCny}（${unpaidCount} 项）`

  return {
    totalItems: items.length,
    paidCount,
    unpaidCount,
    paidTotalCny,
    unpaidTotalCny,
    completionPct,
    refundableUnpaidCny,
    nonRefundablePaidCny,
    topUnpaidItems,
    headline,
  }
}

export function buildTravelBudgetV13Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV13Summary {
  const v12 = buildTravelBudgetV12Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const paymentReadiness = analyzePaymentReadinessV13(items)

  return {
    v12,
    paymentReadiness,
  }
}

export interface VarianceItemBriefV14 {
  id: string
  name: string
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  varianceCny: number
}

export interface BudgetVarianceV14 {
  trackedCount: number
  untrackedCount: number
  trackedEstimatedCny: number
  trackedActualCny: number
  netVarianceCny: number
  variancePct: number
  overrunItems: VarianceItemBriefV14[]
  savedItems: VarianceItemBriefV14[]
  headline: string
}

export interface TravelBudgetV14Summary {
  v13: TravelBudgetV13Summary
  variance: BudgetVarianceV14
}

export function analyzeBudgetVarianceV14(
  items: readonly BudgetItem[],
): BudgetVarianceV14 {
  let trackedCount = 0
  let untrackedCount = 0
  let trackedEstimatedCny = 0
  let trackedActualCny = 0
  const overrunList: VarianceItemBriefV14[] = []
  const savedList: VarianceItemBriefV14[] = []

  for (const it of items) {
    const actualCny = getItemActualCny(it)
    if (actualCny <= 0) {
      untrackedCount += 1
      continue
    }
    trackedCount += 1
    const estimatedCny = getItemEstimatedCny(it)
    trackedEstimatedCny = roundMoney(trackedEstimatedCny + estimatedCny)
    trackedActualCny = roundMoney(trackedActualCny + actualCny)

    const varianceCny = roundMoney(actualCny - estimatedCny)
    if (varianceCny > 0) {
      overrunList.push({
        id: it.id,
        name: it.name,
        category: it.category,
        estimatedCny,
        actualCny,
        varianceCny,
      })
    } else if (varianceCny < 0) {
      savedList.push({
        id: it.id,
        name: it.name,
        category: it.category,
        estimatedCny,
        actualCny,
        varianceCny,
      })
    }
  }

  overrunList.sort((a, b) => b.varianceCny - a.varianceCny)
  savedList.sort((a, b) => a.varianceCny - b.varianceCny)

  const netVarianceCny = roundMoney(trackedActualCny - trackedEstimatedCny)
  const variancePct =
    trackedEstimatedCny > 0
      ? Math.round((netVarianceCny / trackedEstimatedCny) * 100)
      : 0

  const headline =
    items.length === 0
      ? '暂无预算项目'
      : trackedCount === 0
        ? '尚无实付记录，暂无法对比预估偏差'
        : netVarianceCny > 0
          ? `已录 ${trackedCount} 项实付 · 超出预估 ¥${netVarianceCny}（+${variancePct}%）`
          : netVarianceCny < 0
            ? `已录 ${trackedCount} 项实付 · 低于预估 ¥${Math.abs(netVarianceCny)}（${variancePct}%）`
            : `已录 ${trackedCount} 项实付 · 与预估完全一致`

  return {
    trackedCount,
    untrackedCount,
    trackedEstimatedCny,
    trackedActualCny,
    netVarianceCny,
    variancePct,
    overrunItems: overrunList.slice(0, 3),
    savedItems: savedList.slice(0, 3),
    headline,
  }
}

export function buildTravelBudgetV14Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV14Summary {
  const v13 = buildTravelBudgetV13Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const variance = analyzeBudgetVarianceV14(items)

  return {
    v13,
    variance,
  }
}

export interface RefundRiskItemBriefV15 {
  id: string
  name: string
  category: BudgetCategory
  amountCny: number
  paid: boolean
}

export interface RefundRiskCategoryItemV15 {
  category: BudgetCategory
  totalCny: number
  refundableCny: number
  nonRefundableCny: number
  nonRefundablePct: number
}

export interface BudgetRefundRiskV15 {
  totalActiveCny: number
  refundableCny: number
  nonRefundableCny: number
  refundablePct: number
  nonRefundablePct: number
  paidNonRefundableCny: number
  unpaidNonRefundableCny: number
  riskLevel: 'low' | 'medium' | 'high'
  topLockedItems: RefundRiskItemBriefV15[]
  byCategory: RefundRiskCategoryItemV15[]
  headline: string
}

export interface TravelBudgetV15Summary {
  v14: TravelBudgetV14Summary
  refundRisk: BudgetRefundRiskV15
}

export function analyzeRefundRiskV15(
  items: readonly BudgetItem[],
): BudgetRefundRiskV15 {
  let totalActiveCny = 0
  let refundableCny = 0
  let nonRefundableCny = 0
  let paidNonRefundableCny = 0
  let unpaidNonRefundableCny = 0

  const lockedItems: RefundRiskItemBriefV15[] = []
  const catMap = new Map<
    BudgetCategory,
    { totalCny: number; refundableCny: number; nonRefundableCny: number }
  >()

  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (amountCny <= 0) continue

    totalActiveCny = roundMoney(totalActiveCny + amountCny)
    const bucket = catMap.get(it.category) ?? {
      totalCny: 0,
      refundableCny: 0,
      nonRefundableCny: 0,
    }
    bucket.totalCny = roundMoney(bucket.totalCny + amountCny)

    if (it.refundable) {
      refundableCny = roundMoney(refundableCny + amountCny)
      bucket.refundableCny = roundMoney(bucket.refundableCny + amountCny)
    } else {
      nonRefundableCny = roundMoney(nonRefundableCny + amountCny)
      bucket.nonRefundableCny = roundMoney(bucket.nonRefundableCny + amountCny)
      if (it.paid) {
        paidNonRefundableCny = roundMoney(paidNonRefundableCny + amountCny)
      } else {
        unpaidNonRefundableCny = roundMoney(unpaidNonRefundableCny + amountCny)
      }
      lockedItems.push({
        id: it.id,
        name: it.name,
        category: it.category,
        amountCny,
        paid: Boolean(it.paid),
      })
    }

    catMap.set(it.category, bucket)
  }

  lockedItems.sort((a, b) => b.amountCny - a.amountCny)

  const refundablePct =
    totalActiveCny > 0 ? Math.round((refundableCny / totalActiveCny) * 100) : 0
  const nonRefundablePct =
    totalActiveCny > 0 ? Math.round((nonRefundableCny / totalActiveCny) * 100) : 0

  const riskLevel: 'low' | 'medium' | 'high' =
    totalActiveCny === 0 || nonRefundablePct < 40
      ? 'low'
      : nonRefundablePct < 70
        ? 'medium'
        : 'high'

  const byCategory: RefundRiskCategoryItemV15[] = []
  for (const cat of BUDGET_CATEGORIES) {
    const stat = catMap.get(cat)
    if (!stat || stat.totalCny <= 0) continue
    byCategory.push({
      category: cat,
      totalCny: stat.totalCny,
      refundableCny: stat.refundableCny,
      nonRefundableCny: stat.nonRefundableCny,
      nonRefundablePct: Math.round((stat.nonRefundableCny / stat.totalCny) * 100),
    })
  }

  const headline =
    totalActiveCny === 0
      ? '暂无有效预算项目'
      : nonRefundableCny === 0
        ? `全部 ¥${totalActiveCny} 均为可退改项目，行程灵活性高`
        : `不可退改 ¥${nonRefundableCny}（占比 ${nonRefundablePct}%），其中已支付锁定 ¥${paidNonRefundableCny}`

  return {
    totalActiveCny,
    refundableCny,
    nonRefundableCny,
    refundablePct,
    nonRefundablePct,
    paidNonRefundableCny,
    unpaidNonRefundableCny,
    riskLevel,
    topLockedItems: lockedItems.slice(0, 3),
    byCategory,
    headline,
  }
}

export function buildTravelBudgetV15Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV15Summary {
  const v14 = buildTravelBudgetV14Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const refundRisk = analyzeRefundRiskV15(items)

  return {
    v14,
    refundRisk,
  }
}

export interface PayerShareDetailV16 {
  payer: BudgetPayer
  name: string
  paidCny: number
  unpaidCny: number
  totalCny: number
  shareCny: number
  netBalanceCny: number
  itemCount: number
}

export interface SplitModeStatsV16 {
  aaCount: number
  aaCny: number
  payerOnlyCount: number
  payerOnlyCny: number
  customCount: number
  customCny: number
}

export interface PayerBreakdownV16 {
  tangwz: PayerShareDetailV16
  lixq: PayerShareDetailV16
  bySplitMode: SplitModeStatsV16
  totalActiveCny: number
  headline: string
}

export interface TravelBudgetV16Summary {
  v15: TravelBudgetV15Summary
  payerBreakdown: PayerBreakdownV16
}

export function analyzePayerBreakdownV16(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): PayerBreakdownV16 {
  const [name1, name2] = authorNames
  let tangwzPaidCny = 0
  let tangwzUnpaidCny = 0
  let tangwzShareCny = 0
  let tangwzItemCount = 0

  let lixqPaidCny = 0
  let lixqUnpaidCny = 0
  let lixqShareCny = 0
  let lixqItemCount = 0

  let aaCount = 0
  let aaCny = 0
  let payerOnlyCount = 0
  let payerOnlyCny = 0
  let customCount = 0
  let customCny = 0
  let totalActiveCny = 0

  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (amountCny <= 0) continue

    totalActiveCny = roundMoney(totalActiveCny + amountCny)
    const payer: BudgetPayer = it.payer === 'lixq' ? 'lixq' : 'tangwz'

    if (payer === 'tangwz') {
      tangwzItemCount += 1
      if (it.paid) tangwzPaidCny = roundMoney(tangwzPaidCny + amountCny)
      else tangwzUnpaidCny = roundMoney(tangwzUnpaidCny + amountCny)
    } else {
      lixqItemCount += 1
      if (it.paid) lixqPaidCny = roundMoney(lixqPaidCny + amountCny)
      else lixqUnpaidCny = roundMoney(lixqUnpaidCny + amountCny)
    }

    const mode: BudgetSplitMode =
      it.splitMode ?? (it.shared === false ? 'payer_only' : 'aa')

    if (mode === 'aa') {
      aaCount += 1
      aaCny = roundMoney(aaCny + amountCny)
      const half = amountCny / 2
      tangwzShareCny += half
      lixqShareCny += half
    } else if (mode === 'payer_only') {
      payerOnlyCount += 1
      payerOnlyCny = roundMoney(payerOnlyCny + amountCny)
      if (payer === 'tangwz') tangwzShareCny += amountCny
      else lixqShareCny += amountCny
    } else {
      customCount += 1
      customCny = roundMoney(customCny + amountCny)
      const ratio =
        typeof it.tangwzRatio === 'number' && Number.isFinite(it.tangwzRatio)
          ? Math.min(100, Math.max(0, it.tangwzRatio))
          : 50
      const tPart = (amountCny * ratio) / 100
      tangwzShareCny += tPart
      lixqShareCny += amountCny - tPart
    }
  }

  const tangwzTotalCny = roundMoney(tangwzPaidCny + tangwzUnpaidCny)
  const lixqTotalCny = roundMoney(lixqPaidCny + lixqUnpaidCny)
  tangwzShareCny = roundMoney(tangwzShareCny)
  lixqShareCny = roundMoney(lixqShareCny)

  const tangwzNetBalanceCny = roundMoney(tangwzTotalCny - tangwzShareCny)
  const lixqNetBalanceCny = roundMoney(lixqTotalCny - lixqShareCny)

  const headline =
    totalActiveCny === 0
      ? '暂无有效分摊项目'
      : Math.abs(tangwzNetBalanceCny) < 0.01
        ? `总计 ¥${totalActiveCny}，${name1} 与 ${name2} 各自承担均衡`
        : tangwzNetBalanceCny > 0
          ? `总计 ¥${totalActiveCny}，${name1} 垫付较多（净多付 ¥${tangwzNetBalanceCny}）`
          : `总计 ¥${totalActiveCny}，${name2} 垫付较多（净多付 ¥${Math.abs(tangwzNetBalanceCny)}）`

  return {
    tangwz: {
      payer: 'tangwz',
      name: name1,
      paidCny: tangwzPaidCny,
      unpaidCny: tangwzUnpaidCny,
      totalCny: tangwzTotalCny,
      shareCny: tangwzShareCny,
      netBalanceCny: tangwzNetBalanceCny,
      itemCount: tangwzItemCount,
    },
    lixq: {
      payer: 'lixq',
      name: name2,
      paidCny: lixqPaidCny,
      unpaidCny: lixqUnpaidCny,
      totalCny: lixqTotalCny,
      shareCny: lixqShareCny,
      netBalanceCny: lixqNetBalanceCny,
      itemCount: lixqItemCount,
    },
    bySplitMode: {
      aaCount,
      aaCny,
      payerOnlyCount,
      payerOnlyCny,
      customCount,
      customCny,
    },
    totalActiveCny,
    headline,
  }
}

export function buildTravelBudgetV16Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV16Summary {
  const v15 = buildTravelBudgetV15Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const payerBreakdown = analyzePayerBreakdownV16(items, authorNames)

  return {
    v15,
    payerBreakdown,
  }
}

export type BurnAlertLevelV17 = 'safe' | 'caution' | 'warning' | 'over'

export interface DailyBurnForecastV17 {
  targetBudgetCny: number
  totalActiveCny: number
  paidCny: number
  unpaidCny: number
  remainingBudgetCny: number
  tripDays: number
  elapsedDays: number
  remainingDays: number
  plannedDailyCny: number
  actualDailyBurnCny: number
  safeRemainingDailyCny: number
  projectedTotalCny: number
  projectedVarianceCny: number
  utilizationPct: number
  alertLevel: BurnAlertLevelV17
  headline: string
}

export interface TravelBudgetV17Summary {
  v16: TravelBudgetV16Summary
  burnForecast: DailyBurnForecastV17
}

export function analyzeDailyBurnForecastV17(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
): DailyBurnForecastV17 {
  const safeTarget =
    typeof targetBudget === 'number' && Number.isFinite(targetBudget) && targetBudget > 0
      ? roundMoney(targetBudget)
      : 0
  const safeTripDays =
    typeof tripDays === 'number' && Number.isFinite(tripDays) && tripDays >= 1
      ? Math.floor(tripDays)
      : 1
  const safeElapsedDays =
    typeof elapsedDays === 'number' && Number.isFinite(elapsedDays) && elapsedDays > 0
      ? Math.min(safeTripDays, Math.floor(elapsedDays))
      : 0
  const remainingDays = Math.max(0, safeTripDays - safeElapsedDays)

  let paidCny = 0
  let unpaidCny = 0
  for (const it of items) {
    const amountCny = getItemActiveCny(it)
    if (amountCny <= 0) continue
    if (it.paid) paidCny = roundMoney(paidCny + amountCny)
    else unpaidCny = roundMoney(unpaidCny + amountCny)
  }

  const totalActiveCny = roundMoney(paidCny + unpaidCny)
  const remainingBudgetCny = roundMoney(safeTarget - totalActiveCny)
  const plannedDailyCny = roundMoney(safeTarget / safeTripDays)
  const actualDailyBurnCny =
    safeElapsedDays > 0 ? roundMoney(paidCny / safeElapsedDays) : 0
  const safeRemainingDailyCny =
    remainingDays > 0 ? roundMoney(Math.max(0, remainingBudgetCny) / remainingDays) : 0
  const projectedTotalCny =
    safeElapsedDays > 0
      ? roundMoney(Math.max(totalActiveCny, actualDailyBurnCny * safeTripDays))
      : totalActiveCny
  const projectedVarianceCny = roundMoney(safeTarget - projectedTotalCny)
  const utilizationPct =
    safeTarget > 0 ? roundMoney((totalActiveCny / safeTarget) * 100) : 0

  let alertLevel: BurnAlertLevelV17 = 'safe'
  if (safeTarget > 0) {
    if (totalActiveCny > safeTarget) {
      alertLevel = 'over'
    } else if (utilizationPct >= 90 || projectedTotalCny > safeTarget) {
      alertLevel = 'warning'
    } else if (utilizationPct >= 75) {
      alertLevel = 'caution'
    }
  }

  const headline =
    totalActiveCny === 0
      ? '暂无有效支出，日均消耗待统计'
      : alertLevel === 'over'
        ? `已超支 ¥${Math.abs(remainingBudgetCny)}，总预算使用率 ${utilizationPct}%`
        : alertLevel === 'warning'
          ? `预算预警（使用率 ${utilizationPct}%），预计总支出 ¥${projectedTotalCny}`
          : alertLevel === 'caution'
            ? `预算使用率 ${utilizationPct}%，剩余每日可用 ¥${safeRemainingDailyCny}`
            : `预算健康（使用率 ${utilizationPct}%），日均已花 ¥${actualDailyBurnCny}`

  return {
    targetBudgetCny: safeTarget,
    totalActiveCny,
    paidCny,
    unpaidCny,
    remainingBudgetCny,
    tripDays: safeTripDays,
    elapsedDays: safeElapsedDays,
    remainingDays,
    plannedDailyCny,
    actualDailyBurnCny,
    safeRemainingDailyCny,
    projectedTotalCny,
    projectedVarianceCny,
    utilizationPct,
    alertLevel,
    headline,
  }
}

export function buildTravelBudgetV17Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV17Summary {
  const v16 = buildTravelBudgetV16Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const burnForecast = analyzeDailyBurnForecastV17(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
  )

  return {
    v16,
    burnForecast,
  }
}

export type CategoryVarianceStatusV18 = 'ok' | 'near_cap' | 'over_cap' | 'no_cap'

export interface CategoryVarianceItemV18 {
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  activeCny: number
  varianceCny: number
  variancePct: number
  capCny: number | null
  capUtilizationPct: number
  status: CategoryVarianceStatusV18
  itemCount: number
}

export interface CategoryVarianceReportV18 {
  categories: CategoryVarianceItemV18[]
  totalEstimatedCny: number
  totalActualCny: number
  totalActiveCny: number
  overCapCategories: BudgetCategory[]
  nearCapCategories: BudgetCategory[]
  topSpendCategory: BudgetCategory | null
  headline: string
}

export interface TravelBudgetV18Summary {
  v17: TravelBudgetV17Summary
  categoryVariance: CategoryVarianceReportV18
}

function getItemRateToCnyV18(item: BudgetItem): number {
  if (typeof item.rateToCny === 'number' && Number.isFinite(item.rateToCny) && item.rateToCny > 0) {
    return item.rateToCny
  }
  const code = item.currency ?? 'CNY'
  const meta = BUDGET_CURRENCIES.find((c) => c.code === code)
  return meta ? meta.defaultRateToCny : 1
}

export function analyzeCategoryVarianceV18(
  items: readonly BudgetItem[],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
): CategoryVarianceReportV18 {
  const buckets = new Map<
    BudgetCategory,
    { estimatedCny: number; actualCny: number; activeCny: number; itemCount: number }
  >()

  for (const cat of BUDGET_CATEGORIES) {
    buckets.set(cat, { estimatedCny: 0, actualCny: 0, activeCny: 0, itemCount: 0 })
  }

  for (const it of items) {
    const bucket = buckets.get(it.category)
    if (!bucket) continue
    const rate = getItemRateToCnyV18(it)
    const est =
      typeof it.estimated === 'number' && Number.isFinite(it.estimated) && it.estimated > 0
        ? roundMoney(it.estimated * rate)
        : 0
    const act =
      typeof it.actual === 'number' && Number.isFinite(it.actual) && it.actual > 0
        ? roundMoney(it.actual * rate)
        : 0
    const active = getItemActiveCny(it)

    bucket.estimatedCny = roundMoney(bucket.estimatedCny + est)
    bucket.actualCny = roundMoney(bucket.actualCny + act)
    bucket.activeCny = roundMoney(bucket.activeCny + active)
    bucket.itemCount += 1
  }

  const categories: CategoryVarianceItemV18[] = []
  let totalEstimatedCny = 0
  let totalActualCny = 0
  let totalActiveCny = 0
  const overCapCategories: BudgetCategory[] = []
  const nearCapCategories: BudgetCategory[] = []

  for (const cat of BUDGET_CATEGORIES) {
    const bucket = buckets.get(cat)!
    const rawCap = categoryCaps?.[cat]
    const capCny =
      typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0
        ? roundMoney(rawCap)
        : null

    if (bucket.itemCount === 0 && capCny === null) continue

    totalEstimatedCny = roundMoney(totalEstimatedCny + bucket.estimatedCny)
    totalActualCny = roundMoney(totalActualCny + bucket.actualCny)
    totalActiveCny = roundMoney(totalActiveCny + bucket.activeCny)

    const varianceCny = roundMoney(bucket.activeCny - bucket.estimatedCny)
    const variancePct =
      bucket.estimatedCny > 0 ? roundMoney((varianceCny / bucket.estimatedCny) * 100) : 0
    const capUtilizationPct =
      capCny !== null && capCny > 0 ? roundMoney((bucket.activeCny / capCny) * 100) : 0

    let status: CategoryVarianceStatusV18 = 'no_cap'
    if (capCny !== null) {
      if (bucket.activeCny > capCny) {
        status = 'over_cap'
        overCapCategories.push(cat)
      } else if (capUtilizationPct >= 80) {
        status = 'near_cap'
        nearCapCategories.push(cat)
      } else {
        status = 'ok'
      }
    }

    categories.push({
      category: cat,
      estimatedCny: bucket.estimatedCny,
      actualCny: bucket.actualCny,
      activeCny: bucket.activeCny,
      varianceCny,
      variancePct,
      capCny,
      capUtilizationPct,
      status,
      itemCount: bucket.itemCount,
    })
  }

  categories.sort((a, b) => b.activeCny - a.activeCny)

  const topSpendCategory =
    categories.length > 0 && categories[0].activeCny > 0 ? categories[0].category : null

  const headline =
    categories.length === 0 || totalActiveCny === 0
      ? '暂无分类支出数据'
      : overCapCategories.length > 0
        ? `${overCapCategories.join('、')}超出分类上限`
        : nearCapCategories.length > 0
          ? `${nearCapCategories.join('、')}接近分类上限`
          : `各分类支出可控，最高占比为${topSpendCategory}`

  return {
    categories,
    totalEstimatedCny,
    totalActualCny,
    totalActiveCny,
    overCapCategories,
    nearCapCategories,
    topSpendCategory,
    headline,
  }
}

export function buildTravelBudgetV18Summary(
  items: readonly BudgetItem[],
  targetBudget: number,
  tripDays: number,
  elapsedDays = 0,
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  fxBufferPct = 5,
  peopleCount = 2,
): TravelBudgetV18Summary {
  const v17 = buildTravelBudgetV17Summary(
    items,
    targetBudget,
    tripDays,
    elapsedDays,
    authorNames,
    categoryCaps,
    fxBufferPct,
    peopleCount,
  )
  const categoryVariance = analyzeCategoryVarianceV18(items, categoryCaps)

  return {
    v17,
    categoryVariance,
  }
}

export interface BudgetSettlementPlan {
  tangwzPaidCny: number
  lixqPaidCny: number
  tangwzShareCny: number
  lixqShareCny: number
  totalCny: number
  netTransferCny: number
  debtor: BudgetPayer | null
  creditor: BudgetPayer | null
  summary: string
}

function resolveItemCny(item: BudgetItem): number {
  const raw = item.actual > 0 ? item.actual : item.estimated
  if (!Number.isFinite(raw) || raw <= 0) return 0
  const meta = BUDGET_CURRENCIES.find((c) => c.code === (item.currency ?? 'CNY'))
  const rate = item.rateToCny && item.rateToCny > 0 ? item.rateToCny : (meta?.defaultRateToCny ?? 1)
  return Math.round(raw * rate * 100) / 100
}

export function buildBudgetSettlementPlan(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
): BudgetSettlementPlan {
  let tangwzPaid = 0
  let lixqPaid = 0
  let tangwzShare = 0
  let lixqShare = 0

  for (const item of items) {
    const amountCny = resolveItemCny(item)
    if (amountCny <= 0) continue

    const payer: BudgetPayer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
    if (payer === 'tangwz') {
      tangwzPaid += amountCny
    } else {
      lixqPaid += amountCny
    }

    const mode: BudgetSplitMode = item.splitMode ?? (item.shared ? 'aa' : 'payer_only')
    if (mode === 'aa') {
      tangwzShare += amountCny / 2
      lixqShare += amountCny / 2
    } else if (mode === 'custom') {
      const ratio = Math.min(1, Math.max(0, Number(item.tangwzRatio ?? 0.5)))
      tangwzShare += amountCny * ratio
      lixqShare += amountCny * (1 - ratio)
    } else {
      if (payer === 'tangwz') {
        tangwzShare += amountCny
      } else {
        lixqShare += amountCny
      }
    }
  }

  const tangwzPaidCny = Math.round(tangwzPaid * 100) / 100
  const lixqPaidCny = Math.round(lixqPaid * 100) / 100
  const tangwzShareCny = Math.round(tangwzShare * 100) / 100
  const lixqShareCny = Math.round(lixqShare * 100) / 100
  const totalCny = Math.round((tangwzPaidCny + lixqPaidCny) * 100) / 100

  const tangwzNet = Math.round((tangwzPaidCny - tangwzShareCny) * 100) / 100
  if (Math.abs(tangwzNet) < 0.01) {
    return {
      tangwzPaidCny,
      lixqPaidCny,
      tangwzShareCny,
      lixqShareCny,
      totalCny,
      netTransferCny: 0,
      debtor: null,
      creditor: null,
      summary: '双方已结清，无需转账',
    }
  }

  const debtor: BudgetPayer = tangwzNet < 0 ? 'tangwz' : 'lixq'
  const creditor: BudgetPayer = tangwzNet < 0 ? 'lixq' : 'tangwz'
  const netTransferCny = Math.round(Math.abs(tangwzNet) * 100) / 100
  const debtorName = debtor === 'tangwz' ? authorNames[0] : authorNames[1]
  const creditorName = creditor === 'tangwz' ? authorNames[0] : authorNames[1]

  return {
    tangwzPaidCny,
    lixqPaidCny,
    tangwzShareCny,
    lixqShareCny,
    totalCny,
    netTransferCny,
    debtor,
    creditor,
    summary: `${debtorName} 应向 ${creditorName} 支付 ¥${netTransferCny.toFixed(2)}`,
  }
}

export interface CategoryCapAlert {
  category: BudgetCategory
  activeCny: number
  capCny: number
  remainingCny: number
  utilizationPct: number
  level: 'ok' | 'warning' | 'exceeded'
  message: string
}

export function buildCategoryCapAlerts(
  items: readonly BudgetItem[],
  categoryCaps: Partial<Record<BudgetCategory, number>>,
  warnThresholdPct = 80,
): CategoryCapAlert[] {
  const alerts: CategoryCapAlert[] = []
  const threshold = Math.min(100, Math.max(1, Number(warnThresholdPct) || 80))

  for (const category of BUDGET_CATEGORIES) {
    const capRaw = categoryCaps[category]
    if (capRaw == null || !Number.isFinite(capRaw) || capRaw <= 0) continue
    const capCny = Math.round(capRaw * 100) / 100
    const activeCny = Math.round(
      items
        .filter((it) => it.category === category)
        .reduce((sum, it) => sum + resolveItemCny(it), 0) * 100,
    ) / 100
    const remainingCny = Math.round((capCny - activeCny) * 100) / 100
    const utilizationPct = Math.round((activeCny / capCny) * 1000) / 10

    let level: CategoryCapAlert['level'] = 'ok'
    let message = `${category}预算充足（已用 ${utilizationPct}%）`
    if (utilizationPct > 100) {
      level = 'exceeded'
      message = `${category}已超支 ¥${Math.abs(remainingCny).toFixed(2)}（${utilizationPct}%）`
    } else if (utilizationPct >= threshold) {
      level = 'warning'
      message = `${category}接近上限，剩余 ¥${remainingCny.toFixed(2)}（${utilizationPct}%）`
    }

    alerts.push({
      category,
      activeCny,
      capCny,
      remainingCny,
      utilizationPct,
      level,
      message,
    })
  }

  return alerts.sort((a, b) => b.utilizationPct - a.utilizationPct)
}

export interface NormalizedBudgetItemCny {
  estimatedCny: number
  actualCny: number
  activeCny: number
  rateUsed: number
}

export function normalizeBudgetItemToCny(
  item: BudgetItem,
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): NormalizedBudgetItemCny {
  const code = item.currency ?? 'CNY'
  const customRate = customRates?.[code]
  const rateUsed =
    item.rateToCny && Number.isFinite(item.rateToCny) && item.rateToCny > 0
      ? item.rateToCny
      : customRate && Number.isFinite(customRate) && customRate > 0
        ? customRate
        : getCurrencyMeta(code).defaultRateToCny

  const estimatedCny = convertToCny(item.estimated, code, rateUsed)
  const actualCny = convertToCny(item.actual, code, rateUsed)
  const activeCny = actualCny > 0 ? actualCny : estimatedCny

  return {
    estimatedCny,
    actualCny,
    activeCny,
    rateUsed: roundMoney(rateUsed),
  }
}

export interface BudgetVarianceSummary {
  totalEstimatedCny: number
  totalActualCny: number
  varianceCny: number
  variancePct: number
  status: 'under' | 'on_track' | 'over'
  topOverspendCategory: BudgetCategory | null
}

export function computeBudgetVarianceSummary(
  items: readonly BudgetItem[],
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): BudgetVarianceSummary {
  let totalEstimatedCny = 0
  let totalActualCny = 0
  const overspendByCategory = new Map<BudgetCategory, number>()

  for (const item of items) {
    const { estimatedCny, actualCny } = normalizeBudgetItemToCny(item, customRates)
    totalEstimatedCny += estimatedCny
    totalActualCny += actualCny
    if (actualCny > estimatedCny) {
      const diff = actualCny - estimatedCny
      overspendByCategory.set(item.category, (overspendByCategory.get(item.category) ?? 0) + diff)
    }
  }

  totalEstimatedCny = roundMoney(totalEstimatedCny)
  totalActualCny = roundMoney(totalActualCny)
  const varianceCny = roundMoney(totalActualCny - totalEstimatedCny)
  const variancePct =
    totalEstimatedCny > 0 ? Math.round((varianceCny / totalEstimatedCny) * 1000) / 10 : 0

  const status: BudgetVarianceSummary['status'] =
    varianceCny > 0.01 ? 'over' : varianceCny < -0.01 ? 'under' : 'on_track'

  let topOverspendCategory: BudgetCategory | null = null
  let maxOverspend = 0
  for (const [category, amount] of overspendByCategory.entries()) {
    if (amount > maxOverspend) {
      maxOverspend = amount
      topOverspendCategory = category
    }
  }

  return {
    totalEstimatedCny,
    totalActualCny,
    varianceCny,
    variancePct,
    status,
    topOverspendCategory,
  }
}

export interface CategoryVarianceForecastItem {
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  projectedCny: number
  capCny: number | null
  varianceCny: number
  risk: 'safe' | 'watch' | 'over'
}

export function forecastCategoryVariance(
  items: readonly BudgetItem[],
  targetBudget: number,
  categoryCaps?: Partial<Record<BudgetCategory, number>>,
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): CategoryVarianceForecastItem[] {
  const safeTarget = roundMoney(Math.max(0, Number(targetBudget) || 0))
  const results: CategoryVarianceForecastItem[] = []

  for (const category of BUDGET_CATEGORIES) {
    const catItems = items.filter((it) => it.category === category)
    if (catItems.length === 0) continue

    let estimatedCny = 0
    let actualCny = 0
    let projectedCny = 0

    for (const item of catItems) {
      const norm = normalizeBudgetItemToCny(item, customRates)
      estimatedCny += norm.estimatedCny
      actualCny += norm.actualCny
      projectedCny += norm.activeCny
    }

    estimatedCny = roundMoney(estimatedCny)
    actualCny = roundMoney(actualCny)
    projectedCny = roundMoney(projectedCny)

    const rawCap = categoryCaps?.[category]
    const capCny =
      typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0
        ? roundMoney(rawCap)
        : safeTarget > 0
          ? roundMoney(safeTarget * 0.4)
          : null

    const varianceCny = capCny !== null ? roundMoney(projectedCny - capCny) : roundMoney(projectedCny - estimatedCny)
    let risk: CategoryVarianceForecastItem['risk'] = 'safe'
    if (capCny !== null) {
      if (projectedCny > capCny) risk = 'over'
      else if (projectedCny >= capCny * 0.85) risk = 'watch'
    } else if (estimatedCny > 0 && projectedCny > estimatedCny * 1.1) {
      risk = 'over'
    }

    results.push({
      category,
      estimatedCny,
      actualCny,
      projectedCny,
      capCny,
      varianceCny,
      risk,
    })
  }

  return results.sort((a, b) => b.projectedCny - a.projectedCny)
}

export interface SplitSettlementTransfer {
  from: string
  to: string
  amountCny: number
}

export interface OptimizedSplitSettlement {
  totalCny: number
  paidByPerson: Record<string, number>
  shareByPerson: Record<string, number>
  transfers: SplitSettlementTransfer[]
  isBalanced: boolean
}

export function optimizeSplitSettlement(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): OptimizedSplitSettlement {
  const [name1, name2] = authorNames
  let paid1 = 0
  let paid2 = 0
  let share1 = 0
  let share2 = 0

  for (const item of items) {
    const amountCny = normalizeBudgetItemToCny(item, customRates).activeCny
    if (amountCny <= 0) continue

    const payer: BudgetPayer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
    if (payer === 'tangwz') paid1 += amountCny
    else paid2 += amountCny

    const mode: BudgetSplitMode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
    if (mode === 'aa') {
      share1 += amountCny / 2
      share2 += amountCny / 2
    } else if (mode === 'payer_only') {
      if (payer === 'tangwz') share1 += amountCny
      else share2 += amountCny
    } else {
      const ratio =
        typeof item.tangwzRatio === 'number' && Number.isFinite(item.tangwzRatio)
          ? Math.min(100, Math.max(0, item.tangwzRatio))
          : 50
      const part1 = (amountCny * ratio) / 100
      share1 += part1
      share2 += amountCny - part1
    }
  }

  paid1 = roundMoney(paid1)
  paid2 = roundMoney(paid2)
  share1 = roundMoney(share1)
  share2 = roundMoney(share2)
  const totalCny = roundMoney(paid1 + paid2)

  const net1 = roundMoney(paid1 - share1)
  const transferAmount = roundMoney(Math.abs(net1))
  const transfers: SplitSettlementTransfer[] = []
  if (transferAmount >= 0.01) {
    if (net1 > 0) {
      transfers.push({ from: name2, to: name1, amountCny: transferAmount })
    } else {
      transfers.push({ from: name1, to: name2, amountCny: transferAmount })
    }
  }

  return {
    totalCny,
    paidByPerson: { [name1]: paid1, [name2]: paid2 },
    shareByPerson: { [name1]: share1, [name2]: share2 },
    transfers,
    isBalanced: transfers.length === 0,
  }
}

export interface BudgetHealthAnomaly {
  type: 'daily_cap_exceeded' | 'spending_spike' | 'unpaid_high_value' | 'estimate_overrun'
  severity: 'high' | 'medium' | 'low'
  itemId?: string
  dayIndex?: number
  amountCny: number
  message: string
}

export interface DailyBudgetHealthRow {
  dayIndex: number
  label: string
  totalCny: number
  itemCount: number
  isOverDailyCap: boolean
  isSpike: boolean
}

export interface TravelerBudgetHealth {
  paidCny: number
  shareCny: number
  netCny: number
  itemCount: number
}

export interface TravelBudgetHealthReport {
  overallStatus: 'healthy' | 'caution' | 'critical'
  totalActiveCny: number
  targetBudgetCny: number
  utilizationPct: number
  dailyCapCny: number
  perDay: DailyBudgetHealthRow[]
  perTraveler: {
    tangwz: TravelerBudgetHealth
    lixq: TravelerBudgetHealth
  }
  anomalies: BudgetHealthAnomaly[]
}

export interface TravelBudgetHealthOptions {
  targetBudget?: number
  tripDays?: number
  dailyCapCny?: number
  spikeMultiplier?: number
  customRates?: Partial<Record<BudgetCurrencyCode, number>>
}

export function analyzeTravelBudgetHealth(
  items: readonly BudgetItem[],
  options: TravelBudgetHealthOptions = {},
): TravelBudgetHealthReport {
  const targetBudgetCny = roundMoney(Math.max(0, Number(options.targetBudget) || 0))
  const maxItemDay = items.reduce((max, it) => (it.dayIndex && it.dayIndex > max ? it.dayIndex : max), 0)
  const tripDays = Math.max(1, Math.min(30, Math.max(Math.floor(Number(options.tripDays) || 1), maxItemDay)))
  const dailyCapCny =
    typeof options.dailyCapCny === 'number' && Number.isFinite(options.dailyCapCny) && options.dailyCapCny > 0
      ? roundMoney(options.dailyCapCny)
      : targetBudgetCny > 0
        ? roundMoney(targetBudgetCny / tripDays)
        : 0
  const spikeMultiplier =
    typeof options.spikeMultiplier === 'number' && Number.isFinite(options.spikeMultiplier) && options.spikeMultiplier > 1
      ? options.spikeMultiplier
      : 2.5

  const normalized = items.map((it) => ({
    item: it,
    norm: normalizeBudgetItemToCny(it, options.customRates),
  }))

  const activeEntries = normalized.filter((e) => e.norm.activeCny > 0)
  const totalActiveCny = roundMoney(activeEntries.reduce((sum, e) => sum + e.norm.activeCny, 0))
  const utilizationPct = targetBudgetCny > 0 ? roundMoney((totalActiveCny / targetBudgetCny) * 100) : 0
  const avgItemCny = activeEntries.length > 0 ? totalActiveCny / activeEntries.length : 0

  const tangwzHealth: TravelerBudgetHealth = { paidCny: 0, shareCny: 0, netCny: 0, itemCount: 0 }
  const lixqHealth: TravelerBudgetHealth = { paidCny: 0, shareCny: 0, netCny: 0, itemCount: 0 }

  for (const { item, norm } of activeEntries) {
    const amount = norm.activeCny
    const payer: BudgetPayer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
    if (payer === 'tangwz') {
      tangwzHealth.paidCny += amount
      tangwzHealth.itemCount += 1
    } else {
      lixqHealth.paidCny += amount
      lixqHealth.itemCount += 1
    }

    const mode: BudgetSplitMode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
    if (mode === 'aa') {
      tangwzHealth.shareCny += amount / 2
      lixqHealth.shareCny += amount / 2
    } else if (mode === 'payer_only') {
      if (payer === 'tangwz') tangwzHealth.shareCny += amount
      else lixqHealth.shareCny += amount
    } else {
      const ratio =
        typeof item.tangwzRatio === 'number' && Number.isFinite(item.tangwzRatio)
          ? Math.min(100, Math.max(0, item.tangwzRatio))
          : 50
      const tPart = (amount * ratio) / 100
      tangwzHealth.shareCny += tPart
      lixqHealth.shareCny += amount - tPart
    }
  }

  tangwzHealth.paidCny = roundMoney(tangwzHealth.paidCny)
  tangwzHealth.shareCny = roundMoney(tangwzHealth.shareCny)
  tangwzHealth.netCny = roundMoney(tangwzHealth.paidCny - tangwzHealth.shareCny)
  lixqHealth.paidCny = roundMoney(lixqHealth.paidCny)
  lixqHealth.shareCny = roundMoney(lixqHealth.shareCny)
  lixqHealth.netCny = roundMoney(lixqHealth.paidCny - lixqHealth.shareCny)

  const anomalies: BudgetHealthAnomaly[] = []
  const perDay: DailyBudgetHealthRow[] = []

  for (let d = 1; d <= tripDays; d++) {
    const dayEntries = activeEntries.filter((e) => e.item.dayIndex === d)
    const dayTotal = roundMoney(dayEntries.reduce((sum, e) => sum + e.norm.activeCny, 0))
    const isOverDailyCap = dailyCapCny > 0 && dayTotal > dailyCapCny
    const isSpike = dailyCapCny > 0 && dayTotal >= dailyCapCny * 1.5

    if (isOverDailyCap) {
      anomalies.push({
        type: 'daily_cap_exceeded',
        severity: isSpike ? 'high' : 'medium',
        dayIndex: d,
        amountCny: roundMoney(dayTotal - dailyCapCny),
        message: `Day ${d} 支出 ¥${dayTotal.toFixed(2)} 超出日均上限 ¥${dailyCapCny.toFixed(2)}`,
      })
    }

    perDay.push({
      dayIndex: d,
      label: `Day ${d}`,
      totalCny: dayTotal,
      itemCount: dayEntries.length,
      isOverDailyCap,
      isSpike,
    })
  }

  const highValueUnpaidThreshold = targetBudgetCny > 0 ? Math.min(500, targetBudgetCny * 0.2) : 500
  for (const { item, norm } of activeEntries) {
    if (activeEntries.length >= 3 && avgItemCny > 0 && norm.activeCny >= avgItemCny * spikeMultiplier) {
      anomalies.push({
        type: 'spending_spike',
        severity: 'medium',
        itemId: item.id,
        dayIndex: item.dayIndex || undefined,
        amountCny: norm.activeCny,
        message: `「${item.name}」支出 ¥${norm.activeCny.toFixed(2)} 显著高于单笔均值 ¥${avgItemCny.toFixed(2)}`,
      })
    }
    if (!item.paid && norm.activeCny >= highValueUnpaidThreshold) {
      anomalies.push({
        type: 'unpaid_high_value',
        severity: 'low',
        itemId: item.id,
        dayIndex: item.dayIndex || undefined,
        amountCny: norm.activeCny,
        message: `「${item.name}」尚有 ¥${norm.activeCny.toFixed(2)} 待支付`,
      })
    }
    if (norm.estimatedCny > 0 && norm.actualCny > norm.estimatedCny * 1.3) {
      const overrun = roundMoney(norm.actualCny - norm.estimatedCny)
      anomalies.push({
        type: 'estimate_overrun',
        severity: overrun > norm.estimatedCny * 0.5 ? 'high' : 'medium',
        itemId: item.id,
        dayIndex: item.dayIndex || undefined,
        amountCny: overrun,
        message: `「${item.name}」实际支出较预估超支 ¥${overrun.toFixed(2)}`,
      })
    }
  }

  let overallStatus: TravelBudgetHealthReport['overallStatus'] = 'healthy'
  if (
    (targetBudgetCny > 0 && totalActiveCny > targetBudgetCny) ||
    anomalies.some((a) => a.severity === 'high')
  ) {
    overallStatus = 'critical'
  } else if (
    (targetBudgetCny > 0 && utilizationPct >= 85) ||
    anomalies.some((a) => a.severity === 'medium')
  ) {
    overallStatus = 'caution'
  }

  return {
    overallStatus,
    totalActiveCny,
    targetBudgetCny,
    utilizationPct,
    dailyCapCny,
    perDay,
    perTraveler: {
      tangwz: tangwzHealth,
      lixq: lixqHealth,
    },
    anomalies,
  }
}

export interface CurrencyReimbursementRow {
  currency: BudgetCurrencyCode
  symbol: string
  rateUsed: number
  totalOriginal: number
  totalCny: number
  paidByPerson: Record<string, number>
  shareByPerson: Record<string, number>
  netTransferOriginal: number
  netTransferCny: number
  from: string | null
  to: string | null
}

export interface MultiCurrencyReimbursementResult {
  byCurrency: CurrencyReimbursementRow[]
  totalCnySettlement: OptimizedSplitSettlement
}

export function computeMultiCurrencyReimbursement(
  items: readonly BudgetItem[],
  authorNames: [string, string] = ['Tangwz', 'Lixq'],
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): MultiCurrencyReimbursementResult {
  const [name1, name2] = authorNames
  const grouped = new Map<BudgetCurrencyCode, BudgetItem[]>()

  for (const item of items) {
    const code: BudgetCurrencyCode = item.currency && item.currency in CURRENCY_MAP ? item.currency : 'CNY'
    const list = grouped.get(code)
    if (list) list.push(item)
    else grouped.set(code, [item])
  }

  const byCurrency: CurrencyReimbursementRow[] = []
  for (const [currency, groupItems] of grouped.entries()) {
    const meta = getCurrencyMeta(currency)
    let rateUsed = meta.defaultRateToCny
    let totalOriginal = 0
    let paid1 = 0
    let paid2 = 0
    let share1 = 0
    let share2 = 0

    for (const item of groupItems) {
      const raw = item.actual > 0 ? item.actual : item.estimated
      if (!Number.isFinite(raw) || raw <= 0) continue
      const norm = normalizeBudgetItemToCny(item, customRates)
      rateUsed = norm.rateUsed
      totalOriginal += raw

      const payer: BudgetPayer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
      if (payer === 'tangwz') paid1 += raw
      else paid2 += raw

      const mode: BudgetSplitMode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
      if (mode === 'aa') {
        share1 += raw / 2
        share2 += raw / 2
      } else if (mode === 'payer_only') {
        if (payer === 'tangwz') share1 += raw
        else share2 += raw
      } else {
        const ratio =
          typeof item.tangwzRatio === 'number' && Number.isFinite(item.tangwzRatio)
            ? Math.min(100, Math.max(0, item.tangwzRatio))
            : 50
        const part1 = (raw * ratio) / 100
        share1 += part1
        share2 += raw - part1
      }
    }

    if (totalOriginal <= 0) continue

    totalOriginal = roundMoney(totalOriginal)
    paid1 = roundMoney(paid1)
    paid2 = roundMoney(paid2)
    share1 = roundMoney(share1)
    share2 = roundMoney(share2)
    const totalCny = roundMoney(totalOriginal * rateUsed)

    const net1 = roundMoney(paid1 - share1)
    const netTransferOriginal = roundMoney(Math.abs(net1))
    const netTransferCny = roundMoney(netTransferOriginal * rateUsed)
    let from: string | null = null
    let to: string | null = null
    if (netTransferOriginal >= 0.01) {
      if (net1 > 0) {
        from = name2
        to = name1
      } else {
        from = name1
        to = name2
      }
    }

    byCurrency.push({
      currency,
      symbol: meta.symbol,
      rateUsed,
      totalOriginal,
      totalCny,
      paidByPerson: { [name1]: paid1, [name2]: paid2 },
      shareByPerson: { [name1]: share1, [name2]: share2 },
      netTransferOriginal,
      netTransferCny,
      from,
      to,
    })
  }

  byCurrency.sort((a, b) => b.totalCny - a.totalCny)

  return {
    byCurrency,
    totalCnySettlement: optimizeSplitSettlement(items, authorNames, customRates),
  }
}

export interface ExchangeRateShockRow {
  currency: BudgetCurrencyCode
  symbol: string
  baselineCny: number
  shockedCny: number
  deltaCny: number
  itemCount: number
}

export interface ExchangeRateShockResult {
  shockPct: number
  baselineTotalCny: number
  shockedTotalCny: number
  deltaCny: number
  deltaPct: number
  byCurrency: ExchangeRateShockRow[]
}

export function simulateExchangeRateShock(
  items: readonly BudgetItem[],
  shockPct: number,
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): ExchangeRateShockResult {
  const safeShockPct = Number.isFinite(shockPct) ? Math.max(-99, shockPct) : 0
  const factor = 1 + safeShockPct / 100
  const grouped = new Map<BudgetCurrencyCode, { baselineCny: number; shockedCny: number; itemCount: number }>()

  let baselineTotalCny = 0
  let shockedTotalCny = 0

  for (const item of items) {
    const norm = normalizeBudgetItemToCny(item, customRates)
    if (norm.activeCny <= 0) continue

    const code: BudgetCurrencyCode = item.currency && item.currency in CURRENCY_MAP ? item.currency : 'CNY'
    const baseCny = norm.activeCny
    const shockedCny = code === 'CNY' ? baseCny : roundMoney(baseCny * factor)

    baselineTotalCny += baseCny
    shockedTotalCny += shockedCny

    const bucket = grouped.get(code)
    if (bucket) {
      bucket.baselineCny = roundMoney(bucket.baselineCny + baseCny)
      bucket.shockedCny = roundMoney(bucket.shockedCny + shockedCny)
      bucket.itemCount += 1
    } else {
      grouped.set(code, { baselineCny: baseCny, shockedCny, itemCount: 1 })
    }
  }

  baselineTotalCny = roundMoney(baselineTotalCny)
  shockedTotalCny = roundMoney(shockedTotalCny)
  const deltaCny = roundMoney(shockedTotalCny - baselineTotalCny)
  const deltaPct = baselineTotalCny > 0 ? roundMoney((deltaCny / baselineTotalCny) * 100) : 0

  const byCurrency: ExchangeRateShockRow[] = []
  for (const [currency, stat] of grouped.entries()) {
    const meta = getCurrencyMeta(currency)
    byCurrency.push({
      currency,
      symbol: meta.symbol,
      baselineCny: stat.baselineCny,
      shockedCny: stat.shockedCny,
      deltaCny: roundMoney(stat.shockedCny - stat.baselineCny),
      itemCount: stat.itemCount,
    })
  }

  byCurrency.sort((a, b) => Math.abs(b.deltaCny) - Math.abs(a.deltaCny))

  return {
    shockPct: safeShockPct,
    baselineTotalCny,
    shockedTotalCny,
    deltaCny,
    deltaPct,
    byCurrency,
  }
}

export interface CategorySplitCapAlert {
  category: BudgetCategory
  activeCny: number
  capCny: number
  remainingCny: number
  utilizationPct: number
  level: 'ok' | 'warning' | 'exceeded'
  tangwzShareCny: number
  lixqShareCny: number
  message: string
}

export interface BudgetSplitCapEvaluation {
  alerts: CategorySplitCapAlert[]
  exceededCount: number
  warningCount: number
  totalCapCny: number
  totalCappedSpendCny: number
}

export function evaluateBudgetSplitCaps(
  items: readonly BudgetItem[],
  categoryCaps: Partial<Record<BudgetCategory, number>>,
  warnThresholdPct = 80,
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): BudgetSplitCapEvaluation {
  const threshold = Math.min(100, Math.max(1, Number.isFinite(warnThresholdPct) ? warnThresholdPct : 80))
  const alerts: CategorySplitCapAlert[] = []
  let exceededCount = 0
  let warningCount = 0
  let totalCapCny = 0
  let totalCappedSpendCny = 0

  for (const category of BUDGET_CATEGORIES) {
    const rawCap = categoryCaps[category]
    if (typeof rawCap !== 'number' || !Number.isFinite(rawCap) || rawCap <= 0) continue

    const capCny = roundMoney(rawCap)
    let activeCny = 0
    let tangwzShareCny = 0
    let lixqShareCny = 0

    for (const item of items) {
      if (item.category !== category) continue
      const norm = normalizeBudgetItemToCny(item, customRates)
      if (norm.activeCny <= 0) continue
      activeCny += norm.activeCny

      const payer: BudgetPayer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
      const mode: BudgetSplitMode = item.splitMode ?? (item.shared === false ? 'payer_only' : 'aa')
      if (mode === 'aa') {
        tangwzShareCny += norm.activeCny / 2
        lixqShareCny += norm.activeCny / 2
      } else if (mode === 'payer_only') {
        if (payer === 'tangwz') tangwzShareCny += norm.activeCny
        else lixqShareCny += norm.activeCny
      } else {
        const ratio =
          typeof item.tangwzRatio === 'number' && Number.isFinite(item.tangwzRatio)
            ? Math.min(100, Math.max(0, item.tangwzRatio))
            : 50
        const tPart = (norm.activeCny * ratio) / 100
        tangwzShareCny += tPart
        lixqShareCny += norm.activeCny - tPart
      }
    }

    activeCny = roundMoney(activeCny)
    tangwzShareCny = roundMoney(tangwzShareCny)
    lixqShareCny = roundMoney(lixqShareCny)
    const remainingCny = roundMoney(capCny - activeCny)
    const utilizationPct = Math.round((activeCny / capCny) * 1000) / 10

    let level: 'ok' | 'warning' | 'exceeded' = 'ok'
    let message = `${category}预算充足（已用 ${utilizationPct}%）`
    if (utilizationPct > 100) {
      level = 'exceeded'
      exceededCount += 1
      message = `${category}已超支 ¥${Math.abs(remainingCny).toFixed(2)}（${utilizationPct}%）`
    } else if (utilizationPct >= threshold) {
      level = 'warning'
      warningCount += 1
      message = `${category}接近上限，剩余 ¥${remainingCny.toFixed(2)}（${utilizationPct}%）`
    }

    totalCapCny = roundMoney(totalCapCny + capCny)
    totalCappedSpendCny = roundMoney(totalCappedSpendCny + activeCny)

    alerts.push({
      category,
      activeCny,
      capCny,
      remainingCny,
      utilizationPct,
      level,
      tangwzShareCny,
      lixqShareCny,
      message,
    })
  }

  alerts.sort((a, b) => b.utilizationPct - a.utilizationPct)

  return {
    alerts,
    exceededCount,
    warningCount,
    totalCapCny,
    totalCappedSpendCny,
  }
}

export type BudgetRunwayStatus = 'on_track' | 'tight' | 'overrun'

export interface BudgetBurnRunwayResult {
  spentCny: number
  totalBudgetCny: number
  remainingBudgetCny: number
  elapsedDays: number
  totalTripDays: number
  remainingDays: number
  dailyBurnRateCny: number
  projectedTotalCny: number
  runwayDays: number
  status: BudgetRunwayStatus
  summary: string
}

export function computeBudgetBurnRunway(
  items: readonly BudgetItem[],
  totalBudgetCny: number,
  elapsedDays: number,
  totalTripDays: number,
  customRates?: Partial<Record<string, number>>,
): BudgetBurnRunwayResult {
  const safeBudget = Number.isFinite(totalBudgetCny) && totalBudgetCny > 0 ? roundMoney(totalBudgetCny) : 0
  const safeElapsed = Number.isFinite(elapsedDays) && elapsedDays > 0 ? Math.floor(elapsedDays) : 0
  const safeTotalDays = Number.isFinite(totalTripDays) && totalTripDays > 0 ? Math.floor(totalTripDays) : 0
  const remainingDays = Math.max(0, safeTotalDays - safeElapsed)

  let spentRaw = 0
  for (const item of items) {
    const norm = normalizeBudgetItemToCny(item, customRates)
    if (norm.activeCny > 0) spentRaw += norm.activeCny
  }
  const spentCny = roundMoney(spentRaw)
  const remainingBudgetCny = roundMoney(safeBudget - spentCny)
  const dailyBurnRateCny = safeElapsed > 0 ? roundMoney(spentCny / safeElapsed) : 0
  const projectedTotalCny = roundMoney(spentCny + dailyBurnRateCny * remainingDays)
  const runwayDays =
    dailyBurnRateCny > 0
      ? roundMoney(Math.max(0, remainingBudgetCny) / dailyBurnRateCny)
      : remainingDays

  let status: BudgetRunwayStatus = 'on_track'
  if (remainingBudgetCny < 0 || (safeBudget > 0 && projectedTotalCny > safeBudget * 1.05)) {
    status = 'overrun'
  } else if (safeBudget > 0 && projectedTotalCny > safeBudget * 0.9) {
    status = 'tight'
  }

  let summary: string
  if (status === 'overrun') {
    summary = `按日均 ¥${dailyBurnRateCny.toFixed(2)} 消耗，预计总支出 ¥${projectedTotalCny.toFixed(2)}，将超出总预算`
  } else if (status === 'tight') {
    summary = `日均支出 ¥${dailyBurnRateCny.toFixed(2)}，剩余预算可支撑约 ${runwayDays} 天，接近上限`
  } else {
    summary = `日均支出 ¥${dailyBurnRateCny.toFixed(2)}，预计总支出 ¥${projectedTotalCny.toFixed(2)}，预算节奏稳健`
  }

  return {
    spentCny,
    totalBudgetCny: safeBudget,
    remainingBudgetCny,
    elapsedDays: safeElapsed,
    totalTripDays: safeTotalDays,
    remainingDays,
    dailyBurnRateCny,
    projectedTotalCny,
    runwayDays,
    status,
    summary,
  }
}

export interface PerPersonDailyBurnRow {
  dayIndex: number
  totalCny: number
  perPersonCny: number
  itemCount: number
  isZeroSpendDay: boolean
}

export interface PerPersonDailyBurnResult {
  tripDays: number
  peopleCount: number
  totalActiveCny: number
  unassignedCny: number
  perPersonTotalCny: number
  perPersonDailyAvgCny: number
  zeroSpendDays: number
  days: PerPersonDailyBurnRow[]
}

export function computePerPersonDailyBurn(
  items: readonly BudgetItem[],
  tripDays: number,
  peopleCount = 2,
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): PerPersonDailyBurnResult {
  const safeDays = Number.isFinite(tripDays) && tripDays >= 1 ? Math.min(30, Math.floor(tripDays)) : 1
  const safePeople = Number.isFinite(peopleCount) && peopleCount >= 1 ? Math.floor(peopleCount) : 1

  const dayTotals = new Array<number>(safeDays).fill(0)
  const dayCounts = new Array<number>(safeDays).fill(0)
  let totalActiveCny = 0
  let unassignedCny = 0
  let perPersonTotalCny = 0

  for (const item of items) {
    const norm = normalizeBudgetItemToCny(item, customRates)
    if (norm.activeCny <= 0) continue
    totalActiveCny += norm.activeCny

    const isShared = item.splitMode ? item.splitMode !== 'payer_only' : item.shared !== false
    perPersonTotalCny += isShared ? norm.activeCny / safePeople : norm.activeCny

    const d = typeof item.dayIndex === 'number' && Number.isInteger(item.dayIndex) ? item.dayIndex : 0
    if (d >= 1 && d <= safeDays) {
      dayTotals[d - 1]! += norm.activeCny
      dayCounts[d - 1]! += 1
    } else {
      unassignedCny += norm.activeCny
    }
  }

  let zeroSpendDays = 0
  const days: PerPersonDailyBurnRow[] = dayTotals.map((rawTotal, idx) => {
    const totalCny = roundMoney(rawTotal)
    const perPersonCny = roundMoney(totalCny / safePeople)
    const itemCount = dayCounts[idx]!
    const isZeroSpendDay = totalCny === 0
    if (isZeroSpendDay) zeroSpendDays += 1
    return {
      dayIndex: idx + 1,
      totalCny,
      perPersonCny,
      itemCount,
      isZeroSpendDay,
    }
  })

  const roundedTotal = roundMoney(totalActiveCny)
  const roundedPerPerson = roundMoney(perPersonTotalCny)

  return {
    tripDays: safeDays,
    peopleCount: safePeople,
    totalActiveCny: roundedTotal,
    unassignedCny: roundMoney(unassignedCny),
    perPersonTotalCny: roundedPerPerson,
    perPersonDailyAvgCny: roundMoney(roundedPerPerson / safeDays),
    zeroSpendDays,
    days,
  }
}

export type CategoryVarianceDirection = 'over' | 'under' | 'on_budget' | 'unspent'

export interface CategoryVarianceDriftRow {
  category: BudgetCategory
  estimatedCny: number
  actualCny: number
  driftCny: number
  driftPct: number
  direction: CategoryVarianceDirection
  itemCount: number
}

export interface CategoryVarianceDriftResult {
  totalEstimatedCny: number
  totalActualCny: number
  totalDriftCny: number
  totalDriftPct: number
  highestOverrunCategory: BudgetCategory | null
  highestSavingsCategory: BudgetCategory | null
  categories: CategoryVarianceDriftRow[]
}

export function analyzeCategoryVarianceDrift(
  items: readonly BudgetItem[],
  customRates?: Partial<Record<BudgetCurrencyCode, number>>,
): CategoryVarianceDriftResult {
  const buckets = new Map<BudgetCategory, { est: number; act: number; count: number }>()
  for (const cat of BUDGET_CATEGORIES) {
    buckets.set(cat, { est: 0, act: 0, count: 0 })
  }

  for (const item of items) {
    const cat = BUDGET_CATEGORIES.includes(item.category) ? item.category : '其他'
    const norm = normalizeBudgetItemToCny(item, customRates)
    const bucket = buckets.get(cat)!
    bucket.est += norm.estimatedCny
    bucket.act += norm.actualCny
    bucket.count += 1
  }

  let totalEstimated = 0
  let totalActual = 0
  let highestOverrunCategory: BudgetCategory | null = null
  let maxOverrun = 0
  let highestSavingsCategory: BudgetCategory | null = null
  let maxSavings = 0

  const categories: CategoryVarianceDriftRow[] = []

  for (const cat of BUDGET_CATEGORIES) {
    const b = buckets.get(cat)!
    if (b.count === 0 && b.est === 0 && b.act === 0) continue

    const estimatedCny = roundMoney(b.est)
    const actualCny = roundMoney(b.act)
    totalEstimated += estimatedCny
    totalActual += actualCny

    const driftCny = roundMoney(actualCny - estimatedCny)
    const driftPct =
      estimatedCny > 0 ? roundMoney((driftCny / estimatedCny) * 100) : actualCny > 0 ? 100 : 0

    let direction: CategoryVarianceDirection = 'on_budget'
    if (actualCny === 0 && estimatedCny > 0) {
      direction = 'unspent'
    } else if (driftCny > 0.01) {
      direction = 'over'
      if (driftCny > maxOverrun) {
        maxOverrun = driftCny
        highestOverrunCategory = cat
      }
    } else if (driftCny < -0.01) {
      direction = 'under'
      const savings = Math.abs(driftCny)
      if (savings > maxSavings) {
        maxSavings = savings
        highestSavingsCategory = cat
      }
    }

    categories.push({
      category: cat,
      estimatedCny,
      actualCny,
      driftCny,
      driftPct,
      direction,
      itemCount: b.count,
    })
  }

  const totalEstRounded = roundMoney(totalEstimated)
  const totalActRounded = roundMoney(totalActual)
  const totalDriftCny = roundMoney(totalActRounded - totalEstRounded)
  const totalDriftPct =
    totalEstRounded > 0 ? roundMoney((totalDriftCny / totalEstRounded) * 100) : 0

  return {
    totalEstimatedCny: totalEstRounded,
    totalActualCny: totalActRounded,
    totalDriftCny,
    totalDriftPct,
    highestOverrunCategory,
    highestSavingsCategory,
    categories,
  }
}
