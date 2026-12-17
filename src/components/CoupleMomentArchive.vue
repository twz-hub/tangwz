<script setup lang="ts">
import { computed, useId } from 'vue'
import DatePicker from '@/components/DatePicker.vue'
import {
  emptyMomentArchiveControls,
  hasMomentArchiveControls,
  momentArchiveMonthLabel,
  type MomentArchiveControls,
  type MomentArchiveProjection,
} from '@/lib/couple-moment-archive'

const props = defineProps<{
  modelValue: MomentArchiveControls
  projection: MomentArchiveProjection
  hasMore: boolean
  loading: boolean
  pageFailed: boolean
  authorLabel: string
  photosOnly: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: MomentArchiveControls]
  reset: []
  'clear-author': []
  'clear-photos': []
}>()
const id = useId()
const hasConditions = computed(() => hasMomentArchiveControls(props.modelValue)
  || Boolean(props.authorLabel) || props.photosOnly)
const shownMonths = computed(() => props.projection.months.slice(0, 12))
const hiddenMonthCount = computed(() => Math.max(0, props.projection.months.length - shownMonths.value.length))
const resultText = computed(() => props.projection.error
  ? '日期条件有误，未显示动态'
  : `当前显示 ${props.projection.visible.length} / ${props.projection.loadedCount} 条已加载动态`)
const searchHint = computed(() => props.modelValue.query.trim()
  ? '关键词已应用；以空格分隔的多个词必须全部出现。'
  : '输入词语后筛选本页已经读取的公开动态正文。')

function update(patch: Partial<MomentArchiveControls>): void {
  emit('update:modelValue', { ...props.modelValue, ...patch })
}

function onQuery(event: Event): void {
  update({ query: Array.from((event.target as HTMLInputElement).value).slice(0, 120).join('') })
}

function isDateRangeOpen(): boolean {
  return Boolean(props.modelValue.from || props.modelValue.to || props.modelValue.month)
}

function showDateRangeError(): boolean {
  return props.projection.error.length > 0
}

const dateDescription = computed(() => `${id}-scope${showDateRangeError() ? ` ${id}-error` : ''}`)
const monthDescription = computed(() => `${id}-month-note${showDateRangeError() ? ` ${id}-error` : ''}`)

function onMonth(event: Event): void {
  update({ month: (event.target as HTMLSelectElement).value })
}

function onOrder(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  update({ order: value === 'oldest' ? 'oldest' : 'newest' })
}

function reset(): void {
  emit('update:modelValue', emptyMomentArchiveControls())
  emit('reset')
}

function setMonth(month: string): void {
  update({ month: props.modelValue.month === month ? '' : month })
}

function hasMatchingMonth(key: string): boolean {
  return props.projection.months.some(month => month.key === key)
}
</script>

<template>
  <div class="moment-archive" role="group" :aria-labelledby="`${id}-title`" :aria-busy="loading">
    <div class="archive-heading">
      <h3 :id="`${id}-title`">已加载档案浏览</h3>
      <button v-if="hasConditions" class="archive-button" type="button" @click="reset">重置全部条件</button>
    </div>
    <p :id="`${id}-scope`" class="archive-scope">
      仅筛选当前已加载的公开动态，不搜索私密手账；月份与日期采用访客本地日历，不会自动加载更早记录。
    </p>
    <div class="form-row archive-search">
      <label class="archive-field">
        <span>正文关键词</span>
        <input
          :id="`${id}-query`"
          class="field"
          type="search"
          :value="modelValue.query"
          maxlength="120"
          placeholder="多个词以空格分隔，全部匹配"
          :aria-describedby="`${id}-scope ${id}-search-note`"
          @input="onQuery"
        />
        <span :id="`${id}-search-note`" class="archive-scope">{{ searchHint }}</span>
      </label>
      <label class="archive-field archive-order">
        <span>时间顺序</span>
        <select :id="`${id}-order`" class="field" :value="modelValue.order" @change="onOrder">
          <option value="newest">最新在前</option>
          <option value="oldest">最早在前</option>
        </select>
      </label>
    </div>
    <details class="archive-dates">
      <summary>按月份或日期查找<span v-if="isDateRangeOpen()"> · 已设置</span></summary>
      <div class="form-row archive-date-row" role="group" aria-label="动态日期区间，包含端点当天" :aria-describedby="dateDescription">
        <label class="archive-field">
          <span>开始日期（含当天）</span>
          <DatePicker
            class="field"
            :model-value="modelValue.from"
            label="动态开始日期（含当天）"
            placeholder="不限开始日期"
            @update:model-value="update({ from: $event })"
          />
        </label>
        <label class="archive-field">
          <span>结束日期（含当天）</span>
          <DatePicker
            class="field"
            :model-value="modelValue.to"
            label="动态结束日期（含当天）"
            placeholder="不限结束日期"
            @update:model-value="update({ to: $event })"
          />
        </label>
      </div>
      <label class="archive-field">
        <span>已加载月份</span>
        <select :id="`${id}-month`" class="field" :value="modelValue.month" :aria-describedby="monthDescription" @change="onMonth">
          <option value="">不限月份</option>
          <option v-if="modelValue.month && !hasMatchingMonth(modelValue.month)" :value="modelValue.month">
            {{ momentArchiveMonthLabel(modelValue.month) }}（{{ projection.error ? '日期条件无效' : '当前其他条件下无记录' }}）
          </option>
          <option v-for="month in projection.months" :key="month.key" :value="month.key">
            {{ month.label }} · {{ month.count }} 条
          </option>
        </select>
      </label>
      <p :id="`${id}-month-note`" class="archive-scope">月份数量沿用关键词、作者、照片和日期条件，不受所选月份影响；不补画没有记录的月份。</p>
      <div v-if="shownMonths.length" class="archive-months" role="group" aria-label="最近十二个命中月份">
        <button
          v-for="month in shownMonths"
          :key="month.key"
          type="button"
          class="archive-button"
          :aria-pressed="modelValue.month === month.key"
          :aria-label="`${month.label}，${month.count} 条已加载动态`"
          @click="setMonth(month.key)"
        >{{ month.label }} · {{ month.count }} 条</button>
      </div>
      <p v-if="hiddenMonthCount" class="archive-scope">快捷按钮另有 {{ hiddenMonthCount }} 个月未展开，可用上方下拉框选择全部命中月份。</p>
    </details>
    <ul v-if="hasConditions" class="archive-chips" aria-label="当前动态条件，点击可移除">
      <li v-if="modelValue.query.trim()"><button class="archive-button" type="button" :aria-label="`移除正文关键词：${modelValue.query}`" @click="update({ query: '' })">关键词：{{ modelValue.query }} ×</button></li>
      <li v-if="authorLabel"><button class="archive-button" type="button" :aria-label="`移除作者条件：${authorLabel}`" @click="emit('clear-author')">作者：{{ authorLabel }} ×</button></li>
      <li v-if="photosOnly"><button class="archive-button" type="button" @click="emit('clear-photos')">移除仅照片条件 ×</button></li>
      <li v-if="modelValue.month"><button class="archive-button" type="button" @click="update({ month: '' })">移除月份：{{ momentArchiveMonthLabel(modelValue.month) }} ×</button></li>
      <li v-if="modelValue.from"><button class="archive-button" type="button" @click="update({ from: '' })">移除开始：{{ modelValue.from }} ×</button></li>
      <li v-if="modelValue.to"><button class="archive-button" type="button" @click="update({ to: '' })">移除结束：{{ modelValue.to }} ×</button></li>
      <li v-if="modelValue.order !== 'newest'"><button class="archive-button" type="button" @click="update({ order: 'newest' })">恢复最新在前 ×</button></li>
    </ul>
    <p v-if="projection.error" :id="`${id}-error`" class="archive-error" role="alert">{{ projection.error }}</p>
    <p class="archive-result" role="status" aria-live="polite" aria-atomic="true">{{ resultText }}</p>
    <p v-if="projection.firstDay" class="archive-scope">本次加载日期跨度 {{ projection.firstDay }} 至 {{ projection.lastDay }}；跨度不表示每天都有记录或完整历史。</p>
    <p v-if="projection.undatedCount" class="archive-scope">{{ projection.undatedCount }} 条日期不可用；未设日期／月份条件时仍保留，并排在最后。</p>
    <p class="archive-scope" aria-live="polite">
      {{ loading ? '正在读取下一页；本地条件与已加载结果保留。' : hasMore ? '还有更早记录未读取；本次无命中不代表历史无记录，可手动加载下一页。' : '本次分页未返回更多记录；以上只描述当前已读取范围。' }}
      <span v-if="pageFailed">上一页读取失败，已加载记录和当前条件未清空。</span>
    </p>
  </div>
</template>

<style scoped>
/* Keep scope and validation notes within the same calm local archive surface. */
.moment-archive {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 14px;
  border: 1px solid rgb(255 255 255 / 0.12);
  border-radius: 12px;
  background: rgb(10 14 25 / 0.32);
}
.archive-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.archive-heading h3 { margin: 0; color: var(--text-strong); font-size: 14px; }
.archive-scope { margin: 0; color: var(--text-dim); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.archive-search, .archive-date-row { align-items: end; flex-wrap: wrap; }
.archive-field { display: grid; flex: 1 1 140px; min-width: 0; gap: 6px; color: var(--text-normal); font-size: 12px; }
.archive-field .field { width: 100%; min-width: 0; min-height: 44px; margin: 0; }
.archive-order { flex: 0 1 128px; }
.archive-dates { display: grid; min-width: 0; font-size: 13px; }
.archive-dates summary { padding-block: 8px; color: var(--text-strong); cursor: pointer; }
.archive-dates[open] > :not(summary) { margin-top: 10px; }
.archive-months, .archive-chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.archive-chips { padding: 0; margin: 0; list-style: none; }
.archive-chips li { max-width: 100%; }
.archive-button {
  min-height: 44px;
  max-width: 100%;
  padding: 7px 10px;
  border: 1px solid rgb(255 255 255 / 0.2);
  border-radius: 12px;
  background: transparent;
  color: var(--text-strong);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  text-align: left;
  cursor: pointer;
}
.archive-button:hover { background: rgb(255 255 255 / 0.07); }
.archive-button[aria-pressed='true'] { border-color: currentColor; box-shadow: inset 0 0 0 1px currentColor; font-weight: 700; }
.archive-button:focus-visible, .archive-dates summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.archive-result { margin: 0; color: var(--text-strong); font-size: 13px; font-variant-numeric: tabular-nums; }
.archive-error { margin: 0; padding: 8px; border-left: 2px solid currentColor; color: var(--text-strong); font-size: 13px; }
@media (max-width: 560px) {
  .moment-archive { padding: 10px; }
  .archive-search > .archive-field, .archive-date-row > .archive-field { flex-basis: 100%; }
  .archive-months .archive-button { flex: 1 1 110px; }
}
@media (forced-colors: active) {
  .archive-button[aria-pressed='true'] { outline: 2px solid Highlight; }
}
</style>
