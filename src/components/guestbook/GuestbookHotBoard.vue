<script setup lang="ts">
import { computed } from 'vue'
import type { GuestbookMessage } from '@/lib/api'
import {
  extractHotGuestbookTopics,
  rankActiveGuestbookAuthors,
  type GuestbookReactionMap,
  type HotTimeRange,
} from '@/lib/guestbook-hot'

const props = withDefaults(
  defineProps<{
    messages: readonly GuestbookMessage[]
    reactions?: GuestbookReactionMap
    timeRange?: HotTimeRange
    limit?: number
    selectedAuthor?: string | null
    filterQuery?: string
  }>(),
  {
    reactions: () => ({}),
    timeRange: 'all',
    limit: 5,
    selectedAuthor: null,
    filterQuery: '',
  },
)

const emit = defineEmits<{
  'update:timeRange': [value: HotTimeRange]
  'update:limit': [value: number]
  selectAuthor: [author: string]
  selectQuery: [query: string]
}>()

const TIME_RANGES: ReadonlyArray<{ id: HotTimeRange; label: string }> = [
  { id: 'all', label: '全部时间' },
  { id: '30d', label: '近 30 天' },
  { id: '7d', label: '近 7 天' },
]

const LIMIT_OPTIONS = [5, 10] as const

const activeAuthors = computed(() =>
  rankActiveGuestbookAuthors(props.messages, props.reactions, 5),
)

const hotTopics = computed(() =>
  extractHotGuestbookTopics(props.messages, 6),
)
</script>

<template>
  <aside class="gb-hot-board" aria-label="留言热榜控制与风向标">
    <div class="gb-hot-toolbar">
      <div class="gb-hot-group" role="group" aria-label="热榜时间范围">
        <span class="gb-hot-label">时间跨度</span>
        <button
          v-for="range in TIME_RANGES"
          :key="range.id"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': props.timeRange === range.id }"
          :aria-pressed="props.timeRange === range.id"
          @click="emit('update:timeRange', range.id)"
        >
          {{ range.label }}
        </button>
      </div>
      <div class="gb-hot-group" role="group" aria-label="热榜展示条数">
        <span class="gb-hot-label">榜单规模</span>
        <button
          v-for="size in LIMIT_OPTIONS"
          :key="size"
          type="button"
          class="gb-hot-chip"
          :class="{ 'is-active': props.limit === size }"
          :aria-pressed="props.limit === size"
          @click="emit('update:limit', size)"
        >
          Top {{ size }}
        </button>
      </div>
    </div>

    <div v-if="activeAuthors.length > 0 || hotTopics.length > 0" class="gb-hot-insights">
      <div v-if="activeAuthors.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">活跃访客榜 Top 5</span>
        <div class="gb-hot-chips" role="group" aria-label="活跃访客榜">
          <button
            v-for="(author, idx) in activeAuthors"
            :key="author.nickname"
            type="button"
            class="gb-hot-author"
            :class="{ 'is-active': props.selectedAuthor === author.nickname }"
            :aria-pressed="props.selectedAuthor === author.nickname"
            :title="`点击筛选 ${author.nickname}（${author.messageCount} 条留言 · ${author.reactionReceived} 次获赞）`"
            @click="emit('selectAuthor', author.nickname)"
          >
            <span class="gb-author-rank">#{{ idx + 1 }}</span>
            <strong class="gb-author-name">{{ author.nickname }}</strong>
            <span class="gb-author-stat">
              {{ author.messageCount }}条<template v-if="author.reactionReceived > 0"> · {{ author.reactionReceived }}赞</template>
            </span>
          </button>
        </div>
      </div>

      <div v-if="hotTopics.length > 0" class="gb-hot-block">
        <span class="gb-hot-label">高频贴纸 / 话题</span>
        <div class="gb-hot-chips" role="group" aria-label="高频贴纸与话题">
          <button
            v-for="item in hotTopics"
            :key="item.topic"
            type="button"
            class="gb-hot-topic"
            :class="{ 'is-active': props.filterQuery === item.topic }"
            :aria-pressed="props.filterQuery === item.topic"
            @click="emit('selectQuery', item.topic)"
          >
            <span>{{ item.topic }}</span>
            <span class="gb-topic-count">×{{ item.count }}</span>
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.gb-hot-board {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-chip, 14px);
  background: rgba(15, 23, 42, 0.36);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.gb-hot-toolbar,
.gb-hot-insights {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
}

.gb-hot-insights {
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  align-items: flex-start;
}

.gb-hot-group,
.gb-hot-chips {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gb-hot-block {
  display: grid;
  gap: 6px;
}

.gb-hot-label {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.62);
}

.gb-hot-chip,
.gb-hot-author,
.gb-hot-topic {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-normal, rgba(255, 255, 255, 0.82));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.gb-hot-chip.is-active,
.gb-hot-author.is-active,
.gb-hot-topic.is-active {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(236, 72, 153, 0.22);
  color: #fff;
}

.gb-author-rank,
.gb-author-stat,
.gb-topic-count {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.65);
  font-variant-numeric: tabular-nums;
}

.gb-author-name {
  font-weight: 600;
  color: var(--text-strong, #fff);
}
</style>
