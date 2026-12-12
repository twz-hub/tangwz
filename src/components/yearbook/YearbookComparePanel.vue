<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  buildYearbookCompareReport,
  formatCompareDeltaBadge,
  type YearbookCompareInputItem,
} from '@/lib/yearbook-compare'
import type { YearbookSource } from '@/lib/yearbook'

const props = defineProps<{
  items: YearbookCompareInputItem[]
  primaryYear: number
  compareYear: number
  availableYears: number[]
  authorName?: (author: string) => string
}>()

const emit = defineEmits<{
  'update:compareYear': [year: number]
}>()

const swapped = ref(false)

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

const sourceKeys: readonly YearbookSource[] = ['diary', 'daily', 'album', 'moment']

const maxSourceCount = computed(() => {
  let max = 1
  for (const key of sourceKeys) {
    const item = report.value.bySource[key]
    if (item.a > max) max = item.a
    if (item.b > max) max = item.b
  }
  return max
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
</script>

<template>
  <section class="yb-cmp-panel glass" aria-label="年度深度对比视图">
    <header class="yb-cmp-header">
      <div class="yb-cmp-title-group">
        <span class="yb-cmp-badge">{{ effectiveYearA }} 年</span>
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
        <span v-if="swapped" class="yb-cmp-swap-hint">（已对调视角：基准 {{ effectiveYearA }} vs {{ effectiveYearB }}）</span>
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
      </div>
    </header>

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

    <div class="yb-cmp-body">
      <div class="yb-cmp-sources" role="region" aria-label="来源分布对比">
        <div class="yb-cmp-sec-head">
          <h4>来源分布对照</h4>
          <div class="yb-cmp-legend">
            <span class="yb-cmp-dot is-a">{{ effectiveYearA }}年</span>
            <span class="yb-cmp-dot is-b">{{ effectiveYearB }}年</span>
          </div>
        </div>
        <ul class="yb-cmp-source-list">
          <li v-for="key in sourceKeys" :key="key" class="yb-cmp-source-row">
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

.yb-cmp-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
}

.yb-cmp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.yb-cmp-metrics {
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
</style>
