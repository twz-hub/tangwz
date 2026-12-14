<script setup lang="ts">
import { reactive, useId } from 'vue'
import { VISITOR_GREETINGS, isVisitorGreetingMood } from '@/nest/visitor-greetings'
import type { VisitorMood } from '@/nest/visitor-reaction'

const props = defineProps<{ disabled?: boolean; status?: string }>()
const emit = defineEmits<{ greet: [mood: VisitorMood] }>()
const id = useId()
const compositionState: { composing: boolean } = reactive({ composing: false })

function greet(event: MouseEvent, mood: unknown): void {
  if (props.disabled || compositionState.composing || !(event instanceof MouseEvent) || event.type !== 'click' || !event.isTrusted) return
  if (isVisitorGreetingMood(mood)) emit('greet', mood)
}

function guardKeyboard(event: KeyboardEvent): void {
  if (compositionState.composing || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    // IME confirmation must not activate a card or close the enclosing panel.
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  // Leave native Tab, button activation, and the enclosing panel's Escape intact.
  if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
}
</script>

<template>
  <section class="visitor-greetings" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`"
    @keydown="guardKeyboard" @keyup="guardKeyboard" @focusout="compositionState.composing = false"
    @compositionstart.stop="compositionState.composing = true" @compositionend.stop="compositionState.composing = false">
    <h3 :id="`${id}-title`">给麦麦打个招呼</h3>
    <p :id="`${id}-privacy`" class="privacy">选一张预写的问候卡。猫咪的反应只在当前页面显示；问候不会保存、上传或发送给站主。</p>
    <ul class="cards" role="list">
      <li v-for="card in VISITOR_GREETINGS" :key="card.mood">
        <button type="button" :disabled="disabled" @click="greet($event, card.mood)">
          <strong>{{ card.label }}</strong>
          <span>{{ card.text }}</span>
        </button>
      </li>
    </ul>
    <p class="status" role="status" aria-atomic="true">{{ status }}</p>
  </section>
</template>

<style scoped>
.visitor-greetings { min-width: 0; color: #f5f5ed; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 1rem; }
.privacy, .status { color: #d3e0d8; margin: 8px 0 0; }
.status:empty { margin: 0; }
.cards { display: grid; gap: 6px; margin: 10px 0 0; padding: 0; list-style: none; }
button {
  display: grid;
  gap: 2px;
  box-sizing: border-box;
  width: 100%;
  min-width: 44px;
  min-height: 44px;
  padding: 7px 10px;
  border: 1px solid #ffffff50;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  white-space: normal;
  overflow-wrap: anywhere;
  cursor: pointer;
  touch-action: manipulation;
}
button span { color: #d3e0d8; }
button:hover:not(:disabled) { background: #ffffff12; }
button:active:not(:disabled) { background: #ffffff20; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { opacity: .6; cursor: default; }
</style>
