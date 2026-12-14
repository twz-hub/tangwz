<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  decodeReadingMemoryExport, encodeReadingMemoryExport, importReadingMemoryExport,
  readReadingMemoryExport, refreshReadingMemoryExport, READING_MEMORY_KEY, READING_MEMORY_EXPORT_FORMAT, type ReadingMemoryExport,
} from '@/lib/blog-reading-memory'

const emit = defineEmits<{ updated: [] }>()
const initial = readReadingMemoryExport()
const entries = ref(initial.entries)
const count = computed(() => entries.value.length)
const temporary = ref(initial.sessionOnly)
const status = ref('')
const pending = ref<ReadingMemoryExport[]>([])
const reading = ref(false)
const dataUrl = computed(() => `data:application/json;charset=utf-8,${encodeURIComponent(encodeReadingMemoryExport(entries.value))}`)
const fileInput = ref<HTMLInputElement>()
const preview = computed(() => pending.value.slice(0, 12))
let generation = 0

function cancel(): void {
  generation++
  reading.value = false
  pending.value = []
  if (fileInput.value) fileInput.value.value = ''
}
async function chooseFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  cancel()
  const current = generation
  reading.value = true
  status.value = ''
  try {
    if (file.size > 40_000) throw new Error('size')
    const entries = decodeReadingMemoryExport(await file.text())
    if (generation !== current) return
    pending.value = entries
    status.value = entries.length ? '导入仅会合并本机进度，不覆盖较新的当前位置。' : '文件中没有阅读位置。'
  } catch {
    if (generation === current) status.value = '无法读取文件。请确认它是本站导出的阅读进度 JSON。'
  } finally {
    if (generation === current) reading.value = false
  }
}
function applyImport(): void {
  try {
    const result = importReadingMemoryExport(JSON.stringify({
      format: READING_MEMORY_EXPORT_FORMAT, version: 1, entries: pending.value,
    }))
    if (result.applied) {
      entries.value = readReadingMemoryExport().entries
      emit('updated')
    }
    temporary.value = result.sessionOnly
    status.value = !result.applied
      ? '本机写入失败，已有进度保留，导入未应用。'
      : `已处理 ${result.imported} 条；本机保留 ${result.recordCount} 条最近进度。`
    cancel()
  } catch {
    status.value = '导入数据无效，当前已有阅读进度未被更改。'
  }
}
function storageChanged(event: StorageEvent): void {
  if (event.key !== null && event.key !== READING_MEMORY_KEY) return
  const latest = refreshReadingMemoryExport()
  entries.value = latest.entries
  temporary.value = latest.sessionOnly
  emit('updated')
}
onMounted(() => window.addEventListener('storage', storageChanged))
onBeforeUnmount(() => {
  window.removeEventListener('storage', storageChanged)
  cancel()
})
</script>

<template>
  <section class="memory-tools" aria-label="本机阅读进度迁移">
    <h2>阅读位置迁移 · {{ count }} 条</h2>
    <p>导出只包含文章标识、正文阅读比例和最后更新时间，不包含正文、收藏、身份、访问次数或阅读时长。文件为明文，请妥善保管。</p>
    <p v-if="temporary" role="status">当前存储不可用或数据异常；本机读取的数据仅限会话，导入也不保证跨页保留。</p>
    <div class="actions">
      <a :href="dataUrl" download="tangwz-reading-progress.json">导出阅读位置 JSON</a>
      <label>导入阅读位置<input ref="fileInput" type="file" accept=".json,application/json" :disabled="reading" @change="chooseFile" /></label>
      <button v-if="reading || pending.length" type="button" @click="cancel">取消</button>
    </div>
    <template v-if="pending.length">
      <p>预览 {{ pending.length }} 条：将与当前最多 60 条位置合并，同一文章仅保留较新的记录。</p>
      <ul><li v-for="entry in preview" :key="entry.slug">{{ entry.slug }} · {{ Math.round(entry.ratio * 100) }}% · {{ new Date(entry.updatedAt).toLocaleString() }}</li></ul>
      <p v-if="pending.length > 12">另有 {{ pending.length - 12 }} 条未展开显示。</p>
      <button type="button" @click="applyImport">确认合并 {{ pending.length }} 条</button>
    </template>
    <p role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.memory-tools { display: grid; gap: 10px; min-width: 0; padding: 14px; border: 1px solid var(--blog-line); border-radius: 14px; color: var(--blog-ink-strong); background: rgb(10 20 42 / 68%); font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
h2 { margin: 0; font-size: 16px; }
p { margin: 0; }
ul { margin: 0; padding-inline-start: 22px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
a, button, input, label { max-width: 100%; min-width: 0; color: inherit; font: inherit; }
a, button { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 10px; background: #182339; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
</style>
