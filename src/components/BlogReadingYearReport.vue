<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { MAX_READING_RECORDS } from '@/lib/blog-reading-memory'
import { readBlogReadingYearReport, type ReadingYearReport } from '@/lib/blog-reading-year-report'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const titleId = useId()
const scopeId = useId()
const report = shallowRef<ReadingYearReport | null>(null)
const selectedYear = ref<number | null>(null)
const selected = computed(() => report.value?.years.find(item => item.year === selectedYear.value) ?? null)
let disposed = false

function clear(): void {
  report.value = null
  selectedYear.value = null
}

watch(() => props.open, open => {
  clear()
  if (!open || disposed) return
  report.value = readBlogReadingYearReport()
  selectedYear.value = report.value.years[0]?.year ?? null
}, { immediate: true, flush: 'sync' })

function selectYear(event: Event): void {
  const year = Number((event.target as HTMLSelectElement).value)
  if (report.value?.years.some(item => item.year === year)) selectedYear.value = year
}

function close(): void {
  if (!report.value) return
  clear()
  emit('close')
}

onBeforeUnmount(() => { disposed = true; clear() })
</script>

<template>
  <section v-if="open && report" class="reading-year-report" :aria-labelledby="titleId" :aria-describedby="scopeId">
    <header>
      <h2 :id="titleId">阅读年度回顾 · 本机最近进度</h2>
      <button type="button" @click="close">关闭回顾</button>
    </header>
    <p :id="scopeId" class="report-scope">
      仅在打开时读取本浏览器保留的最近进度，最多 {{ MAX_READING_RECORDS }} 条；不发送网络请求，也不新增记录。
      每篇文章只按最后更新时间的浏览器本地自然年、月计入一次，之后更新会移到新的月份。
      这不是全年阅读历史；月份为 0 只表示当前保留记录中为零，不代表当月没有阅读。
      进度位置不能说明读完，也不能推算阅读时长或访问次数。
    </p>
    <p v-if="report.unavailable" role="status">暂时无法读取本机进度，请关闭后重试。</p>
    <template v-else>
      <p v-if="report.sessionOnly" role="status">本地存储不可用或数据无效；仅显示本次会话仍可读取的进度，可能为空，关闭页面后不保证保留。</p>
      <p v-if="!report.recordCount" role="status">暂无可统计的本机进度记录，不代表你没有阅读过。</p>
      <template v-else>
        <label class="report-year">
          年份（按最后更新时间）
          <select :value="selectedYear" :aria-describedby="scopeId" @change="selectYear">
            <option v-for="item in report.years" :key="item.year" :value="item.year">{{ item.year }} 年（{{ item.count }} 条）</option>
          </select>
        </label>
        <table v-if="selected">
          <caption>{{ selected.year }} 年：当前保留 {{ selected.count }} 条最近进度；全部年份共 {{ report.recordCount }} 条。以下为最后更新月份的记录数。</caption>
          <thead><tr><th scope="col">最后更新月份</th><th scope="col">记录数</th></tr></thead>
          <tbody>
            <tr v-for="item in selected.months" :key="item.month"><th scope="row">{{ item.month }} 月</th><td>{{ item.count }}</td></tr>
          </tbody>
        </table>
      </template>
    </template>
  </section>
</template>

<style scoped>
.reading-year-report { min-width: 0; margin-block: 18px; color: var(--blog-ink, var(--text-normal)); }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
h2 { margin: 0; margin-right: auto; font-size: 16px; color: var(--blog-ink-strong, var(--text-strong)); }
p, caption { margin-block: 10px; font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; }
.report-year { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-block: 12px; font-size: 13px; }
select, button { min-height: 44px; max-width: 100%; padding: 6px 10px; border: 1px solid var(--blog-line, currentColor); border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
select { background: var(--surface-0, #080b18); color-scheme: dark; }
button:hover { text-decoration: underline; }
select:focus-visible, button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
caption { text-align: start; }
th, td { padding: 6px 8px; text-align: start; overflow-wrap: anywhere; }
th { font-weight: 500; }
thead { border-bottom: 1px solid var(--blog-line, currentColor); }
td { font-variant-numeric: tabular-nums; }
@media print { header button { display: none; } }
</style>
