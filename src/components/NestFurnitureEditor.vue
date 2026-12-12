<script setup lang="ts">
import { ref, useId } from 'vue'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, type FurnitureLayoutId } from '@/nest/furniture-editor'

const props = defineProps<{ selected: FurnitureLayoutId; disabled?: boolean }>()
const emit = defineEmits<{ select: [id: FurnitureLayoutId]; reset: [] }>()
const id = useId()
const composing = ref(false)

function guardKeyboard(event: KeyboardEvent): void {
  // Do not drive the room's WASD/arrow controls. Keep native Tab/button behavior.
  event.stopPropagation()
  if ((event.isComposing || event.keyCode === 229 || composing.value || event.repeat)
    && (event.key === 'Enter' || event.key === ' ' || event.keyCode === 229)) event.preventDefault()
}
function choose(value: unknown): void {
  if (!props.disabled && !composing.value && isFurnitureLayoutId(value) && value !== props.selected) emit('select', value)
}
function reset(): void {
  if (!props.disabled && !composing.value && props.selected !== 'original') emit('reset')
}
</script>

<template>
  <section class="furniture-editor" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-hint`"
    data-furniture-editor @keydown="guardKeyboard" @keyup="guardKeyboard" @click.stop
    @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">墙饰摆位</h3>
    <p :id="`${id}-hint`" class="hint">只调整已解锁并摆放的三件墙饰；不会移动家具、书架或书本。</p>
    <div class="layouts" role="group" aria-label="选择安全墙饰布局">
      <button v-for="option in FURNITURE_LAYOUTS" :key="option.id" type="button"
        :data-furniture-layout="option.id" :aria-pressed="selected === option.id"
        :aria-label="`${option.label}：${option.description}`" :disabled="disabled" @click="choose(option.id)">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path v-if="option.id === 'original'" d="M3 5h4v14H3zm7 0h4v14h-4zm7 0h4v14h-4z" />
          <path v-else-if="option.id === 'airy'" d="M2 3h4v11H2zm8 6h4v12h-4zm8-6h4v11h-4z" />
          <path v-else d="M5 6h4v12H5zm5 0h4v12h-4zm5 0h4v12h-4z" />
        </svg>
        <span>{{ option.label }}</span>
        <span class="selected-mark" aria-hidden="true">{{ selected === option.id ? '已选' : '选择' }}</span>
      </button>
    </div>
    <button type="button" class="reset" :disabled="disabled || selected === 'original'" @click="reset">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" /></svg>
      恢复原位
    </button>
    <p class="privacy">本次访问不保存，不上传、不同步；刷新或离页后恢复原位。</p>
  </section>
</template>

<style scoped>
.furniture-editor { min-width: 0; color: #fff; padding: 12px 0 4px; }
h3 { margin: 0; font-size: 14px; font-weight: 600; }
.hint, .privacy { margin: 8px 0 0; color: #e4e7ec; font-size: 11px; line-height: 1.7; overflow-wrap: anywhere; }
.layouts { display: grid; gap: 5px; margin-top: 10px; }
button { display: flex; align-items: center; gap: 8px; min-width: 44px; min-height: 44px; padding: 8px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; font-size: 12px; text-align: left; cursor: pointer; touch-action: manipulation; }
.layouts button { width: 100%; }
button[aria-pressed=true] { border-color: #ffffff40; background: #ffffff09; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { color: #d5d9e0; cursor: default; }
svg { flex: 0 0 22px; width: 22px; height: 22px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.selected-mark { margin-left: auto; flex-shrink: 0; font-size: 11px; }
.reset { margin-top: 5px; }
</style>
