<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { VISITOR_ACTIVITY_CAPACITY, type VisitorActivityLog } from '@/nest/visitor-activity'

const props = withDefaults(defineProps<{ log: VisitorActivityLog; visible?: boolean }>(), { visible: true })
const emit = defineEmits<{ close: [] }>()
const id = useId()
const open = ref(props.visible)
let active = true
let hidden = false

function clearAndClose(): void {
  if (!active) return
  props.log.clear()
  open.value = false
  emit('close')
}

function clear(): void {
  if (!active || hidden || !open.value) return
  props.log.clear()
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (event.key === 'Escape') {
    event.preventDefault()
    clearAndClose()
  }
}

function visibilityChanged(): void {
  hidden = document.hidden
  if (hidden) clearAndClose()
}

watch(() => props.visible, value => {
  if (!active) return
  if (!value) {
    props.log.clear()
    open.value = false
  } else if (!hidden) {
    open.value = true
  }
})

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})

onBeforeUnmount(() => {
  active = false
  document.removeEventListener('visibilitychange', visibilityChanged)
  props.log.dispose()
  open.value = false
})
</script>

<template>
  <section v-if="open" class="visitor-activity" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown">
    <header>
      <div>
        <h2 :id="`${id}-title`">本次访问的足迹贴纸</h2>
        <p :id="`${id}-privacy`" class="privacy">这里只显示场景完成后由页面记录的固定类别，不收集文字，不触发猫咪反应，也不会保存、上传或通知站主。</p>
      </div>
      <button type="button" class="close" aria-label="关闭并清空本页足迹" @click="clearAndClose">关闭</button>
    </header>
    <p class="count" role="status" aria-live="polite">已获得 {{ props.log.entries.length }} / {{ VISITOR_ACTIVITY_CAPACITY }} 张贴纸。</p>
    <ol v-if="props.log.entries.length" class="entries" aria-label="本次访问获得的足迹贴纸">
      <li v-for="(entry, index) in props.log.entries" :key="entry.id">
        <span>{{ index + 1 }}. {{ entry.label }}</span>
      </li>
    </ol>
    <p v-else class="empty">还没有贴纸。完成小窝中的固定互动后，会在这里显示类别。</p>
    <button v-if="props.log.entries.length" type="button" class="clear" @click="clear">清空本页贴纸</button>
  </section>
</template>

<style scoped>
.visitor-activity { min-width: 0; color: #f5f5ed; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
header { display: flex; align-items: flex-start; gap: 10px; }
h2 { margin: 0; font-size: 1rem; }
p { margin: 8px 0; }
.privacy, .count, .empty { color: #d3e0d8; }
.close { margin-left: auto; flex: 0 0 auto; }
.choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 12px 0; }
.choices button { display: grid; gap: 2px; min-width: 0; min-height: 54px; text-align: start; }
.choices span { color: #d3e0d8; font-size: 12px; }
.entries { display: grid; gap: 5px; margin: 12px 0; padding-inline-start: 1.5em; }
button { box-sizing: border-box; min-width: 44px; min-height: 44px; max-width: 100%; padding: 7px 10px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { opacity: .6; cursor: default; }
.clear { margin-top: 4px; }
@media (max-width: 420px) { .choices { grid-template-columns: 1fr; } }
</style>
