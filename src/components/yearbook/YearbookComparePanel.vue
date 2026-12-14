<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV6,
  buildYearbookCompareV7,
  buildYearbookCompareV8,
  buildYearbookCompareV9,
  buildYearbookCompareV10,
  buildYearbookCompareV11,
  buildYearbookCompareV12,
  buildYearbookCompareV13,
  exportYearbookCompareJson,
  formatCompareDeltaBadge,
  formatYearbookCompareMarkdown,
  type YearbookCompareInputItem,
} from '@/lib/yearbook-compare'
import type { YearbookSource } from '@/lib/yearbook'

const props = defineProps<{
  items: YearbookCompareInputItem[]
  primaryYear: number
  compareYear: number
  availableYears: number[]
  diffOnly?: boolean
  authorName?: (author: string) => string
}>()

const emit = defineEmits<{
  'update:primaryYear': [year: number]
  'update:compareYear': [year: number]
  'update:diffOnly': [value: boolean]
}>()

const swapped = ref(false)
const onlyChangedSources = ref(Boolean(props.diffOnly))
function toggleDiffOnly() {
  onlyChangedSources.value = !onlyChangedSources.value
  emit('update:diffOnly', onlyChangedSources.value)
}
function handlePrimaryYearChange(event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  if (Number.isInteger(value)) {
    emit('update:primaryYear', value)
  }
}
const activeSubTab = ref<'overview' | 'seasonal' | 'synergy' | 'echoes'>('overview')
const copyFeedback = ref('')

const effectiveYearA = computed(() => (swapped.value ? props.compareYear : props.primaryYear))
const effectiveYearB = computed(() => (swapped.value ? props.primaryYear : props.compareYear))

const yearOptions = computed(() => {
  const set = new Set<number>(props.availableYears)
  set.add(props.primaryYear)
  set.add(props.compareYear)
  set.add(props.primaryYear - 1)
  return [...set].filter((y) => Number.isInteger(y) && y >= 1900 && y <= 2199).sort((a, b) => b - a)
})

const report = computed(() =>
  buildYearbookCompareReport(props.items, effectiveYearA.value, effectiveYearB.value),
)

const v6Summary = computed(() => buildYearbookCompareV6(report.value))
const v7Summary = computed(() => buildYearbookCompareV7(report.value))
const v8Summary = computed(() => buildYearbookCompareV8(report.value))
const v9Summary = computed(() => buildYearbookCompareV9(report.value))
const v10Summary = computed(() => buildYearbookCompareV10(report.value))
const v11Summary = computed(() => buildYearbookCompareV11(report.value))
const v12Summary = computed(() => buildYearbookCompareV12(report.value))
const v13Summary = computed(() => buildYearbookCompareV13(report.value))

const sourceKeys: readonly YearbookSource[] = ['diary', 'daily', 'album', 'moment']

const visibleSourceKeys = computed(() =>
  onlyChangedSources.value
    ? sourceKeys.filter((key) => report.value.bySource[key].delta !== 0)
    : sourceKeys,
)

const sideBySideRows = computed(() => {
  const rows = [
    ...sourceKeys.map((key) => {
      const entry = report.value.bySource[key]
      const delta = entry.a - entry.b
      return {
        key,
        label: entry.label,
        a: entry.a,
        b: entry.b,
        delta,
        deltaLabel: delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '持平',
        diffClass: delta > 0 ? 'is-diff-up' : delta < 0 ? 'is-diff-down' : '',
      }
    }),
    (() => {
      const a = report.value.entries.a
      const b = report.value.entries.b
      const delta = a - b
      return {
        key: 'total' as const,
        label: '总计',
        a,
        b,
        delta,
        deltaLabel: delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '持平',
        diffClass: delta > 0 ? 'is-diff-up' : delta < 0 ? 'is-diff-down' : '',
      }
    })(),
  ]
  return onlyChangedSources.value ? rows.filter((row) => row.delta !== 0) : rows
})

const shiftSpotlight = computed(() => {
  let biggestGain: { label: string; delta: number } | null = null
  let biggestDrop: { label: string; delta: number } | null = null
  let changedCount = 0

  for (const key of sourceKeys) {
    const entry = report.value.bySource[key]
    if (entry.delta !== 0) changedCount += 1
    if (entry.delta > 0 && (!biggestGain || entry.delta > biggestGain.delta)) {
      biggestGain = { label: entry.label, delta: entry.delta }
    }
    if (entry.delta < 0 && (!biggestDrop || entry.delta < biggestDrop.delta)) {
      biggestDrop = { label: entry.label, delta: entry.delta }
    }
  }

  return { biggestGain, biggestDrop, changedCount }
})

const maxSourceCount = computed(() => {
  let max = 1
  for (const key of sourceKeys) {
    const item = report.value.bySource[key]
    if (item.a > max) max = item.a
    if (item.b > max) max = item.b
  }
  return max
})
const yearDeltaStrip = computed(() => {
  const totalA = report.value.entries.a
  const totalB = report.value.entries.b
  const diff = totalA - totalB
  const diffLabel = diff > 0 ? `+${diff} 条` : `${diff} 条`
  const spot = shiftSpotlight.value
  const gainText = spot.biggestGain ? `${spot.biggestGain.label} (+${spot.biggestGain.delta})` : '无明显增长'
  return {
    diffLabel,
    gainText,
    changedCount: spot.changedCount,
  }
})

const selectedCompareMonth = ref<number | null>(null)

const monthlyComparison = computed(() => {
  const countsA = Array.from({ length: 12 }, () => 0)
  const countsB = Array.from({ length: 12 }, () => 0)
  for (const item of props.items) {
    const rawDate = String(item.date || '').slice(0, 10)
    const year = Number(rawDate.slice(0, 4))
    const month = Number(rawDate.slice(5, 7))
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue
    if (year === effectiveYearA.value) countsA[month - 1] += 1
    if (year === effectiveYearB.value) countsB[month - 1] += 1
  }
  const maxVal = Math.max(1, ...countsA, ...countsB)
  return Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    a: countsA[idx],
    b: countsB[idx],
    pctA: Math.round((countsA[idx] / maxVal) * 100),
    pctB: Math.round((countsB[idx] / maxVal) * 100),
  }))
})

function resolveAuthorLabel(author: string): string {
  if (props.authorName) return props.authorName(author)
  return author === 'tangwz' ? 'Tangwz' : author === 'lixq' ? 'Lixq' : author
}

function handleCompareYearChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if (Number.isInteger(value)) {
    swapped.value = false
    emit('update:compareYear', value)
  }
}

function toggleSwap(): void {
  swapped.value = !swapped.value
}

function resetPreviousYear(): void {
  swapped.value = false
  emit('update:compareYear', props.primaryYear - 1)
}

function barPercent(count: number, max: number): string {
  if (count <= 0 || max <= 0) return '0%'
  return `${Math.max(6, Math.round((count / max) * 100))}%`
}

async function copyCompareReport(): Promise<void> {
  const md = formatYearbookCompareMarkdown(report.value, {
    tangwz: resolveAuthorLabel('tangwz'),
    lixq: resolveAuthorLabel('lixq'),
  })
  try {
    await navigator.clipboard.writeText(md)
    copyFeedback.value = '已复制对比报告'
    setTimeout(() => {
      copyFeedback.value = ''
    }, 2200)
  } catch {
    copyFeedback.value = '复制失败'
  }
}

async function copyCompareJson(): Promise<void> {
  const json = exportYearbookCompareJson(report.value)
  try {
    await navigator.clipboard.writeText(json)
    copyFeedback.value = '已复制 JSON'
    setTimeout(() => {
      copyFeedback.value = ''
    }, 2200)
  } catch {
    copyFeedback.value = '复制失败'
  }
}
</script>

<template>
  <section class="yb-cmp-panel glass" aria-label="年度深度对比视图">
    <header class="yb-cmp-header">
      <div class="yb-cmp-title-group">
        <label class="yb-cmp-select-wrap">
          <span class="sr-only">选择基准年份</span>
          <select
            :value="primaryYear"
            class="yb-cmp-select"
            aria-label="选择基准年份"
            @change="handlePrimaryYearChange"
          >
            <option v-for="y in yearOptions" :key="y" :value="y">{{ y }} 年</option>
          </select>
        </label>
        <span class="yb-cmp-vs" aria-hidden="true">VS</span>
        <label class="yb-cmp-select-wrap">
          <span class="sr-only">选择对比年份</span>
          <select
            :value="compareYear"
            class="yb-cmp-select"
            aria-label="选择对比年份"
            @change="handleCompareYearChange"
          >
            <option v-for="y in yearOptions" :key="y" :value="y">{{ y }} 年</option>
          </select>
        </label>
        <button
          type="button"
          class="yb-cmp-filter-btn"
          :class="{ 'is-active': onlyChangedSources }"
          :aria-pressed="onlyChangedSources"
          @click="toggleDiffOnly"
        >
          仅看差异项
        </button>
        <span v-if="swapped" class="yb-cmp-swap-hint">（已对调视角：基准 {{ effectiveYearA }} vs {{ effectiveYearB }}）</span>
        <span class="yb-cmp-swap-hint">
          {{ report.entries.a }} vs {{ report.entries.b }} 条
        </span>
      </div>

      <div class="yb-cmp-actions">
        <button
          type="button"
          class="yb-cmp-btn"
          :aria-pressed="swapped"
          title="对调主副对比年份"
          @click="toggleSwap"
        >
          ⇄ 对调视角
        </button>
        <button
          type="button"
          class="yb-cmp-btn"
          :disabled="!swapped && compareYear === primaryYear - 1"
          @click="resetPreviousYear"
        >
          重置为上一年 ({{ primaryYear - 1 }})
        </button>
        <button
          type="button"
          class="yb-cmp-btn"
          @click="copyCompareJson"
        >
          导出 JSON
        </button>
        <button
          type="button"
          class="yb-cmp-btn is-accent"
          @click="copyCompareReport"
        >
          {{ copyFeedback || '复制年度对比报告' }}
        </button>
      </div>
    </header>

    <div class="yb-cmp-delta-strip" aria-label="双年亮点差值摘要">
      <span>净变化：<strong>{{ yearDeltaStrip.diffLabel }}</strong></span>
      <span>最大增幅：<strong>{{ yearDeltaStrip.gainText }}</strong></span>
      <span>变动分类：<strong>{{ yearDeltaStrip.changedCount }} 项</strong></span>
    </div>

    <div class="yb-cmp-monthly-strip" aria-label="双年月份活跃度对比">
      <div class="yb-cmp-monthly-head">
        <span>月份活跃度对比（{{ effectiveYearA }} vs {{ effectiveYearB }}）</span>
        <span v-if="selectedCompareMonth !== null" class="yb-cmp-monthly-detail">
          {{ selectedCompareMonth }}月：{{ monthlyComparison[selectedCompareMonth - 1]?.a ?? 0 }} vs {{ monthlyComparison[selectedCompareMonth - 1]?.b ?? 0 }} 条
        </span>
      </div>
      <div class="yb-cmp-monthly-bars">
        <button
          v-for="m in monthlyComparison"
          :key="m.month"
          type="button"
          class="yb-cmp-month-btn"
          :class="{ active: selectedCompareMonth === m.month }"
          :title="`${m.month}月：${effectiveYearA}年 ${m.a}条 / ${effectiveYearB}年 ${m.b}条`"
          @click="selectedCompareMonth = selectedCompareMonth === m.month ? null : m.month"
        >
          <span class="yb-cmp-month-label">{{ m.month }}月</span>
          <span class="yb-cmp-month-val">{{ m.a }}/{{ m.b }}</span>
        </button>
      </div>
    </div>

    <div class="yb-cmp-metrics" role="region" aria-label="核心指标双栏对比">
      <article class="yb-cmp-card">
        <div class="yb-cmp-card-top">
          <span class="yb-cmp-card-label">记录总数</span>
          <span
            class="yb-cmp-delta"
            :class="report.deltas.entries.trend"
            :title="report.deltas.entries.label"
          >
            {{ report.deltas.entries.badge }}
          </span>
        </div>
        <div class="yb-cmp-dual-val">
          <div class="yb-cmp-primary-val">
            <strong>{{ report.entries.a }}</strong>
            <small>{{ effectiveYearA }}年</small>
          </div>
          <span class="yb-cmp-divider">/</span>
          <div class="yb-cmp-secondary-val">
            <span>{{ report.entries.b }}</span>
            <small>{{ effectiveYearB }}年</small>
          </div>
        </div>
        <p class="yb-cmp-card-sub">{{ report.deltas.entries.label }}</p>
      </article>

      <article class="yb-cmp-card">
        <div class="yb-cmp-card-top">
          <span class="yb-cmp-card-label">珍藏照片</span>
          <span
            class="yb-cmp-delta"
            :class="report.deltas.photos.trend"
            :title="report.deltas.photos.label"
          >
            {{ report.deltas.photos.badge }}
          </span>
        </div>
        <div class="yb-cmp-dual-val">
          <div class="yb-cmp-primary-val">
            <strong>{{ report.photos.a }}</strong>
            <small>{{ effectiveYearA }}年</small>
          </div>
          <span class="yb-cmp-divider">/</span>
          <div class="yb-cmp-secondary-val">
            <span>{{ report.photos.b }}</span>
            <small>{{ effectiveYearB }}年</small>
          </div>
        </div>
        <p class="yb-cmp-card-sub">{{ report.deltas.photos.label }}</p>
      </article>

      <article class="yb-cmp-card">
        <div class="yb-cmp-card-top">
          <span class="yb-cmp-card-label">活跃月份</span>
          <span
            class="yb-cmp-delta"
            :class="report.deltas.activeMonths.trend"
            :title="report.deltas.activeMonths.label"
          >
            {{ report.deltas.activeMonths.badge }}
          </span>
        </div>
        <div class="yb-cmp-dual-val">
          <div class="yb-cmp-primary-val">
            <strong>{{ report.activeMonths.a }}</strong>
            <small>{{ effectiveYearA }}年</small>
          </div>
          <span class="yb-cmp-divider">/</span>
          <div class="yb-cmp-secondary-val">
            <span>{{ report.activeMonths.b }}</span>
            <small>{{ effectiveYearB }}年</small>
          </div>
        </div>
        <p class="yb-cmp-card-sub">{{ report.deltas.activeMonths.label }}</p>
      </article>

      <article class="yb-cmp-card">
        <div class="yb-cmp-card-top">
          <span class="yb-cmp-card-label">最忙碌月份</span>
          <span class="yb-cmp-delta same">峰值</span>
        </div>
        <div class="yb-cmp-dual-val">
          <div class="yb-cmp-primary-val">
            <strong>{{ report.busiestMonthA ? report.busiestMonthA.label : '—' }}</strong>
            <small>{{ report.busiestMonthA ? `${report.busiestMonthA.count} 条` : '暂无' }}</small>
          </div>
          <span class="yb-cmp-divider">/</span>
          <div class="yb-cmp-secondary-val">
            <span>{{ report.busiestMonthB ? report.busiestMonthB.label : '—' }}</span>
            <small>{{ report.busiestMonthB ? `${report.busiestMonthB.count} 条` : '暂无' }}</small>
          </div>
        </div>
        <p class="yb-cmp-card-sub">
          {{ resolveAuthorLabel('tangwz') }} {{ report.byAuthor.tangwz.a }}/{{ report.byAuthor.tangwz.b }} ·
          {{ resolveAuthorLabel('lixq') }} {{ report.byAuthor.lixq.a }}/{{ report.byAuthor.lixq.b }}
        </p>
      </article>
    </div>

    <div class="yb-cmp-spotlight" role="region" aria-label="关键变化焦点">
      <span class="yb-cmp-spotlight-label">变化焦点</span>
      <span
        v-if="shiftSpotlight.biggestGain"
        class="yb-cmp-spotlight-pill up"
      >
        最大增幅：{{ shiftSpotlight.biggestGain.label }} {{ formatCompareDeltaBadge(shiftSpotlight.biggestGain.delta) }}
      </span>
      <span
        v-if="shiftSpotlight.biggestDrop"
        class="yb-cmp-spotlight-pill down"
      >
        最大回落：{{ shiftSpotlight.biggestDrop.label }} {{ formatCompareDeltaBadge(shiftSpotlight.biggestDrop.delta) }}
      </span>
      <span
        v-if="!shiftSpotlight.biggestGain && !shiftSpotlight.biggestDrop"
        class="yb-cmp-spotlight-pill same"
      >
        各来源记录数与对比年份持平
      </span>
      <span class="yb-cmp-spotlight-count">
        有变化来源 {{ shiftSpotlight.changedCount }}/{{ sourceKeys.length }}
      </span>
    </div>

    <div class="yb-cmp-v5-strip" role="region" aria-label="节奏与里程碑摘要">
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">创作节奏</span>
        <strong class="yb-cmp-v5-v">{{ report.pace.paceVerdict }}</strong>
        <small>月均 {{ report.pace.avgEntriesPerActiveMonthA }} / {{ report.pace.avgEntriesPerActiveMonthB }} 条</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">图文密度</span>
        <strong class="yb-cmp-v5-v">{{ report.pace.avgPhotosPerEntryA }} 张/条</strong>
        <small>对比 {{ report.pace.avgPhotosPerEntryB }} 张/条 · 峰值占比 {{ report.pace.peakMonthShareA }}%</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">里程碑差值</span>
        <strong class="yb-cmp-v5-v">连更 {{ formatCompareDeltaBadge(report.milestoneDiff.longestStreakDelta) }} 月</strong>
        <small>
          同日回响 {{ report.milestoneDiff.echoesCount }} 组 · 新主题 {{ report.milestoneDiff.newTopicsCount }} 个
          <template v-if="report.milestoneDiff.topGrowthAxis">
            · 领跑 {{ report.milestoneDiff.topGrowthAxis.label }}({{ formatCompareDeltaBadge(report.milestoneDiff.topGrowthAxis.delta) }})
          </template>
        </small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">季度与均衡</span>
        <strong class="yb-cmp-v5-v">{{ v7Summary.quarterlyShift.bestQuarterA?.quarter || '—' }}</strong>
        <small>{{ v7Summary.v7Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">季节与主题</span>
        <strong class="yb-cmp-v5-v">{{ v8Summary.seasonalShift.peakSeasonA?.label || '—' }}</strong>
        <small>{{ v8Summary.v8Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">体裁与连更</span>
        <strong class="yb-cmp-v5-v">{{ v9Summary.sourceMixShift.dominantSourceA?.label || '—' }}</strong>
        <small>{{ v9Summary.v9Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">峰值与回响</span>
        <strong class="yb-cmp-v5-v">{{ v10Summary.peakComparison.peakMonthA?.label || '—' }}</strong>
        <small>{{ v10Summary.v10Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">趋势与快照</span>
        <strong class="yb-cmp-v5-v">{{
          v11Summary.trendHighlights.overallMomentum === 'empty'
            ? '—'
            : v11Summary.snapshot.entriesDeltaText
        }}</strong>
        <small>{{ v11Summary.v11Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">分类与里程碑</span>
        <strong class="yb-cmp-v5-v">{{
          v12Summary.categoryShift.dominantSourceA?.label || '—'
        }}</strong>
        <small>{{ v12Summary.v12Headline }}</small>
      </div>
      <div class="yb-cmp-v5-pill">
        <span class="yb-cmp-v5-k">协同与季节</span>
        <strong class="yb-cmp-v5-v">{{
          v13Summary.seasonalRhythm.peakSeasonA?.label || '—'
        }}</strong>
        <small>{{ v13Summary.v13Headline }}</small>
      </div>
    </div>

    <div class="yb-cmp-subtabs" role="tablist" aria-label="年度对比三期子视图">
      <button
        type="button"
        role="tab"
        class="yb-cmp-subtab"
        :class="{ active: activeSubTab === 'overview' }"
        :aria-selected="activeSubTab === 'overview'"
        @click="activeSubTab = 'overview'"
      >
        概览与月度
      </button>
      <button
        type="button"
        role="tab"
        class="yb-cmp-subtab"
        :class="{ active: activeSubTab === 'seasonal' }"
        :aria-selected="activeSubTab === 'seasonal'"
        @click="activeSubTab = 'seasonal'"
      >
        四季节律
      </button>
      <button
        type="button"
        role="tab"
        class="yb-cmp-subtab"
        :class="{ active: activeSubTab === 'synergy' }"
        :aria-selected="activeSubTab === 'synergy'"
        @click="activeSubTab = 'synergy'"
      >
        共创默契与主题演变
      </button>
      <button
        type="button"
        role="tab"
        class="yb-cmp-subtab"
        :class="{ active: activeSubTab === 'echoes' }"
        :aria-selected="activeSubTab === 'echoes'"
        @click="activeSubTab = 'echoes'"
      >
        同日回响与成长雷达 ({{ report.sameDayEchoes.length }})
      </button>
    </div>

    <!-- SUB-TAB 1: 概览与月度 -->
    <div v-if="activeSubTab === 'overview'" class="yb-cmp-body">
      <div class="yb-cmp-sources" role="region" aria-label="来源分布对比">
        <div class="yb-cmp-sec-head">
          <h4>来源分布对照</h4>
          <div class="yb-cmp-sec-tools">
            <button
              type="button"
              class="yb-cmp-filter-btn"
              :class="{ 'is-active': onlyChangedSources }"
              :aria-pressed="onlyChangedSources"
              @click="toggleDiffOnly"
            >
              仅看有变化 ({{ shiftSpotlight.changedCount }})
            </button>
            <div class="yb-cmp-legend">
              <span class="yb-cmp-dot is-a">{{ effectiveYearA }}年</span>
              <span class="yb-cmp-dot is-b">{{ effectiveYearB }}年</span>
            </div>
          </div>
        </div>
        <p v-if="visibleSourceKeys.length === 0" class="yb-cmp-empty-filter">
          当前对比年份间各来源记录数均无变化
        </p>
        <div v-if="sideBySideRows.length" class="yb-cmp-side-by-side" role="table" aria-label="双年并排对比">
          <div class="yb-cmp-sbs-row yb-cmp-sbs-head" role="row">
            <span role="columnheader">分类</span>
            <span role="columnheader">{{ effectiveYearA }} 年</span>
            <span role="columnheader">{{ effectiveYearB }} 年</span>
            <span role="columnheader">差异</span>
          </div>
          <div v-for="row in sideBySideRows" :key="row.key" class="yb-cmp-sbs-row" :class="row.diffClass" role="row">
            <span role="cell">{{ row.label }}</span>
            <strong role="cell">{{ row.a }}</strong>
            <strong role="cell">{{ row.b }}</strong>
            <span role="cell" class="yb-cmp-sbs-delta" :class="row.diffClass">{{ row.deltaLabel }}</span>
          </div>
        </div>
        <ul v-else class="yb-cmp-source-list">
          <li v-for="key in visibleSourceKeys" :key="key" class="yb-cmp-source-row">
            <div class="yb-cmp-source-meta">
              <span class="yb-cmp-source-name">{{ report.bySource[key].label }}</span>
              <span class="yb-cmp-source-nums">
                <strong>{{ report.bySource[key].a }}</strong>
                <span class="yb-cmp-muted">vs {{ report.bySource[key].b }}</span>
                <span
                  class="yb-cmp-mini-delta"
                  :class="report.bySource[key].delta > 0 ? 'up' : report.bySource[key].delta < 0 ? 'down' : 'same'"
                >
                  {{ formatCompareDeltaBadge(report.bySource[key].delta) }}
                </span>
              </span>
            </div>
            <div
              class="yb-cmp-bars"
              role="img"
              :aria-label="`${report.bySource[key].label}：${effectiveYearA}年 ${report.bySource[key].a} 条，${effectiveYearB}年 ${report.bySource[key].b} 条`"
            >
              <div class="yb-cmp-bar-track">
                <div
                  class="yb-cmp-bar-fill is-a"
                  :style="{ width: barPercent(report.bySource[key].a, maxSourceCount) }"
                />
              </div>
              <div class="yb-cmp-bar-track">
                <div
                  class="yb-cmp-bar-fill is-b"
                  :style="{ width: barPercent(report.bySource[key].b, maxSourceCount) }"
                />
              </div>
            </div>
          </li>
        </ul>
      </div>

      <div class="yb-cmp-monthly" role="region" aria-label="12个月月度活跃度对比">
        <div class="yb-cmp-sec-head">
          <h4>1 ~ 12 月活跃度双柱图</h4>
          <span class="yb-cmp-peak-hint">单月峰值 {{ report.maxMonthlyCount }} 条</span>
        </div>
        <div class="yb-cmp-chart" role="list" aria-label="月度记录数对比柱状图">
          <div
            v-for="item in report.monthlySeries"
            :key="item.month"
            class="yb-cmp-col"
            role="listitem"
            :aria-label="`${item.label}：${effectiveYearA}年 ${item.countA} 条，${effectiveYearB}年 ${item.countB} 条`"
            :title="`${item.label}\n${effectiveYearA}年：${item.countA} 条\n${effectiveYearB}年：${item.countB} 条`"
          >
            <div class="yb-cmp-col-bars">
              <div
                class="yb-cmp-vbar is-a"
                :class="{ empty: item.countA === 0 }"
                :style="{ height: barPercent(item.countA, report.maxMonthlyCount) }"
              >
                <span v-if="item.countA > 0" class="yb-cmp-vbar-val">{{ item.countA }}</span>
              </div>
              <div
                class="yb-cmp-vbar is-b"
                :class="{ empty: item.countB === 0 }"
                :style="{ height: barPercent(item.countB, report.maxMonthlyCount) }"
              >
                <span v-if="item.countB > 0" class="yb-cmp-vbar-val">{{ item.countB }}</span>
              </div>
            </div>
            <span class="yb-cmp-col-label">{{ item.month }}月</span>
          </div>
        </div>
      </div>

      <div class="yb-cmp-v6-strip" role="region" aria-label="年度对比六期结构洞察">
        <div class="yb-cmp-v6-pill">
          <span class="yb-cmp-v6-k">综合趋势</span>
          <strong class="yb-cmp-v6-v">{{ v6Summary.highlightVerdict }}</strong>
          <small class="yb-cmp-v6-s">增量分 {{ formatCompareDeltaBadge(v6Summary.highlightDeltaScore) }}</small>
        </div>
        <div class="yb-cmp-v6-pill">
          <span class="yb-cmp-v6-k">连续性</span>
          <strong class="yb-cmp-v6-v">{{ v6Summary.streakSummary }}</strong>
        </div>
        <div v-if="v6Summary.dominantShift" class="yb-cmp-v6-pill">
          <span class="yb-cmp-v6-k">载体重心迁移</span>
          <strong class="yb-cmp-v6-v">{{ v6Summary.dominantShift.label }}</strong>
          <small class="yb-cmp-v6-s">
            占比 {{ v6Summary.dominantShift.shareA }}% (较对比年 {{ formatCompareDeltaBadge(v6Summary.dominantShift.shareDelta) }}%)
          </small>
        </div>
      </div>
    </div>

    <!-- SUB-TAB 2: 四季节律 -->
    <div v-else-if="activeSubTab === 'seasonal'" class="yb-cmp-seasons" role="region" aria-label="四季节律对比">
      <article v-for="s in report.seasonal" :key="s.season" class="yb-cmp-card yb-cmp-season-card">
        <div class="yb-cmp-card-top">
          <span class="yb-cmp-season-title">{{ s.label }}</span>
          <span
            class="yb-cmp-delta"
            :class="s.delta > 0 ? 'up' : s.delta < 0 ? 'down' : 'same'"
          >
            {{ formatCompareDeltaBadge(s.delta) }}
          </span>
        </div>
        <div class="yb-cmp-dual-val">
          <div class="yb-cmp-primary-val">
            <strong>{{ s.countA }}</strong>
            <small>{{ effectiveYearA }}年 ({{ s.photosA }}图)</small>
          </div>
          <span class="yb-cmp-divider">/</span>
          <div class="yb-cmp-secondary-val">
            <span>{{ s.countB }}</span>
            <small>{{ effectiveYearB }}年 ({{ s.photosB }}图)</small>
          </div>
        </div>
        <p class="yb-cmp-card-sub">
          {{ s.dominantSourceA ? `${effectiveYearA}年主导：${s.dominantSourceA}` : '该季暂无记录' }}
        </p>
      </article>
    </div>

    <!-- SUB-TAB 3: 共创默契与主题演变 -->
    <div v-else-if="activeSubTab === 'synergy'" class="yb-cmp-synergy-wrap" role="region" aria-label="共创默契与主题演变">
      <div class="yb-cmp-metrics">
        <article class="yb-cmp-card">
          <div class="yb-cmp-card-top">
            <span class="yb-cmp-card-label">双人均衡度</span>
            <span
              class="yb-cmp-delta"
              :class="report.synergy.balanceScoreA >= report.synergy.balanceScoreB ? 'up' : 'down'"
            >
              {{ formatCompareDeltaBadge(report.synergy.balanceScoreA - report.synergy.balanceScoreB) }}
            </span>
          </div>
          <div class="yb-cmp-dual-val">
            <div class="yb-cmp-primary-val">
              <strong>{{ report.synergy.balanceScoreA }}</strong>
              <small>分 ({{ effectiveYearA }})</small>
            </div>
            <span class="yb-cmp-divider">/</span>
            <div class="yb-cmp-secondary-val">
              <span>{{ report.synergy.balanceScoreB }}</span>
              <small>分 ({{ effectiveYearB }})</small>
            </div>
          </div>
          <p class="yb-cmp-card-sub">满分 100 代表两人 50/50 对等共创</p>
        </article>

        <article class="yb-cmp-card">
          <div class="yb-cmp-card-top">
            <span class="yb-cmp-card-label">共同活跃月份</span>
            <span
              class="yb-cmp-delta"
              :class="report.synergy.coActiveMonthsA >= report.synergy.coActiveMonthsB ? 'up' : 'down'"
            >
              {{ formatCompareDeltaBadge(report.synergy.coActiveMonthsA - report.synergy.coActiveMonthsB) }}
            </span>
          </div>
          <div class="yb-cmp-dual-val">
            <div class="yb-cmp-primary-val">
              <strong>{{ report.synergy.coActiveMonthsA }}</strong>
              <small>个月 ({{ effectiveYearA }})</small>
            </div>
            <span class="yb-cmp-divider">/</span>
            <div class="yb-cmp-secondary-val">
              <span>{{ report.synergy.coActiveMonthsB }}</span>
              <small>个月 ({{ effectiveYearB }})</small>
            </div>
          </div>
          <p class="yb-cmp-card-sub">双方同月都有留下回忆的月份数</p>
        </article>

        <article class="yb-cmp-card">
          <div class="yb-cmp-card-top">
            <span class="yb-cmp-card-label">最长连续记录月数</span>
            <span
              class="yb-cmp-delta"
              :class="report.synergy.longestStreakA >= report.synergy.longestStreakB ? 'up' : 'down'"
            >
              {{ formatCompareDeltaBadge(report.synergy.longestStreakA - report.synergy.longestStreakB) }}
            </span>
          </div>
          <div class="yb-cmp-dual-val">
            <div class="yb-cmp-primary-val">
              <strong>{{ report.synergy.longestStreakA }}</strong>
              <small>个月 ({{ effectiveYearA }})</small>
            </div>
            <span class="yb-cmp-divider">/</span>
            <div class="yb-cmp-secondary-val">
              <span>{{ report.synergy.longestStreakB }}</span>
              <small>个月 ({{ effectiveYearB }})</small>
            </div>
          </div>
          <p class="yb-cmp-card-sub">年内不间断更新的最长月度连击</p>
        </article>

        <article class="yb-cmp-card">
          <div class="yb-cmp-card-top">
            <span class="yb-cmp-card-label">篇均配图密度</span>
            <span class="yb-cmp-delta same">影像力</span>
          </div>
          <div class="yb-cmp-dual-val">
            <div class="yb-cmp-primary-val">
              <strong>{{ report.synergy.photoDensityA }}</strong>
              <small>张/篇 ({{ effectiveYearA }})</small>
            </div>
            <span class="yb-cmp-divider">/</span>
            <div class="yb-cmp-secondary-val">
              <span>{{ report.synergy.photoDensityB }}</span>
              <small>张/篇 ({{ effectiveYearB }})</small>
            </div>
          </div>
          <p class="yb-cmp-card-sub">每条记录平均珍藏的照片数量</p>
        </article>
      </div>

      <div class="yb-cmp-topics-grid">
        <div class="yb-cmp-topic-box">
          <h5>共同高频记忆</h5>
          <div v-if="report.topics.sharedTopics.length" class="yb-cmp-pills">
            <span v-for="t in report.topics.sharedTopics" :key="t.token" class="yb-cmp-pill is-shared">
              {{ t.token }} <small>{{ t.countA }}/{{ t.countB }}</small>
            </span>
          </div>
          <p v-else class="yb-cmp-empty-hint">暂无跨年重复的高频词</p>
        </div>

        <div class="yb-cmp-topic-box">
          <h5>{{ effectiveYearA }} 新兴主题</h5>
          <div v-if="report.topics.emergingInA.length" class="yb-cmp-pills">
            <span v-for="t in report.topics.emergingInA" :key="t.token" class="yb-cmp-pill is-emerging">
              {{ t.token }} <small>×{{ t.count }}</small>
            </span>
          </div>
          <p v-else class="yb-cmp-empty-hint">暂无新兴独有主题词</p>
        </div>

        <div class="yb-cmp-topic-box">
          <h5>{{ effectiveYearB }} 专属印记</h5>
          <div v-if="report.topics.fadingFromB.length" class="yb-cmp-pills">
            <span v-for="t in report.topics.fadingFromB" :key="t.token" class="yb-cmp-pill is-fading">
              {{ t.token }} <small>×{{ t.count }}</small>
            </span>
          </div>
          <p v-else class="yb-cmp-empty-hint">暂无对比年专属主题词</p>
        </div>
      </div>

      <div v-if="report.insightHighlights.length" class="yb-cmp-insights">
        <h5>年度洞察摘要</h5>
        <ul>
          <li v-for="(line, idx) in report.insightHighlights" :key="idx">{{ line }}</li>
        </ul>
      </div>
    </div>

    <!-- SUB-TAB 4: 四期 同日回响与成长雷达 -->
    <div v-else class="yb-cmp-synergy-wrap" role="region" aria-label="同日回响与成长雷达">
      <div class="yb-cmp-metrics">
        <article v-for="axis in report.growthRadar" :key="axis.key" class="yb-cmp-card">
          <div class="yb-cmp-card-top">
            <span class="yb-cmp-card-label">{{ axis.label }}</span>
            <span class="yb-cmp-delta" :class="axis.delta > 0 ? 'up' : axis.delta < 0 ? 'down' : 'same'">
              {{ formatCompareDeltaBadge(axis.delta) }}
            </span>
          </div>
          <div class="yb-cmp-dual-val">
            <div class="yb-cmp-primary-val">
              <strong>{{ axis.scoreA }}</strong>
              <small>{{ effectiveYearA }}</small>
            </div>
            <span class="yb-cmp-divider">/</span>
            <div class="yb-cmp-secondary-val">
              <span>{{ axis.scoreB }}</span>
              <small>{{ effectiveYearB }}</small>
            </div>
          </div>
        </article>
      </div>

      <div class="yb-cmp-topics-grid">
        <div class="yb-cmp-topic-box">
          <h5>季度动量对照 (Q1 ~ Q4)</h5>
          <div class="yb-cmp-pills">
            <span v-for="qm in report.quarterlyMomentum" :key="qm.quarter" class="yb-cmp-pill is-shared">
              {{ qm.quarter }}：{{ qm.momentumScoreA }} vs {{ qm.momentumScoreB }} ({{ formatCompareDeltaBadge(qm.deltaScore) }})
            </span>
          </div>
        </div>
        <div class="yb-cmp-topic-box">
          <h5>历史同日回响 ({{ report.sameDayEchoes.length }})</h5>
          <div v-if="report.sameDayEchoes.length" class="yb-cmp-pills">
            <span v-for="echo in report.sameDayEchoes" :key="echo.monthDay" class="yb-cmp-pill is-emerging">
              {{ echo.label }}：{{ echo.itemA.title || '记录A' }} ⇄ {{ echo.itemB.title || '记录B' }}
            </span>
          </div>
          <p v-else class="yb-cmp-empty-hint">两年间暂未在同一月日留下重合记录</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.yb-cmp-panel {
  display: grid;
  gap: 0.9rem;
  padding: 1rem 1.15rem;
  border-radius: 16px;
}

.yb-cmp-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.yb-cmp-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.yb-cmp-badge {
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-weight: 700;
  font-size: 0.9rem;
  background: rgba(99, 102, 241, 0.22);
  border: 1px solid rgba(129, 140, 248, 0.4);
}

.yb-cmp-vs {
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  opacity: 0.7;
}

.yb-cmp-select-wrap {
  display: inline-flex;
  align-items: center;
}

.yb-cmp-select {
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(15, 23, 42, 0.55);
  color: inherit;
  font-size: 0.88rem;
  cursor: pointer;
}

.yb-cmp-swap-hint {
  font-size: 0.78rem;
  opacity: 0.75;
}

.yb-cmp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.yb-cmp-btn {
  padding: 0.28rem 0.7rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 0.78rem;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.yb-cmp-btn.is-accent {
  background: rgba(99, 102, 241, 0.2);
  border-color: rgba(129, 140, 248, 0.4);
}

.yb-cmp-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
}

.yb-cmp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.yb-cmp-subtabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.yb-cmp-subtab {
  padding: 0.3rem 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

.yb-cmp-subtab.active {
  background: linear-gradient(90deg, rgba(99, 102, 241, 0.28), rgba(236, 72, 153, 0.25));
  border-color: rgba(236, 72, 153, 0.45);
  font-weight: 600;
}

.yb-cmp-metrics,
.yb-cmp-seasons {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 0.65rem;
}

.yb-cmp-card {
  display: grid;
  gap: 0.35rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.03);
}

.yb-cmp-season-title {
  font-size: 0.84rem;
  font-weight: 600;
}

.yb-cmp-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.yb-cmp-card-label {
  font-size: 0.78rem;
  opacity: 0.78;
}

.yb-cmp-delta {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-delta.up {
  background: rgba(52, 211, 153, 0.18);
  color: #6ee7b7;
}

.yb-cmp-delta.down {
  background: rgba(251, 113, 133, 0.18);
  color: #fda4af;
}

.yb-cmp-delta.same {
  background: rgba(255, 255, 255, 0.1);
  opacity: 0.82;
}

.yb-cmp-dual-val {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-primary-val strong {
  font-size: 1.3rem;
  line-height: 1.2;
}

.yb-cmp-primary-val small,
.yb-cmp-secondary-val small {
  margin-left: 0.2rem;
  font-size: 0.7rem;
  opacity: 0.68;
}

.yb-cmp-divider {
  opacity: 0.4;
  font-size: 0.9rem;
}

.yb-cmp-secondary-val span {
  font-size: 0.98rem;
  opacity: 0.85;
}

.yb-cmp-card-sub {
  margin: 0;
  font-size: 0.74rem;
  opacity: 0.72;
}

.yb-cmp-spotlight {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  padding: 0.52rem 0.75rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 0.75rem;
}

.yb-cmp-spotlight-label {
  font-weight: 600;
  opacity: 0.78;
}

.yb-cmp-spotlight-pill {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-spotlight-pill.up {
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}

.yb-cmp-spotlight-pill.down {
  background: rgba(251, 113, 133, 0.16);
  color: #fda4af;
}

.yb-cmp-spotlight-pill.same {
  background: rgba(255, 255, 255, 0.08);
  opacity: 0.82;
}

.yb-cmp-spotlight-count {
  margin-left: auto;
  opacity: 0.68;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-sec-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.yb-cmp-filter-btn {
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  font-size: 0.72rem;
  cursor: pointer;
  transition: background 0.18s ease, border-color 0.18s ease;
}

.yb-cmp-filter-btn:hover {
  background: rgba(255, 255, 255, 0.09);
}

.yb-cmp-filter-btn.is-active {
  background: rgba(99, 102, 241, 0.24);
  border-color: rgba(129, 140, 248, 0.65);
}

.yb-cmp-empty-filter {
  margin: 0.35rem 0;
  padding: 0.65rem 0.75rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.76rem;
  opacity: 0.72;
  text-align: center;
}

.yb-cmp-body {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.85rem;
}

.yb-cmp-sources,
.yb-cmp-monthly {
  display: grid;
  gap: 0.6rem;
  padding: 0.8rem 0.9rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
}

.yb-cmp-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.yb-cmp-sec-head h4 {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 600;
}

.yb-cmp-legend {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  font-size: 0.74rem;
}

.yb-cmp-dot {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.yb-cmp-dot::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 999px;
}

.yb-cmp-dot.is-a::before {
  background: linear-gradient(90deg, #818cf8, #ec4899);
}

.yb-cmp-dot.is-b::before {
  background: rgba(148, 163, 184, 0.65);
}

.yb-cmp-source-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.yb-cmp-source-row {
  display: grid;
  gap: 0.25rem;
}

.yb-cmp-source-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
}

.yb-cmp-source-nums {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-muted {
  opacity: 0.68;
}

.yb-cmp-mini-delta {
  font-size: 0.72rem;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
}

.yb-cmp-mini-delta.up {
  color: #6ee7b7;
}

.yb-cmp-mini-delta.down {
  color: #fda4af;
}

.yb-cmp-mini-delta.same {
  opacity: 0.6;
}

.yb-cmp-bars {
  display: grid;
  gap: 3px;
}

.yb-cmp-bar-track {
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
}

.yb-cmp-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}

.yb-cmp-bar-fill.is-a {
  background: linear-gradient(90deg, #6366f1, #ec4899);
}

.yb-cmp-bar-fill.is-b {
  background: rgba(148, 163, 184, 0.65);
}

.yb-cmp-peak-hint {
  font-size: 0.74rem;
  opacity: 0.7;
}

.yb-cmp-chart {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  gap: 0.28rem;
  height: 120px;
  padding-top: 0.85rem;
}

.yb-cmp-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  gap: 0.3rem;
}

.yb-cmp-col-bars {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  padding-bottom: 2px;
}

.yb-cmp-vbar {
  position: relative;
  width: 42%;
  max-width: 10px;
  min-height: 2px;
  border-radius: 3px 3px 0 0;
  transition: height 0.25s ease;
}

.yb-cmp-vbar.is-a {
  background: linear-gradient(180deg, #ec4899, #6366f1);
}

.yb-cmp-vbar.is-b {
  background: rgba(148, 163, 184, 0.65);
}

.yb-cmp-vbar.empty {
  height: 2px !important;
  opacity: 0.25;
}

.yb-cmp-vbar-val {
  position: absolute;
  top: -13px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.62rem;
  line-height: 1;
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-col-label {
  font-size: 0.68rem;
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}

.yb-cmp-synergy-wrap {
  display: grid;
  gap: 0.85rem;
}

.yb-cmp-topics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.65rem;
}

.yb-cmp-topic-box,
.yb-cmp-insights {
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
}

.yb-cmp-topic-box h5,
.yb-cmp-insights h5 {
  margin: 0 0 0.5rem;
  font-size: 0.8rem;
  opacity: 0.85;
}

.yb-cmp-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.yb-cmp-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  font-size: 0.75rem;
  background: rgba(255, 255, 255, 0.08);
}

.yb-cmp-pill.is-shared {
  background: rgba(99, 102, 241, 0.22);
  color: #e0e7ff;
}

.yb-cmp-pill.is-emerging {
  background: rgba(236, 72, 153, 0.2);
  color: #fce7f3;
}

.yb-cmp-pill.is-fading {
  background: rgba(148, 163, 184, 0.18);
  color: #e2e8f0;
}

.yb-cmp-pill small {
  opacity: 0.75;
  font-size: 0.68rem;
}

.yb-cmp-empty-hint {
  margin: 0;
  font-size: 0.74rem;
  opacity: 0.6;
}

.yb-cmp-insights ul {
  margin: 0;
  padding-left: 1.1rem;
  display: grid;
  gap: 0.3rem;
  font-size: 0.78rem;
  opacity: 0.88;
}

.yb-cmp-v5-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
  margin-bottom: 0.9rem;
}

.yb-cmp-v5-pill {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.78rem;
}

.yb-cmp-v5-k {
  color: var(--text-muted, rgba(255, 255, 255, 0.62));
  font-size: 0.72rem;
}

.yb-cmp-v5-v {
  font-size: 0.88rem;
}

.yb-cmp-v5-pill small {
  color: var(--text-muted, rgba(255, 255, 255, 0.62));
  font-size: 0.72rem;
}

@media (max-width: 720px) {
  .yb-cmp-v5-strip {
    grid-template-columns: 1fr;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 640px) {
  .yb-cmp-chart {
    gap: 0.15rem;
  }
  .yb-cmp-col-label {
    font-size: 0.62rem;
  }
  .yb-cmp-vbar-val {
    display: none;
  }
}
.yb-cmp-v6-strip {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
  margin-top: 4px;
}

.yb-cmp-v6-pill {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.yb-cmp-v6-k {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.58);
}

.yb-cmp-v6-v {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.94);
}

.yb-cmp-v6-s {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.68);
}
.yb-cmp-sbs-row.is-diff-up,
.yb-cmp-sbs-delta.is-diff-up {
  color: var(--accent, #2e7d32);
}

.yb-cmp-sbs-row.is-diff-down,
.yb-cmp-sbs-delta.is-diff-down {
  color: #c62828;
}

</style>
