<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { composePhoto, photoError, type PhotoComposition, type PhotoFilter, type PhotoFrame } from '@/nest/photo-mode'

// capture supplies a bounded scene-only PNG (see captureScenePhoto); never a DOM screenshot.
// Caller pauses room/navigation, rejects unavailable scenes, unmounts on close, and resumes.
const props = withDefaults(defineProps<{ capture: () => Promise<Blob>; available?: boolean }>(), { available: true })
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const composition = ref<PhotoComposition>('original')
const filter = ref<PhotoFilter>('original')
const frame = ref<PhotoFrame>('none')
const guides = ref(true)
const busy = ref(false)
const previewUrl = ref('')
const status = ref('点击“拍摄当前场景”生成预览；不会自动下载。')
let source: Blob | undefined
let disposed = false
let generation = 0
let processing = false
let pending = false
let capturing = false
let opener: HTMLElement | null = null
let previousOverflow = ''
let mounted = false

function clearPreview(): void {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

// Serial processing keeps at most one decoded image and output canvas alive.
// New settings invalidate old results, then run once with the latest settings.
async function refreshPreview(): Promise<void> {
  if (disposed || capturing) return
  generation++
  clearPreview()
  if (!source) return
  pending = true
  if (processing) return
  processing = true
  busy.value = true
  try {
    while (pending && !disposed && source) {
      pending = false
      const ownGeneration = generation
      const options = { composition: composition.value, filter: filter.value, frame: frame.value }
      try {
        const blob = await composePhoto(source, options)
        if (disposed || ownGeneration !== generation) continue
        previewUrl.value = URL.createObjectURL(blob)
        status.value = '预览已生成。三分线仅用于预览，不会写入照片；点击“下载 PNG”才会请求下载。'
      } catch (error) {
        if (!disposed && ownGeneration === generation) status.value = photoError(error)
      }
    }
  } finally {
    processing = false
    if (!disposed) busy.value = false
  }
}

async function capture(): Promise<void> {
  if (disposed || busy.value || !props.available) return
  busy.value = true
  capturing = true
  const ownGeneration = ++generation
  source = undefined
  clearPreview()
  status.value = '正在生成本机照片预览…'
  try {
    const blob = await props.capture()
    if (disposed || ownGeneration !== generation) return
    source = blob
  } catch (error) {
    if (!disposed && ownGeneration === generation) status.value = photoError(error)
  } finally {
    capturing = false
    if (!disposed) busy.value = false
  }
  if (!disposed && source) await refreshPreview()
}

function download(event: MouseEvent): void {
  // No async download and no programmatic click: the native link uses this exact gesture.
  if (disposed || busy.value || !previewUrl.value || !event.isTrusted) {
    event.preventDefault()
    return
  }
  status.value = '已请求浏览器下载 PNG；是否保存成功请查看浏览器下载列表。照片没有上传。'
}

function previewFailed(event?: Event): void {
  // A detached old image may still dispatch an error after a newer preview is ready.
  if (event && (event.currentTarget as HTMLImageElement | null)?.getAttribute('src') !== previewUrl.value) return
  clearPreview()
  status.value = '浏览器无法显示照片预览，未启用下载。请重新拍摄。'
}

function close(): void {
  if (disposed) return
  disposed = true
  generation++
  pending = false
  source = undefined
  clearPreview()
  emit('close')
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') { event.preventDefault(); close() }
}
function cancel(event: Event): void { event.preventDefault(); close() }
function visibility(): void { if (document.hidden) close() }

watch([composition, filter, frame], () => { void refreshPreview() })
watch(() => props.available, available => { if (!available) close() })
onMounted(() => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  mounted = true
  document.addEventListener('visibilitychange', visibility)
  panel.value?.showModal() // Native modal supplies focus containment and background inertness.
})
onBeforeUnmount(() => {
  disposed = true
  generation++
  pending = false
  source = undefined
  clearPreview()
  panel.value?.close()
  document.removeEventListener('visibilitychange', visibility)
  if (mounted) document.body.style.overflow = previousOverflow
  if (opener?.isConnected) opener.focus({ preventScroll: true })
  opener = null
})
</script>

<template>
  <dialog ref="panel" class="photo-mode" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @keyup.stop @cancel="cancel" @pointerdown.stop @pointerup.stop>
    <header>
      <h2 :id="`${id}-title`">小窝拍照</h2>
      <button type="button" class="close" autofocus aria-label="关闭拍照并清空预览" @click="close">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
      </button>
    </header>
    <div class="photo-content">
      <p :id="`${id}-privacy`">只拍摄当前三维场景，不含网页、书页或私密弹层。仅在本机处理，不上传、不存储；关闭即清空预览。最长边 2048 像素、总像素不超过 200 万，不放大原图。</p>
      <fieldset :disabled="busy">
        <legend>照片样式（修改后重新生成预览）</legend>
        <div class="choices">
          <label :for="`${id}-composition`">构图<select :id="`${id}-composition`" v-model="composition"><option value="original">原画幅</option><option value="square">正方形 · 居中裁切</option><option value="landscape">横向 4:3 · 居中裁切</option></select></label>
          <label :for="`${id}-filter`">色调<select :id="`${id}-filter`" v-model="filter"><option value="original">原色</option><option value="warm">暖调</option><option value="mono">黑白</option></select></label>
          <label :for="`${id}-frame`">相框<select :id="`${id}-frame`" v-model="frame"><option value="none">无相框</option><option value="paper">纸边</option></select></label>
        </div>
      </fieldset>
      <label class="guide-toggle"><input v-model="guides" type="checkbox">显示三分构图参考线（不导出）</label>
      <div class="preview" :aria-busy="busy">
        <div v-if="previewUrl" class="picture">
          <img :src="previewUrl" alt="当前三维场景照片预览，已应用所选构图、色调和相框" @error="previewFailed">
          <span v-if="guides" class="guides" aria-hidden="true"></span>
        </div>
        <p v-else>{{ busy ? '正在处理…' : '尚无可下载的照片，请拍摄当前场景。' }}</p>
      </div>
      <div class="form-row end">
        <button type="button" :disabled="busy || !available" @click="capture">{{ previewUrl ? '重新拍摄当前场景' : '拍摄当前场景' }}</button>
        <a v-if="previewUrl && !busy" :href="previewUrl" download="nest-room.png" @click="download">下载 PNG</a>
      </div>
      <p class="status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
      <small>预览是静态画面。关闭拍照可继续调整视角，再打开重新拍摄。</small>
    </div>
  </dialog>
</template>

<style scoped>
.photo-mode { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(720px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.photo-mode::backdrop { background: #081311b3; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button, a { box-sizing: border-box; display: inline-flex; justify-content: center; align-items: center; min-height: 44px; min-width: 44px; padding: 8px 12px; border: 1px solid #ffffff55; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; text-decoration: none; touch-action: manipulation; }
button:hover, a:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
button:focus-visible, a:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.close { margin-left: auto; flex: 0 0 44px; border: 0; }
.photo-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
p { margin: 0 0 14px; overflow-wrap: anywhere; }
fieldset { min-width: 0; padding: 0; margin: 0 0 12px; border: 0; } legend { margin-bottom: 6px; }
.choices { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 10px; } label { min-width: 0; }
select { display: block; box-sizing: border-box; width: 100%; min-height: 44px; padding: 8px; border: 1px solid #ffffff55; border-radius: 6px; background: #10221c; color: #fff; font: inherit; }
.guide-toggle { display: flex; gap: 8px; align-items: center; min-height: 44px; cursor: pointer; } input { width: 18px; height: 18px; accent-color: #89ac95; }
.preview { display: grid; place-items: center; min-height: 100px; padding: 10px; background: #0c1915; border-radius: 6px; } .preview > p { margin: 0; padding: 20px 0; }
.picture { position: relative; max-width: 100%; line-height: 0; } img { display: block; max-width: 100%; max-height: 48dvh; width: auto; height: auto; object-fit: contain; }
.guides { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(to right, transparent calc(33.333% - .5px), #ffffffa6 calc(33.333% - .5px), #ffffffa6 calc(33.333% + .5px), transparent calc(33.333% + .5px), transparent calc(66.666% - .5px), #ffffffa6 calc(66.666% - .5px), #ffffffa6 calc(66.666% + .5px), transparent calc(66.666% + .5px)), linear-gradient(to bottom, transparent calc(33.333% - .5px), #ffffffa6 calc(33.333% - .5px), #ffffffa6 calc(33.333% + .5px), transparent calc(33.333% + .5px), transparent calc(66.666% - .5px), #ffffffa6 calc(66.666% - .5px), #ffffffa6 calc(66.666% + .5px), transparent calc(66.666% + .5px)); }
.form-row { flex-wrap: wrap; gap: 8px; margin-top: 12px; } a { background: #385445; }
.status { min-height: 24px; margin: 12px 0 6px; } small { color: #c1d0c7; }
@media (max-width: 480px) { .choices { grid-template-columns: 1fr 1fr; } .choices label:first-child { grid-column: 1 / -1; } .photo-content { padding: 12px; } }
@media (max-height: 430px) { .photo-content { padding: 10px 14px; } img { max-height: 40dvh; } }
</style>
