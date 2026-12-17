<script setup lang="ts">
import { computed, defineAsyncComponent, h, onMounted, ref, watch } from 'vue'
import { coupleConfig } from '@/config'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import {
  HUB_FAVORITE_ENTRIES_STORAGE_KEY,
  HUB_WIDGET_CARDS_STORAGE_KEY,
  moveHubWidgetCard,
  sanitizeFavoriteEntries,
  sanitizeHubWidgetCards,
  sortEntriesWithFavorites,
  toggleFavoriteEntry,
  toggleHubWidgetCard,
  type HubWidgetCardConfig,
  type HubWidgetCardId,
} from '@/lib/hubWidgetsConfig'
import { safeStorage } from '@/utils'

const props = defineProps<{ token?: string; canDeleteGuestbook?: boolean }>()
const visitorToolsOpen = ref(false)
const visitorToolsMounted = ref(false)
const visitorToolsGeneration = ref(0)
const AdminVisitorTools = defineAsyncComponent({
  loader: () => import('@/components/guestbook/AdminVisitorTools.vue'),
  loadingComponent: { render: () => h('p', { role: 'status' }, '访客页工具加载中…') },
  errorComponent: { render: () => h('p', { role: 'alert' }, '访客页工具未加载，请刷新管理页后重试。') },
})
function onVisitorToolsToggle(event: Event): void {
  const details = event.currentTarget as HTMLDetailsElement
  visitorToolsOpen.value = Boolean(props.token?.trim()) && details.open
  if (!visitorToolsOpen.value) {
    details.open = false
    visitorToolsMounted.value = false
  } else if (!visitorToolsMounted.value) {
    visitorToolsGeneration.value++
    visitorToolsMounted.value = true
  }
}
watch(() => props.token, () => {
  visitorToolsOpen.value = false
  visitorToolsMounted.value = false
  visitorToolsGeneration.value++
}, { flush: 'sync' })

// These existing utilities are mounted only inside the authenticated admin disclosure.
const HubCommandBar = defineAsyncComponent({
  loader: () => import('@/components/hubAsyncPanels').then((m) => m.HubCommandBar),
  loadingComponent: { render: () => h('p', { role: 'status' }, '命令工具加载中…') },
  errorComponent: { render: () => h('p', { role: 'alert' }, '命令工具未加载，关闭后可重新打开。') },
})
const HubWidgetsBar = defineAsyncComponent({
  loader: () => import('@/components/hubAsyncPanels').then((m) => m.HubWidgetsBar),
  loadingComponent: { render: () => h('p', { role: 'status' }, '小组件加载中…') },
  errorComponent: { render: () => h('p', { role: 'alert' }, '小组件未加载，关闭后可重新打开。') },
})
const HubDataCards = defineAsyncComponent({
  loader: () => import('@/components/hubAsyncPanels').then((m) => m.HubDataCards),
  loadingComponent: { render: () => h('p', { role: 'status' }, '数据卡片加载中…') },
  errorComponent: { render: () => h('p', { role: 'alert' }, '数据卡片未加载，关闭后可重新打开。') },
})
const coupleProfile = useCoupleProfile()
const showWidgetConfig = ref(false)
const widgetCards = ref<HubWidgetCardConfig[]>([])
const favoriteEntries = ref<string[]>([])

function loadToolPreferences(): void {
  try {
    const raw = safeStorage.get(HUB_WIDGET_CARDS_STORAGE_KEY)
    widgetCards.value = sanitizeHubWidgetCards(raw ? JSON.parse(raw) : null)
  } catch {
    widgetCards.value = sanitizeHubWidgetCards(null)
  }
  try {
    const raw = safeStorage.get(HUB_FAVORITE_ENTRIES_STORAGE_KEY)
    favoriteEntries.value = sanitizeFavoriteEntries(raw ? JSON.parse(raw) : null)
  } catch {
    favoriteEntries.value = []
  }
}

function toggleWidgetCardVisibility(id: HubWidgetCardId): void {
  widgetCards.value = toggleHubWidgetCard(widgetCards.value, id)
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

function moveWidgetCardOrder(id: HubWidgetCardId, direction: 'up' | 'down'): void {
  widgetCards.value = moveHubWidgetCard(widgetCards.value, id, direction)
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

type HubLayoutPresetId = 'panoramic' | 'minimal' | 'data-first'
const HUB_LAYOUT_PRESETS: Array<{ id: HubLayoutPresetId; label: string }> = [
  { id: 'panoramic', label: '默认全景' },
  { id: 'minimal', label: '专注极简' },
  { id: 'data-first', label: '数据优先' },
]
const activeLayoutPreset = ref<HubLayoutPresetId>('panoramic')
const refreshTick = ref(0)
const lastRefreshedAt = ref('')

function applyLayoutPreset(presetId: HubLayoutPresetId): void {
  activeLayoutPreset.value = presetId
  const byId = new Map(widgetCards.value.map((c) => [c.id, c]))
  const buildList = (order: HubWidgetCardId[], visibleSet: Set<HubWidgetCardId>): HubWidgetCardConfig[] => {
    const rest = widgetCards.value.filter((c) => !order.includes(c.id))
    const ordered = order.map((id) => byId.get(id)).filter((c): c is HubWidgetCardConfig => Boolean(c))
    return [...ordered, ...rest].map((c) => ({ ...c, visible: visibleSet.has(c.id) }))
  }
  if (presetId === 'panoramic') {
    widgetCards.value = buildList(
      ['widgets-bar', 'data-cards', 'quick-links', 'command-bar'],
      new Set(['widgets-bar', 'data-cards', 'quick-links', 'command-bar']),
    )
  } else if (presetId === 'minimal') {
    widgetCards.value = buildList(
      ['command-bar', 'quick-links', 'widgets-bar', 'data-cards'],
      new Set(['command-bar', 'quick-links']),
    )
  } else {
    widgetCards.value = buildList(
      ['data-cards', 'widgets-bar', 'command-bar', 'quick-links'],
      new Set(['data-cards', 'widgets-bar', 'command-bar', 'quick-links']),
    )
  }
  safeStorage.set(HUB_WIDGET_CARDS_STORAGE_KEY, JSON.stringify(widgetCards.value))
}

function refreshAllWidgets(): void {
  refreshTick.value += 1
  lastRefreshedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

const quickLinks = [
  { label: 'Blog', to: '/blog' },
  { label: '小窝', to: '/nest' },
  { label: '留言板', to: '/guestbook' },
  { label: '关于', to: '/about' },
]
function toggleQuickLinkFavorite(to: string): void {
  favoriteEntries.value = toggleFavoriteEntry(favoriteEntries.value, to)
  safeStorage.set(HUB_FAVORITE_ENTRIES_STORAGE_KEY, JSON.stringify(favoriteEntries.value))
}

const orderedQuickLinks = computed(() => sortEntriesWithFavorites(quickLinks, favoriteEntries.value))

onMounted(loadToolPreferences)
</script>

<template>
  <div class="admin-hub-tools">
    <details :open="visitorToolsOpen" @toggle="onVisitorToolsToggle">
      <summary>留言审核与动态归档</summary>
      <AdminVisitorTools v-if="props.token && visitorToolsMounted" :key="visitorToolsGeneration" :token="props.token" :can-delete-guestbook="props.canDeleteGuestbook" />
    </details>
    <p class="tool-hint">原共同主页工具仅在此处使用；配置只影响本机管理工具，不改变公开双人门户。</p>
    <div class="tool-actions">
      <button type="button" class="btn ghost" :aria-expanded="showWidgetConfig" @click="showWidgetConfig = !showWidgetConfig">
        {{ showWidgetConfig ? '收起工具配置' : '工具配置' }}
      </button>
      <button type="button" class="btn ghost" @click="refreshAllWidgets">刷新全部组件数据</button>
      <span v-if="lastRefreshedAt" class="tool-hint" role="status">已于 {{ lastRefreshedAt }} 刷新</span>
    </div>

    <div class="tool-actions" role="group" aria-label="管理工具布局预设切换">
      <button
        v-for="preset in HUB_LAYOUT_PRESETS"
        :key="preset.id"
        type="button"
        class="btn ghost"
        :aria-pressed="activeLayoutPreset === preset.id"
        @click="applyLayoutPreset(preset.id)"
      >{{ preset.label }}</button>
    </div>

    <section v-if="showWidgetConfig" class="tool-config" aria-label="管理工具配置">
      <div v-for="(card, idx) in widgetCards" :key="card.id" class="tool-config-row">
        <label class="tool-checkbox">
          <input type="checkbox" :checked="card.visible" @change="toggleWidgetCardVisibility(card.id)" />
          <span>{{ card.label }}</span>
        </label>
        <div class="tool-actions">
          <button type="button" class="btn ghost" :disabled="idx === 0" :aria-label="`上移 ${card.label}`" @click="moveWidgetCardOrder(card.id, 'up')">↑</button>
          <button type="button" class="btn ghost" :disabled="idx === widgetCards.length - 1" :aria-label="`下移 ${card.label}`" @click="moveWidgetCardOrder(card.id, 'down')">↓</button>
        </div>
      </div>
    </section>

    <template v-for="card in widgetCards" :key="card.id">
      <HubWidgetsBar
        v-if="card.id === 'widgets-bar' && card.visible"
        :key="`widgets-${refreshTick}`"
        :anniversary="coupleProfile?.anniversary || coupleConfig.anniversary"
      />
      <HubDataCards v-else-if="card.id === 'data-cards' && card.visible" :key="`data-${refreshTick}`" />
      <nav v-else-if="card.id === 'quick-links' && card.visible" class="tool-link-groups" aria-label="工具快捷入口">
        <div v-for="item in orderedQuickLinks" :key="item.to" class="tool-actions">
          <RouterLink class="btn ghost" :to="item.to">{{ item.label }}</RouterLink>
          <button
            type="button"
            class="btn ghost"
            :aria-pressed="favoriteEntries.includes(item.to)"
            :aria-label="`${favoriteEntries.includes(item.to) ? '取消收藏' : '收藏'} ${item.label}`"
            @click="toggleQuickLinkFavorite(item.to)"
          >{{ favoriteEntries.includes(item.to) ? '★' : '☆' }}</button>
        </div>
      </nav>
      <HubCommandBar v-else-if="card.id === 'command-bar' && card.visible" :key="`command-${refreshTick}`" />
    </template>
  </div>
</template>

<style scoped>
.admin-hub-tools { display: grid; gap: 16px; min-width: 0; padding-top: 16px; }
.tool-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.tool-link-groups { display: flex; flex-wrap: wrap; gap: 10px; }
.tool-config { display: grid; gap: 8px; }
.tool-config-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.tool-checkbox { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; }
.tool-hint { font-size: 13px; line-height: 1.7; color: var(--text-dim); overflow-wrap: anywhere; }
.admin-hub-tools :deep(button), .admin-hub-tools :deep(a) { min-height: 44px; min-width: 44px; }
.admin-hub-tools :deep(:focus-visible) { outline: 2px solid #a5b4fc; outline-offset: 3px; }
.admin-hub-tools :deep([aria-pressed='true']) { color: var(--text-strong); }
@media (max-width: 480px) { .tool-config-row { align-items: flex-start; } }
</style>
