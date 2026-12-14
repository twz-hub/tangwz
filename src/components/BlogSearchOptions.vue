<script setup lang="ts">
import { ref } from 'vue'
import {
  matchLabels, orderLabels, presetKey, presetLimit, readPresets, scopeLabels, searchKey,
  type BlogFilters, type SearchClause, type SearchPreset, type SearchScope,
} from '@/lib/blog-search-filters'

const props = defineProps<{
  filters: BlogFilters
  decode: (value: string) => SearchClause[]
  tags: { name: string; count: number }[]
}>()
const emit = defineEmits<{ apply: [filters: BlogFilters, preset: boolean] }>()
const field = ref<SearchScope>('all')
const term = ref('')
const exclude = ref(false)
const name = ref('')
const message = ref('')
const presets = ref<SearchPreset[]>([])
let lastRead: string | null = null

function loadPresets(): void {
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
  try {
    const raw = JSON.stringify(next)
    const rows = readPresets(raw, props.decode)
    if (rows.length !== next.length) {
      message.value = '请检查方案名称、关键词和条件长度，每个方案需有不同名称。'
      return false
    }
    if (window.localStorage.getItem(presetKey) !== lastRead) {
      loadPresets()
      message.value = '其他页面已更新方案，请核对后重试。'
      return false
    }
    window.localStorage.setItem(presetKey, raw)
    lastRead = raw
    presets.value = rows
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
  emit('apply', { ...preset, where: preset.where.map(row => ({ ...row })) }, true)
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
    <ul v-if="presets.length" aria-label="已保存方案">
      <li v-for="preset in presets" :key="preset.name" class="row">
        <button type="button" @click="applyPreset(preset)">{{ preset.name }}</button>
        <button type="button" :aria-label="`删除方案：${preset.name}`" @click="persist(presets.filter(row => row.name !== preset.name))">删除</button>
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
