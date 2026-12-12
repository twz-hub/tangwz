<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, useId } from 'vue'
import {
  decorationLayoutCommitId,
  decorationLayoutPlan,
  decorationPlanToggleId,
  decorationThemeLabel,
} from '@/nest/decoration-planner'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, type FurnitureLayoutId } from '@/nest/furniture-editor'
import type { RoomFestival } from '@/nest/room-festivals'
import type { RoomGrowthDecorationId, RoomGrowthState } from '@/nest/room-growth'

const props = withDefaults(defineProps<{
  state: RoomGrowthState
  selectedLayout: FurnitureLayoutId
  theme: RoomFestival
  disabled?: boolean
  visible?: boolean
}>(), { disabled: false, visible: true })
const emit = defineEmits<{
  'select-layout': [id: FurnitureLayoutId]
  'toggle-decoration': [id: RoomGrowthDecorationId]
}>()
const id = useId()
const previewLayout = ref<FurnitureLayoutId | null>(null)
const composing = ref(false)

const plan = computed(() => decorationLayoutPlan(props.state, props.selectedLayout))
const preview = computed(() => previewLayout.value
  ? decorationLayoutPlan(props.state, previewLayout.value)
  : null)
const themeLabel = computed(() => decorationThemeLabel(props.theme))

function clearPreview(): void {
  previewLayout.value = null
}

watch(() => [props.state, props.selectedLayout, props.theme, props.disabled, props.visible], clearPreview)
onBeforeUnmount(clearPreview)

function trustedClick(event: MouseEvent): boolean {
  return props.visible && !props.disabled && !composing.value
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}

function selectPreview(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event) || !isFurnitureLayoutId(value)) return
  previewLayout.value = value
}

function applyPreview(event: MouseEvent): void {
  if (!trustedClick(event)) return
  const validId = decorationLayoutCommitId(props.selectedLayout, previewLayout.value, props.disabled)
  if (!validId) return
  emit('select-layout', validId)
  clearPreview()
}

function toggleDecoration(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event)) return
  const validId = decorationPlanToggleId(props.state, value, props.disabled)
  if (validId) emit('toggle-decoration', validId)
}

function guardKeyboard(event: KeyboardEvent): void {
  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  if (event.key !== 'Tab' && event.key !== 'Escape') event.stopPropagation()
}
</script>

<template>
  <section class="decoration-planner" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-hint`"
    data-decoration-planner @keydown="guardKeyboard" @keyup="guardKeyboard" @click.stop
    @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">墙饰摆放预演</h3>
    <p :id="`${id}-hint`" class="hint">只预演现有的安全墙饰布局；不会移动家具、书架或书本。</p>
    <p class="theme" role="status" aria-live="polite">当前装饰主题：{{ themeLabel }}</p>

    <div class="layouts" role="group" aria-label="预演墙饰布局">
      <button v-for="option in FURNITURE_LAYOUTS" :key="option.id" type="button"
        :data-decoration-plan-preview="option.id" :disabled="disabled"
        :aria-pressed="previewLayout === option.id" :aria-label="`${option.label}：${option.description}`"
        @click="selectPreview($event, option.id)">
        <span>{{ option.label }}</span>
        <small>{{ option.description }}</small>
      </button>
    </div>
    <p class="preview" aria-live="polite" aria-atomic="true">
      {{ preview ? `预演：${preview.layout.label}。${preview.placed.length ? `当前摆放 ${preview.placed.map(item => item.title).join('、')}。` : '尚未摆放已解锁的墙饰。'}` : `当前布局：${plan.layout.label}。选择一个布局查看介绍。` }}
    </p>
    <button type="button" class="apply" data-decoration-plan-apply :disabled="disabled || !previewLayout || previewLayout === selectedLayout"
      @click="applyPreview($event)">采用预演布局</button>

    <ul class="decorations" aria-label="已有墙饰">
      <li v-for="item in plan.items" :key="item.id">
        <span><strong>{{ item.title }}</strong><small>{{ item.unlocked ? item.selected ? '已摆放' : '已解锁' : '未解锁' }}</small></span>
        <button type="button" :data-decoration-plan-toggle="item.id" :disabled="disabled || !item.unlocked"
          :aria-pressed="item.selected" :aria-label="`${item.title}，${item.unlocked ? item.selected ? '已摆放，点击收起' : '已解锁，点击摆放' : '尚未解锁'}`"
          @click="toggleDecoration($event, item.id)">{{ item.unlocked ? item.selected ? '收起' : '摆放' : '未解锁' }}</button>
      </li>
    </ul>
    <p class="privacy">预演和按钮只调用当前访问中的已有装饰状态，不购买、不上传、不新增保存；关闭或离开后预演清空。</p>
  </section>
</template>

<style scoped>
.decoration-planner { min-width: 0; color: #fff; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 14px; font-weight: 600; }
.hint, .theme, .preview, .privacy { margin: 7px 0 0; color: #e4e7ec; }
.theme, .preview { color: #fff; }
.layouts { display: grid; gap: 5px; margin-top: 10px; }
.layouts button, .apply, .decorations button { display: flex; align-items: center; gap: 8px; min-width: 44px; min-height: 44px; padding: 7px 9px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; text-align: left; cursor: pointer; touch-action: manipulation; }
.layouts button { width: 100%; justify-content: space-between; }
.layouts small { color: #d5d9e0; }
button[aria-pressed='true'] { border-color: #ffffff40; background: #ffffff10; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { color: #d5d9e0; cursor: default; }
.apply { margin-top: 5px; width: 100%; justify-content: center; border-color: #ffffff30; }
.decorations { display: grid; gap: 5px; margin: 12px 0 0; padding: 0; list-style: none; }
.decorations li { display: flex; align-items: center; gap: 8px; min-width: 0; }
.decorations li > span { display: grid; min-width: 0; flex: 1; }
.decorations small { color: #d5d9e0; }
.decorations button { flex: 0 0 auto; justify-content: center; }
</style>
