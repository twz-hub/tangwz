<script setup lang="ts">
import { computed, useId } from 'vue'
import { archiveMonths, summarizeBlogArchive, type ArchivePostLike, type BlogArchiveFilter } from '@/lib/blog-archive'

const props = defineProps<{
  posts: readonly ArchivePostLike[]
  partial: boolean
  modelValue: BlogArchiveFilter
}>()
const emit = defineEmits<{ 'update:modelValue': [value: BlogArchiveFilter] }>()
const titleId = useId()
const scopeId = useId()
const years = computed(() => summarizeBlogArchive(props.posts))
const datedCount = computed(() => years.value.reduce((sum, item) => sum + item.count, 0))
const months = computed(() => archiveMonths(props.posts, props.modelValue.year))
const maximum = computed(() => Math.max(1, ...months.value.map(item => item.count)))
const yearLabel = computed(() => props.modelValue.year === null ? '所有已加载年份合计' : `${props.modelValue.year} 年`)
const yearCount = computed(() => months.value.reduce((sum, item) => sum + item.count, 0))

function selectYear(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  const year = value === '' ? null : Number(value)
  if (year !== null && !years.value.some(item => item.year === year)) return
  emit('update:modelValue', { year, month: null })
}

function selectMonth(month: number): void {
  emit('update:modelValue', { year: props.modelValue.year, month: props.modelValue.month === month ? null : month })
}
</script>

<template>
  <section class="annual-archive" :aria-labelledby="titleId" :aria-describedby="scopeId">
    <header class="archive-header">
      <h2 :id="titleId">年度归档 · 每月文章数</h2>
      <label class="archive-year">
        年份
        <select :value="modelValue.year ?? ''" :aria-describedby="scopeId" @change="selectYear">
          <option value="">所有已加载年份</option>
          <option v-for="item in years" :key="item.year" :value="item.year">{{ item.year }} 年（已加载 {{ item.count }} 篇）</option>
        </select>
      </label>
      <button v-if="modelValue.year !== null || modelValue.month !== null" class="archive-reset" type="button"
        @click="emit('update:modelValue', { year: null, month: null })">清除日期筛选</button>
    </header>
    <p :id="scopeId" class="archive-scope">
      {{ partial ? `仅统计已加载的 ${posts.length} 篇公开摘要，尚非完整归档；未加载部分不计入各年、各月篇数。` : `统计已加载全部 ${posts.length} 篇公开摘要。` }}
      其中 {{ datedCount }} 篇有有效发布日期；按浏览器本地年月分组，无效日期不计入。
      日期筛选仅在本次列表生效，不写入网址；不会额外请求。搜索、标签、专栏与收藏仍可叠加，图表数量始终来自整个已加载范围。
    </p>
    <p v-if="!datedCount" class="archive-empty" role="status">已加载范围内暂无有效日期，月份显示为 0，不代表未加载月份没有文章。</p>
    <table class="archive-table">
      <caption>{{ yearLabel }}：已加载 {{ yearCount }} 篇。点击月份筛选，再次点击取消；0 仅代表已加载范围内为零。</caption>
      <thead>
        <tr><th scope="col">月份</th><th scope="col">篇数</th><th class="archive-axis" scope="col"><span>0</span><span>{{ maximum }} 篇</span></th></tr>
      </thead>
      <tbody>
        <tr v-for="item in months" :key="item.month">
          <th scope="row">
            <button class="archive-month" type="button" :aria-pressed="modelValue.month === item.month"
              :aria-label="`${yearLabel} ${item.month} 月，已加载 ${item.count} 篇，${modelValue.month === item.month ? '取消' : '应用'}月份筛选`"
              :title="`${yearLabel} ${item.month} 月：已加载 ${item.count} 篇`" @click="selectMonth(item.month)">
              {{ item.month }} 月
              <span class="archive-tooltip" aria-hidden="true"><strong>{{ item.count }} 篇</strong> · {{ yearLabel }} {{ item.month }} 月（已加载）</span>
            </button>
          </th>
          <td class="archive-value">{{ item.count }}</td>
          <td class="archive-plot" aria-hidden="true"><span class="archive-bar" :style="{ width: `${item.count / maximum * 100}%` }"></span></td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
/* One series, one selected dark palette. #338ced on #182034 passes the
   dataviz validator (lightness, chroma, mark contrast; CVD pairs n/a). */
.annual-archive {
  --archive-surface: #182034;
  --archive-series: #338ced;
  color-scheme: dark;
  min-width: 0;
  padding: 18px;
  border-radius: var(--radius-card, 16px);
  background: var(--archive-surface);
  color: var(--blog-ink);
}
.archive-header { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.archive-header h2 { font-size: 15px; color: var(--blog-ink-strong); margin-right: auto; }
.archive-year { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; min-width: 0; }
.archive-year select, .archive-reset, .archive-month { font: inherit; color: var(--blog-ink-strong); cursor: pointer; }
.archive-year select { min-height: 44px; max-width: 100%; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--archive-surface); padding: 6px; }
.archive-reset { min-height: 44px; border: 0; background: transparent; text-decoration: underline; font-size: 13px; }
.archive-scope, .archive-empty, caption { font-size: 12px; line-height: 1.7; color: var(--blog-ink-muted); overflow-wrap: anywhere; }
.archive-scope { margin: 10px 0; }
.archive-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; }
caption { text-align: start; padding: 0 0 10px; }
th { font-weight: 500; text-align: start; }
thead th { color: var(--blog-ink-muted); padding-bottom: 6px; }
thead th:first-child { width: 64px; }
thead th:nth-child(2) { width: 40px; }
.archive-axis { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
.archive-value { font-variant-numeric: tabular-nums; }
.archive-plot { border-left: 1px solid var(--blog-line); padding: 0; }
.archive-bar { display: block; height: 12px; max-width: 100%; background: var(--archive-series); border-radius: 0 4px 4px 0; }
.archive-month { position: relative; display: block; min-height: 44px; min-width: 52px; border: 0; border-radius: 6px; padding: 6px; background: transparent; text-align: start; }
.archive-month[aria-pressed='true'] { text-decoration: underline; text-underline-offset: 4px; font-weight: 700; }
.archive-tooltip { display: none; position: absolute; z-index: 2; top: 100%; left: 0; width: 200px; padding: 8px; border: 1px solid var(--blog-line); border-radius: 6px; background: var(--archive-surface); color: var(--blog-ink-strong); font-size: 12px; font-weight: 400; pointer-events: none; }
.archive-month:hover, .archive-month:focus-visible { background: var(--glass-hover); }
.archive-month:hover .archive-tooltip, .archive-month:focus-visible .archive-tooltip { display: block; }
select:focus-visible, button:focus-visible { outline: 2px solid var(--blog-ink-strong); outline-offset: 2px; }
@media (forced-colors: active) {
  .archive-bar { background: CanvasText; forced-color-adjust: none; }
  .archive-plot { border-color: CanvasText; }
  .archive-month[aria-pressed='true'] { outline: 2px solid Highlight; }
}
@media print {
  .archive-bar { background: repeating-linear-gradient(45deg, #333 0 2px, #fff 2px 4px); print-color-adjust: exact; }
}
</style>
