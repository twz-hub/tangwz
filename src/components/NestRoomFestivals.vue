<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { ROOM_FESTIVAL_GUIDE, roomFestivalApplicationChecklist, roomFestivalCatalogComparison, roomFestivalCommitId, roomFestivalComparison, roomFestivalGuide } from '@/nest/room-festival-guide'
import type { RoomFestival } from '@/nest/room-festivals'

const id = useId()
const props = withDefaults(defineProps<{ selected: RoomFestival; seasonalEnabled?: boolean; disabled?: boolean; visible?: boolean }>(), {
  disabled: false,
  visible: true,
  seasonalEnabled: false,
})
const emit = defineEmits<{ select: [selected: RoomFestival]; seasonal: [enabled: boolean] }>()

const previewId = ref<RoomFestival | null>(null)
const previewBaseId = ref<RoomFestival | null>(null)
const composing = ref(false)
const documentHidden = ref(false)
let consumeEscapeKeyup = false
let disposed = false

const options = computed(() => ROOM_FESTIVAL_GUIDE.map(({ id, label }) => {
  const marker = props.selected === id ? '（当前）' : previewId.value === id ? '（预览中）' : ''
  return { id, label: label + marker }
}))
const catalog = computed(() => roomFestivalCatalogComparison(props.selected, props.disabled) ?? [])
const otherThemes = computed(() => catalog.value.filter(entry => !entry.current).map(entry => entry.guide.label).join('、'))
const preview = () => roomFestivalGuide(previewId.value)
const displayedGuide = () => roomFestivalGuide(previewId.value ?? props.selected)!
const comparison = () => roomFestivalComparison(props.selected, previewId.value)
const applicationChecklist = () => roomFestivalApplicationChecklist(
  props.selected,
  previewId.value ?? props.selected,
  props.disabled,
)
const canApplyPreview = () => !disposed && props.visible && !props.disabled && !composing.value
  && (typeof document === 'undefined' || !document.hidden)
  && previewBaseId.value === props.selected
  && comparison()?.changed === true
  && roomFestivalCommitId(props.selected, previewId.value, props.disabled) !== null
const confirmationStatus = computed(() => {
  if (props.disabled) return '面板已停用 · 当前无可确认预览'
  if (composing.value) return '输入法组合中 · 当前无可确认预览'
  if (documentHidden.value) return '页面已隐藏 · 当前无可确认预览'
  return canApplyPreview() ? '当前预览可确认' : '当前无可确认预览'
})

function clearPreview(): void {
  previewId.value = null
  previewBaseId.value = null
  consumeEscapeKeyup = false
}

watch(() => [props.selected, props.disabled, props.visible] as const, clearPreview, { flush: 'sync' })

function onDocumentVisibilityChange(): void {
  documentHidden.value = document.hidden
  if (documentHidden.value) clearPreview()
}

onMounted(() => {
  if (typeof document === 'undefined') return
  onDocumentVisibilityChange()
  document.addEventListener('visibilitychange', onDocumentVisibilityChange)
})
onBeforeUnmount(() => {
  disposed = true
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onDocumentVisibilityChange)
  clearPreview()
})

function trustedClick(event: MouseEvent): boolean {
  return !disposed && props.visible && !props.disabled && !composing.value
    && (typeof document === 'undefined' || !document.hidden)
    && typeof MouseEvent !== 'undefined' && event instanceof MouseEvent
    && event.type === 'click' && event.isTrusted
}

function selectPreview(event: MouseEvent, value: unknown): void {
  const option = roomFestivalGuide(value)
  if (!trustedClick(event) || !option) return
  previewId.value = option.id
  previewBaseId.value = props.selected
}

function applyPreview(event: MouseEvent): void {
  if (!trustedClick(event)) return
  if (!canApplyPreview()) return
  const selected = roomFestivalCommitId(props.selected, previewId.value, props.disabled)
  if (!selected) return
  emit('select', selected)
  clearPreview()
}

function cancelPreview(event: MouseEvent): void {
  if (trustedClick(event)) clearPreview()
}

function onSeasonalChange(event: Event): void {
  if (event.isTrusted && !disposed && props.visible && !props.disabled && !composing.value && !documentHidden.value
    && typeof HTMLInputElement !== 'undefined' && event.target instanceof HTMLInputElement) {
    emit('seasonal', event.target.checked)
  }
}

function guardKeyboard(event: KeyboardEvent): void {
  const target = event.target as { closest?: (selectors: string) => unknown } | null
  const nativeSelect = Boolean(target?.closest?.('select'))
  if (nativeSelect) return
  const nativeControl = Boolean(target?.closest?.('input, textarea, summary, [contenteditable="true"]'))

  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (!nativeControl && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    return
  }

  if (event.key === 'Escape') {
    if (event.type === 'keyup' && consumeEscapeKeyup) {
      consumeEscapeKeyup = false
      event.stopPropagation()
      return
    }
    if (!previewId.value) return
    event.preventDefault()
    event.stopPropagation()
    clearPreview()
    if (event.type === 'keydown') consumeEscapeKeyup = true
    return
  }

  if (event.key !== 'Tab') event.stopPropagation()
}
</script>

<template>
  <section v-if="props.visible" class="room-festivals" :aria-labelledby="`${id}-festival-heading`"
    :aria-describedby="`${id}-festival-copy`" data-room-festivals @keydown="guardKeyboard" @keyup="guardKeyboard"
    @click.stop @compositionstart.stop="composing = true; clearPreview()" @compositionend.stop="composing = false">
    <div class="festival-copy">
      <h3 :id="`${id}-festival-heading`">房间装饰主题</h3>
      <p :id="`${id}-festival-copy`">主题仅切换现有墙饰，不代表真实节假日。手动选主题仍需预览后再次确认；自动模式仅按本地月份轮换春/冬装饰。</p>
      <label class="festival-seasonal-toggle"><input type="checkbox" :checked="props.seasonalEnabled" :disabled="props.disabled" @change="onSeasonalChange">按本地季节自动切换（2–4 月春季、12–1 月冬季，其余月份无主题；无网络，不是节假日日历）</label>
    </div>
    <details class="festival-catalog festival-checklist" data-room-festival-catalog>
      <summary>主题目录对照 · 当前：{{ roomFestivalGuide(props.selected)?.label }} · 其他主题：{{ otherThemes }}</summary>
      <p :id="`${id}-catalog-note`">仅对照三种现有主题的固定图案；展开目录不会预览或应用。自动模式只依本地月份切换，手动模式保留二次确认。</p>
      <p :id="`${id}-catalog-counts`">主题只改变现有装饰的显隐；以下按主题装饰类别和不变项目类别计数，不代表物件数量或已应用。</p>
      <ul aria-label="现有主题与当前选择对照" :aria-describedby="`${id}-catalog-note ${id}-catalog-counts`">
        <li v-for="entry in catalog" :key="entry.guide.id" :data-room-festival-catalog-entry="entry.guide.id">
          <strong>{{ entry.guide.label }}{{ entry.current ? '（当前选择）' : '' }}</strong>
          <p data-room-festival-catalog-summary>
            {{ roomFestivalGuide(props.selected)?.label }} → {{ entry.guide.label }}：
            收起 {{ entry.summary.removedCount }} 类、展示 {{ entry.summary.shownCount }} 类现有主题装饰；
            {{ entry.summary.unchangedCategoryCount }} 类房间内容保持不变。
          </p>
          <details class="festival-catalog" :data-room-festival-catalog-conditions="entry.guide.id">
            <summary :id="`${id}-catalog-conditions-${entry.guide.id}`">{{ entry.guide.label }} · {{ entry.current ? '当前主题' : !entry.effects.conditions.find(condition => condition.id === 'enabled')?.met ? '面板不可用' : '仍需预览确认' }} · 详细效果与应用条件</summary>
            <p data-room-festival-catalog-motif>{{ entry.guide.motif }}。</p>
            <p v-if="entry.effects.changed" data-room-festival-catalog-effects>
              当前 → {{ entry.guide.label }}：
              收起：{{ entry.effects.removed.length ? entry.effects.removed.map(item => item.motif).join('、') : '无' }}；
              展示：{{ entry.effects.shown.length ? entry.effects.shown.map(item => item.motif).join('、') : '无' }}。
            </p>
            <p v-else data-room-festival-catalog-effects>与当前主题相同；现有装饰显隐保持不变，不执行主题变化。</p>
            <p>保持不变：{{ entry.effects.unchanged.join('；') }}。</p>
            <ul :aria-labelledby="`${id}-catalog-conditions-${entry.guide.id}`">
              <li v-for="condition in entry.effects.conditions" :key="condition.id"
                :data-room-festival-catalog-condition="condition.id">{{ condition.met ? '满足' : condition.id === 'different' ? '不执行变更' : condition.id === 'enabled' ? '当前不可用' : '待明确操作' }}：{{ condition.label }}</li>
            </ul>
            <p>查看条件不会选择、预览或应用；主题不同且面板可用时，仍须先在下方明确点击候选主题，再单独点击“应用主题”，两步均须可信点击。</p>
          </details>
        </li>
      </ul>
    </details>
    <div class="festival-options" role="group" aria-label="选择房间装饰主题" :aria-describedby="`${id}-festival-copy`">
      <button v-for="option in options" :key="option.id" type="button" :disabled="props.disabled"
        :data-room-festival="option.id" :aria-pressed="props.selected === option.id"
        :aria-label="`${option.label}装饰主题`" @click="selectPreview($event, option.id)">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path v-if="option.id === 'spring'" d="M12 21v-7m0 1c-4 0-6-2-6-5 4 0 6 2 6 5Zm0-3c0-4 2-6 6-6 0 4-2 6-6 6Zm0-4a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
          <path v-else-if="option.id === 'winter'" d="M12 3v18m-7.8-13.5 15.6 9m-15.6 0 15.6-9M12 3l-1.8 2m1.8-2 1.8 2m-9.6 3.5 2.5-.2m-2.5.2 1.1 2.2m11.3 4.5 2.5.2m-2.5-.2 1.1-2.2M5.7 16.5l2.5.2m-2.5-.2 1.1-2.2m11.3-4.5 2.5-.2m-2.5.2-1.1-2.2M12 21l-1.8-2m1.8 2 1.8-2" />
          <path v-else d="M4 12h16m-8-8v16m-5.7-13.7 11.4 11.4m0-11.4L6.3 17.7" />
        </svg>
        <span>{{ option.label }}</span>
      </button>
    </div>
    <div class="festival-preview" data-room-festival-preview>
      <strong data-room-festival-preview-status role="status" aria-live="polite" aria-atomic="true">{{ preview() ? `预览：${displayedGuide().label}` : `当前主题：${displayedGuide().label}` }}</strong>
      <p>{{ displayedGuide().inspiration }}</p>
      <p>{{ displayedGuide().preview }}</p>
      <p v-if="comparison()" data-room-festival-comparison aria-label="当前到预览主题的装饰变化">
        {{ comparison()!.current.label }}：{{ comparison()!.current.motif }} →
        {{ comparison()!.proposed.label }}：{{ comparison()!.proposed.motif }}
        <span v-if="!comparison()!.changed">（主题未改变，无法应用）</span>
      </p>
    </div>
    <details class="festival-catalog festival-checklist" data-room-festival-checklist aria-label="主题应用效果与条件清单">
      <summary :id="`${id}-festival-confirmation`">应用效果与条件 · {{ roomFestivalGuide(props.selected)?.label }} → {{ displayedGuide().label }} · {{ applicationChecklist()!.changed ? '仅调整现有主题装饰显隐' : '主题相同，不执行变更' }} · 效果：收起 {{ applicationChecklist()!.removed.length }} 类、展示 {{ applicationChecklist()!.shown.length }} 类、保持 {{ applicationChecklist()!.unchanged.length }} 类 · 前置条件满足 {{ applicationChecklist()!.conditions.filter(condition => condition.id !== 'confirm' && condition.met).length }}/{{ applicationChecklist()!.conditions.filter(condition => condition.id !== 'confirm').length }} · 仍需可信点击确认，不代表已应用 · {{ confirmationStatus }}</summary>
      <p v-if="applicationChecklist()?.changed">
        收起：{{ applicationChecklist()!.removed.length ? applicationChecklist()!.removed.map(item => item.id === 'none' ? '无装饰' : `${item.motif}装饰`).join('、') : '无' }}；
        展示：{{ applicationChecklist()!.shown.length ? applicationChecklist()!.shown.map(item => item.id === 'none' ? '无装饰' : `${item.motif}装饰`).join('、') : '无' }}。
      </p>
      <p v-else>当前与拟议主题相同；不执行主题变化。</p>
      <p>保持不变：{{ applicationChecklist()!.unchanged.join('；') }}。</p>
      <ul :aria-label="`${displayedGuide().label}主题应用条件`" :aria-describedby="`${id}-festival-confirmation`">
        <li v-for="condition in applicationChecklist()!.conditions" :key="condition.id"
          :data-room-festival-condition="condition.id">{{ condition.met ? '满足' : '待确认' }}：{{ condition.label }}</li>
      </ul>
    </details>
    <div v-if="preview()" class="festival-actions">
      <button type="button" class="festival-apply" data-room-festival-apply :aria-describedby="`${id}-festival-confirmation`" :disabled="!canApplyPreview()"
        @click="applyPreview($event)">{{ comparison()?.changed ? `应用主题「${comparison()!.proposed.label}」` : '主题未改变' }}</button>
      <button type="button" class="festival-cancel" data-room-festival-cancel :disabled="props.disabled"
        @click="cancelPreview($event)">取消「{{ displayedGuide().label }}」预览</button>
    </div>
  </section>
</template>

<style scoped>
.room-festivals { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; padding: 10px 0 4px; color: #fff; }
.festival-copy { min-width: 0; }
.festival-seasonal-toggle { flex: 1 1 100%; display: flex; align-items: flex-start; gap: 8px; color: #f3f4f6; font-size: 10px; line-height: 1.5; }
.festival-seasonal-toggle input { margin: 2px 0 0; accent-color: #f3b4a7; }
.festival-copy h3 { margin: 0; font-size: 13px; font-weight: 600; }
.festival-copy > p { margin: 5px 0 0; color: #e4e7ec; font-size: 10px; line-height: 1.55; }
.festival-catalog summary { min-height: 44px; align-content: center; cursor: pointer; }
.festival-options { display: flex; flex: 0 0 auto; gap: 4px; }
.festival-options button, .festival-actions button { display: grid; justify-items: center; align-content: center; gap: 2px; min-width: 52px; min-height: 44px; padding: 4px 7px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; font-size: 10px; cursor: pointer; touch-action: manipulation; }
.festival-options button[aria-pressed='true'] { border-color: #ffffff35; background: #ffffff12; }
.festival-options button:hover:not(:disabled), .festival-actions button:hover:not(:disabled) { background: #ffffff18; }
.festival-options button:focus-visible, .festival-actions button:focus-visible, .festival-catalog summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.festival-options button:disabled, .festival-actions button:disabled { color: #d5d9e0; cursor: default; }
.festival-options svg { width: 19px; height: 19px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.festival-preview { flex: 1 1 100%; min-width: 0; padding: 8px 10px; border-left: 2px solid #ffffff55; color: #f3f4f6; font-size: 10px; line-height: 1.55; }
.festival-preview strong { color: #fff; font-size: 11px; }
.festival-preview p { margin: 3px 0 0; }
.festival-checklist { flex: 1 1 100%; min-width: 0; padding: 8px 10px; border-left: 2px solid #ffffff30; color: #e4e7ec; font-size: 10px; line-height: 1.55; }
.festival-checklist strong { color: #fff; font-size: 11px; }
.festival-checklist p { margin: 3px 0 0; }
.festival-checklist ul { display: grid; gap: 2px; margin: 4px 0 0; padding-left: 17px; }
.festival-actions { display: flex; flex: 1 1 100%; justify-content: flex-end; gap: 6px; }
.festival-actions button { min-width: 72px; border-color: #ffffff30; font-size: 11px; }
.festival-actions .festival-apply { background: #ffffff12; }
@media (max-width: 380px) {
  .room-festivals { align-items: flex-start; flex-direction: column; gap: 7px; }
  .festival-options { max-width: 100%; }
  .festival-catalog, .festival-preview, .festival-actions { flex-basis: auto; width: 100%; }
}
</style>
