<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId } from 'vue'
import { VISITOR_BOARD_CAPACITY, VISITOR_BOARD_TEXT_LIMIT, visitorBoardCharacterCount, visitorBoardText, type VisitorBoard, type VisitorBoardClearRequest } from '@/nest/visitor-board'

const props = defineProps<{ board: VisitorBoard }>()
const id = useId()
const textarea = shallowRef<HTMLTextAreaElement>()
const cancelButton = shallowRef<HTMLButtonElement>()
const editorKey = ref(0)
const draft = ref('')
const composing = ref(false)
const status = ref('')
const clearRequest = ref<VisitorBoardClearRequest | null>(null)
const entries = computed(() => props.board.entries)
const full = computed(() => entries.value.length >= VISITOR_BOARD_CAPACITY)
const count = computed(() => visitorBoardCharacterCount(draft.value))
const retiredEditors = new WeakSet<HTMLTextAreaElement>()
let active = true
let hidden = false

function cancelRequest(): void {
  if (clearRequest.value !== null) props.board.cancelClear(clearRequest.value)
  clearRequest.value = null
}

function editorFor(event: Event): HTMLTextAreaElement | undefined {
  const editor = textarea.value
  return active && !hidden && editor && !retiredEditors.has(editor) && event.currentTarget === editor ? editor : undefined
}

function updateDraft(editor: HTMLTextAreaElement): void {
  const bounded = visitorBoardText(editor.value)
  if (draft.value !== bounded) {
    cancelRequest()
    status.value = ''
    draft.value = bounded
  }
  if (editor.value !== bounded) editor.value = bounded
}

function onInput(event: InputEvent): void {
  const editor = editorFor(event)
  if (!editor || composing.value || event.isComposing) return
  updateDraft(editor)
}

function compositionStart(event: CompositionEvent): void {
  if (!editorFor(event)) return
  cancelRequest()
  composing.value = true
}

function compositionEnd(event: CompositionEvent): void {
  const editor = editorFor(event)
  if (!editor || !composing.value) return
  composing.value = false
  updateDraft(editor)
}

function onKeydown(event: KeyboardEvent): void {
  // Leave native IME confirmation, Escape, and textarea newlines intact.
  if (composing.value || event.isComposing || event.keyCode === 229) event.stopPropagation()
}

function emptyDraft(): void {
  draft.value = ''
  if (textarea.value) textarea.value.value = ''
}

function canAct(): boolean {
  return active && !hidden && !composing.value
}

function add(): void {
  if (!canAct()) return
  cancelRequest()
  const result = props.board.add(draft.value)
  if (result === 'added') {
    emptyDraft()
    status.value = '已添加到本页留言板，未发送。'
    textarea.value?.focus({ preventScroll: true })
  } else if (result === 'full') {
    status.value = '留言板已满。请先移除一条；输入尚未清空。'
  } else if (result === 'empty') {
    status.value = '请输入非空白内容。'
  }
}

function remove(entryId: number): void {
  if (!canAct() || !props.board.remove(entryId)) return
  cancelRequest()
  status.value = '已从本页留言板移除。'
  textarea.value?.focus({ preventScroll: true })
}

async function requestClear(): Promise<void> {
  if (!canAct() || (!draft.value && !entries.value.length)) return
  const request = props.board.requestClear(Boolean(draft.value))
  clearRequest.value = request
  if (request === null) return
  await nextTick()
  if (active && !hidden && clearRequest.value === request) cancelButton.value?.focus({ preventScroll: true })
}

function cancelClear(): void {
  if (!canAct()) return
  cancelRequest()
  status.value = '已取消清空。'
  textarea.value?.focus({ preventScroll: true })
}

function confirmClear(): void {
  const request = clearRequest.value
  if (!canAct() || request === null) return
  const cleared = props.board.confirmClear(request)
  cancelRequest()
  if (cleared) emptyDraft()
  status.value = cleared ? '已清空本页留言和输入。' : '内容已变化，请重新确认。'
  textarea.value?.focus({ preventScroll: true })
}

function discardEditor(): void {
  cancelRequest()
  if (textarea.value) retiredEditors.add(textarea.value)
  emptyDraft()
  composing.value = false
  status.value = ''
  // A late composition/input event from the old editor cannot revive its draft.
  editorKey.value++
}

function visibilityChanged(): void {
  hidden = document.hidden
  if (hidden) discardEditor()
}

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})
onBeforeUnmount(() => {
  active = false
  document.removeEventListener('visibilitychange', visibilityChanged)
  discardEditor()
})
</script>

<template>
  <section class="visitor-board" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="onKeydown">
    <h3 :id="`${id}-title`">本页访客留言板</h3>
    <p :id="`${id}-privacy`">仅供你在本次页面访问中查看。本站不会保存、上传、发送给站主或与其他访客共享，也不会触发猫咪反应。收起留言板或切到后台会丢弃未添加的输入；刷新或离开页面会清空所有内容。</p>
    <p>已添加 {{ entries.length }} / {{ VISITOR_BOARD_CAPACITY }} 条本页留言。</p>
    <ol v-if="entries.length" aria-label="本次访问添加的留言">
      <li v-for="(entry, index) in entries" :key="entry.id">
        <p class="message">{{ entry.text }}</p>
        <button type="button" :aria-label="`移除第 ${index + 1} 条本页留言`" :disabled="composing" @click="remove(entry.id)">移除</button>
      </li>
    </ol>
    <p v-else>还没有添加留言。</p>
    <label :for="`${id}-text`">写一条仅本页可见的留言</label>
    <textarea
      :id="`${id}-text`" :key="editorKey" ref="textarea" rows="3"
      autocomplete="off" spellcheck="false" :aria-describedby="`${id}-privacy ${id}-limit`"
      @input="onInput" @compositionstart="compositionStart" @compositionend="compositionEnd"
    ></textarea>
    <p :id="`${id}-limit`" class="hint">{{ count }} / {{ VISITOR_BOARD_TEXT_LIMIT }} 字（按 Unicode 码点计，超出部分不保留）。<span v-if="full"> 已满，请先移除一条。</span></p>
    <div class="form-row">
      <button type="button" :disabled="composing || full || !draft.trim()" @click="add">添加到本页留言板</button>
      <button v-if="clearRequest === null" type="button" :disabled="composing || (!entries.length && !draft)" @click="requestClear">清空留言和输入</button>
    </div>
    <div v-if="clearRequest !== null" role="group" :aria-labelledby="`${id}-clear`" class="confirmation">
      <p :id="`${id}-clear`">要清空这次访问的所有留言和未添加的输入吗？此操作无法撤销。</p>
      <div class="form-row">
        <button ref="cancelButton" type="button" @click="cancelClear">取消</button>
        <button type="button" @click="confirmClear">确认清空</button>
      </div>
    </div>
    <p role="status" aria-atomic="true" class="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.visitor-board { min-width: 0; color: #f5f5ed; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h3 { margin: 0 0 8px; font-size: 1rem; }
p { margin: 8px 0; }
ol { margin: 8px 0 12px; padding-inline-start: 1.5em; }
li { padding: 4px 0 8px; }
.message { white-space: pre-wrap; }
label { display: block; margin-bottom: 4px; }
textarea { display: block; box-sizing: border-box; width: 100%; padding: 8px; border: 1px solid #ffffff65; border-radius: 6px; background: #182622; color: inherit; resize: vertical; font: inherit; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 6px 10px; border: 1px solid #ffffff65; border-radius: 6px; background: #263d34; color: inherit; font: inherit; white-space: normal; overflow-wrap: anywhere; cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible, textarea:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.form-row { flex-wrap: wrap; gap: 8px; }
.confirmation { margin-top: 8px; padding-inline-start: 10px; border-inline-start: 2px solid #ffffff65; }
.hint, .status { color: #d3e0d8; }
.status:empty { margin: 0; }
</style>
