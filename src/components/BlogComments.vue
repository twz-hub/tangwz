<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, toRaw, useId, watch } from 'vue'
import {
  addBlogCommentPreview, canPreviewBlogComment, clearBlogLocalComments, COMMENT_MAX_LENGTH,
  deleteBlogCommentPreview, getBlogLocalComments, MAX_COMMENT_ARTICLES, MAX_COMMENT_PREVIEWS, setBlogCommentDraft,
} from '@/lib/blog-local-comments'

const props = defineProps<{ slug: string }>()
const id = `blog-comments-${useId()}`
const editor = ref<HTMLTextAreaElement>()
const article = computed(() => getBlogLocalComments(props.slug))
const error = ref('')
const status = ref('')
const isBrowser = typeof window !== 'undefined'
let disposed = false
let composing = false
let generation = 0

onBeforeUnmount(() => {
  disposed = true
  composing = false
})

watch(() => props.slug, () => {
  if (disposed) return
  generation++
  composing = false
  error.value = status.value = ''
}, { flush: 'sync' })

function updateDraft(event: Event): void {
  const field = editor.value
  if (disposed || !field || event.currentTarget !== toRaw(field) || composing || (event as InputEvent).isComposing) return
  status.value = ''
  if (field.value.length > COMMENT_MAX_LENGTH) {
    field.value = article.value.draft
    error.value = `草稿不能超过 ${COMMENT_MAX_LENGTH} 字符。`
    return
  }
  error.value = ''
  setBlogCommentDraft(props.slug, field.value)
}

function startComposition(event: CompositionEvent): void {
  if (!disposed && event.currentTarget === toRaw(editor.value)) composing = true
}

function endComposition(event: Event): void {
  if (disposed || event.currentTarget !== toRaw(editor.value) || !composing) return
  composing = false
  updateDraft(event)
}

function addPreview(): void {
  if (disposed || composing) return
  status.value = ''
  const slug = props.slug
  const result = addBlogCommentPreview(slug)
  if (result === 'added') {
    error.value = ''
    status.value = '已加入本页预览。'
    const currentGeneration = generation
    nextTick(() => {
      if (!disposed && generation === currentGeneration && props.slug === slug) editor.value?.focus()
    })
  } else {
    error.value = {
      empty: '请先输入评论草稿。',
      invalid: '草稿不能包含控制字符。',
      full: `本篇已有 ${MAX_COMMENT_PREVIEWS} 条预览，请先删除一条。`,
    }[result]
    editor.value?.focus()
  }
}

function onEditorKeydown(event: KeyboardEvent): void {
  if (disposed || event.currentTarget !== toRaw(editor.value) || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || composing || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  addPreview()
}

async function deletePreview(previewId: number): Promise<void> {
  if (disposed) return
  const slug = props.slug
  const currentGeneration = generation
  if (!deleteBlogCommentPreview(slug, previewId)) return
  error.value = ''
  status.value = '已删除这条预览。'
  await nextTick()
  if (!disposed && generation === currentGeneration && props.slug === slug) editor.value?.focus()
}

async function clearArticle(): Promise<void> {
  if (disposed) return
  const slug = props.slug
  const currentGeneration = generation
  composing = false
  clearBlogLocalComments(slug)
  error.value = ''
  status.value = '已清空本篇草稿和预览。'
  await nextTick()
  if (!disposed && generation === currentGeneration && props.slug === slug) editor.value?.focus()
}
</script>

<template>
  <section v-if="isBrowser && canPreviewBlogComment(slug)" class="blog-comments" :aria-labelledby="`${id}-heading`">
    <h2 :id="`${id}-heading`">评论草稿与预览</h2>
    <p :id="`${id}-scope`" class="comments-help">
      本站没有公开评论服务。这里仅供你试写和预览，不会上传，也不会显示给其他读者。
      草稿和预览只保留在当前标签页会话内存中，离开本页仍可导航返回查看；刷新或关闭标签页后清空。
    </p>
    <form class="comments-form" @submit.prevent="addPreview">
      <label :for="`${id}-draft`">评论草稿</label>
      <textarea
        :id="`${id}-draft`"
        :key="slug"
        ref="editor"
        :value="composing && editor ? editor.value : article.draft"
        :maxlength="COMMENT_MAX_LENGTH"
        rows="3"
        autocomplete="off"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="`${id}-scope ${id}-limit${error ? ` ${id}-error` : ''}`"
        @input="updateDraft"
        @keydown="onEditorKeydown"
        @compositionstart="startComposition"
        @compositionend="endComposition"
        @change="endComposition"
      ></textarea>
      <p :id="`${id}-limit`" class="comments-help">
        {{ article.draft.length }} / {{ COMMENT_MAX_LENGTH }} 字符 · 本篇预览 {{ article.previews.length }} / {{ MAX_COMMENT_PREVIEWS }} 条
      </p>
      <p v-if="error" :id="`${id}-error`" class="comments-error" role="alert">{{ error }}</p>
      <div class="form-row">
        <button class="preview-button" type="submit">加入预览</button>
        <button v-if="article.draft || article.previews.length" type="button" @click="clearArticle">清空本篇草稿和预览</button>
      </div>
    </form>
    <h3>仅本页可见的预览</h3>
    <p v-if="!article.previews.length" class="comments-help">还没有预览。</p>
    <ul v-else class="comments-list">
      <li v-for="(preview, index) in article.previews" :key="preview.id">
        <p>{{ preview.text }}</p>
        <button type="button" :aria-label="`删除第 ${index + 1} 条预览`" @click="deletePreview(preview.id)">删除</button>
      </li>
    </ul>
    <p class="comments-help">最多保留 {{ MAX_COMMENT_ARTICLES }} 篇文章的草稿和预览，超出时移除最早修改的一篇。</p>
    <p class="comments-status" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.blog-comments { display: grid; gap: 10px; padding: clamp(16px, 4vw, 24px); border: 1px solid var(--blog-line); border-radius: 14px; background: var(--surface-0); color: var(--blog-ink); }
h2, h3 { margin: 0; color: var(--blog-ink-strong); }
h2 { font-size: 1.2rem; }
h3 { font-size: 1rem; }
p { margin: 0; }
.comments-help, .comments-status { color: var(--blog-ink-muted); font-size: .875rem; line-height: 1.6; }
.comments-form { display: grid; gap: 8px; margin: 4px 0; }
textarea { box-sizing: border-box; width: 100%; min-width: 0; padding: 10px; resize: vertical; border: 1px solid var(--blog-line); border-radius: 10px; background: transparent; color: var(--blog-ink-strong); font: inherit; line-height: 1.6; }
button { min-height: 44px; min-width: 44px; padding: 6px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: transparent; color: var(--blog-ink); font: inherit; cursor: pointer; }
button:hover, .preview-button { border-color: var(--blog-accent); color: var(--blog-ink-strong); }
@media print { .blog-comments { display: none !important; } }
textarea:focus-visible, button:focus-visible { outline: 2px solid var(--blog-accent); outline-offset: 2px; }
.comments-error { color: var(--blog-ink-strong); font-size: .875rem; }
.comments-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.comments-list li { display: flex; align-items: start; justify-content: space-between; gap: 8px; padding: 8px; border: 1px solid var(--blog-line); border-radius: 8px; }
.comments-list p { min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.comments-list button { flex: none; }
</style>
