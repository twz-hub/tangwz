<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import {
  FURNITURE_LAYOUTS, FURNITURE_SHARE_MAX_LENGTH, createFurnitureShareCode, furnitureShareCommitId,
  isFurnitureLayoutId, sampleFurnitureLayout, previewFurnitureShare, previewFurnitureLocal, commitFurnitureLocal, readFurnitureFavorites, updateFurnitureFavorite,
  type FurnitureLayoutId, type FurnitureSharePreview, type FurnitureLocalPreview, type FurnitureLocalAction, type FurnitureStorage,
} from '@/nest/furniture-editor'

const props = defineProps<{ selected: FurnitureLayoutId; disabled?: boolean }>()
const emit = defineEmits<{ select: [id: FurnitureLayoutId]; reset: [] }>()
import { createFurnitureHistory, recordFurnitureHistory, furnitureHistoryTarget, stepFurnitureHistory,
  type FurnitureHistory, type FurnitureHistoryDirection } from '@/nest/furniture-history'

const id = useId()
const composing = ref(false)
const history = ref(createFurnitureHistory(props.selected))
const historyPreview = ref<FurnitureHistoryDirection | null>(null)
let expectedHistory: FurnitureHistory | null = null
const historyTarget = computed(() => historyPreview.value ? furnitureHistoryTarget(history.value, historyPreview.value) : null)
function selectLayout(value: FurnitureLayoutId): void {
  expectedHistory = recordFurnitureHistory(history.value, value)
  emit('select', value)
  void nextTick(() => { expectedHistory = null })
}
function previewHistory(direction: FurnitureHistoryDirection, event: MouseEvent): void {
  if (!trustedShareClick(event)) return
  clearShare()
  if (furnitureHistoryTarget(history.value, direction)) historyPreview.value = direction
}
function applyHistory(event: MouseEvent): void {
  if (!trustedShareClick(event) || !historyPreview.value) return
  const next = stepFurnitureHistory(history.value, historyPreview.value, props.selected)
  clearShare()
  if (!next) return
  expectedHistory = next
  emit('select', next.current)
  void nextTick(() => { expectedHistory = null })
}
// A composition sketch, not a second source of placement coordinates or a pick target.
const sketches = FURNITURE_LAYOUTS.map(option => ({ ...option, placements: sampleFurnitureLayout(option.id) }))
function sketchPoint(position: readonly [number, number, number]): string {
  return `translate(${18 + (position[2] + 2.1) / 2.6 * 112} ${43 - (position[1] - 2.1) / .7 * 28})`
}

const favorites = ref<readonly FurnitureLayoutId[] | null>(null)
const favoriteNotice = ref('')
const favoriteRemoval = ref<FurnitureLayoutId | null>(null)
function loadFavorites(event: MouseEvent): void {
  if (!trustedShareClick(event)) return
  favorites.value = readFurnitureFavorites(storage())
  favoriteRemoval.value = null
  favoriteNotice.value = favorites.value ? '已读取；选择收藏只预演，不自动采用。' : '收藏损坏或存储不可用，未覆盖。'
}
function changeFavorite(event: MouseEvent, remove?: FurnitureLayoutId): void {
  if (!trustedShareClick(event) || !favorites.value) return
  if (remove && favoriteRemoval.value !== remove) { favoriteRemoval.value = remove; return }
  const ok = updateFurnitureFavorite(storage(), favorites.value, remove ?? props.selected, !!remove)
  favoriteRemoval.value = null
  favoriteNotice.value = ok ? '收藏已更新；不会自动摆放。' : '收藏变化或保存失败，请重新读取。'
  if (ok) favorites.value = readFurnitureFavorites(storage())
}
function previewFavorite(value: FurnitureLayoutId) {
  const revision = shareRevision
  return (event: MouseEvent): void => {
    if (!trustedShareClick(event) || revision !== shareRevision || !sharePanel.value?.open || !favorites.value?.includes(value)) return
    clearShare()
    shareInput.value = createFurnitureShareCode(value)!
    sharePreview.value = previewFurnitureShare(shareInput.value, props.selected)
    rememberShare()
  }
}
const localPreview = ref<FurnitureLocalPreview | null>(null)
const localNotice = ref('')
const localActions = [
  { id: 'save', label: '记住当前布局' }, { id: 'restore', label: '预演本机布局' },
  { id: 'defaults', label: '预演默认布局' }, { id: 'forget', label: '删除本机布局' },
] as const
function storage(): FurnitureStorage | null {
  try { return window.localStorage } catch { return null }
}
const localMessage = computed(() => {
  const preview = localPreview.value
  if (!preview) return localNotice.value
  if (preview.status !== 'ready') return {
    unavailable: '本机存储不可用；仍可使用本次布局或恢复默认。', empty: '本机尚未记住布局。',
    invalid: '本机布局损坏或不兼容；可明确覆盖或删除，不会自动采用。', current: '布局相同，无需替换。',
  }[preview.status]
  if (preview.action === 'save') return `将用当前「${layoutLabel(preview.currentId)}」替换本机记住的布局；不保存解锁或摆放开关。`
  if (preview.action === 'forget') return '仅删除本机记住的布局，不改变本次摆位。'
  return `当前「${layoutLabel(preview.currentId)}」→「${layoutLabel(preview.layoutId)}」；仅替换本次布局，不合并、不改本机记录或解锁。`
})
function previewLocal(action: FurnitureLocalAction, event: MouseEvent): void {
  if (!trustedShareClick(event)) return
  clearShare()
  localNotice.value = ''
  localPreview.value = previewFurnitureLocal(storage(), props.selected, action)
}
function applyLocal(event: MouseEvent): void {
  if (!trustedShareClick(event)) return
  const result = commitFurnitureLocal(storage(), localPreview.value, props.selected)
  clearShare()
  localNotice.value = result.status === 'applied' ? '已确认；本机记录不会自动应用到下次访问。'
    : result.status === 'stale' ? '当前或本机布局已变化；请重新预演，未执行替换。' : '本机存储不可用，未保存或替换。'
  if (result.layoutId) selectLayout(result.layoutId)
}

const shareInput = ref('')
const sharePreview = ref<FurnitureSharePreview | null>(null)
const sharePanel = ref<HTMLDetailsElement>()
const recentShares = ref<readonly FurnitureLayoutId[]>(Object.freeze([]))
let shareRevision = 0
let disposed = false
function rememberShare(): void {
  const preview = sharePreview.value
  if ((preview?.status !== 'current' && preview?.status !== 'conflict') || !isFurnitureLayoutId(preview.layoutId)) return
  recentShares.value = Object.freeze([preview.layoutId, ...recentShares.value.filter(id => id !== preview.layoutId)].slice(0, 4))
}
function clearShareManagement(): void {
  clearShare()
  recentShares.value = Object.freeze([])
}
function sharePanelChanged(event: Event): void {
  if (event.target === sharePanel.value && !sharePanel.value?.open) clearShareManagement()
}
function manageRecentShare(action: 'preview' | 'remove' | 'clear', value?: FurnitureLayoutId) {
  const revision = shareRevision
  return (event: MouseEvent): void => {
    if (!trustedShareClick(event) || !sharePanel.value?.open || revision !== shareRevision
      || (action !== 'clear' && (!isFurnitureLayoutId(value) || !recentShares.value.includes(value)))) return
    if (action === 'preview') {
      clearShare()
      shareInput.value = createFurnitureShareCode(value)!
      previewShare(event)
    } else if (action === 'remove' || action === 'clear') {
      shareRevision++
      recentShares.value = Object.freeze(action === 'clear' ? [] : recentShares.value.filter(id => id !== value))
    }
  }
}
const shareCode = computed(() => createFurnitureShareCode(props.selected))
const layoutLabel = (value: FurnitureLayoutId) => FURNITURE_LAYOUTS.find(layout => layout.id === value)!.label
const shareMessage = computed(() => {
  const preview = sharePreview.value
  if (!preview) return ''
  switch (preview.status) {
    case 'malformed': return '分享码格式无效；请粘贴完整的 nest-layout 分享码，不接受坐标或额外字段。'
    case 'version-mismatch': return '分享码版本不兼容，未更改当前布局。'
    case 'unknown-layout': return '分享码中的布局不在安全目录内，未更改当前布局。'
    case 'current': return `分享码与当前「${layoutLabel(preview.layoutId)}」相同，无需采用。`
    case 'conflict': return `布局冲突：当前「${layoutLabel(preview.currentId)}」→ 导入「${layoutLabel(preview.layoutId)}」。尚未采用；确认后替换本次布局，不合并、不解锁或自动摆放墙饰。`
  }
})

function clearLocal(): void {
  localPreview.value = null
  localNotice.value = ''
}
function clearShare(): void {
  shareRevision++
  historyPreview.value = null
  favoriteRemoval.value = null
  clearLocal()
  shareInput.value = ''
  sharePreview.value = null
}
function startComposition(): void {
  composing.value = true
  clearShare()
}
function editShare(event: Event): void {
  shareRevision++
  shareInput.value = (event.target as HTMLInputElement).value.slice(0, FURNITURE_SHARE_MAX_LENGTH + 1)
  sharePreview.value = null
}
function trustedShareClick(event: MouseEvent): boolean {
  return !disposed && !props.disabled && !composing.value && !document.hidden
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}
function previewShare(event: MouseEvent): void {
  if (!trustedShareClick(event) || !sharePanel.value?.open) return
  shareRevision++
  sharePreview.value = previewFurnitureShare(shareInput.value, props.selected)
  rememberShare()
}
function sharePreviewClick() {
  const revision = shareRevision
  return (event: MouseEvent): void => {
    if (revision !== shareRevision || !sharePanel.value?.open) return
    previewShare(event)
  }
}
function applyShare(event: MouseEvent): void {
  if (!trustedShareClick(event)) return
  const candidate = furnitureShareCommitId(sharePreview.value, props.selected)
  if (!candidate) return
  clearShare()
  selectLayout(candidate)
}
function visibilityChanged(): void {
  if (document.hidden) { clearShareManagement(); history.value = createFurnitureHistory(props.selected); expectedHistory = null }
}
watch(() => [props.selected, props.disabled] as const, ([selected, disabled]) => {
  const internal = !disabled && !document.hidden && expectedHistory?.current === selected
  history.value = internal ? expectedHistory! : createFurnitureHistory(selected)
  expectedHistory = null
  if (internal) clearShare()
  else clearShareManagement()
}, { flush: 'sync' })
onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})
onBeforeUnmount(() => {
  disposed = true
  clearShareManagement()
  document.removeEventListener('visibilitychange', visibilityChanged)
})

function guardKeyboard(event: KeyboardEvent): void {
  if (event.key === 'Escape' && (shareInput.value || sharePreview.value || localPreview.value || historyPreview.value)) {
    clearShare()
    event.preventDefault()
    event.stopPropagation()
    return
  }
  // Do not drive the room's WASD/arrow controls. Keep native Tab/button behavior.
  event.stopPropagation()
  if ((event.isComposing || event.keyCode === 229 || composing.value || event.repeat)
    && (event.key === 'Enter' || event.key === ' ' || event.keyCode === 229)) event.preventDefault()
}
function choose(value: unknown): void {
  if (!props.disabled && !composing.value && isFurnitureLayoutId(value) && value !== props.selected) {
    clearShare()
    selectLayout(value)
  }
}
function reset(): void {
  if (!props.disabled && !composing.value && props.selected !== 'original') {
    clearShare()
    expectedHistory = recordFurnitureHistory(history.value, 'original')
    emit('reset')
    void nextTick(() => { expectedHistory = null })
  }
}
</script>

<template>
  <section class="furniture-editor" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-hint`"
    data-furniture-editor @keydown="guardKeyboard" @keyup="guardKeyboard" @click.stop
    @compositionstart.stop="startComposition" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">墙饰摆位</h3>
    <p :id="`${id}-hint`" class="hint">只调整已解锁并摆放的三件墙饰；不会移动家具、书架或书本。</p>
    <div class="layouts" role="group" aria-label="选择安全墙饰布局">
      <button v-for="option in sketches" :key="option.id" type="button"
        :data-furniture-layout="option.id" :aria-pressed="selected === option.id"
        :aria-label="`${option.label}：${option.description}`" :disabled="disabled" @click="choose(option.id)">
        <svg class="preset-sketch" viewBox="0 0 150 50" aria-hidden="true" focusable="false">
          <path d="M12 43V9h126v34" />
          <g v-for="item in option.placements" :key="item.id" :data-preset-item="item.id" :transform="sketchPoint(item.position)">
            <path v-if="item.id === 'wall-sprig'" d="M0-6V6m-4-3 4-4 4 2m-4-3 3-3" />
            <path v-else-if="item.id === 'keepsake-shelf'" d="M-7 3H7m-5 0v3M5 3v3M-4 2v-5h5v5m2 0v-3h3v3" />
            <path v-else d="M-5-5H5M-4-4v8l4 2 4-2v-8M-2-1h4m-4 3h4" />
          </g>
        </svg>
        <span class="preset-copy"><strong>{{ option.label }}</strong><small>{{ option.description }}</small></span>
        <span class="selected-mark" aria-hidden="true">{{ selected === option.id ? '已选' : '选择' }}</span>
      </button>
    </div>
    <p class="hint">三件轮廓仅说明预设构图，不代表已解锁或已摆放；收起项保持收起。</p>
    <button type="button" class="reset" :disabled="disabled || selected === 'original'" @click="reset">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" /></svg>
      恢复原位
    </button>
    <section class="history" data-furniture-history>
      <p class="hint">本次编辑历史最多保留8步，仅记录已接受的安全布局；关闭、隐藏或外部更改后清空，不写入本机。</p>
      <div class="local-layouts">
        <button type="button" data-layout-undo :disabled="disabled || !history.past.length" @click="event => previewHistory('undo', event)">预演撤销</button>
        <button type="button" data-layout-redo :disabled="disabled || !history.future.length" @click="event => previewHistory('redo', event)">预演重做</button>
      </div>
      <template v-if="historyTarget">
        <p class="hint" data-history-preview>「{{ layoutLabel(selected) }}」→「{{ layoutLabel(historyTarget) }}」；仅替换已摆放墙饰的位置，尚未采用。</p>
        <button type="button" data-history-confirm :disabled="disabled" @click="applyHistory">确认{{ historyPreview === 'undo' ? '撤销' : '重做' }}</button>
        <button type="button" @click="historyPreview = null">取消历史预演</button>
      </template>
    </section>
    <details ref="sharePanel" class="share" data-furniture-share @toggle="sharePanelChanged">
      <summary>分享或导入安全布局</summary>
      <p :id="`${id}-share-hint`" class="hint">分享码仅含版本和布局名，不含照片、坐标、解锁记录；请手动复制。导入先预演，再单独确认替换，不会自动采用。</p>
      <div class="local-layouts" role="group" aria-label="本机布局记忆和冲突处理">
        <button v-for="action in localActions" :key="action.id" type="button" :data-local-action="action.id"
          :disabled="disabled" @click="event => previewLocal(action.id, event)">{{ action.label }}</button>
      </div>
      <p class="hint" data-local-layout-status role="status" aria-live="polite" aria-atomic="true">{{ localMessage }}</p>
      <button v-if="localPreview?.status === 'ready'" type="button" data-local-layout-confirm :disabled="disabled"
        @click="applyLocal">确认{{ localPreview.action === 'save' ? '记住' : localPreview.action === 'forget' ? '删除' : '采用' }}</button>
      <button v-if="localPreview" type="button" data-local-layout-cancel @click="clearLocal">取消本机操作</button>
      <section data-furniture-favorites>
        <button type="button" :disabled="disabled" @click="loadFavorites">读取本机收藏夹</button>
        <template v-if="favorites">
          <button type="button" :disabled="disabled || favorites.includes(selected) || favorites.length >= 4" @click="event => changeFavorite(event)">收藏当前安全布局</button>
          <div v-for="favorite in favorites" :key="favorite" class="local-layouts">
            <button type="button" :disabled="disabled" :data-favorite-preview="favorite" :onClick="previewFavorite(favorite)">预演「{{ layoutLabel(favorite) }}」</button>
            <button type="button" :disabled="disabled" :data-favorite-remove="favorite" @click="event => changeFavorite(event, favorite)">{{ favoriteRemoval === favorite ? '确认移除收藏' : '移除收藏…' }}</button>
          </div>
          <button v-if="favoriteRemoval" type="button" @click="favoriteRemoval = null">取消移除</button>
        </template>
        <p role="status" class="hint">{{ favoriteNotice }}</p>
      </section>
      <label :for="`${id}-export`">当前布局分享码</label>
      <input :id="`${id}-export`" class="field" data-furniture-share-export :value="shareCode" readonly aria-label="当前布局分享码（手动复制）" />
      <label :for="`${id}-import`">粘贴布局分享码</label>
      <div class="form-row">
        <input :id="`${id}-import`" class="field" data-furniture-share-input :value="shareInput"
          :maxlength="FURNITURE_SHARE_MAX_LENGTH + 1" :disabled="disabled" :aria-describedby="`${id}-share-hint ${id}-share-status`"
          autocomplete="off" spellcheck="false" @input="editShare" />
        <button type="button" data-furniture-share-preview :disabled="disabled || !shareInput" :onClick="sharePreviewClick()">预演导入</button>
      </div>
      <p :id="`${id}-share-status`" class="hint" role="status" aria-live="polite" aria-atomic="true" data-furniture-share-status>{{ shareMessage }}</p>
      <button v-if="sharePreview?.status === 'conflict'" type="button" data-furniture-share-apply
        :disabled="disabled" :aria-describedby="`${id}-share-status`" @click="applyShare">确认替换为「{{ layoutLabel(sharePreview.layoutId) }}」</button>
      <button v-if="shareInput || sharePreview" type="button" data-furniture-share-cancel @click="clearShare">取消导入</button>
      <section v-if="recentShares.length" class="recent-shares" data-furniture-share-recents :aria-labelledby="`${id}-recent-shares`">
        <h4 :id="`${id}-recent-shares`">本次面板近期分享预演</h4>
        <p class="hint">最多四项，仅记安全布局名；重新预演不自动采用，关闭面板或隐藏即清空。</p>
        <div v-for="layout in recentShares" :key="layout" class="local-layouts">
          <button type="button" :data-recent-share-preview="layout" :disabled="disabled" :onClick="manageRecentShare('preview', layout)">重新预演「{{ layoutLabel(layout) }}」</button>
          <button type="button" :data-recent-share-remove="layout" :disabled="disabled" :onClick="manageRecentShare('remove', layout)">移除「{{ layoutLabel(layout) }}」</button>
        </div>
        <button type="button" data-recent-share-clear :disabled="disabled" :onClick="manageRecentShare('clear')">清空近期分享</button>
      </section>
    </details>
    <p class="privacy">只有明确记住才写入本机；仅保存安全布局名，不上传或同步。恢复、覆盖和删除均需再次确认；默认不自动摆放。</p>
  </section>
</template>

<style scoped>
.furniture-editor { min-width: 0; color: #fff; padding: 12px 0 4px; }
h3 { margin: 0; font-size: 14px; font-weight: 600; }
.hint, .privacy { margin: 8px 0 0; color: #e4e7ec; font-size: 11px; line-height: 1.7; overflow-wrap: anywhere; }
.layouts { display: grid; gap: 5px; margin-top: 10px; }
button { display: flex; align-items: center; gap: 8px; min-width: 44px; min-height: 44px; padding: 8px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; font-size: 12px; text-align: left; cursor: pointer; touch-action: manipulation; }
.layouts button { width: 100%; }
button[aria-pressed=true] { border-color: #ffffff40; background: #ffffff09; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { color: #d5d9e0; cursor: default; }
svg { flex: 0 0 22px; width: 22px; height: 22px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.preset-sketch { flex-basis: 84px; width: 84px; height: 40px; stroke-width: 1.5; }
.preset-copy { min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; }
.preset-copy small { color: #e4e7ec; font-size: 11px; line-height: 1.6; }
.selected-mark { margin-left: auto; flex-shrink: 0; font-size: 11px; }
@media (max-width: 400px) { .preset-sketch { flex-basis: 60px; width: 60px; } }
.reset { margin-top: 5px; }
.share { margin-top: 10px; font-size: 12px; }
.share summary { min-height: 44px; align-content: center; cursor: pointer; }
.share summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.share label { display: block; margin-top: 10px; }
.share input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; margin-top: 5px; font-size: 12px; }
.share .form-row { flex-wrap: wrap; gap: 4px; }
.share .form-row input { flex-basis: 160px; }
.local-layouts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.local-layouts button { border-color: #ffffff24; font-size: 11px; }
.recent-shares { margin-top: 10px; }
.recent-shares h4 { margin: 0; font-size: 12px; }
.recent-shares > button { margin-top: 6px; }
</style>
