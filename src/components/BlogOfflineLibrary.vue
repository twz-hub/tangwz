<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import {
  BLOG_OFFLINE_STORAGE_COUNT, BLOG_OFFLINE_STORAGE_KEY, BLOG_OFFLINE_STORAGE_LIMIT, BLOG_OFFLINE_STORAGE_TTL,
  BLOG_OFFLINE_EXPIRY_DAYS, clearBlogOfflineArticles, forgetBlogOfflineCleanup,
  listBlogOfflineArticles, removeBlogOfflineArticle, retrieveBlogOfflineArticleWithInventory, undoBlogOfflineCleanup,
  saveBlogOfflineArticle, inspectBlogOfflineSave, planBlogOfflineRemoval, applyBlogOfflineRemoval,
  type BlogOfflineCleanupReceipt,
  BLOG_OFFLINE_CLEANUP_KEY, BLOG_OFFLINE_INTERVAL_DAYS, BLOG_OFFLINE_CLEANUP_PRESET_LIMIT, BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT,
  copyBlogOfflineCleanupPreset, previewBlogOfflineCleanupRule, confirmBlogOfflineCleanupRulePreview,
  readBlogOfflineCleanup, scheduleBlogOfflineCleanup,
  disableBlogOfflineCleanup, runDueBlogOfflineCleanup, previewBlogOfflineCleanup, filterBlogOfflineCleanupReports,
  encodeBlogOfflineCleanupReports, encodeBlogOfflineCleanupReportsCsv, summarizeBlogOfflineCleanupReports,
  type BlogOfflineCleanupSchedule, type BlogOfflineCleanupPreview, type BlogOfflineCleanupReport,
  type BlogOfflineEntry, type BlogOfflineExpiryPolicy, type BlogOfflineInventory, type BlogOfflineRemovalPlan,
} from '@/lib/blog-offline-storage'
import type { BlogOfflineArticle, BlogOfflinePackage } from '@/lib/blog-offline-package'

interface TransferRecord { article: BlogOfflineArticle; savedAt: number; expiresAt: number }
interface TransferBundle { format: 'tangwz-blog-offline-library'; version: 1; origin: string; exportedAt: number; entries: TransferRecord[] }
interface ImportPlan {
  baseRaw: string | null; outputRaw: string; additions: TransferRecord[]
  duplicates: number; skippedExpired: number; projectedCount: number; projectedBytes: number; fits: boolean
  confirm: () => void
}
const TRANSFER_FORMAT = 'tangwz-blog-offline-library' as const
const TRANSFER_VERSION = 1 as const
// The JSON header needs extra room. A single UTF-16 code unit can take three UTF-8 file bytes.
const TRANSFER_TEXT_LIMIT = BLOG_OFFLINE_STORAGE_LIMIT / 2 + 512
const TRANSFER_SIZE_LIMIT = TRANSFER_TEXT_LIMIT * 3
const props = defineProps<{ slug: string; title: string; content: string; author: string; createdAt: number }>()
const id = useId()
const inventory = shallowRef<BlogOfflineInventory | null>(null)
const entries = computed(() => inventory.value?.entries ?? [])
const notice = ref('')
const loaded = computed(() => inventory.value !== null)
const inspection = shallowRef<ReturnType<typeof inspectBlogOfflineSave> | null>(null)
const selected = ref<string[]>([])
const incoming = shallowRef<TransferRecord[]>([])
const checkedAt = ref(0)
const incomingSelected = ref<string[]>([])
const incomingFilename = ref('')
const importPlan = shallowRef<ImportPlan | null>(null)
const importReading = ref(false)
const fileInput = ref<HTMLInputElement>()
let importReadGeneration = 0
const inventoryView = ref<'all' | 'valid' | 'expired'>('all')
const visibleEntries = computed(() => entries.value.filter(entry => inventoryView.value === 'all'
  || (inventoryView.value === 'expired' ? entry.expired : !entry.expired)))
const minExpiredDays = ref<BlogOfflineExpiryPolicy['minExpiredDays']>(0)
const removalPlan = shallowRef<(BlogOfflineRemovalPlan & { confirm: () => Promise<void> }) | null>(null)
const lastCleanupReceipt = shallowRef<BlogOfflineCleanupReceipt | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | undefined
function forgetCleanupReceipt(): void {
  if (undoTimer !== undefined) clearTimeout(undoTimer)
  undoTimer = undefined
  forgetBlogOfflineCleanup(lastCleanupReceipt.value)
  lastCleanupReceipt.value = null
}
function rememberCleanupReceipt(receipt: BlogOfflineCleanupReceipt | null | undefined): void {
  forgetCleanupReceipt()
  if (!receipt) return
  lastCleanupReceipt.value = receipt
  try {
    undoTimer = setTimeout(() => {
      if (lastCleanupReceipt.value === receipt) {
        forgetCleanupReceipt()
        notice.value = '撤销期限已过，此次撤销不可再用。'
      }
    }, Math.max(0, receipt.undoUntil - Date.now()))
  } catch { undoTimer = undefined }
}
const removalElement = ref<HTMLElement>()
const expiryButton = ref<HTMLButtonElement>()
const selectionButton = ref<HTMLButtonElement>()
const currentArticle = () => ({ slug: props.slug, title: props.title, content_md: props.content, author: props.author, created_at: props.createdAt })
const size = (bytes: number) => `${bytes.toLocaleString('zh-CN')} B`
const entryBytes = (slug: string) => inventory.value?.details?.entryBytes.get(slug) ?? 0
const selectedBytes = computed(() => selected.value.reduce((total, slug) => total + entryBytes(slug), 0))
const policyLabel = (days: number) => days ? `过期满 ${days} 天` : '已过期（不限天数）'
function expiryAge(entry: BlogOfflineEntry): string {
  const at = inventory.value?.details?.checkedAt
  if (at === undefined) return ''
  const wholeDays = Math.floor(Math.abs(entry.expiresAt - at) / 86_400_000)
  return `${entry.expired ? '已过期' : '剩余'}${wholeDays ? ` ${wholeDays} 整天` : '不足 1 天'}`
}
function showInventory(next: BlogOfflineInventory): void {
  inventory.value = next
  checkedAt.value = next.details?.checkedAt ?? Date.now()
  selected.value = selected.value.filter(slug => next.entries.some(entry => entry.slug === slug))
}
function invalidatePlan(): void {
  if (removalPlan.value) notice.value = ''
  removalPlan.value = null
  invalidateImportPlan()
}
function chooseExpiry(days: BlogOfflineExpiryPolicy['minExpiredDays']): void {
  minExpiredDays.value = days
  invalidatePlan()
  confirmation.value = false
}
function selectVisible(): void {
  invalidatePlan()
  selected.value = [...new Set([...selected.value, ...visibleEntries.value.map(entry => entry.slug)])]
}
function clearSelection(): void { invalidatePlan(); selected.value = [] }
function deselectVisible(): void {
  invalidatePlan()
  const visibleSlugs = new Set(visibleEntries.value.map(entry => entry.slug))
  selected.value = selected.value.filter(slug => !visibleSlugs.has(slug))
}
function selectCopy(slug: string, checked: boolean): void {
  invalidatePlan()
  selected.value = checked ? [...new Set([...selected.value, slug])] : selected.value.filter(value => value !== slug)
}
function inspectSave(): void {
  if (disposed) return
  confirmation.value = false
  invalidatePlan()
  try {
    inspection.value = inspectBlogOfflineSave(window.localStorage, window.location.origin, currentArticle())
    showInventory(inspection.value.inventory)
    notice.value = '已仅用本机快照与当前页面内容比较；未联网，也未写入。'
  } catch (error) { inspection.value = null; failure(error) }
}
async function previewRemoval(expiry: boolean): Promise<void> {
  if (disposed || !loaded.value || (!expiry && !selected.value.length)) return
  invalidatePlan()
  inspection.value = null
  confirmation.value = false
  try {
    const scope = expiry ? { minExpiredDays: minExpiredDays.value, slugs: selected.value.length ? selected.value : null } : selected.value
    const plan: BlogOfflineRemovalPlan & { confirm: () => Promise<void> } = {
      ...planBlogOfflineRemoval(window.localStorage, window.location.origin, scope), confirm: () => confirmRemoval(plan),
    }
    showInventory(plan.inventory)
    if (!plan.targets.length) {
      notice.value = plan.policy
        ? `${plan.policy.slugs ? '所选副本' : '全库'}中没有需要清理的过期副本（${policyLabel(plan.policy.minExpiredDays)}），未删除。`
        : '所选副本已不存在，本机列表已刷新。'
      await nextTick()
      if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) refreshButton.value?.focus()
      return
    }
    removalPlan.value = plan
    notice.value = `请核对 ${plan.targets.length} 篇待移除副本，确认前不会删除。`
    await nextTick()
    if (!disposed && removalPlan.value === plan) removalElement.value?.focus()
  } catch (error) { invalidatePlan(); failure(error) }
}
async function cancelRemoval(): Promise<void> {
  const trigger = removalPlan.value?.policy ? expiryButton : selectionButton
  const currentReader = reader.value
  invalidatePlan()
  await nextTick()
  if (!disposed && !confirmation.value && !removalPlan.value && reader.value === currentReader) trigger.value?.focus()
}
async function confirmRemoval(plan: BlogOfflineRemovalPlan): Promise<void> {
  if (disposed || plan !== removalPlan.value || !plan.targets.length) return
  try {
    const result = applyBlogOfflineRemoval(window.localStorage, window.location.origin, plan)
    rememberCleanupReceipt(result.receipt)
    showInventory(result)
    selected.value = []
    inspection.value = null
    invalidatePlan()
    readerTrigger = null
    reader.value = null
    revoke()
    notice.value = plan.policy
      ? `${result.removedCount ? `已清理 ${result.removedCount} 篇过期副本` : '未清理任何副本'}。跳过 ${result.retainedCount} 篇已变化、不存在或不再符合条件的副本。`
      : `已移除 ${result.removedCount} 篇；${result.retainedCount} 篇已变化或不存在，未按旧预览删除。未选副本保持不变。`
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
watch([() => props.slug, () => props.title, () => props.content, () => props.author, () => props.createdAt], () => {
  inspection.value = null
  selected.value = []
  invalidatePlan()
  dismissImport()
  confirmation.value = false
  clearCleanupPresets('文章已更换，旧清理预设已清除。')
}, { flush: 'sync' })
const confirmation = ref(false)
const confirmationElement = ref<HTMLElement>()
const reader = shallowRef<BlogOfflinePackage | null>(null)
const readerTitle = ref('')
const readerElement = ref<HTMLElement>()
const closeReaderButton = ref<HTMLButtonElement>()
const refreshButton = ref<HTMLButtonElement>()
const clearButton = ref<HTMLButtonElement>()
let readerTrigger: HTMLButtonElement | null = null
let disposed = false
let downloadUrl = ''
let downloadTimer: ReturnType<typeof setTimeout> | undefined
const days = BLOG_OFFLINE_STORAGE_TTL / 86_400_000
const currentEntry = computed(() => entries.value.find(entry => entry.slug === props.slug))
const expiredCount = computed(() => entries.value.filter(entry => entry.expired).length)
const incomingRows = computed(() => incoming.value.map(record => ({
  ...record, state: record.expiresAt <= checkedAt.value ? 'expired'
    : entries.value.some(entry => entry.slug === record.article.slug) ? 'duplicate' : 'available',
})))
const date = (value: number) => new Date(value).toLocaleString()
const publishedDate = (value: number) => new Date(value).toLocaleDateString()

function invalidateImportPlan(): void { importPlan.value = null }
function dismissImport(): void {
  importReadGeneration++
  importReading.value = false
  incoming.value = []
  incomingSelected.value = []
  incomingFilename.value = ''
  invalidateImportPlan()
  if (fileInput.value) fileInput.value.value = ''
}
// Validate one immutable storage snapshot, including legacy entries, with the existing v1 reader.
function readOnlyStorage(raw: string | null) {
  const deny = (): never => { throw new Error('read only') }
  return { getItem: () => raw, setItem: deny, removeItem: deny }
}
function readValidatedLibrary() {
  const raw = window.localStorage.getItem(BLOG_OFFLINE_STORAGE_KEY)
  const inventory = listBlogOfflineArticles(readOnlyStorage(raw), window.location.origin)
  const records: TransferRecord[] = raw === null ? [] : JSON.parse(raw).entries
  inspection.value = null
  showInventory(inventory)
  return { raw, records }
}
function transferRecord({ article, savedAt, expiresAt }: TransferRecord): TransferRecord {
  const { slug, title, author, content_md, created_at } = article
  return { article: { slug, title, author, content_md, created_at }, savedAt, expiresAt }
}
function decodeTransferBundle(text: string): TransferRecord[] {
  if (text.length > TRANSFER_TEXT_LIMIT) throw new Error('size')
  const data = JSON.parse(text) as TransferBundle
  if (!data || data.format !== TRANSFER_FORMAT || data.version !== TRANSFER_VERSION
    || data.origin !== window.location.origin || !Number.isSafeInteger(data.exportedAt)
    || data.exportedAt < 0 || data.exportedAt > Date.now() || !Array.isArray(data.entries)
    || !data.entries.length || data.entries.length > BLOG_OFFLINE_STORAGE_COUNT) throw new Error('format')
  // Discard any unrecognized fields before persistence. Only the original Markdown enters the reader.
  const records = data.entries.map(transferRecord)
  const raw = JSON.stringify({ version: 1, origin: data.origin, entries: records })
  listBlogOfflineArticles(readOnlyStorage(raw), data.origin)
  for (const record of records) {
    if (record.savedAt > data.exportedAt) throw new Error('date')
    // A small Markdown source can expand beyond the separate rendered HTML limit.
    if (record.expiresAt > Date.now()) inspectBlogOfflineSave(readOnlyStorage(null), data.origin, record.article)
  }
  return records
}

function failure(error: unknown): void {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
  notice.value = code === 'full' ? '本机阅读库达到条数或估算容量上限；未删除现有未过期文章。请先移除条目，或使用独立 HTML 下载。'
    : code === 'quota' ? '浏览器实际存储配额不足，旧副本保持不变。请显式选择要移除的副本并预览清理，或下载独立 HTML；不会自动重试或驱逐有效副本。'
    : code === 'corrupt' ? '本机阅读库格式损坏或来源不符，未读取内容。可清空本机阅读库后重试；其他站点数据不会被清除。'
    : code === 'expired' ? '该副本已过期，不能打开。请从原文重新保存；也可移除旧副本。'
    : code === 'missing' ? '该副本已被移除，请刷新列表。'
    : code === 'article_too_large' || code === 'output_too_large' || code === 'invalid' || code === 'invalid_article' ? '文章信息无效或超过容量限制，未保存或打开不完整内容。'
    : '浏览器存储不可用或配额不足，操作未完成。已有数据不会主动删除；可重试或使用独立 HTML 下载。'
}
function refresh(): void {
  if (disposed) return
  if (schedule.value && !document.hidden && !scheduleIssue.value) {
    try {
      const now = Date.now()
      reportClock.value = now
      showSchedule(readBlogOfflineCleanup(window.localStorage, window.location.origin, now))
    }
    catch (error) { scheduleFailure(error) }
  }
  inspection.value = null
  selected.value = []
  const restoreFocus = (reader.value !== null && (readerElement.value?.contains(document.activeElement) ?? false))
    || (confirmation.value && (confirmationElement.value?.contains(document.activeElement) ?? false))
    || (removalPlan.value && (removalElement.value?.contains(document.activeElement) ?? false))
  invalidatePlan()
  readerTrigger = null
  reader.value = null
  revoke()
  confirmation.value = false
  if (restoreFocus) void nextTick(() => {
    if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) refreshButton.value?.focus()
  })
  try {
    showInventory(listBlogOfflineArticles(window.localStorage, window.location.origin))
    notice.value = ''
  } catch (error) {
    inventory.value = null
    checkedAt.value = Date.now()
    failure(error)
  }
}
function save(): void {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  const replacing = entries.value.some(entry => entry.slug === props.slug)
  try {
    showInventory(saveBlogOfflineArticle(window.localStorage, window.location.origin, currentArticle()))
    forgetCleanupReceipt()
    notice.value = replacing ? '已用当前文章内容更新本机快照，有效期已重新计算；以后仍需手动更新。' : '已保存当前文章的文字快照到本机阅读库；不会自动更新。'
  } catch (error) { failure(error) }
}
function revoke(): void {
  if (downloadTimer !== undefined) clearTimeout(downloadTimer)
  downloadTimer = undefined
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = ''
}
function triggerDownload(blob: Blob, filename: string): void {
  revoke()
  downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = filename
  link.hidden = true
  document.body.appendChild(link)
  try {
    link.click()
    downloadTimer = setTimeout(revoke, 60_000)
  } finally { link.remove() }
}
function exportCopies(scope: 'selected' | 'visible' | 'all'): void {
  if (disposed || !loaded.value) return
  // Freeze the requested slugs before the fresh read changes the list or selection.
  const slugs = scope === 'selected' ? selected.value : scope === 'visible' ? visibleEntries.value.map(entry => entry.slug) : null
  if (slugs && !slugs.length) return
  invalidatePlan()
  confirmation.value = false
  try {
    const { records: snapshots } = readValidatedLibrary()
    const requested = slugs ? snapshots.filter(record => slugs.includes(record.article.slug)) : snapshots
    const records = requested.filter(record => record.expiresAt > checkedAt.value).map(transferRecord)
    const expired = requested.length - records.length
    const missing = slugs ? slugs.length - requested.length : 0
    const summary = `跳过 ${expired + missing} 篇（过期 ${expired} 篇，已不存在 ${missing} 篇）。`
    if (!records.length) { notice.value = `可导出 0 篇，${summary}未生成文件。`; return }
    const bundle: TransferBundle = { format: TRANSFER_FORMAT, version: TRANSFER_VERSION,
      origin: window.location.origin, exportedAt: checkedAt.value, entries: records }
    const json = JSON.stringify(bundle)
    if (json.length > TRANSFER_TEXT_LIMIT) throw Object.assign(new Error(), { code: 'invalid' })
    const filename = `tangwz-offline-library-${new Date(bundle.exportedAt).toISOString().slice(0, 10)}.json`
    triggerDownload(new Blob([json], { type: 'application/json;charset=utf-8' }), filename)
    notice.value = `已请求下载 ${records.length} 篇快照的 JSON 文件，${summary}请查看浏览器下载列表。`
  } catch (error) { revoke(); failure(error) }
}
async function readImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || disposed) return
  const generation = ++importReadGeneration
  incoming.value = []
  incomingSelected.value = []
  incomingFilename.value = ''
  importReading.value = true
  confirmation.value = false
  invalidatePlan()
  try {
    if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > TRANSFER_SIZE_LIMIT) throw new Error('size')
    const text = await file.text()
    if (disposed || generation !== importReadGeneration) return
    const records = decodeTransferBundle(text)
    invalidatePlan()
    try { readValidatedLibrary() } catch (error) { failure(error); return }
    incoming.value = records
    incomingFilename.value = file.name
    selectImportable()
    notice.value = `已读取 ${records.length} 篇候选快照，默认选择 ${incomingSelected.value.length} 篇可新增副本。尚未写入。`
  } catch {
    if (!disposed && generation === importReadGeneration) notice.value = '文件无法读取、超限或格式、来源、有效期校验失败。未写入任何副本。'
  } finally {
    if (generation === importReadGeneration) importReading.value = false
  }
}
function toggleIncoming(slug: string, checked: boolean): void {
  invalidateImportPlan()
  if (!incomingRows.value.some(row => row.article.slug === slug && row.state === 'available')) return
  incomingSelected.value = checked ? [...new Set([...incomingSelected.value, slug])]
    : incomingSelected.value.filter(value => value !== slug)
}
function selectImportable(): void {
  invalidateImportPlan()
  checkedAt.value = Date.now()
  incomingSelected.value = incomingRows.value.filter(row => row.state === 'available').map(row => row.article.slug)
}
function clearImportSelection(): void { invalidateImportPlan(); incomingSelected.value = [] }
function previewImport(): void {
  if (disposed || !incomingSelected.value.length) return
  invalidatePlan()
  confirmation.value = false
  try {
    const { raw, records } = readValidatedLibrary()
    const rows = incomingRows.value
    const additions = rows.filter(row => row.state === 'available' && incomingSelected.value.includes(row.article.slug))
      .map(transferRecord)
    const merged = [...records, ...additions.map(record => ({ ...record, revision: crypto.getRandomValues(new Uint32Array(1))[0] }))]
    const outputRaw = JSON.stringify({ version: 1, origin: window.location.origin, entries: merged })
    const projectedBytes = outputRaw.length * 2
    const plan: ImportPlan = {
      baseRaw: raw, outputRaw, additions,
      duplicates: rows.filter(row => row.state === 'duplicate').length,
      skippedExpired: rows.filter(row => row.state === 'expired').length,
      projectedCount: merged.length, projectedBytes,
      fits: merged.length <= BLOG_OFFLINE_STORAGE_COUNT && projectedBytes <= BLOG_OFFLINE_STORAGE_LIMIT,
      confirm: () => confirmImport(plan),
    }
    importPlan.value = plan
    notice.value = plan.fits ? '请核对新增清单，确认前不会写入。'
      : '本次合并超过条数或估算容量上限，请减少选择后重新预览。'
  } catch (error) { failure(error) }
}
function confirmImport(plan: ImportPlan): void {
  if (disposed || plan !== importPlan.value || !plan.fits || !plan.additions.length) return
  try {
    const storage = window.localStorage
    const now = Date.now()
    if (plan.additions.some(record => record.expiresAt <= now || record.savedAt > now)
      || storage.getItem(BLOG_OFFLINE_STORAGE_KEY) !== plan.baseRaw) {
      refresh()
      selectImportable()
      notice.value = '本机阅读库或有效期已变化，未导入。请重新选择并预览。'
      return
    }
    storage.setItem(BLOG_OFFLINE_STORAGE_KEY, plan.outputRaw)
    forgetCleanupReceipt()
    dismissImport()
    refresh()
    if (loaded.value) notice.value = `已合并 ${plan.additions.length} 篇快照，保留原有效期和所有本机副本。`
  } catch (error) { failure(error) }
}
async function open(slug: string, event: Event): Promise<void> {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  reader.value = null
  try {
    // Read one fresh atomic snapshot so expiry, inventory, title and HTML agree.
    const result = retrieveBlogOfflineArticleWithInventory(window.localStorage, window.location.origin, slug)
    showInventory(result.inventory)
    if (result.error) { failure(Object.assign(new Error(), { code: result.error })); return }
    readerTrigger = event.currentTarget as HTMLButtonElement
    reader.value = result.article!
    readerTitle.value = result.article!.title
    notice.value = ''
    await nextTick()
    if (!disposed && reader.value && !confirmation.value && !removalPlan.value) closeReaderButton.value?.focus()
  } catch (error) { failure(error) }
}
async function closeReader(): Promise<void> {
  const trigger = readerTrigger
  readerTrigger = null
  reader.value = null
  await nextTick()
  if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) (trigger?.isConnected ? trigger : refreshButton.value)?.focus()
}
function download(slug: string): void {
  if (disposed) return
  inspection.value = null
  invalidatePlan()
  confirmation.value = false
  try {
    const result = retrieveBlogOfflineArticleWithInventory(window.localStorage, window.location.origin, slug)
    showInventory(result.inventory)
    if (result.error) { failure(Object.assign(new Error(), { code: result.error })); return }
    triggerDownload(new Blob([result.article!.html], { type: 'text/html;charset=utf-8' }), result.article!.filename)
    notice.value = '已向浏览器发起副本下载；保存结果请查看下载列表。'
  } catch (error) { revoke(); failure(error) }
}
async function remove(entry: BlogOfflineEntry): Promise<void> {
  if (disposed) return
  confirmation.value = false
  inspection.value = null
  invalidatePlan()
  try {
    const result = removeBlogOfflineArticle(window.localStorage, window.location.origin, entry)
    if (result.status === 'removed') forgetCleanupReceipt()
    showInventory(result)
    reader.value = null
    revoke()
    notice.value = result.status === 'updated' ? '该副本已更新，已保留新版。请核对刷新后的列表。'
      : result.status === 'missing' ? '该副本已不存在，本机列表已刷新。' : '已移除本机副本。'
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
function toggleClear(): void {
  invalidatePlan()
  confirmation.value = !confirmation.value
}
function dismissWithEscape(event: KeyboardEvent, action: () => Promise<void>): void | Promise<void> {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  event.stopPropagation()
  return action()
}
async function cancelClear(): Promise<void> {
  const currentReader = reader.value
  confirmation.value = false
  await nextTick()
  if (!disposed && !confirmation.value && !removalPlan.value && reader.value === currentReader) clearButton.value?.focus()
}
async function clear(): Promise<void> {
  if (disposed || !confirmation.value) return
  try {
    clearBlogOfflineArticles(window.localStorage)
    forgetCleanupReceipt()
    reader.value = null
    revoke()
    confirmation.value = false
    refresh()
    if (loaded.value) notice.value = '已清空本机阅读库；独立下载的文件不受影响。'
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) refreshButton.value?.focus()
  } catch (error) { failure(error) }
}
const schedule = shallowRef<BlogOfflineCleanupSchedule | null>(null)
const autoAge = ref<BlogOfflineCleanupSchedule['minExpiredDays']>(7)
const intervalDays = ref<BlogOfflineCleanupSchedule['intervalDays']>(1)
const cleanupPresets = shallowRef<ReturnType<typeof copyBlogOfflineCleanupPreset>[]>([])
const cleanupPresetName = ref('')
const cleanupPresetNotice = ref('')
const cleanupPresetPreview = shallowRef<{ preset: NonNullable<ReturnType<typeof copyBlogOfflineCleanupPreset>>; result: ReturnType<typeof previewBlogOfflineCleanupRule> } | null>(null)
const cleanupPresetDifferences = computed(() => {
  const preview = cleanupPresetPreview.value
  if (!preview) return []
  return [
    { label: '过期门槛', before: policyLabel(autoAge.value), after: policyLabel(preview.result.minExpiredDays),
      changed: autoAge.value !== preview.result.minExpiredDays },
    { label: '检查周期', before: `每 ${intervalDays.value} 天`, after: `每 ${preview.result.intervalDays} 天`,
      changed: intervalDays.value !== preview.result.intervalDays },
  ]
})
// Each visible confirmation belongs to its own preview; detached old buttons cannot apply a newer rule.
const cleanupPresetApply = computed(() => {
  const preview = cleanupPresetPreview.value
  return () => { if (preview) applyCleanupPresetDraft(preview) }
})
const scheduleIssue = ref('')
const scheduleNotice = ref('')
const localReport = shallowRef<BlogOfflineCleanupSchedule['last']>(null)
const lastReport = computed(() => localReport.value ?? schedule.value?.last)
const reportQuery = ref('')
const reportOutcome = ref<'all' | BlogOfflineCleanupReport['outcome']>('all')
const reportAge = ref<'all' | 0 | 3 | 7>('all')
const reportPeriod = ref<'all' | '7d' | '30d' | '90d'>('all')
const reportMinRemoved = ref<'all' | 0 | 1 | 3>('all')
const reportMinRetained = ref<'all' | 0 | 1 | 3>('all')
const reportClock = ref(Date.now())
const reportHistory = computed(() => {
  const stored = schedule.value?.reports ?? (schedule.value?.last ? [schedule.value.last] : [])
  const reports = localReport.value
    ? [localReport.value, ...stored.filter(row => row.at !== localReport.value!.at)] : stored
  return reports.slice(0, 6)
})
const visibleReports = computed(() => filterBlogOfflineCleanupReports(reportHistory.value, {
  query: reportQuery.value, outcome: reportOutcome.value, minExpiredDays: reportAge.value, period: reportPeriod.value,
  minRemoved: reportMinRemoved.value, minRetained: reportMinRetained.value,
}, reportClock.value))
const visibleReportSummary = computed(() => {
  try { return summarizeBlogOfflineCleanupReports(visibleReports.value, reportClock.value) } catch { return null }
})
const reportFormat = ref<'json' | 'csv'>('json')
const reportExport = computed(() => {
  try {
    return reportFormat.value === 'json'
      ? encodeBlogOfflineCleanupReports(visibleReports.value, reportClock.value)
      : encodeBlogOfflineCleanupReportsCsv(visibleReports.value, reportClock.value)
  } catch { return '' }
})
const reportExportHref = computed(() => reportFormat.value === 'json'
  ? `data:application/json;charset=utf-8,${encodeURIComponent(reportExport.value)}`
  : `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${reportExport.value}`)}`)
const reportFilename = computed(() => `tangwz-blog-cleanup-reports-${reportPeriod.value}-${reportOutcome.value}.${reportFormat.value}`)
function setReportFormat(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'json' || value === 'csv') reportFormat.value = value
}
const reportFilterCount = computed(() => Number(!!reportQuery.value.trim()) + Number(reportOutcome.value !== 'all') +
  Number(reportAge.value !== 'all') + Number(reportPeriod.value !== 'all') + Number(reportMinRemoved.value !== 'all') +
  Number(reportMinRetained.value !== 'all'))
const activeReportFilters = computed(() => [
  ...(reportQuery.value.trim() ? [{ key: 'query', label: `查找：${reportQuery.value.trim().slice(0, 32)}` }] : []),
  ...(reportOutcome.value !== 'all' ? [{ key: 'outcome', label: `状态：${reportOutcome.value === 'ok' ? '成功' : reportOutcome.value === 'failed' ? '失败' : '未知'}` }] : []),
  ...(reportAge.value !== 'all' ? [{ key: 'age', label: `到期门槛：${reportAge.value ? `过期满 ${reportAge.value} 天` : '不限过期天数'}` }] : []),
  ...(reportPeriod.value !== 'all' ? [{ key: 'period', label: `时间：近 ${Number(reportPeriod.value.slice(0, -1))} 天` }] : []),
  ...(reportMinRemoved.value !== 'all' ? [{ key: 'removed', label: `至少移除 ${reportMinRemoved.value} 篇` }] : []),
  ...(reportMinRetained.value !== 'all' ? [{ key: 'retained', label: `至少保留 ${reportMinRetained.value} 篇` }] : []),
])
function clearReportFilter(key: string): void {
  if (key === 'query') reportQuery.value = ''
  else if (key === 'outcome') reportOutcome.value = 'all'
  else if (key === 'age') reportAge.value = 'all'
  else if (key === 'period') reportPeriod.value = 'all'
  else if (key === 'removed') reportMinRemoved.value = 'all'
  else if (key === 'retained') reportMinRetained.value = 'all'
}
const schedulePreview = shallowRef<BlogOfflineCleanupPreview | null>(null)
const previewOpen = ref(false)
const reminderEnabled = ref(true)
const pendingAction = computed(() => !!(reader.value || confirmation.value || removalPlan.value || selected.value.length ||
  importReading.value || incoming.value.length || importPlan.value || inspection.value || cleanupPresetPreview.value))
const editingSchedule = computed(() => !!schedule.value && (autoAge.value !== schedule.value.minExpiredDays ||
  intervalDays.value !== schedule.value.intervalDays))
let cleanupTimer: ReturnType<typeof setTimeout> | undefined
function stopTimer(): void {
  if (cleanupTimer !== undefined) clearTimeout(cleanupTimer)
  cleanupTimer = undefined
}
function resetScheduleDraft(next: BlogOfflineCleanupSchedule | null): void {
  autoAge.value = next?.minExpiredDays ?? 7
  intervalDays.value = next?.intervalDays ?? 1
  clearCleanupPresetPreview()
}
function clearCleanupPresetPreview(message = ''): void {
  cleanupPresetPreview.value = null
  if (message) cleanupPresetNotice.value = message
}
function clearCleanupPresets(message = ''): void {
  cleanupPresets.value = []
  cleanupPresetName.value = ''
  clearCleanupPresetPreview()
  cleanupPresetNotice.value = message
}
function cleanupPresetToggle(event: Event): void {
  const details = event.currentTarget as HTMLDetailsElement
  if (!details.open) clearCleanupPresets()
}
function setCleanupPresetName(event: Event): void {
  const input = event.target as HTMLInputElement
  const name = [...input.value].slice(0, BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT).join('')
  if (name !== input.value) input.value = name
  cleanupPresetName.value = name
}
function cleanupPresetRule(): Pick<BlogOfflineCleanupSchedule, 'minExpiredDays' | 'intervalDays'> {
  return { minExpiredDays: autoAge.value, intervalDays: intervalDays.value }
}
function useCleanupPreset(preset: NonNullable<ReturnType<typeof copyBlogOfflineCleanupPreset>>): void {
  if (disposed || document.hidden || !loaded.value || scheduleIssue.value || !cleanupPresets.value.includes(preset)) return
  const checked = copyBlogOfflineCleanupPreset(preset)
  if (!checked) return
  try {
    const rule = { minExpiredDays: checked.minExpiredDays, intervalDays: checked.intervalDays }
    const result = previewBlogOfflineCleanupRule(window.localStorage, window.location.origin, rule, Date.now())
    cleanupPresetPreview.value = { preset: checked, result }
    cleanupPresetNotice.value = `已读取“${checked.name}”的规则并生成只读预览；计划未保存，也未清理。请检查后再填入编辑条件。`
  } catch (error) { clearCleanupPresetPreview('无法读取本机阅读库，未应用该规则。'); scheduleFailure(error) }
}
function applyCleanupPresetDraft(preview: NonNullable<typeof cleanupPresetPreview.value>): void {
  if (disposed || document.hidden || preview !== cleanupPresetPreview.value || !loaded.value || scheduleIssue.value) return
  if (!confirmBlogOfflineCleanupRulePreview(window.localStorage, preview.result, Date.now())) {
    clearCleanupPresetPreview('预览期间阅读库或时间已变化；规则未填入，请重新预览。')
    return
  }
  autoAge.value = preview.result.minExpiredDays
  intervalDays.value = preview.result.intervalDays
  clearCleanupPresetPreview('已填入编辑条件；仍需手动确认“保存计划更改”，此操作未保存或执行清理。')
}
function saveCleanupPreset(): void {
  if (disposed || !loaded.value || scheduleIssue.value) return
  const name = cleanupPresetName.value.trim().normalize('NFC')
  const candidate = copyBlogOfflineCleanupPreset({ name, ...cleanupPresetRule() })
  if (!candidate) { cleanupPresetNotice.value = '名称无效；最多保存四组简短规则，仅保留名称和两个条件。'; return }
  const current = cleanupPresets.value.filter((row): row is NonNullable<typeof row> => Boolean(row))
  const existing = current.findIndex(row => row.name.normalize('NFKC').toLowerCase() === name.normalize('NFKC').toLowerCase())
  if (existing < 0 && current.length >= BLOG_OFFLINE_CLEANUP_PRESET_LIMIT) {
    cleanupPresetNotice.value = `已达到 ${BLOG_OFFLINE_CLEANUP_PRESET_LIMIT} 组上限；请先移除一组。`
    return
  }
  if (existing >= 0) current[existing] = candidate
  else current.push(candidate)
  cleanupPresets.value = current
  cleanupPresetName.value = ''
  clearCleanupPresetPreview('规则已更新；保存预设只保留本面板内存，不会保存或运行清理计划。')
  cleanupPresetNotice.value = existing >= 0 ? '已替换同名预设（仅本面板内存）。' : '已保存规则预设（仅本面板内存）。'
  cleanupPresetNotice.value += ` 当前共 ${current.length} / ${BLOG_OFFLINE_CLEANUP_PRESET_LIMIT} 组。`
}
function removeCleanupPreset(preset: NonNullable<ReturnType<typeof copyBlogOfflineCleanupPreset>>): void {
  if (!cleanupPresets.value.includes(preset)) return
  cleanupPresets.value = cleanupPresets.value.filter(row => row !== preset)
  if (cleanupPresetPreview.value?.preset.name === preset.name) clearCleanupPresetPreview('所选预设已移除，旧预览已清除。')
  cleanupPresetNotice.value = `已移除“${preset.name}”预设；计划保持不变。`
}
function undoCleanup(): void {
  const receipt = lastCleanupReceipt.value
  if (!receipt || disposed) return
  if (Date.now() > receipt.undoUntil) {
    forgetCleanupReceipt()
    notice.value = '撤销期限已过，此次撤销不可再用。'
    return
  }
  try {
    const result = undoBlogOfflineCleanup(window.localStorage, window.location.origin, receipt)
    forgetCleanupReceipt()
    showInventory(result)
    notice.value = result.restoredCount
      ? `已撤销清理并恢复 ${result.restoredCount} 篇原快照；${result.skippedCount} 篇因同名副本已存在而保留新版。原有效期未重置。`
      : `未覆盖任何现有副本；${result.skippedCount} 篇同名副本保持不变。`
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
    if (code === 'expired') {
      forgetBlogOfflineCleanup(receipt)
      lastCleanupReceipt.value = null
      notice.value = '撤销期限已过，此次撤销不可再用。'
    } else if (code === 'full') notice.value = '恢复会超过本机阅读库条数或估算容量；未删除现有副本，撤销记录暂留至原期限。'
    else if (code === 'unavailable') notice.value = '本机副本在撤销期间发生变化，未覆盖新数据；请刷新后核对。'
    else notice.value = '本次面板撤销记录已失效，未改动本机阅读库。'
  }
}
function refreshSchedulePreview(): void {
  if (disposed || document.hidden || !schedule.value || scheduleIssue.value) {
    schedulePreview.value = null
    return
  }
  try {
    schedulePreview.value = previewOpen.value
      ? previewBlogOfflineCleanup(window.localStorage, window.location.origin, schedule.value, Date.now()) : null
  } catch (error) { scheduleFailure(error) }
}
function showSchedule(next: BlogOfflineCleanupSchedule | null): void {
  if (!next) stopTimer()
  if (JSON.stringify(next) === JSON.stringify(schedule.value)) {
    refreshSchedulePreview()
    return
  }
  // Edits and disabling must compare against the stored claim even if its report write failed.
  schedule.value = next
  resetScheduleDraft(next)
  localReport.value = null
  scheduleNotice.value = ''
  refreshSchedulePreview()
}
function scheduleFailure(error: unknown): void {
  stopTimer()
  scheduleIssue.value = error && typeof error === 'object' && 'code' in error && error.code === 'corrupt'
    ? '计划格式或来源无效，已暂停。请关闭并清除计划后重新设置。'
    : '计划读写失败，请检查浏览器存储与配额。本面板已暂停，其他页面仍可能按原计划运行。'
}
function checkSchedule(): void {
  stopTimer()
  if (disposed || document.hidden || scheduleIssue.value) return
  const now = Date.now()
  reportClock.value = now
  try {
    const storage = window.localStorage, origin = window.location.origin
    showSchedule(readBlogOfflineCleanup(storage, origin, now))
    refreshSchedulePreview()
    if (schedule.value && schedule.value.dueAt <= now) {
      if (pendingAction.value || editingSchedule.value) {
        if (reminderEnabled.value) scheduleNotice.value = '计划已到期，但本面板有进行中的阅读、导入、清理或确认；本次只提醒，未执行。'
      } else {
        const result = runDueBlogOfflineCleanup(storage, origin, now)
        showSchedule(result?.stored ?? readBlogOfflineCleanup(storage, origin, now))
        if (result?.inventory) showInventory(result.inventory)
        if (result?.receipt) {
          rememberCleanupReceipt(result.receipt)
          scheduleNotice.value = `自动清理执行：移除 ${result.receipt.removed.length} 篇、预览后保留 ${result.receipt.retained.length} 篇。`
        }
        if (result && !result.reportSaved) localReport.value = result.schedule.last
      }
    }
    if (!schedule.value) return
    const timer = setTimeout(() => {
      if (cleanupTimer === timer) checkSchedule()
    }, 60_000)
    cleanupTimer = timer
  } catch (error) { scheduleFailure(error) }
}
function saveSchedule(): void {
  if (disposed || document.hidden || scheduleIssue.value || !loaded.value || (schedule.value && !editingSchedule.value)) return
  try {
    const next = scheduleBlogOfflineCleanup(window.localStorage, window.location.origin, schedule.value,
      { minExpiredDays: autoAge.value, intervalDays: intervalDays.value }, Date.now())
    if (next) showSchedule(next)
    checkSchedule()
    if (!next) scheduleNotice.value = '其他页面已更改计划。请核对后重新设置。'
  } catch (error) { scheduleFailure(error) }
}
function disableSchedule(): void {
  if (disposed || document.hidden || (!schedule.value && !scheduleIssue.value)) return
  stopTimer()
  try {
    const disabled = disableBlogOfflineCleanup(window.localStorage, window.location.origin, schedule.value, Date.now())
    scheduleIssue.value = scheduleNotice.value = ''
    if (disabled) showSchedule(null)
    else {
      checkSchedule()
      scheduleNotice.value = '其他页面已更改计划。请核对后重新设置。'
    }
  } catch (error) { scheduleFailure(error) }
}
function reloadSchedule(): void {
  if (disposed || document.hidden) return
  resetScheduleDraft(schedule.value)
  scheduleIssue.value = scheduleNotice.value = ''
  checkSchedule()
}
async function storageChanged(event: StorageEvent): Promise<void> {
  if (disposed) return
  try { if (event.storageArea !== window.localStorage) return } catch (error) { scheduleFailure(error); return }
  if (event.key === null || event.key === BLOG_OFFLINE_STORAGE_KEY) {
    forgetCleanupReceipt()
    if (cleanupPresetPreview.value) clearCleanupPresetPreview('本机阅读库已变化，旧规则预览已失效。')
  }
  if (event.key === null || event.key === BLOG_OFFLINE_CLEANUP_KEY) reloadSchedule()
  if (event.key !== null && event.key !== BLOG_OFFLINE_STORAGE_KEY) return
  const restoreFocus = readerElement.value?.contains(document.activeElement) ?? false
  const trigger = readerTrigger
  readerTrigger = null
  reader.value = null
  revoke()
  refresh()
  if (restoreFocus) {
    await nextTick()
    if (!disposed && !reader.value && !confirmation.value && !removalPlan.value) (trigger?.isConnected ? trigger : refreshButton.value)?.focus()
  }
}
onMounted(() => {
  refresh()
  checkSchedule()
  document.addEventListener('visibilitychange', checkSchedule)
  window.addEventListener('storage', storageChanged)
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  disposed = true
  stopTimer()
  forgetCleanupReceipt()
  document.removeEventListener('visibilitychange', checkSchedule)
  importReadGeneration++
  reader.value = null
  revoke()
  window.removeEventListener('storage', storageChanged)
  window.removeEventListener('focus', refresh)
})
</script>

<template>
  <section class="blog-offline-library" :aria-labelledby="`${id}-heading`" :aria-describedby="`${id}-scope`">
    <h3 :id="`${id}-heading`">本机离线阅读库</h3>
    <p :id="`${id}-scope`">仅在点击保存或确认导入后存入当前浏览器、当前来源的文字快照，不上传、不自动缓存文章。最多 {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇，估算容量上限 {{ BLOG_OFFLINE_STORAGE_LIMIT / 1_000_000 }} MB，有效期 {{ days }} 天；保存时替换同篇并清理过期副本，不会自动挤掉未过期文章。</p>
    <p>容量按 UTF-16 估算。全库包含存储格式开销，单篇和所选合计只算各条紧凑 JSON（含元信息）。浏览器实际磁盘用量和可用配额未知，可能提前拒绝写入或清理数据。请另存备份。</p>
    <p>阅读和 HTML 下载保留正文与样式，省略图片、链接仅留文字。副本只代表保存时的版本。过期条目仍列出但不能打开。自动清理默认关闭。最近一次清理后可在当前面板内撤销 10 分钟；关面板或改动阅读库会结束撤销机会。断网后可能无法进入此面板，请提前下载 HTML。</p>
    <p v-if="currentEntry">当前文章已有本机副本（{{ currentEntry.expired ? '已过期' : '仍在有效期内' }}）。更新会用当前页面内容替换旧快照，并从现在重新计算有效期。</p>
    <p v-if="inventory">已存 {{ entries.length }} / {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇 · 全库估算 {{ size(inventory.estimatedBytes) }} / {{ size(BLOG_OFFLINE_STORAGE_LIMIT) }} · 额度内剩余 {{ size(BLOG_OFFLINE_STORAGE_LIMIT - inventory.estimatedBytes) }}</p>
    <p v-if="loaded">有效期内 {{ entries.length - expiredCount }} 篇 · 已过期 {{ expiredCount }} 篇（以刷新列表时为准）</p>
    <div class="library-actions">
      <button type="button" @click="save">{{ currentEntry ? '更新本机文章副本' : '保存当前文章到本机' }}</button>
      <button ref="refreshButton" type="button" @click="refresh">刷新本机列表</button>
      <button type="button" @click="inspectSave">比较当前内容与保存容量</button>
      <button ref="clearButton" type="button" :aria-expanded="confirmation" :aria-controls="confirmation ? `${id}-clear` : undefined" @click="toggleClear">清空本机阅读库</button>
    </div>
    <div v-if="confirmation" ref="confirmationElement" :id="`${id}-clear`" class="library-actions" role="group" aria-label="确认清空本机阅读库" @keydown="dismissWithEscape($event, cancelClear)">
      <p>仅删除此阅读库的全部副本，无法撤销；不会删除其他站点设置或已下载文件。</p>
      <button type="button" @click="clear">确认清空全部副本</button>
      <button type="button" @click="cancelClear">取消清空</button>
    </div>
    <section v-if="inspection" aria-label="本机保存检查">
      <p>{{ inspection.comparison === 'missing' ? '尚无当前文章副本' : inspection.comparison === 'same' ? '本机副本与当前页面内容一致' : '本机副本与当前页面内容不同，可手动更新' }}。只比较已加载的正文与元信息，不代表已核实线上最新版本。</p>
      <p>保存后预计 {{ inspection.projectedCount }} / {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇，UTF-16 估算至多 {{ size(inspection.projectedBytes) }} / {{ size(BLOG_OFFLINE_STORAGE_LIMIT) }}。{{ inspection.fits ? '符合阅读库上限，但浏览器仍可能拒绝写入' : '超过阅读库上限，请先手动清理或下载独立 HTML' }}。</p>
      <p>三天内到期 {{ inspection.expiringSoon }} 篇，已过期条目估算 {{ size(inspection.expiredBytes) }}。仅按本次检查时间计算，不自动更新或清理。</p>
    </section>
    <p v-if="loaded && !entries.length">本机阅读库为空。</p>
    <div v-if="loaded" class="library-actions" role="group" aria-label="按有效期浏览本机副本">
      <button v-for="choice in (['all', 'valid', 'expired'] as const)" :key="choice" type="button" :aria-pressed="inventoryView === choice" @click="inventoryView = choice">{{ choice === 'all' ? '全部副本' : choice === 'valid' ? '有效副本' : '过期副本' }}</button>
    </div>
    <div v-if="loaded" class="library-actions">
      <button type="button" :disabled="!visibleEntries.length" @click="selectVisible">选择当前显示副本</button>
      <button type="button" :disabled="!visibleEntries.some(entry => selected.includes(entry.slug))" @click="deselectVisible">取消选择当前显示副本</button>
      <button type="button" :disabled="!selected.length" @click="clearSelection">清除全部清理选择</button>
    </div>
    <p v-if="loaded" role="status">当前显示 {{ visibleEntries.length }} / {{ entries.length }} 篇。筛选依据最近读取的有效期，不自动刷新。跨筛选已选 {{ selected.length }} 篇，UTF-16 估算 {{ size(selectedBytes) }}。</p>
    <section class="library-cleanup" :aria-labelledby="`${id}-cleanup-title`">
      <h4 :id="`${id}-cleanup-title`">手动清理</h4>
      <p :id="`${id}-cleanup`">过期清理范围为{{ selected.length ? `所选 ${selected.length} 篇（含筛选外）` : '全库（未勾选副本）' }}。每满 24 小时算一天，先预览再确认。</p>
      <div class="library-actions" role="group" aria-label="过期清理条件">
        <button v-for="age in BLOG_OFFLINE_EXPIRY_DAYS" :key="age" type="button" :disabled="!loaded" :aria-pressed="age === minExpiredDays" @click="chooseExpiry(age)">{{ policyLabel(age) }}</button>
      </div>
      <div class="library-actions">
        <button ref="expiryButton" type="button" :disabled="!loaded" :aria-describedby="`${id}-cleanup`" :aria-expanded="!!removalPlan?.policy" :aria-controls="removalPlan?.policy ? `${id}-preview` : undefined" @click="previewRemoval(true)">清理过期副本</button>
        <button ref="selectionButton" type="button" :disabled="!loaded || !selected.length" :aria-expanded="!!removalPlan && !removalPlan.policy" :aria-controls="removalPlan && !removalPlan.policy ? `${id}-preview` : undefined" @click="previewRemoval(false)">预览移除所选副本（{{ selected.length }}）</button>
      </div>
      <section v-if="removalPlan" ref="removalElement" :id="`${id}-preview`" class="library-preview" tabindex="-1"
        :aria-label="removalPlan.policy ? '过期副本清理预览' : '所选副本移除预览'" :aria-describedby="`${id}-projection`" @keydown="dismissWithEscape($event, cancelRemoval)">
        <p :id="`${id}-projection`">
          <strong v-if="removalPlan.policy">{{ removalPlan.policy.slugs ? '所选副本' : '全库' }} · {{ policyLabel(removalPlan.policy.minExpiredDays) }}</strong>
          <strong v-else>所选副本 · 不限有效期</strong>
          仅移除以下 {{ removalPlan.targets.length }} 篇，按 UTF-16 估算，预计{{ removalPlan.estimatedFreedBytes >= 0 ? '释放' : '增加' }} {{ size(Math.abs(removalPlan.estimatedFreedBytes)) }}，清理后全库 {{ size(removalPlan.projectedBytes) }}。
        </p>
        <ul><li v-for="target in removalPlan.targets" :key="target.slug">《{{ target.title }}》（{{ target.slug }}） · {{ size(target.snapshot.length * 2) }} · {{ date(target.expiresAt) }} 到期</li></ul>
        <p>确认时重新读取并保留已变化副本，不处理清单外副本或已下载文件。清理结果会在本面板给出报告，并可在 10 分钟内尝试撤销。</p>
        <div class="library-actions">
          <button type="button" v-bind="{ onClick: removalPlan.confirm }">{{ removalPlan.policy ? '确认清理过期副本' : '确认移除所选副本' }}</button>
          <button type="button" @click="cancelRemoval">{{ removalPlan.policy ? '取消过期清理' : '取消所选清理' }}</button>
        </div>
      </section>
    </section>
    <p role="status" aria-live="polite">{{ notice }}</p>
    <section v-if="lastCleanupReceipt" class="library-preview" aria-label="最近一次清理报告与撤销">
      <h4>本面板清理报告</h4>
      <p>清理时间 {{ date(lastCleanupReceipt.at) }} · 保留原有效期、收藏无关。预计释放 {{ size(lastCleanupReceipt.estimatedFreedBytes) }}（UTF-16 估算，不代表真实磁盘释放）。</p>
      <p>已移除 {{ lastCleanupReceipt.removed.length }} 篇{{ lastCleanupReceipt.removed.length ? '：' : '。' }}{{ lastCleanupReceipt.removed.map(row => `《${row.title}》（${row.slug}）`).join('、') }}</p>
      <p v-if="lastCleanupReceipt.retained.length">预览目标变化或缺失、因此保留 {{ lastCleanupReceipt.retained.length }} 篇：{{ lastCleanupReceipt.retained.map(row => `《${row.title}》（${row.slug}）`).join('、') }}</p>
      <p>仅此页面实例内存保留，最多 10 分钟；离开面板、重新清理或改动阅读库会失效。过期副本可恢复但仍是过期状态。不同标签页不共享撤销记录。</p>
      <button type="button" :disabled="!lastCleanupReceipt.removed.length" @click="undoCleanup">撤销此批清理（至 {{ date(lastCleanupReceipt.undoUntil) }}）</button>
    </section>
    <section class="library-cleanup" :aria-labelledby="`${id}-auto-title`">
      <h4 :id="`${id}-auto-title`">自动清理过期副本</h4>
      <p :id="`${id}-auto-scope`">开启后按计划删除全库中符合条件的副本，忽略筛选和勾选，无需再次确认；实际移除后仅本面板可在 10 分钟内尝试撤销。保存或更改计划后满一个周期才首次执行。保存文章时仍会清理所有过期副本。</p>
      <p>仅在打开阅读库、页面恢复可见和可见期间每分钟检查。错过多个周期只补跑一次。关闭面板或切到后台即暂停，不联网。计划报告只保留最近 6 条、90 天内的状态和汇总数量，不保存文章正文、标题或撤销票据。</p>
      <p>规则预设只存在当前面板内存，不是持久备份；关闭面板、切换文章或离页后会清空。预设预览不保存计划，也不执行删除。</p>
      <p role="status">
        <template v-if="scheduleIssue">{{ scheduleIssue }}</template>
        <template v-else-if="schedule">已开启 · {{ policyLabel(schedule.minExpiredDays) }} · 每 {{ schedule.intervalDays }} 天 · 下次计划时间 {{ date(schedule.dueAt) }}。{{ pendingAction || editingSchedule ? '本面板正阅读、勾选、比较、导入、等待确认或编辑计划，暂缓执行。' : '' }}</template>
        <template v-else>自动清理已关闭。</template>
        {{ scheduleNotice }}
      </p>
      <details v-if="schedule" class="library-preview" @toggle="previewOpen = ($event.currentTarget as HTMLDetailsElement).open; refreshSchedulePreview()">
        <summary>计划预览与提醒</summary>
        <template v-if="schedulePreview">
          <h5>只读计划预览</h5>
          <p>按当前计划将在 {{ policyLabel(schedulePreview.minExpiredDays) }} 时检查全库；目前预计符合条件 {{ schedulePreview.eligibleCount }} 篇，约 {{ size(schedulePreview.eligibleBytes) }}。全库 {{ schedulePreview.totalCount }} 篇。此预览只读，不会提前删除或延长有效期。</p>
          <p role="status">{{ schedulePreview.paused ? `尚未到期，下一次检查为 ${date(schedulePreview.dueAt)}。` : '已到期；页面可见且没有进行中的操作时才会执行一次。' }}{{ reminderEnabled ? ' 本面板会在可见期间按分钟提醒。' : ' 定时提醒已关闭，仅手动重新读取计划。' }}</p>
          <label class="library-selection"><input type="checkbox" :checked="reminderEnabled" @change="reminderEnabled = ($event.target as HTMLInputElement).checked" />在本面板可见期间显示到期提醒</label>
        </template>
      </details>
      <p v-if="schedule" role="status">
        <template v-if="lastReport">上次执行 {{ date(lastReport.at) }} · {{ policyLabel(lastReport.minExpiredDays) }} ·
          <template v-if="lastReport.outcome === 'ok'">清理 {{ lastReport.removedCount }} 篇，跳过 {{ lastReport.retainedCount }} 篇已变化或不再符合条件的副本。</template>
          <template v-else-if="lastReport.outcome === 'failed'">执行失败，未能确认清理数量。请刷新列表，检查阅读库和存储权限。</template>
          <template v-else>尚无完整报告，清理数量未知。</template>
          <template v-if="localReport">最近一次报告未能保存，仅本面板可见。</template>
        </template>
        <template v-else>尚未执行。</template>
      </p>
      <details v-if="schedule && reportHistory.length" class="library-preview report-history">
        <summary>计划清理执行报告（{{ reportHistory.length }} / 6）</summary>
        <p>仅保存最近有限的成功、失败或未知执行元数据；不含文章名称、标识、正文或清理撤销票据。完整报告未写入时，当前面板以显著提示补入本次真实结果；重新打开后仍以已存“未知”为准。搜索只在保留的六条报告中进行。</p>
        <div class="library-actions report-filters" role="group" aria-label="搜索和筛选清理报告">
          <label>查找报告<input :value="reportQuery" @input="reportQuery = ($event.target as HTMLInputElement).value" type="search" maxlength="80" placeholder="日期、状态、门槛或数量" /></label>
          <label>执行状态<select :value="reportOutcome" aria-label="清理报告状态" @change="reportOutcome = ($event.target as HTMLSelectElement).value as BlogOfflineCleanupReport['outcome'] | 'all'"><option value="all">全部状态</option><option value="ok">成功</option><option value="failed">失败</option><option value="unknown">结果未知</option></select></label>
          <label>到期门槛<select :value="reportAge" @change="reportAge = (($event.target as HTMLSelectElement).value === 'all' ? 'all' : Number(($event.target as HTMLSelectElement).value)) as typeof reportAge"><option value="all">全部门槛</option><option value="0">不限过期天数</option><option value="3">过期满 3 天</option><option value="7">过期满 7 天</option></select></label>
          <label>时间范围<select :value="reportPeriod" aria-label="清理报告时间范围" @change="reportPeriod = ($event.target as HTMLSelectElement).value as typeof reportPeriod"><option value="all">不限时间</option><option value="7d">近 7 天</option><option value="30d">近 30 天</option><option value="90d">近 90 天</option></select></label>
          <label>至少移除<select :value="reportMinRemoved" aria-label="清理报告最少移除数" @change="reportMinRemoved = (($event.target as HTMLSelectElement).value === 'all' ? 'all' : Number(($event.target as HTMLSelectElement).value)) as typeof reportMinRemoved"><option value="all">不限</option><option value="0">含 0 篇</option><option value="1">至少 1 篇</option><option value="3">至少 3 篇</option></select></label>
          <label>至少保留<select :value="reportMinRetained" aria-label="清理报告最少保留数" @change="reportMinRetained = (($event.target as HTMLSelectElement).value === 'all' ? 'all' : Number(($event.target as HTMLSelectElement).value)) as typeof reportMinRetained"><option value="all">不限</option><option value="0">含 0 篇</option><option value="1">至少 1 篇</option><option value="3">至少 3 篇</option></select></label>
          <button type="button" :disabled="!reportFilterCount" @click="reportQuery = ''; reportOutcome = 'all'; reportAge = 'all'; reportPeriod = 'all'; reportMinRemoved = 'all'; reportMinRetained = 'all'">清除报告筛选</button>
        </div>
        <div v-if="activeReportFilters.length" class="report-active-filters" role="group" aria-label="当前生效的清理报告筛选">
          <span>当前筛选：</span>
          <button v-for="filter in activeReportFilters" :key="filter.key" type="button" :aria-label="`移除${filter.label}`" @click="clearReportFilter(filter.key)">移除 {{ filter.label }}</button>
        </div>
        <p v-else>未启用报告筛选。</p>
        <p role="status">匹配 {{ visibleReports.length }} / {{ reportHistory.length }} 条。搜索仅检查报告日期、结果类别、清理门槛和数量，不读取阅读库内容。</p>
        <p v-if="visibleReportSummary">当前筛选摘要：成功 {{ visibleReportSummary.ok }} / {{ visibleReportSummary.total }} 次<template v-if="visibleReportSummary.successRatePermille !== null">（含失败／未知共 {{ visibleReportSummary.total }} 次的成功比例 {{ (visibleReportSummary.successRatePermille / 10).toFixed(1) }}%）</template>、失败 {{ visibleReportSummary.failed }} 次、结果未知 {{ visibleReportSummary.unknown }} 次；成功中零移除 {{ visibleReportSummary.zeroRemovalSuccesses }} 次、实际移除 {{ visibleReportSummary.positiveRemovalSuccesses }} 次。仅成功记录计入确认数量：移除 {{ visibleReportSummary.confirmedRemoved }} 篇、保留 {{ visibleReportSummary.confirmedRetained }} 篇；平均每次成功移除 {{ visibleReportSummary.averageConfirmedRemoved ?? '无成功样本' }} 篇，单次最多移除 {{ visibleReportSummary.maxConfirmedRemoved }} 篇／保留 {{ visibleReportSummary.maxConfirmedRetained }} 篇。失败和未知不推测为零次删除。<template v-if="visibleReportSummary.outcomesByThreshold.length">各门槛结果分布：{{ visibleReportSummary.outcomesByThreshold.map(row => `${row.minExpiredDays} 天（成功 ${row.ok}、失败 ${row.failed}、未知 ${row.unknown}）`).join('；') }}。</template></p>
        <div class="library-actions report-export">
          <label>导出格式<select :value="reportFormat" aria-label="清理报告导出格式" @change="setReportFormat"><option value="json">JSON（结构化数据）</option><option value="csv">CSV（表格软件）</option></select></label>
          <a v-if="visibleReports.length && reportExport" :href="reportExportHref" :download="reportFilename">下载当前筛选的执行报告 {{ reportFormat.toUpperCase() }}</a>
        </div>
        <ol v-if="visibleReports.length" aria-label="匹配的计划清理执行报告">
          <li v-for="(report, index) in visibleReports" :key="`${report.at}-${index}`">
            <strong>{{ date(report.at) }} · {{ policyLabel(report.minExpiredDays) }}</strong>
            <template v-if="report.outcome === 'ok'"> · 成功，移除 {{ report.removedCount }} 篇、保留 {{ report.retainedCount }} 篇。</template>
            <template v-else-if="report.outcome === 'failed'"> · 失败，没有可信的清理结果数量。</template>
            <template v-else> · 结果未知，持久化记录不完整，删除数量不能推断。</template>
            <span v-if="localReport?.at === report.at"> · 实际结果仅本面板可见</span>
          </li>
        </ol>
        <p v-else>没有符合条件的计划执行报告。</p>
      </details>
      <details class="library-preview cleanup-presets" @toggle="cleanupPresetToggle">
        <summary>本机清理规则预设（{{ cleanupPresets.length }} / {{ BLOG_OFFLINE_CLEANUP_PRESET_LIMIT }}）</summary>
        <p>最多 {{ BLOG_OFFLINE_CLEANUP_PRESET_LIMIT }} 组，只保留短名称、门槛和周期；整个预设集合仅在本阅读库面板存活期间保存在内存，不读取或写入 localStorage，不会跨文章或页面保留。</p>
        <div class="library-actions">
          <label>预设名称<input :value="cleanupPresetName" :maxlength="BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT * 2" autocomplete="off" placeholder="例如：周末检查"
            @input="setCleanupPresetName" /></label>
          <button type="button" :disabled="!loaded || !!scheduleIssue" @click="saveCleanupPreset">保存当前规则预设</button>
        </div>
        <p>先设置下方门槛与周期，再保存为预设。同名会替换当前面板里的规则，不改变现有清理计划。</p>
        <ul v-if="cleanupPresets.length" class="cleanup-preset-list">
          <li v-for="preset in cleanupPresets" :key="preset?.name">
            <template v-if="preset">{{ preset.name }} · {{ policyLabel(preset.minExpiredDays) }} · 每 {{ preset.intervalDays }} 天</template>
            <template v-else>无效规则已忽略</template>
            <div v-if="preset" class="library-actions">
              <button type="button" :disabled="!loaded || !!scheduleIssue" @click="useCleanupPreset(preset)">预览此规则</button>
              <button type="button" :aria-label="`移除清理预设：${preset.name}`" @click="removeCleanupPreset(preset)">移除预设</button>
            </div>
          </li>
        </ul>
        <p v-else>尚无规则预设；选择下方条件后可保存。预设不会自动应用。</p>
        <section v-if="cleanupPresetPreview" class="library-preview" aria-label="清理规则预设只读预览">
          <h5>{{ cleanupPresetPreview.preset.name }} · 只读预览</h5>
          <p>条件为 {{ policyLabel(cleanupPresetPreview.result.minExpiredDays) }}、每 {{ cleanupPresetPreview.result.intervalDays }} 天。当前阅读库 {{ cleanupPresetPreview.result.totalCount }} 篇，其中约 {{ cleanupPresetPreview.result.eligibleCount }} 篇符合条件，UTF-16 估算 {{ size(cleanupPresetPreview.result.eligibleBytes) }}。若以生成预览时刻另行保存，首次检查不早于 {{ date(cleanupPresetPreview.result.firstCheckAfterSaveAt) }}。</p>
          <p>此处仅检查并显示，不删除副本、不保存计划，也不填入下方编辑控件。有效期与实际浏览器存储配额仍以执行时为准。此预览待确认期间，本面板只提醒到期计划，不自动清理。</p>
          <ul aria-label="预设与当前编辑条件比较">
            <li v-for="difference in cleanupPresetDifferences" :key="difference.label">
              {{ difference.label }}：当前编辑 {{ difference.before }} → 预设 {{ difference.after }}（{{ difference.changed ? '填入后会更改' : '保持一致' }}）。
            </li>
          </ul>
          <p>比较仅针对下方尚未保存的编辑条件，不代表存储里的计划已改变；确认填入后仍须单独保存计划。</p>
          <div class="library-actions">
            <button type="button" @click="cleanupPresetApply">确认填入计划编辑条件</button>
            <button type="button" @click="clearCleanupPresetPreview('已取消规则预览。')">取消规则预览</button>
          </div>
        </section>
        <p v-if="cleanupPresetNotice" role="status">{{ cleanupPresetNotice }}</p>
      </details>
      <div class="library-actions" role="group" aria-label="自动清理条件">
        <button v-for="age in BLOG_OFFLINE_EXPIRY_DAYS" :key="age" type="button" :aria-pressed="age === autoAge" @click="autoAge = age">自动清理 · {{ policyLabel(age) }}</button>
      </div>
      <div class="library-actions" role="group" aria-label="自动清理周期">
        <button v-for="interval in BLOG_OFFLINE_INTERVAL_DAYS" :key="interval" type="button" :aria-pressed="interval === intervalDays" @click="intervalDays = interval">每 {{ interval }} 天</button>
      </div>
      <div class="library-actions">
        <button type="button" :aria-describedby="`${id}-auto-scope`" :disabled="!loaded || !!scheduleIssue || (!!schedule && !editingSchedule)" @click="saveSchedule">{{ schedule ? '保存计划更改' : '开启自动清理' }}</button>
        <button type="button" :disabled="!schedule && !scheduleIssue" @click="disableSchedule">关闭自动清理并清除计划和报告</button>
        <button v-if="scheduleIssue || editingSchedule" type="button" @click="reloadSchedule">重新读取计划</button>
      </div>
    </section>
    <p v-if="entries.length && !visibleEntries.length">当前筛选下没有副本。可切换到“全部副本”。</p>
    <ul v-if="visibleEntries.length" class="library-list">
      <li v-for="entry in visibleEntries" :key="entry.slug">
        <label class="library-selection"><input type="checkbox" :checked="selected.includes(entry.slug)" :aria-label="`选择清理副本：${entry.title}`" @change="selectCopy(entry.slug, ($event.target as HTMLInputElement).checked)" /> 选择清理</label>
        <strong>{{ entry.title }}</strong> · UTF-16 估算 {{ size(entryBytes(entry.slug)) }}
        <p>作者：{{ entry.author || '未署名' }} · 发布：<time :datetime="new Date(entry.createdAt).toISOString()">{{ publishedDate(entry.createdAt) }}</time></p>
        <p>保存：<time :datetime="new Date(entry.savedAt).toISOString()">{{ date(entry.savedAt) }}</time></p>
        <p>到期时间 <time :datetime="new Date(entry.expiresAt).toISOString()">{{ date(entry.expiresAt) }}</time> · {{ expiryAge(entry) }}（按最近读取时间）</p>
        <div class="library-actions">
          <button type="button" :disabled="entry.expired" :aria-label="`阅读本机副本：${entry.title}`" @click="open(entry.slug, $event)">阅读副本</button>
          <button type="button" :disabled="entry.expired" :aria-label="`下载本机副本：${entry.title}`" @click="download(entry.slug)">下载副本 HTML</button>
          <button type="button" :aria-label="`移除本机副本：${entry.title}`" @click="remove(entry)">移除副本</button>
        </div>
      </li>
    </ul>
    <section class="library-transfer" :aria-labelledby="`${id}-transfer-title`" :aria-describedby="`${id}-transfer-scope`">
      <h4 :id="`${id}-transfer-title`">批量迁移本机快照</h4>
      <p :id="`${id}-transfer-scope`">只导出有效副本。JSON 包含原始 Markdown、链接和内嵌图片数据，未加密，请妥善保管。仅导入可信的本站同来源 v1 文件（最多 {{ TRANSFER_SIZE_LIMIT.toLocaleString() }} 字节）。同一文章保留本机版本。过期副本跳过，不自动清理或续期。</p>
      <p :id="`${id}-export`">导出时重读对应文章的本机版本。当前显示按点击前的列表取范围，全库包含刚新增的文章。</p>
      <div class="library-actions" role="group" aria-label="导出有效副本" :aria-describedby="`${id}-export`">
        <button type="button" :disabled="!loaded || !selected.length" @click="exportCopies('selected')">导出所选副本 JSON（{{ selected.length }}）</button>
        <button type="button" :disabled="!loaded || !visibleEntries.length" @click="exportCopies('visible')">导出当前显示副本 JSON（{{ visibleEntries.length }}）</button>
        <button type="button" :disabled="!loaded" @click="exportCopies('all')">导出全库有效副本 JSON</button>
      </div>
      <div class="library-actions">
        <label class="transfer-file">选择 JSON 文件导入
          <input ref="fileInput" type="file" accept="application/json,.json" :disabled="importReading" @change="readImportFile" />
        </label>
        <button type="button" :disabled="!incoming.length && !importReading" @click="dismissImport">取消当前导入</button>
      </div>
      <p v-if="importReading" role="status">正在本机读取并检查文件；尚未写入。</p>
      <p v-if="incoming.length" role="status">已读取 {{ incoming.length }} 篇候选副本：已选择 {{ incomingSelected.length }} 篇。文件：{{ incomingFilename }}。过期状态与重复项会在预览时重新检查。</p>
      <div v-if="incoming.length" class="transfer-candidates">
        <div class="library-actions">
          <button type="button" @click="selectImportable">选择全部当前可导入项</button>
          <button type="button" :disabled="!incomingSelected.length" @click="clearImportSelection">清除导入选择</button>
          <button type="button" :disabled="!incomingSelected.length" @click="previewImport">预览新增合并（{{ incomingSelected.length }}）</button>
        </div>
        <ul class="library-list">
          <li v-for="candidate in incomingRows" :key="candidate.article.slug">
            <label class="library-selection"><input type="checkbox" :checked="incomingSelected.includes(candidate.article.slug)" :disabled="candidate.state !== 'available'" :aria-label="`选择导入副本：${candidate.article.title}`" @change="toggleIncoming(candidate.article.slug, ($event.target as HTMLInputElement).checked)" /> 选择导入</label>
            <strong>{{ candidate.article.title }}</strong>
            <p>作者：{{ candidate.article.author || '未署名' }} · 发布：{{ publishedDate(candidate.article.created_at) }}</p>
            <p>原保存于 {{ date(candidate.savedAt) }}；有效期至 {{ date(candidate.expiresAt) }}。{{ candidate.state === 'expired' ? '已过期，不会导入或续期。' : candidate.state === 'duplicate' ? '本机已有该文章，不会覆盖。' : '可选择加入合并预览。' }}</p>
          </li>
        </ul>
      </div>
      <section v-if="importPlan" aria-label="导入合并预览">
        <p>将新增 {{ importPlan.additions.length }} 篇，文件中重复项跳过 {{ importPlan.duplicates }} 篇，过期项跳过 {{ importPlan.skippedExpired }} 篇。合并后 {{ importPlan.projectedCount }} / {{ BLOG_OFFLINE_STORAGE_COUNT }} 篇、UTF-16 估算 {{ size(importPlan.projectedBytes) }} / {{ size(BLOG_OFFLINE_STORAGE_LIMIT) }}。{{ importPlan.fits ? '符合本机阅读库上限' : '超出本机阅读库上限，不能确认' }}。确认前不会写入，也不会删除或续期任何副本。</p>
        <ul><li v-for="record in importPlan.additions" :key="record.article.slug">新增《{{ record.article.title }}》（{{ record.article.slug }}）</li></ul>
        <button type="button" :disabled="!importPlan.fits || !importPlan.additions.length" v-bind="{ onClick: importPlan.confirm }">确认导入新增副本</button>
        <button type="button" @click="invalidateImportPlan">取消导入预览</button>
      </section>
    </section>
    <section v-if="reader" ref="readerElement" class="library-reader" :aria-label="`正在阅读本机副本：${readerTitle}`" @keydown="dismissWithEscape($event, closeReader)">
      <button ref="closeReaderButton" type="button" @click="closeReader">关闭副本阅读</button>
      <p>隔离只读 HTML；如键盘焦点在文章框内，请使用 Shift+Tab 返回关闭按钮。</p>
      <iframe :title="`本机文章副本：${readerTitle}`" sandbox="" referrerpolicy="no-referrer" :srcdoc="reader.html" />
    </section>
  </section>
</template>

<style scoped>
.blog-offline-library { min-width: 0; margin-block: 20px; border-top: 1px solid var(--blog-line); color: var(--blog-ink-muted); overflow-wrap: anywhere; }
h3, strong { color: var(--blog-ink-strong); }
p { margin-block: 10px; }
.library-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.library-actions + .library-actions { margin-block-start: 8px; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; cursor: pointer; white-space: normal; overflow-wrap: anywhere; }
button:focus-visible, iframe:focus-visible, .library-preview:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.report-export label { display: grid; gap: 4px; }
.report-export select { min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; background: var(--surface-0); color: var(--blog-ink-strong); font: inherit; }
.report-export a { display: inline-flex; align-items: center; min-height: 44px; }
button[aria-pressed="true"] { border-color: currentColor; font-weight: 700; }
button:hover:enabled { text-decoration: underline; }
button:disabled { opacity: .65; cursor: default; }
.library-selection { display: inline-flex; align-items: center; min-height: 44px; gap: 8px; margin-inline-end: 12px; cursor: pointer; }
.library-transfer, .library-cleanup { margin-block: 16px; border-block: 1px solid var(--blog-line); padding-block: 16px; }
.library-preview { margin-block-start: 12px; padding: 10px; border-inline-start: 3px solid var(--blog-line); }
.library-preview strong { display: block; }
h4 { margin: 0; color: var(--blog-ink-strong); }
.transfer-file { display: grid; gap: 4px; min-width: 0; max-width: 100%; }
.transfer-file input { width: 100%; min-height: 44px; font: inherit; }
.transfer-file input::file-selector-button { min-height: 44px; cursor: pointer; }
input:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.library-list { padding-inline-start: 20px; }
.library-list li { padding-block: 12px; border-bottom: 1px solid var(--blog-line); }
iframe { display: block; margin-block: 12px; width: 100%; height: 65vh; min-height: 240px; border: 1px solid var(--blog-line); background: white; }
@media print { .blog-offline-library { display: none; } }
</style>
