<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import {
  applyBlogReadingPreferences, blogReadingPreferencesStore,
  DEFAULT_BLOG_READING_PREFERENCES, type BlogReadingPreferences,
} from '@/lib/blog-reading-preferences'
import { captureBlogReadingPassage, resolveBlogReadingPassage } from '@/lib/blog-reading-viewport'

/** Mount for every loaded article (not only while open), before its initial position restore. */
const props = defineProps<{
  root?: HTMLElement | null
  body?: HTMLElement | null
  articleKey: string
  positionLocked?: boolean
}>()
const emit = defineEmits<{
  'layout-start': [owner: symbol]
  'layout-end': [owner: symbol, result: { preserved: boolean }]
}>()
const initial = blogReadingPreferencesStore.read()
const preferences = ref(initial.preferences)
const sessionOnly = ref(initial.sessionOnly)
const open = ref(false)
const trigger = ref<HTMLButtonElement>()
const panelId = useId()
const helpId = useId()
let releaseStyles: (() => void) | undefined
let styledArticle: HTMLElement | undefined
const choices: Array<{ key: keyof BlogReadingPreferences; label: string; values: Array<[string, string]> }> = [
  { key: 'fontSize', label: '正文字号', values: [['standard', '标准'], ['large', '大'], ['larger', '特大']] },
  { key: 'lineHeight', label: '正文行距', values: [['compact', '紧凑'], ['comfortable', '舒适'], ['relaxed', '宽松']] },
  { key: 'theme', label: '文章配色', values: [['original', '原样'], ['night', '静夜'], ['warm', '暖墨']] },
]
const article = computed(() => {
  const root = props.root
  const body = props.body
  const target = body?.closest('article')
  return props.articleKey && root?.matches('.post-page') && body && target && root.contains(target) && root.contains(body) ? target : null
})
const ready = computed(() => Boolean(article.value) && !props.positionLocked)

function release(): void {
  releaseStyles?.()
  releaseStyles = undefined
  styledArticle = undefined
}
function apply(): void {
  release()
  const target = article.value
  if (!target) return
  styledArticle = target
  releaseStyles = applyBlogReadingPreferences(target, preferences.value)
}
watch([article, () => props.body, () => props.articleKey], () => {
  open.value = false
  // Synchronous hydration means fonts/line-height already match when the parent's
  // router, explicit continue-reading or bookmark restore measures the body.
  apply()
}, { immediate: true, flush: 'sync' })

function change(next: BlogReadingPreferences): void {
  const body = props.body
  if (!ready.value || !body || !article.value || props.positionLocked) return
  if (Object.keys(next).every(key => next[key as keyof BlogReadingPreferences] === preferences.value[key as keyof BlogReadingPreferences])) return
  const anchor = captureBlogReadingPassage(body, window.innerHeight)
  const owner = Symbol('reading-settings-reflow')
  emit('layout-start', owner)
  let preserved = false
  try {
    const saved = blogReadingPreferencesStore.write(next)
    preferences.value = saved.preferences
    sessionOnly.value = saved.sessionOnly
    apply()
    // CSS-variable writes are synchronous. Resolve the same visible passage now;
    // no timer, parser, delayed scroll or competing automatic refresh restore.
    if (anchor && body.isConnected && props.body === body && styledArticle?.contains(body)) {
      const destination = resolveBlogReadingPassage(anchor, window.innerHeight, window.scrollY)
      if (destination) {
        window.scrollTo({ top: destination.top, behavior: 'instant' })
        preserved = true
      }
    }
  } finally { emit('layout-end', owner, { preserved }) }
}
function choose(key: keyof BlogReadingPreferences, value: string): void {
  // Values originate only in the bounded, statically declared option groups.
  const group = choices.find(choice => choice.key === key)
  if (!group?.values.some(option => option[0] === value)) return
  change({ ...preferences.value, [key]: value })
}
function reset(): void { change({ ...DEFAULT_BLOG_READING_PREFERENCES }) }
async function close(): Promise<void> {
  const button = trigger.value
  open.value = false
  await nextTick()
  if (button?.isConnected && button === trigger.value && !props.root?.closest('[inert]') && !button.ownerDocument.querySelector('[aria-modal="true"], dialog[open]')) button.focus({ preventScroll: true })
}
function keydown(event: KeyboardEvent): void {
  if (!open.value || event.defaultPrevented || event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  event.stopPropagation()
  void close()
}
onBeforeUnmount(release)
</script>

<template>
  <div class="blog-reading-settings" @keydown="keydown">
    <button ref="trigger" type="button" :disabled="!article" :aria-expanded="open" :aria-controls="open ? panelId : undefined" @click="open = !open">阅读设置</button>
    <section v-if="open" :id="panelId" class="settings-panel" aria-label="文章阅读设置" :aria-describedby="helpId">
      <div class="settings-heading"><strong>文章阅读设置</strong><button type="button" aria-label="收起文章阅读设置" @click="close">完成</button></div>
      <fieldset v-for="choice in choices" :key="choice.key" :disabled="!ready">
        <legend>{{ choice.label }}</legend>
        <div class="settings-options">
          <button v-for="[value, label] in choice.values" :key="value" type="button" :aria-pressed="preferences[choice.key] === value" :data-blog-reading-setting="`${choice.key}:${value}`" @click="choose(choice.key, value)">{{ label }}</button>
        </div>
      </fieldset>
      <p class="settings-preview" aria-label="正文样式预览">让文字按自己的节奏，慢慢读下去。</p>
      <button type="button" :disabled="!ready" @click="reset">恢复默认设置</button>
      <p :id="helpId">字号、行距和配色用于博客文章，收藏与阅读进度仍沿用原记录；刷新后会先应用设置，再按原方式定位。正文内调整时优先保留正在读的文字位置，无法匹配时按原阅读比例定位；图片后续加载仍可能影响位置。</p>
      <p v-if="positionLocked" role="status">正在定位阅读位置，请稍候再调整。</p>
      <p role="status" aria-live="polite">{{ sessionOnly ? '浏览器存储受限，设置仅在本次会话保留，刷新可能丢失。' : '设置仅保存在当前浏览器，不上传。' }}</p>
    </section>
  </div>
</template>

<style scoped>
.blog-reading-settings { position: sticky; top: 12px; z-index: 20; min-width: 0; margin-block: 12px; color: var(--blog-ink); font-size: .875rem; line-height: 1.6; pointer-events: none; }
.blog-reading-settings > button, .settings-panel { pointer-events: auto; }
button { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0, #111827); font: inherit; cursor: pointer; overflow-wrap: anywhere; }
button:is(:hover, [aria-pressed='true']) { border-color: var(--accent-soft); color: var(--accent-soft); }
button[aria-pressed='true'] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
button:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
button:disabled, fieldset:disabled button { opacity: .6; cursor: default; }
.settings-panel { position: absolute; inset: calc(100% + 8px) auto auto 0; z-index: 10; box-sizing: border-box; width: min(360px, 100%); max-height: min(560px, 70dvh); overflow-y: auto; overscroll-behavior: contain; padding: 16px; border: 1px solid var(--blog-line); border-radius: 10px; background: var(--surface-0, #111827); box-shadow: 0 12px 32px #0006; }
.settings-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
fieldset { min-width: 0; margin: 12px 0; padding: 0; border: 0; }
legend { margin-bottom: 6px; color: var(--blog-ink-strong); }
.settings-options { display: flex; flex-wrap: wrap; gap: 6px; }
.settings-options button { flex: 1; min-width: 0; }
p { margin-top: 10px; color: var(--blog-ink-muted); overflow-wrap: anywhere; }
.settings-preview { font-size: var(--blog-reading-size); line-height: var(--blog-reading-leading); color: var(--blog-ink); }
@media print { .blog-reading-settings { display: none; } }
</style>
