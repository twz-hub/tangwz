<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { PlaceSummary, Trip } from '@/lib/couple-travel'
import { buildTravelMonthLedger, type TravelLedgerStatus } from '@/lib/travel-month-ledger'

const props = defineProps<{
  trips: Trip[]
  places: PlaceSummary[]
  year: string
  author: string
  city: string
  authorName: (author: string) => string
}>()
const status = ref<TravelLedgerStatus>('all')
const headingId = useId()
const model = computed(() => buildTravelMonthLedger(props.trips, props.places, {
  year: props.year, author: props.author, city: props.city, status: status.value,
}))
const statusOptions = [
  { value: 'all', label: '行程与足迹' },
  { value: 'completed', label: '仅已完成行程' },
  { value: 'planning', label: '仅规划中行程' },
] as const
</script>

<template>
  <section class="month-ledger" :aria-labelledby="headingId">
    <header class="ledger-head">
      <div>
        <h4 :id="headingId">已加载记录月账</h4>
        <p>按行程出发日、足迹到访日归月；展开可核对原始记录，不推断两者关联。</p>
      </div>
      <label>
        <span>月账记录类型</span>
        <select v-model="status" class="glass-chip">
          <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
    </header>
    <p class="ledger-scope">
      仅统计本页已加载的 {{ trips.length }} 条行程、{{ places.length }} 条足迹，后续加载会更新。
      年份：{{ year === 'all' ? '全部' : year }}；作者：{{ author === 'all' ? '全部' : authorName(author) }}。
      <template v-if="city !== 'all'">本月账仅匹配目的地或足迹城市名称为「{{ city }}」的记录；上方概览不按城市缩小。</template>
      <template v-else>城市：全部。</template>
      <template v-if="status !== 'all'">足迹不含行程状态，已从本次月账排除。</template>
    </p>
    <p class="ledger-result" role="status">匹配 {{ model.entryCount }} 条记录，分布在 {{ model.months.length }} 个月。</p>
    <p v-if="model.excludedDates" class="ledger-scope">另有 {{ model.excludedDates }} 条范围内记录日期无效，无法归月；未将其算作零值月份。</p>
    <p v-if="model.months.length === 0" class="ledger-empty">当前月账没有匹配记录。可切回“行程与足迹”或调整上方年份、作者、城市筛选。</p>
    <details v-for="month in model.months" :key="month.month" class="ledger-month">
      <summary>
        <strong>{{ month.month }}</strong>
        <span>{{ month.trips }} 行程（完成 {{ month.completed }} / 规划 {{ month.planning }}）</span>
        <span>{{ month.places }} 足迹 · {{ month.photos }} 张照片</span>
      </summary>
      <ul>
        <li v-for="entry in month.entries" :key="entry.key">
          <time :datetime="entry.date">{{ entry.date }}</time>
          <span class="ledger-kind">{{ entry.kind === 'place' ? '足迹' : entry.status === 'completed' ? '已完成行程' : '规划中行程' }}</span>
          <strong>{{ entry.title }}</strong>
          <span>{{ entry.city || '未填写城市' }} · {{ authorName(entry.author) }}<template v-if="entry.kind === 'place'"> · {{ entry.photos }} 图</template></span>
        </li>
      </ul>
    </details>
    <p class="ledger-scope">照片只使用摘要中的数量，不读取照片字节或私密详情。未显示的月份表示样本中没有记录，不代表完整旅行历史为空。</p>
  </section>
</template>

<style scoped>
.month-ledger { display: grid; gap: 12px; min-width: 0; padding-top: 18px; border-top: 1px solid rgb(255 255 255 / 12%); }
.ledger-head { display: flex; align-items: start; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.ledger-head h4 { margin: 0 0 6px; font-size: 1rem; }
.ledger-head p, .ledger-scope, .ledger-empty { margin: 0; font-size: .8rem; line-height: 1.65; color: var(--text-normal, #e2e8f0); overflow-wrap: anywhere; }
.ledger-head label { display: grid; gap: 6px; font-size: .8rem; }
.ledger-head select { padding: 8px 10px; color: inherit; background: #182033; max-width: 100%; }
.ledger-result { margin: 0; font-size: .85rem; }
.ledger-month { min-width: 0; border-radius: 12px; background: rgb(255 255 255 / 4%); }
.ledger-month summary { padding: 12px; cursor: pointer; line-height: 1.7; }
.ledger-month summary span { display: inline-block; margin-left: 12px; font-size: .8rem; }
.ledger-month ul { list-style: none; padding: 0 12px 12px; margin: 0; display: grid; gap: 8px; }
.ledger-month li { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 12px; padding: 8px 0; border-top: 1px solid rgb(255 255 255 / 10%); font-size: .8rem; overflow-wrap: anywhere; }
.ledger-kind { font-size: .75rem; }
.ledger-month strong { color: var(--text-strong, #fff); }
.ledger-month li strong { flex: 1 1 140px; }
.ledger-month time { font-variant-numeric: tabular-nums; }
.month-ledger :is(select, summary):focus-visible { outline: 2px solid #a5b4fc; outline-offset: 3px; }
@media (max-width: 560px) {
  .ledger-month summary span { display: block; margin-left: 16px; }
  .ledger-head label { width: 100%; }
}
</style>
