<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { PostSummary } from '@/lib/api'
import { resolveProfile } from '@/composables/useSiteConfig'
import { buildHomeActivityWall, filterHomeActivityWall, homeActivityWallMonths } from '@/lib/home-activity-wall'

const props = defineProps<{
  posts: PostSummary[]
  moments: { id: number; author: string; content: string; created_at: number }[]
  postsReadAt?: number
  postsStatus: 'loading' | 'ready' | 'empty' | 'error'
}>()
const id = useId()
const kind = ref<'all' | 'posts' | 'moments'>('all')
const author = ref<'all' | 'tangwz' | 'lixq'>('all')
const order = ref<'newest' | 'oldest'>('newest')
const month = ref('all')
const query = ref('')
const postsReceiptDate = computed(() => {
  if (props.postsStatus === 'loading' || props.postsStatus === 'error' || props.postsReadAt === undefined) return null
  const date = new Date(props.postsReadAt)
  return Number.isFinite(date.getTime()) ? date : null
})
const entries = computed(() => buildHomeActivityWall(props.posts, props.moments))
const postCount = computed(() => entries.value.filter(entry => entry.kind === 'post').length)
const authors = computed(() => (['tangwz', 'lixq'] as const)
  .filter(value => entries.value.some(entry => entry.author === value)))
const months = computed(() => homeActivityWallMonths(entries.value))
const sourceChoices = [
  { value: 'all', label: '全部片段', detail: '文章与公开动态合排' },
  { value: 'posts', label: '只看文章', detail: '前往博客继续阅读' },
  { value: 'moments', label: '只看动态', detail: '前往情侣空间查看' },
] as const
// 月份索引与类型／作者／文字联动，但不使用当前月份，避免选中后其他月份消失。
const monthMatches = computed(() => {
  const items = filterHomeActivityWall(entries.value, { kind: kind.value, author: author.value, query: query.value })
  return months.value.map(value => ({ value, count: filterHomeActivityWall(items, { kind: 'all', author: 'all', month: value }).length }))
})
function chooseMonth(value: string): void {
  if (value === 'all' || months.value.includes(value)) month.value = value
}
function entryMonth(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
const visibleEntries = computed(() => filterHomeActivityWall(entries.value, {
  kind: kind.value, author: author.value, query: query.value,
  ...(month.value === 'all' ? {} : { month: month.value }),
}).sort((a, b) => (order.value === 'newest' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)))

// Keep a deliberate empty combination, but do not retain authors absent from the loaded page.
watch(entries, (items) => {
  if (!items.length) resetFilters()
  else {
    if (author.value !== 'all' && !items.some(item => item.author === author.value)) author.value = 'all'
    if (month.value !== 'all' && !homeActivityWallMonths(items).includes(month.value)) month.value = 'all'
  }
}, { flush: 'sync' })

function resetFilters(): void {
  kind.value = 'all'
  author.value = 'all'
  order.value = 'newest'
  month.value = 'all'
  query.value = ''
}
function changeQuery(event: Event): void {
  query.value = (event.target as HTMLInputElement).value.slice(0, 120).replace(/[\ud800-\udbff]$/, '')
}
function changeOrder(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'newest' || value === 'oldest') order.value = value
}
function changeMonth(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = input.value
  if (!value) month.value = 'all'
  else if (/^\d{4,}-(0[1-9]|1[0-2])$/u.test(value) && months.value.includes(value)) month.value = value
  else input.value = month.value === 'all' ? '' : month.value
}
function changeKind(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'all' || value === 'posts' || value === 'moments') kind.value = value
}
function changeAuthor(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'all' || authors.value.some(item => item === value)) author.value = value as typeof author.value
}
function dateLabel(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <section class="activity-wall" aria-label="公开活动墙" :aria-describedby="`${id}-scope`" :aria-busy="postsStatus === 'loading'">
    <p :id="`${id}-scope`" class="activity-scope">仅筛选本次已读取的最多 3 篇文章与 2 条公开动态，不代表完整历史；不会自动刷新或补页。首页不展示照片。类型数量为本次可展示片段数，不随筛选变化。排序依据内容发布时间，不是接收时间。</p>
    <p v-if="postsReceiptDate" class="activity-state">文章摘要接收于 <time :datetime="postsReceiptDate.toISOString()">{{ postsReceiptDate.toLocaleString() }}</time>（本机时间）。时间线按内容发布时间排序，不按接收时间排序。</p>
    <div class="activity-filters" role="group" aria-label="筛选本次公开片段">
      <label :for="`${id}-kind`">内容类型
        <select :id="`${id}-kind`" :value="kind" :aria-describedby="`${id}-scope`" @change="changeKind">
          <option value="all">全部类型（本次 {{ entries.length }} 条）</option>
          <option value="posts">博客文章（本次 {{ postCount }} 篇）</option>
          <option value="moments">公开动态（本次 {{ entries.length - postCount }} 条）</option>
        </select>
      </label>
      <label :for="`${id}-author`">作者
        <select :id="`${id}-author`" :value="author" :aria-describedby="`${id}-scope`" @change="changeAuthor">
          <option value="all">全部作者</option>
          <option v-for="value in authors" :key="value" :value="value">{{ resolveProfile(value).name }}</option>
        </select>
      </label>
      <label :for="`${id}-order`">排列顺序
        <select :id="`${id}-order`" :value="order" :aria-describedby="`${id}-scope`" @change="changeOrder">
          <option value="newest">最新发布优先</option>
          <option value="oldest">最早发布优先</option>
        </select>
      </label>
      <label :for="`${id}-query`">片段文字搜索
        <input :id="`${id}-query`" type="search" :value="query" maxlength="120" :aria-describedby="`${id}-search-scope`" @input="changeQuery">
      </label>
      <label :for="`${id}-month`">发布时间月份（留空为全部）
        <input :id="`${id}-month`" type="month" :value="month === 'all' ? '' : month" :min="months.at(-1)" :max="months[0]" :aria-describedby="`${id}-month-scope`" @change="changeMonth">
      </label>
      <button type="button" :disabled="kind === 'all' && author === 'all' && order === 'newest' && month === 'all' && !query" @click="resetFilters">清除搜索、筛选与排序</button>
    </div>
    <div class="activity-explorer">
      <nav class="activity-sources" aria-label="按内容类型浏览本次片段">
        <button v-for="source in sourceChoices" :key="source.value" type="button" :aria-pressed="kind === source.value" :aria-controls="`${id}-results`" @click="kind = source.value">
          <strong>{{ source.label }}</strong><small>{{ source.detail }}</small>
        </button>
      </nav>
      <div v-if="months.length" class="activity-months" role="group" aria-label="按发布月份定位本次片段" :aria-describedby="`${id}-month-index-scope`">
        <button type="button" :aria-pressed="month === 'all'" :aria-controls="`${id}-results`" @click="chooseMonth('all')">全部月份</button>
        <button v-for="item in monthMatches" :key="item.value" type="button" :aria-pressed="month === item.value" :aria-controls="`${id}-results`" @click="chooseMonth(item.value)">{{ item.value }} · 匹配 {{ item.count }} 条</button>
      </div>
      <p :id="`${id}-month-index-scope`" class="activity-scope">月份索引与类型、作者和文字搜索联动；匹配数不受当前月份限制。零匹配月份仍可选，不会扩大筛选或请求历史。</p>
    </div>
    <p :id="`${id}-month-scope`" class="activity-scope">月份按本机时区计算，仅接受本次已读取片段实际覆盖的月份；不会补载历史。{{ months.length ? `本次可选月份：${months.join('、')}。` : '' }}</p>
    <p :id="`${id}-search-scope`" class="activity-scope">仅匹配本次片段的标题与文字摘录，不搜索全文或更早历史；忽略大小写与全半角差异，不会发起请求。</p>
    <p v-if="postsStatus === 'loading'" class="activity-state" role="status">文章摘要仍在读取，已读取的公开片段可继续浏览。</p>
    <p v-else-if="postsStatus === 'error'" class="activity-state" role="status">文章摘要暂时无法读取，已读取的公开片段仍保留。</p>
    <p v-else-if="postsStatus === 'empty'" class="activity-state" role="status">本次没有公开文章摘要。</p>
    <p v-if="entries.length" class="activity-state" role="status">本次 {{ entries.length }} 条可展示片段中，筛选显示 {{ visibleEntries.length }} 条；{{ month !== 'all' ? `已按本机月份 ${month} 筛选；` : '' }}{{ query ? '已应用文字搜索；' : '' }}{{ order === 'newest' ? '最新发布优先' : '最早发布优先' }}。</p>
    <div :id="`${id}-results`" class="activity-results">
    <ol v-if="visibleEntries.length" class="activity-list" role="list" :aria-label="`本次公开片段，按发布时间${order === 'newest' ? '从新到旧' : '从旧到新'}排列`">
      <li v-for="(entry, index) in visibleEntries" :key="entry.key">
        <h3 v-if="index === 0 || entryMonth(visibleEntries[index - 1]!.createdAt) !== entryMonth(entry.createdAt)" class="activity-month-heading">{{ entryMonth(entry.createdAt) }} <span>发布片段</span></h3>
        <article class="activity-card">
          <div class="activity-meta">
            <span>{{ entry.kind === 'post' ? '博客文章' : '情侣空间 · 公开动态' }}</span>
            <span>{{ resolveProfile(entry.author).name }}</span>
            <time :datetime="new Date(entry.createdAt).toISOString()">发布于 {{ dateLabel(entry.createdAt) }}</time>
          </div>
          <RouterLink class="activity-link" :to="entry.href">
            <h3>{{ entry.kind === 'post' ? entry.title : '公开动态' }}</h3>
            <span v-if="entry.kind === 'moment'" class="activity-destination">前往情侣空间</span>
          </RouterLink>
          <p v-if="entry.kind === 'moment' || entry.text" class="activity-excerpt">{{ entry.kind === 'moment' ? entry.title : entry.text }}</p>
        </article>
      </li>
    </ol>
    <p v-else-if="entries.length || postsStatus !== 'loading'" class="activity-state" role="status">{{ entries.length ? '本次已读取的片段中，没有符合当前筛选的内容。可清除筛选查看其他片段。' : '本次尚无可展示的公开片段。' }}</p>
    </div>
  </section>
</template>

<style scoped>
.activity-wall { min-width: 0; color: var(--home-ink); font-family: var(--home-font-body); overflow-wrap: anywhere; }
.activity-scope,.activity-state,.activity-meta,.activity-destination { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.activity-scope,.activity-state { margin: var(--home-space-2) 0; }
.activity-filters { display: flex; align-items: end; flex-wrap: wrap; gap: var(--home-space-3); margin: var(--home-space-4) 0; }
.activity-filters label { display: flex; flex: 1 1 140px; flex-direction: column; gap: var(--home-space-1); min-width: 0; max-width: 100%; font-size: var(--home-size-meta); }
select,button { min-width: 44px; min-height: 44px; max-width: 100%; padding: var(--home-space-2) var(--home-space-3); border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink-strong); font: inherit; }
select { width: 100%; color-scheme: dark; }
select option { background: #151824; color: #fff; }
button,input { white-space: normal; overflow-wrap: anywhere; cursor: pointer; }
input { min-width: 44px; min-height: 44px; max-width: 100%; width: 100%; padding: var(--home-space-2) var(--home-space-3); border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink-strong); font: inherit; }
input::placeholder { color: var(--home-ink-muted); }
button:disabled { color: var(--home-ink-muted); cursor: default; }
.activity-explorer { display: grid; gap: var(--home-space-3); margin-block: var(--home-space-4); }
.activity-sources { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--home-space-3); }
.activity-sources button { display: grid; gap: var(--home-space-2); text-align: left; min-width: 0; padding: var(--home-space-4); }
.activity-sources strong { font-size: var(--home-size-body); font-weight: 500; }
.activity-sources small { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.activity-months { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.activity-explorer button[aria-pressed='true'] { border-color: var(--home-accent-focus); box-shadow: inset 3px 0 var(--home-accent-focus); }
.activity-month-heading { margin: var(--home-space-5) 0 var(--home-space-2); color: var(--home-ink-strong); font-family: var(--home-font-mono); }
.activity-month-heading span { margin-left: var(--home-space-2); color: var(--home-ink-muted); font-family: var(--home-font-body); font-size: var(--home-size-meta); }
@media (max-width: 540px) { .activity-sources { grid-template-columns: minmax(0, 1fr); } }
.activity-list { list-style: none; margin: var(--home-space-4) 0 0; padding: 0; }
.activity-list li { min-width: 0; }
.activity-card { padding: var(--home-space-4) 0; border-top: 1px solid var(--home-ink-line); }
.activity-meta { display: flex; flex-wrap: wrap; gap: var(--home-space-1) var(--home-space-3); }
time { font-family: var(--home-font-mono); font-variant-numeric: tabular-nums; }
.activity-link { display: flex; align-items: center; flex-wrap: wrap; gap: var(--home-space-1) var(--home-space-3); min-width: 44px; min-height: 44px; border-radius: 4px; color: var(--home-ink-strong); }
h3 { margin: 0; min-width: 0; font-size: var(--home-size-body); font-weight: 500; line-height: var(--home-leading-body); }
.activity-excerpt { margin: var(--home-space-1) 0 0; white-space: pre-wrap; font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
:is(select,input,button,.activity-link):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 3px; }
button:not(:disabled):active,.activity-link:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  button:not(:disabled):hover,.activity-link:hover { color: var(--home-accent-soft); }
}
@media print {
  .activity-wall { color: #000; text-shadow: none; }
  .activity-wall :is(p,span,time,a,h3) { color: inherit; }
  .activity-filters { display: none; }
  .activity-explorer { display: none; }
  .activity-card { break-inside: avoid; border-color: #999; }
}
</style>
