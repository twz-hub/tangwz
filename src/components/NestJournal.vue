<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import DatePicker from './DatePicker.vue'
import Lightbox from './Lightbox.vue'
import NestBookReader from './NestBookReader.vue'
import NestShelfPicker from './NestShelfPicker.vue'
import NestBookCoverArt from './NestBookCoverArt.vue'
import NestReadingSettings from './NestReadingSettings.vue'
import { useNestReadingPreferences } from '@/composables/useNestReadingPreferences'
import { getShelfBook, type ShelfBookId } from '@/nest/bookshelf-catalog'
import { coupleCheckAuth, type CoupleAuthor } from '@/lib/api'
import {
  createJournalEntry, deleteJournalEntry, getJournalEntry, listJournalEntries, updateJournalEntry,
  type JournalBook, type JournalEntry, type JournalInput, type JournalMood, type JournalSummary,
} from '@/lib/nest-journal'
import { groupJournalEntriesByMonth } from '@/lib/nest-journal-index'
import { fileToPhotoDataUrl, HttpError, imageFilesFrom, safeStorage } from '@/utils'
import { createCoupleAuthStorage } from '@/lib/couple-auth-storage'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const props = defineProps<{ initialBook?: JournalBook }>()
const emit = defineEmits<{ close: []; choose: [id: ShelfBookId] }>()
const profile = useCoupleProfile()
const books: Array<{ id: JournalBook; title: string; small: string }> = [
  { id: 'diary', title: '我们的日记', small: '日记' },
  { id: 'daily', title: '日常碎片', small: '日常' },
  { id: 'album', title: '照片夹', small: '相册' },
]
const moods: Array<{ id: JournalMood; name: string }> = [
  { id: '', name: '不记心情' }, { id: 'calm', name: '平静' }, { id: 'happy', name: '开心' },
  { id: 'miss', name: '想你' }, { id: 'tired', name: '有点累' }, { id: 'grateful', name: '感恩' },
]
const questions = [
  { id: 'next-trip', prompt: '今年最想一起去哪里？' },
  { id: 'small-joy', prompt: '最近哪件小事让你开心了很久？' },
  { id: 'remember', prompt: '我们哪一个平常的下午，你一直记得？' },
  { id: 'supper', prompt: '如果今晚一起下厨，你想做什么？' },
  { id: 'thank-you', prompt: '有哪一句谢谢，你还没来得及说？' },
  { id: 'next-year', prompt: '想给明年的我们留一句什么话？' },
] as const
type Question = typeof questions[number]
const paths = {
  close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',
  photo: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8h.01', edit: 'm4 16 11-11 4 4L8 20H4v-4zM13 7l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  back: 'm10 6-6 6 6 6M4 12h16', save: 'M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8',
  book: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
  contents: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  next: 'm9 6 6 6-6 6', previous: 'm15 6-6 6 6 6',
}
const shell = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
const upload = ref<HTMLInputElement>()
const contentsLeaf = ref<HTMLElement>()
const contentsHeight = ref(Math.max(200, window.innerHeight - 160))
const authStorage = createCoupleAuthStorage(safeStorage)
const token = ref('')
const tokenInput = ref('')
const author = ref<CoupleAuthor | null>(null)
const authenticating = ref(false)
const authError = ref('')
const authExpired = ref(false)
const book = ref<JournalBook>(props.initialBook ?? 'diary')
const entries = ref<JournalSummary[]>([])
const hasMore = ref(false)
const loading = ref(false)
const detailLoading = ref(false)
const listError = ref('')
const error = ref('')
const notice = ref('')
const selected = ref<JournalEntry | null>(null)
const editing = ref(false)
const saving = ref(false)
const imageBusy = ref(false)
const deleteConfirm = ref(false)
const forceClose = ref(false)
const storageWarning = ref('')
const draftAvailable = ref(false)
const lightbox = ref<number | null>(null)
const isOpen = ref(false)
const contentsOpen = ref(true)
const chooserOpen = ref(false)
const settingsOpen = ref(false)
const questionsOpen = ref(false)
const answerCard = ref<Question | null>(null)
const answerDateChosen = ref(false)
const answerConfirm = ref(false)
const savedAnswers = ref<string[]>([])
const readingPreferences = useNestReadingPreferences()
const memoryIndexOpen = ref(false)
const memoryReturnToReader = ref(false)
const memoryIndexInitialized = ref(false)
const contentsPage = ref(0)
interface MemoryIndexBookState { entries: JournalSummary[]; hasMore: boolean; loading: boolean; error: string }
const emptyMemoryIndex = (): Record<JournalBook, MemoryIndexBookState> => ({
  diary: { entries: [], hasMore: false, loading: false, error: '' },
  daily: { entries: [], hasMore: false, loading: false, error: '' },
  album: { entries: [], hasMore: false, loading: false, error: '' },
})
const memoryIndex = ref(emptyMemoryIndex())
const memoryGroups = computed(() => groupJournalEntriesByMonth(books.flatMap((item) => memoryIndex.value[item.id].entries)))
const memoryIndexLoading = computed(() => books.some((item) => memoryIndex.value[item.id].loading))
const emptyInput = (): JournalInput => ({ book: book.value, title: '', entry_date: today(), mood: '', content: '', photos: [] })
const form = ref<JournalInput>(emptyInput())
const baseline = ref('')
const formSnapshot = () => JSON.stringify(answerCard.value ? [form.value, answerDateChosen.value] : form.value)
const dirty = computed(() => editing.value && formSnapshot() !== baseline.value)
const hasAnswerDraft = computed(() => Boolean(form.value.content.trim() || form.value.photos.length || form.value.mood || answerDateChosen.value))
const currentBook = computed(() => books.find((item) => item.id === book.value)!)
const contentsPageSize = computed(() => Math.max(1, Math.min(6, Math.floor((contentsHeight.value - 200) / 64))))
const contentsEntries = computed(() => entries.value.slice(contentsPage.value * contentsPageSize.value, (contentsPage.value + 1) * contentsPageSize.value))
const selectedIndex = computed(() => entries.value.findIndex((entry) => entry.id === selected.value?.id))
const pending = computed(() => saving.value || imageBusy.value || detailLoading.value || loading.value)
const answerKey = (who: CoupleAuthor, id: Question['id']): string => `tangwz:nest-answer:${who}:${id}`
const draftKey = computed(() => author.value && answerCard.value ? answerKey(author.value, answerCard.value.id) : `tangwz:nest-journal-draft:${author.value}:${book.value}:${selected.value?.id ?? 'new'}`)
const authorName = (value: string): string => value === 'lixq' ? profile.value?.name2 || 'Lixq' : profile.value?.name1 || 'Tangwz'
const moodName = (value: string): string => moods.find((item) => item.id === value)?.name ?? ''
let alive = true
let session = 0
let listRequest = 0
let detailRequest = 0
let draftTimer: ReturnType<typeof setTimeout> | undefined
let draftSnapshot: string | null = null
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let background: HTMLElement | null = null
let previousInert = false
let activeListController: AbortController | undefined
let activeDetailController: AbortController | undefined
let memoryGeneration = 0
const memoryRequestIds: Record<JournalBook, number> = { diary: 0, daily: 0, album: 0 }
const memoryControllers = new Map<JournalBook, AbortController>()
let contentsObserver: ResizeObserver | undefined

function today(): string {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const toInput = (entry: JournalEntry): JournalInput => ({ book: entry.book, title: entry.title, entry_date: entry.entry_date, mood: entry.mood, content: entry.content, photos: clone(entry.photos) })

function validAnswerDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2199-12-31') return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function chooseDate(value: string): void {
  if (answerCard.value) answerDateChosen.value = validAnswerDate(value)
  form.value.entry_date = value
}

function readDraftSnapshot(): void {
  draftSnapshot = safeStorage.get(draftKey.value)
  draftAvailable.value = draftSnapshot !== null
}

function removeDraftIfCurrent(key: string, snapshot: string | null): boolean {
  if (safeStorage.get(key) !== snapshot) return false
  if (snapshot !== null) safeStorage.remove(key)
  return safeStorage.get(key) === null
}

function persistDraft(): boolean {
  clearTimeout(draftTimer)
  if (!author.value) return true
  const key = draftKey.value
  if (!dirty.value) {
    if (!draftAvailable.value && draftSnapshot !== null) {
      if (!removeDraftIfCurrent(key, draftSnapshot)) {
        storageWarning.value = '本机草稿已变化，撤回编辑未能清理旧副本。'
        return false
      }
      draftSnapshot = null
      storageWarning.value = ''
    }
    return true
  }
  if (safeStorage.get(key) !== draftSnapshot) {
    storageWarning.value = '其他标签页已更改本机草稿。本页编辑仍保留，请先保存到书架。'
    return false
  }
  if (draftAvailable.value) {
    storageWarning.value = '已有一份未恢复的本机草稿。本页编辑仍保留，请先保存到书架。'
    return false
  }
  if (answerCard.value && !hasAnswerDraft.value) {
    if (!removeDraftIfCurrent(key, draftSnapshot)) {
      storageWarning.value = '本机草稿未能清除，请再试一次。'
      return false
    }
    draftSnapshot = null
    storageWarning.value = ''
    baseline.value = formSnapshot()
    return true
  }
  const raw = JSON.stringify({ input: form.value, version: selected.value?.version ?? null,
    ...(answerCard.value ? { dateChosen: answerDateChosen.value } : {}) })
  const stored = raw === draftSnapshot || safeStorage.set(key, raw)
  if (stored) {
    draftSnapshot = raw
    if (answerCard.value) baseline.value = formSnapshot()
  }
  storageWarning.value = stored ? '' : '本机草稿空间不足，请先保存这一页，或移除部分照片。'
  return stored
}

watch([form, answerDateChosen], () => {
  answerConfirm.value = false
  if (!dirty.value) return
  clearTimeout(draftTimer)
  draftTimer = setTimeout(persistDraft, 450)
  notice.value = ''
}, { deep: true, flush: 'sync' })

watch([isOpen, contentsOpen], () => {
  if (isOpen.value && !editing.value && !questionsOpen.value) shell.value?.querySelector<HTMLElement>('.book-stage')?.focus({ preventScroll: true })
}, { flush: 'post' })

watch(contentsLeaf, (leaf) => {
  contentsObserver?.disconnect()
  if (!leaf) return
  contentsHeight.value = leaf.clientHeight
  contentsObserver = new ResizeObserver(() => { contentsHeight.value = leaf.clientHeight })
  contentsObserver.observe(leaf)
})

watch(contentsPageSize, (size, previous) => {
  const next = Math.floor(contentsPage.value * previous / size)
  contentsPage.value = Math.min(next, Math.max(0, Math.ceil(entries.value.length / size) - 1))
})

function resetEditor(entry: JournalEntry | null = null): void {
  clearTimeout(draftTimer)
  editing.value = false
  questionsOpen.value = false
  answerCard.value = null
  answerDateChosen.value = false
  answerConfirm.value = false
  selected.value = entry
  form.value = entry ? toInput(entry) : emptyInput()
  baseline.value = formSnapshot()
  error.value = ''
  storageWarning.value = ''
  deleteConfirm.value = false
  readDraftSnapshot()
}

function checkSession(errorValue: unknown): boolean {
  if (!(errorValue instanceof HttpError) || errorValue.status !== 401) return false
  persistDraft()
  // Keep the only in-memory copy even if local storage is full during re-authentication.
  authExpired.value = true
  answerConfirm.value = false
  clearMemoryIndex()
  token.value = ''
  authStorage.clear()
  authError.value = '口令已失效，请重新解锁。刚才编辑的内容仍保留在这里。'
  return true
}

async function login(saved?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (saved ?? tokenInput.value).trim()
  if (!candidate) { authError.value = '请输入情侣口令'; return }
  const attempt = authStorage.begin(candidate, saved !== undefined)
  const current = ++session
  authenticating.value = true
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (!alive || session !== current) return
    if (!who) {
      attempt.reject()
      authError.value = '口令不对，再想想'
      return
    }
    if (attempt.stale()) {
      authError.value = '共享登录状态已变化，请重新输入情侣口令。'
      return
    }
    const resuming = authExpired.value && author.value === who
    if (authExpired.value && author.value !== who && !persistDraft()) {
      authError.value = '本机草稿空间不足，请使用刚才的身份解锁并保存内容。'
      return
    }
    token.value = candidate
    author.value = who
    authExpired.value = false
    tokenInput.value = ''
    attempt.remember(who)
    if (!resuming) { savedAnswers.value = []; resetEditor() }
    if (resuming) isOpen.value = true
    await refresh()
  } catch (cause) {
    if (alive && session === current) authError.value = cause instanceof Error ? cause.message : '暂时无法解锁，请稍后再试'
  } finally { if (alive && session === current) authenticating.value = false }
}

async function refresh(more = false): Promise<void> {
  if (!author.value) return
  const current = ++listRequest
  const currentSession = session
  activeListController?.abort()
  activeListController = new AbortController()
  loading.value = true
  if (!more) hasMore.value = false
  listError.value = ''
  try {
    const result = await listJournalEntries(token.value, book.value, more ? entries.value.length : 0, activeListController.signal)
    if (!alive || current !== listRequest || currentSession !== session) return
    entries.value = more ? [...entries.value, ...result.entries.filter((entry) => !entries.value.some((old) => old.id === entry.id))] : result.entries
    if (!more) contentsPage.value = 0
    hasMore.value = result.hasMore
  } catch (cause) {
    if (!alive || current !== listRequest || currentSession !== session) return
    if (!checkSession(cause)) listError.value = cause instanceof Error ? cause.message : '目录暂时没能取回来'
  } finally { if (current === listRequest) loading.value = false }
}

function clearMemoryIndex(): void {
  memoryGeneration++
  for (const controller of memoryControllers.values()) controller.abort()
  memoryControllers.clear()
  for (const id of books.map((item) => item.id)) memoryRequestIds[id]++
  memoryIndex.value = emptyMemoryIndex()
  memoryIndexInitialized.value = false
  memoryIndexOpen.value = false
  memoryReturnToReader.value = false
}

async function loadMemoryBook(id: JournalBook, more = false, generation = memoryGeneration): Promise<void> {
  const state = memoryIndex.value[id]
  if (!author.value || state.loading) return
  const offset = more ? state.entries.length : 0
  const requestId = ++memoryRequestIds[id]
  memoryControllers.get(id)?.abort()
  const controller = new AbortController()
  memoryControllers.set(id, controller)
  state.loading = true
  state.error = ''
  const currentSession = session
  try {
    const result = await listJournalEntries(token.value, id, offset, controller.signal)
    if (!alive || generation !== memoryGeneration || requestId !== memoryRequestIds[id] || currentSession !== session) return
    const known = new Set(state.entries.map((entry) => entry.id))
    state.entries = more
      ? [...state.entries, ...result.entries.filter((entry) => !known.has(entry.id))]
      : result.entries
    state.hasMore = result.hasMore
  } catch (cause) {
    if (!alive || generation !== memoryGeneration || requestId !== memoryRequestIds[id] || currentSession !== session) return
    if (!checkSession(cause)) state.error = cause instanceof Error ? cause.message : '这一册暂时没能翻到'
  } finally {
    if (requestId === memoryRequestIds[id]) {
      state.loading = false
      if (memoryControllers.get(id) === controller) memoryControllers.delete(id)
    }
  }
}

async function showMemoryIndex(): Promise<void> {
  if (!author.value || pending.value || !persistDraft()) return
  if (memoryIndexOpen.value) return
  const returnToReader = Boolean(selected.value && !contentsOpen.value && !editing.value)
  resetEditor(selected.value)
  contentsOpen.value = false
  memoryReturnToReader.value = returnToReader
  memoryIndexOpen.value = true
  if (!memoryIndexInitialized.value) {
    const generation = memoryGeneration
    await Promise.all(books.map((item) => loadMemoryBook(item.id, false, generation)))
    if (generation === memoryGeneration) memoryIndexInitialized.value = true
  }
}

function closeMemoryIndex(): void {
  memoryIndexOpen.value = false
  if (memoryReturnToReader.value && selected.value) {
    contentsOpen.value = false
  } else {
    resetEditor(selected.value)
    contentsOpen.value = true
  }
  memoryReturnToReader.value = false
}

async function openMemoryEntry(entry: JournalSummary): Promise<void> {
  const state = memoryIndex.value[entry.book]
  const currentEntries = book.value === entry.book ? entries.value : []
  const currentHasMore = book.value === entry.book && hasMore.value
  const merged = new Map([...currentEntries, ...state.entries].map((item) => [`${item.book}:${item.id}`, item]))
  book.value = entry.book
  entries.value = [...merged.values()].sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id)
  hasMore.value = state.hasMore || currentHasMore
  contentsPage.value = 0
  memoryIndexOpen.value = false
  contentsOpen.value = false
  await openEntry(entry)
}

function chooseShelfBook(id: ShelfBookId): void {
  if (pending.value || authenticating.value) return
  const item = getShelfBook(id)
  if (!item) return
  if (id === book.value) { chooserOpen.value = false; return }
  if (persistDraft()) emit('choose', id)
}

async function openEntry(entry: JournalSummary): Promise<void> {
  if (pending.value || !persistDraft()) return
  const current = ++detailRequest
  const currentSession = session
  activeDetailController?.abort()
  activeDetailController = new AbortController()
  detailLoading.value = true
  error.value = ''
  try {
    const result = await getJournalEntry(token.value, entry.id, activeDetailController.signal)
    if (!alive || current !== detailRequest || currentSession !== session) return
    resetEditor(result)
    isOpen.value = true
    contentsOpen.value = false
  } catch (cause) {
    if (alive && current === detailRequest && currentSession === session && !checkSession(cause)) error.value = cause instanceof Error ? cause.message : '这一页没能打开'
  } finally { if (current === detailRequest) detailLoading.value = false }
}

function newPage(): void {
  if (pending.value) return
  if (editing.value && !selected.value && !answerCard.value) {
    isOpen.value = true
    contentsOpen.value = false
    void nextTick(() => shell.value?.querySelector<HTMLInputElement>('#journal-title')?.focus())
    return
  }
  if (!persistDraft()) return
  resetEditor()
  memoryIndexOpen.value = false
  isOpen.value = true
  contentsOpen.value = false
  if (draftAvailable.value) {
    restoreDraft()
    if (!editing.value) return
    notice.value = '已继续上次未保存的新页'
  } else {
    editing.value = true
    notice.value = ''
  }
  void nextTick(() => shell.value?.querySelector<HTMLInputElement>('#journal-title')?.focus())
}

function showQuestions(): void {
  const who = author.value
  if (!who || authExpired.value || book.value !== 'diary' || pending.value || !persistDraft()) return
  resetEditor()
  savedAnswers.value = questions.filter((q) => safeStorage.get(answerKey(who, q.id)) !== null).map((q) => q.id)
  draftAvailable.value = false
  notice.value = ''
  contentsOpen.value = false
  memoryIndexOpen.value = false
  questionsOpen.value = true
  void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('[data-diary-question]')?.focus({ preventScroll: true }))
}

function openQuestion(id: Question['id']): void {
  const question = questions.find((q) => q.id === id)
  if (!question || !questionsOpen.value || !author.value || authExpired.value || book.value !== 'diary' || pending.value) return
  resetEditor()
  contentsOpen.value = false
  answerCard.value = question
  form.value.title = question.prompt
  baseline.value = formSnapshot()
  readDraftSnapshot()
  if (draftAvailable.value) {
    restoreDraft()
    if (editing.value) baseline.value = formSnapshot()
  } else {
    editing.value = true
  }
  if (editing.value) void nextTick(() => shell.value?.querySelector<HTMLTextAreaElement>('#journal-content')?.focus())
}

function edit(): void {
  editing.value = true
  notice.value = ''
  void nextTick(() => shell.value?.querySelector<HTMLInputElement>('#journal-title')?.focus())
}

function showContents(): void {
  if (pending.value || !persistDraft()) return
  resetEditor(selected.value)
  memoryIndexOpen.value = false
  contentsOpen.value = true
  isOpen.value = true
}

function showCover(): void {
  if (pending.value || !persistDraft()) return
  answerConfirm.value = false
  isOpen.value = false
  chooserOpen.value = false
}

async function turnContents(direction: number): Promise<void> {
  if (pending.value) return
  const targetOffset = (contentsPage.value + direction) * contentsPageSize.value
  if (targetOffset < 0) return
  // Fill a partially loaded paper leaf before turning onto it (20 API rows need not divide evenly).
  while ((Math.floor(targetOffset / contentsPageSize.value) + 1) * contentsPageSize.value > entries.value.length && hasMore.value) {
    const count = entries.value.length
    await refresh(true)
    if (listError.value || authExpired.value || entries.value.length <= count) return
  }
  const next = Math.floor(targetOffset / contentsPageSize.value)
  if (next * contentsPageSize.value < entries.value.length) contentsPage.value = next
}

async function adjacentEntry(direction: number): Promise<void> {
  if (pending.value || selectedIndex.value < 0) return
  const next = selectedIndex.value + direction
  if (next >= entries.value.length && hasMore.value) await refresh(true)
  const entry = entries.value[next]
  if (entry) await openEntry(entry)
}

function restoreDraft(): void {
  if (pending.value) return
  if (dirty.value) {
    storageWarning.value = '本页有未保存的编辑，请先保存后再恢复本机草稿。'
    return
  }
  try {
    const sourceKey = draftKey.value
    const raw = safeStorage.get(sourceKey)
    const value = JSON.parse(raw ?? 'null')
    const input = value?.input
    if (!input || input.book !== book.value || typeof input.title !== 'string' || typeof input.content !== 'string' || typeof input.entry_date !== 'string' || !moods.some((m) => m.id === input.mood) || !Array.isArray(input.photos) || input.photos.length > 4 || !input.photos.every((p: Record<string, unknown>) => p && typeof p.id === 'string' && typeof p.dataUrl === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p.dataUrl) && typeof p.caption === 'string')) throw new Error('草稿格式不完整')
    if (selected.value && value.version !== selected.value.version) {
      if (safeStorage.get(`tangwz:nest-journal-draft:${author.value}:${book.value}:new`)) {
        error.value = '还有一份未保存的新页，请先点“写一页”继续并保存，再恢复这份草稿。'
        return
      }
      error.value = '云端已有更新。这份草稿将另存为新的一页，原页不会被覆盖。'
      selected.value = null
      baseline.value = JSON.stringify(emptyInput())
    }
    form.value = answerCard.value ? { ...clone(input), title: answerCard.value.prompt } : clone(input)
    if (answerCard.value) answerDateChosen.value = validAnswerDate(input.entry_date) && (value.dateChosen ?? input.entry_date !== today()) === true
    editing.value = true
    isOpen.value = true
    contentsOpen.value = false
    draftAvailable.value = false
    storageWarning.value = ''
    const moved = sourceKey !== draftKey.value
    draftSnapshot = moved ? null : raw
    if (moved && dirty.value && persistDraft()) removeDraftIfCurrent(sourceKey, raw)
  } catch { error.value = '这份本机草稿无法读取，可以丢弃后重新记录。' }
}

function discardDraft(): void {
  if (pending.value) return
  if (!removeDraftIfCurrent(draftKey.value, draftSnapshot)) {
    storageWarning.value = '未能清除原草稿。请重新打开书页，确认当前草稿后再丢弃。'
    return
  }
  draftSnapshot = null
  storageWarning.value = ''
  draftAvailable.value = false
  if (answerCard.value && !editing.value) {
    error.value = ''
    editing.value = true
  }
}

function cancelAnswer(): void {
  answerConfirm.value = false
  void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('[data-answer-save]')?.focus())
}

async function save(confirmedAnswer = false): Promise<void> {
  if (pending.value || !author.value || authExpired.value || !editing.value || !isOpen.value) return
  if (!form.value.title.trim()) { error.value = '给这一页起个标题吧'; return }
  if (!form.value.content.trim() && !form.value.photos.length) { error.value = '写下一点内容，或夹入一张照片'; return }
  if (answerCard.value && (!confirmedAnswer || !answerConfirm.value)) {
    answerConfirm.value = true
    void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('[data-answer-cancel]')?.focus())
    return
  }
  answerConfirm.value = false
  const input = clone(form.value)
  const id = selected.value?.id
  const version = selected.value?.version
  const key = draftKey.value
  const currentSession = session
  saving.value = true
  error.value = ''
  const ownsSnapshot = persistDraft() && !draftAvailable.value
  const snapshot = draftSnapshot
  try {
    const result = id === undefined ? await createJournalEntry(token.value, input) : await updateJournalEntry(token.value, id, input, version!)
    if (!alive || currentSession !== session) return
    const retainedDraft = ownsSnapshot ? !removeDraftIfCurrent(key, snapshot) : safeStorage.get(key) !== null
    clearMemoryIndex()
    resetEditor(result)
    if (retainedDraft) storageWarning.value = '本机的另一份草稿已保留。'
    memoryIndexOpen.value = false
    contentsOpen.value = false
    notice.value = '这一页已保存'
    await refresh()
    if (alive && currentSession === session && listError.value) notice.value = '这一页已保存，但目录未能刷新。'
  } catch (cause) {
    if (!alive || currentSession !== session || checkSession(cause)) return
    error.value = cause instanceof HttpError && cause.status === 409
      ? '这一页已在另一处修改，未覆盖云端。' + (ownsSnapshot && snapshot !== null && safeStorage.get(key) === snapshot
          ? '你的修改已留在本机草稿；可复制正文，或返回目录重新打开后恢复为新的一页。'
          : '本页修改未能暂存，请先复制未保存的内容再离开。')
      : cause instanceof Error ? cause.message : '保存失败，内容仍在这一页'
  } finally { if (alive && currentSession === session) saving.value = false }
}

async function remove(): Promise<void> {
  if (!selected.value || pending.value) return
  const { id, version } = selected.value
  const key = draftKey.value
  const snapshot = draftSnapshot
  const currentSession = session
  saving.value = true
  error.value = ''
  try {
    await deleteJournalEntry(token.value, id, version)
    if (!alive || currentSession !== session) return
    const retainedDraft = !removeDraftIfCurrent(key, snapshot)
    clearMemoryIndex()
    entries.value = entries.value.filter((entry) => entry.id !== id)
    resetEditor()
    if (retainedDraft) storageWarning.value = '本机的另一份草稿已保留。'
    memoryIndexOpen.value = false
    contentsOpen.value = true
    contentsPage.value = Math.min(contentsPage.value, Math.max(0, Math.ceil(entries.value.length / contentsPageSize.value) - 1))
    notice.value = '这一页已移除'
  } catch (cause) {
    if (alive && currentSession === session && !checkSession(cause)) error.value = cause instanceof Error ? cause.message : '删除失败'
  } finally { if (alive && currentSession === session) saving.value = false }
}

async function addPhotos(files: File[]): Promise<void> {
  if (pending.value || !editing.value || !files.length) return
  const room = 4 - form.value.photos.length
  if (!room) { error.value = '一页最多夹 4 张照片'; return }
  const currentSession = session
  imageBusy.value = true
  error.value = files.length > room ? '一页最多夹 4 张照片，已选择前几张' : ''
  try {
    for (const file of files.slice(0, room)) {
      if (file.size > 30_000_000) throw new Error('单张原图请小于 30 MB')
      if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) throw new Error('请选择 JPG、PNG、WebP、AVIF 或 GIF 照片')
      const dataUrl = await fileToPhotoDataUrl(file)
      if (!alive || currentSession !== session) return
      if (dataUrl.length > 400_000) throw new Error('照片仍然太大，请先缩小后再夹入')
      form.value.photos.push({ id: crypto.randomUUID(), dataUrl, caption: '' })
    }
  } catch (cause) { if (alive) error.value = cause instanceof Error ? cause.message : '照片没能夹入，请重试' }
  finally { if (alive) imageBusy.value = false }
}

function pickFiles(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = imageFilesFrom(input.files)
  input.value = ''
  void addPhotos(files)
}
function pastePhotos(event: ClipboardEvent): void {
  const files = imageFilesFrom(event.clipboardData?.files)
  if (!files.length || !editing.value) return
  event.preventDefault()
  void addPhotos(files)
}
function dropPhotos(event: DragEvent): void {
  const files = imageFilesFrom(event.dataTransfer?.files)
  if (files.length && editing.value) { event.preventDefault(); void addPhotos(files) }
  else if (!(event.target instanceof HTMLElement && event.target.closest('input, textarea'))) event.preventDefault()
}
function movePhoto(index: number, direction: number): void {
  const target = index + direction
  if (pending.value || target < 0 || target >= form.value.photos.length) return
  const [photo] = form.value.photos.splice(index, 1)
  if (photo) form.value.photos.splice(target, 0, photo)
}

function close(): void {
  if (saving.value || imageBusy.value) { notice.value = '正在处理这一页，请稍候'; return }
  if (!persistDraft()) { forceClose.value = true; return }
  emit('close')
}
function lock(): void {
  if (pending.value || !persistDraft()) return
  session++
  authenticating.value = false
  listRequest++
  detailRequest++
  activeListController?.abort()
  activeDetailController?.abort()
  clearMemoryIndex()
  token.value = ''
  author.value = null
  savedAnswers.value = []
  authExpired.value = false
  authStorage.clear()
  entries.value = []
  resetEditor()
  isOpen.value = false
  contentsOpen.value = true
  chooserOpen.value = false
}
watch([isOpen, editing, contentsOpen, memoryIndexOpen], () => { settingsOpen.value = false })
watch(chooserOpen, (open) => { if (open) settingsOpen.value = false })
watch(settingsOpen, (open) => { if (open) chooserOpen.value = false })
function keydown(event: KeyboardEvent): void {
  if (lightbox.value !== null || event.isComposing || event.keyCode === 229) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && editing.value && isOpen.value && !authExpired.value) { event.preventDefault(); void save(); return }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (answerConfirm.value) cancelAnswer()
    else if (settingsOpen.value) settingsOpen.value = false
    else if (chooserOpen.value) {
      chooserOpen.value = false
      void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('.change-book')?.focus({ preventScroll: true }))
    } else if (questionsOpen.value && isOpen.value && !authExpired.value) {
      showContents()
      void nextTick(() => shell.value?.querySelector<HTMLButtonElement>('[data-diary-questions]')?.focus())
    } else close()
    return
  }
  if (event.key !== 'Tab') return
  const elements = [...(shell.value?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]') ?? [])].filter((el) => el.getClientRects().length > 0)
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!shell.value?.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
}
function beforeUnload(event: BeforeUnloadEvent): void {
  if (dirty.value && !persistDraft() || saving.value || imageBusy.value) { event.preventDefault(); event.returnValue = '' }
}
onBeforeRouteLeave(() => {
  if (saving.value || imageBusy.value) { notice.value = '正在处理这一页，请稍候'; return false }
  if (!persistDraft()) { forceClose.value = true; return false }
  return true
})
onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  background = document.getElementById('app')
  if (background) { previousInert = background.inert; background.inert = true }
  window.addEventListener('keydown', keydown)
  window.addEventListener('beforeunload', beforeUnload)
  closeButton.value?.focus({ preventScroll: true })
  const saved = authStorage.savedToken()
  if (saved) void login(saved)
})
onBeforeUnmount(() => {
  persistDraft()
  alive = false
  session++
  clearMemoryIndex()
  clearTimeout(draftTimer)
  activeListController?.abort()
  activeDetailController?.abort()
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('beforeunload', beforeUnload)
  contentsObserver?.disconnect()
})
onUnmounted(() => {
  // Nested Lightbox restores its lock first; the journal then releases the outer lock.
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="journal-shade" @click.self="close">
      <section ref="shell" class="journal" :class="[`book-${book}`, { 'is-open': isOpen, 'is-editing': editing && isOpen }]" role="dialog" aria-modal="true" aria-label="我们的书架" data-private-surface>
        <header class="journal-top">
          <div class="journal-heading"><span class="journal-mark" aria-hidden="true">T &amp; L</span><h2>{{ currentBook.title }}</h2></div>
          <div class="journal-tools">
            <template v-if="author && !authExpired">
              <button v-if="isOpen" class="j-icon" type="button" title="回到封面" aria-label="回到封面" :disabled="pending" @click="showCover"><svg viewBox="0 0 24 24"><path :d="paths.book" /></svg></button>
            </template>
            <button class="j-text change-book" type="button" :aria-expanded="chooserOpen" :disabled="pending || authenticating" @click="chooserOpen = !chooserOpen">换一本</button>
            <button v-if="author" class="j-icon" type="button" title="锁上书架" aria-label="锁上书架" :disabled="pending" @click="lock"><svg viewBox="0 0 24 24"><path :d="paths.lock" /></svg></button>
            <button ref="closeButton" class="j-icon" type="button" title="合上书架" aria-label="合上书架" :disabled="saving || imageBusy" @click="close"><svg viewBox="0 0 24 24"><path :d="paths.close" /></svg></button>
          </div>
        </header>
        <NestShelfPicker v-if="chooserOpen" :selected="book" :busy="pending || authenticating" @choose="chooseShelfBook" />
        <div v-if="!author || authExpired || !isOpen" class="cover-stage">
          <div class="book-cover" :class="{ 'journal-locked': !author || authExpired }">
            <div class="cover-imprint" aria-hidden="true">T &amp; L</div>
            <NestBookCoverArt :kind="book" :title="currentBook.title" :subtitle="book === 'album' ? '把光阴夹在这里' : book === 'daily' ? '平常日子，也值得收藏' : '写给一起走过的每一天'" />
            <form v-if="!author || authExpired" class="unlock-form" @submit.prevent="login()">
              <label for="journal-token">情侣口令</label>
              <input id="journal-token" v-model="tokenInput" type="password" autocomplete="current-password" :disabled="authenticating" aria-describedby="journal-auth-error" />
              <p id="journal-auth-error" class="j-error" role="alert">{{ authError }}</p>
              <button class="cover-open" :disabled="authenticating">{{ authenticating ? '正在解锁…' : '解锁书架' }}<svg viewBox="0 0 24 24"><path :d="paths.lock" /></svg></button>
            </form>
            <button v-else class="cover-open" type="button" :disabled="pending" @click="isOpen = true">翻开书本<svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button>
            <span class="cover-foot">OUR LITTLE HOME</span>
          </div>
        </div>
        <template v-else>
          <nav class="book-toolbar" aria-label="阅读工具">
            <button class="j-text" type="button" :aria-pressed="contentsOpen" :disabled="pending" @click="showContents"><svg viewBox="0 0 24 24"><path :d="paths.contents" /></svg>目录</button>
            <NestReadingSettings v-if="selected && !contentsOpen && !editing && !memoryIndexOpen" v-model="readingPreferences" v-model:open="settingsOpen" />
            <button v-else-if="book === 'diary'" class="j-text questions-tool" data-diary-questions type="button" :aria-pressed="questionsOpen" :disabled="pending" @click="questionsOpen ? showContents() : showQuestions()">问答卡</button>
            <span v-else class="toolbar-author">{{ authorName(author) }} 的书签</span>
            <button class="j-text" type="button" :aria-pressed="memoryIndexOpen" :disabled="pending" @click="memoryIndexOpen ? closeMemoryIndex() : showMemoryIndex()"><svg viewBox="0 0 24 24"><path :d="paths.book" /></svg>{{ memoryIndexOpen ? '收起索引' : '回忆索引' }}</button>
            <button class="j-text" type="button" :disabled="pending" @click="newPage"><svg viewBox="0 0 24 24"><path :d="paths.edit" /></svg>写一页</button>
          </nav>
          <div v-if="error || storageWarning || notice || detailLoading || draftAvailable" class="book-messages">
            <p v-if="detailLoading" role="status">正在打开这一页…</p>
            <div v-if="draftAvailable" class="draft-notice"><span>这里留着一份未保存的本机草稿。</span><button class="j-text" type="button" :disabled="pending" @click="restoreDraft">继续草稿</button><button class="j-text" type="button" :disabled="pending" @click="discardDraft">丢弃草稿</button></div>
            <p v-if="error" class="j-error" role="alert">{{ error }}</p><p v-if="storageWarning" class="j-error" role="alert">{{ storageWarning }}</p><p v-if="notice" class="j-notice" role="status">{{ notice }}</p>
          </div>
          <main class="book-stage" tabindex="-1" @paste="pastePhotos" @dragover.prevent @drop="dropPhotos">
            <div v-if="questionsOpen" class="question-pages open-leaves">
              <aside class="dedication-leaf paper-leaf"><span class="leaf-running">T &amp; L</span><div class="dedication"><span class="volume-number">问与答</span><h3>留给两个人的问题</h3><span class="dedication-signature">{{ authorName('tangwz') }} &amp; {{ authorName('lixq') }}</span></div></aside>
              <section class="question-list paper-leaf" aria-labelledby="questions-title">
                <span class="leaf-running">{{ authorName(author) }} 的问答卡</span><h3 id="questions-title" class="contents-heading">想聊哪一题？</h3>
                <ol><li v-for="(question, index) in questions" :key="question.id"><button type="button" :data-diary-question="question.id" @click="openQuestion(question.id)"><span aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span><strong>{{ question.prompt }}</strong><small v-if="savedAnswers.includes(question.id)">继续草稿</small></button></li></ol>
              </section>
            </div>
            <div v-else-if="memoryIndexOpen" class="memory-index open-leaves" data-memory-index>
              <aside class="memory-index-guide paper-leaf" aria-label="索引说明">
                <span class="leaf-running">T &amp; L · INDEX</span>
                <div class="memory-index-intro">
                  <span class="volume-number">共同目录</span>
                  <h3>回忆索引</h3>
                  <p>三册的日子按月份排在一起。点一条，翻回原来的书页。</p>
                  <p class="memory-index-limit">每册先取最近 20 页。想找更早的记录，可以分别继续加载。</p>
                </div>
                <ul class="memory-book-status" aria-label="各册加载状态">
                  <li v-for="item in books" :key="item.id" :data-book="item.id">
                    <span class="memory-book-dot" aria-hidden="true"></span>
                    <span class="memory-book-name">{{ item.title }}</span>
                    <span class="memory-book-count">{{ memoryIndex[item.id].entries.length }} 页</span>
                    <button v-if="memoryIndex[item.id].hasMore || memoryIndex[item.id].error" class="j-text" type="button" :disabled="memoryIndex[item.id].loading" @click="loadMemoryBook(item.id, memoryIndex[item.id].entries.length > 0)">
                      {{ memoryIndex[item.id].loading ? '加载中…' : memoryIndex[item.id].error ? '重试' : '更早' }}
                    </button>
                  </li>
                </ul>
                <span class="leaf-number">按日期整理</span>
              </aside>
              <section class="memory-index-pages paper-leaf" aria-label="按月份排列的近期书页">
                <span class="leaf-running">共同书架 · {{ authorName(author) }} 共读</span>
                <h3 class="contents-heading memory-index-heading">回忆索引</h3>
                <ul class="memory-book-status memory-book-status-mobile" aria-label="各册加载状态">
                  <li v-for="item in books" :key="item.id" :data-book="item.id">
                    <span class="memory-book-dot" aria-hidden="true"></span>
                    <span class="memory-book-name">{{ item.title }}</span>
                    <span class="memory-book-count">{{ memoryIndex[item.id].entries.length }} 页</span>
                    <button v-if="memoryIndex[item.id].hasMore || memoryIndex[item.id].error" class="j-text" type="button" :disabled="memoryIndex[item.id].loading" @click="loadMemoryBook(item.id, memoryIndex[item.id].entries.length > 0)">
                      {{ memoryIndex[item.id].loading ? '加载中…' : memoryIndex[item.id].error ? '重试' : '更早' }}
                    </button>
                  </li>
                </ul>
                <p v-if="memoryIndexLoading && !memoryGroups.length" class="index-state" role="status">正在翻开三册目录…</p>
                <p v-else-if="!memoryGroups.length && !books.some((item) => memoryIndex[item.id].error)" class="empty-contents memory-index-empty">还没有写下的故事。</p>
                <div v-else class="memory-index-scroll">
                  <p v-if="memoryIndexLoading" class="index-state" role="status">正在继续翻目录…</p>
                  <section v-for="group in memoryGroups" :key="group.month" class="memory-month" :aria-labelledby="`memory-month-${group.month}`">
                    <h4 :id="`memory-month-${group.month}`">{{ group.label }}</h4>
                    <ol class="memory-entry-list">
                      <li v-for="item in group.entries" :key="item.id">
                        <button class="memory-entry" type="button" :disabled="pending" :aria-label="`打开《${item.title}》，${item.entry_date}，${books.find((candidate) => candidate.id === item.book)?.small}`" @click="openMemoryEntry(item)">
                          <time>{{ item.entry_date.slice(5).replace('-', '.') }}</time>
                          <span class="memory-entry-copy"><strong>{{ item.title }}</strong><small>{{ books.find((candidate) => candidate.id === item.book)?.small }} · {{ authorName(item.author) }}<template v-if="item.photo_count"> · {{ item.photo_count }} 张照片</template></small></span>
                          <span class="memory-entry-turn" aria-hidden="true">›</span>
                        </button>
                      </li>
                    </ol>
                  </section>
                  <section v-for="item in books.filter((candidate) => memoryIndex[candidate.id].error)" :key="`memory-error-${item.id}`" class="memory-index-error" role="alert">
                    <span>{{ item.small }}：{{ memoryIndex[item.id].error }}</span>
                    <button class="j-text" type="button" :disabled="memoryIndex[item.id].loading" @click="loadMemoryBook(item.id, memoryIndex[item.id].entries.length > 0)">重试</button>
                  </section>
                </div>
                <footer class="contents-footer"><span class="leaf-number">{{ memoryGroups.reduce((sum, group) => sum + group.entries.length, 0) }} 页近期记录</span><button class="j-text memory-index-back" type="button" @click="closeMemoryIndex">返回{{ memoryReturnToReader ? '书页' : '目录' }}</button></footer>
              </section>
            </div>
            <div v-else-if="contentsOpen || !selected && !editing" class="contents-spread open-leaves">
              <div class="dedication-leaf paper-leaf"><span class="leaf-running">T &amp; L</span><div class="dedication"><span class="volume-number">{{ book === 'diary' ? 'I' : book === 'daily' ? 'II' : 'III' }}</span><h3>{{ currentBook.title }}</h3><p>{{ book === 'album' ? '把喜欢的照片，连同那一天一起留下。' : book === 'daily' ? '一顿饭、一场雨、一起度过的普通一天。' : '今天发生了什么，慢慢写下来。' }}</p><span class="dedication-signature">{{ authorName('tangwz') }} &amp; {{ authorName('lixq') }}</span></div><span class="leaf-number">扉页</span></div>
              <section ref="contentsLeaf" class="contents-leaf paper-leaf" aria-label="书页目录">
                <span class="leaf-running">{{ currentBook.title }}</span><h3 class="contents-heading">目录</h3>
                <p v-if="loading && !entries.length" class="index-state" role="status">正在翻目录…</p>
                <div v-if="listError" class="index-state"><p class="j-error" role="alert">{{ listError }}</p><button class="j-text" type="button" :disabled="loading" @click="refresh()">重新取回目录</button></div>
                <div v-if="!loading && !listError && !entries.length" class="empty-contents"><p>故事还没写下，<br />先从今天开始吧。</p><button class="j-text" type="button" :disabled="pending" @click="newPage">落下第一笔<svg viewBox="0 0 24 24"><path :d="paths.edit" /></svg></button></div>
                <ol class="entry-list" :start="contentsPage * contentsPageSize + 1"><li v-for="item in contentsEntries" :key="item.id"><button type="button" :aria-current="selected?.id === item.id ? 'page' : undefined" :disabled="pending" @click="openEntry(item)"><strong>{{ item.title }}</strong><span class="toc-dots" aria-hidden="true"></span><time>{{ item.entry_date.slice(5).replace('-', '.') }}</time><small>{{ authorName(item.author) }}<template v-if="item.photo_count"> · {{ item.photo_count }} 张照片</template></small></button></li></ol>
                <footer class="contents-footer"><button class="j-icon" type="button" aria-label="上一页目录" title="上一页目录" :disabled="pending || contentsPage === 0" @click="turnContents(-1)"><svg viewBox="0 0 24 24"><path :d="paths.previous" /></svg></button><span class="leaf-number" role="status">目录 · {{ contentsPage + 1 }}</span><button class="j-icon" type="button" :aria-label="hasMore && (contentsPage + 2) * contentsPageSize > entries.length ? '更早的书页' : '下一页目录'" title="下一页目录" :disabled="pending || (contentsPage + 1) * contentsPageSize >= entries.length && !hasMore" @click="turnContents(1)"><svg viewBox="0 0 24 24"><path :d="paths.next" /></svg></button></footer>
              </section>
            </div>
            <form v-else-if="editing" class="page-form open-leaves" @submit.prevent="save()">
              <fieldset class="writing-leaf paper-leaf" :disabled="pending">
                  <span class="leaf-running">{{ currentBook.title }} · {{ answerCard ? '双人问答' : '写下此刻' }}</span>
                  <label v-if="!answerCard" class="sr-only" for="journal-title">标题</label>
                  <input v-if="!answerCard" id="journal-title" v-model="form.title" class="page-title" maxlength="120" placeholder="给这一页起个名字" required />
                  <h3 v-else class="answer-heading">{{ answerCard.prompt }}</h3>
                  <div class="page-meta form-row"><DatePicker :model-value="form.entry_date" class="j-date" label="日期" @update:model-value="chooseDate" /><label class="mood-select"><span class="sr-only">心情</span><select v-model="form.mood" aria-label="心情"><option v-for="mood in moods" :key="mood.id" :value="mood.id">{{ mood.name }}</option></select></label></div>
                  <label class="sr-only" for="journal-content">正文</label>
                  <textarea id="journal-content" v-model="form.content" class="page-content" :placeholder="answerCard ? '我的回答…' : book === 'album' ? '关于这些照片，想记住些什么…' : '把今天写在这里…'" maxlength="12000" rows="10"></textarea>
                  <div class="page-bottom"><span class="draft-state">{{ imageBusy ? '正在夹入照片…' : saving ? '正在保存…' : dirty ? '尚未保存 · 本机草稿' : answerCard && hasAnswerDraft ? '回答已存为本机草稿' : '编辑中' }}</span><span class="character-count">{{ form.content.length }} / 12000</span></div>
              </fieldset>
              <fieldset class="keepsake-leaf paper-leaf" :disabled="pending">
                  <span class="leaf-running">夹在这一页</span><h3 class="keepsake-heading">照片与留念</h3>
                  <div class="photo-strip" :class="{ 'is-album': book === 'album' }">
                    <figure v-for="(photo, index) in form.photos" :key="photo.id" class="photo-print"><img :src="photo.dataUrl" :alt="photo.caption || `照片 ${index + 1}`" /><label><span class="sr-only">照片 {{ index + 1 }} 注释</span><input v-model="photo.caption" :aria-label="`照片 ${index + 1} 注释`" maxlength="240" placeholder="这一刻，想说的话" /></label><div class="photo-actions"><button class="j-text" type="button" :disabled="index === 0" :aria-label="`前移照片 ${index + 1}`" @click="movePhoto(index, -1)">前移</button><button class="j-text" type="button" :disabled="index === form.photos.length - 1" :aria-label="`后移照片 ${index + 1}`" @click="movePhoto(index, 1)">后移</button><button class="j-icon" type="button" :aria-label="`移除照片 ${index + 1}`" title="移除照片" @click="form.photos.splice(index, 1)"><svg viewBox="0 0 24 24"><path :d="paths.close" /></svg></button></div></figure>
                  </div>
                  <input ref="upload" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple aria-label="夹入照片" tabindex="-1" @change="pickFiles" />
                  <div v-if="!form.photos.length" class="photo-empty" aria-hidden="true"><svg viewBox="0 0 24 24"><path :d="paths.photo" /></svg><span>留一个位置给今天</span></div>
                  <button class="j-text attach-photo" type="button" :disabled="pending || form.photos.length >= 4" @click="upload?.click()"><svg viewBox="0 0 24 24"><path :d="paths.photo" /></svg>夹入照片 <span>{{ form.photos.length }}/4</span></button>
                  <footer v-if="answerCard && answerConfirm" class="page-footer answer-confirm" aria-label="确认写入日记"><p role="status">写入《我们的日记》后，两个人都能读到这份回答。</p><button class="j-text" data-answer-cancel type="button" @click="cancelAnswer">再想想</button><button class="j-primary" data-answer-confirm type="button" :disabled="pending" @click="save(true)">确认写入日记</button></footer>
                  <footer v-else class="page-footer"><button class="j-text" type="button" :disabled="pending" @click="answerCard ? showQuestions() : persistDraft() && resetEditor(selected)">{{ answerCard ? '收回问答卡' : '收起编辑' }}</button><button class="j-primary" :data-answer-save="answerCard ? '' : undefined" type="submit" :disabled="pending"><svg viewBox="0 0 24 24"><path :d="paths.save" /></svg>{{ answerCard ? '写入日记' : '保存这一页' }}</button></footer>
              </fieldset>
            </form>
            <NestBookReader v-else-if="selected" :key="`${selected.id}:${selected.version}`" :entry="selected" :book-title="currentBook.title" :author-label="authorName(selected.author)" :mood-label="moodName(selected.mood)" :can-edit="selected.author === author" :busy="pending" :preferences="readingPreferences" :suspended="lightbox !== null || deleteConfirm || forceClose || chooserOpen || settingsOpen" :has-previous-entry="selectedIndex > 0" :has-next-entry="selectedIndex >= 0 && (selectedIndex < entries.length - 1 || hasMore)" @photo="lightbox = $event" @edit="edit" @remove="deleteConfirm = !deleteConfirm" @previous-entry="adjacentEntry(-1)" @next-entry="adjacentEntry(1)" @contents="showContents" />
          </main>
          <div v-if="deleteConfirm" class="delete-confirm" role="alert"><p>删除这一页及其中的照片？此操作无法撤销。</p><button class="j-text" type="button" :disabled="pending" @click="deleteConfirm = false">保留</button><button class="j-danger" type="button" :disabled="pending" @click="remove">确认删除</button></div>
        </template>
        <div v-if="forceClose" class="close-confirm" role="alert"><p>本机草稿未能保存。直接合上会丢失这次修改。</p><button class="j-text" type="button" @click="forceClose = false">继续写</button><button class="j-danger" type="button" @click="emit('close')">放弃修改并合上</button></div>
      </section>
    </div>
    <Lightbox v-if="lightbox !== null && selected" :images="selected.photos.map((photo) => photo.dataUrl)" :index="lightbox" @close="lightbox = null" />
  </Teleport>
</template>

<style scoped src="./NestJournal.css"></style>
<style scoped>
.question-list { overflow: auto; overscroll-behavior: contain; }
.question-list ol { list-style: none; padding: 0; margin: 0; }
.question-list li + li { border-top: 1px solid #d7dbcf; }
.question-list button { display: grid; grid-template-columns: 24px minmax(0, 1fr); align-items: baseline; gap: 3px 9px; width: 100%; min-height: 52px; padding: 12px 2px; border: 0; background: none; color: #354437; text-align: left; }
.question-list button:hover, .question-list button:focus-visible { background: #78816f12; }
.question-list button span, .question-list small { color: #54654e; font: 12px/1.6 Georgia, 'Songti SC', serif; }
.question-list strong { font: 16px/1.7 Georgia, 'Songti SC', SimSun, serif; }
.question-list small { grid-column: 2; }
.answer-heading { margin: 6px 0 12px; color: #354437; font: 23px/1.5 Georgia, 'Songti SC', SimSun, serif; }
.answer-confirm { flex-wrap: wrap; }
.answer-confirm p { width: 100%; margin: 0 0 4px; color: #44553f; font: 13px/1.7 'Songti SC', SimSun, serif; }
@media (max-width: 400px) { .book-toolbar:has(.questions-tool) .j-text { gap: 4px; padding-inline: 4px; } }
</style>
