<script setup lang="ts">
import { computed, ref } from 'vue'

let datePickerUid = 0

/**
 * 站内统一日期控件：原生 date input 的显示格式改不了（浏览器按区域显示 2026/10/26），
 * 这里把它藏起来，表面渲染"2026 年 10 月 26 日"，点击用 showPicker() 唤起原生日历。
 * 根元素会从父组件接收 .field 等作用域样式（Vue 会把父作用域 id 挂到组件根上）。
 */
const props = defineProps<{ modelValue: string; placeholder?: string; id?: string; label?: string }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const inputRef = ref<HTMLInputElement>()
const inputId = props.id ?? `date-picker-${++datePickerUid}`
const inputLabel = computed(() => props.label || props.placeholder || '选择日期')

const display = computed(() => {
  if (!props.modelValue) return ''
  const [y, m, d] = props.modelValue.split('-').map(Number)
  if (!y || !m || !d) return ''
  return `${y} 年 ${m} 月 ${d} 日`
})

function open(): void {
  const input = inputRef.value
  if (!input) return
  // showPicker 需要用户手势且输入框未隐藏；旧浏览器兜底聚焦
  try {
    input.showPicker()
  } catch {
    input.focus()
  }
}

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="date-picker" @click="open">
    <span class="dp-display" :class="{ 'is-empty': !display }">
      {{ display || placeholder || '选择日期' }}
    </span>
    <svg class="dp-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path
        d="M7 2v2M17 2v2M3.5 8.5h17M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 9h2v2H8v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Z"
        stroke="currentColor"
        stroke-width="1.7"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <input
      ref="inputRef"
      :id="inputId"
      class="dp-native"
      type="date"
      :aria-label="inputLabel"
      :value="modelValue"
      @input="onInput"
    />
  </div>
</template>

<style scoped>
.date-picker {
  position: relative;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.date-picker:focus-within {
  outline: 2px solid rgba(129, 140, 248, 0.65);
  outline-offset: 2px;
  border-radius: inherit;
}

.dp-display {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
  text-align: left;
}

.dp-display.is-empty {
  color: var(--text-dim);
}

.dp-icon {
  flex-shrink: 0;
  margin-left: 10px;
  margin-right: 2px;
  color: var(--text-dim);
  pointer-events: none;
}

.dp-native {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  border: none;
  padding: 0;
  cursor: pointer;
}
</style>
