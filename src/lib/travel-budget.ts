export const BUDGET_CATEGORIES = ['交通', '住宿', '餐饮', '门票', '购物', '其他'] as const
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number]

export type BudgetCurrencyCode = 'CNY' | 'JPY' | 'USD' | 'HKD' | 'EUR' | 'THB'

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
