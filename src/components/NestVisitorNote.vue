<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { visitorMoods, visitorNotePreview, VISITOR_NOTE_LIMIT, type VisitorMood, type VisitorReactionResult } from '@/nest/visitor-reaction'

const props = defineProps<{ react: (mood: VisitorMood) => VisitorReactionResult; available: boolean }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const text = ref('')
const mood = ref<VisitorMood>('affectionate')
const composing = ref(false)
const status = ref('')
const preview = computed(() => visitorNotePreview(text.value))

function react(): void {
  if (composing.value) return
  const result = props.available ? props.react(mood.value) : 'unavailable'
  status.value = result === 'accepted'
    ? '已触发本机猫咪反应。文字只在这里预览，没有发送。'
    : result === 'cooldown'
      ? '让麦麦歇一歇，5 秒后再试。没有触发新的反应。'
      : '现在无法触发反应，请合上书本、回到屋内并等场景停稳后重试。文字没有发送。'
}

function keydown(event: KeyboardEvent): void {
  // Keep dialog input, WASD and arrow keys away from room navigation.
  event.stopPropagation()
  if (composing.value || event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  }
}

function cancel(event: Event): void {
  event.preventDefault()
  if (!composing.value) emit('close')
}

onMounted(() => panel.value?.showModal())
onBeforeUnmount(() => {
  text.value = ''
  status.value = ''
  composing.value = false
  panel.value?.close()
})
</script>

<template>
  <dialog ref="panel" class="visitor-note" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @cancel="cancel">
    <header>
      <h2 :id="`${id}-title`">给麦麦的本机小纸条</h2>
      <button type="button" class="close" autofocus aria-label="关闭并清空本机小纸条" @click="emit('close')">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
      </button>
    </header>
    <div class="note-content">
      <p :id="`${id}-privacy`" class="privacy">仅本次访问的本机预览，不会公开、上传或发送给站主。关闭即清空，不是留言送达。</p>
      <fieldset>
        <legend>选一种招呼</legend>
        <div class="moods">
          <button v-for="option in visitorMoods" :key="option.value" type="button" :aria-pressed="mood === option.value" @click="mood = option.value; status = ''">{{ option.label }}</button>
        </div>
      </fieldset>
      <label :for="`${id}-text`">短短一句话（可不填，仅在下方预览）</label>
      <textarea :id="`${id}-text`" v-model="text" rows="2" :maxlength="VISITOR_NOTE_LIMIT" autocomplete="off" spellcheck="false" @compositionstart="composing = true" @compositionend="composing = false"></textarea>
      <small>最多 {{ VISITOR_NOTE_LIMIT }} 字；只在本机预览。</small>
      <section v-if="preview" class="preview" aria-label="本机文字预览"><strong>仅你可见的预览</strong><p>{{ preview }}</p></section>
      <p v-if="!available" class="availability">回到屋内并等场景停稳后，才能触发猫咪反应。</p>
      <div class="form-row end">
        <button class="clear" type="button" @click="text = ''; status = ''">清空文字</button>
        <button class="react" type="button" :disabled="composing || !available" @click="react">触发本机猫咪反应</button>
      </div>
      <p class="result" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
      <small>每次反应间隔至少 5 秒；减少动态效果时由场景显示静态反馈。</small>
    </div>
  </dialog>
</template>

<style scoped>
.visitor-note { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(460px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.visitor-note::backdrop { background: #0813119c; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { min-height: 44px; min-width: 44px; padding: 8px 10px; border: 1px solid #ffffff40; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
button:focus-visible, textarea:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
.close { display: grid; place-items: center; margin-left: auto; flex: 0 0 44px; border: 0; }
.note-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
.privacy { margin: 0 0 16px; color: #e0e8df; }
fieldset { padding: 0; margin: 0 0 16px; border: 0; min-width: 0; } legend { margin-bottom: 8px; }
.moods { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.moods button[aria-pressed='true'] { background: #425b4c; border-color: #fff; font-weight: 650; }
label { display: block; margin-bottom: 6px; }
textarea { display: block; box-sizing: border-box; width: 100%; min-height: 72px; padding: 10px; border: 1px solid #ffffff55; border-radius: 6px; background: #0c1c18; color: #fff; resize: vertical; font: inherit; }
small { display: block; color: #c1d0c7; font-size: 12px; }
.preview { margin: 12px 0; padding: 10px; border-left: 2px solid #c1d0c7; background: #ffffff08; } .preview strong { font-size: 12px; color: #d3e0d8; } .preview p { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.form-row { margin-top: 12px; flex-wrap: wrap; gap: 8px; }
.react { background: #385445; } .result { margin: 10px 0; overflow-wrap: anywhere; } .availability { color: #e3d9c2; }
@media (max-height: 430px) { .note-content { padding: 10px 16px; } .privacy, fieldset { margin-bottom: 10px; } .moods { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; } .moods button { padding-inline: 4px; font-size: 12px; } }
</style>
