<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import {
  captureParagraphSelection, copyParagraphPath, deleteParagraphNote, paragraphForNote,
  paragraphSharePath, rangeForNote, readParagraphNotes, saveParagraphNote,
  cancelParagraphNotesImport, commitParagraphNotesImport, NOTES_TRANSFER_BYTES,
  prepareParagraphNotesExport, previewParagraphNotesImport, PARAGRAPH_NOTES_KEY,
  findParagraphNoteRepairCandidates, cancelParagraphNoteRepairCandidates, previewParagraphNoteRepair,
  cancelParagraphNoteRepairPreview, commitParagraphNoteRepair,
  type ParagraphRepairCandidate, type ParagraphRepairPreview,
  type ParagraphImportPreview, type ParagraphImportRow, type ParagraphNotesExport, type ParagraphNote, type QuoteSelection,
} from '@/lib/blog-paragraph-notes'

const props = defineProps<{ slug: string; body?: HTMLElement; path: string }>()
const inputId = `paragraph-note-${useId()}`
const input = ref<HTMLTextAreaElement>()
const notes = ref<ParagraphNote[]>([])
const selected = ref<QuoteSelection | null>(null)
const paragraph = ref('')
const draft = ref('')
const notice = ref('')
const sessionOnly = ref(false)
const sharing = ref(false)
const manualPath = ref('')
const transferOpen = ref(false)
const transferScope = ref<'article' | 'all'>('article')
const importText = ref('')
const importingFile = ref(false)
const transferNotice = ref('')
const repairNoteId = ref('')
const repairCandidates = ref<readonly ParagraphRepairCandidate[]>([])
const repairPreview = ref<ParagraphRepairPreview | null>(null)
const repairNotice = ref('')
const importPreview = ref<ParagraphImportPreview | null>(null)
const exportPreview = ref<ParagraphNotesExport | null>(null)
let fileGeneration = 0
let exportUrl = ''
let generation = 0
let disposed = false
let shareController: AbortController | undefined
let detach = () => {}
const highlightName = 'blog-paragraph-quotes'
const highlighted = new Set<HTMLElement>()
type HighlightRegistry = { set: (name: string, value: unknown) => void; delete: (name: string) => void }
const highlights = (): HighlightRegistry | undefined => (globalThis as typeof globalThis & { CSS?: { highlights?: HighlightRegistry } }).CSS?.highlights
const HighlightClass = (globalThis as typeof globalThis & { Highlight?: new (...ranges: Range[]) => unknown }).Highlight
const sharePath = computed(() => paragraph.value ? paragraphSharePath(props.path, paragraph.value) : null)
const exportByteLabel = computed(() => exportPreview.value?.bytes.toLocaleString() ?? '')
const resultingStorageLabel = computed(() => importPreview.value?.storageChars.toLocaleString() ?? '')
const located = computed(() => notes.value.map(note => ({ note, found: Boolean(props.body && paragraphForNote(props.body, note)) })))

function clearHighlights(): void {
  highlights()?.delete(highlightName)
  for (const element of highlighted) element.classList.remove('has-local-quote')
  highlighted.clear()
}
function paint(): void {
  clearHighlights()
  if (!props.body) return
  const ranges: Range[] = []
  for (const note of notes.value) {
    const element = paragraphForNote(props.body, note)
    if (!element) continue
    // Paragraph edge remains a fallback in browsers without CSS Custom Highlights.
    element.classList.add('has-local-quote')
    highlighted.add(element)
    const range = rangeForNote(props.body, note)
    if (range) ranges.push(range)
  }
  if (HighlightClass && ranges.length) highlights()?.set(highlightName, new HighlightClass(...ranges))
}
function refresh(): void {
  const state = readParagraphNotes(props.slug)
  notes.value = state.notes
  sessionOnly.value = state.sessionOnly
  paint()
}
function clearRepair(): void {
  cancelParagraphNoteRepairCandidates(repairCandidates.value)
  if (repairPreview.value) cancelParagraphNoteRepairPreview(repairPreview.value)
  repairCandidates.value = []
  repairPreview.value = null
  repairNoteId.value = ''
  repairNotice.value = ''
}
function clearRepairPreview(): void {
  if (repairPreview.value) cancelParagraphNoteRepairPreview(repairPreview.value)
  repairPreview.value = null
  repairNotice.value = ''
}
function findRepair(note: ParagraphNote): void {
  clearRepair()
  if (!props.body || disposed || document.hidden) return
  const result = findParagraphNoteRepairCandidates(props.body, props.slug, note.id)
  repairNoteId.value = note.id
  if (!result.ok) {
    repairNotice.value = result.reason === 'already-located' ? '这条摘录当前已可定位。' : result.reason === 'missing' ? '摘录已不存在；没有修改本机记录。' : result.reason === 'capacity' ? '当前正文超过安全扫描范围；摘录保持不变。' : '无法安全搜索当前正文；摘录保持不变。'
    return
  }
  repairCandidates.value = result.candidates
  repairNotice.value = result.candidates.length
    ? `${result.candidates.length} 个完全相同的原文候选${result.truncated ? '（搜索已达安全上限，结果可能不完整）' : ''}。请按上下文手动选择；重复文本不会自动挑选。`
    : `当前文章正文中没有找到完全一致的原文${result.truncated ? '（搜索已达安全上限）' : ''}；摘录保持不变。`
}
function selectRepair(candidate: ParagraphRepairCandidate): void {
  if (disposed || document.hidden || !repairCandidates.value.includes(candidate) || !props.body) return
  clearRepairPreview()
  const result = previewParagraphNoteRepair(candidate, props.body)
  cancelParagraphNoteRepairCandidates(repairCandidates.value)
  if (!result.ok) {
    repairCandidates.value = []
    repairNotice.value = result.reason === 'stale' ? '正文或摘录已变化，旧候选已作废；请重新搜索。' : '候选已失效；摘录未更改。'
    return
  }
  repairCandidates.value = []
  repairPreview.value = result.preview
  repairNoteId.value = result.preview.noteId
  repairNotice.value = '只读确认预览：尚未修改摘录。确认时会再次检查原始摘录与本机存储。'
}
function cancelRepair(): void {
  clearRepair()
  repairNotice.value = '已取消原文定位修复；摘录保持不变。'
}
function confirmRepair(event: Event): void {
  const preview = repairPreview.value
  if (!event.isTrusted || !preview || disposed || document.hidden || !props.body || preview.slug !== props.slug) return
  const result = commitParagraphNoteRepair(preview, props.body)
  clearRepair()
  refresh()
  repairNotice.value = result.ok
    ? `已修复定位到段落 ${preview.paragraph}；摘录原文与附言未改动。${result.sessionOnly ? '本机存储受限，仅当前会话保留。' : '已保存到当前浏览器。'}`
    : result.reason === 'unavailable' ? '本机存储当前不可用；没有覆盖旧摘录，请重试。' : result.reason === 'capacity' ? '修复会超过本机容量限制；未移除或覆盖其他摘录。' : '本机摘录或文章正文已变化，旧预览作废且未覆盖；请重新搜索。'
}

function onSelection(): void {
  const selection = props.body?.ownerDocument.getSelection()
  if (!selection || selection.isCollapsed) return // keep captured quote while using its form
  selected.value = props.body ? captureParagraphSelection(props.body, selection) : null
  paragraph.value = selected.value?.paragraph ?? ''
  manualPath.value = ''
}
function onParagraph(event: Event): void {
  const target = event.target
  if (!(target instanceof Element) || target.closest('a,button,img,code,pre,.article-image,input,textarea')) return
  const element = target.closest<HTMLElement>('p[data-paragraph][id]')
  if (!element || !props.body?.contains(element)) return
  if (props.body.ownerDocument.getSelection()?.isCollapsed !== false) {
    selected.value = null
    paragraph.value = element.id
    manualPath.value = ''
  }
}
watch([() => props.slug, () => props.body], () => {
  generation++
  clearRepair()
  repairNotice.value = ''
  resetTransfer(true)
  shareController?.abort()
  shareController = undefined
  detach()
  clearHighlights()
  selected.value = null
  paragraph.value = ''
  draft.value = ''
  notice.value = ''
  manualPath.value = ''
  sharing.value = false
  refresh()
  const body = props.body
  if (!body) return
  const document = body.ownerDocument
  document.addEventListener('selectionchange', onSelection)
  body.addEventListener('click', onParagraph)
  detach = () => {
    document.removeEventListener('selectionchange', onSelection)
    body.removeEventListener('click', onParagraph)
  }
}, { immediate: true, flush: 'post' })
function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== PARAGRAPH_NOTES_KEY) return
  const hadRepair = Boolean(repairNoteId.value || repairCandidates.value.length || repairPreview.value)
  clearRepair()
  if (hadRepair) repairNotice.value = '本机摘录库已变化；旧原文候选与预览已作废。'
  resetTransfer(false)
  refresh()
  transferNotice.value = '浏览器摘录库已变化，请重新生成导入或导出预览。'
}
function onPageHide(): void {
  clearRepair()
  resetTransfer(true)
}
function onPageShow(): void {
  clearRepair()
  refresh()
}
function onVisibility(): void {
  if (document.hidden) { clearRepair(); resetTransfer(true) }
}
onMounted(() => {
  onSelection()
  window.addEventListener('storage', onStorage)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  document.addEventListener('visibilitychange', onVisibility)
})
onUnmounted(() => {
  disposed = true; generation++; shareController?.abort(); detach(); clearHighlights(); clearRepair(); resetTransfer(true)
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('pagehide', onPageHide)
  window.removeEventListener('pageshow', onPageShow)
  document.removeEventListener('visibilitychange', onVisibility)
})

function save(): void {
  const quote = selected.value
  if (!quote || !props.body || !paragraphForNote(props.body, quote)) {
    notice.value = '请先在本文一个段落内选择 1–600 字符的正文；原文变化后请重新选择。'
    return
  }
  if (!saveParagraphNote(props.slug, quote, draft.value)) {
    notice.value = '保存失败：笔记限 400 字符且不能有控制字符；每篇最多 20 条摘录，请先删除一条。'
    return
  }
  clearRepair()
  resetTransfer(false)
  refresh()
  draft.value = ''
  notice.value = sessionOnly.value ? '摘录已保留在本次会话；浏览器存储不可用。' : '摘录已保存到当前浏览器。'
}
async function remove(id: string): Promise<void> {
  const expected = generation
  if (!deleteParagraphNote(props.slug, id)) return
  clearRepair()
  resetTransfer(false)
  refresh()
  notice.value = '已删除这条本地摘录。'
  await nextTick()
  if (!disposed && expected === generation) input.value?.focus({ preventScroll: true })
}
async function share(): Promise<void> {
  const path = sharePath.value
  if (!path || sharing.value || disposed) return
  const expected = generation
  sharing.value = true
  manualPath.value = path
  const controller = new AbortController()
  shareController = controller
  const copied = await copyParagraphPath(path, controller.signal)
  if (disposed || generation !== expected) return
  shareController = undefined
  sharing.value = false
  notice.value = copied ? '段落相对链接已复制，包含当前查询条件。' : '自动复制失败，请选择下方链接手动复制。'
}
function clearImportPreview(): void {
  if (importPreview.value) cancelParagraphNotesImport(importPreview.value)
  importPreview.value = null
}
function releaseExport(): void {
  if (exportUrl) URL.revokeObjectURL(exportUrl)
  exportUrl = ''
  exportPreview.value = null
}
function resetTransfer(close: boolean): void {
  fileGeneration++
  importingFile.value = false
  clearImportPreview()
  releaseExport()
  importText.value = ''
  transferNotice.value = ''
  if (close) { transferOpen.value = false; transferScope.value = 'article' }
}
watch(importText, () => {
  fileGeneration++
  importingFile.value = false
  clearImportPreview()
}, { flush: 'sync' })
watch(transferScope, () => {
  fileGeneration++
  importingFile.value = false
  clearImportPreview()
  releaseExport()
  transferNotice.value = '范围已改变；旧文件读取和预览已作废，请重新选择或校验。'
}, { flush: 'sync' })
function toggleTransfer(): void {
  if (transferOpen.value) resetTransfer(true)
  else { resetTransfer(false); transferOpen.value = true }
}
function prepareExport(): void {
  if (!transferOpen.value || disposed || document.hidden) return
  releaseExport()
  exportPreview.value = prepareParagraphNotesExport(transferScope.value === 'article' ? props.slug : null)
  transferNotice.value = exportPreview.value ? '已准备明文备份预览；尚未发起下载。请妥善保管其中的摘录与附言。' : '此范围没有可导出的摘录，或备份超过限制。'
}
function downloadExport(): void {
  const backup = exportPreview.value
  if (!backup || !transferOpen.value || disposed || document.hidden) return
  let anchor: HTMLAnchorElement | undefined
  try {
    if (exportUrl) URL.revokeObjectURL(exportUrl)
    exportUrl = ''
    const blob = new Blob([backup.text], { type: 'application/json;charset=utf-8' })
    if (blob.size !== backup.bytes || blob.size > NOTES_TRANSFER_BYTES) throw new Error('Backup size changed')
    exportUrl = URL.createObjectURL(blob)
    anchor = document.createElement('a')
    anchor.href = exportUrl
    anchor.download = backup.filename
    document.body.appendChild(anchor)
    anchor.click()
    transferNotice.value = '已发起 JSON 下载请求；浏览器是否保存成功请自行确认。'
  } catch {
    if (exportUrl) URL.revokeObjectURL(exportUrl)
    exportUrl = ''
    transferNotice.value = '无法发起下载，请选择预览框中的 JSON 手动保存。'
  } finally { anchor?.remove() }
}
async function readImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // allow retrying the same file, including after a read error
  if (!file || !transferOpen.value || disposed || document.hidden) return
  clearImportPreview()
  fileGeneration++
  importText.value = ''
  const expected = ++fileGeneration
  const current = generation
  importingFile.value = false
  if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > NOTES_TRANSFER_BYTES) { transferNotice.value = '文件超过 400,000 字节或大小不可用，未读取也未导入。'; return }
  importingFile.value = true
  try {
    const bytes = await file.arrayBuffer()
    if (disposed || generation !== current || expected !== fileGeneration || document.hidden || !transferOpen.value) return
    if (bytes.byteLength > NOTES_TRANSFER_BYTES) throw new Error('File too large')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (text.length > NOTES_TRANSFER_BYTES || new TextEncoder().encode(text).length > NOTES_TRANSFER_BYTES) throw new Error('File too large')
    importingFile.value = false
    importText.value = text
    transferNotice.value = '文件已在本页读取；请校验预览，尚未写入摘录库。'
  } catch {
    if (!disposed && generation === current && expected === fileGeneration) transferNotice.value = '文件读取失败或内容超限，请重试或粘贴 JSON。'
  } finally {
    if (generation === current && expected === fileGeneration) importingFile.value = false
  }
}
function prepareImport(): void {
  clearImportPreview()
  if (!transferOpen.value || disposed || document.hidden || importingFile.value) return
  const result = previewParagraphNotesImport(importText.value, transferScope.value === 'article' ? props.slug : null)
  if (!result.ok) { transferNotice.value = result.error; return }
  importPreview.value = result.preview
  transferNotice.value = '校验完成：仅预览，不覆盖或删除现有摘录。请核对逐条结果后独立确认。'
}
function confirmImport(): void {
  const preview = importPreview.value
  if (!preview || !transferOpen.value || disposed || document.hidden || importingFile.value) return
  const result = commitParagraphNotesImport(preview)
  clearImportPreview()
  refresh()
  if (!result.ok) {
    transferNotice.value = '预览已失效或没有新增项；没有导入，请重新校验。'
    return
  }
  releaseExport()
  importText.value = ''
  transferNotice.value = `已新增 ${result.added} 条摘录，未覆盖或移除原有记录。${result.sessionOnly ? '存储受限，仅本次会话保留。' : '已写入当前浏览器。'}原文已改动的摘录不保证能定位。`
}
function dispositionLabel(value: ParagraphImportRow['disposition']): string {
  if (value === 'add') return '新增'
  if (value === 'duplicate') return '重复'
  if (value === 'conflict') return '冲突，跳过'
  return '超限，跳过'
}
function go(note: ParagraphNote): void {
  const target = props.body && paragraphForNote(props.body, note)
  if (!target) { notice.value = '原文已变化，无法准确定位；摘录仍保留。'; return }
  target.scrollIntoView({ block: 'center', behavior: 'instant' })
  target.focus({ preventScroll: true })
}
</script>

<template>
  <section class="paragraph-notes" :aria-labelledby="`${inputId}-title`">
    <h2 :id="`${inputId}-title`">段落分享与摘录笔记</h2>
    <p>在正文中点击段落可分享；选择同一段落内的 1–600 字符可保存高亮摘录，附言可留空。通用阅读感想仍可记在文末“我的阅读笔记”。代码、图片说明及跨段选择不支持摘录。</p>
    <p>摘录与附言以明文仅存当前浏览器，不上传、不同步；每篇最多 20 条，总计 120 条／40 篇／100,000 个存储字符，超限会移除较早文章的摘录。存储受限时仅本次会话保留。原文修改或相同段落顺序变化可能使链接或高亮失效；摘录原文仍可查看。失效时可尝试精确修复定位，重复原文需手动核对上下文；无法判断时保留原记录。</p>
    <p>工具收起时移除高亮；浏览器不支持文字高亮时以段落边线提示。</p>
    <p v-if="sessionOnly" role="status">浏览器存储受限；本次更改仅在当前浏览会话中保留。</p>
    <button type="button" :disabled="!sharePath || sharing" @click="share">{{ sharing ? '正在复制…' : '复制所选段落链接' }}</button>
    <button type="button" :aria-expanded="transferOpen" @click="toggleTransfer">{{ transferOpen ? '关闭摘录迁移工具' : '备份／导入本地摘录' }}</button>
    <section v-if="transferOpen" class="transfer" :aria-labelledby="`${inputId}-transfer-title`">
      <h3 :id="`${inputId}-transfer-title`">摘录 JSON 备份与迁移</h3>
      <p>备份含所选范围内的文章标识、原文摘录、定位信息和个人附言（明文）；文件不会上传或加密。请只在你控制的设备间传输并妥善保管。导入会逐条预览，仅新增非重复记录；冲突、容量不足和其他文章范围外的摘录会跳过，不覆盖或删除本机内容。每份备份最多 400,000 字节。</p>
      <fieldset>
        <legend>处理范围</legend>
        <label><input v-model="transferScope" :name="`${inputId}-scope`" type="radio" value="article" />仅本文（{{ props.slug }}）</label>
        <label><input v-model="transferScope" :name="`${inputId}-scope`" type="radio" value="all" />全部本机文章摘录</label>
      </fieldset>
      <div class="form-row">
        <button type="button" @click="prepareExport">生成导出预览</button>
        <button type="button" :disabled="!exportPreview" @click="downloadExport">发起 JSON 下载</button>
      </div>
      <div v-if="exportPreview" class="transfer-preview">
        <p>预览：{{ exportPreview.articles }} 篇、{{ exportPreview.notes }} 条、{{ exportByteLabel }} 字节；文件名 {{ exportPreview.filename }}。发起下载后仍需确认浏览器是否保存。</p>
        <label :for="`${inputId}-export`">可手动复制保存的 JSON 明文备份</label>
        <textarea :id="`${inputId}-export`" :value="exportPreview.text" rows="8" readonly spellcheck="false" @focus="($event.target as HTMLTextAreaElement).select()" />
      </div>
      <label :for="`${inputId}-file`">选择不超过 400,000 字节的版本化 JSON 备份</label>
      <input :id="`${inputId}-file`" type="file" accept=".json,application/json" :disabled="importingFile" @change="readImportFile" />
      <label :for="`${inputId}-import`">也可粘贴备份 JSON（读取后仍需校验预览）</label>
      <textarea :id="`${inputId}-import`" v-model="importText" rows="6" maxlength="400000" spellcheck="false" :disabled="importingFile" />
      <p v-if="importingFile" role="status">正在读取本机文件；不会上传。</p>
      <button type="button" :disabled="importingFile || !importText" @click="prepareImport">校验并预览导入</button>
      <div v-if="importPreview" class="transfer-preview" :aria-labelledby="`${inputId}-preview-title`">
        <h4 :id="`${inputId}-preview-title`">导入预览</h4>
        <p>新增 {{ importPreview.added }} 条；重复 {{ importPreview.duplicates }} 条；同 ID 冲突 {{ importPreview.conflicts }} 条；容量不足 {{ importPreview.capacity }} 条；范围外忽略 {{ importPreview.excluded }} 条。合并后约 {{ importPreview.resultingArticles }} 篇、{{ importPreview.resultingNotes }} 条、{{ resultingStorageLabel }} 个存储字符。{{ importPreview.sessionOnly ? '本机存储不可用，确认后也仅保留在当前会话。' : '确认前若本机库变化，预览作废。' }}</p>
        <div class="table-scroll" role="region" tabindex="0" aria-label="逐条导入判定，可横向滚动">
          <table>
            <caption>逐条导入判定</caption>
            <thead><tr><th scope="col">文章</th><th scope="col">摘录</th><th scope="col">结果</th><th scope="col">说明</th></tr></thead>
            <tbody><tr v-for="(row, index) in importPreview.rows" :key="`${row.slug}-${row.note.id}-${index}`">
              <th scope="row">{{ row.slug }}</th><td><blockquote>{{ row.note.quote }}</blockquote><p v-if="row.note.note">{{ row.note.note }}</p></td><td>{{ dispositionLabel(row.disposition) }}</td><td>{{ row.reason }}</td>
            </tr></tbody>
          </table>
        </div>
        <button type="button" :disabled="importPreview.added === 0" @click="confirmImport">确认新增 {{ importPreview.added }} 条（不覆盖）</button>
        <button type="button" @click="clearImportPreview">取消预览</button>
      </div>
      <p role="status" aria-live="polite">{{ transferNotice }}</p>
    </section>
    <p v-if="!paragraph">请点击正文段落或选择段内文字。</p>
    <label v-if="manualPath" class="manual-link">段落相对链接（可手动复制）<input :value="manualPath" readonly @focus="($event.target as HTMLInputElement).select()" /></label>
    <form @submit.prevent="save">
      <blockquote v-if="selected">{{ selected.quote }}</blockquote>
      <label :for="inputId">给选中文字加一句笔记（可留空，最多 400 字符）</label>
      <textarea :id="inputId" ref="input" v-model="draft" rows="2" maxlength="400" :disabled="!selected" />
      <button type="submit" :disabled="!selected">保存本地摘录</button>
    </form>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <section v-if="repairNoteId || repairCandidates.length || repairPreview" class="repair-panel" :aria-labelledby="`${inputId}-repair-title`">
      <h3 :id="`${inputId}-repair-title`">原文定位修复</h3>
      <p>只在本文正文按保存的原文逐字查找；不会模糊匹配或自动移动定位。重复文本需由你根据上下文选择。确认前仅预览，不更改摘录。候选搜索最多扫描 300,000 个字符和 2,000 个段落，最多列出 8 处。</p>
      <ol v-if="repairCandidates.length">
        <li v-for="candidate in repairCandidates" :key="candidate.key">
          <p><strong>段落 {{ candidate.paragraph }}，候选 {{ candidate.ordinal }}</strong></p>
          <blockquote>{{ candidate.context }}</blockquote>
          <button type="button" @click="selectRepair(candidate)">预览此处定位</button>
        </li>
      </ol>
      <div v-if="repairPreview" class="repair-preview">
        <p>确认将定位从 {{ repairPreview.oldParagraph }}（字符 {{ repairPreview.oldStart }}）改为 {{ repairPreview.paragraph }}（字符 {{ repairPreview.start }}）。仅更新段落锚点与 UTF-16 字符偏移；原摘录和附言保留。</p>
        <blockquote>{{ repairPreview.context }}</blockquote>
        <button type="button" @click="confirmRepair">确认修复定位</button>
        <button type="button" @click="cancelRepair">取消修复</button>
      </div>
    </section>
    <p v-if="repairNotice" class="repair-status" role="status" aria-live="polite">{{ repairNotice }}</p>
    <ul v-if="notes.length">
      <li v-for="{ note, found } in located" :key="note.id">
        <blockquote>{{ note.quote }}</blockquote>
        <p v-if="note.note" class="note-text">{{ note.note }}</p>
        <p v-if="!found">原文已变化，无法准确定位；摘录仍保留。</p>
        <button v-if="!found" type="button" :disabled="Boolean(repairNoteId && repairNoteId !== note.id)" @click="findRepair(note)">查找原文位置</button>
        <button v-if="repairNoteId === note.id" type="button" @click="cancelRepair">取消定位修复</button>
        <button v-if="found" type="button" @click="go(note)">定位摘录</button>
        <button type="button" :aria-label="`删除摘录：${note.quote.slice(0, 20)}`" @click="remove(note.id)">删除摘录</button>
      </li>
    </ul>
    <p v-else>本文还没有摘录。</p>
  </section>
</template>

<style scoped>
.paragraph-notes { margin-top: 18px; padding: 16px; border: 1px solid var(--blog-line); border-radius: 10px; color: var(--blog-ink); overflow-wrap: anywhere; }
h2 { font-size: 1rem; color: var(--blog-ink-strong); }
p { margin-block: 8px; font-size: .85rem; line-height: 1.6; color: var(--blog-ink-muted); }
button { min-height: 44px; margin: 4px 8px 4px 0; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); cursor: pointer; }
button:hover { background: var(--glass-hover); }
button:disabled,textarea:disabled { opacity: .6; cursor: default; }
button:focus-visible,textarea:focus-visible,input:focus-visible,.table-scroll:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 2px; }
label { display: block; margin-top: 12px; font-size: .85rem; }
textarea,input { display: block; width: 100%; margin-top: 8px; padding: 10px; border: 1px solid var(--blog-line); border-radius: 6px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; }
textarea { resize: vertical; }
.transfer { margin-block: 12px; padding: 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); }
.transfer h3,.transfer h4 { color: var(--blog-ink-strong); }
.transfer fieldset { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-block: 12px; border: 1px solid var(--blog-line); border-radius: 8px; }
.transfer fieldset label { display: inline-flex; align-items: center; gap: 6px; }
.transfer fieldset input { width: auto; margin: 0; }
.transfer-preview { margin-block: 12px; padding: 10px; border: 1px solid var(--blog-line); border-radius: 8px; }
.table-scroll { max-width: 100%; overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: .82rem; }
th,td { padding: 8px; border: 1px solid var(--blog-line); text-align: start; vertical-align: top; }
blockquote,.note-text { margin-block: 10px; white-space: pre-wrap; }
blockquote { padding-inline-start: 10px; border-inline-start: 2px solid var(--accent-soft); }
ul { list-style: none; padding: 0; }
li { border-top: 1px solid var(--blog-line); margin-top: 12px; padding-top: 8px; }
.repair-panel,.repair-preview { margin-block: 12px; padding: 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); }
.repair-panel h3 { color: var(--blog-ink-strong); }
.repair-panel ol { padding-inline-start: 24px; }
.repair-panel li { overflow-wrap: anywhere; }
</style>
