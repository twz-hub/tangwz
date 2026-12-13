<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { decorationShopCatalog, decorationShopToggleId } from '@/nest/decoration-shop'
import type { RoomGrowthDecorationId, RoomGrowthState } from '@/nest/room-growth'

const props = defineProps<{ state: RoomGrowthState; disabled?: boolean; storageAvailable: boolean }>()
const emit = defineEmits<{ toggle: [id: RoomGrowthDecorationId] }>()
const id = useId()
// Only a catalog preview lives here; parent unmount on close/hide discards it.
const previewId = ref<RoomGrowthDecorationId | null>(null)
const composing = ref(false)
const catalog = computed(() => decorationShopCatalog(props.state))
const preview = computed(() => catalog.value.items.find(item => item.id === previewId.value))

function trustedClick(event: MouseEvent): boolean {
  return !props.disabled && !composing.value && event instanceof MouseEvent
    && event.type === 'click' && event.isTrusted
}

function selectPreview(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event)) return
  const item = catalog.value.items.find(item => item.id === value)
  if (item) previewId.value = item.id
}

function toggle(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event)) return
  const validId = decorationShopToggleId(props.state, value, props.disabled)
  if (validId) emit('toggle', validId)
}

function guardKeyboard(event: KeyboardEvent): void {
  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  // Native button activation/Tab and the parent's Escape remain intact.
  if (event.key !== 'Tab' && event.key !== 'Escape') event.stopPropagation()
}
</script>

<template>
  <section class="decoration-shop" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-hint`" data-decoration-shop
    @keydown="guardKeyboard" @keyup="guardKeyboard" @focusout="composing = false"
    @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">小窝装饰目录</h3>
    <p :id="`${id}-hint`">通过不同种类的真实物件互动解锁，不用购买。查看介绍不会解锁或改变摆放；每种互动只记一次。</p>
    <p role="status" aria-live="polite" aria-atomic="true">已体验 {{ catalog.count }} 种互动 · 已解锁 {{ catalog.items.filter(item => item.unlocked).length }} / {{ catalog.items.length }}</p>
    <ul class="catalog">
      <li v-for="item in catalog.items" :key="item.id">
        <strong>{{ item.title }}</strong>
        <span>{{ item.description }}</span>
        <span>{{ item.unlocked ? '已解锁' : '尚未解锁' }} · 需要 {{ item.required }} 种互动，当前 {{ Math.min(catalog.count, item.required) }} / {{ item.required }}</span>
        <div class="actions">
          <button type="button" :data-decoration-preview="item.id" :disabled="disabled"
            :aria-pressed="previewId === item.id" :aria-controls="`${id}-preview`" :aria-label="`查看${item.title}介绍`"
            @click="selectPreview($event, item.id)">查看介绍</button>
          <button type="button" :data-decoration-toggle="item.id" :disabled="disabled || !item.unlocked"
            :aria-pressed="item.selected" :aria-label="`${item.title}，${item.unlocked ? item.selected ? '已摆放，点击收起' : '已解锁，点击摆放' : `体验 ${item.required} 种互动后解锁`}`"
            @click="toggle($event, item.id)">{{ item.unlocked ? item.selected ? '收起' : '摆放' : '未解锁' }}</button>
        </div>
      </li>
    </ul>
    <p :id="`${id}-preview`" class="preview" aria-live="polite" aria-atomic="true">{{ preview ? `${preview.title}：${preview.description}。${preview.unlocked ? preview.selected ? '当前已摆放。' : '已解锁，可摆放。' : `体验 ${preview.required} 种不同互动后解锁。`}` : '选择查看介绍，仅预览文字，不改变房间。' }}</p>
    <p>{{ storageAvailable ? '摆放沿用当前浏览器的小窝成长记录，不上传、不同步；清除浏览器数据会重置。' : '浏览器无法保存，目前仅本页会话保留；刷新或离页后会重置。' }} 介绍预览关闭后清空。</p>
  </section>
</template>

<style scoped>
.decoration-shop { min-width: 0; color: #fff; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 15px; }
p { margin: 8px 0 0; color: #d5d9e0; }
p[role=status], .preview { color: #fff; }
.catalog { display: grid; gap: 12px; margin: 12px 0 0; padding: 0; list-style: none; }
.catalog li { display: grid; min-width: 0; gap: 4px; }
.catalog li > span { color: #d5d9e0; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
button { flex: 1; min-width: 44px; min-height: 44px; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: #fff; font: inherit; white-space: normal; overflow-wrap: anywhere; cursor: pointer; touch-action: manipulation; }
button[aria-pressed=true] { background: #ffffff09; border-color: #ffffff26; }
button:hover:not(:disabled) { background: #ffffff12; }
button:active:not(:disabled) { background: #ffffff20; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { color: #d5d9e0; cursor: default; }
</style>
