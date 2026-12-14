<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { photoError } from '@/nest/photo-mode'
import { packageVisitorPhotos, readVisitorPhotoPackage, prepareVisitorPhoto, VISITOR_PHOTO_CAPACITY, VISITOR_PHOTO_TOTAL_BYTES } from '@/nest/visitor-photos'

const props = withDefaults(defineProps<{ capture: () => Promise<Blob>; available?: boolean }>(), { available: true })
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const photos = ref<Array<{ id: number; blob: Blob; url: string }>>([])
const packageUrl = ref('')
const busy = ref(false)
const composing = ref(false)
const status = ref('点击“拍摄当前场景”添加本次临时合影。')
const totalBytes = computed(() => photos.value.reduce((total, photo) => total + photo.blob.size, 0))
const totalMegabytes = computed(() => (totalBytes.value / 1_000_000).toFixed(1))
let nextPhotoId = 0
let generation = 0
let disposed = false
let locked = false
let opener: HTMLElement | null = null
let previousOverflow = ''

function clearPackage(): void {
  if (packageUrl.value) URL.revokeObjectURL(packageUrl.value)
  packageUrl.value = ''
}

function clearPhotos(): void {
  clearPackage()
  for (const photo of photos.value) URL.revokeObjectURL(photo.url)
  photos.value = []
}

function release(): void {
  if (locked) document.body.style.overflow = previousOverflow
  locked = false
  if (opener?.isConnected) opener.focus({ preventScroll: true })
  opener = null
}

function close(): void {
  if (disposed) return
  disposed = true
  generation++
  busy.value = false
  composing.value = false
  clearPhotos()
  document.removeEventListener('visibilitychange', visibilityChanged)
  panel.value?.close()
  release()
  emit('close')
}

function active(): boolean {
  if (disposed) return false
  if (!props.available || document.hidden) { close(); return false }
  return true
}

async function capture(): Promise<void> {
  if (!active() || busy.value || composing.value) return
  if (photos.value.length >= VISITOR_PHOTO_CAPACITY) {
    status.value = '本次最多保留 4 张合影，请先移除一张。'
    return
  }
  busy.value = true
  const ownGeneration = ++generation
  status.value = '正在拍摄并检查当前三维场景…'
  try {
    // The parent must synchronously copy the rendered WebGL canvas before its
    // capture callback reaches its first await. No DOM or overlay is captured.
    const captured = await props.capture()
    if (!active() || ownGeneration !== generation) return
    const image = await prepareVisitorPhoto(captured, totalBytes.value)
    if (!active() || ownGeneration !== generation) return
    if (photos.value.length >= VISITOR_PHOTO_CAPACITY || totalBytes.value + image.size > VISITOR_PHOTO_TOTAL_BYTES) {
      status.value = '本次合影空间已满，请先移除照片后重试。'
      return
    }
    const url = URL.createObjectURL(image)
    clearPackage()
    photos.value.push({ id: nextPhotoId++, blob: image, url })
    status.value = `已添加本机临时合影 ${photos.value.length} / ${VISITOR_PHOTO_CAPACITY}；没有上传或共享。`
  } catch (error) {
    if (active() && ownGeneration === generation) {
      const message = error instanceof Error && /空间已满/.test(error.message) ? error.message : photoError(error)
      status.value = message
    }
  } finally {
    if (!disposed && ownGeneration === generation) busy.value = false
  }
}

function remove(photoId: number): void {
  if (!active() || busy.value || composing.value) return
  const index = photos.value.findIndex(photo => photo.id === photoId)
  if (index < 0 || !window.confirm('移除这张本次访问的临时合影？此操作不会影响其他照片。')) return
  clearPackage()
  const [photo] = photos.value.splice(index, 1)
  if (photo) URL.revokeObjectURL(photo.url)
  status.value = '已移除这张本机临时合影。'
}

function reset(): void {
  if (!active() || busy.value || composing.value || !photos.value.length) return
  if (!window.confirm('清空本次访问的全部临时合影？此操作无法撤销。')) return
  clearPhotos()
  status.value = '本次临时合影已全部清空。'
}

function exportPackage(event: MouseEvent): void {
  if (!event.isTrusted || !active() || busy.value || composing.value || !photos.value.length) return
  try {
    clearPackage()
    packageUrl.value = URL.createObjectURL(packageVisitorPhotos(photos.value.map(photo => photo.blob)))
    status.value = '本机合影包已准备。点击下载链接下载；文件仅含照片，不含文字、身份或场景进度。'
  } catch (error) {
    status.value = photoError(error)
  }
}

function downloadPackage(event: MouseEvent): void {
  if (!event.isTrusted || !active() || busy.value || composing.value || !packageUrl.value
    || (event.currentTarget as HTMLAnchorElement).getAttribute('href') !== packageUrl.value) event.preventDefault()
}

async function importPackage(event: Event): Promise<void> {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!event.isTrusted || !file || !active() || busy.value || composing.value) return
  if (photos.value.length >= VISITOR_PHOTO_CAPACITY) { status.value = '本次最多保留 4 张合影，请先移除一张。'; return }
  busy.value = true
  const ownGeneration = ++generation
  status.value = '正在本机验证合影包…'
  try {
    const imported = await readVisitorPhotoPackage(file, photos.value.length, totalBytes.value, () => !disposed && ownGeneration === generation && props.available && !document.hidden)
    if (!active() || ownGeneration !== generation) return
    const created: Array<{ id: number; blob: Blob; url: string }> = []
    try {
      for (const blob of imported) created.push({ id: nextPhotoId++, blob, url: URL.createObjectURL(blob) })
    } catch (error) {
      for (const photo of created) URL.revokeObjectURL(photo.url)
      throw error
    }
    clearPackage()
    photos.value.push(...created)
    status.value = `已导入 ${created.length} 张本机临时照片；没有恢复身份、文字或场景进度，也没有上传。`
  } catch {
    if (active() && ownGeneration === generation) status.value = '导入失败，请检查合影包格式和剩余空间。原有照片未改变。'
  } finally {
    if (!disposed && ownGeneration === generation) busy.value = false
  }
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing.value || event.isComposing || event.keyCode === 229) {
    if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
}

function cancel(event: Event): void { event.preventDefault(); if (!composing.value) close() }
function visibilityChanged(): void { if (document.hidden) close() }
function nativeClosed(): void { if (!disposed) close() }

watch(() => props.available, available => { if (!available) close() }, { flush: 'sync' })
onMounted(() => {
  if (!props.available || document.hidden) { close(); return }
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  try {
    panel.value?.showModal()
  } catch {
    close()
    return
  }
  document.body.style.overflow = 'hidden'
  locked = true
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  disposed = true
  generation++
  busy.value = false
  composing.value = false
  clearPhotos()
  document.removeEventListener('visibilitychange', visibilityChanged)
  panel.value?.close()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="visitor-photos" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @keyup.stop @compositionstart="composing = true" @compositionend="composing = false" @pointerdown.stop @pointerup.stop @cancel="cancel" @close="nativeClosed">
      <header>
        <h2 :id="`${id}-title`">本次访问的访客合影墙</h2>
        <button type="button" class="close" autofocus aria-label="关闭并清空本次临时合影" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6L17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z" /></svg>
        </button>
      </header>
      <div class="photos-content">
        <p :id="`${id}-privacy`" class="privacy">只拍当前三维场景，不含网页或弹层，也不拍摄真实访客人像。弹窗内的照片不上传、不发送；关闭、切到后台或场景失效时会清空。</p>
        <p class="capacity">本机临时合影：{{ photos.length }} / {{ VISITOR_PHOTO_CAPACITY }} 张，{{ totalMegabytes }} / 24 MB。</p>
        <p v-if="!available" class="availability">场景暂不可用，合影已清空。</p>
        <ol v-if="photos.length" class="photo-list" aria-label="本机临时合影">
          <li v-for="(photo, index) in photos" :key="photo.id">
            <img :src="photo.url" :alt="`本次访问的三维场景合影 ${index + 1}`">
            <button type="button" :disabled="busy" :aria-label="`移除第 ${index + 1} 张本机临时合影`" @click="remove(photo.id)">移除</button>
          </li>
        </ol>
        <p v-else class="empty">还没有合影。按下按钮拍摄当前视角；不会启用摄像头或上传照片。</p>
        <div class="form-row end">
          <button type="button" :disabled="busy || !available || photos.length >= VISITOR_PHOTO_CAPACITY" @click="capture">{{ photos.length ? '再拍一张当前场景' : '拍摄当前场景' }}</button>
          <button type="button" :disabled="busy || !photos.length" @click="reset">清空本次合影</button>
        </div>
        <details>
          <summary>本地分享 · 导入或导出合影包</summary>
          <p>可将全部照片下载为 .nestphotos 文件，自行转交或下次导入。下载的文件不会随弹窗清空。仅打开可信来源的合影包，导入会追加全部照片，不计入拍照成就。</p>
          <div class="form-row">
            <button type="button" :disabled="busy || !photos.length" @click="exportPackage">准备合影包</button>
            <a v-if="packageUrl && !busy" :href="packageUrl" download="nest-room.nestphotos" @click="downloadPackage">下载合影包</a>
          </div>
          <label>导入合影包<input type="file" accept=".nestphotos" :disabled="busy || photos.length >= VISITOR_PHOTO_CAPACITY" @change="importPackage"></label>
        </details>
        <p class="status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <small>最多 4 张、合计 24 MB。关闭弹窗即清空所有临时照片和预览链接。</small>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.visitor-photos { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(680px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.visitor-photos::backdrop { background: #081311b3; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
details { margin-top: 14px; } summary { cursor: pointer; } a { color: inherit; } input { display: block; max-width: 100%; } label { display: block; margin-top: 10px; }
button { box-sizing: border-box; display: inline-flex; justify-content: center; align-items: center; min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff55; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; text-decoration: none; touch-action: manipulation; }
button:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.close { margin-left: auto; flex: 0 0 44px; border: 0; }
.photos-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
p { margin: 0 0 12px; overflow-wrap: anywhere; }
.privacy { color: #e0e8df; }
.capacity, .empty { color: #d3e0d8; }
.photo-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 12px; margin: 12px 0 18px; padding: 0; list-style: none; }
.photo-list li { display: grid; gap: 8px; min-width: 0; justify-items: start; }
img { display: block; width: 100%; max-height: 34dvh; object-fit: contain; background: #0c1915; border-radius: 6px; }
.form-row { flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.status { min-height: 24px; margin: 12px 0 6px; } small { color: #c1d0c7; }
@media (max-width: 480px) { .photos-content { padding: 12px; } }
@media (max-height: 430px) { .photos-content { padding: 10px 14px; } img { max-height: 28dvh; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; scroll-behavior: auto !important; transition: none !important; } }
</style>
