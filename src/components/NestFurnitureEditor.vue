<script setup lang="ts">
import { ref, useId } from 'vue'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, sampleFurnitureLayout, type FurnitureLayoutId } from '@/nest/furniture-editor'

const props = defineProps<{ selected: FurnitureLayoutId; disabled?: boolean }>()
const emit = defineEmits<{ select: [id: FurnitureLayoutId]; reset: [] }>()
const id = useId()
const composing = ref(false)
// A composition sketch, not a second source of placement coordinates or a pick target.
const sketches = FURNITURE_LAYOUTS.map(option => ({ ...option, placements: sampleFurnitureLayout(option.id) }))
function sketchPoint(position: readonly [number, number, number]): string {
  return `translate(${18 + (position[2] + 2.1) / 2.6 * 112} ${43 - (position[1] - 2.1) / .7 * 28})`
}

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
      <button v-for="option in sketches" :key="option.id" type="button"
        :data-furniture-layout="option.id" :aria-pressed="selected === option.id"
        :aria-label="`${option.label}：${option.description}`" :disabled="disabled" @click="choose(option.id)">
        <svg class="preset-sketch" viewBox="0 0 150 50" aria-hidden="true" focusable="false">
          <path d="M12 43V9h126v34" />
          <g v-for="item in option.placements" :key="item.id" :data-preset-item="item.id" :transform="sketchPoint(item.position)">
            <path v-if="item.id === 'wall-sprig'" d="M0-6V6m-4-3 4-4 4 2m-4-3 3-3" />
            <path v-else-if="item.id === 'keepsake-shelf'" d="M-7 3H7m-5 0v3M5 3v3M-4 2v-5h5v5m2 0v-3h3v3" />
            <path v-else d="M-5-5H5M-4-4v8l4 2 4-2v-8M-2-1h4m-4 3h4" />
          </g>
        </svg>
        <span class="preset-copy"><strong>{{ option.label }}</strong><small>{{ option.description }}</small></span>
        <span class="selected-mark" aria-hidden="true">{{ selected === option.id ? '已选' : '选择' }}</span>
      </button>
    </div>
    <p class="hint">三件轮廓仅说明预设构图，不代表已解锁或已摆放；收起项保持收起。</p>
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
.preset-sketch { flex-basis: 84px; width: 84px; height: 40px; stroke-width: 1.5; }
.preset-copy { min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; }
.preset-copy small { color: #e4e7ec; font-size: 11px; line-height: 1.6; }
.selected-mark { margin-left: auto; flex-shrink: 0; font-size: 11px; }
@media (max-width: 400px) { .preset-sketch { flex-basis: 60px; width: 60px; } }
.reset { margin-top: 5px; }
</style>
