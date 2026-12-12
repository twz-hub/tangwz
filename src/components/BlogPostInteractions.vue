<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import { MAX_NOTES_PER_POST, NOTE_MAX_LENGTH, useBlogInteractions } from '@/composables/useBlogInteractions'

const props = defineProps<{ slug: string; title: string }>()
const noteInputId = `blog-note-${useId()}`
const noteInput = ref<HTMLTextAreaElement>()
const deleteButtons = ref<HTMLButtonElement[]>([])
const noteDraft = ref('')
const validationError = ref('')
const { reactions, notes, sessionOnly, notice, toggleReaction, addNote, removeNote } = useBlogInteractions(() => props.slug)
const statusMessage = notice
const reactionItems = [
  { key: 'like' as const, label: '喜欢', path: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z' },
  { key: 'insight' as const, label: '有启发', path: 'M12 3a7 7 0 00-4 12.74V18h8v-2.26A7 7 0 0012 3zm-2 18h4v-1h-4v1z' },
  { key: 'revisit' as const, label: '想再读', path: 'M12 6V3L8 7l4 4V8a5 5 0 11-4.9 6H5.02A7 7 0 1012 6z' },
]

function submitNote(): void {
  validationError.value = ''
  if (!noteDraft.value.trim()) {
    validationError.value = '请先写下一句笔记。'
    return
  }
  if (noteDraft.value.length > NOTE_MAX_LENGTH) {
    validationError.value = `笔记不能超过 ${NOTE_MAX_LENGTH} 字符。`
    return
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(noteDraft.value)) {
    validationError.value = '笔记不能包含控制字符。'
    return
  }
  if (notes.value.length >= MAX_NOTES_PER_POST) {
    validationError.value = `每篇文章最多保存 ${MAX_NOTES_PER_POST} 条本地笔记，请先删除一条。`
    return
  }
  if (addNote(noteDraft.value)) noteDraft.value = ''
  else validationError.value = notice.value
}

function onNoteKeydown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault()
    submitNote()
  }
}

async function deleteNote(id: string): Promise<void> {
  const index = notes.value.findIndex(note => note.id === id)
  if (!removeNote(id)) return
  await nextTick()
  const next = Math.min(index, notes.value.length - 1)
  if (next >= 0) deleteButtons.value[next]?.focus()
  else noteInput.value?.focus()
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}年${String(date.getMonth() + 1).padStart(2, '0')}月${String(date.getDate()).padStart(2, '0')}日 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
</script>

<template>
  <section class="post-interactions" :aria-labelledby="`${noteInputId}-heading`">
    <h2 :id="`${noteInputId}-heading`">阅读反馈与本地笔记</h2>
    <p class="local-boundary">当前未开放公开评论服务；本区仅用于记录你自己的阅读反馈与笔记，所有内容保存在当前浏览器本地，不会上传或公开显示。</p>
    <p class="local-boundary">每篇最多 10 条笔记，合计最多保留 60 篇文章；达到总容量限制时会移除较早文章的反馈和笔记。此处不会实时同步其他标签页的更改。</p>
    <p v-if="sessionOnly" class="storage-notice" role="status">浏览器存储受限；本次更改仅在当前浏览会话中保留。</p>

    <div class="reaction-group" role="group" aria-label="本机阅读反馈">
      <button
        v-for="item in reactionItems"
        :key="item.key"
        type="button"
        class="reaction-button"
        :aria-pressed="reactions[item.key]"
        @click="toggleReaction(item.key)"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path :d="item.path" /></svg>
        <span>{{ item.label }}</span>
        <span class="reaction-count" aria-label="本机标记数量">{{ reactions[item.key] ? 1 : 0 }}</span>
      </button>
    </div>

    <div class="notes-section">
      <h3>我的阅读笔记</h3>
      <form @submit.prevent="submitNote">
        <label :for="noteInputId">记下一句阅读笔记（仅本机可见）</label>
        <textarea
          :id="noteInputId"
          ref="noteInput"
          v-model="noteDraft"
          maxlength="240"
          rows="3"
          :aria-invalid="Boolean(validationError)"
          :aria-describedby="`${noteInputId}-count ${noteInputId}-error`"
          @input="validationError = ''"
          @keydown="onNoteKeydown"
        ></textarea>
        <p :id="`${noteInputId}-count`" class="char-count">{{ noteDraft.length }} / 240</p>
        <p v-if="validationError" :id="`${noteInputId}-error`" class="validation-error" role="alert">{{ validationError }}</p>
        <button class="submit-note" type="submit">保存本地笔记</button>
      </form>

      <p v-if="!notes.length" class="empty-notes">还没有笔记，读到喜欢的内容时可以记在这里。</p>
      <ul v-else class="note-list">
        <li v-for="(note, index) in notes" :key="note.id" class="note-item">
          <div class="note-content">
            <p>{{ note.text }}</p>
            <time :datetime="new Date(note.createdAt).toISOString()">{{ formatTimestamp(note.createdAt) }}</time>
          </div>
          <button
            :ref="element => { if (element) deleteButtons[index] = element as HTMLButtonElement }"
            class="delete-note"
            type="button"
            :aria-label="`删除这条笔记：${note.text.slice(0, 20)}`"
            @click="deleteNote(note.id)"
          >删除</button>
        </li>
      </ul>
    </div>
    <p class="interaction-status" role="status" aria-live="polite">{{ statusMessage }}</p>
  </section>
</template>

<style scoped>
.post-interactions { padding: 24px; border: 1px solid var(--blog-line); border-radius: 14px; background: var(--surface-0); color: var(--blog-ink); }
h2 { color: var(--blog-ink-strong); font-size: 1.2rem; }
h3 { margin: 24px 0 12px; color: var(--blog-ink-strong); font-size: 1rem; }
.local-boundary,.storage-notice,.empty-notes { margin-top: 10px; color: var(--blog-ink-muted); font-size: .9rem; line-height: 1.65; }
.storage-notice { padding: 10px 12px; border-inline-start: 3px solid var(--blog-accent); background: var(--surface-0); }
.reaction-group { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
.reaction-button { display: inline-flex; min-height: 44px; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: var(--radius-chip); background: transparent; color: var(--blog-ink); cursor: pointer; }
.reaction-button svg { fill: currentColor; }
.reaction-button:hover,.reaction-button[aria-pressed='true'] { border-color: var(--blog-accent); background: var(--blog-accent-soft); color: var(--surface-0); }
.reaction-button:is(:hover,[aria-pressed='true']) .reaction-count { color: var(--surface-0); }
.reaction-count { min-width: 1.2em; color: var(--blog-ink-muted); text-align: center; }
label { display: block; margin-bottom: 8px; color: var(--blog-ink); }
textarea { display: block; width: 100%; min-height: 88px; resize: vertical; padding: 12px; border: 1px solid var(--blog-line); border-radius: 10px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; line-height: 1.6; }
textarea:focus-visible,.reaction-button:focus-visible,.submit-note:focus-visible,.delete-note:focus-visible { outline: 2px solid var(--blog-accent); outline-offset: 2px; }
.char-count { margin-top: 5px; color: var(--blog-ink-muted); font-size: .8rem; text-align: end; }
.validation-error { margin-top: 6px; color: var(--blog-ink-strong); font-size: .88rem; }
.submit-note { min-height: 44px; margin-top: 10px; padding: 0 16px; border: 0; border-radius: 10px; background: var(--blog-accent); color: var(--surface-0); cursor: pointer; }
.note-list { display: grid; gap: 10px; margin-top: 14px; padding: 0; list-style: none; }
.note-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px; border: 1px solid var(--blog-line); border-radius: 10px; }
.note-content { min-width: 0; overflow-wrap: anywhere; }
.note-content p { white-space: pre-wrap; }
.note-content time { display: block; margin-top: 6px; color: var(--blog-ink-muted); font-size: .78rem; }
.delete-note { min-width: 44px; min-height: 44px; flex: none; border: 0; border-radius: 8px; background: transparent; color: var(--blog-ink-muted); cursor: pointer; }
.delete-note:hover { background: var(--glass-hover); color: var(--blog-ink-strong); }
.interaction-status { min-height: 1.4em; margin-top: 12px; color: var(--blog-ink-muted); font-size: .85rem; }
@media (max-width: 560px) { .post-interactions { padding: 20px; } }
</style>
