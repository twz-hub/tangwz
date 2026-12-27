<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'

import {
  adminDeleteGuestbook,
  adminDeletePost,
  adminGetPost,
  adminListPosts,
  adminSavePost,
  ApiError,
  type AdminPostRevision,
  type AdminPostSummary,
  type PostFull,
} from '@/lib/api'
import { coupleCheckAuth, type CoupleAuthor } from '@/lib/api'
import { applySiteSettings, loadSiteSettings, useSiteSettings, useSiteSettingsReady } from '@/composables/useSiteSettings'
import { refreshCoupleProfile, useCoupleProfile } from '@/composables/useCoupleProfile'
import { saveSiteSettings, type SiteSettings } from '@/lib/api'
import { blogConfig, tangwzConfig } from '@/config'
import { uploadImage } from '@/lib/api'
import { markdownImageSizeTitle } from '@/lib/markdown-image-size'
import { fileToPhotoBlobWithDimensions, fileToPhotoDataUrlWithDimensions, fileToSquircleDataUrl, imageFilesFrom, safeStorage } from '@/utils'
import PageNav from '@/components/PageNav.vue'
import HomeManagementEntry from '@/components/HomeManagementEntry.vue'

const TOKEN_KEY = 'tangwz:admin-token'
// 历史迁移键：早期版本少打了 w 且没带 tangwz: 前缀，读后即删；不要按命名约定"纠正"它
const LEGACY_TOKEN_KEY = 'tangz-admin-token'

try { window.sessionStorage.removeItem(TOKEN_KEY) } catch {}
const token = ref('')
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)
const authenticating = ref(false)
let sessionId = 0
let editorRequestId = 0
let disposed = false

const posts = ref<AdminPostSummary[]>([])
const editing = ref<Partial<PostFull & AdminPostRevision>>({ title: '', summary: '', tags: '', content_md: '', status: 'draft' })
const savedSlug = ref('')
const editingExisting = computed(() => savedSlug.value !== '')
const savedEditorSnapshot = ref('')
const editorSnapshot = (post: Partial<PostFull> = editing.value): string => JSON.stringify([
  post.slug ?? '', post.title ?? '', post.summary ?? '', post.tags ?? '', post.content_md ?? '', post.status ?? 'draft',
])
const hasUnsavedExistingChanges = computed(() => editingExisting.value && savedEditorSnapshot.value !== editorSnapshot())
const updatingOriginal = computed(() => editingExisting.value && editing.value.slug?.trim().toLowerCase() === savedSlug.value)
const saving = ref(false)
const deleting = ref(false)
const message = ref('')

// ---------- 正文插图：选图 / 粘贴截图 / 拖拽，压成 data URL 插到光标处 ----------
const contentRef = ref<HTMLTextAreaElement>()
const imageInputRef = ref<HTMLInputElement>()
const imageBusy = ref(false)
const editorBusy = computed(() => saving.value || imageBusy.value || deleting.value)

function insertAtCursor(snippet: string): void {
  const ta = contentRef.value
  const md = editing.value.content_md ?? ''
  if (!ta) {
    editing.value.content_md = md + snippet
    return
  }
  const start = ta.selectionStart ?? md.length
  const end = ta.selectionEnd ?? start
  editing.value.content_md = md.slice(0, start) + snippet + md.slice(end)
  void nextTick(() => {
    ta.focus()
    const pos = start + snippet.length
    ta.setSelectionRange(pos, pos)
  })
}

/** 单张图：优先 R2 图床返回 URL，未启用时降级压缩 data URL 直接嵌正文 */
async function toImageAsset(
  file: File,
  currentSession: number,
  uploadToken: string,
): Promise<{ url: string; width: number; height: number } | null> {
  const asset = await fileToPhotoBlobWithDimensions(file)
  if (currentSession !== sessionId) return null
  try {
    const url = await uploadImage(uploadToken, asset.blob)
    return { url, width: asset.width, height: asset.height }
  } catch (error) {
    if (currentSession !== sessionId) return null
    if (error instanceof ApiError && error.status === 503) {
      const fallback = await fileToPhotoDataUrlWithDimensions(file)
      return { url: fallback.dataUrl, width: fallback.width, height: fallback.height }
    }
    throw error
  }
}

async function insertImages(files: File[]): Promise<void> {
  if (!loggedIn.value || files.length === 0 || editorBusy.value || editorLoading.value) return
  const currentSession = sessionId
  const uploadToken = token.value
  imageBusy.value = true
  message.value = ''
  try {
    for (const file of files) {
      const asset = await toImageAsset(file, currentSession, uploadToken)
      if (currentSession !== sessionId || asset === null) return
      const sizeTitle = markdownImageSizeTitle(asset.width, asset.height)
      insertAtCursor(`\n![图片](${asset.url} "${sizeTitle}")\n`)
    }
  } catch (error) {
    if (currentSession === sessionId) message.value = error instanceof Error ? error.message : '图片读取失败'
  } finally {
    if (currentSession === sessionId) imageBusy.value = false
  }
}

function onImageInput(event: Event): void {
  void insertImages(imageFilesFrom((event.target as HTMLInputElement).files))
  ;(event.target as HTMLInputElement).value = ''
}

function onContentPaste(event: ClipboardEvent): void {
  const files = imageFilesFrom(event.clipboardData?.files)
  if (files.length > 0) {
    event.preventDefault()
    void insertImages(files)
  }
}

function onEditorDrop(event: DragEvent): void {
  const files = imageFilesFrom(event.dataTransfer?.files)
  if (files.length > 0) {
    event.preventDefault()
    void insertImages(files)
    return
  }
  // 拖的不是图片：落在正文输入框里交给浏览器原生插入文本/链接；
  // 落在容器空白处拦掉默认导航，防止页面被拖入的 URI 带走、丢失未保存内容
  if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
}

/** 登录身份：couple 口令 → 各自只看自己的文章；管理令牌 → 全部 */
const myAuthor = ref<CoupleAuthor | 'all' | 'unknown'>('unknown')
const route = useRoute()
const GuestbookModerationPanel = defineAsyncComponent(() => import('@/components/guestbook/GuestbookModerationPanel.vue'))
const deleteGuestbookMessage = computed(() => {
  if (!loggedIn.value || myAuthor.value !== 'all' || route.query.moderation !== '1') return null
  const currentSession = sessionId
  return (id: number) => {
    if (disposed || currentSession !== sessionId || route.query.moderation !== '1') throw new Error('审核会话已结束')
    return adminDeleteGuestbook(token.value, id)
  }
})
const myPosts = computed(() =>
  myAuthor.value === 'all' || myAuthor.value === 'unknown' ? posts.value : posts.value.filter((p) => p.author === myAuthor.value),
)
const whoLabel = computed(() =>
  myAuthor.value === 'unknown' ? '身份待确认' : myAuthor.value === 'all' ? '管理员' : myAuthor.value === 'tangwz' ? 'Tangwz' : 'Lixq',
)

// ---------- 系统设置（头像/城市/公告/此刻） ----------
const siteSettings = useSiteSettings()
const settingsReady = useSiteSettingsReady()
const coupleProfile = useCoupleProfile()
const settingsLoading = ref(false)
const settingsForm = ref<SiteSettings>({
  tangwz_avatar: '',
  lixq_avatar: '',
  tangwz_city: '',
  lixq_city: '',
  notice: '',
  now_text: '',
})
const settingsResult = ref('')
const settingsNotice = ref('')
const settingsMessage = computed(() => [
  settingsResult.value, settingsNotice.value,
  settingsResult.value && hasPendingSettingsEdits() && '还有未保存的修改',
].filter(Boolean).join('；'))
const settingsSaving = ref(false)
const avatarRequests = ref(new Map<'tangwz' | 'lixq', symbol>())
let settingsBaseline = ''
let settingsBaselineFields: SiteSettings = { ...settingsForm.value }
let settingsServerBaseline: Partial<SiteSettings> = {}

/** 头像回落情侣槽位镜像，城市留空表示自动定位。 */
function loadSettingsForm(): void {
  settingsForm.value = {
    tangwz_avatar: siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || tangwzConfig.avatar,
    lixq_avatar: siteSettings.value?.lixq_avatar || coupleProfile.value?.avatar2 || '',
    tangwz_city: siteSettings.value?.tangwz_city ?? '',
    lixq_city: siteSettings.value?.lixq_city ?? '',
    notice: siteSettings.value?.notice || blogConfig.notice,
    now_text: siteSettings.value?.now_text || blogConfig.now,
  }
  settingsBaseline = JSON.stringify(settingsForm.value)
  settingsBaselineFields = { ...settingsForm.value }
  settingsServerBaseline = siteSettings.value ? { ...siteSettings.value } : {}
}

// 直开 /admin 时站点设置可能晚于本组件加载，到达后重预填
watch(siteSettings, () => {
  if (!settingsSaving.value && JSON.stringify(settingsForm.value) === settingsBaseline) loadSettingsForm()
})
// 头像兜底链的第二环（情侣槽位镜像）同样可能晚到，晚到且表单未改动时重预填，
// 否则保存公告会把预填的 config 默认头像当真实值提交，顶掉库里现值
watch(coupleProfile, () => {
  if (!settingsSaving.value && JSON.stringify(settingsForm.value) === settingsBaseline) loadSettingsForm()
})

async function prepareSettings(): Promise<void> {
  if (settingsLoading.value) return
  settingsLoading.value = true
  await loadSiteSettings()
  if (disposed) return
  settingsLoading.value = false
  if (!settingsReady.value) settingsNotice.value = '系统设置加载失败，请重试后再保存'
  else {
    if (JSON.stringify(settingsForm.value) === settingsBaseline) loadSettingsForm()
    settingsNotice.value = ''
  }
}

function hasPendingSettingsEdits(): boolean {
  return avatarRequests.value.size > 0 || (settingsBaseline !== '' && JSON.stringify(settingsForm.value) !== settingsBaseline)
}

async function saveSettings(): Promise<void> {
  if (!loggedIn.value || myAuthor.value === 'unknown' || settingsSaving.value || !settingsReady.value || avatarRequests.value.size) return
  const currentSession = sessionId
  const formAtSave = { ...settingsForm.value }
  settingsSaving.value = true
  settingsNotice.value = ''
  settingsResult.value = ''
  try {
    // 按登录身份提交：头像/城市各自只能改自己的，公告/此刻全站共用。
    // 头像只在用户真的改过时才提交——预填兜底值（config 相对路径/历史值）原样提交既会意外覆盖镜像，也会被服务端白名单拒掉
    const payload: Partial<SiteSettings> = {}
    const fields: (keyof SiteSettings)[] = ['notice', 'now_text']
    if (myAuthor.value !== 'lixq') fields.push('tangwz_avatar', 'tangwz_city')
    if (myAuthor.value !== 'tangwz') fields.push('lixq_avatar', 'lixq_city')
    for (const field of fields) {
      if (formAtSave[field] !== settingsBaselineFields[field]) payload[field] = formAtSave[field].trim()
    }
    if (Object.keys(payload).length === 0) {
      settingsNotice.value = '系统设置没有改动'
      return
    }
    const expected: Partial<SiteSettings> = {}
    for (const field of Object.keys(payload) as Array<keyof SiteSettings>) {
      expected[field] = settingsServerBaseline[field] ?? ''
    }
    await saveSiteSettings(token.value, payload, expected)
    if (currentSession !== sessionId) return
    applySiteSettings(payload)
    // 服务端已把头像镜像进情侣空间槽位，同步本地共享副本（/love 页即时生效）
    const profileSynced = payload.tangwz_avatar !== undefined || payload.lixq_avatar !== undefined
      ? await refreshCoupleProfile() : true
    if (currentSession !== sessionId) return
    for (const field of Object.keys(payload) as Array<keyof SiteSettings>) {
      const submitted = payload[field]
      if (submitted !== undefined) {
        if (settingsForm.value[field] === formAtSave[field]) settingsForm.value[field] = submitted
        settingsBaselineFields[field] = submitted
        settingsServerBaseline[field] = submitted
      }
    }
    settingsBaseline = JSON.stringify(settingsBaselineFields)
    settingsResult.value = profileSynced
      ? '本次提交的系统设置已保存'
      : '头像已保存，但公开头像状态刷新失败；其他设置已生效，请稍后重试'
  } catch (error) {
    if (currentSession === sessionId) settingsNotice.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    if (currentSession === sessionId) settingsSaving.value = false
  }
}

async function onAvatarPick(slot: 'tangwz' | 'lixq', event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!loggedIn.value || myAuthor.value === 'unknown' || !file) return
  const currentSession = sessionId
  const requestId = Symbol()
  avatarRequests.value.set(slot, requestId)
  const current = () => currentSession === sessionId && avatarRequests.value.get(slot) === requestId
  settingsNotice.value = ''
  settingsResult.value = ''
  try {
    const dataUrl = await fileToSquircleDataUrl(file)
    if (!current()) return
    if (slot === 'tangwz') settingsForm.value.tangwz_avatar = dataUrl
    else settingsForm.value.lixq_avatar = dataUrl
  } catch {
    if (current()) settingsNotice.value = '图片读取失败'
  } finally {
    if (current()) avatarRequests.value.delete(slot)
  }
}

async function login(preset?: string): Promise<void> {
  if (disposed || authenticating.value) return
  const candidate = (preset ?? tokenInput.value).trim()
  if (!candidate) {
    authError.value = '请输入管理令牌'
    return
  }
  authenticating.value = true
  const currentSession = ++sessionId
  const storedTokenAtStart = safeStorage.get(TOKEN_KEY)
  const legacyTokenAtStart = safeStorage.get(LEGACY_TOKEN_KEY)
  authError.value = ''
  try {
    // 列表仍由服务端鉴权；身份探测失败不能恢复其他身份留在本机的草稿。
    const probeIdentity = async (): Promise<CoupleAuthor | null | 'unknown'> => {
      try {
        return await coupleCheckAuth(candidate)
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 300))
        try {
          return await coupleCheckAuth(candidate)
        } catch {
          return 'unknown'
        }
      }
    }
    const [nextPosts, who] = await Promise.all([
      adminListPosts(candidate),
      probeIdentity(),
    ])
    if (currentSession !== sessionId) return
    if (safeStorage.get(TOKEN_KEY) !== storedTokenAtStart || safeStorage.get(LEGACY_TOKEN_KEY) !== legacyTokenAtStart) {
      authError.value = '其他标签页已更新登录状态，请刷新后重试'
      return
    }
    posts.value = nextPosts
    // 解析登录身份：情侣口令只管理自己的文章，管理令牌看全部
    myAuthor.value = who ?? 'all'
    token.value = candidate
    safeStorage.set(TOKEN_KEY, candidate)
    safeStorage.remove(LEGACY_TOKEN_KEY)
    loggedIn.value = true
    tokenInput.value = ''
    authError.value = ''
    restoreDraft()
    if (myAuthor.value === 'unknown') message.value = '身份暂未确认，本机草稿暂不可用，请及时保存到服务器或稍后重新登录。'
  } catch (error) {
    if (currentSession !== sessionId) return
    if (error instanceof ApiError && error.status === 401) {
      // 凭据失效：清干净本地状态，让用户重新输入
      token.value = ''
      myAuthor.value = 'unknown'
      posts.value = []
      if (safeStorage.get(TOKEN_KEY) === storedTokenAtStart && safeStorage.get(LEGACY_TOKEN_KEY) === legacyTokenAtStart) {
        if (storedTokenAtStart === candidate) safeStorage.remove(TOKEN_KEY)
        if (legacyTokenAtStart === candidate) safeStorage.remove(LEGACY_TOKEN_KEY)
      }
      authError.value = error.message
    } else {
      authError.value = error instanceof Error ? error.message : '登录失败'
    }
  } finally {
    if (currentSession === sessionId) authenticating.value = false
  }
}

function logout(): void {
  if (!persistDraft() || !confirmDiscardExistingChanges() || !confirmUnsavedSettings()) return
  sessionId++
  editorRequestId++
  window.clearTimeout(draftTimer)
  const logoutToken = token.value
  if (safeStorage.get(TOKEN_KEY) === logoutToken) safeStorage.remove(TOKEN_KEY)
  if (safeStorage.get(LEGACY_TOKEN_KEY) === logoutToken) {
    safeStorage.remove(LEGACY_TOKEN_KEY)
  }
  token.value = ''
  loggedIn.value = false
  authenticating.value = false
  saving.value = false
  deleting.value = false
  imageBusy.value = false
  editorLoading.value = false
  settingsSaving.value = false
  avatarRequests.value.clear()
  posts.value = []
  myAuthor.value = 'unknown'
  draftSnapshot = null
  restoredDraftSnapshot = null
  tokenInput.value = ''
  editing.value = { title: '', summary: '', tags: '', content_md: '', status: 'draft' }
  savedSlug.value = ''
  savedEditorSnapshot.value = editorSnapshot()
  message.value = ''
  authError.value = ''
  settingsNotice.value = ''
  settingsResult.value = ''
  loadSettingsForm()
}

function clearEditor(leavingExisting: boolean): void {
  editorRequestId++
  editorLoading.value = false
  savedSlug.value = ''
  editing.value = { title: '', summary: '', tags: '', content_md: '', status: 'draft' }
  savedEditorSnapshot.value = editorSnapshot()
  restoredDraftSnapshot = null
  message.value = ''
  window.clearTimeout(draftTimer)
  if (leavingExisting || !storeDraft(null)) restoreDraft()
}

function resetEditor(): void {
  if (saving.value || imageBusy.value) return
  if (!confirmResetEditor()) return
  clearEditor(editingExisting.value)
}

// ---------- 写作辅助：Ctrl+S 保存 + 未发布草稿自动暂存（防误关丢稿） ----------
const DRAFT_KEY = 'tangwz:post-draft'
const draftKey = computed(() => `${DRAFT_KEY}:${myAuthor.value}`)
let draftTimer: number | undefined
let draftSnapshot: string | null = null
let restoredDraftSnapshot: string | null = null

function storeDraft(raw: string | null): boolean {
  if (myAuthor.value === 'unknown') return false
  const key = draftKey.value
  const stored = safeStorage.get(key)
  if (stored !== draftSnapshot) {
    if (!draftSemanticallyEqual(stored, draftSnapshot)) return false
    draftSnapshot = stored
  }
  if (raw === draftSnapshot || draftSemanticallyEqual(raw, draftSnapshot)) return true
  if (raw === null) safeStorage.remove(key)
  else if (!safeStorage.set(key, raw)) return false
  draftSnapshot = raw
  return true
}

function hasDraftText(fields: Record<string, unknown>): boolean {
  return [fields.title, fields.content_md, fields.summary, fields.tags, fields.slug]
    .some(value => typeof value === 'string' && value.trim().length > 0)
}

function draftSemanticallyEqual(left: string | null, right: string | null): boolean {
  if (!left || !right) return false
  try {
    const leftFields = JSON.parse(left) as Record<string, unknown>
    const rightFields = JSON.parse(right) as Record<string, unknown>
    return ['slug', 'title', 'summary', 'tags', 'content_md', 'status']
      .every(field => (leftFields[field] ?? (field === 'status' ? 'draft' : '')) === (rightFields[field] ?? (field === 'status' ? 'draft' : '')))
  } catch {
    return false
  }
}

function persistDraft(): boolean {
  window.clearTimeout(draftTimer)
  const value = editing.value
  if (!loggedIn.value || editingExisting.value) return true
  if (restoredDraftSnapshot !== null && editorSnapshot(value) === restoredDraftSnapshot) return true
  if (!hasDraftText(value)) {
    if (storeDraft(null)) restoredDraftSnapshot = null
    return true
  }
  if (!storeDraft(JSON.stringify(value))) {
    message.value = myAuthor.value !== 'unknown' && safeStorage.get(draftKey.value) !== draftSnapshot
      ? '其他标签页已更改草稿，本页未暂存，请先保存到服务器再切换文章'
      : '无法暂存当前新稿，请先保存到服务器再切换文章'
    return false
  }
  restoredDraftSnapshot = null
  return true
}

function confirmDiscardExistingChanges(): boolean {
  if (!hasUnsavedExistingChanges.value) return true
  return window.confirm('当前文章有未保存修改，确定放弃这些修改吗？')
}

function confirmResetEditor(): boolean {
  if (!confirmDiscardExistingChanges()) return false
  if (editingExisting.value || !hasDraftText(editing.value)) return true
  const persisted = persistDraft()
  const message = persisted
    ? '当前新稿尚未发布，确定清空并新建吗？'
    : '当前新稿暂存失败，确定放弃本页内容并新建吗？'
  return window.confirm(message)
}

function canLeaveEditor(): boolean {
  if (editorBusy.value) {
    message.value = '正在处理文章，请稍候再离开'
    return false
  }
  return persistDraft() && confirmDiscardExistingChanges() && confirmUnsavedSettings()
}

function hasUnsavedSettings(): boolean {
  return loggedIn.value && (settingsSaving.value || hasPendingSettingsEdits())
}

function confirmUnsavedSettings(): boolean {
  return !hasUnsavedSettings() || window.confirm('系统设置有未保存修改，确定放弃并离开吗？')
}

function beforeUnload(event: BeforeUnloadEvent): void {
  const draftSaved = persistDraft()
  if (editorBusy.value || !draftSaved || hasUnsavedExistingChanges.value || hasUnsavedSettings()) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onBeforeRouteLeave(() => canLeaveEditor())

/** 新稿按身份暂存；自定义 slug 不代表已经保存到服务器。 */
watch(
  editing,
  () => {
    window.clearTimeout(draftTimer)
    if (loggedIn.value) draftTimer = window.setTimeout(persistDraft, 400)
  },
  { deep: true },
)

/** 进页面时若上次有没发出去的草稿，静默恢复 */
function restoreDraft(): void {
  restoredDraftSnapshot = null
  if (myAuthor.value === 'unknown') return
  draftSnapshot = safeStorage.get(draftKey.value)
  const raw = draftSnapshot ?? (myAuthor.value === 'all' ? safeStorage.get(DRAFT_KEY) : null)
  if (!raw) return
  try {
    const draft: unknown = JSON.parse(raw)
    if (!draft || typeof draft !== 'object') return
    const fields = draft as Record<string, unknown>
    if (typeof fields.title === 'string' && typeof fields.content_md === 'string' && hasDraftText(fields)) {
      editing.value = {
        slug: typeof fields.slug === 'string' ? fields.slug : '',
        title: fields.title,
        content_md: fields.content_md,
        summary: typeof fields.summary === 'string' ? fields.summary : '',
        tags: typeof fields.tags === 'string' ? fields.tags : '',
        status: 'draft',
      }
      savedSlug.value = ''
      restoredDraftSnapshot = editorSnapshot()
      message.value = '已恢复上次未发布的草稿'
      if (draftSnapshot === null && storeDraft(JSON.stringify(editing.value)) && safeStorage.get(DRAFT_KEY) === raw) {
        safeStorage.remove(DRAFT_KEY)
      }
    }
  } catch {
    storeDraft(null)
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    if (!loggedIn.value) return
    if (event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (event.repeat || editorBusy.value || editorLoading.value) return
    if (editing.value.title?.trim() && editing.value.content_md?.trim()) {
      void save(updatingOriginal.value && editing.value.status === 'published' ? 'published' : 'draft')
    } else {
      message.value = '标题和内容齐了才能保存（Ctrl+S）'
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('pagehide', persistDraft)
  window.addEventListener('beforeunload', beforeUnload)
  loadSettingsForm()
  void prepareSettings()
  const saved = safeStorage.get(TOKEN_KEY) ?? safeStorage.get(LEGACY_TOKEN_KEY)
  if (saved) {
    // 自动登录成功后由 login() 尾部恢复草稿；此处仅预填系统设置
    void login(saved)
  }
})

onUnmounted(() => {
  persistDraft()
  disposed = true
  sessionId++
  editorRequestId++
  window.clearTimeout(draftTimer)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('pagehide', persistDraft)
  window.removeEventListener('beforeunload', beforeUnload)
})

const editorLoading = ref(false)

async function loadEditor(slug: string): Promise<void> {
  if (!loggedIn.value || editorBusy.value || editorLoading.value) return
  if (!persistDraft() || !confirmDiscardExistingChanges()) return
  const requestId = ++editorRequestId
  editorLoading.value = true
  try {
    const post = await adminGetPost(token.value, slug)
    if (requestId !== editorRequestId) return
    savedSlug.value = post.slug
    editing.value = post
    savedEditorSnapshot.value = editorSnapshot(post)
    message.value = ''
  } catch (error) {
    if (requestId !== editorRequestId) return
    message.value = error instanceof Error ? error.message : '加载失败'
  } finally {
    if (requestId === editorRequestId) editorLoading.value = false
  }
}

function postRevision(post?: Partial<AdminPostRevision>): AdminPostRevision | null {
  const { id, updated_at } = post ?? {}
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null
  if (typeof updated_at !== 'number' || !Number.isSafeInteger(updated_at) || updated_at < 0) return null
  return { id, updated_at }
}

async function save(status: 'published' | 'draft'): Promise<void> {
  if (!loggedIn.value || editorBusy.value || editorLoading.value) return
  if (!editing.value.title?.trim() || !editing.value.content_md?.trim()) {
    message.value = '标题和内容不能为空'
    return
  }
  saving.value = true
  editorRequestId++
  const currentSession = sessionId
  const isUpdate = updatingOriginal.value
  const expected = isUpdate ? postRevision(editing.value) : null
  if (isUpdate && !expected) {
    saving.value = false
    message.value = '文章版本信息无效，请重新打开文章后再保存'
    return
  }
  const submitted = {
    slug: editing.value.slug || '',
    title: editing.value.title ?? '',
    summary: editing.value.summary ?? '',
    content_md: editing.value.content_md ?? '',
    tags: editing.value.tags ?? '',
    status,
  }
  const savingNewDraft = !editingExisting.value
  message.value = ''
  try {
    const result = await adminSavePost(token.value, {
      intent: isUpdate ? 'update' : 'create',
      ...(expected ? { expected_post_id: expected.id, expected_updated_at: expected.updated_at } : {}),
      ...submitted,
    })
    if (currentSession !== sessionId) return
    savedSlug.value = result.slug
    editing.value = { ...editing.value, slug: result.slug, status, id: result.id, updated_at: result.updated_at }
    savedEditorSnapshot.value = editorSnapshot({ ...submitted, slug: result.slug })
    window.clearTimeout(draftTimer)
    message.value = `已保存（${status === 'draft' ? '草稿' : '已发布'}）`
    if (savingNewDraft && myAuthor.value !== 'unknown' && !storeDraft(null) && safeStorage.get(draftKey.value) !== null) {
      message.value += '，检测到其他标签页草稿，已保留'
    }
    try {
      const refreshed = await adminListPosts(token.value)
      if (currentSession === sessionId) posts.value = refreshed
    } catch {
      if (currentSession === sessionId) message.value += '，文章列表刷新失败，请稍后重新进入后台'
    }
  } catch (error) {
    if (currentSession !== sessionId) return
    message.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    if (currentSession === sessionId) saving.value = false
  }
}

async function remove(slug: string): Promise<void> {
  if (!loggedIn.value || editorBusy.value || editorLoading.value) return
  const removingCurrent = updatingOriginal.value && savedSlug.value === slug
  const discardEditedArticle = removingCurrent && hasUnsavedExistingChanges.value
  const confirmation = discardEditedArticle
    ? `确定删除「${slug}」并放弃当前文章未保存的修改吗？`
    : `确定删除「${slug}」？`
  if (!window.confirm(confirmation)) return
  const expected = postRevision(savedSlug.value === slug ? editing.value : posts.value.find(post => post.slug === slug))
  if (!expected) {
    message.value = '文章版本信息无效，请重新打开文章后再删除'
    return
  }
  const currentSession = sessionId
  deleting.value = true
  try {
    await adminDeletePost(token.value, slug, expected)
    if (currentSession !== sessionId) return
    if (removingCurrent) {
      clearEditor(true)
    }
    posts.value = posts.value.filter(post => post.slug !== slug)
    try {
      const refreshed = await adminListPosts(token.value)
      if (currentSession === sessionId) posts.value = refreshed
    } catch {
      if (currentSession === sessionId) message.value = '文章已删除，列表暂未刷新，请稍后重新进入后台'
    }
  } catch (error) {
    if (currentSession === sessionId) message.value = error instanceof Error ? error.message : '删除失败'
  } finally {
    if (currentSession === sessionId) deleting.value = false
  }
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="admin-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <!-- 登录前 -->
      <form v-if="!loggedIn" class="login glass enter-blur" style="--d: 0.1s" @submit.prevent="login()">
        <h1 class="login-title">后台管理</h1>
        <p class="login-sub">输入管理令牌以编辑文章</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          autocomplete="current-password"
          aria-label="管理令牌"
          :disabled="authenticating"
          placeholder="管理令牌"
        />
        <p v-if="authError" class="error" role="alert">{{ authError }}</p>
        <button class="btn primary" type="submit" :disabled="authenticating">
          {{ authenticating ? '登录中…' : '进入后台' }}
        </button>
      </form>

      <!-- 登录后 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <h1 class="admin-title">
            文章管理
            <span class="who-chip">{{ whoLabel }}</span>
          </h1>
          <div class="header-actions">
            <button class="btn ghost" type="button" :disabled="editorBusy" @click="resetEditor">新建</button>
            <button class="btn ghost" type="button" :disabled="editorBusy || settingsSaving" @click="logout">退出</button>
          </div>
        </header>

        <p v-if="message" class="message enter" role="status">{{ message }}</p>

        <!-- The route hint is not authorization. Unknown identities cannot mount
             local profile management, and logout tears down pending child work. -->
        <HomeManagementEntry v-if="myAuthor !== 'unknown'" :key="`${sessionId}-${myAuthor}`" :author="myAuthor" />
        <GuestbookModerationPanel v-if="deleteGuestbookMessage" :key="sessionId" :delete-message="deleteGuestbookMessage" />

        <!-- 系统设置：头像按登录身份只显示自己的，公告/此刻全站共用 -->
        <section v-if="myAuthor !== 'unknown'" class="settings glass enter" style="--d: 0.16s">
          <h2 class="section-title">系统设置</h2>
          <p v-if="myAuthor !== 'all'" class="section-hint">
            已登录 {{ whoLabel }}，只能更换自己的头像；公告与此刻为全站共用
          </p>
          <div class="settings-avatars">
            <div v-if="myAuthor !== 'lixq'" class="avatar-pick">
              <img v-if="settingsForm.tangwz_avatar" :src="settingsForm.tangwz_avatar" alt="" />
              <span v-else class="pick-empty">Tangwz 头像<br />点击上传</span>
              <label class="pick-actions">
                <input type="file" accept="image/*" aria-label="更换 Tangwz 头像" :disabled="!settingsReady" @change="onAvatarPick('tangwz', $event)" />
                更换
              </label>
            </div>
            <div v-if="myAuthor !== 'tangwz'" class="avatar-pick">
              <img v-if="settingsForm.lixq_avatar" :src="settingsForm.lixq_avatar" alt="" />
              <span v-else class="pick-empty">Lixq 头像<br />点击上传</span>
              <label class="pick-actions">
                <input type="file" accept="image/*" aria-label="更换 Lixq 头像" :disabled="!settingsReady" @change="onAvatarPick('lixq', $event)" />
                更换
              </label>
            </div>
            <div class="settings-fields">
              <label class="setting">
                <span class="setting-label">天气城市（各自主页显示各自的）</span>
                <input
                  v-if="myAuthor !== 'lixq'"
                  v-model="settingsForm.tangwz_city"
                  class="field"
                  :disabled="!settingsReady"
                  placeholder="如：北京"
                />
                <input v-else v-model="settingsForm.lixq_city" class="field" :disabled="!settingsReady" placeholder="如：上海" />
              </label>
              <label class="setting">
                <span class="setting-label">博客侧栏公告</span>
                <input v-model="settingsForm.notice" class="field" :disabled="!settingsReady" placeholder="欢迎来到我的小世界" />
              </label>
              <label class="setting">
                <span class="setting-label">此刻</span>
                <input v-model="settingsForm.now_text" class="field" :disabled="!settingsReady" placeholder="正在慢慢打理这座小岛。" />
              </label>
            </div>
          </div>
          <div class="settings-actions">
            <button class="btn primary" type="button" :disabled="settingsSaving || !settingsReady || avatarRequests.size > 0" @click="saveSettings">
              {{ avatarRequests.size ? '处理头像中…' : '保存系统设置' }}
            </button>
            <button v-if="!settingsReady" class="btn ghost" type="button" :disabled="settingsLoading" @click="prepareSettings">
              {{ settingsLoading ? '加载中…' : '重试加载' }}
            </button>
            <span v-if="settingsMessage" class="settings-message" role="status">{{ settingsMessage }}</span>
          </div>
        </section>

        <div class="workspace">
          <!-- 编辑器 -->
          <section
            class="editor glass enter"
            style="--d: 0.16s"
            @dragover.prevent
            @drop="onEditorDrop"
          >
            <input v-model="editing.title" class="field" placeholder="标题" :disabled="editorBusy || editorLoading" />
            <div class="field-row">
              <input v-model="editing.slug" class="field" placeholder="slug（留空自动生成）" :disabled="editorBusy || editorLoading" />
              <input v-model="editing.tags" class="field" placeholder="标签，逗号分隔" :disabled="editorBusy || editorLoading" />
            </div>
            <textarea v-model="editing.summary" class="field" rows="2" placeholder="摘要（列表里展示）" :disabled="editorBusy || editorLoading"></textarea>
            <textarea
              ref="contentRef"
              v-model="editing.content_md"
              class="field content"
              :disabled="editorBusy || editorLoading"
              placeholder="正文，支持 Markdown（可粘贴截图、拖图片进来）"
              @paste="onContentPaste"
            ></textarea>
            <div class="editor-actions">
              <button
                class="btn ghost"
                type="button"
                :disabled="editorBusy || editorLoading"
                @click="imageInputRef?.click()"
              >
                {{ imageBusy ? '处理中…' : '图片' }}
              </button>
              <button class="btn ghost" type="button" :disabled="editorBusy || editorLoading" @click="save('draft')">
                存草稿
              </button>
              <button class="btn primary" type="button" :disabled="editorBusy || editorLoading" @click="save('published')">
                发布
              </button>
              <span v-if="editing.slug" class="slug-hint">/blog/{{ editing.slug }}</span>
            </div>
            <input
              ref="imageInputRef"
              type="file"
              accept="image/*"
              multiple
              hidden
              @change="onImageInput"
            />
          </section>

          <!-- 文章列表（按登录身份过滤） -->
          <aside class="post-list glass enter" style="--d: 0.24s">
            <h2 class="list-title">
              {{ myAuthor === 'all' ? '全部文章' : '我的文章' }}（{{ myPosts.length }}）
            </h2>
            <p v-if="myPosts.length === 0" class="list-empty">还没有文章</p>
            <ul>
              <li v-for="post in myPosts" :key="post.slug" class="list-item">
                <div class="item-info">
                  <span class="item-title">{{ post.title }}</span>
                  <span class="item-meta">
                    {{ post.status === 'draft' ? '草稿' : '已发布' }} · {{ formatDate(post.updated_at) }}
                  </span>
                </div>
                <div class="item-actions">
                  <button class="btn tiny" type="button" :disabled="editorBusy || editorLoading" @click="loadEditor(post.slug)">
                    {{ editorLoading ? '加载中…' : '编辑' }}
                  </button>
                  <button class="btn tiny danger" type="button" :disabled="editorBusy || editorLoading" @click="remove(post.slug)">删除</button>
                </div>
              </li>
            </ul>
          </aside>
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.admin-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 6vh 16px calc(5vh + env(safe-area-inset-bottom, 0px));
}

.container {
  width: min(1080px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 20px;
}

.back {
  justify-self: start;
  font-size: 13.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.back:hover {
  color: var(--text-strong);
}

.login {
  width: min(420px, 100%);
  margin: 8vh auto 0;
  padding: 36px 32px;
  display: grid;
  gap: 14px;
  text-align: center;
}

.login-title {
  font-size: 24px;
  color: var(--text-strong);
}

.login-sub {
  font-size: 13.5px;
  color: var(--text-dim);
  margin-bottom: 6px;
}

.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* ---------- 系统设置 ---------- */
.settings {
  padding: 22px 26px;
  display: grid;
  gap: 16px;
}

.section-hint {
  margin-top: -8px;
  font-size: 12.5px;
  color: var(--text-dim);
}

.who-chip {
  display: inline-block;
  vertical-align: middle;
  margin-left: 10px;
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--accent);
  background: rgba(129, 140, 248, 0.14);
  border: 1px solid rgba(129, 140, 248, 0.3);
}

.settings-avatars {
  display: flex;
  align-items: flex-start;
  gap: 30px;
}

.avatar-pick {
  display: grid;
  justify-items: center;
  gap: 6px;
}

.avatar-pick img {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.pick-empty {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  border: 1px dashed rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.05);
  font-size: 11px;
  color: var(--text-dim);
  text-align: center;
  line-height: 1.5;
}

.pick-actions {
  position: relative;
  font-size: 12px;
  color: var(--accent);
  cursor: pointer;
}

.pick-actions input {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
}

.pick-actions:has(input:focus-visible) {
  outline: 2px solid var(--accent-soft);
  outline-offset: 3px;
}

.settings-fields {
  flex: 1;
  display: grid;
  gap: 12px;
  min-width: 220px;
}

.setting {
  display: grid;
  gap: 6px;
}

.setting-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

.settings-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.settings-message {
  font-size: 13px;
  color: #6ee7b7;
}

.admin-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-strong);
}

.header-actions {
  display: flex;
  gap: 10px;
}

.message {
  padding: 10px 16px;
  border-radius: 12px;
  background: rgba(129, 140, 248, 0.12);
  border: 1px solid rgba(129, 140, 248, 0.25);
  color: var(--text-normal);
  font-size: 13.5px;
}

.error {
  color: #fca5a5;
  font-size: 13px;
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr);
  gap: 20px;
  align-items: start;
}

.editor,
.post-list {
  padding: 24px 26px;
  display: grid;
  gap: 12px;
}

.editor {
  align-content: start;
}

.field {
  width: 100%;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(2, 6, 23, 0.25);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--text-strong);
}

.field::placeholder {
  color: var(--text-dim);
}

.field:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

textarea.field {
  resize: vertical;
  line-height: 1.7;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.field.content {
  min-height: 320px;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 13.5px;
}

.editor-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.slug-hint {
  font-size: 12.5px;
  color: var(--text-dim);
}

.btn {
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.btn:hover:not(:disabled) {
  background: var(--glass-hover);
  transform: translateY(-1px);
}

.btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.btn.primary {
  background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef);
  border-color: rgba(255, 255, 255, 0.25);
  color: #fff;
  font-weight: 600;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    0 6px 18px rgba(99, 102, 241, 0.4);
}

.btn.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.btn.tiny {
  padding: 4px 10px;
  font-size: 12px;
  border-radius: 9px;
}

.btn.danger:hover {
  color: #fca5a5;
  border-color: rgba(248, 113, 113, 0.4);
}

.list-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.list-empty {
  color: var(--text-dim);
  font-size: 13.5px;
}

.post-list ul {
  list-style: none;
  display: grid;
  gap: 10px;
}

.list-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.item-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.item-title {
  font-size: 14px;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-meta {
  font-size: 12px;
  color: var(--text-dim);
}

.item-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

@media (max-width: 860px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .admin-header {
    align-items: flex-start;
    gap: 12px;
  }

  .admin-title {
    font-size: 24px;
  }

  .settings,
  .editor,
  .post-list {
    padding-left: 16px;
    padding-right: 16px;
  }

  .settings-avatars {
    gap: 18px;
    flex-wrap: wrap;
  }

  .settings-actions,
  .header-actions {
    flex-wrap: wrap;
  }

  /* 手机上 slug/标签两框各占整行，正文编辑器少留内边距 */
  .field-row {
    grid-template-columns: 1fr;
  }

  .editor .field.content {
    font-size: 12.5px;
  }
}
</style>
