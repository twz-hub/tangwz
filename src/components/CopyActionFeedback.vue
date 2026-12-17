<script setup lang="ts">
import { ref, useId } from 'vue'
import type { CopyActionState } from '@/composables/useCopyActionFeedback'

const props = defineProps<{
  state: CopyActionState
  message: string
  text: string
}>()
const emit = defineEmits<{ dismiss: [] }>()
const inputId = `copy-manual-${useId()}`
const textarea = ref<HTMLTextAreaElement | null>(null)

function selectAll(): void {
  textarea.value?.focus()
  textarea.value?.select()
}

function selectOnFocus(): void {
  textarea.value?.select()
}
</script>

<template>
  <section v-if="state !== 'idle'" class="copy-action-feedback" aria-label="复制结果">
    <p class="copy-action-message" role="status" aria-live="polite" aria-atomic="true">
      {{ message }}
    </p>
    <template v-if="state === 'manual' && text">
      <label class="copy-action-label" :for="inputId">
        文本已保留在此处；点选文本框后按 Ctrl+C 或 ⌘C 复制。
      </label>
      <textarea
        :id="inputId"
        ref="textarea"
        class="copy-action-text"
        :value="text"
        readonly
        rows="4"
        spellcheck="false"
        aria-label="需要手动复制的文本"
        @focus="selectOnFocus"
      />
      <button class="copy-action-select" type="button" @click="selectAll">
        全选文本
      </button>
    </template>
    <button class="copy-action-dismiss" type="button" aria-label="关闭复制提示" @click="emit('dismiss')">
      关闭提示
    </button>
  </section>
</template>

<style scoped>
.copy-action-feedback {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px 12px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--accent, #818cf8) 38%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent, #818cf8) 9%, transparent);
  color: var(--text-normal, #e5e7eb);
  font-size: 12px;
  line-height: 1.55;
}

.copy-action-message,
.copy-action-label {
  grid-column: 1 / -1;
  margin: 0;
}

.copy-action-text {
  grid-column: 1 / -1;
  width: 100%;
  min-width: 0;
  max-height: 12rem;
  resize: vertical;
  overflow: auto;
  padding: 9px 10px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.18);
  color: var(--text-strong, #fff);
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.copy-action-text:focus-visible,
.copy-action-feedback button:focus-visible {
  outline: 2px solid var(--accent, #a5b4fc);
  outline-offset: 2px;
}

.copy-action-feedback button {
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.copy-action-select {
  justify-self: start;
}

.copy-action-dismiss {
  grid-column: 2;
  grid-row: 1;
  justify-self: end;
}

@media (max-width: 420px) {
  .copy-action-feedback {
    grid-template-columns: minmax(0, 1fr);
  }

  .copy-action-dismiss {
    grid-column: 1;
    grid-row: auto;
    justify-self: start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .copy-action-feedback,
  .copy-action-feedback * {
    scroll-behavior: auto;
    transition-duration: 0.01ms !important;
  }
}
</style>
