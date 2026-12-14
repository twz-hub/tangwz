<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import Lightbox from '@/components/Lightbox.vue'
import { BLOG_GALLERY_LIMIT, extractBlogGallery, type BlogGalleryImage } from '@/lib/blog-gallery'

const props = defineProps<{ slug: string; body: HTMLElement | null; content: string }>()
// The parent clears its inline viewer on this event, before our nextTick mount.
const emit = defineEmits<{ (e: 'open'): void }>()
const headingId = `blog-gallery-${useId()}`
const images = shallowRef<BlogGalleryImage[]>([])
const truncated = ref(false)
const notice = ref('')
const opening = ref(false)
const lightbox = shallowRef<{ images: string[]; index: number } | null>(null)
let generation = 0
let disposed = false

function closeLightbox(): void {
  generation++
  opening.value = false
  lightbox.value = null
}

watch([() => props.slug, () => props.body, () => props.content], async () => {
  closeLightbox()
  images.value = []
  truncated.value = false
  notice.value = ''
  const expected = generation
  // A content prop can arrive before the parent's v-html patch.
  await nextTick()
  if (disposed || generation !== expected) return
  try {
    const result = extractBlogGallery(props.body)
    images.value = result.images
    truncated.value = result.truncated
  } catch {
    notice.value = '暂时无法读取本文图片，请在正文中查看。'
  }
}, { immediate: true, flush: 'sync' })

async function openImage(index: number, event: MouseEvent): Promise<void> {
  if (disposed || opening.value || lightbox.value || !props.body?.isConnected ||
      !Number.isInteger(index) || !images.value[index]) return
  const trigger = event.currentTarget as HTMLButtonElement | null
  if (!trigger?.isConnected) return
  const expected = generation
  const sources = images.value.map(image => image.src)
  opening.value = true
  emit('open')
  await nextTick()
  if (disposed || generation !== expected) return
  opening.value = false
  if (!trigger.isConnected || !props.body?.isConnected) return
  // Shared Lightbox owns focus restoration, scroll locking and inert cleanup.
  // Focus after the parent's old viewer has unmounted and restored its own focus.
  trigger.focus({ preventScroll: true })
  lightbox.value = { images: sources, index }
}

onBeforeUnmount(() => { disposed = true; closeLightbox(); images.value = [] })
</script>

<template>
  <section class="blog-image-gallery" :aria-labelledby="headingId">
    <header>
      <h2 :id="headingId">本文图集</h2>
      <span v-if="images.length">{{ images.length }} 张</span>
    </header>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-else-if="!images.length" role="status">本文暂无可收录的图片，可继续阅读正文。</p>
    <p v-if="truncated" role="status">图集仅收录前 {{ BLOG_GALLERY_LIMIT }} 张有效图片；超出收录或扫描上限的内容请在正文中查看。</p>
    <ul v-if="images.length" class="gallery-grid">
      <li v-for="(image, index) in images" :key="index">
        <button
          type="button"
          class="gallery-image"
          :aria-label="`查看第 ${index + 1} 张图片${image.caption ? `：${image.caption}` : ''}`"
          aria-haspopup="dialog"
          @click="openImage(index, $event)"
        >
          <img :src="image.src" alt="" loading="lazy" decoding="async" :width="image.width" :height="image.height" />
          <span>{{ image.caption || `图片 ${index + 1}` }}</span>
        </button>
      </li>
    </ul>
    <Lightbox v-if="lightbox" :images="lightbox.images" :index="lightbox.index" @close="closeLightbox" />
  </section>
</template>

<style scoped>
.blog-image-gallery { margin-block: 24px; min-width: 0; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; }
h2 { margin: 0; font-size: 18px; }
header > span, p { color: var(--text-normal); font-size: 13px; line-height: 1.7; }
.gallery-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr)); gap: 12px; padding: 0; list-style: none; }
.gallery-grid li { min-width: 0; }
.gallery-image { display: flex; flex-direction: column; gap: 8px; width: 100%; min-width: 44px; min-height: 44px; padding: 8px; border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 10px; background: transparent; color: var(--text-normal); text-align: left; cursor: pointer; touch-action: manipulation; }
.gallery-image img { display: block; width: 100%; height: 112px; object-fit: contain; border-radius: 6px; }
.gallery-image span { max-width: 100%; overflow-wrap: anywhere; font-size: 13px; line-height: 1.6; }
.gallery-image:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.gallery-image:active { background: rgba(255, 255, 255, 0.12); }
@media (hover: hover) { .gallery-image:hover { border-color: currentColor; } }
@media print {
  .blog-image-gallery, :global(.lightbox) { display: none !important; }
}
</style>
