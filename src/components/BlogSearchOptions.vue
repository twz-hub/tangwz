<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  blogSearchPresetShareUrl, describeFilters, matchLabels, orderLabels, popularTitleWords, presetKey, presetLimit, readPresets, scopeLabels, searchKey, titleSampleLimit,
  type BlogFilters, type SearchClause, type SearchPreset, type SearchScope,
} from '@/lib/blog-search-filters'

const props = defineProps<{
  filters: BlogFilters
  decode: (value: string) => SearchClause[]
  tags: { name: string; count: number }[]
  posts?: { slug: string; title: string }[]
  history?: string[]
  canUndo?: boolean
  sessionOnly?: boolean
}>()
const emit = defineEmits<{
  apply: [filters: BlogFilters, preset: boolean]
  remove: [entries: string[]]
  undo: []
}>()
const words = computed(() => popularTitleWords(props.posts ?? []))
const selected = ref<string[]>([])
const historyFilter = ref('')
const matchingHistory = computed(() => {
  const needle = searchKey(historyFilter.value.trim())
  return props.history?.filter(entry => searchKey(entry).includes(needle)) ?? []
})
watch(() => props.history, () => { selected.value = [] })
watch(() => props.filters, clearShare, { deep: true })
function toggleTerm(entry: string): void {
  selected.value = selected.value.includes(entry)
    ? selected.value.filter(item => item !== entry) : [...selected.value, entry]
}
function useKeyword(q: string, titleOnly = false): void {
  emit('apply', { ...props.filters, q, ...(titleOnly ? { in: 'title', match: 'phrase' } as const : {}) }, true)
  message.value = `已选用「${q}」，保留标签、合集、收藏和附加条件。`
}
function removeSelected(): void {
  const entries = props.history?.filter(entry => selected.value.includes(entry))
  if (entries?.length) emit('remove', entries)
  selected.value = []
  historyFilter.value = ''
}
const field = ref<SearchScope>('all')
const term = ref('')
const exclude = ref(false)
const name = ref('')
const message = ref('')
const presets = ref<SearchPreset[]>([])
const editing = ref<SearchPreset>()
const draftName = ref('')
const replaceFilters = ref(false)
const share = ref<{ name: string; link: string; message: string; copying: boolean }>()
const defaultPreset = computed(() => presets.value.find(row => row.default))
const deletion = shallowRef<{ name: string; isDefault: boolean; filters: string; confirm: () => void }>()
const undoDeletion = shallowRef<{ before: SearchPreset[]; after: string }>()
let lastRead: string | null = null
let disposed = false
onBeforeUnmount(() => { disposed = true; undoDeletion.value = undefined; deletion.value = undefined })

function setDefault(preset: SearchPreset): void {
  const next = presets.value.map(row => {
    const { default: _default, ...rest } = row
    return row.name === preset.name && !preset.default ? { ...rest, default: true as const } : rest
  })
  persist(next)
}
function previewDelete(preset: SearchPreset): void {
  editing.value = undefined
  clearShare()
  const plan: { name: string; isDefault: boolean; filters: string; confirm: () => void } = {
    name: preset.name, isDefault: !!preset.default, filters: describeFilters(preset), confirm: () => {
    if (disposed || deletion.value !== plan || !presets.value.includes(preset)) return
    const before = presets.value
    if (persist(before.filter(row => row !== preset))) {
      undoDeletion.value = { before, after: lastRead! }
      message.value = `已删除「${preset.name}」${preset.default ? '并取消默认标记' : ''}；未改变当前筛选。`
    }
  } }
  deletion.value = plan
}
function undoDelete(): void {
  const pending = undoDeletion.value
  if (disposed || !pending) return
  // persist rechecks the exact stored revision; never overwrite another tab's changes.
  try {
    if (window.localStorage.getItem(presetKey) !== pending.after) {
      undoDeletion.value = undefined
      loadPresets()
      message.value = '方案已在其他页面更改，撤销已取消；请重新核对。'
      return
    }
  } catch {
    message.value = '无法核对方案存储，本次撤销未写入。'
    return
  }
  if (persist(pending.before)) message.value = '已恢复删除前的方案与默认标记；当前筛选不变。'
}

function clearShare(): void {
  share.value = undefined
}
function sharePreset(preset: SearchPreset): void {
  if (share.value?.name === preset.name) return clearShare()
  const link = blogSearchPresetShareUrl(preset, window.location.origin)
  share.value = { name: preset.name, link, copying: false, message: link ? '' : '无法生成分享链接，请检查方案内容或缩短筛选条件。' }
}
async function copyShareLink(): Promise<void> {
  const current = share.value
  if (!current?.link || current.copying) return
  current.copying = true
  current.message = ''
  try {
    await navigator.clipboard.writeText(current.link)
    current.message = '已复制筛选链接，链接不包含方案名称。'
  } catch {
    current.message = '无法自动复制，请从只读地址栏手动复制。'
  } finally { current.copying = false }
}

function editPreset(preset: SearchPreset): void {
  deletion.value = undefined
  editing.value = preset
  draftName.value = preset.name
  replaceFilters.value = false
  message.value = ''
}
function confirmEdit(): void {
  const original = editing.value
  if (!original || !draftName.value.trim() || !presets.value.includes(original)) return
  const next = { ...(replaceFilters.value ? props.filters : original), name: draftName.value.trim(),
    ...(original.default ? { default: true as const } : {}) }
  if (persist(presets.value.map(row => row === original ? next : row))) editing.value = undefined
}
function loadPresets(): void {
  clearShare()
  editing.value = undefined
  deletion.value = undefined
  undoDeletion.value = undefined
  try {
    lastRead = window.localStorage.getItem(presetKey)
    presets.value = readPresets(lastRead, props.decode)
  } catch { message.value = '无法读取本机方案，仍可直接筛选。' }
}
loadPresets()

function change(patch: Partial<BlogFilters>): void {
  message.value = ''
  emit('apply', { ...props.filters, ...patch }, false)
}
function addClause(): void {
  const value = term.value.trim()
  const next = [...props.filters.where, { field: field.value, value, excluded: exclude.value }]
  if (props.filters.where.some(row => row.field === field.value && row.excluded === exclude.value && searchKey(row.value) === searchKey(value))) {
    message.value = '这条条件已经添加。'
    return
  }
  const where = props.decode(JSON.stringify(next))
  if (where.length !== next.length) {
    message.value = '条件需为 1–80 字，最多 8 条。若分享地址过长，请缩短条件。'
    return
  }
  change({ where })
  term.value = ''
  exclude.value = false
}
function onEnter(event: KeyboardEvent, action: () => void): void {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.repeat
    || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  action()
}
function persist(next: SearchPreset[]): boolean {
  if (disposed) return false
  try {
    const raw = JSON.stringify(next)
    const rows = readPresets(raw, props.decode)
    if (rows.length !== next.length) {
      message.value = '请检查方案名称、关键词和条件长度，每个方案需有不同名称。'
      return false
    }
    if (window.localStorage.getItem(presetKey) !== lastRead) {
      undoDeletion.value = undefined
      loadPresets()
      message.value = '其他页面已更新方案，请核对后重试。'
      return false
    }
    const canonical = JSON.stringify(rows)
    window.localStorage.setItem(presetKey, canonical)
    lastRead = canonical
    presets.value = rows
    clearShare()
    editing.value = undefined
    deletion.value = undefined
    undoDeletion.value = undefined
    message.value = '本机方案已更新。'
    return true
  } catch {
    message.value = '存储不可用，本次修改未保存。'
    return false
  }
}
function save(): void {
  if (presets.value.length >= presetLimit || !name.value.trim()) return
  if (persist([...presets.value, { ...props.filters, name: name.value.trim() }])) name.value = ''
}
function applyPreset(preset: SearchPreset): void {
  if (disposed) return
  const { name: _, default: __, ...filters } = preset
  emit('apply', { ...filters, where: preset.where.map(row => ({ ...row })) }, true)
  term.value = ''
  message.value = `已应用「${preset.name}」，仅筛选已加载摘要。`
}
</script>

<template>
  <section class="options" aria-label="组合筛选">
    <div class="fields">
      <label>关键词匹配
        <select :value="filters.match" @change="change({ match: ($event.target as HTMLSelectElement).value as BlogFilters['match'] })">
          <option v-for="(label, key) in matchLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label>搜索范围
        <select :value="filters.in" @change="change({ in: ($event.target as HTMLSelectElement).value as SearchScope })">
          <option v-for="(label, key) in scopeLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label>结果排序
        <select :value="filters.sort" @change="change({ sort: ($event.target as HTMLSelectElement).value as BlogFilters['sort'] })">
          <option v-for="(label, key) in orderLabels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
    </div>
    <p>在顶部搜索框输入关键词。全部词和任一词按空格拆分，完整词句支持高亮。其他条件须同时满足。</p>
    <fieldset>
      <legend>标题热门词</legend>
      <p>取已加载{{ filters.saved ? '收藏' : '文章' }}的前 {{ Math.min(posts?.length ?? 0, titleSampleLimit) }} 篇，按含词标题篇数排列，最多 8 个。点词改为标题完整词句搜索，保留其他条件，不记入历史。</p>
      <div v-if="words.length" class="row">
        <button v-for="item in words" :key="item.word" type="button" @click="useKeyword(item.word, true)">
          {{ item.word }} · {{ item.count }} 篇
        </button>
      </div>
      <p v-else>还没有在两篇以上标题中出现的候选词。</p>
    </fieldset>
    <details class="history-manager">
      <summary>管理最近搜索（{{ history?.length ?? 0 }} / 6）</summary>
      <p v-if="sessionOnly" role="status">无法使用本机存储，改动只在本次浏览中保留。</p>
      <template v-if="history?.length">
        <label>查找记录 <input v-model="historyFilter" type="search" maxlength="80" placeholder="在最近搜索中查找" /></label>
        <p>点词沿用当前搜索范围，不改变历史顺序。改动查找词会保留已勾选的项目。</p>
        <ul aria-label="匹配的搜索记录">
          <li v-for="entry in matchingHistory" :key="entry" class="row">
            <label class="pick"><input type="checkbox" :checked="selected.includes(entry)" :aria-label="`选择记录：${entry}`" @change="toggleTerm(entry)" /></label>
            <button type="button" @click="useKeyword(entry)">{{ entry }}</button>
          </li>
        </ul>
        <p v-if="!matchingHistory.length">没有匹配的记录。</p>
        <p v-if="selected.length">将删除 {{ selected.join('、') }}</p>
        <div class="row">
          <button type="button" :disabled="!selected.length" @click="removeSelected">删除所选 {{ selected.length }} 条</button>
          <button type="button" :disabled="!selected.length" @click="selected = []">取消选择</button>
        </div>
      </template>
      <p v-else>最近没有搜索记录。</p>
      <button v-if="canUndo" type="button" @click="emit('undo')">撤销上次删除</button>
    </details>
    <div v-if="tags.length" class="row" role="group" aria-label="热门标签">
      热门标签 · 已加载篇数
      <button v-for="tag in tags.slice(0, 6)" :key="tag.name" type="button"
        @click="field = 'tags'; term = tag.name; exclude = false; addClause()">包含 {{ tag.name }}（{{ tag.count }}）</button>
    </div>
    <fieldset>
      <legend>附加条件 {{ filters.where.length }} / 8</legend>
      <div class="row">
        <label>字段<select v-model="field">
          <option v-for="(label, key) in scopeLabels" :key="key" :value="key">{{ label }}</option>
        </select></label>
        <label><input v-model="exclude" type="checkbox" /> 排除</label>
        <input v-model="term" maxlength="80" aria-label="匹配词句" placeholder="输入词句" @keydown="onEnter($event, addClause)" />
        <button type="button" :disabled="!term.trim() || filters.where.length >= 8" @click="addClause">添加条件</button>
      </div>
      <ul aria-label="当前组合条件">
        <li v-for="(item, i) in filters.where" :key="i" class="row">
          <span>{{ item.excluded ? '排除' : '包含' }} · {{ scopeLabels[item.field] }} · {{ item.value }}</span>
          <button type="button" :aria-label="`移除条件 ${i + 1}：${item.value}`" @click="change({ where: filters.where.filter((_, index) => index !== i) })">移除</button>
        </li>
      </ul>
    </fieldset>
    <p>复制地址栏可分享关键词、标签、合集、收藏开关和以上条件。收藏只看接收方本机记录，年月归档不随链接或方案保存。</p>
    <div class="row">
      <label>本机方案 {{ presets.length }} / {{ presetLimit }}
        <input v-model="name" maxlength="32" placeholder="给筛选组合起名" @keydown="onEnter($event, save)" />
      </label>
      <button type="button" :disabled="!name.trim() || presets.length >= presetLimit" @click="save">保存当前筛选</button>
    </div>
    <p>名称最多 32 字，同名（含全半角和大小写差异）不能重复。默认只是本机快捷入口，打开面板不自动应用，不覆盖地址栏或当前筛选；更换默认也不会发起搜索。</p>
    <div v-if="defaultPreset" class="row" aria-label="默认搜索方案">
      <span>默认方案：{{ defaultPreset.name }}</span>
      <button type="button" @click="applyPreset(defaultPreset)">应用默认方案</button>
      <button type="button" @click="setDefault(defaultPreset)">取消默认方案</button>
    </div>
    <section v-if="deletion" aria-label="删除方案预览" class="share-preset">
      <p>即将删除「{{ deletion.name }}」{{ deletion.isDefault ? '，同时取消默认标记' : '' }}。只删除此本机方案，不清空历史、收藏或当前筛选。</p>
      <p>{{ deletion.filters }}</p>
      <div class="row">
        <button type="button" v-bind="{ onClick: deletion.confirm }">确认删除方案</button>
        <button type="button" @click="deletion = undefined">取消删除方案</button>
      </div>
    </section>
    <button v-if="undoDeletion" type="button" @click="undoDelete">撤销删除方案</button>
    <ul v-if="presets.length" aria-label="已保存方案">
      <li v-for="preset in presets" :key="preset.name" class="preset">
        <div class="row">
          <button type="button" @click="applyPreset(preset)">{{ preset.name }}</button>
          <button type="button" :aria-label="`编辑方案：${preset.name}`" @click="editPreset(preset)">编辑</button>
          <button type="button" :aria-label="`分享方案：${preset.name}`" :aria-expanded="share?.name === preset.name"
            @click="sharePreset(preset)">分享链接</button>
          <button type="button" :aria-label="`设为默认方案：${preset.name}`" :aria-pressed="!!preset.default" @click="setDefault(preset)">{{ preset.default ? '默认 · 取消' : '设为默认' }}</button>
          <button type="button" :aria-label="`删除方案：${preset.name}`" @click="previewDelete(preset)">删除</button>
        </div>
        <div v-if="share && share.name === preset.name" class="share-preset">
          <p>接收方能看到链接中的关键词和筛选条件。链接不含方案名称、本机收藏数据或搜索历史。收藏结果取决于接收方的本机记录。</p>
          <label>筛选分享链接 <input readonly :value="share.link" @focus="($event.target as HTMLInputElement).select()" /></label>
          <button type="button" :disabled="!share.link || share.copying" @click="copyShareLink">{{ share.copying ? '正在复制…' : '复制链接' }}</button>
          <p v-if="share.message" role="status">{{ share.message }}</p>
        </div>
        <p>{{ describeFilters(preset) }}</p>
        <fieldset v-if="editing === preset">
          <legend>编辑「{{ preset.name }}」</legend>
          <label>方案名称 <input v-model="draftName" maxlength="32" /></label>
          <label class="pick"><input v-model="replaceFilters" type="checkbox" /> 同时用当前筛选替换原条件</label>
          <p v-if="replaceFilters">即将保存的条件 · {{ describeFilters(filters) }}</p>
          <div class="row">
            <button type="button" :disabled="!draftName.trim()" @click="confirmEdit">确认更新方案</button>
            <button type="button" @click="editing = undefined">取消编辑</button>
          </div>
        </fieldset>
      </li>
    </ul>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.options, fieldset { display: grid; min-width: 0; gap: 12px; padding: 14px; border: 1px solid var(--blog-line); border-radius: 14px; }
.options { font-size: 14px; color: var(--blog-ink-strong); background: rgb(10 20 42 / 68%); overflow-wrap: anywhere; }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: 10px; }
.fields label { display: grid; gap: 5px; }
.history-manager summary { cursor: pointer; line-height: 1.6; padding-block: 12px; }
.history-manager[open] > * + * { margin-top: 8px; }
.pick { display: inline-flex; min-width: 44px; min-height: 44px; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.preset { display: grid; gap: 6px; min-width: 0; padding-block: 10px; border-top: 1px solid var(--blog-line); }
.preset p { font-size: 13px; }
.share-preset { display: grid; min-width: 0; gap: 8px; padding: 10px; border: 1px solid var(--blog-line); border-radius: 10px; }
.share-preset label { display: grid; min-width: 0; gap: 6px; overflow-wrap: anywhere; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.row + .row { margin-top: 6px; }
p { line-height: 1.65; }
ul { padding: 0; }
label, input, select, button { min-width: 0; max-width: 100%; }
input:not([type=checkbox]), select, button { border: 1px solid var(--blog-line); border-radius: 10px; font: inherit; color: inherit; background: #182339; min-height: 44px; padding: 8px 12px; }
button { cursor: pointer; overflow-wrap: anywhere; }
button:disabled { opacity: .65; cursor: default; }
button:hover:not(:disabled) { background: #303d59; }
:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
