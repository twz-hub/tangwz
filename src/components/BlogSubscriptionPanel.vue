<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import {
  acquireBlogSubscriptionClipboard,
  createBlogSubscription,
  createBlogSubscriptionHandoff,
  createBlogSubscriptionOpml,
  loadBlogSubscriptionPreference,
  releaseBlogSubscriptionClipboard,
  saveBlogSubscriptionPreference,
  type BlogSubscriptionFormat,
  type BlogSubscriptionReader,
} from '@/lib/blog-subscription'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const visible = ref(false)
const format = ref<BlogSubscriptionFormat>('rss')
const notice = ref('')
const exportNotice = ref('')
const preferenceNotice = ref('')
const savedFormat = ref<BlogSubscriptionFormat | null>(null)
const copying = ref(false)
const copyingOpml = ref(false)
const copyingHandoff = ref(false)
const exporting = ref(false)
const copyFailed = ref(false)
const copyOpmlFailed = ref(false)
const exportFailed = ref(false)
const pageUrl = ref('')
const reader = ref<BlogSubscriptionReader | null>(null)
const handoffNotice = ref('')
const handoffField = shallowRef<HTMLInputElement | null>(null)
const handoff = computed(() => visible.value && reader.value
  ? createBlogSubscriptionHandoff(pageUrl.value, format.value, reader.value)
  : null)
const addressField = shallowRef<HTMLInputElement | null>(null)
const opmlOpen = ref(false)
const opmlField = shallowRef<HTMLTextAreaElement | null>(null)
const opmlToggle = shallowRef<HTMLButtonElement | null>(null)
const opmlRegion = shallowRef<HTMLDivElement | null>(null)
const opmlRetry = shallowRef<HTMLButtonElement | null>(null)
const addressRetry = shallowRef<HTMLButtonElement | null>(null)
const exportRetry = shallowRef<HTMLButtonElement | null>(null)
const feed = computed(() => visible.value ? createBlogSubscription(pageUrl.value, format.value) : null)
const opmlPreview = computed(() => {
  if (!visible.value || !opmlOpen.value || !feed.value) return ''
  try { return createBlogSubscriptionOpml(pageUrl.value, format.value) ?? '' }
  catch { return '' }
})
const addressRecoveryNotice = computed(() => copyFailed.value
  ? '自动复制未成功（订阅地址），请点选上方只读地址手动复制，或重试复制地址。'
  : '')
const canRetryOpmlCopy = computed(() => copyOpmlFailed.value && !!opmlPreview.value)
const exportRecoveryNotice = computed(() => {
  if (!exportFailed.value) return ''
  if (!opmlOpen.value) return '无法导出 OPML，请重试或手动复制地址到阅读器。也可展开 OPML 文本，手动保存后导入。'
  if (!opmlPreview.value) return '无法导出 OPML，请重试或手动复制地址到阅读器；OPML 文本暂时无法生成。'
  return '无法导出 OPML，请重试或点选上方只读 OPML 文本，手动保存后导入。'
})
const opmlRecoveryNotice = computed(() => {
  if (!copyOpmlFailed.value) return ''
  if (!opmlOpen.value) return '自动复制 OPML 未成功，请展开 OPML 文本后手动复制或重试。'
  if (!opmlPreview.value) return '自动复制 OPML 未成功，文本暂时无法生成，请收起后重新展开。'
  return '自动复制 OPML 未成功，请点选上方只读文本手动复制，或重试。'
})
const addressDescription = computed(() => [
  addressRecoveryNotice.value && `${id}-address-recovery`,
  exportRecoveryNotice.value && `${id}-export-recovery`,
].filter(Boolean).join(' ') || undefined)
const opmlDescription = computed(() => [
  `${id}-opml-help`,
  opmlRecoveryNotice.value && `${id}-opml-recovery`,
  exportRecoveryNotice.value && `${id}-export-recovery`,
].filter(Boolean).join(' '))
let disposed = false
let generation = 0
let objectUrl: string | null = null
let revokeTimer: ReturnType<typeof setTimeout> | undefined

function releaseDownload(): void {
  if (revokeTimer !== undefined) clearTimeout(revokeTimer)
  revokeTimer = undefined
  const url = objectUrl
  objectUrl = null
  if (url) {
    try { URL.revokeObjectURL(url) } catch { /* Cleanup must not prevent closing. */ }
  }
}

function reset(): void {
  generation++
  visible.value = false
  pageUrl.value = ''
  reader.value = null
  handoffNotice.value = ''
  copyingHandoff.value = false
  notice.value = ''
  exportNotice.value = ''
  preferenceNotice.value = ''
  savedFormat.value = null
  copying.value = false
  copyingOpml.value = false
  exporting.value = false
  copyFailed.value = false
  copyOpmlFailed.value = false
  exportFailed.value = false
  opmlOpen.value = false
  releaseDownload()
}

function current(epoch: number): boolean {
  return !disposed && props.open && visible.value && generation === epoch
}

watch(() => props.open, open => {
  reset()
  if (!open || disposed) return
  visible.value = true
  format.value = 'rss'
  try { pageUrl.value = window.location.href } catch { /* Manual address stays unavailable. */ }
  try {
    const result = loadBlogSubscriptionPreference(window.localStorage)
    if (result.ok) {
      format.value = result.format
      savedFormat.value = result.stored ? result.format : null
      preferenceNotice.value = result.stored
        ? `已读取本机保存的 ${result.format === 'rss' ? 'RSS' : 'Atom'} 选择；更改格式只影响本次打开，点击“在本浏览器记住选择”才会更新。`
        : '当前使用默认 RSS；更改格式只影响本次打开，不会自动保存。'
    } else preferenceNotice.value = '本机选择无法读取；仍可使用地址和导出，关闭后不保证保留选择。'
  } catch {
    preferenceNotice.value = '本机存储不可用；仍可使用地址和导出，关闭后不保证保留选择。'
  }
}, { immediate: true, flush: 'sync' })

function close(): void {
  if (!visible.value || disposed) return
  reset()
  emit('close')
}

function dismiss(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  event.stopPropagation()
  event.preventDefault()
  close()
}

function chooseFormat(event: Event): void {
  if (!current(generation) || copying.value || copyingOpml.value || copyingHandoff.value || exporting.value) return
  const field = event.currentTarget as HTMLSelectElement
  const value = field.value
  if (value !== 'rss' && value !== 'atom') return
  // Format changes clear every retry; pointer selection need not take focus.
  for (const retry of [addressRetry.value, opmlRetry.value, exportRetry.value]) {
    focusRetryFallback(retry, field)
  }
  format.value = value
  handoffNotice.value = ''
  notice.value = ''
  exportNotice.value = ''
  preferenceNotice.value = value === savedFormat.value
    ? `当前选择与本机保存的 ${value === 'rss' ? 'RSS' : 'Atom'} 格式一致。`
    : `当前选择为 ${value === 'rss' ? 'RSS' : 'Atom'}，只用于本次打开；点击“在本浏览器记住选择”才会保存。`
  copyFailed.value = false
  copyOpmlFailed.value = false
  exportFailed.value = false
  releaseDownload()
}

function chooseReader(value: BlogSubscriptionReader | null): void {
  if (!current(generation) || !feed.value || copyingHandoff.value) return
  reader.value = value
  handoffNotice.value = ''
}

async function copyHandoffUrl(): Promise<void> {
  const epoch = generation
  const selected = handoff.value
  if (!current(epoch) || !selected || copyingHandoff.value) return
  if (!acquireBlogSubscriptionClipboard()) {
    handoffNotice.value = '上一次复制仍在处理中，请稍后重试或手动复制下方链接。'
    return
  }
  copyingHandoff.value = true
  handoffNotice.value = '正在复制阅读器链接…'
  try {
    await navigator.clipboard.writeText(selected.url)
    if (current(epoch)) handoffNotice.value = '阅读器链接已复制；只有打开链接才会向该阅读器提供公开订阅地址，本站无法确认是否订阅成功。'
  } catch {
    if (current(epoch)) handoffNotice.value = '自动复制阅读器链接未成功，请点选下方只读链接手动复制，或重试。'
  } finally {
    releaseBlogSubscriptionClipboard()
    if (current(epoch)) copyingHandoff.value = false
  }
}

function selectHandoffUrl(event: Event): void {
  if (!current(generation) || !handoff.value) return
  const field = event.currentTarget as HTMLInputElement
  if (field !== handoffField.value) return
  field.focus({ preventScroll: true })
  field.select()
}

function saveChoice(): void {
  if (!current(generation)) return
  try {
    const result = saveBlogSubscriptionPreference(format.value, window.localStorage)
    if (result.ok) {
      savedFormat.value = result.format
      preferenceNotice.value = `已在本浏览器保存 ${result.format === 'rss' ? 'RSS' : 'Atom'} 格式选择；这不会替你添加阅读器订阅。`
    } else preferenceNotice.value = '无法保存本机选择；当前选择仍可用于复制和导出。'
  } catch {
    preferenceNotice.value = '无法保存本机选择；当前选择仍可用于复制和导出。'
  }
}

function focusRetryFallback(retry: HTMLButtonElement | null, field: HTMLElement | null): void {
  // Either copy/export entry point clears its retry. Pointer activation need not
  // focus the clicked button, so rescue the removed owner, not the event target.
  if (retry && retry === document.activeElement) field?.focus({ preventScroll: true })
}

async function copyAddress(): Promise<void> {
  const epoch = generation
  const selected = feed.value
  if (!current(epoch) || !selected || copying.value) return
  // Clipboard writes cannot be withdrawn by the browser. Serialize across reopenings,
  // and discard their late UI effects after this open session ends.
  if (!acquireBlogSubscriptionClipboard()) {
    notice.value = '上一次复制仍在处理中，请稍后重试或手动复制上方地址。'
    return
  }
  focusRetryFallback(addressRetry.value, addressField.value)
  copying.value = true
  copyFailed.value = false
  notice.value = '正在复制地址…'
  try {
    await navigator.clipboard.writeText(selected.url)
    if (current(epoch)) notice.value = '地址已复制，请在阅读器中添加；本站无法确认是否订阅成功。'
  } catch {
    if (current(epoch)) {
      copyFailed.value = true
      notice.value = '' // Keep address recovery guidance independent of other clipboard actions.
    }
  } finally {
    releaseBlogSubscriptionClipboard()
    if (current(epoch)) copying.value = false
  }
}

function selectAddress(event: Event): void {
  if (!current(generation)) return
  const field = event.currentTarget as HTMLInputElement
  if (field !== addressField.value) return
  field.focus({ preventScroll: true })
  field.select()
}

function toggleOpml(): void {
  if (!current(generation) || !feed.value) return
  // A pointer activation need not focus the disclosure. Rescue focus only when
  // collapsing would remove its owner, including the conditional retry below.
  const focused = document.activeElement
  if (opmlOpen.value && focused &&
      (opmlRegion.value?.contains(focused) || focused === opmlRetry.value)) {
    opmlToggle.value?.focus({ preventScroll: true })
  }
  opmlOpen.value = !opmlOpen.value
}

function selectOpml(event: Event): void {
  if (!current(generation) || !opmlOpen.value || !opmlPreview.value) return
  const field = event.currentTarget as HTMLTextAreaElement
  if (field !== opmlField.value) return
  field.focus({ preventScroll: true })
  field.select()
}

async function copyOpml(): Promise<void> {
  const epoch = generation
  const xml = opmlPreview.value
  if (!current(epoch) || !xml || copyingOpml.value) return
  if (!acquireBlogSubscriptionClipboard()) {
    notice.value = '上一次复制仍在处理中，请稍后重试。也可展开 OPML 文本后手动复制。'
    return
  }
  focusRetryFallback(opmlRetry.value, opmlField.value)
  copyingOpml.value = true
  copyOpmlFailed.value = false
  notice.value = '正在复制 OPML 文本…'
  try {
    await navigator.clipboard.writeText(xml)
    if (current(epoch)) notice.value = 'OPML 文本已复制；请自行保存并导入阅读器，这不代表订阅已添加。'
  } catch {
    if (current(epoch)) {
      copyOpmlFailed.value = true
      notice.value = '' // Derive recovery instructions from the current preview state.
    }
  } finally {
    releaseBlogSubscriptionClipboard()
    if (current(epoch)) copyingOpml.value = false
  }
}

async function exportOpml(): Promise<void> {
  const epoch = generation
  if (!current(epoch) || !feed.value || exporting.value) return
  focusRetryFallback(exportRetry.value, addressField.value)
  exporting.value = true
  exportFailed.value = false
  exportNotice.value = ''
  releaseDownload()
  let anchor: HTMLAnchorElement | undefined
  try {
    const xml = createBlogSubscriptionOpml(pageUrl.value, format.value)
    if (!xml) throw new Error('Unavailable feed')
    objectUrl = URL.createObjectURL(new Blob([xml], { type: 'text/x-opml;charset=utf-8' }))
    // Let a close/unmount invalidate the queued action before invoking the browser download.
    await nextTick()
    if (!current(epoch) || !objectUrl) return
    anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = `blog-subscription-${format.value}.opml`
    anchor.hidden = true
    document.body.appendChild(anchor)
    anchor.click()
    if (!current(epoch)) return
    exportNotice.value = '已请求浏览器下载 OPML 文件，请自行导入阅读器；这不代表订阅已添加。'
    revokeTimer = setTimeout(releaseDownload, 1000)
  } catch {
    if (current(epoch)) {
      releaseDownload()
      exportFailed.value = true
      exportNotice.value = '' // Recovery guidance follows whether a usable preview is currently open.
    }
  } finally {
    anchor?.remove()
    if (current(epoch)) exporting.value = false
  }
}

onBeforeUnmount(() => { disposed = true; reset() })
</script>

<template>
  <section v-if="open && visible" class="blog-subscription-panel" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-scope`" @keydown.esc="dismiss">
    <header class="blog-subscription-panel__header">
      <h2 :id="`${id}-title`">订阅文章</h2>
      <button type="button" @click="close">关闭订阅面板</button>
    </header>
    <p :id="`${id}-scope`">RSS 和 Atom 提供同一批最近 40 篇已发布的公开文章摘要，不含全文、全部历史、草稿或私密内容，选一种即可。订阅源由阅读器按需读取；本站不显示或验证源的最后更新时间。</p>
    <p>复制地址到阅读器添加订阅，或导出 OPML 后自行导入。本站不收集邮箱、不发送邮件，也无法确认阅读器是否添加成功。</p>
    <label class="blog-subscription-panel__format" :for="`${id}-format`">
      订阅格式
      <select :id="`${id}-format`" :aria-describedby="`${id}-preference`" :value="format" :disabled="copying || copyingOpml || copyingHandoff || exporting" @change="chooseFormat">
        <option value="rss">RSS</option>
        <option value="atom">Atom</option>
      </select>
    </label>
    <div class="blog-subscription-panel__actions">
      <button type="button" @click="saveChoice">在本浏览器记住选择</button>
      <button type="button" :disabled="!feed || copying || copyingOpml" @click="copyAddress">{{ copying ? '正在复制…' : '复制订阅地址' }}</button>
      <button type="button" :disabled="!feed || exporting" @click="exportOpml">{{ exporting ? '正在准备…' : '导出所选订阅 OPML' }}</button>
    </div>
    <p :id="`${id}-preference`" class="blog-subscription-panel__status" role="status" aria-live="polite">{{ preferenceNotice }}</p>
    <template v-if="feed">
      <label class="blog-subscription-panel__address" :for="`${id}-address`">
        {{ format === 'rss' ? 'RSS' : 'Atom' }} 地址（只读，聚焦或点击全选后可手动复制）
        <input :id="`${id}-address`" ref="addressField" type="text" :value="feed.url" :aria-describedby="addressDescription" readonly spellcheck="false" autocomplete="off" @focus="selectAddress" @click="selectAddress" />
      </label>
      <a :href="feed.url" :type="feed.type">打开 {{ format === 'rss' ? 'RSS' : 'Atom' }} 文件</a>
      <fieldset class="blog-subscription-panel__readers" :aria-describedby="`${id}-reader-help`">
        <legend>用在线阅读器添加</legend>
        <p :id="`${id}-reader-help`">先选阅读器，再检查下方地址并前往。只有点击“前往”才会向第三方提供本站公开订阅地址；可能需要登录，是否添加成功请在阅读器内确认。其他阅读器仍可使用上方复制或 OPML。</p>
        <div class="blog-subscription-panel__actions">
          <button type="button" :disabled="copyingHandoff" :aria-pressed="reader === 'feedly'" @click="chooseReader('feedly')">选择 Feedly</button>
          <button type="button" :disabled="copyingHandoff" :aria-pressed="reader === 'inoreader'" @click="chooseReader('inoreader')">选择 Inoreader</button>
          <button v-if="reader" type="button" :disabled="copyingHandoff" @click="chooseReader(null)">取消阅读器选择</button>
        </div>
        <div v-if="handoff" class="blog-subscription-panel__handoff">
          <p :id="`${id}-handoff-summary`">{{ format === 'rss' ? 'RSS' : 'Atom' }} → {{ handoff.name }}（{{ handoff.host }}）<br />将传递的公开源：{{ handoff.feedUrl }}</p>
          <a :href="handoff.url" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" :aria-describedby="`${id}-handoff-summary`">前往 {{ handoff.name }} 添加（新标签页）</a>
          <button type="button" :disabled="copyingHandoff" @click="copyHandoffUrl">{{ copyingHandoff ? '正在复制阅读器链接…' : '复制阅读器链接' }}</button>
          <label class="blog-subscription-panel__handoff-address" :for="`${id}-handoff-address`">阅读器链接（只读，聚焦或点击全选后可手动复制）</label>
          <input :id="`${id}-handoff-address`" ref="handoffField" type="text" :value="handoff.url" readonly spellcheck="false" autocomplete="off" @focus="selectHandoffUrl" @click="selectHandoffUrl" />
          <p class="blog-subscription-panel__status" role="status" aria-live="polite">{{ handoffNotice }}</p>
        </div>
      </fieldset>
      <p>打开链接可能显示 XML，这是正常的订阅文件。OPML 只包含本站所选格式的订阅地址，不包含文章内容或其他网站订阅。</p>
      <button ref="opmlToggle" type="button" :aria-expanded="opmlOpen" :aria-controls="opmlOpen ? `${id}-opml-preview` : undefined" @click="toggleOpml">{{ opmlOpen ? '收起 OPML 文本' : '查看 / 手动保存 OPML 文本' }}</button>
      <div v-if="opmlOpen" :id="`${id}-opml-preview`" ref="opmlRegion" class="blog-subscription-panel__opml">
        <p :id="`${id}-opml-help`">此文本随上方所选格式更新。若下载被阻止，可全选后复制到纯文本编辑器，以 UTF-8 编码保存为 .opml 文件，再在阅读器中导入。复制或保存文本不代表订阅已添加。</p>
        <template v-if="opmlPreview">
          <button type="button" :disabled="copying || copyingOpml" @click="copyOpml">{{ copyingOpml ? '正在复制 OPML…' : '复制 OPML 文本' }}</button>
          <label :for="`${id}-opml-text`">{{ format === 'rss' ? 'RSS' : 'Atom' }} OPML 文本（只读，聚焦或点击全选）</label>
          <textarea :id="`${id}-opml-text`" ref="opmlField" :value="opmlPreview" :aria-describedby="opmlDescription" rows="8" readonly spellcheck="false" autocomplete="off" @focus="selectOpml" @click="selectOpml" />
        </template>
        <p v-else role="status">OPML 文本暂时无法生成，请收起后重试，或手动复制上方订阅地址。</p>
      </div>
    </template>
    <p v-else>当前页面没有可用的 HTTP(S) 地址，请在网站页面中重新打开订阅面板。</p>
    <p class="blog-subscription-panel__status" role="status" aria-live="polite">{{ notice }}</p>
    <p v-if="addressRecoveryNotice" :id="`${id}-address-recovery`" class="blog-subscription-panel__status" role="status" aria-live="polite">{{ addressRecoveryNotice }}</p>
    <p v-if="opmlRecoveryNotice" :id="`${id}-opml-recovery`" class="blog-subscription-panel__status" role="status" aria-live="polite">{{ opmlRecoveryNotice }}</p>
    <p class="blog-subscription-panel__status" role="status" aria-live="polite">{{ exportNotice }}</p>
    <p v-if="exportRecoveryNotice" :id="`${id}-export-recovery`" class="blog-subscription-panel__status" role="status" aria-live="polite">{{ exportRecoveryNotice }}</p>
    <div v-if="copyFailed || canRetryOpmlCopy || exportFailed" class="blog-subscription-panel__retry-actions" aria-label="重试订阅操作">
      <button v-if="copyFailed" ref="addressRetry" type="button" :disabled="copying || copyingOpml" @click="copyAddress">重试复制地址</button>
      <button v-if="canRetryOpmlCopy" ref="opmlRetry" type="button" :disabled="copying || copyingOpml" @click="copyOpml">重试复制 OPML 文本</button>
      <button v-if="exportFailed" ref="exportRetry" type="button" :disabled="exporting" @click="exportOpml">重试导出 OPML</button>
    </div>
  </section>
</template>

<style scoped>
.blog-subscription-panel { min-width: 0; margin-block: var(--blog-space-4, 16px); color: var(--blog-ink); letter-spacing: 0; }
.blog-subscription-panel__header { display: flex; flex-wrap: wrap; align-items: center; gap: var(--blog-space-3, 12px); }
.blog-subscription-panel h2 { margin: 0 auto 0 0; color: var(--blog-ink-strong); font-size: 16px; }
.blog-subscription-panel p { margin-block: var(--blog-space-2, 8px); font-size: 13px; line-height: 1.8; overflow-wrap: anywhere; }
.blog-subscription-panel__format { display: flex; flex-wrap: wrap; align-items: center; gap: var(--blog-space-2, 8px); margin-block: var(--blog-space-3, 12px); font-size: 13px; }
.blog-subscription-panel__actions { display: flex; flex-wrap: wrap; gap: var(--blog-space-2, 8px); }
.blog-subscription-panel :is(button, select, input, textarea) { box-sizing: border-box; min-width: 0; min-height: 44px; max-width: 100%; padding: 8px 10px; border: 1px solid var(--blog-line); border-radius: 6px; background: transparent; color: inherit; font: 13px/1.6 var(--blog-font-mono); }
.blog-subscription-panel :is(button, select, a) { cursor: pointer; touch-action: manipulation; }
.blog-subscription-panel select { color-scheme: dark; background: var(--blog-paper, #101218); }
.blog-subscription-panel button:disabled, .blog-subscription-panel select:disabled { opacity: 0.5; cursor: default; }
.blog-subscription-panel :is(button, select, input, textarea, a):focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 3px; }
.blog-subscription-panel__address { display: block; font-size: 13px; line-height: 1.8; }
.blog-subscription-panel input, .blog-subscription-panel textarea { display: block; width: 100%; }
.blog-subscription-panel__opml { min-width: 0; }
.blog-subscription-panel__readers { min-width: 0; margin: 12px 0; padding: 10px; border: 1px solid var(--blog-line); border-radius: 6px; }
.blog-subscription-panel__readers legend { padding-inline: 4px; font-size: 13px; }
.blog-subscription-panel__readers button[aria-pressed="true"] { border-color: var(--blog-accent-soft); color: var(--blog-ink-strong); }
.blog-subscription-panel__handoff { min-width: 0; }
.blog-subscription-panel__opml label { display: block; margin-block: var(--blog-space-2, 8px); font-size: 13px; line-height: 1.8; }
.blog-subscription-panel textarea { resize: vertical; overflow-wrap: anywhere; white-space: pre-wrap; }
.blog-subscription-panel a { display: inline-flex; min-height: 44px; align-items: center; color: inherit; overflow-wrap: anywhere; }
.blog-subscription-panel__status { color: var(--blog-ink-muted); }
.blog-subscription-panel__retry-actions { display: flex; flex-wrap: wrap; gap: var(--blog-space-2, 8px); }
.blog-subscription-panel__retry-actions button { min-width: 44px; min-height: 44px; cursor: pointer; touch-action: manipulation; }
@media (max-width: 360px) { .blog-subscription-panel__actions, .blog-subscription-panel__retry-actions { display: grid; grid-template-columns: minmax(0, 1fr); } .blog-subscription-panel__actions > *, .blog-subscription-panel__retry-actions > * { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .blog-subscription-panel * { scroll-behavior: auto; } }
@media (hover: hover) { .blog-subscription-panel :is(button:not(:disabled), a):hover { text-decoration: underline; } }
@media print { .blog-subscription-panel { display: none !important; } }
</style>
