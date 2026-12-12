<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  GUESTBOOK_STICKERS_V2,
  STICKER_CATEGORIES,
  filterStickersByCategory,
  summarizeStickerUsage,
  type GuestbookStickerItem,
  type StickerCategory,
} from '@/lib/guestbook-stickers'

const props = withDefaults(
  defineProps<{
    recentTokens?: string[]
    messages?: ReadonlyArray<{ content: string }>
  }>(),
  {
    recentTokens: () => [],
    messages: () => [],
  },
)

const emit = defineEmits<{
  'select-sticker': [token: string]
  'select-kaomoji': [kaomoji: string]
}>()

const activeCategory = ref<StickerCategory | 'all'>('all')
const searchQuery = ref('')

const filteredStickers = computed(() =>
  filterStickersByCategory(activeCategory.value, searchQuery.value),
)

const recentStickers = computed<GuestbookStickerItem[]>(() => {
  const byToken = new Map(GUESTBOOK_STICKERS_V2.map((s) => [s.token, s]))
  return props.recentTokens
    .map((token) => byToken.get(token))
    .filter((item): item is GuestbookStickerItem => Boolean(item))
})

const usageSummary = computed(() => summarizeStickerUsage(props.messages))
</script>

<template>
  <div class="gb-sticker-popover" role="region" aria-label="留言表情与颜文字面板">
    <div class="gb-sp-head">
      <div class="gb-sp-tabs" role="tablist" aria-label="表情分类">
        <button
          v-for="cat in STICKER_CATEGORIES"
          :key="cat.id"
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeCategory === cat.id }"
          :aria-selected="activeCategory === cat.id"
          @click="activeCategory = cat.id"
        >
          {{ cat.label }}
        </button>
      </div>
      <input
        v-model="searchQuery"
        type="search"
        class="field gb-sp-search"
        placeholder="搜索表情或颜文字…"
        aria-label="搜索表情或颜文字"
      />
    </div>

    <div v-if="recentStickers.length > 0" class="gb-sp-recent" role="group" aria-label="最近使用表情">
      <span class="gb-sp-sub">最近使用</span>
      <button
        v-for="item in recentStickers"
        :key="`recent-${item.token}`"
        type="button"
        class="gb-sp-chip"
        :title="`插入 ${item.token} (${item.kaomoji})`"
        @click="emit('select-sticker', item.token)"
      >
        <span aria-hidden="true">{{ item.icon }}</span>
        <span>{{ item.key }}</span>
      </button>
    </div>

    <div v-if="filteredStickers.length > 0" class="gb-sp-grid" role="group" aria-label="表情与颜文字列表">
      <div v-for="item in filteredStickers" :key="item.token" class="gb-sp-card">
        <button
          type="button"
          class="gb-sp-main"
          :title="`${item.label} ${item.token}`"
          :aria-label="`插入${item.key}表情包`"
          @click="emit('select-sticker', item.token)"
        >
          <span class="gb-sp-icon" aria-hidden="true">{{ item.icon }}</span>
          <span class="gb-sp-name">{{ item.key }}</span>
        </button>
        <button
          type="button"
          class="gb-sp-kao"
          :title="`仅插入颜文字 ${item.kaomoji}`"
          :aria-label="`插入${item.key}颜文字 ${item.kaomoji}`"
          @click="emit('select-kaomoji', item.kaomoji)"
        >
          {{ item.kaomoji }}
        </button>
      </div>
    </div>
    <p v-else class="gb-sp-empty">未找到匹配的表情或颜文字</p>

    <div v-if="usageSummary.totalStickers > 0" class="gb-sp-stats">
      <span class="gb-sp-sub">全站表情热度（共 {{ usageSummary.totalStickers }} 次）：</span>
      <button
        v-for="stat in usageSummary.topStickers.slice(0, 4)"
        :key="stat.token"
        type="button"
        class="gb-sp-chip"
        @click="emit('select-sticker', stat.token)"
      >
        <span aria-hidden="true">{{ stat.icon }}</span>
        <span>{{ stat.key }} ×{{ stat.count }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.gb-sticker-popover {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.gb-sp-head, .gb-sp-tabs, .gb-sp-recent, .gb-sp-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.gb-sp-head { justify-content: space-between; }
.gb-sp-search { max-width: 170px; padding: 4px 8px; font-size: 12px; }
.gb-sp-sub, .gb-sp-empty { font-size: 11.5px; color: rgba(255, 255, 255, 0.62); margin: 0; }
.gb-sp-tab, .gb-sp-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.gb-sp-tab.is-active {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(236, 72, 153, 0.22);
  color: #fff;
}
.gb-sp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 6px;
}
.gb-sp-card {
  display: flex;
  flex-direction: column;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);
  overflow: hidden;
}
.gb-sp-main, .gb-sp-kao {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px 6px;
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.9);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.gb-sp-kao {
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.68);
}
.gb-sp-main:hover, .gb-sp-kao:hover, .gb-sp-chip:hover { background: rgba(255, 255, 255, 0.09); }
</style>
