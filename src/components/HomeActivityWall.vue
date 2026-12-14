<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { safeStorage } from '@/utils'
import type { PostSummary } from '@/lib/api'
import { resolveProfile } from '@/composables/useSiteConfig'
import { buildHomeActivityWall, filterHomeActivityWall, homeActivityWallMonths, homeActivityWallDay, homeActivityWallFacets, serializeHomeActivityExport } from '@/lib/home-activity-wall'

const props = defineProps<{
  posts: PostSummary[]
  moments: { id: number; author: string; content: string; created_at: number }[]
  postsReadAt?: number
  postsStatus: 'loading' | 'ready' | 'empty' | 'error'
  profileKey: string
}>()
const id = useId()
const kind = ref<'all' | 'posts' | 'moments'>('all')
const author = ref<'all' | 'tangwz' | 'lixq'>('all')
const order = ref<'newest' | 'oldest'>('newest')
const month = ref('all')
const day = ref('all')
const query = ref('')
const viewName = ref('')
interface SavedActivityView {
  id: string
  name: string
  kind: 'all' | 'posts' | 'moments'
  author: 'all' | 'tangwz' | 'lixq'
  order: 'newest' | 'oldest'
  month: string
  day: string
  query: string
}
const activeProfileKey = computed(() => props.profileKey === 'lixq' ? 'lixq' : 'tangwz')
const savedViews = ref<SavedActivityView[]>(loadSavedViews(activeProfileKey.value))
const savedViewsKey = computed(() => `tangwz:home-activity-views:${activeProfileKey.value}`)
const savedViewsNotice = ref('')
function loadSavedViews(profile: string): SavedActivityView[] {
  try {
    const value: unknown = JSON.parse(safeStorage.get(`tangwz:home-activity-views:${profile}`) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter((item): item is SavedActivityView => Boolean(item) && typeof item === 'object'
      && typeof item.id === 'string' && typeof item.name === 'string'
      && ['all', 'posts', 'moments'].includes(item.kind)
      && ['all', 'tangwz', 'lixq'].includes(item.author)
      && ['newest', 'oldest'].includes(item.order)
      && typeof item.month === 'string' && typeof item.day === 'string'
      && typeof item.query === 'string' && item.name.length <= 32 && item.query.length <= 120).slice(0, 8)
  } catch { return [] }
}
function persistSavedViews(next: SavedActivityView[]): void {
  const bounded = next.slice(0, 8)
  if (!safeStorage.set(savedViewsKey.value, JSON.stringify(bounded))) {
    savedViewsNotice.value = '本机存储不可用，视图仅保留到本次页面离开。'
  } else {
    savedViewsNotice.value = ''
  }
  savedViews.value = bounded
}
function saveCurrentView(): void {
  const name = viewName.value.trim().slice(0, 32)
  if (!name || savedViews.value.length >= 8) return
  const view: SavedActivityView = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name, kind: kind.value, author: author.value, order: order.value,
    month: month.value, day: day.value, query: query.value,
  }
  persistSavedViews([...savedViews.value, view])
  viewName.value = ''
}
function applySavedView(view: SavedActivityView): void {
  kind.value = view.kind
  author.value = view.author
  order.value = view.order
  month.value = months.value.includes(view.month) ? view.month : 'all'
  day.value = entries.value.some(item => homeActivityWallDay(item.createdAt) === view.day) ? view.day : 'all'
  query.value = view.query
}
function deleteSavedView(id: string): void {
  persistSavedViews(savedViews.value.filter(view => view.id !== id))
}
watch(activeProfileKey, profile => { savedViews.value = loadSavedViews(profile) }, { flush: 'sync' })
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
const selection = computed(() => ({
  kind: kind.value, author: author.value, query: query.value,
  ...(month.value === 'all' ? {} : { month: month.value }),
  ...(day.value === 'all' ? {} : { day: day.value }),
}))
const facets = computed(() => homeActivityWallFacets(entries.value, selection.value))
function chooseMonth(value: string): void {
  if (value !== 'all' && !months.value.includes(value)) return
  month.value = value
  // An explicit switch to another month replaces an incompatible day, not the other filters.
  if (day.value !== 'all' && value !== 'all' && !day.value.startsWith(`${value}-`)) day.value = 'all'
}
function chooseDay(value: string): void {
  if (value === 'all' || facets.value.days.some(item => item.value === value)) day.value = value
}
function entryMonth(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
const visibleEntries = computed(() => filterHomeActivityWall(entries.value, selection.value)
  .sort((a, b) => (order.value === 'newest' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)))
const resultContext = computed(() => ({
  posts: visibleEntries.value.filter(item => item.kind === 'post').length,
  moments: visibleEntries.value.filter(item => item.kind === 'moment').length,
  authors: new Set(visibleEntries.value.map(item => item.author)).size,
  days: new Set(visibleEntries.value.map(item => homeActivityWallDay(item.createdAt))).size,
}))
const exportHref = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(serializeHomeActivityExport(visibleEntries.value))}`)
const selectedFilters = computed(() => [
  ...(kind.value === 'all' ? [] : [{ key: 'kind', label: kind.value === 'posts' ? '类型：文章' : '类型：动态' }]),
  ...(author.value === 'all' ? [] : [{ key: 'author', label: `作者：${resolveProfile(author.value).name}` }]),
  ...(month.value === 'all' ? [] : [{ key: 'month', label: `月份：${month.value}` }]),
  ...(day.value === 'all' ? [] : [{ key: 'day', label: `发布日：${day.value}` }]),
  ...(!query.value ? [] : [{ key: 'query', label: `文字：${query.value}` }]),
])
const recoveryChoices = computed(() => {
  if (visibleEntries.value.length) return []
  return selectedFilters.value.map(filter => {
    const relaxed = { ...selection.value, [filter.key]: filter.key === 'query' ? '' : filter.key === 'kind' || filter.key === 'author' ? 'all' : undefined }
    return { ...filter, count: filterHomeActivityWall(entries.value, relaxed).length }
  }).filter(item => item.count > 0)
})
function removeFilter(key: string): void {
  if (key === 'kind') kind.value = 'all'
  if (key === 'author') author.value = 'all'
  if (key === 'month') month.value = 'all'
  if (key === 'day') day.value = 'all'
  if (key === 'query') query.value = ''
}

// Keep a deliberate empty combination, but do not retain authors absent from the loaded page.
watch(entries, (items) => {
  if (!items.length) resetFilters()
  else {
    if (author.value !== 'all' && !items.some(item => item.author === author.value)) author.value = 'all'
    if (month.value !== 'all' && !homeActivityWallMonths(items).includes(month.value)) month.value = 'all'
    if (day.value !== 'all' && !items.some(item => homeActivityWallDay(item.createdAt) === day.value)) day.value = 'all'
  }
}, { flush: 'sync' })

function resetFilters(): void {
  kind.value = 'all'
  author.value = 'all'
  order.value = 'newest'
  month.value = 'all'
  day.value = 'all'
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
  if (!value) chooseMonth('all')
  else if (/^\d{4,}-(0[1-9]|1[0-2])$/u.test(value) && months.value.includes(value)) chooseMonth(value)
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
      <button type="button" :disabled="kind === 'all' && author === 'all' && order === 'newest' && month === 'all' && day === 'all' && !query" @click="resetFilters">清除搜索、筛选与排序</button>
      <a v-if="visibleEntries.length" class="activity-export" :href="exportHref" download="tangwz-home-activity.json">下载当前筛选结果（{{ visibleEntries.length }}）</a>
    </div>
    <section class="activity-saved-views" aria-label="保存的活动墙视图">
      <form class="activity-view-save" @submit.prevent="saveCurrentView">
        <label :for="`${id}-view-name`">为当前组合命名
          <input :id="`${id}-view-name`" :value="viewName" maxlength="32" autocomplete="off" placeholder="例如：只看冬天的文章" @input="viewName = ($event.target as HTMLInputElement).value.slice(0, 32)">
        </label>
        <button type="submit" :disabled="!viewName.trim() || savedViews.length >= 8">保存当前筛选</button>
        <span>{{ savedViews.length }} / 8 个本机视图</span>
      </form>
      <ul v-if="savedViews.length" class="activity-view-list" aria-label="已保存视图">
        <li v-for="view in savedViews" :key="view.id">
          <button type="button" @click="applySavedView(view)">{{ view.name }}</button>
          <button type="button" :aria-label="`删除视图：${view.name}`" @click="deleteSavedView(view.id)">删除</button>
        </li>
      </ul>
      <p class="activity-scope">视图保存在本机当前主页身份下，最多 8 个；应用时只恢复筛选条件，不刷新或扩展公开数据。</p>
      <p v-if="savedViewsNotice" class="activity-state" role="status">{{ savedViewsNotice }}</p>
    </section>
    <div class="activity-explorer">
      <nav class="activity-sources" aria-label="按内容类型浏览本次片段">
        <button v-for="source in sourceChoices" :key="source.value" :data-activity-kind="source.value" type="button" :aria-pressed="kind === source.value" :aria-controls="`${id}-results`" @click="kind = source.value">
          <strong>{{ source.label }}</strong><small>{{ source.detail }}</small>
          <small>匹配 {{ facets.kinds[source.value] }} 条</small>
        </button>
      </nav>
      <div class="activity-months" role="group" aria-label="按作者浏览本次片段">
        <button type="button" data-activity-author="all" :aria-pressed="author === 'all'" :aria-controls="`${id}-results`" @click="author = 'all'">全部作者 · 匹配 {{ facets.authors.all }} 条</button>
        <button v-for="value in authors" :key="value" type="button" :data-activity-author="value" :aria-pressed="author === value" :aria-controls="`${id}-results`" @click="author = value">{{ resolveProfile(value).name }} · 匹配 {{ facets.authors[value] }} 条</button>
      </div>
      <p class="activity-scope">类型、作者按钮的匹配数保留其他筛选条件，仅替换本组选择；与上方固定的本次数量不同，零匹配仍可选。</p>
      <div v-if="months.length" class="activity-months" role="group" aria-label="按发布月份定位本次片段" :aria-describedby="`${id}-month-index-scope`">
        <button type="button" :aria-pressed="month === 'all'" :aria-controls="`${id}-results`" @click="chooseMonth('all')">全部月份</button>
        <button v-for="item in monthMatches" :key="item.value" type="button" :aria-pressed="month === item.value" :aria-controls="`${id}-results`" @click="chooseMonth(item.value)">{{ item.value }} · 匹配 {{ item.count }} 条</button>
      </div>
      <p :id="`${id}-month-index-scope`" class="activity-scope">月份索引与类型、作者和文字搜索联动；匹配数不受当前月份或发布日限制。切换到其他月份会解除不属于该月的发布日，保留其余条件。零匹配月份仍可选，不会请求历史。</p>
      <div v-if="facets.days.length || day !== 'all'" class="activity-months" role="group" aria-label="同日公开片段" :aria-describedby="`${id}-day-scope`">
        <button type="button" :aria-pressed="day === 'all'" :aria-controls="`${id}-results`" @click="chooseDay('all')">不限发布日</button>
        <button v-for="item in facets.days" :key="item.value" type="button" :data-activity-day="item.value" :aria-pressed="day === item.value" :aria-controls="`${id}-results`" @click="chooseDay(item.value)">{{ item.value }} · {{ item.count }} 条（文章 {{ item.posts }} / 动态 {{ item.moments }}）</button>
      </div>
      <p :id="`${id}-day-scope`" class="activity-scope">同日片段按本机日期合并两种来源，仅列符合类型、作者、月份和文字条件的发布日；不受当前发布日选择限制。相同文字不视为同一记录。</p>
      <div v-if="selectedFilters.length" class="activity-months" role="group" aria-label="当前筛选，可逐项移除">
        <button v-for="filter in selectedFilters" :key="filter.key" type="button" :data-remove-filter="filter.key" :aria-controls="`${id}-results`" @click="removeFilter(filter.key)">移除{{ filter.label }}</button>
      </div>
      <nav v-if="recoveryChoices.length" class="activity-months" aria-label="保留其他条件的空结果恢复">
        <button v-for="choice in recoveryChoices" :key="choice.key" type="button" :data-recover-filter="choice.key" :aria-controls="`${id}-results`" @click="removeFilter(choice.key)">仅移除{{ choice.label }}，显示 {{ choice.count }} 条</button>
      </nav>
    </div>
    <p :id="`${id}-month-scope`" class="activity-scope">月份按本机时区计算，仅接受本次已读取片段实际覆盖的月份；不会补载历史。{{ months.length ? `本次可选月份：${months.join('、')}。` : '' }}</p>
    <p :id="`${id}-search-scope`" class="activity-scope">仅匹配本次片段的标题与文字摘录，不搜索全文或更早历史；忽略大小写与全半角差异，不会发起请求。</p>
    <p v-if="postsStatus === 'loading'" class="activity-state" role="status">文章摘要仍在读取，已读取的公开片段可继续浏览。</p>
    <p v-else-if="postsStatus === 'error'" class="activity-state" role="status">文章摘要暂时无法读取，已读取的公开片段仍保留。</p>
    <p v-else-if="postsStatus === 'empty'" class="activity-state" role="status">本次没有公开文章摘要。</p>
    <p v-if="entries.length" class="activity-state" role="status">本次 {{ entries.length }} 条可展示片段中，筛选显示 {{ visibleEntries.length }} 条；{{ month !== 'all' ? `已按本机月份 ${month} 筛选；` : '' }}{{ query ? '已应用文字搜索；' : '' }}{{ order === 'newest' ? '最新发布优先' : '最早发布优先' }}。</p>
    <p v-if="entries.length" class="activity-state" role="status">当前结果：文章 {{ resultContext.posts }} 篇、动态 {{ resultContext.moments }} 条；涉及 {{ resultContext.authors }} 位作者、{{ resultContext.days }} 个发布日。</p>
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
.activity-export { display: inline-flex; min-height: 44px; align-items: center; color: var(--home-ink-strong); overflow-wrap: anywhere; }
.activity-saved-views { display: grid; gap: var(--home-space-2); margin-block: var(--home-space-4); padding-block: var(--home-space-3); border-block: 1px solid var(--home-ink-line); }
.activity-view-save { display: flex; flex-wrap: wrap; align-items: end; gap: var(--home-space-2); }
.activity-view-save label { display: grid; flex: 1 1 220px; gap: var(--home-space-1); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.activity-view-save > span { align-self: center; color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.activity-view-list { display: flex; flex-wrap: wrap; gap: var(--home-space-2); margin: 0; padding: 0; list-style: none; }
.activity-view-list li { display: flex; gap: var(--home-space-1); }
.activity-view-list button { min-height: 44px; }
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
