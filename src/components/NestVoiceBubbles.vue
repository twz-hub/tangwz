<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { getVoiceBubble, VOICE_BUBBLE_CAPACITY, type VoiceBubble, type VoiceBubbleId, type VoiceBubbleQueue } from '@/nest/voice-bubbles'

const props = defineProps<{ state: VoiceBubbleQueue }>()
const emit = defineEmits<{ dismiss: [id: VoiceBubbleId]; advance: [] }>()
const id = useId()
const panel = ref<HTMLElement>()
const composing = ref(false)
// Render only canonical fixed text, even if a caller accidentally supplies a
// copied entry with additional fields. The parent owns the actual queue.
const bubbles = computed(() => props.state.slice(0, VOICE_BUBBLE_CAPACITY)
  .map(entry => getVoiceBubble(entry?.id))
  .filter((entry, index, entries): entry is VoiceBubble => entry !== null && entries.indexOf(entry) === index))

function dismiss(bubbleId: VoiceBubbleId): void {
  if (composing.value || !bubbles.value.some(bubble => bubble?.id === bubbleId)) return
  // A removed button must not leave focus on the document or the scene canvas.
  panel.value?.focus({ preventScroll: true })
  emit('dismiss', bubbleId)
}

function advance(): void {
  if (composing.value || !bubbles.value.length) return
  panel.value?.focus({ preventScroll: true })
  emit('advance')
}

function keydown(event: KeyboardEvent): void {
  // Preserve native Tab, button activation and the enclosing dialog's Escape
  // cancel, while keeping room WASD/arrow handlers away from this surface.
  event.stopPropagation()
  if ((composing.value || event.isComposing || event.keyCode === 229)
    && (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape')) event.preventDefault()
}
</script>

<template>
  <section ref="panel" class="voice-bubbles" tabindex="-1" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`"
    @keydown="keydown" @keyup.stop @keypress.stop @pointerdown.stop @click.stop
    @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <header>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8l-5 4v-4H2V5a2 2 0 0 1 2-2Zm0 2v11h1v1.84L7.3 16H20V5H4Zm3 3h10v2H7V8Zm0 4h7v2H7v-2Z" /></svg>
      <h3 :id="`${id}-title`">麦麦的创作猫语字幕</h3>
    </header>
    <p :id="`${id}-privacy`" class="privacy">预写的固定短句，只在本机展示，不会保存或共享。不是语音识别，也不表示麦麦听见了你；静音时同样可读。</p>
    <div role="status" aria-live="polite" aria-atomic="true" class="current">
      <p v-if="bubbles[0]">{{ bubbles[0].text }}</p>
      <p v-else class="empty">暂时没有猫语字幕。与麦麦互动后，可在这里阅读固定短句。</p>
    </div>
    <ol v-if="bubbles.length" class="queue" aria-label="本机猫语字幕队列">
      <li v-for="(bubble, index) in bubbles" :key="bubble.id">
        <span v-if="index === 0" class="queue-label">当前字幕</span>
        <span v-else class="pending">{{ bubble.text }}</span>
        <button type="button" :disabled="composing" :aria-label="`移除第 ${index + 1} 条猫语字幕`" @click="dismiss(bubble.id)">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
          <span>移除</span>
        </button>
      </li>
    </ol>
    <div v-if="bubbles.length" class="form-row end">
      <small>{{ bubbles.length }} / {{ VOICE_BUBBLE_CAPACITY }} 条；手动翻看或移除。</small>
      <button type="button" :disabled="composing" @click="advance">{{ bubbles.length > 1 ? '下一句' : '收起这句' }}</button>
    </div>
  </section>
</template>

<style scoped>
.voice-bubbles { box-sizing: border-box; width: 100%; min-width: 0; padding: 14px; color: #f5f5ed; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
header { display: flex; align-items: center; gap: 8px; }
header svg { flex: 0 0 22px; color: #fff; }
h3 { margin: 0; font-size: 16px; font-weight: 600; }
.privacy { margin: 8px 0 12px; color: #d3e0d8; font-size: 12px; }
.current { padding: 12px; border-inline-start: 2px solid #c1d0c7; background: #ffffff08; }
.current p { margin: 0; }
.empty, small { color: #c1d0c7; }
.queue { display: grid; gap: 6px; margin: 10px 0; padding: 0; list-style: none; }
.queue li { display: flex; align-items: center; gap: 8px; min-width: 0; }
.queue-label, .pending { flex: 1; min-width: 0; }
.queue-label { font-size: 12px; color: #d3e0d8; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 10px; border: 1px solid #ffffff40; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; transition: background-color .15s ease; }
button svg { flex: 0 0 18px; }
button:hover, button:focus-visible { background: #ffffff12; }
button:active { background: #ffffff20; }
button:disabled { opacity: .55; cursor: default; }
button:focus-visible, .voice-bubbles:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.form-row { flex-wrap: wrap; gap: 8px; }
small { flex: 1; min-width: 0; font-size: 12px; }
@media (prefers-reduced-motion: reduce) {
  button, button:hover, button:focus-visible, button:active { transition: none; animation: none; transform: none; }
}
</style>
