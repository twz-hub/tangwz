<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  CUSTOM_COMBOS_STORAGE_KEY,
  CUSTOM_KAOMOJI_STORAGE_KEY,
  FAVORITE_STICKERS_STORAGE_KEY,
  GUESTBOOK_STICKERS_V2,
  GUESTBOOK_STICKER_COMBOS_V3,
  STICKER_CATEGORIES,
  buildStickerBurstText,
  buildStickerComboText,
  computeStickerMoodMatrix,
  exportStickerWorkshopPack,
  filterStickersByCategory,
  importStickerWorkshopPack,
  pinFavoriteSticker,
  recommendStickersForDraft,
  removeCustomCombo,
  removeCustomKaomoji,
  resolveStickerShortcutIndex,
  sanitizeCustomComboList,
  sanitizeCustomKaomojiList,
  sanitizeStickerTokenList,
  summarizeStickerUsage,
  toggleFavoriteSticker,
  upsertCustomCombo,
  upsertCustomKaomoji,
  type CustomKaomojiItem,
  type CustomStickerCombo,
  type GuestbookStickerItem,
  type StickerBurstCount,
  type StickerCategory,
  type StickerComboPack,
} from '@/lib/guestbook-stickers'
import { safeStorage } from '@/utils'

const props = withDefaults(
  defineProps<{
    recentTokens?: string[]
    messages?: ReadonlyArray<{ content: string; nickname?: string }>
    draftText?: string
  }>(),
  {
    recentTokens: () => [],
    messages: () => [],
    draftText: '',
  },
)

const emit = defineEmits<{
  'select-sticker': [token: string]
  'select-kaomoji': [kaomoji: string]
}>()

const activeCategory = ref<StickerCategory | 'all' | 'fav'>('all')
const searchQuery = ref('')
const activeSection = ref<'stickers' | 'combos' | 'workshop' | 'matrix'>('stickers')

const favoriteTokens = ref<string[]>(
  sanitizeStickerTokenList(safeStorage.get(FAVORITE_STICKERS_STORAGE_KEY)),
)

const customKaomojis = ref<CustomKaomojiItem[]>(
  sanitizeCustomKaomojiList(safeStorage.get(CUSTOM_KAOMOJI_STORAGE_KEY)),
)

const customCombos = ref<CustomStickerCombo[]>(
  sanitizeCustomComboList(safeStorage.get(CUSTOM_COMBOS_STORAGE_KEY)),
)

const burstCount = ref<StickerBurstCount>(1)
const searchInputRef = ref<HTMLInputElement | null>(null)
const customLabel = ref('')
const customKaomojiText = ref('')
const customComboTitle = ref('')
const customComboTokens = ref<string[]>([])
const customComboKaomoji = ref('')
const packImportText = ref('')
const packStatus = ref('')
const copiedMatrix = ref(false)

const byTokenMap = computed(() => new Map(GUESTBOOK_STICKERS_V2.map((s) => [s.token, s])))

const favoriteStickers = computed<GuestbookStickerItem[]>(() =>
  favoriteTokens.value
    .map((token) => byTokenMap.value.get(token))
    .filter((item): item is GuestbookStickerItem => Boolean(item)),
)

function isFavorite(token: string): boolean {
  return favoriteTokens.value.includes(token)
}

function onToggleFavorite(token: string): void {
  favoriteTokens.value = toggleFavoriteSticker(favoriteTokens.value, token)
  safeStorage.set(FAVORITE_STICKERS_STORAGE_KEY, JSON.stringify(favoriteTokens.value))
}

const filteredStickers = computed(() => {
  if (activeCategory.value === 'fav') {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return favoriteStickers.value
    return favoriteStickers.value.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.kaomoji.toLowerCase().includes(q),
    )
  }
  return filterStickersByCategory(activeCategory.value, searchQuery.value)
})

const recentStickers = computed<GuestbookStickerItem[]>(() =>
  props.recentTokens
    .map((token) => byTokenMap.value.get(token))
    .filter((item): item is GuestbookStickerItem => Boolean(item)),
)

const smartRecommendations = computed(() => recommendStickersForDraft(props.draftText, 4))
const usageSummary = computed(() => summarizeStickerUsage(props.messages))
const moodMatrix = computed(() => computeStickerMoodMatrix(props.messages))

function selectCombo(combo: StickerComboPack): void {
  emit('select-sticker', buildStickerComboText(combo, true))
}

function addCustomKaomoji(): void {
  const label = customLabel.value.trim()
  const kaomoji = customKaomojiText.value.trim()
  if (!label || !kaomoji) return
  customKaomojis.value = upsertCustomKaomoji(customKaomojis.value, { label, kaomoji })
  safeStorage.set(CUSTOM_KAOMOJI_STORAGE_KEY, JSON.stringify(customKaomojis.value))
  customLabel.value = ''
  customKaomojiText.value = ''
}

function deleteCustomKaomoji(id: string): void {
  customKaomojis.value = removeCustomKaomoji(customKaomojis.value, id)
  safeStorage.set(CUSTOM_KAOMOJI_STORAGE_KEY, JSON.stringify(customKaomojis.value))
}

async function copyMoodMarkdown(): Promise<void> {
  try {
    await navigator.clipboard?.writeText(moodMatrix.value.markdownSummary)
    copiedMatrix.value = true
    setTimeout(() => {
      copiedMatrix.value = false
    }, 1800)
  } catch {
    copiedMatrix.value = false
  }
}

function emitStickerWithBurst(token: string): void {
  const text = buildStickerBurstText(token, burstCount.value)
  if (text) emit('select-sticker', text)
}

function onPinFavorite(token: string): void {
  favoriteTokens.value = pinFavoriteSticker(favoriteTokens.value, token)
  safeStorage.set(FAVORITE_STICKERS_STORAGE_KEY, JSON.stringify(favoriteTokens.value))
}

function onPopoverKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  const isTyping =
    target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
  if (isTyping) return

  if (event.key === '/' && activeSection.value === 'stickers') {
    event.preventDefault()
    searchInputRef.value?.focus()
    return
  }

  if (activeSection.value === 'stickers' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const idx = resolveStickerShortcutIndex(event.key, filteredStickers.value.length)
    if (idx !== null) {
      event.preventDefault()
      emitStickerWithBurst(filteredStickers.value[idx]!.token)
    }
  }
}

function toggleComboDraftToken(token: string): void {
  if (customComboTokens.value.includes(token)) {
    customComboTokens.value = customComboTokens.value.filter((t) => t !== token)
  } else if (customComboTokens.value.length < 4) {
    customComboTokens.value = [...customComboTokens.value, token]
  }
}

function saveCustomCombo(): void {
  const title = customComboTitle.value.trim()
  if (!title || customComboTokens.value.length === 0) return
  customCombos.value = upsertCustomCombo(customCombos.value, {
    title,
    tokens: customComboTokens.value,
    kaomojiSuffix: customComboKaomoji.value,
  })
  safeStorage.set(CUSTOM_COMBOS_STORAGE_KEY, JSON.stringify(customCombos.value))
  customComboTitle.value = ''
  customComboTokens.value = []
  customComboKaomoji.value = ''
}

function deleteCustomCombo(id: string): void {
  customCombos.value = removeCustomCombo(customCombos.value, id)
  safeStorage.set(CUSTOM_COMBOS_STORAGE_KEY, JSON.stringify(customCombos.value))
}

function selectCustomCombo(combo: CustomStickerCombo): void {
  const text = buildStickerComboText(
    {
      id: combo.id,
      title: combo.title,
      mood: 'warm',
      tokens: combo.tokens,
      kaomojiSuffix: combo.kaomojiSuffix,
      previewText: '',
      description: '',
    },
    true,
  )
  if (text) emit('select-sticker', text)
}

async function exportWorkshopPack(): Promise<void> {
  const json = exportStickerWorkshopPack({
    favorites: favoriteTokens.value,
    customKaomojis: customKaomojis.value,
    customCombos: customCombos.value,
  })
  packImportText.value = json
  try {
    await navigator.clipboard?.writeText(json)
    packStatus.value = '已导出并复制到剪贴板'
  } catch {
    packStatus.value = '已生成导出 JSON'
  }
}

function importWorkshopPack(): void {
  const res = importStickerWorkshopPack(packImportText.value, {
    favorites: favoriteTokens.value,
    customKaomojis: customKaomojis.value,
    customCombos: customCombos.value,
  })
  if (!res.ok) {
    packStatus.value = '导入失败：JSON 格式无效'
    return
  }
  favoriteTokens.value = res.favorites
  customKaomojis.value = res.customKaomojis
  customCombos.value = res.customCombos
  safeStorage.set(FAVORITE_STICKERS_STORAGE_KEY, JSON.stringify(favoriteTokens.value))
  safeStorage.set(CUSTOM_KAOMOJI_STORAGE_KEY, JSON.stringify(customKaomojis.value))
  safeStorage.set(CUSTOM_COMBOS_STORAGE_KEY, JSON.stringify(customCombos.value))
  packStatus.value = '导入合并成功'
}

function pickRandomSticker(): void {
  if (GUESTBOOK_STICKERS_V2.length === 0) return
  const idx = Math.floor(Math.random() * GUESTBOOK_STICKERS_V2.length)
  const item = GUESTBOOK_STICKERS_V2[idx]
  if (!item) return
  emit('select-sticker', buildStickerBurstText(item.token, burstCount.value))
}
</script>

<template>
  <div class="gb-sticker-popover" role="region" aria-label="留言表情与颜文字面板" @keydown="onPopoverKeydown">
    <div class="gb-sp-head">
      <div class="gb-sp-tabs" role="tablist" aria-label="表情模式切换">
        <button
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeSection === 'stickers' }"
          :aria-selected="activeSection === 'stickers'"
          @click="activeSection = 'stickers'"
        >
          表情库 ({{ GUESTBOOK_STICKERS_V2.length }})
        </button>
        <button
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeSection === 'combos' }"
          :aria-selected="activeSection === 'combos'"
          @click="activeSection = 'combos'"
        >
          组合连发
        </button>
        <button
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeSection === 'workshop' }"
          :aria-selected="activeSection === 'workshop'"
          @click="activeSection = 'workshop'"
        >
          自制颜文字工坊
        </button>
        <button
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeSection === 'matrix' }"
          :aria-selected="activeSection === 'matrix'"
          @click="activeSection = 'matrix'"
        >
          情绪矩阵
        </button>
      </div>
      <div v-if="activeSection === 'stickers'" class="gb-sp-tabs">
        <input
          ref="searchInputRef"
          v-model="searchQuery"
          type="search"
          class="field gb-sp-search"
          placeholder="搜索表情（/ 聚焦，1-9 快插）…"
          aria-label="搜索表情或颜文字"
        />
        <button
          v-if="searchQuery.trim()"
          type="button"
          class="gb-sp-tab"
          aria-label="清空表情搜索"
          @click="searchQuery = ''"
        >
          清空
        </button>
        <button
          type="button"
          class="gb-sp-tab"
          aria-label="随机手气表情"
          @click="emit('select-sticker', GUESTBOOK_STICKERS_V2[Math.floor(Math.random() * GUESTBOOK_STICKERS_V2.length)]!.token)"
        >
          🎲 手气表情
        </button>
        <div class="gb-sp-burst" role="group" aria-label="连发倍数">
          <button
            v-for="count in ([1, 2, 3] as const)"
            :key="`burst-${count}`"
            type="button"
            class="gb-sp-tab"
            :class="{ 'is-active': burstCount === count }"
            :aria-pressed="burstCount === count"
            :title="`点击表情连续插入 ${count} 次`"
            @click="burstCount = count"
          >
            ×{{ count }}
          </button>
        </div>
        <button
          type="button"
          class="gb-sp-tab"
          title="随机插入一个表情"
          @click="pickRandomSticker"
        >
          🎲 随机
        </button>
      </div>
    </div>

    <div v-if="smartRecommendations.length > 0" class="gb-sp-recent" role="group" aria-label="智能推荐表情">
      <span class="gb-sp-sub">智能推荐</span>
      <button
        v-for="item in smartRecommendations"
        :key="`rec-${item.token}`"
        type="button"
        class="gb-sp-chip"
        :title="`推荐插入 ${item.token} (${item.kaomoji})`"
        @click="emit('select-sticker', item.token)"
      >
        <span aria-hidden="true">{{ item.icon }}</span>
        <span>{{ item.key }}</span>
      </button>
    </div>

    <template v-if="activeSection === 'stickers'">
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
        <button
          type="button"
          role="tab"
          class="gb-sp-tab"
          :class="{ 'is-active': activeCategory === 'fav' }"
          :aria-selected="activeCategory === 'fav'"
          @click="activeCategory = 'fav'"
        >
          收藏夹 ({{ favoriteStickers.length }})
        </button>
      </div>

      <div v-if="favoriteStickers.length > 0 && activeCategory !== 'fav'" class="gb-sp-recent" role="group" aria-label="收藏夹快捷栏">
        <span class="gb-sp-sub">收藏夹</span>
        <div
          v-for="item in favoriteStickers"
          :key="`fav-${item.token}`"
          class="gb-sp-chip"
        >
          <button
            type="button"
            class="gb-sp-kao-insert"
            :title="`插入收藏 ${item.token}`"
            @click="emitStickerWithBurst(item.token)"
          >
            <span aria-hidden="true">★ {{ item.icon }}</span>
            <span>{{ item.key }}</span>
          </button>
          <button
            type="button"
            class="gb-sp-star"
            :title="`置顶 ${item.key}`"
            :aria-label="`置顶收藏 ${item.key}`"
            @click="onPinFavorite(item.token)"
          >
            📌
          </button>
        </div>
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
        <div v-for="(item, idx) in filteredStickers" :key="item.token" class="gb-sp-card">
          <div class="gb-sp-card-top">
            <button
              type="button"
              class="gb-sp-main"
              :title="`${item.label} ${item.token}`"
              :aria-label="`插入${item.key}表情包`"
              @click="emitStickerWithBurst(item.token)"
            >
              <span v-if="idx < 9" class="gb-sp-kbd" aria-hidden="true">{{ idx + 1 }}</span>
              <span class="gb-sp-icon" aria-hidden="true">{{ item.icon }}</span>
              <span class="gb-sp-name">{{ item.key }}</span>
            </button>
            <button
              type="button"
              class="gb-sp-star"
              :aria-pressed="isFavorite(item.token)"
              :aria-label="isFavorite(item.token) ? `取消收藏${item.key}` : `收藏${item.key}`"
              @click="onToggleFavorite(item.token)"
            >
              {{ isFavorite(item.token) ? '★' : '☆' }}
            </button>
          </div>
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
    </template>

    <div v-else-if="activeSection === 'combos'" class="gb-sp-workshop" role="group" aria-label="表情组合连发">
      <div class="gb-sp-combos">
        <button
          v-for="combo in GUESTBOOK_STICKER_COMBOS_V3"
          :key="combo.id"
          type="button"
          class="gb-sp-combo-card"
          @click="selectCombo(combo)"
        >
          <div class="gb-sp-combo-head">
            <strong>{{ combo.title }}</strong>
            <span>{{ combo.previewText }}</span>
          </div>
          <span class="gb-sp-sub">{{ combo.description }} · {{ combo.kaomojiSuffix }}</span>
        </button>
        <div
          v-for="combo in customCombos"
          :key="combo.id"
          class="gb-sp-combo-card"
        >
          <div class="gb-sp-combo-head">
            <button
              type="button"
              class="gb-sp-kao-insert"
              @click="selectCustomCombo(combo)"
            >
              <strong>{{ combo.title }}</strong>
            </button>
            <button
              type="button"
              class="gb-sp-star"
              :aria-label="`删除自定义组合 ${combo.title}`"
              @click="deleteCustomCombo(combo.id)"
            >
              ×
            </button>
          </div>
          <button
            type="button"
            class="gb-sp-kao"
            @click="selectCustomCombo(combo)"
          >
            {{ combo.tokens.join(' ') }} {{ combo.kaomojiSuffix }}
          </button>
        </div>
      </div>

      <div class="form-row">
        <input
          v-model="customComboTitle"
          type="text"
          class="field gb-sp-search"
          maxlength="20"
          placeholder="自定义组合名（最多选4个表情）"
          aria-label="自定义组合名称"
        />
        <input
          v-model="customComboKaomoji"
          type="text"
          class="field gb-sp-search"
          maxlength="36"
          placeholder="可选颜文字后缀"
          aria-label="自定义组合颜文字后缀"
        />
        <button type="button" class="gb-sp-tab is-active" @click="saveCustomCombo">保存组合</button>
      </div>
      <div v-if="customComboTokens.length > 0" class="gb-sp-recent" role="status" aria-label="当前组合预览">
        <span class="gb-sp-sub">已选 {{ customComboTokens.length }}/4：{{ customComboTokens.join(' ') }} {{ customComboKaomoji }}</span>
        <button type="button" class="gb-sp-tab" @click="customComboTokens = []">清空已选</button>
      </div>
      <div class="gb-sp-recent" role="group" aria-label="选择组合表情">
        <button
          v-for="item in GUESTBOOK_STICKERS_V2"
          :key="`combo-pick-${item.token}`"
          type="button"
          class="gb-sp-chip"
          :class="{ 'is-active': customComboTokens.includes(item.token) }"
          :aria-pressed="customComboTokens.includes(item.token)"
          @click="toggleComboDraftToken(item.token)"
        >
          <span aria-hidden="true">{{ item.icon }}</span>
          <span>{{ item.key }}</span>
        </button>
        <button
          type="button"
          class="gb-sp-tab"
          title="随机插入一个表情"
          @click="pickRandomSticker"
        >
          🎲 随机
        </button>
      </div>
    </div>

    <div v-else-if="activeSection === 'workshop'" class="gb-sp-workshop" role="group" aria-label="自制颜文字工坊">
      <div class="form-row">
        <input
          v-model="customLabel"
          type="text"
          class="field gb-sp-search"
          maxlength="16"
          placeholder="名称（如：开心转圈）"
          aria-label="颜文字名称"
        />
        <input
          v-model="customKaomojiText"
          type="text"
          class="field gb-sp-search"
          maxlength="36"
          placeholder="颜文字（如：(ﾉ>ω<)ﾉ）"
          aria-label="自制颜文字内容"
        />
        <button type="button" class="gb-sp-tab is-active" @click="addCustomKaomoji">保存颜文字</button>
      </div>
      <div v-if="customKaomojis.length > 0" class="gb-sp-recent">
        <div v-for="item in customKaomojis" :key="item.id" class="gb-sp-chip">
          <button
            type="button"
            class="gb-sp-kao-insert"
            :title="`插入 ${item.kaomoji}`"
            @click="emit('select-kaomoji', item.kaomoji)"
          >
            <strong>{{ item.label }}</strong>
            <span>{{ item.kaomoji }}</span>
          </button>
          <button
            type="button"
            class="gb-sp-star"
            :aria-label="`删除自制颜文字 ${item.label}`"
            @click="deleteCustomKaomoji(item.id)"
          >
            ×
          </button>
        </div>
      </div>
      <p v-else class="gb-sp-empty">还没有自制颜文字，输入名称与符号即可收藏复用</p>
      <div class="form-row">
        <input
          v-model="packImportText"
          type="text"
          class="field gb-sp-search"
          placeholder="粘贴工坊包 JSON 导入或点击导出"
          aria-label="工坊包导入导出 JSON"
        />
        <button type="button" class="gb-sp-tab" @click="exportWorkshopPack">导出工坊包</button>
        <button type="button" class="gb-sp-tab is-active" @click="importWorkshopPack">导入合并</button>
      </div>
      <p v-if="packStatus" class="gb-sp-sub">{{ packStatus }}</p>
    </div>

    <div v-else-if="activeSection === 'matrix'" class="gb-sp-matrix" role="group" aria-label="情绪矩阵与复制简报">
      <div class="gb-sp-matrix-bars">
        <div
          v-for="row in ([
            { label: '暖心', count: moodMatrix.byCategory.warm },
            { label: '庆祝', count: moodMatrix.byCategory.celebrate },
            { label: '日常', count: moodMatrix.byCategory.daily },
            { label: '颜文字', count: moodMatrix.byCategory.kaomoji },
          ] as const)"
          :key="row.label"
          class="gb-sp-matrix-row"
        >
          <span class="gb-sp-matrix-label">{{ row.label }}</span>
          <div class="gb-sp-matrix-track" aria-hidden="true">
            <div
              class="gb-sp-matrix-fill"
              :style="{
                width: `${Math.min(100, Math.round((row.count / Math.max(1, moodMatrix.byCategory.warm + moodMatrix.byCategory.celebrate + moodMatrix.byCategory.daily + moodMatrix.byCategory.kaomoji)) * 100))}%`,
              }"
            />
          </div>
          <span class="gb-sp-matrix-val">{{ row.count }}</span>
        </div>
      </div>
      <div class="gb-sp-recent">
        <span class="gb-sp-sub">
          覆盖率 {{ moodMatrix.stickerDensityPct }}% · 活跃访客 {{ moodMatrix.activeStickerAuthors }} 人
        </span>
        <button type="button" class="gb-sp-tab is-active" @click="copyMoodMarkdown">
          {{ copiedMatrix ? '已复制简报' : '复制情绪简报' }}
        </button>
        <button
          type="button"
          class="gb-sp-tab"
          title="随机插入一个表情"
          @click="pickRandomSticker"
        >
          🎲 随机
        </button>
      </div>
    </div>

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

    <div class="gb-sp-recent" role="status" aria-label="表情面板状态">
      <span class="gb-sp-sub">
        内置 {{ GUESTBOOK_STICKERS_V2.length }} 款 · 最近 {{ recentTokens.length }} 个 · 含表情率 {{ moodMatrix.stickerDensityPct }}%
      </span>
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
.gb-sp-head, .gb-sp-tabs, .gb-sp-recent, .gb-sp-stats, .gb-sp-combo-head, .gb-sp-burst {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.gb-sp-head, .gb-sp-combo-head { justify-content: space-between; }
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
.gb-sp-tab.is-active, .gb-sp-chip.is-active {
  border-color: rgba(244, 114, 182, 0.55);
  background: rgba(236, 72, 153, 0.22);
  color: #fff;
}
.gb-sp-grid, .gb-sp-combos {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
  gap: 6px;
}
.gb-sp-combos { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); }
.gb-sp-card, .gb-sp-combo-card {
  display: flex;
  flex-direction: column;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);
  overflow: hidden;
}
.gb-sp-combo-card {
  gap: 3px;
  padding: 6px 8px;
  text-align: left;
  color: rgba(255, 255, 255, 0.9);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.gb-sp-card-top { display: flex; align-items: center; }
.gb-sp-main, .gb-sp-kao, .gb-sp-star, .gb-sp-kao-insert {
  display: inline-flex;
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
.gb-sp-main { flex: 1; }
.gb-sp-star { font-size: 11px; color: #f472b6; padding: 2px 5px; }
.gb-sp-kao {
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.68);
}
.gb-sp-main:hover, .gb-sp-kao:hover, .gb-sp-chip:hover, .gb-sp-combo-card:hover {
  background: rgba(255, 255, 255, 0.09);
}
.gb-sp-kbd {
  font-size: 9.5px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.55);
}
.gb-sp-matrix {
  display: grid;
  gap: 8px;
}
.gb-sp-matrix-bars {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 6px 10px;
}
.gb-sp-matrix-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
}
.gb-sp-matrix-label {
  width: 38px;
  color: rgba(255, 255, 255, 0.78);
}
.gb-sp-matrix-track {
  flex: 1;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.gb-sp-matrix-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(129, 140, 248, 0.85), rgba(244, 114, 182, 0.85));
}
.gb-sp-matrix-val {
  width: 24px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.85);
}
</style>
