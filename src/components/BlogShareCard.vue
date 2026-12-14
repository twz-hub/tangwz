<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PageMetadata } from '@/lib/site-metadata'
import { blogShareCardBlob, blogShareCardData, drawBlogShareCard } from '@/lib/blog-share-card'

const props = defineProps<{ metadata: PageMetadata }>()
const emit = defineEmits<{ close: [] }>()
const data = computed(() => blogShareCardData(props.metadata))
const canvas = ref<HTMLCanvasElement>()
const busy = ref(false)
const ready = ref(false)
const notice = ref('')
let generation = 0
let disposed = false
let downloadUrl: string | undefined
function releaseUrl(): void {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = undefined
}
async function render(): Promise<void> {
  const id = ++generation
  busy.value = false
  ready.value = false
  notice.value = ''
  releaseUrl()
  await nextTick()
  if (disposed || id !== generation || !data.value || !canvas.value) return
  try {
    drawBlogShareCard(canvas.value, data.value)
    ready.value = true
  } catch { notice.value = '当前浏览器无法绘制分享卡，仍可使用下方文章链接。' }
}
async function download(): Promise<void> {
  if (!canvas.value || !data.value || busy.value || !ready.value || document.hidden) return
  const id = generation
  busy.value = true
  notice.value = ''
  try {
    const blob = await blogShareCardBlob(canvas.value)
    if (disposed || id !== generation || document.hidden) return
    releaseUrl()
    downloadUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = downloadUrl
    anchor.download = 'tangwz-blog-share.png'
    anchor.click()
    notice.value = '已请求下载 PNG；浏览器可能要求你确认保存。'
  } catch {
    if (!disposed && id === generation) notice.value = '图片导出失败，请重试；文章链接仍可使用。'
  } finally {
    if (!disposed && id === generation) busy.value = false
  }
}
function onVisibility(): void {
  if (!document.hidden) return
  generation++
  busy.value = false
  releaseUrl()
}
onMounted(() => { void render(); document.addEventListener('visibilitychange', onVisibility) })
watch(() => props.metadata, () => { void render() })
onBeforeUnmount(() => {
  disposed = true
  generation++
  releaseUrl()
  if (canvas.value) { canvas.value.width = 0; canvas.value.height = 0 }
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <section class="share-card" aria-label="文章分享卡">
    <template v-if="data">
      <h2>文章分享卡</h2>
      <p>仅使用公开标题、摘要、作者、发布日期与文章链接，在本机生成 1200 × 630 PNG；不读取正文或远程图片。</p>
      <canvas ref="canvas" role="img" :aria-label="`${data.title}的分享卡；下方提供同内容文字与链接`"></canvas>
      <div class="share-card-copy">
        <strong>{{ data.title }}</strong>
        <p>{{ data.description }}</p>
        <p v-if="data.author || data.date">{{ [data.author, data.date].filter(Boolean).join(' · ') }}</p>
        <a :href="data.url">{{ data.url }}</a>
      </div>
      <p>导出图片供你手动分享，不会上传，也不会成为社交平台自动抓取的 OG 图片。长文字会在卡面省略，完整文字保留在上方。</p>
      <div class="form-row end">
        <button type="button" :disabled="busy || !ready" @click="download">{{ busy ? '正在导出…' : '下载分享卡 PNG' }}</button>
        <button type="button" @click="emit('close')">收起分享卡</button>
      </div>
      <p v-if="notice" role="status" aria-live="polite">{{ notice }}</p>
    </template>
    <p v-else role="status">仅公开、已成功加载的文章可以生成分享卡。</p>
  </section>
</template>

<style scoped>
.share-card { margin: 1rem 0; padding: 1rem; border: 1px solid var(--blog-line, #64748b); border-radius: .8rem; }
.share-card h2 { font-size: 1.1rem; margin: 0 0 .75rem; }
.share-card p { line-height: 1.65; }
.share-card canvas { display: block; width: 100%; height: auto; aspect-ratio: 1200 / 630; border-radius: .5rem; }
.share-card-copy { margin-top: 1rem; overflow-wrap: anywhere; }
.share-card button { min-height: 44px; padding: .55rem .9rem; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: .5rem; cursor: pointer; }
.share-card button:disabled { opacity: .55; cursor: default; }
.share-card button:focus-visible, .share-card a:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
.share-card .form-row { flex-wrap: wrap; }
</style>
