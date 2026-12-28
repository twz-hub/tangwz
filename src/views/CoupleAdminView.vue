<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import {
  coupleCheckAuth,
  ApiError,
  coupleCreateMoment,
  coupleCreateWish,
  coupleCreateDate,
  coupleDeleteDate,
  coupleDeleteMoment,
  coupleDeleteWish,
  coupleListAllMoments,
  coupleToggleWish,
  adminSaveCoupleProfile,
  fetchCoupleDates,
  fetchCoupleProfile,
  fetchCoupleWishes,
  type CoupleAuthor,
  type CoupleDate,
  type CoupleMoment,
  type CoupleProfile,
  type CoupleWish,
} from '@/lib/api'
import { coupleConfig } from '@/config'
import { applySiteSettings, loadSiteSettings, useSiteSettings } from '@/composables/useSiteSettings'
import { refreshCoupleProfile } from '@/composables/useCoupleProfile'
import BackTop from '@/components/BackTop.vue'
import DatePicker from '@/components/DatePicker.vue'
import Lightbox from '@/components/Lightbox.vue'
import { uploadImage } from '@/lib/api'
import { fileToPhotoBlob, fileToPhotoDataUrl, fileToSquircleDataUrl, imageFilesFrom, safeStorage } from '@/utils'
import { createCoupleAuthStorage } from '@/lib/couple-auth-storage'
import PageNav from '@/components/PageNav.vue'

// 口令与 /love 展示页共用同一个 localStorage key，一边解锁两边生效
const authStorage = createCoupleAuthStorage(safeStorage)
const siteSettings = useSiteSettings()
const token = ref('')
const author = ref<CoupleAuthor | null>(null)
const tokenInput = ref('')
const authError = ref('')
const loggedIn = ref(false)
const authenticating = ref(false)
let sessionId = 0

const moments = ref<CoupleMoment[]>([])
let momentsRevision = 0
const composerContent = ref('')
const composerImages = ref<string[]>([])
const imageInput = ref<HTMLInputElement>()
const composerError = ref('')
const imageError = ref('')
const posting = ref(false)
const postLeaveBlocked = ref(false)
const composerFeedback = computed(() => [
  postLeaveBlocked.value ? '动态正在发布，无法取消，请等待发布完成后再离开。' : '',
  composerError.value,
  imageError.value,
].filter(Boolean).join('；'))
const imageBusy = ref(false)
type ListLoadSource = 'initial' | 'date' | 'wish'
const listFailure = ref<ListLoadSource | null>(null)
const momentsLoadFailed = ref(false)
const actionMessage = ref('')
const message = computed(() => {
  const failures: string[] = []
  if (momentsLoadFailed.value) failures.push('动态列表')
  if (listFailure.value === 'initial') failures.push('纪念日/心愿')
  const notices: string[] = []
  if (failures.length) notices.push(`${failures.join('、')}加载失败，其他功能不受影响，可刷新重试`)
  if (listFailure.value === 'date' || listFailure.value === 'wish') {
    const added = listFailure.value === 'date' ? '纪念日' : '心愿'
    notices.push(`${added}已添加，列表刷新失败，请稍后重新进入管理`)
  }
  if (actionMessage.value) notices.push(actionMessage.value)
  return notices.join('；')
})
const removingMoments = ref<Set<number>>(new Set())

async function loadMoments(currentSession: number): Promise<void> {
  while (currentSession === sessionId) {
    const revision = momentsRevision
    const result = await coupleListAllMoments()
    if (currentSession !== sessionId) return
    if (revision !== momentsRevision) continue
    moments.value = result
    return
  }
}

/** 单张图：优先走 R2 图床（高质量、返回 URL、CDN 长缓存），未启用时降级压缩 data URL 入库 */
async function toStorableImage(file: File, currentSession: number): Promise<string> {
  const imageToken = token.value
  try {
    const blob = await fileToPhotoBlob(file)
    if (currentSession !== sessionId) return ''
    return await uploadImage(imageToken, blob)
  } catch (error) {
    if (currentSession !== sessionId) return ''
    if (error instanceof ApiError && error.status === 503) return fileToPhotoDataUrl(file)
    throw error
  }
}

/** 选图/粘贴/拖拽共用的入口：压缩后进待发列表（最多 4 张） */
async function addImages(files: File[]): Promise<void> {
  if (files.length === 0 || imageBusy.value || posting.value) return
  const currentSession = sessionId
  imageBusy.value = true
  imageError.value = ''
  try {
    for (const file of files) {
      if (composerImages.value.length >= 4) {
        imageError.value = '一条动态最多带 4 张图'
        break
      }
      const image = await toStorableImage(file, currentSession)
      if (currentSession !== sessionId) return
      composerImages.value.push(image)
      if (!composerContent.value.trim() && composerError.value === '写点动态或添加照片后再发布') composerError.value = ''
    }
  } catch (error) {
    if (currentSession === sessionId) imageError.value = error instanceof Error ? error.message : '图片读取失败'
  } finally {
    if (currentSession === sessionId) imageBusy.value = false
  }
}

function onImagePick(event: Event): void {
  void addImages(imageFilesFrom((event.target as HTMLInputElement).files))
  ;(event.target as HTMLInputElement).value = ''
}

function removeComposerImage(index: number): void {
  if (posting.value) return
  composerImages.value.splice(index, 1)
}

/** 直接粘贴截图 */
function onComposerPaste(event: ClipboardEvent): void {
  const files = imageFilesFrom(event.clipboardData?.files)
  if (files.length > 0) {
    event.preventDefault()
    if (imageBusy.value || posting.value) {
      imageError.value = '图片处理中，请完成后再添加'
      return
    }
    void addImages(files)
  }
}

/** 拖图片进来 */
function onComposerDrop(event: DragEvent): void {
  const files = imageFilesFrom(event.dataTransfer?.files)
  if (files.length > 0) {
    event.preventDefault()
    if (imageBusy.value || posting.value) {
      imageError.value = '图片处理中，请完成后再添加'
      return
    }
    void addImages(files)
    return
  }
  // 非图片拖放：输入框内交给浏览器原生插入，容器空白处拦掉默认导航
  if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
}

/** 我的动态：只管理自己发布的 */
const myMoments = computed(() => moments.value.filter((m) => m.author === author.value))

const whoLabel = computed(() => (author.value === 'lixq' ? 'Lixq' : 'Tangwz'))

// ---------- 空间设置（名字/头像/纪念日/情话） ----------
const profileForm = ref<CoupleProfile>({
  name1: '',
  name2: '',
  avatar1: '',
  avatar2: '',
  anniversary: '',
  quotes: '',
})
const profileResult = ref('')
const profileNotice = ref('')
const profileMessage = computed(() => [
  profileResult.value, profileNotice.value,
  profileResult.value && hasPendingProfileChanges() && '还有未保存的修改',
].filter(Boolean).join('；'))
const profileSaving = ref(false)
const profileReady = ref(false)
const profileLoading = ref(false)
const profileLoadError = ref(false)
let profileLoadId = 0
let profileLoadBaseline: CoupleProfile | null = null
const avatarRequests = ref(new Map<1 | 2, symbol>())
/** 预填基线：头像没被用户改过就不提交，防预填兜底值意外覆盖镜像/被服务端白名单拒绝 */
let profileBaselineFields: CoupleProfile = { ...profileForm.value }
let displayedProfile = profileBaselineFields
let serverProfile: Partial<CoupleProfile> = {}

/** 用当前生效值预填表单：后端 profile 优先，头像回落系统设置镜像（防止保存空值把另一表头像顶掉），最后 config 默认 */
async function loadProfileForm(currentSession: number): Promise<void> {
  if (profileLoading.value) return
  const requestId = ++profileLoadId
  profileLoading.value = true
  profileLoadError.value = false
  const loadBaseline = profileLoadBaseline ??= { ...profileForm.value }
  const formAtLoad = { ...profileForm.value }
  try {
    const p = await fetchCoupleProfile()
    if (currentSession !== sessionId || requestId !== profileLoadId) return
    const s = siteSettings.value
    const loadedProfile: CoupleProfile = {
      name1: p?.name1 || coupleConfig.names[0] || '',
      name2: p?.name2 || coupleConfig.names[1] || '',
      avatar1: p?.avatar1 || s?.tangwz_avatar || coupleConfig.avatars[0] || '',
      avatar2: p?.avatar2 || s?.lixq_avatar || coupleConfig.avatars[1] || '',
      anniversary: p?.anniversary || coupleConfig.anniversary,
      quotes: p?.quotes || coupleConfig.quotes.join('\n'),
    }
    for (const field of Object.keys(loadedProfile) as Array<keyof CoupleProfile>) {
      if (profileForm.value[field] === formAtLoad[field] &&
        profileForm.value[field] === loadBaseline[field]) {
        profileForm.value[field] = loadedProfile[field]
      }
    }
    serverProfile = { ...p }
    displayedProfile = loadedProfile
    profileBaselineFields = p ? loadedProfile : { ...loadedProfile, name1: '', name2: '', anniversary: '', quotes: '' }
    profileLoadBaseline = null
    profileReady.value = true
  } catch (error) {
    if (currentSession === sessionId && requestId === profileLoadId) profileLoadError.value = true
    throw error
  } finally {
    if (currentSession === sessionId && requestId === profileLoadId) profileLoading.value = false
  }
}

async function retryProfile(): Promise<void> {
  if (!loggedIn.value || profileLoading.value || profileReady.value) return
  try { await loadProfileForm(sessionId) } catch { /* The profile panel exposes the failure and retry action. */ }
}

async function saveProfile(): Promise<void> {
  if (!loggedIn.value || !author.value || !profileReady.value || profileLoading.value || profileSaving.value || avatarRequests.value.size) return
  const currentSession = sessionId
  const isTangwz = author.value === 'tangwz'
  profileResult.value = ''
  profileNotice.value = ''
  const myName = isTangwz ? profileForm.value.name1 : profileForm.value.name2
  if (!myName.trim()) {
    profileNotice.value = '自己的名字要填'
    return
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profileForm.value.anniversary)) {
    profileNotice.value = '纪念日格式应为 YYYY-MM-DD'
    return
  }
  // 按登录身份提交：名字/头像只能改自己的，纪念日/情话共同维护。
  // 头像只在改过时提交（预填兜底值原样提交会被白名单拒绝或顶掉镜像）
  const payload: Partial<CoupleProfile> = {}
  const expected: Partial<CoupleProfile> = {}
  const fields: (keyof CoupleProfile)[] = ['anniversary', 'quotes', isTangwz ? 'name1' : 'name2', isTangwz ? 'avatar1' : 'avatar2']
  for (const field of fields) {
    if (profileForm.value[field] === profileBaselineFields[field]) continue
    payload[field] = profileForm.value[field]
    expected[field] = serverProfile[field] ?? ''
  }
  if (Object.keys(payload).length === 0) {
    profileNotice.value = '空间设置没有改动'
    return
  }
  profileSaving.value = true
  try {
    await adminSaveCoupleProfile(token.value, payload, expected)
    if (currentSession !== sessionId) return
    for (const field of fields) {
      const submitted = payload[field]
      if (submitted !== undefined) serverProfile[field] = submitted.trim()
    }
    profileBaselineFields = { ...profileBaselineFields, ...payload }
    displayedProfile = { ...displayedProfile, ...payload }
    // 服务端已把头像镜像进系统设置，同步本地共享副本（Hub/个人主页即时生效）
    const savedAvatar = isTangwz ? payload.avatar1 : payload.avatar2
    let settingsSynced = true
    if (savedAvatar !== undefined) {
      settingsSynced = await loadSiteSettings()
      if (currentSession !== sessionId) return
      const field = isTangwz ? 'tangwz_avatar' : 'lixq_avatar'
      if (settingsSynced) applySiteSettings({ [field]: savedAvatar })
    }
    const profileSynced = await refreshCoupleProfile()
    if (currentSession !== sessionId) return
    profileResult.value = profileSynced && settingsSynced
      ? '本次提交的空间设置已保存'
      : '空间设置已保存，但公开档案或头像刷新失败；请稍后重试'
  } catch (error) {
    if (currentSession === sessionId) profileNotice.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    if (currentSession === sessionId) profileSaving.value = false
  }
}

/** 头像文件压成 256px 正方形 data URL 直接存库（小头像最省事，免对象存储） */
async function onAvatarPick(slot: 1 | 2, event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!loggedIn.value || !author.value || !file) return
  const currentSession = sessionId
  const requestId = Symbol()
  avatarRequests.value.set(slot, requestId)
  const current = () => currentSession === sessionId && avatarRequests.value.get(slot) === requestId
  profileNotice.value = ''
  profileResult.value = ''
  try {
    const dataUrl = await fileToSquircleDataUrl(file)
    if (!current()) return
    if (slot === 1) profileForm.value.avatar1 = dataUrl
    else profileForm.value.avatar2 = dataUrl
  } catch {
    if (current()) profileNotice.value = '图片读取失败'
  } finally {
    if (current()) avatarRequests.value.delete(slot)
  }
}

// ---------- 纪念日与心愿管理 ----------
const dates = ref<CoupleDate[]>([])
const wishes = ref<CoupleWish[]>([])
const dateForm = ref({ title: '', date: '', repeat: false })
let savedDateOptions = { date: '', repeat: false }
const wishForm = ref('')
const dateError = ref('')
const wishError = ref('')
let listRequestId = 0
let listRevision = 0

async function loadDatesWishes(currentSession = sessionId, source: ListLoadSource = 'initial'): Promise<void> {
  const requestId = ++listRequestId
  while (currentSession === sessionId && requestId === listRequestId) {
    const revision = listRevision
    let dateList: CoupleDate[]
    let wishList: CoupleWish[]
    try {
      [dateList, wishList] = await Promise.all([fetchCoupleDates(), fetchCoupleWishes()])
    } catch {
      if (currentSession !== sessionId || requestId !== listRequestId) return
      listFailure.value = source
      return
    }
    if (currentSession !== sessionId || requestId !== listRequestId) return
    // 读取期间完成了写入时重新读取，不能用旧快照撤销已经确认的操作。
    if (revision !== listRevision) continue
    dates.value = dateList
    wishes.value = wishList
    listFailure.value = null
    return
  }
}

/** 我的纪念日：只管理自己添加的 */
const myDates = computed(() => dates.value.filter((d) => d.author === author.value))

/** 我的心愿：只管理自己添加的 */
const myWishes = computed(() => wishes.value.filter((w) => w.author === author.value))

const wishAdding = ref(false)
const togglingWishes = ref<Set<number>>(new Set())
const dateAdding = ref(false)
const removingDates = ref<Set<number>>(new Set())
const removingWishes = ref<Set<number>>(new Set())

function onDateEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  void addDate()
}

function onWishEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  void addWish()
}

function onComposerKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.isComposing || event.keyCode === 229 || event.repeat) return
  event.preventDefault()
  void post()
}

async function addDate(): Promise<void> {
  if (dateAdding.value || !dateForm.value.title.trim() || !dateForm.value.date) {
    if (!dateAdding.value) dateError.value = '名称和日期都要填'
    return
  }
  const currentSession = sessionId
  const submitted = { ...dateForm.value }
  if (submitted.title.trim().length > 30) {
    dateError.value = '纪念日名称不能超过 30 字符'
    return
  }
  dateAdding.value = true
  dateError.value = ''
  try {
    await coupleCreateDate(token.value, submitted.title, submitted.date, submitted.repeat)
    if (currentSession !== sessionId) return
    savedDateOptions = { date: submitted.date, repeat: submitted.repeat }
    if (dateForm.value.title === submitted.title) dateForm.value.title = ''
    await loadDatesWishes(currentSession, 'date')
  } catch (error) {
    if (currentSession === sessionId) dateError.value = error instanceof Error ? error.message : '添加失败'
  } finally {
    if (currentSession === sessionId) dateAdding.value = false
  }
}

async function removeDate(id: number): Promise<void> {
  if (removingDates.value.has(id)) return
  const currentSession = sessionId
  removingDates.value.add(id)
  actionMessage.value = ''
  try {
    await coupleDeleteDate(token.value, id)
    if (currentSession !== sessionId) return
    ++listRevision
    dates.value = dates.value.filter((date) => date.id !== id)
  } catch (error) {
    if (currentSession === sessionId) actionMessage.value = error instanceof Error ? error.message : '删除失败'
  } finally {
    if (currentSession === sessionId) removingDates.value.delete(id)
  }
}

async function addWish(): Promise<void> {
  if (wishAdding.value) return
  if (!wishForm.value.trim()) {
    wishError.value = '先写下一个愿望再添加'
    return
  }
  const currentSession = sessionId
  const submitted = wishForm.value
  if (submitted.trim().length > 100) {
    wishError.value = '心愿不能超过 100 字符'
    return
  }
  wishAdding.value = true
  wishError.value = ''
  try {
    await coupleCreateWish(token.value, submitted)
    if (currentSession !== sessionId) return
    if (wishForm.value === submitted) wishForm.value = ''
    await loadDatesWishes(currentSession, 'wish')
  } catch (error) {
    if (currentSession === sessionId) wishError.value = error instanceof Error ? error.message : '添加失败'
  } finally {
    if (currentSession === sessionId) wishAdding.value = false
  }
}

async function toggleWish(id: number): Promise<void> {
  if (togglingWishes.value.has(id)) return
  const currentSession = sessionId
  const wish = wishes.value.find((item) => item.id === id)
  if (!wish) return
  togglingWishes.value.add(id)
  actionMessage.value = ''
  try {
    await coupleToggleWish(token.value, id, wish.done)
    if (currentSession !== sessionId) return
    ++listRevision
    wishes.value = wishes.value.map((item) => item.id === id ? { ...item, done: !wish.done } : item)
  } catch (error) {
    if (currentSession === sessionId) actionMessage.value = error instanceof Error ? error.message : '操作失败'
  } finally {
    if (currentSession === sessionId) togglingWishes.value.delete(id)
  }
}

async function removeWish(id: number): Promise<void> {
  if (removingWishes.value.has(id)) return
  const currentSession = sessionId
  removingWishes.value.add(id)
  actionMessage.value = ''
  try {
    await coupleDeleteWish(token.value, id)
    if (currentSession !== sessionId) return
    ++listRevision
    wishes.value = wishes.value.filter((wish) => wish.id !== id)
  } catch (error) {
    if (currentSession === sessionId) actionMessage.value = error instanceof Error ? error.message : '删除失败'
  } finally {
    if (currentSession === sessionId) removingWishes.value.delete(id)
  }
}

function hasUnsavedChanges(): boolean {
  if (!loggedIn.value) return false
  const { title, date, repeat } = dateForm.value
  return posting.value || imageBusy.value || profileSaving.value || dateAdding.value || wishAdding.value
    || composerImages.value.length > 0 || !!composerContent.value.trim()
    || !!wishForm.value.trim() || !!title.trim()
    || (!!date && date !== savedDateOptions.date) || repeat !== savedDateOptions.repeat
    || hasPendingProfileChanges()
}

function hasPendingProfileChanges(): boolean {
  return avatarRequests.value.size > 0 || (Object.keys(displayedProfile) as Array<keyof CoupleProfile>)
    .some(field => profileForm.value[field] !== displayedProfile[field])
}

function confirmLeave(): boolean {
  if (posting.value) {
    postLeaveBlocked.value = true
    return false
  }
  return !hasUnsavedChanges() || window.confirm('有未保存的内容，确定放弃并离开吗？')
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (!hasUnsavedChanges()) return
  event.preventDefault()
  event.returnValue = ''
}

onBeforeRouteLeave(confirmLeave)
onMounted(async () => {
  window.addEventListener('beforeunload', beforeUnload)
  const saved = authStorage.savedToken()
  if (saved) await login(saved)
})
onUnmounted(() => {
  sessionId++
  window.removeEventListener('beforeunload', beforeUnload)
})

async function login(preset?: string): Promise<void> {
  if (authenticating.value) return
  const candidate = (preset ?? tokenInput.value).trim()
  if (!candidate) {
    authError.value = '请输入口令'
    return
  }
  const attempt = authStorage.begin(candidate, preset !== undefined)
  authenticating.value = true
  const currentSession = ++sessionId
  profileLoadId++
  profileReady.value = false
  profileLoading.value = false
  profileLoadError.value = false
  profileLoadBaseline = null
  profileForm.value = { name1: '', name2: '', avatar1: '', avatar2: '', anniversary: '', quotes: '' }
  profileBaselineFields = { ...profileForm.value }
  displayedProfile = profileBaselineFields
  serverProfile = {}
  authError.value = ''
  try {
    const who = await coupleCheckAuth(candidate)
    if (currentSession !== sessionId) return
    if (!who) {
      attempt.reject()
      token.value = ''
      author.value = null
      authError.value = '口令不对，再想想'
      return
    }
    if (attempt.stale()) {
      authError.value = '共享登录状态已变化，请重新输入情侣口令。'
      return
    }
    token.value = candidate
    author.value = who
    attempt.remember(who)
    // 鉴权已通过，先放行登录态；三份数据并行拉取，任一网络失败只提示对应区块，不把人挡在门外
    loggedIn.value = true
    tokenInput.value = ''
    authError.value = ''
    const [momentsResult] = await Promise.allSettled([
      loadMoments(currentSession),
      loadProfileForm(currentSession),
      loadDatesWishes(currentSession),
    ])
    if (currentSession !== sessionId) return
    momentsLoadFailed.value = momentsResult.status === 'rejected'
  } catch {
    if (currentSession === sessionId) authError.value = '服务暂时不可用，稍后再试'
  } finally {
    if (currentSession === sessionId) authenticating.value = false
  }
}

function logout(): void {
  if (!confirmLeave()) return
  sessionId++
  authenticating.value = false
  posting.value = false
  imageBusy.value = false
  profileSaving.value = false
  avatarRequests.value.clear()
  dateAdding.value = false
  wishAdding.value = false
  togglingWishes.value.clear()
  removingMoments.value.clear()
  removingDates.value.clear()
  removingWishes.value.clear()
  listRequestId++
  profileLoadId++
  profileReady.value = false
  profileLoading.value = false
  profileLoadError.value = false
  profileLoadBaseline = null
  token.value = ''
  author.value = null
  authStorage.clear()
  loggedIn.value = false
  moments.value = []
  dates.value = []
  wishes.value = []
  dateForm.value = { title: '', date: '', repeat: false }
  savedDateOptions = { date: '', repeat: false }
  wishForm.value = ''
  tokenInput.value = ''
  composerContent.value = ''
  composerImages.value = []
  composerError.value = ''
  imageError.value = ''
  dateError.value = ''
  wishError.value = ''
  actionMessage.value = ''
  listFailure.value = null
  momentsLoadFailed.value = false
  freshMomentId.value = null
  lightbox.value = null
  profileNotice.value = ''
  profileResult.value = ''
  profileForm.value = { name1: '', name2: '', avatar1: '', avatar2: '', anniversary: '', quotes: '' }
  profileBaselineFields = { ...profileForm.value }
  displayedProfile = profileBaselineFields
  serverProfile = {}
}

async function post(): Promise<void> {
  if (posting.value || imageBusy.value) return
  const rawContent = composerContent.value
  const submittedContent = rawContent.trim()
  if (!submittedContent && composerImages.value.length === 0) {
    composerError.value = '写点动态或添加照片后再发布'
    return
  }
  if (submittedContent.length > 500) {
    composerError.value = '动态文字不能超过 500 字符'
    return
  }
  const currentSession = sessionId
  const submittedImages = [...composerImages.value]
  posting.value = true
  composerError.value = ''
  imageError.value = ''
  try {
    const created = await coupleCreateMoment(token.value, submittedContent, submittedImages)
    if (currentSession !== sessionId) return
    ++momentsRevision
    if (composerContent.value === rawContent) composerContent.value = ''
    if (JSON.stringify(composerImages.value) === JSON.stringify(submittedImages)) composerImages.value = []
    // 本地插入代替全量重拉：动态一多，逐页翻全量会把 composer 锁死好几秒
    moments.value = [{
      id: created.id,
      author: author.value ?? 'tangwz',
      content: submittedContent,
      images: submittedImages,
      created_at: Date.now(),
    }, ...moments.value.filter((moment) => moment.id !== created.id)]
    freshMomentId.value = created.id
  } catch (error) {
    if (currentSession === sessionId) composerError.value = error instanceof Error ? error.message : '发布失败'
  } finally {
    if (currentSession === sessionId) {
      posting.value = false
      postLeaveBlocked.value = false
    }
  }
}

/** 刚发布成功的动态 id：列表里高亮一次 */
const freshMomentId = ref<number | null>(null)

/** 动态配图点开大图（与 /love 展示页同一 Lightbox） */
const lightbox = ref<{ images: string[]; index: number } | null>(null)

function openLightbox(images: string[], index: number): void {
  lightbox.value = { images, index }
}

async function remove(id: number): Promise<void> {
  if (removingMoments.value.has(id)) return
  if (!window.confirm('删掉这条动态？')) return
  const currentSession = sessionId
  removingMoments.value.add(id)
  actionMessage.value = ''
  try {
    await coupleDeleteMoment(token.value, id)
    if (currentSession !== sessionId) return
    ++momentsRevision
    moments.value = moments.value.filter((moment) => moment.id !== id)
  } catch (error) {
    if (currentSession === sessionId) actionMessage.value = error instanceof Error ? error.message : '删除失败'
  } finally {
    if (currentSession === sessionId) removingMoments.value.delete(id)
  }
}

function timeAgo(ts: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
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
        <h1 class="login-title">情侣空间管理</h1>
        <p class="login-sub">输入自己的口令进入</p>
        <input
          v-model="tokenInput"
          class="field"
          type="password"
          autocomplete="current-password"
          aria-label="情侣空间口令"
          :disabled="authenticating"
          placeholder="我们的口令"
        />
        <p v-if="authError" class="error" role="alert">{{ authError }}</p>
        <button class="btn primary" type="submit" :disabled="authenticating">
          {{ authenticating ? '登录中…' : '进入管理' }}
        </button>
      </form>

      <!-- 登录后 -->
      <template v-else>
        <header class="admin-header enter" style="--d: 0.1s">
          <div>
            <h1 class="admin-title">
              情侣空间管理
              <span class="who-chip">{{ whoLabel }}</span>
            </h1>
            <p class="admin-sub">共 {{ moments.length }} 条 · 修改会实时同步到 /love 页面</p>
          </div>
          <div class="header-actions">
            <RouterLink class="btn ghost" to="/love">去看展示页</RouterLink>
            <button class="btn ghost" type="button" :disabled="posting || imageBusy || profileSaving" @click="logout">退出</button>
          </div>
        </header>

        <p v-if="message" class="message enter" role="status">{{ message }}</p>

        <!-- 空间设置：名字/头像按登录身份只显示自己的，纪念日/情话共同维护 -->
        <section class="settings glass enter" style="--d: 0.16s">
          <h2 class="section-title">空间设置</h2>
          <p class="section-hint">
            已登录 {{ whoLabel }}，名字和头像只能改自己的；纪念日与情话两个人共同维护
          </p>
          <div class="settings-grid">
            <label class="setting">
              <span class="setting-label">我的名字</span>
              <input
                v-if="author === 'tangwz'"
                v-model="profileForm.name1"
                class="field"
                placeholder="你的名字"
              />
              <input v-else v-model="profileForm.name2" class="field" placeholder="你的名字" />
            </label>
            <label class="setting">
              <span class="setting-label">在一起的日子</span>
              <DatePicker v-model="profileForm.anniversary" class="field" label="恋爱纪念日" />
            </label>
          </div>

          <div class="avatar-picks">
            <label v-if="author === 'tangwz'" class="avatar-pick">
              <img v-if="profileForm.avatar1" :src="profileForm.avatar1" alt="" />
              <span v-else class="pick-empty">我的头像<br />点击上传</span>
              <input type="file" accept="image/*" aria-label="更换 Tangwz 头像" @change="onAvatarPick(1, $event)" />
            </label>
            <label v-else class="avatar-pick">
              <img v-if="profileForm.avatar2" :src="profileForm.avatar2" alt="" />
              <span v-else class="pick-empty">我的头像<br />点击上传</span>
              <input type="file" accept="image/*" aria-label="更换 Lixq 头像" @change="onAvatarPick(2, $event)" />
            </label>
            <p class="avatar-tip">上传后会自动裁成 256px 正方形并压缩</p>
          </div>

          <label class="setting">
            <span class="setting-label">每日情话（每行一句，按天轮换）</span>
            <textarea v-model="profileForm.quotes" class="field" rows="5"></textarea>
          </label>

          <div class="settings-actions">
            <button class="btn primary" type="button" :disabled="!profileReady || profileLoading || profileSaving || avatarRequests.size > 0" @click="saveProfile">
              {{ avatarRequests.size ? '处理头像中…' : profileSaving ? '保存中…' : '保存设置' }}
            </button>
            <span v-if="profileMessage" class="profile-message" role="status">{{ profileMessage }}</span>
          </div>
          <div v-if="profileLoading" class="profile-load" role="status">空间设置加载中…</div>
          <div v-else-if="profileLoadError" class="profile-load profile-load-error" role="alert">
            <span>空间设置加载失败</span>
            <button class="mini" type="button" :disabled="profileLoading" @click="retryProfile">重试</button>
          </div>
        </section>

        <!-- 纪念日管理 -->
        <section class="manage glass enter" style="--d: 0.22s">
          <h2 class="section-title">纪念日管理</h2>
          <p class="section-hint">恋爱纪念日跟随空间设置里的「在一起的日子」自动倒数，这里添加生日、节日等其他日子</p>
          <div class="form-row">
            <input v-model="dateForm.title" class="field" placeholder="名称，如 Lixq 的生日" @keydown.enter="onDateEnter" />
            <DatePicker v-model="dateForm.date" class="field is-compact" label="纪念日日期" />
            <label class="check-chip" :class="{ on: dateForm.repeat }">
              <input v-model="dateForm.repeat" type="checkbox" />
              <span class="dot" aria-hidden="true"></span>每年
            </label>
            <button class="btn primary" type="button" :disabled="dateAdding" @click="addDate">添加</button>
          </div>
          <p v-if="dateError" class="error" role="alert">{{ dateError }}</p>
          <p v-if="myDates.length === 0" class="side-empty">你还没有添加纪念日</p>
          <ul class="manage-list">
            <li v-for="item in myDates" :key="item.id" class="manage-item">
              <span class="item-title">{{ item.title }}</span>
              <span class="item-meta">{{ item.date }}{{ item.repeat ? ' · 每年重复' : '' }}</span>
              <button class="mini danger" type="button" :disabled="removingDates.has(item.id)" @click="removeDate(item.id)">删除</button>
            </li>
          </ul>
        </section>

        <!-- 心愿清单管理（只显示自己添加的） -->
        <section class="manage glass enter" style="--d: 0.28s">
          <h2 class="section-title">心愿清单（{{ myWishes.filter((w) => w.done).length }}/{{ myWishes.length }} 已实现）</h2>
          <div class="form-row">
            <input v-model="wishForm" class="field" placeholder="许一个愿" @keydown.enter="onWishEnter" />
            <button class="btn primary" type="button" :disabled="wishAdding" @click="addWish">添加</button>
          </div>
          <p v-if="wishError" class="error" role="alert">{{ wishError }}</p>
          <p v-if="myWishes.length === 0" class="side-empty">还没有心愿</p>
          <ul class="manage-list">
            <li v-for="wish in myWishes" :key="wish.id" class="manage-item">
              <span class="item-title" :class="{ 'is-done': wish.done }">{{ wish.content }}</span>
              <span class="item-meta">{{ wish.done ? '已实现' : '待实现' }}</span>
              <span class="item-actions">
                <button
                  class="mini"
                  type="button"
                  :disabled="togglingWishes.has(wish.id)"
                  @click="toggleWish(wish.id)"
                >
                  {{ wish.done ? '恢复' : '完成' }}
                </button>
                <button class="mini danger" type="button" :disabled="removingWishes.has(wish.id)" @click="removeWish(wish.id)">删除</button>
              </span>
            </li>
          </ul>
        </section>

        <!-- 动态发布与列表（作者 = 登录身份） -->
        <section
          class="composer glass enter"
          style="--d: 0.34s"
          @dragover.prevent
          @drop="onComposerDrop"
        >
          <textarea
            v-model="composerContent"
            class="field"
            rows="3"
            placeholder="记一点小事…（粘贴截图、拖图都行，Ctrl+Enter 发布）"
            @keydown="onComposerKeydown"
            @paste="onComposerPaste"
          ></textarea>
          <div v-if="composerImages.length" class="image-strip">
            <div v-for="(img, i) in composerImages" :key="i" class="image-thumb">
              <img :src="img" alt="" />
              <button
                class="thumb-remove"
                type="button"
                aria-label="移除"
                :disabled="posting"
                @click="removeComposerImage(i)"
              >
                ×
              </button>
            </div>
          </div>
          <div class="form-row end">
            <button class="btn ghost" type="button" :disabled="imageBusy || posting" @click="imageInput?.click()">
              {{ imageBusy ? '处理中…' : '图片' }}
            </button>
            <button class="btn primary" type="button" :disabled="posting || imageBusy" @click="post">
              发布
            </button>
          </div>
          <input
            ref="imageInput"
            type="file"
            accept="image/*"
            multiple
            hidden
            @change="onImagePick"
          />
          <p v-if="composerFeedback" class="error" role="alert">{{ composerFeedback }}</p>
        </section>

        <!-- 全量列表（只显示自己发布的） -->
        <section class="moment-list glass enter" style="--d: 0.24s">
          <p v-if="myMoments.length === 0" class="empty">还没有动态</p>
          <ul>
            <li
              v-for="moment in myMoments"
              :key="moment.id"
              class="moment spotlight"
              :class="{ 'is-fresh': moment.id === freshMomentId }"
            >
              <div class="moment-head">
                <span class="moment-author">{{ moment.author }}</span>
                <span class="moment-time">{{ timeAgo(moment.created_at) }}</span>
                <span class="moment-actions">
                  <button class="mini danger" type="button" :disabled="removingMoments.has(moment.id)" @click="remove(moment.id)">删除</button>
                </span>
              </div>
              <p v-if="moment.content" class="moment-content">{{ moment.content }}</p>
              <div v-if="moment.images?.length" class="moment-images">
                <button
                  v-for="(img, i) in moment.images"
                  :key="i"
                  type="button"
                  :aria-label="`放大${moment.author}的照片，第 ${i + 1} 张，共 ${moment.images.length} 张`"
                  aria-haspopup="dialog"
                  @click="openLightbox(moment.images, i)"
                >
                  <img :src="img" alt="" loading="lazy" />
                </button>
              </div>
            </li>
          </ul>
        </section>

        <Lightbox
          v-if="lightbox"
          :images="lightbox.images"
          :index="lightbox.index"
          @close="lightbox = null"
        />

        <BackTop />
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
  width: min(760px, 100%);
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

.admin-title {
  font-size: 26px;
  font-weight: 700;
  color: var(--text-strong);
}

.admin-sub {
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-dim);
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

/* ---------- 空间设置 ---------- */
.settings {
  padding: 24px 26px;
  display: grid;
  gap: 16px;
  align-content: start;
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

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.setting {
  display: grid;
  gap: 6px;
}

.setting-label {
  font-size: 12.5px;
  color: var(--text-dim);
}

.avatar-picks {
  display: flex;
  align-items: center;
  gap: 18px;
}

.avatar-pick {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px dashed rgba(255, 255, 255, 0.25);
  cursor: pointer;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.05);
  transition: border-color 0.2s;
}

.avatar-pick:hover {
  border-color: var(--accent);
}

.avatar-pick img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-pick input {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
}

.avatar-pick:has(input:focus-visible) {
  outline: 2px solid var(--accent-soft);
  outline-offset: 3px;
}

.pick-empty {
  font-size: 11.5px;
  color: var(--text-dim);
  text-align: center;
  line-height: 1.5;
}

.avatar-tip {
  font-size: 12px;
  color: var(--text-dim);
}

.settings-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.profile-message {
  font-size: 13px;
  color: #6ee7b7;
}

.profile-load {
  font-size: 13px;
  color: var(--text-dim);
}

.profile-load-error {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #fca5a5;
}

/* ---------- 纪念日与心愿管理 ---------- */
.manage {
  padding: 24px 26px;
  display: grid;
  gap: 14px;
  align-content: start;
}

.manage-list {
  list-style: none;
  display: grid;
  gap: 8px;
}

.manage-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.item-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-title.is-done {
  text-decoration: line-through;
  color: var(--text-dim);
}

.item-meta {
  font-size: 12px;
  color: var(--text-dim);
  flex-shrink: 0;
}

.item-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.composer,
.moment-list {
  padding: 24px 26px;
  display: grid;
  gap: 12px;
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

.btn {
  padding: 9px 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-strong);
  cursor: pointer;
  text-align: center;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring);
}

.btn:hover:not(:disabled) {
  background: var(--glass-hover);
  transform: translateY(-1px);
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

.btn.ghost {
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  border-color: rgba(255, 255, 255, 0.16);
}

.btn.ghost:hover:not(:disabled) {
  background: var(--glass-hover);
  transform: translateY(-1px);
}

/* ---------- 待发图片条 ---------- */
.image-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.image-thumb {
  position: relative;
  width: 76px;
  height: 76px;
}

.image-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.thumb-remove {
  position: absolute;
  top: -7px;
  right: -7px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(2, 6, 23, 0.85);
  color: var(--text-normal);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.thumb-remove:hover {
  color: #fca5a5;
  border-color: rgba(248, 113, 113, 0.5);
}

/* ---------- 动态配图网格 ---------- */
.moment-images {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 8px;
}

.moment-images button {
  border: 0;
  background: transparent;
  cursor: zoom-in;
}

.moment-images img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.btn.small {
  padding: 5px 14px;
  font-size: 12.5px;
}

.moment-list ul {
  list-style: none;
  display: grid;
  gap: 10px;
}

.moment {
  padding: 12px 16px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.moment-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.moment-author {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--accent);
}

.moment-time {
  flex: 1;
  font-size: 12px;
  color: var(--text-dim);
}

.moment-actions {
  display: flex;
  gap: 6px;
}

.mini {
  border: none;
  background: none;
  font-size: 12px;
  color: var(--text-dim);
  cursor: pointer;
}

.mini:hover {
  color: var(--text-strong);
}

.mini.danger:hover {
  color: #fca5a5;
}

@media (max-width: 560px) {
  .admin-header {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .header-actions {
    align-self: flex-end;
    flex-wrap: wrap;
  }

  .header-actions .btn {
    white-space: nowrap;
  }

  .admin-title {
    font-size: 24px;
  }

  .settings,
  .manage {
    padding-left: 16px;
    padding-right: 16px;
  }

  .settings-grid {
    grid-template-columns: 1fr;
  }

  .avatar-picks {
    flex-wrap: wrap;
  }

  .form-row .field {
    min-width: min(100%, 180px);
  }

  .manage-item {
    align-items: flex-start;
    flex-wrap: wrap;
  }
}

.moment-content {
  margin-top: 8px;
  font-size: 14.5px;
  color: var(--text-normal);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.moment-content .field {
  margin-bottom: 8px;
}

.empty {
  color: var(--text-dim);
  font-size: 13.5px;
}
</style>
