<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { catCollectionEntries, type CatCollectionState } from '@/nest/cat-collection'

// The visit owner handles scene completions and resets; viewing this panel never earns anything.
const props = defineProps<{ state: CatCollectionState }>()
const emit = defineEmits<{ reset: [] }>()
const id = useId()
const title = ref<HTMLHeadingElement | null>(null)
const resetButton = ref<HTMLButtonElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
const confirming = ref(false)
const entries = computed(() => catCollectionEntries(props.state))
const discovered = computed(() => entries.value.filter(entry => entry.discovered).length)

watch(discovered, count => { if (!count) confirming.value = false })

function cancelReset(): void {
  title.value?.focus({ preventScroll: true })
  confirming.value = false
  void nextTick(() => resetButton.value?.focus())
}

function requestReset(): void {
  if (!discovered.value || confirming.value) return
  // Keep focus inside the panel while replacing the button. Never focus the destructive action.
  title.value?.focus({ preventScroll: true })
  confirming.value = true
  void nextTick(() => cancelButton.value?.focus())
}

function confirmReset(): void {
  if (!confirming.value || !discovered.value) return
  confirming.value = false
  title.value?.focus({ preventScroll: true })
  emit('reset')
}

function keydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  // When not confirming, Escape belongs to the enclosing menu/dialog.
  if (event.key === 'Escape') {
    if (!confirming.value) return
    event.preventDefault()
    cancelReset()
  }
  event.stopPropagation()
}
</script>

<template>
  <section class="cat-collection" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown.capture="keydown">
    <h2 :id="`${id}-title`" ref="title" tabindex="-1">麦麦的发现图鉴</h2>
    <p :id="`${id}-privacy`" class="privacy">图鉴收录虚构的小窝故事，不是实物或商品。进度只在本次访问的内存中保留，不上传、不写入浏览器存储；刷新或离开小窝后清空。</p>
    <p role="status">已发现 {{ discovered }} / {{ entries.length }} 项</p>
    <ul class="catalog" role="list" aria-label="麦麦的发现条目">
      <li v-for="entry in entries" :key="entry.id">
        <h3>{{ entry.title }}</h3>
        <p v-if="entry.discovered"><strong>已发现：</strong>{{ entry.note }}</p>
        <p v-else><strong>待发现：</strong>{{ entry.hint }}</p>
      </li>
    </ul>
    <p v-if="confirming" :id="`${id}-confirm`" class="privacy">清空本次图鉴进度？以后可以再次互动来发现这些条目。</p>
    <div v-if="confirming" class="form-row end">
      <button ref="cancelButton" type="button" :aria-describedby="`${id}-confirm`" @click="cancelReset">取消</button>
      <button type="button" :aria-describedby="`${id}-confirm`" @click="confirmReset">确定清空本次图鉴</button>
    </div>
    <div v-else class="form-row end">
      <button ref="resetButton" type="button" :disabled="!discovered" @click="requestReset">清空本次图鉴…</button>
    </div>
  </section>
</template>

<style scoped>
.cat-collection { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h2, h3, p { margin: 0; }
h2 { font-size: 18px; font-weight: 600; }
h3 { font-size: 15px; font-weight: 600; }
p { margin-block: 6px; }
.privacy, li p { color: #e0e8df; }
.catalog { margin: 8px 0 12px; padding: 0; list-style: none; }
.catalog li { padding-block: 8px; border-top: 1px solid #ffffff26; }
.catalog li p { margin-bottom: 0; }
.form-row { flex-wrap: wrap; gap: 8px; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 6px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible, h2:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .55; cursor: default; }
</style>
