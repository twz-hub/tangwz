<script setup lang="ts">
import { computed, useId } from 'vue'
import DatePicker from '@/components/DatePicker.vue'
import type { GuestbookFilterMode } from '@/lib/guestbook-replies'
import type { GuestbookReplyFacet, GuestbookSearchScope } from '@/lib/guestbook-filters'

const props = defineProps<{
  modes: ReadonlyArray<{ id: GuestbookFilterMode; label: string }>
  replyFacets: ReadonlyArray<{ id: GuestbookReplyFacet; label: string }>
  authors: string[]
  selectedAuthor: string | null
  history: string[]
  featuredCount: number
  replyNotifyEnabled: boolean
  unreadCount: number
  expandedCount: number
  threadCount: number
  allExpanded: boolean
  reactions: ReadonlyArray<{ emoji: string; count: number }>
  reactionTotal: number
  topReaction: { emoji: string; count: number } | null
  activeReaction: string | null
  dateFrom: string
  dateTo: string
  searchScope: GuestbookSearchScope
  replyFacet: GuestbookReplyFacet
  filterMode: GuestbookFilterMode
  onlyFeatured: boolean
  sortOrder: 'newest' | 'oldest'
}>()
const emit = defineEmits<{
  'select-author': [value: string | null]
  'select-history': [value: string]
  'remove-history': [value: string]
  'clear-history': []
  'toggle-notify': []
  'mark-read': []
  'toggle-expand': []
  'select-reaction': [value: string]
  'update:dateFrom': [value: string]
  'update:dateTo': [value: string]
  'update:searchScope': [value: GuestbookSearchScope]
  'update:replyFacet': [value: GuestbookReplyFacet]
  'update:filterMode': [value: GuestbookFilterMode]
  'update:onlyFeatured': [value: boolean]
  'update:sortOrder': [value: 'newest' | 'oldest']
  close: []
}>()
// Controlled props keep the parent as the single source of truth without adding
// useModel/customRef runtime code to the shared Vue chunk used by every route.
const dateFrom = computed({ get: () => props.dateFrom, set: value => emit('update:dateFrom', value) })
const dateTo = computed({ get: () => props.dateTo, set: value => emit('update:dateTo', value) })
const searchScope = computed({ get: () => props.searchScope, set: value => emit('update:searchScope', value) })
const replyFacet = computed({ get: () => props.replyFacet, set: value => emit('update:replyFacet', value) })
const filterMode = computed({ get: () => props.filterMode, set: value => emit('update:filterMode', value) })
const onlyFeatured = computed({ get: () => props.onlyFeatured, set: value => emit('update:onlyFeatured', value) })
const sortOrder = computed({ get: () => props.sortOrder, set: value => emit('update:sortOrder', value) })
const prefix = `guestbook-reader-${useId()}`

function selectAuthor(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  emit('select-author', value || null)
}
</script>

<template>
  <div class="reader-options">
    <p :id="`${prefix}-help`" class="reader-help">
      只筛选已经读取的公开留言，不会继续读取历史。收起选项不清除筛选。
      置顶、精选、表情与已读标记仅在此浏览器有效，不会通知任何人。
    </p>
    <fieldset :aria-describedby="`${prefix}-help`">
      <legend>筛选公开内容</legend>
      <div class="reader-mode-list" role="group" aria-label="留言筛选模式">
        <button
          v-for="mode in modes" :key="mode.id" type="button"
          :aria-pressed="filterMode === mode.id" @click="filterMode = mode.id"
        >{{ mode.label }}</button>
        <button type="button" :aria-pressed="onlyFeatured" @click="onlyFeatured = !onlyFeatured">
          仅本浏览器精选 ({{ featuredCount }})
        </button>
      </div>
      <div class="reader-fields">
        <label :for="`${prefix}-author`">主留言作者</label>
        <select :id="`${prefix}-author`" class="field" :value="selectedAuthor ?? ''" @change="selectAuthor">
          <option value="">全部作者</option>
          <option v-for="author in authors" :key="author" :value="author">{{ author }}</option>
        </select>
        <label :for="`${prefix}-scope`">搜索范围</label>
        <select :id="`${prefix}-scope`" v-model="searchScope" class="field">
          <option value="all">主留言、昵称与可见回复</option>
          <option value="author">仅主留言昵称</option>
          <option value="reply">仅可见回复</option>
        </select>
        <label :for="`${prefix}-replies`">回复状态</label>
        <select :id="`${prefix}-replies`" v-model="replyFacet" class="field">
          <option v-for="facet in replyFacets" :key="facet.id" :value="facet.id">{{ facet.label }}</option>
        </select>
        <label :for="`${prefix}-sort`">阅读顺序</label>
        <select :id="`${prefix}-sort`" v-model="sortOrder" class="field">
          <option value="newest">最新在前</option>
          <option value="oldest">最早在前</option>
        </select>
      </div>
      <div class="wall-date-range">
        <label :for="`${prefix}-from`">主留言日期从</label>
        <DatePicker
          :id="`${prefix}-from`" v-model="dateFrom" class="field"
          label="主留言日期起始（访客本地日期）" placeholder="不限起始日期"
        />
        <label :for="`${prefix}-to`">至</label>
        <DatePicker
          :id="`${prefix}-to`" v-model="dateTo" class="field"
          label="主留言日期结束（访客本地日期）" placeholder="不限结束日期"
        />
      </div>
      <p class="reader-help">日期按访客本地日历，起止日均包含；只看主留言发布时间，不按回复日期筛选。</p>
    </fieldset>
    <fieldset>
      <legend>本浏览器阅读偏好</legend>
      <div class="reader-mode-list">
        <button type="button" :aria-pressed="replyNotifyEnabled" @click="emit('toggle-notify')">
          本机未读标记：{{ replyNotifyEnabled ? '开' : '关' }}
        </button>
        <button v-if="unreadCount > 0" type="button" @click="emit('mark-read')">
          {{ unreadCount }} 条可见回复 · 标为已读
        </button>
        <button v-if="threadCount > 0" type="button" :aria-pressed="allExpanded" @click="emit('toggle-expand')">
          {{ allExpanded ? '一键折叠全部回复' : '一键展开全部回复' }} ({{ expandedCount }}/{{ threadCount }})
        </button>
      </div>
    </fieldset>
    <fieldset v-if="history.length" class="wall-search-history">
      <legend>最近搜索 · 本浏览器</legend>
      <div v-for="item in history" :key="item" class="reader-history-item">
        <button type="button" @click="emit('select-history', item)">{{ item }}</button>
        <button type="button" :aria-label="`删除搜索记录 ${item}`" @click="emit('remove-history', item)">移除</button>
      </div>
      <button type="button" @click="emit('clear-history')">清空历史</button>
    </fieldset>
    <fieldset class="reaction-summary-bar">
      <legend>本浏览器表情筛选</legend>
      <p class="reader-help">
        当前筛选主留言中的本机表情记录共 {{ reactionTotal }} 次；不是全站热度。
        <span v-if="topReaction">本机最多 {{ topReaction.emoji }} ({{ topReaction.count }})。</span>
      </p>
      <div class="reader-mode-list">
        <button
          v-for="item in reactions" :key="item.emoji" type="button"
          :aria-pressed="activeReaction === item.emoji"
          :aria-label="`按本浏览器表情 ${item.emoji} 筛选，${item.count} 次`"
          @click="emit('select-reaction', item.emoji)"
        >{{ item.emoji }} {{ item.count }}</button>
      </div>
    </fieldset>
    <button class="reader-close" type="button" @click="emit('close')">收起阅读选项（保留筛选）</button>
  </div>
</template>

<style scoped>
.reader-options {
  display: grid;
  gap: 16px;
  min-width: 0;
  color: var(--text-normal, #e5e7eb);
  font-size: 13px;
}
.reader-options fieldset {
  display: grid;
  min-width: 0;
  margin: 0;
  padding: 12px 0 0;
  gap: 10px;
  border: 0;
  border-top: 1px solid rgba(255, 255, 255, .12);
}
.reader-options legend {
  padding-right: 12px;
  color: var(--text-strong, #fff);
  font-weight: 600;
}
.reader-help {
  margin: 0;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.reader-fields, .wall-date-range {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}
.reader-mode-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.reader-options button, .reader-options select {
  min-height: 44px;
  max-width: 100%;
  padding: 8px 12px;
  border: 1px solid rgba(255, 255, 255, .18);
  border-radius: 10px;
  background: rgba(255, 255, 255, .04);
  color: inherit;
  font: inherit;
  overflow-wrap: anywhere;
}
.reader-options button {
  cursor: pointer;
}
.reader-options button[aria-pressed="true"] {
  border-color: var(--accent, #a5b4fc);
  color: var(--text-strong, #fff);
}
.reader-options :is(button, select):focus-visible {
  outline: 2px solid #fbbf24;
  outline-offset: 2px;
}
.reader-history-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}
.reader-history-item button:first-child {
  text-align: start;
}
.reader-close {
  justify-self: start;
}
@media (min-width: 561px) {
  .reader-fields, .wall-date-range {
    grid-template-columns: auto minmax(0, 1fr);
  }
}
@media (forced-colors: active) {
  .reader-options button[aria-pressed="true"] {
    outline: 2px solid Highlight;
  }
}
</style>
