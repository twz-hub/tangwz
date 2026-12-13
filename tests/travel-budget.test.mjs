import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeTravelBudgetHealth,
  computeBudgetBurnRunway,
  computeBudgetVarianceSummary,
  computeMultiCurrencyReimbursement,
  evaluateBudgetSplitCaps,
  forecastCategoryVariance,
  normalizeBudgetItemToCny,
  optimizeSplitSettlement,
  simulateExchangeRateShock,
  computePerPersonDailyBurn,
  analyzeCategoryVarianceDrift,
} from '../src/lib/travel-budget.ts'

const CATEGORIES = ['交通', '住宿', '餐饮', '门票', '购物', '其他']

function storageKey(tripId) {
  return tripId != null ? `tangwz:travel-budget:${tripId}` : 'tangwz:travel-budget:draft'
}

function summarizeBudget(items, targetBudget, peopleCount) {
  const count = Math.max(1, Math.floor(peopleCount || 1))
  const totalEstimated = Math.round(items.reduce((s, it) => s + it.estimated, 0) * 100) / 100
  const totalActual = Math.round(items.reduce((s, it) => s + it.actual, 0) * 100) / 100
  const activeTotal = totalActual > 0 ? totalActual : totalEstimated
  const perPersonCost = Math.round(
    items.reduce((s, it) => {
      const base = it.actual > 0 ? it.actual : it.estimated
      return s + (it.shared ? base / count : base)
    }, 0) * 100,
  ) / 100
  const budgetDiff = Math.round((targetBudget - activeTotal) * 100) / 100
  const isOverBudget = targetBudget > 0 && budgetDiff < 0
  const breakdown = CATEGORIES.map((cat) => {
    const catItems = items.filter((it) => it.category === cat)
    const value = catItems.reduce((s, it) => s + (it.actual > 0 ? it.actual : it.estimated), 0)
    const pct = activeTotal > 0 ? Math.round((value / activeTotal) * 100) : 0
    return { category: cat, value: Math.round(value * 100) / 100, pct }
  })
  return { totalEstimated, totalActual, activeTotal, perPersonCost, budgetDiff, isOverBudget, breakdown }
}

test('storageKey uses tripId or draft', () => {
  assert.equal(storageKey(42), 'tangwz:travel-budget:42')
  assert.equal(storageKey(null), 'tangwz:travel-budget:draft')
  assert.equal(storageKey(undefined), 'tangwz:travel-budget:draft')
})

test('summarizeBudget computes AA per-person, category breakdown, and over-budget', () => {
  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 600, actual: 600, shared: true },
    { id: '2', name: '民宿', category: '住宿', estimated: 1000, actual: 1200, shared: true },
    { id: '3', name: '纪念品', category: '购物', estimated: 200, actual: 300, shared: false },
  ]
  const res = summarizeBudget(items, 2000, 2)
  assert.equal(res.totalEstimated, 1800)
  assert.equal(res.totalActual, 2100)
  assert.equal(res.perPersonCost, 1200) // (600/2) + (1200/2) + 300
  assert.equal(res.budgetDiff, -100)
  assert.equal(res.isOverBudget, true)
  assert.equal(res.breakdown.find((b) => b.category === '住宿')?.pct, 57)
})

const CURRENCY_RATES = { CNY: 1, JPY: 0.048, USD: 7.2, HKD: 0.92, EUR: 7.8, THB: 0.21 }

function resolveItemCny(item) {
  const raw = item.actual > 0 ? item.actual : item.estimated
  if (!Number.isFinite(raw) || raw <= 0) return 0
  const rate = item.rateToCny && item.rateToCny > 0 ? item.rateToCny : (CURRENCY_RATES[item.currency ?? 'CNY'] ?? 1)
  return Math.round(raw * rate * 100) / 100
}

function buildBudgetSettlementPlan(items, authorNames = ['Tangwz', 'Lixq']) {
  let tangwzPaid = 0
  let lixqPaid = 0
  let tangwzShare = 0
  let lixqShare = 0

  for (const item of items) {
    const amountCny = resolveItemCny(item)
    if (amountCny <= 0) continue
    const payer = item.payer === 'lixq' ? 'lixq' : 'tangwz'
    if (payer === 'tangwz') tangwzPaid += amountCny
    else lixqPaid += amountCny

    const mode = item.splitMode ?? (item.shared ? 'aa' : 'payer_only')
    if (mode === 'aa') {
      tangwzShare += amountCny / 2
      lixqShare += amountCny / 2
    } else if (mode === 'custom') {
      const ratio = Math.min(1, Math.max(0, Number(item.tangwzRatio ?? 0.5)))
      tangwzShare += amountCny * ratio
      lixqShare += amountCny * (1 - ratio)
    } else {
      if (payer === 'tangwz') tangwzShare += amountCny
      else lixqShare += amountCny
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

  const debtor = tangwzNet < 0 ? 'tangwz' : 'lixq'
  const creditor = tangwzNet < 0 ? 'lixq' : 'tangwz'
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

function buildCategoryCapAlerts(items, categoryCaps, warnThresholdPct = 80) {
  const alerts = []
  const threshold = Math.min(100, Math.max(1, Number(warnThresholdPct) || 80))

  for (const category of CATEGORIES) {
    const capRaw = categoryCaps[category]
    if (capRaw == null || !Number.isFinite(capRaw) || capRaw <= 0) continue
    const capCny = Math.round(capRaw * 100) / 100
    const activeCny = Math.round(
      items.filter((it) => it.category === category).reduce((sum, it) => sum + resolveItemCny(it), 0) * 100,
    ) / 100
    const remainingCny = Math.round((capCny - activeCny) * 100) / 100
    const utilizationPct = Math.round((activeCny / capCny) * 1000) / 10

    let level = 'ok'
    let message = `${category}预算充足（已用 ${utilizationPct}%）`
    if (utilizationPct > 100) {
      level = 'exceeded'
      message = `${category}已超支 ¥${Math.abs(remainingCny).toFixed(2)}（${utilizationPct}%）`
    } else if (utilizationPct >= threshold) {
      level = 'warning'
      message = `${category}接近上限，剩余 ¥${remainingCny.toFixed(2)}（${utilizationPct}%）`
    }

    alerts.push({ category, activeCny, capCny, remainingCny, utilizationPct, level, message })
  }

  return alerts.sort((a, b) => b.utilizationPct - a.utilizationPct)
}

test('buildBudgetSettlementPlan computes AA, custom split, and net transfer', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1000, shared: true, payer: 'tangwz', splitMode: 'aa' },
    { id: '2', name: '酒店', category: '住宿', estimated: 600, actual: 600, shared: true, payer: 'lixq', splitMode: 'custom', tangwzRatio: 0.7 },
    { id: '3', name: '纪念品', category: '购物', estimated: 200, actual: 200, shared: false, payer: 'lixq', splitMode: 'payer_only' },
  ]
  const plan = buildBudgetSettlementPlan(items)
  assert.equal(plan.tangwzPaidCny, 1000)
  assert.equal(plan.lixqPaidCny, 800)
  assert.equal(plan.tangwzShareCny, 920) // 500 + 420
  assert.equal(plan.lixqShareCny, 880) // 500 + 180 + 200
  assert.equal(plan.debtor, 'lixq')
  assert.equal(plan.creditor, 'tangwz')
  assert.equal(plan.netTransferCny, 80)
  assert.equal(plan.summary, 'Lixq 应向 Tangwz 支付 ¥80.00')
})

test('buildCategoryCapAlerts flags exceeded, warning, and ok categories sorted by utilization', () => {
  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 500, actual: 650, shared: true },
    { id: '2', name: '晚餐', category: '餐饮', estimated: 400, actual: 420, shared: true },
    { id: '3', name: '门票', category: '门票', estimated: 200, actual: 100, shared: true },
  ]
  const alerts = buildCategoryCapAlerts(items, { 交通: 600, 餐饮: 500, 门票: 500 }, 80)
  assert.equal(alerts.length, 3)
  assert.equal(alerts[0].category, '交通')
  assert.equal(alerts[0].level, 'exceeded')
  assert.equal(alerts[0].remainingCny, -50)
  assert.equal(alerts[1].category, '餐饮')
  assert.equal(alerts[1].level, 'warning')
  assert.equal(alerts[2].category, '门票')
  assert.equal(alerts[2].level, 'ok')
})

test('normalizeBudgetItemToCny converts foreign currency with item or custom rates', () => {
  const jpyItem = { id: '10', name: '拉面', category: '餐饮', estimated: 2000, actual: 2500, shared: true, currency: 'JPY' }
  const normalized = normalizeBudgetItemToCny(jpyItem, { JPY: 0.05 })
  assert.equal(normalized.rateUsed, 0.05)
  assert.equal(normalized.estimatedCny, 100)
  assert.equal(normalized.actualCny, 125)
  assert.equal(normalized.activeCny, 125)

  const usdItem = { id: '11', name: '门票', category: '门票', estimated: 100, actual: 0, shared: true, currency: 'USD', rateToCny: 7.1 }
  const usdNormalized = normalizeBudgetItemToCny(usdItem, { USD: 7.5 })
  assert.equal(usdNormalized.rateUsed, 7.1)
  assert.equal(usdNormalized.activeCny, 710)
})

test('computeBudgetVarianceSummary reports overall variance and top overspend category', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1300, shared: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 800, actual: 750, shared: true },
    { id: '3', name: '晚餐', category: '餐饮', estimated: 200, actual: 300, shared: true },
  ]
  const summary = computeBudgetVarianceSummary(items)
  assert.equal(summary.totalEstimatedCny, 2000)
  assert.equal(summary.totalActualCny, 2350)
  assert.equal(summary.varianceCny, 350)
  assert.equal(summary.variancePct, 17.5)
  assert.equal(summary.status, 'over')
  assert.equal(summary.topOverspendCategory, '交通')
})

test('forecastCategoryVariance projects category spend, caps, and risk levels', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1200, shared: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 1000, actual: 900, shared: true },
    { id: '3', name: '门票', category: '门票', estimated: 300, actual: 0, shared: true },
  ]
  const forecast = forecastCategoryVariance(items, 3000, { 交通: 1000, 住宿: 1000, 门票: 1000 })
  assert.equal(forecast.length, 3)
  assert.equal(forecast[0].category, '交通')
  assert.equal(forecast[0].risk, 'over')
  assert.equal(forecast[0].varianceCny, 200)
  assert.equal(forecast[1].category, '住宿')
  assert.equal(forecast[1].risk, 'watch')
  assert.equal(forecast[2].category, '门票')
  assert.equal(forecast[2].risk, 'safe')
})

test('optimizeSplitSettlement computes minimal transfers across split modes and currencies', () => {
  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 400, actual: 400, shared: true, payer: 'tangwz', splitMode: 'aa' },
    { id: '2', name: '拉面', category: '餐饮', estimated: 2000, actual: 2000, shared: true, currency: 'JPY', payer: 'lixq', splitMode: 'custom', tangwzRatio: 60 },
    { id: '3', name: '纪念品', category: '购物', estimated: 50, actual: 50, shared: false, payer: 'lixq', splitMode: 'payer_only' },
  ]
  const result = optimizeSplitSettlement(items, ['Tangwz', 'Lixq'], { JPY: 0.05 })
  assert.equal(result.totalCny, 550)
  assert.equal(result.paidByPerson.Tangwz, 400)
  assert.equal(result.paidByPerson.Lixq, 150)
  assert.equal(result.shareByPerson.Tangwz, 260)
  assert.equal(result.shareByPerson.Lixq, 290)
  assert.equal(result.isBalanced, false)
  assert.deepEqual(result.transfers, [{ from: 'Lixq', to: 'Tangwz', amountCny: 140 }])

  const balanced = optimizeSplitSettlement([
    { id: '4', name: '咖啡', category: '餐饮', estimated: 100, actual: 100, shared: false, payer: 'tangwz', splitMode: 'payer_only' },
  ])
  assert.equal(balanced.isBalanced, true)
  assert.deepEqual(balanced.transfers, [])
})

test('analyzeTravelBudgetHealth detects daily cap, spending spike, unpaid high value, and estimate overrun', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 800, actual: 1400, shared: true, payer: 'tangwz', splitMode: 'aa', dayIndex: 1, paid: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 600, actual: 600, shared: true, payer: 'lixq', splitMode: 'aa', dayIndex: 1, paid: false },
    { id: '3', name: '早餐', category: '餐饮', estimated: 50, actual: 50, shared: true, payer: 'tangwz', splitMode: 'aa', dayIndex: 2, paid: true },
    { id: '4', name: '咖啡', category: '餐饮', estimated: 40, actual: 40, shared: true, payer: 'lixq', splitMode: 'aa', dayIndex: 2, paid: true },
  ]
  const report = analyzeTravelBudgetHealth(items, { targetBudget: 2000, tripDays: 2, spikeMultiplier: 2.5 })
  assert.equal(report.overallStatus, 'critical')
  assert.equal(report.totalActiveCny, 2090)
  assert.equal(report.dailyCapCny, 1000)
  assert.equal(report.perDay[0].isOverDailyCap, true)
  assert.equal(report.perDay[0].isSpike, true)
  assert.equal(report.perDay[1].isOverDailyCap, false)
  assert.equal(report.perTraveler.tangwz.paidCny, 1450)
  assert.equal(report.perTraveler.lixq.paidCny, 640)
  assert.equal(report.perTraveler.tangwz.netCny, 405)

  const anomalyTypes = new Set(report.anomalies.map((a) => a.type))
  assert.ok(anomalyTypes.has('daily_cap_exceeded'))
  assert.ok(anomalyTypes.has('spending_spike'))
  assert.ok(anomalyTypes.has('unpaid_high_value'))
  assert.ok(anomalyTypes.has('estimate_overrun'))
})

test('computeMultiCurrencyReimbursement groups by currency and computes CNY net settlement', () => {
  const items = [
    { id: '1', name: '拉面', category: '餐饮', estimated: 2000, actual: 2000, shared: true, currency: 'JPY', payer: 'tangwz', splitMode: 'aa' },
    { id: '2', name: '门票', category: '门票', estimated: 100, actual: 100, shared: true, currency: 'USD', payer: 'lixq', splitMode: 'custom', tangwzRatio: 60 },
    { id: '3', name: '高铁', category: '交通', estimated: 200, actual: 200, shared: true, currency: 'CNY', payer: 'tangwz', splitMode: 'aa' },
  ]
  const result = computeMultiCurrencyReimbursement(items, ['Tangwz', 'Lixq'], { JPY: 0.05, USD: 7 })
  assert.equal(result.byCurrency.length, 3)
  assert.equal(result.byCurrency[0].currency, 'USD')
  assert.equal(result.byCurrency[0].totalOriginal, 100)
  assert.equal(result.byCurrency[0].totalCny, 700)
  assert.equal(result.byCurrency[0].from, 'Tangwz')
  assert.equal(result.byCurrency[0].to, 'Lixq')
  assert.equal(result.byCurrency[0].netTransferOriginal, 60)
  assert.equal(result.totalCnySettlement.totalCny, 1000)
  assert.deepEqual(result.totalCnySettlement.transfers, [{ from: 'Tangwz', to: 'Lixq', amountCny: 270 }])
})

test('simulateExchangeRateShock scales foreign currencies and leaves CNY unchanged', () => {
  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 500, actual: 500, shared: true, currency: 'CNY' },
    { id: '2', name: '拉面', category: '餐饮', estimated: 2000, actual: 2000, shared: true, currency: 'JPY' },
    { id: '3', name: '门票', category: '门票', estimated: 100, actual: 100, shared: true, currency: 'USD' },
  ]
  const shock = simulateExchangeRateShock(items, 10, { JPY: 0.05, USD: 7 })
  // Baseline: 500 (CNY) + 100 (JPY) + 700 (USD) = 1300
  // Shocked (+10% FX): 500 + 110 + 770 = 1380 (+80)
  assert.equal(shock.baselineTotalCny, 1300)
  assert.equal(shock.shockedTotalCny, 1380)
  assert.equal(shock.deltaCny, 80)
  assert.equal(shock.deltaPct, 6.15)
  assert.equal(shock.byCurrency[0].currency, 'USD')
  assert.equal(shock.byCurrency[0].deltaCny, 70)
  const cnyRow = shock.byCurrency.find((r) => r.currency === 'CNY')
  assert.equal(cnyRow.deltaCny, 0)
})

test('evaluateBudgetSplitCaps computes category cap levels and per-traveler shares', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1200, shared: true, payer: 'tangwz', splitMode: 'aa' },
    { id: '2', name: '酒店', category: '住宿', estimated: 800, actual: 850, shared: true, payer: 'lixq', splitMode: 'custom', tangwzRatio: 60 },
    { id: '3', name: '门票', category: '门票', estimated: 100, actual: 100, shared: false, payer: 'lixq', splitMode: 'payer_only' },
  ]
  const evalResult = evaluateBudgetSplitCaps(items, { 交通: 1000, 住宿: 1000, 门票: 500 }, 80)
  assert.equal(evalResult.exceededCount, 1)
  assert.equal(evalResult.warningCount, 1)
  assert.equal(evalResult.totalCapCny, 2500)
  assert.equal(evalResult.totalCappedSpendCny, 2150)

  assert.equal(evalResult.alerts[0].category, '交通')
  assert.equal(evalResult.alerts[0].level, 'exceeded')
  assert.equal(evalResult.alerts[0].tangwzShareCny, 600)
  assert.equal(evalResult.alerts[0].lixqShareCny, 600)

  assert.equal(evalResult.alerts[1].category, '住宿')
  assert.equal(evalResult.alerts[1].level, 'warning')
  assert.equal(evalResult.alerts[1].tangwzShareCny, 510)
  assert.equal(evalResult.alerts[1].lixqShareCny, 340)

  assert.equal(evalResult.alerts[2].category, '门票')
  assert.equal(evalResult.alerts[2].level, 'ok')
  assert.equal(evalResult.alerts[2].tangwzShareCny, 0)
  assert.equal(evalResult.alerts[2].lixqShareCny, 100)
})

test('computeBudgetBurnRunway projects daily burn rate, runway days, and status', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1000, shared: true },
    { id: '2', name: '餐饮', category: '餐饮', estimated: 500, actual: 500, shared: true },
  ]
  // 1500 spent in 3 days => 500/day; 5 total days => 2 remaining days => projected 2500
  const onTrack = computeBudgetBurnRunway(items, 3000, 3, 5)
  assert.equal(onTrack.spentCny, 1500)
  assert.equal(onTrack.dailyBurnRateCny, 500)
  assert.equal(onTrack.remainingDays, 2)
  assert.equal(onTrack.projectedTotalCny, 2500)
  assert.equal(onTrack.runwayDays, 3)
  assert.equal(onTrack.status, 'on_track')

  // Tight: budget 2600, projected 2500 > 2600 * 0.9 (2340)
  const tight = computeBudgetBurnRunway(items, 2600, 3, 5)
  assert.equal(tight.status, 'tight')

  // Overrun: budget 2000, projected 2500 > 2000 * 1.05
  const overrun = computeBudgetBurnRunway(items, 2000, 3, 5)
  assert.equal(overrun.status, 'overrun')
})

test('computePerPersonDailyBurn computes per-person daily averages, zero-spend days, and unassigned items', () => {
  const empty = computePerPersonDailyBurn([], 0, 0)
  assert.equal(empty.tripDays, 1)
  assert.equal(empty.peopleCount, 1)
  assert.equal(empty.totalActiveCny, 0)
  assert.equal(empty.zeroSpendDays, 1)

  const items = [
    { id: '1', name: '高铁', category: '交通', estimated: 400, actual: 400, shared: true, dayIndex: 0 },
    { id: '2', name: '晚餐', category: '餐饮', estimated: 200, actual: 200, shared: true, dayIndex: 1 },
    { id: '3', name: '伴手礼', category: '购物', estimated: 100, actual: 100, shared: false, splitMode: 'payer_only', dayIndex: 3 },
  ]
  const res = computePerPersonDailyBurn(items, 3, 2)
  assert.equal(res.totalActiveCny, 700)
  assert.equal(res.unassignedCny, 400)
  // Per-person: 400/2 + 200/2 + 100 = 400
  assert.equal(res.perPersonTotalCny, 400)
  assert.equal(res.perPersonDailyAvgCny, 133.33)
  assert.equal(res.zeroSpendDays, 1) // Day 2 has 0
  assert.equal(res.days[0].totalCny, 200)
  assert.equal(res.days[1].isZeroSpendDay, true)
  assert.equal(res.days[2].perPersonCny, 50)
})

test('analyzeCategoryVarianceDrift identifies overrun, savings, and unspent categories', () => {
  const items = [
    { id: '1', name: '机票', category: '交通', estimated: 1000, actual: 1300, shared: true },
    { id: '2', name: '酒店', category: '住宿', estimated: 800, actual: 600, shared: true },
    { id: '3', name: '门票', category: '门票', estimated: 300, actual: 0, shared: true },
  ]
  const drift = analyzeCategoryVarianceDrift(items)
  assert.equal(drift.totalEstimatedCny, 2100)
  assert.equal(drift.totalActualCny, 1900)
  assert.equal(drift.totalDriftCny, -200)
  assert.equal(drift.highestOverrunCategory, '交通')
  assert.equal(drift.highestSavingsCategory, '住宿')

  const ticketRow = drift.categories.find((c) => c.category === '门票')
  assert.equal(ticketRow.direction, 'unspent')
})
