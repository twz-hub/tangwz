<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import type { ReadingPreferences } from '@/lib/nest-reading-preferences'

const props = defineProps<{ modelValue: ReadingPreferences; open: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: ReadingPreferences]; 'update:open': [value: boolean] }>()
const trigger = ref<HTMLButtonElement>()
const panelId = useId()
const choices = [
  { key: 'fontSize', label: '字号', values: [['small', '小'], ['standard', '标准'], ['large', '大']] },
  { key: 'lineHeight', label: '行距', values: [['compact', '紧凑'], ['comfortable', '舒适'], ['relaxed', '宽松']] },
  { key: 'paper', label: '纸色', values: [['light', '浅纸'], ['dim', '柔暗']] },
] as const

function choose(key: keyof ReadingPreferences, value: string): void {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}
function close(): void {
  emit('update:open', false)
  void nextTick(() => trigger.value?.focus({ preventScroll: true }))
}
function keydown(event: KeyboardEvent): void {
  if (!props.open || event.isComposing || event.keyCode === 229 || event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  close()
}
</script>

<template>
  <div class="reading-settings" @keydown="keydown">
    <button ref="trigger" type="button" class="settings-toggle" :aria-expanded="open" :aria-controls="panelId" @click="emit('update:open', !open)">阅读设置</button>
    <section v-if="open" :id="panelId" class="settings-panel" aria-label="阅读设置">
      <div class="settings-heading"><span>阅读设置</span><button type="button" aria-label="收起阅读设置" @click="close">完成</button></div>
      <fieldset v-for="choice in choices" :key="choice.key">
        <legend>{{ choice.label }}</legend>
        <div class="settings-options">
          <button v-for="[value, label] in choice.values" :key="value" type="button" :aria-pressed="modelValue[choice.key] === value" :data-reading-setting="`${choice.key}:${value}`" @click="choose(choice.key, value)">{{ label }}</button>
        </div>
      </fieldset>
      <p>选择会保存在这台设备上</p>
    </section>
  </div>
</template>

<style scoped>
.reading-settings { flex-shrink: 0; }
.settings-toggle { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 6px 10px; border: 0; border-radius: 3px; color: inherit; background: transparent; font-size: 12px; line-height: 1.5; white-space: nowrap; }
.settings-toggle:hover, .settings-toggle[aria-expanded=true] { background: #8d9c8f26; color: #eee5c6; }
.settings-panel { position: absolute; top: 100px; right: 10px; z-index: 15; width: min(300px, calc(100% - 20px)); max-height: calc(100dvh - 160px); overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box; padding: 16px; border: 1px solid #c9d4c34d; border-radius: 4px; color: #e2e8dd; background: #202c25; box-shadow: 0 12px 35px #0006; }
.settings-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; }
.settings-heading button { min-height: 36px; border: 0; background: none; color: #c9dcc9; font-size: 12px; text-decoration: underline; text-underline-offset: 4px; }
fieldset { min-width: 0; border: 0; margin: 8px 0 12px; padding: 0; }
legend { margin-bottom: 7px; padding: 0; color: #bbc8b8; font-size: 11px; }
.settings-options { display: flex; gap: 6px; }
.settings-options button { flex: 1; min-width: 0; min-height: 38px; padding: 4px 6px; border: 1px solid #c0d0b84a; border-radius: 3px; color: #d3dfcc; background: transparent; font-size: 12px; }
.settings-options button[aria-pressed=true] { border-color: #d7d6a8; background: #d7d6a81a; color: #fff3c7; }
.settings-panel p { margin: 8px 0 0; color: #abbba4; font-size: 10px; }
button { cursor: pointer; font-family: inherit; }
button:focus-visible { outline: 2px solid #9dcdb4; outline-offset: 2px; }
@media (max-height: 539px) { .settings-panel { top: 82px; max-height: calc(100dvh - 100px); padding: 10px 14px; } fieldset { margin: 3px 0 7px; } .settings-panel p { margin-top: 4px; } }
</style>
