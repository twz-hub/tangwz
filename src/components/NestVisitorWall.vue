<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { visitorMoods, type VisitorMood, type VisitorReactionResult } from '@/nest/visitor-reaction'
import { createVisitorWallEntry, visitorWallReactionText, visitorWallText, VISITOR_WALL_CAPACITY, VISITOR_WALL_TEXT_LIMIT, type VisitorWallEntry } from '@/nest/visitor-wall'

const props = defineProps<{ available: boolean; react: (mood: VisitorMood) => VisitorReactionResult }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const text = ref('')
const mood = ref<VisitorMood>('affectionate')
const composing = ref(false)
const status = ref('')
const notes = ref<Array<VisitorWallEntry & { id: number }>>([])
const count = computed(() => Array.from(visitorWallText(text.value)).length)
let nextId = 0
let closed = false
let locked = false
let previousFocus: HTMLElement | null = null
let background: HTMLElement | null = null
let previousInert = false
let previousOverflow = ''

function clear(): void {
  text.value = ''
  notes.value = []
  composing.value = false
  status.value = ''
}

function release(): void {
  if (!locked) return
  locked = false
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
}

function close(): void {
  if (closed) return
  closed = true
  clear()
  panel.value?.close()
  release()
  emit('close')
}

function add(): void {
  if (closed || composing.value) return
  if (notes.value.length >= VISITOR_WALL_CAPACITY) {
    status.value = '本机墙已满，请先移除一条或清空；输入仍保留，没有触发猫咪反应。'
    return
  }
  const entry = createVisitorWallEntry(text.value, mood.value, selected => props.available ? props.react(selected) : 'unavailable')
  if (!entry) {
    status.value = '请写下一句话，并选择列表中的一种招呼；没有触发猫咪反应。'
    return
  }
  notes.value.push({ ...entry, id: nextId++ })
  text.value = ''
  status.value = `已放到本机墙上。${visitorWallReactionText(entry.reaction)}`
}

function remove(noteId: number): void {
  notes.value = notes.value.filter(note => note.id !== noteId)
  status.value = '已从本机墙移除，没有发送或共享。'
}

function input(event: Event): void {
  const target = event.target as HTMLTextAreaElement
  text.value = composing.value ? target.value : visitorWallText(target.value)
  if (!composing.value) target.value = text.value
}

function compositionEnd(event: CompositionEvent): void {
  composing.value = false
  input(event)
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing.value || event.isComposing || event.keyCode === 229) {
    // Suppress implicit submission and native dialog cancel during IME confirmation.
    if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
}

function cancel(event: Event): void {
  event.preventDefault()
  if (!composing.value) close()
}

function visibilityChanged(): void {
  if (document.hidden) close()
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  try { panel.value?.showModal() } catch { close(); return }
  previousOverflow = document.body.style.overflow
  background = document.getElementById('app')
  if (background) { previousInert = background.inert; background.inert = true }
  document.body.style.overflow = 'hidden'
  locked = true
  document.addEventListener('visibilitychange', visibilityChanged)
  if (document.hidden) close()
})
onBeforeUnmount(() => {
  closed = true
  clear()
  document.removeEventListener('visibilitychange', visibilityChanged)
  panel.value?.close()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="visitor-wall" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @cancel="cancel" @close="close">
      <header>
        <h2 :id="`${id}-title`">本次访问的本机留言墙</h2>
        <button type="button" class="close" autofocus aria-label="关闭并清空本机留言墙" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
        </button>
      </header>
      <div class="wall-content">
        <p :id="`${id}-privacy`" class="privacy">仅你在本机可见，不会上传、发送给站主或共享给其他访客，不是留言送达。只放在当前弹窗内存中，不会保存；关闭、切到后台或离开即清空全部留言和输入。</p>
        <p class="capacity">你在这里放的留言：{{ notes.length }} / {{ VISITOR_WALL_CAPACITY }}。没有其他访客的留言。</p>
        <ol v-if="notes.length" class="notes" aria-label="仅你可见的本机留言">
          <li v-for="note in notes" :key="note.id">
            <strong>{{ visitorMoods.find(option => option.value === note.mood)?.label }}</strong>
            <p class="message">{{ note.text }}</p>
            <small>{{ visitorWallReactionText(note.reaction) }}</small>
            <button type="button" :aria-label="`移除第 ${notes.indexOf(note) + 1} 条本机留言`" @click="remove(note.id)">移除</button>
          </li>
        </ol>
        <p v-else class="empty">这里还是空的。写一句话，留在这次打开的本机墙上。</p>
        <form @submit.prevent="add">
          <fieldset>
            <legend>选一种给麦麦的招呼（只传递招呼类型，不传递文字）</legend>
            <div class="moods">
              <button v-for="option in visitorMoods" :key="option.value" type="button" :aria-pressed="mood === option.value" @click="mood = option.value; status = ''">{{ option.label }}</button>
            </div>
          </fieldset>
          <label :for="`${id}-text`">写一句本机留言</label>
          <textarea :id="`${id}-text`" :value="text" rows="2" autocomplete="off" spellcheck="false" :aria-describedby="`${id}-limit`" @input="input" @compositionstart="composing = true" @compositionend="compositionEnd"></textarea>
          <small :id="`${id}-limit`">{{ count }} / {{ VISITOR_WALL_TEXT_LIMIT }} 字（按 Unicode 字符计）；最多 {{ VISITOR_WALL_CAPACITY }} 条，满后请自行移除。</small>
          <p v-if="!available" class="availability">场景暂不可用：仍可放到本机墙上，但不会触发猫咪反应。</p>
          <div class="form-row end">
            <button type="button" @click="clear">清空全部留言和输入</button>
            <button type="submit" class="add" :disabled="composing || !text.trim() || notes.length >= VISITOR_WALL_CAPACITY">放到本机墙上并招呼麦麦</button>
          </div>
        </form>
        <p class="result" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <small>猫咪反应沿用至少 5 秒间隔。仅明确接受时才标记已触发；冷却或不可用也会保留本机留言，不会自动重试。</small>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.visitor-wall { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(540px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.visitor-wall::backdrop { background: #0813119c; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 10px; border: 1px solid #ffffff40; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:focus-visible, textarea:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
.close { display: grid; place-items: center; margin-left: auto; flex: 0 0 44px; border: 0; }
.wall-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
.privacy { margin: 0 0 12px; color: #e0e8df; }
.capacity, .empty { color: #d3e0d8; }
.notes { display: grid; gap: 12px; margin: 12px 0 20px; padding: 0; list-style: none; }
.notes li { min-width: 0; padding: 12px; border-left: 2px solid #c1d0c7; background: #ffffff08; }
.notes strong { font-size: 12px; color: #d3e0d8; } .notes button { margin-top: 8px; }
.message { margin: 6px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
fieldset { padding: 0; margin: 0 0 16px; border: 0; min-width: 0; } legend { margin-bottom: 8px; }
.moods { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.moods button[aria-pressed='true'] { background: #425b4c; border-color: #fff; font-weight: 650; }
label { display: block; margin-bottom: 6px; }
textarea { display: block; box-sizing: border-box; width: 100%; min-height: 72px; padding: 10px; border: 1px solid #ffffff55; border-radius: 6px; background: #0c1c18; color: #fff; resize: vertical; font: inherit; }
small { display: block; color: #c1d0c7; font-size: 12px; overflow-wrap: anywhere; }
.form-row { margin-top: 12px; flex-wrap: wrap; gap: 8px; }
.add { background: #385445; } .result { margin: 10px 0; overflow-wrap: anywhere; } .availability { color: #e3d9c2; }
@media (max-height: 430px) { .wall-content { padding: 10px 16px; } .privacy, fieldset { margin-bottom: 10px; } }
</style>
