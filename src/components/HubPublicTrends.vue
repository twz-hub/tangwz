<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { HubDataSnapshotInput } from '@/lib/hubDataCards'
import { buildHubPublicTrends, type HubPublicSourceState } from '@/lib/hub-public-trends'

const props = defineProps<{
  data: HubDataSnapshotInput
  sources: { posts: HubPublicSourceState; guestbook: HubPublicSourceState }
  postsHasMore: boolean
  sampledAt: number | null
}>()
const days = ref<7 | 14 | 30>(7)
const series = ref<'posts' | 'guestbook'>('posts')
const activeOnly = ref(false)
const headingId = useId()
const model = computed(() => props.sampledAt === null
  ? null
  : buildHubPublicTrends(props.data, days.value, props.sampledAt))
const trendData = computed(() => model.value ?? { rows: [], comparisons: { posts: { current: 0, previous: 0, delta: 0, percent: null }, guestbook: { current: 0, previous: 0, delta: 0, percent: null } }, excluded: { posts: 0, guestbook: 0 }, previousStart: '', previousEnd: '' })
const state = computed(() => props.sources[series.value])
const comparison = computed(() => trendData.value.comparisons[series.value])
const rows = computed(() => {
  const allRows = trendData.value.rows
  return activeOnly.value ? allRows.filter(row => row[series.value] > 0) : allRows
})
const sourceLabel = computed(() => series.value === 'posts' ? '公开文章' : '留言（含回复）')
const sampleCount = computed(() => series.value === 'posts' ? props.data.posts?.length ?? 0 : props.data.guestbook?.length ?? 0)
const currentWindowLabel = computed(() => model.value ? `${model.value.rows[0]?.date} 至 ${model.value.rows.at(-1)?.date}` : '暂无')
const previousWindowLabel = computed(() => model.value ? `${model.value.previousStart} 至 ${model.value.previousEnd}` : '暂无')
const excludedCount = computed(() => trendData.value.excluded[series.value])
const signed = (value: number) => `${value > 0 ? '+' : ''}${value}`
</script>

<template>
  <section class="public-trends" :aria-labelledby="headingId">
    <header>
      <h3 :id="headingId">公开记录日期趋势</h3>
      <p>以最近一次响应中的创建时间按本地日历归日；不是访问量、设备历史或完整站点新增量。</p>
    </header>
    <div class="trend-controls">
      <label>数据来源
        <select v-model="series" class="glass-chip">
          <option value="posts">公开文章</option>
          <option value="guestbook">留言（含回复）</option>
        </select>
      </label>
      <label>比较窗口
        <select v-model="days" class="glass-chip">
          <option :value="7">近 7 天</option>
          <option :value="14">近 14 天</option>
          <option :value="30">近 30 天</option>
        </select>
      </label>
      <label class="trend-check"><input v-model="activeOnly" type="checkbox" />仅列样本有记录的日期</label>
    </div>
    <p v-if="state === 'pending'" role="status">正在读取公开样本，暂不显示零值。</p>
    <p v-else-if="state === 'failed'" role="status">{{ sourceLabel }}读取失败。没有可比较的本次样本，请使用上方刷新数据重试；失败不表示新增为 0。</p>
    <p v-else-if="!model" role="status">公开来源均未返回可用采样时刻；请刷新后再看逐日样本。</p>
    <template v-else-if="comparison">
      <p class="trend-scope">
        本次载入 {{ sampleCount }} 条{{ sourceLabel }}。
        <template v-if="series === 'posts' && postsHasMore">文章只读取首页最多 50 条，仍有后续页；较早日期可能缺样本。</template>
        <template v-else-if="series === 'guestbook'">仅使用留言接口本次返回的条目，未验证全历史完整性；楼中楼回复也各计一条。</template>
        不补取历史、不插值。今日截至采样时刻；比较期为前一个等长日历窗口，所有数值只描述本次样本。
      </p>
      <dl class="trend-summary">
        <div><dt>当前窗口</dt><dd>{{ comparison.current }} 条</dd></div>
        <div><dt>前一窗口</dt><dd>{{ comparison.previous }} 条</dd></div>
        <div><dt>样本差值</dt><dd>{{ signed(comparison.delta) }} 条</dd></div>
        <div><dt>相对前窗</dt><dd>{{ comparison.percent === null ? '基数为 0，不计算比例' : `${signed(comparison.percent)}%` }}</dd></div>
      </dl>
      <p class="trend-scope">前窗 {{ previousWindowLabel }}；当前 {{ currentWindowLabel }}。</p>
      <p v-if="excludedCount" class="trend-scope">已排除 {{ excludedCount }} 条无效或晚于采样时刻的时间戳。</p>
      <div class="trend-table-wrap" tabindex="0" :aria-label="`${sourceLabel}逐日样本表，可横向滚动`">
        <table>
          <caption>{{ sourceLabel }}逐日数量 · {{ activeOnly ? '隐藏样本为 0 的日期' : '保留全部日历日期' }}</caption>
          <thead><tr><th scope="col">本地日期</th><th scope="col">本次样本条数</th></tr></thead>
          <tbody><tr v-for="row in rows" :key="row.date"><th scope="row">{{ row.date }}</th><td>{{ row[series] }}</td></tr></tbody>
        </table>
      </div>
      <p v-if="rows.length === 0" role="status">当前窗口的已加载样本没有记录。关闭“仅列有记录日期”可查看完整日期表。</p>
    </template>
  </section>
</template>

<style scoped>
.public-trends { min-width: 0; display: grid; gap: 12px; padding: 16px 0; border-top: 1px solid rgb(255 255 255 / 14%); }
.public-trends h3 { margin: 0 0 6px; font-size: 1rem; }
.public-trends p { margin: 0; font-size: .8rem; line-height: 1.65; overflow-wrap: anywhere; color: rgb(255 255 255 / 88%); }
.trend-controls { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; }
.trend-controls label { display: grid; gap: 6px; font-size: .8rem; }
.trend-controls select { padding: 8px; color: inherit; background: #182033; }
.trend-controls .trend-check { display: flex; align-items: center; min-height: 44px; }
.trend-summary { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.trend-summary div { min-width: 0; padding: 10px; border-radius: 12px; background: rgb(255 255 255 / 4%); }
.trend-summary dt { font-size: .75rem; margin-bottom: 6px; }
.trend-summary dd { margin: 0; font-size: .9rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.trend-table-wrap { max-height: 280px; overflow: auto; }
.public-trends table { width: 100%; border-collapse: collapse; font-size: .8rem; font-variant-numeric: tabular-nums; }
.public-trends caption { text-align: left; padding-bottom: 10px; }
.public-trends :is(th, td) { text-align: left; padding: 8px; border-bottom: 1px solid rgb(255 255 255 / 12%); }
.public-trends :is(select, input, .trend-table-wrap):focus-visible { outline: 2px solid #a5b4fc; outline-offset: 3px; }
@media (max-width: 400px) { .trend-summary { grid-template-columns: 1fr; } }
</style>
