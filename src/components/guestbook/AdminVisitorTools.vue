<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import GuestbookModerationPanel from './GuestbookModerationPanel.vue'
import CoupleMomentArchive from '@/components/CoupleMomentArchive.vue'
import CoupleMomentExport from '@/components/CoupleMomentExport.vue'
import type { CoupleMoment, GuestbookMessage } from '@/lib/api'
import { readAdminGuestbook, readAdminMomentPage } from '@/lib/adminVisitorToolsApi'
import {
  MODERATION_HIDE_WALL_STORAGE_KEY,
  MODERATION_STATE_STORAGE_KEY,
  type ModerationStateMap,
} from '@/lib/guestbook-moderation'
import {
  emptyMomentArchiveControls,
  projectMomentArchive,
  type MomentArchiveAuthor,
  type MomentArchiveControls,
} from '@/lib/couple-moment-archive'
import { COUPLE_MOMENT_EXPORT_RECORD_LIMIT } from '@/lib/couple-moment-export'
import { ADMIN_MOMENT_PAGE_SIZE, projectAdminMomentPage } from '@/lib/adminVisitorTools'
import { safeStorage } from '@/utils'

const props = withDefaults(defineProps<{ token: string; canDeleteGuestbook?: boolean }>(), { canDeleteGuestbook: false })
const guestbookOpen = ref(false)
const momentsOpen = ref(false)
const messages = ref<GuestbookMessage[]>([])
const guestbookLoading = ref(false)
const guestbookLoaded = ref(false)
const guestbookError = ref('')
const preferenceNotice = ref('')
const moderationMap = ref<ModerationStateMap>({})
const hideFlaggedOnWall = ref(true)
const moments = ref<CoupleMoment[]>([])
const momentsLoading = ref(false)
const momentsLoaded = ref(false)
const momentsError = ref('')
const hasMore = ref(false)
const beforeId = ref<number>()
const archiveControls = ref<MomentArchiveControls>(emptyMomentArchiveControls())
const archiveAuthor = ref<MomentArchiveAuthor>('all')
const photosOnly = ref(false)
let guestbookRevision = 0
let momentsRevision = 0
let guestbookController: AbortController | undefined
let momentsController: AbortController | undefined
let disposed = false

const authenticated = computed(() => Boolean(props.token.trim()))
const allowCloudDelete = computed(() => authenticated.value && props.canDeleteGuestbook === true)
const momentArchive = computed(() => projectMomentArchive(moments.value, {
  ...archiveControls.value,
  author: archiveAuthor.value,
  photosOnly: photosOnly.value,
}))
const atRecordLimit = computed(() => moments.value.length >= COUPLE_MOMENT_EXPORT_RECORD_LIMIT)

function clearGuestbook(): void {
  guestbookRevision++
  guestbookController?.abort()
  guestbookController = undefined
  messages.value = []
  guestbookLoading.value = false
  guestbookLoaded.value = false
  guestbookError.value = ''
  preferenceNotice.value = ''
  moderationMap.value = {}
  hideFlaggedOnWall.value = true
}

function clearMoments(): void {
  momentsRevision++
  momentsController?.abort()
  momentsController = undefined
  moments.value = []
  momentsLoading.value = false
  momentsLoaded.value = false
  momentsError.value = ''
  hasMore.value = false
  beforeId.value = undefined
  archiveControls.value = emptyMomentArchiveControls()
  archiveAuthor.value = 'all'
  photosOnly.value = false
}

function loadModerationPreferences(): void {
  try {
    const raw = safeStorage.get(MODERATION_STATE_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      moderationMap.value = Object.fromEntries(Object.entries(parsed).filter(([id, status]) =>
        /^[1-9]\d*$/.test(id) && ['approved', 'pending', 'hidden'].includes(String(status)),
      )) as ModerationStateMap
    }
    hideFlaggedOnWall.value = safeStorage.get(MODERATION_HIDE_WALL_STORAGE_KEY) !== '0'
  } catch {
    preferenceNotice.value = '本机审核偏好未能读取；可以继续本次查看，不会自动覆盖原记录。'
  }
}

function updateModerationMap(next: ModerationStateMap): void {
  if (!allowCloudDelete.value || !guestbookOpen.value || disposed) return
  moderationMap.value = next
  preferenceNotice.value = safeStorage.set(MODERATION_STATE_STORAGE_KEY, JSON.stringify(next))
    ? '已保存本浏览器的审核标记；不改变服务器或其他访客的显示。'
    : '本机审核标记未能保存，仅在本次展开期间有效。'
}

function updateHideFlagged(next: boolean): void {
  if (!allowCloudDelete.value || !guestbookOpen.value || disposed) return
  hideFlaggedOnWall.value = next
  preferenceNotice.value = safeStorage.set(MODERATION_HIDE_WALL_STORAGE_KEY, next ? '1' : '0')
    ? '已保存本浏览器的留言显示偏好；不会删除留言。'
    : '显示偏好未能保存，仅在本次展开期间有效。'
}

async function loadGuestbook(): Promise<void> {
  if (disposed || !allowCloudDelete.value || !guestbookOpen.value || guestbookLoading.value) return
  const revision = ++guestbookRevision
  const token = props.token
  const controller = new AbortController()
  guestbookController = controller
  guestbookLoading.value = true
  guestbookError.value = ''
  const current = () => !disposed && revision === guestbookRevision
    && token === props.token && allowCloudDelete.value && guestbookOpen.value
  try {
    const result = await readAdminGuestbook(controller.signal)
    if (!current()) return
    messages.value = result
    guestbookLoaded.value = true
  } catch {
    if (current()) guestbookError.value = '公开留言读取失败；已读取内容保留，可以重试。'
  } finally {
    if (current()) {
      guestbookLoading.value = false
      if (guestbookController === controller) guestbookController = undefined
    }
  }
}

function onGuestbookToggle(event: Event): void {
  const details = event.currentTarget as HTMLDetailsElement
  const next = !disposed && allowCloudDelete.value && details.open
  if (!next) details.open = false
  if (next === guestbookOpen.value) return
  guestbookOpen.value = next
  clearGuestbook()
  if (next) {
    loadModerationPreferences()
    void loadGuestbook()
  }
}

function onDeleted(ids: number[]): void {
  if (disposed || !allowCloudDelete.value || !guestbookOpen.value) return
  const deleted = new Set(ids)
  messages.value = messages.value.filter(message => !deleted.has(message.id))
  // Invalidate/abort a refresh started before deletion; it must not restore the old row.
  guestbookRevision++
  guestbookController?.abort()
  guestbookController = undefined
  guestbookLoading.value = false
}

async function loadMoments(): Promise<void> {
  if (disposed || !authenticated.value || !momentsOpen.value || momentsLoading.value
    || atRecordLimit.value || (momentsLoaded.value && !hasMore.value)) return
  const revision = ++momentsRevision
  const token = props.token
  const cursor = beforeId.value
  const requestedSize = Math.min(ADMIN_MOMENT_PAGE_SIZE, COUPLE_MOMENT_EXPORT_RECORD_LIMIT - moments.value.length)
  if (requestedSize < 1) return
  const controller = new AbortController()
  momentsController = controller
  momentsLoading.value = true
  momentsError.value = ''
  const current = () => !disposed && revision === momentsRevision
    && token === props.token && authenticated.value && momentsOpen.value
  try {
    // One explicit page at a time; never use the all-history helper here.
    const page = await readAdminMomentPage(cursor, requestedSize, controller.signal)
    if (!current()) return
    const known = new Set(moments.value.map(item => item.id))
    const metadata = projectAdminMomentPage(page, known, cursor)
    const next = [...moments.value, ...metadata]
    if (next.length > COUPLE_MOMENT_EXPORT_RECORD_LIMIT) throw new Error('已达到本次归档条数上限。')
    moments.value = next
    beforeId.value = page.length ? Math.min(...page.map(item => item.id)) : cursor
    hasMore.value = page.length === requestedSize
    momentsLoaded.value = true
  } catch (cause) {
    if (current()) momentsError.value = cause instanceof Error ? cause.message : '动态读取失败，请重试。'
  } finally {
    if (current()) {
      momentsLoading.value = false
      if (momentsController === controller) momentsController = undefined
    }
  }
}

function onMomentsToggle(event: Event): void {
  const details = event.currentTarget as HTMLDetailsElement
  const next = !disposed && authenticated.value && details.open
  if (!next) details.open = false
  if (next === momentsOpen.value) return
  momentsOpen.value = next
  clearMoments()
  if (next) void loadMoments()
}

watch(() => props.token, () => {
  guestbookOpen.value = false
  momentsOpen.value = false
  clearGuestbook()
  clearMoments()
}, { flush: 'sync' })

watch(allowCloudDelete, allowed => {
  if (!allowed) {
    guestbookOpen.value = false
    clearGuestbook()
  }
}, { flush: 'sync' })

onBeforeUnmount(() => {
  disposed = true
  clearGuestbook()
  clearMoments()
})
</script>

<template>
  <div v-if="authenticated" class="admin-visitor-tools" aria-label="访客页管理工具">
    <p class="visitor-tool-note">工具仅在当前登录管理区使用。展开对应项目才读取公开数据；收起、切换口令或退出后清理本面板内容，旧回包不会回填。</p>
    <details v-if="allowCloudDelete" :open="guestbookOpen" @toggle="onGuestbookToggle">
      <summary>留言审核工作台</summary>
      <div v-if="guestbookOpen" class="visitor-tool-body" :aria-busy="guestbookLoading">
        <p class="visitor-tool-note">审核标记和隐藏偏好仅影响此浏览器，不是服务器审核。云端删除仍由服务器验证管理令牌，情侣口令不因此获得删除权限；删除前会另行确认。</p>
        <p v-if="guestbookLoading" role="status">正在读取公开留言…</p>
        <p v-if="guestbookError" role="alert">{{ guestbookError }}</p>
        <button v-if="guestbookError" type="button" class="btn ghost" :disabled="guestbookLoading" @click="loadGuestbook">重试读取留言</button>
        <p v-if="preferenceNotice" class="visitor-tool-note" role="status">{{ preferenceNotice }}</p>
        <GuestbookModerationPanel
          v-if="guestbookLoaded"
          :token="props.token"
          :allow-cloud-delete="allowCloudDelete"
          :messages="messages"
          :moderation-map="moderationMap"
          :hide-flagged-on-wall="hideFlaggedOnWall"
          @update:moderation-map="updateModerationMap"
          @update:hide-flagged-on-wall="updateHideFlagged"
          @deleted="onDeleted"
          @refresh="loadGuestbook"
        />
      </div>
    </details>
    <details :open="momentsOpen" @toggle="onMomentsToggle">
      <summary>情侣公开动态归档与导出</summary>
      <div v-if="momentsOpen" class="visitor-tool-body" :aria-busy="momentsLoading">
        <p class="visitor-tool-note">仅处理此管理面板手动读取的公开动态，不读取私密手账；每次读取最多 20 条，不会自动拉取全量历史或另行加载图片资源。既有动态响应可能携带图片正文，但这里只保留数量、不挂载图片，并尽快丢弃原字符串。归档文件不含图片地址或字节，不是完整可还原备份。</p>
        <p v-if="momentsLoading" role="status">正在读取一页公开动态…</p>
        <p v-if="momentsError" role="alert">{{ momentsError }}</p>
        <button v-if="momentsError" type="button" class="btn ghost" :disabled="momentsLoading" @click="loadMoments">重试读取动态</button>
        <template v-if="momentsLoaded">
          <div class="form-row" role="group" aria-label="归档作者与照片筛选">
            <label>作者<select v-model="archiveAuthor" class="field"><option value="all">全部作者</option><option value="tangwz">Tangwz</option><option value="lixq">Lixq</option></select></label>
            <label><input v-model="photosOnly" type="checkbox" />仅含照片的动态（导出仅计数量）</label>
          </div>
          <CoupleMomentArchive
            v-model="archiveControls"
            :projection="momentArchive"
            :has-more="hasMore"
            :loading="momentsLoading"
            :page-failed="Boolean(momentsError)"
            :author-label="archiveAuthor === 'all' ? '' : archiveAuthor === 'tangwz' ? 'Tangwz' : 'Lixq'"
            :photos-only="photosOnly"
            @reset="archiveAuthor = 'all'; photosOnly = false"
            @clear-author="archiveAuthor = 'all'"
            @clear-photos="photosOnly = false"
          />
          <CoupleMomentExport
            :moments="momentArchive.visible"
            :loaded-count="moments.length"
            :has-more="hasMore"
            :invalid-filter="Boolean(momentArchive.error)"
          />
          <p v-if="!moments.length" class="visitor-tool-note">还没有公开动态。</p>
          <p v-if="atRecordLimit" role="status">已达本次 {{ COUPLE_MOMENT_EXPORT_RECORD_LIMIT.toLocaleString() }} 条上限；这不是全量历史。</p>
          <button v-else-if="hasMore" type="button" class="btn ghost" :disabled="momentsLoading" @click="loadMoments">{{ momentsLoading ? '读取中…' : '手动读取更早 20 条' }}</button>
        </template>
      </div>
    </details>
  </div>
</template>

<style scoped>
.admin-visitor-tools, .visitor-tool-body { display: grid; gap: 12px; min-width: 0; }
.admin-visitor-tools { padding-block: 12px; }
.admin-visitor-tools summary { min-height: 44px; padding-block: 10px; cursor: pointer; color: var(--text-strong); overflow-wrap: anywhere; }
.visitor-tool-body { padding-block: 8px 16px; }
.visitor-tool-note { margin: 0; color: var(--text-dim); font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
.form-row { flex-wrap: wrap; }
.form-row label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.admin-visitor-tools :deep(.gb-mod-panel) { padding-inline: 0; }
.admin-visitor-tools :deep(.gb-row-content) { overflow-wrap: anywhere; }
</style>
