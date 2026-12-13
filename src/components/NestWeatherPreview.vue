<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import {
  OFFLINE_WEATHER_PREVIEW_GUIDE,
  offlineWeatherPreviewApplication,
  offlineWeatherPreviewCatalog,
  offlineWeatherPreviewComparison,
  offlineWeatherPreviewGuide,
  type OfflineWeatherPreviewMode,
} from '@/nest/offline-weather-preview'

const props = withDefaults(defineProps<{
  selected: OfflineWeatherPreviewMode
  disabled?: boolean
  visible?: boolean
}>(), { disabled: false, visible: true })
const emit = defineEmits<{ select: [mode: OfflineWeatherPreviewMode] }>()
const id = useId()
const options = OFFLINE_WEATHER_PREVIEW_GUIDE
const previewMode = ref<OfflineWeatherPreviewMode | null>(null)
const previewBase = ref<OfflineWeatherPreviewMode | null>(null)
const composing = ref(false)
const documentHidden = ref(typeof document !== 'undefined' && document.hidden)
let selectionEvent: MouseEvent | null = null
let consumeEscapeKeyup = false
let disposed = false

const current = () => offlineWeatherPreviewGuide(props.selected)
const panelConditions = () => ({
  available: available(),
  unavailableReason: [
    !props.visible && '面板隐藏', props.disabled && '面板禁用',
    composing.value && '输入法组合中', documentHidden.value && '页面后台',
  ].filter(Boolean).join('、') || '面板不可用',
})
const catalogPanel = computed(panelConditions)
const catalog = computed(() => offlineWeatherPreviewCatalog(
  props.selected, catalogPanel.value.available, catalogPanel.value.unavailableReason,
))
const catalogOverview = computed(() => {
  const value = catalog.value
  const candidates = value?.options.filter(option => option.changed) ?? []
  const eligible = candidates.filter(option => option.panelEligible).length
  return {
    current: value?.current.label ?? '未知插画模式',
    changed: candidates.length,
    eligible,
    guidance: eligible ? '可选择其他插画预演' : `${catalogPanel.value.unavailableReason}，暂不可预演`,
  }
})
const comparison = () => offlineWeatherPreviewComparison(props.selected, previewMode.value)
const applyLabel = computed(() => {
  const target = comparison()
  if (!target) return '请先预演插画'
  return target.changed ? `确认应用插画「${target.proposed.label}」` : `已是「${target.current.label}」，无需切换`
})
const available = () => !disposed && props.visible && !props.disabled && !composing.value
  && !documentHidden.value && (typeof document === 'undefined' || !document.hidden)
const application = () => offlineWeatherPreviewApplication(
  props.selected,
  previewMode.value,
  available() && previewBase.value === props.selected,
  panelConditions(),
)
const canApplyPreview = () => application()?.canApply === true

function clearPreview(): void {
  previewMode.value = null
  previewBase.value = null
  selectionEvent = null
  consumeEscapeKeyup = false
}

function reset(): void {
  clearPreview()
  composing.value = false
}

watch(() => [props.selected, props.disabled, props.visible] as const, reset, { flush: 'sync' })

function onVisibilityChange(): void {
  documentHidden.value = document.hidden
  if (documentHidden.value) reset()
}
onMounted(() => {
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  disposed = true
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
  reset()
})

function trustedClick(event: MouseEvent): boolean {
  return available() && typeof MouseEvent !== 'undefined' && event instanceof MouseEvent
    && event.type === 'click' && event.isTrusted && !event.defaultPrevented
}

function selectPreview(event: MouseEvent, value: unknown): void {
  const option = offlineWeatherPreviewGuide(value)
  if (!trustedClick(event) || !option || !current()) return
  previewMode.value = option.mode
  previewBase.value = props.selected
  selectionEvent = event
}

function applyPreview(event: MouseEvent): void {
  if (!trustedClick(event) || event === selectionEvent || !canApplyPreview()) return
  const mode = comparison()!.proposed.mode
  clearPreview()
  // Parent owns scene/generation validation and the existing controller setter.
  emit('select', mode)
}

function cancelPreview(event: MouseEvent): void {
  if (trustedClick(event)) clearPreview()
}

function guardKeyboard(event: KeyboardEvent): void {
  const target = event.target as { closest?: (selector: string) => unknown } | null
  if (target?.closest?.('input, textarea, select, summary, [contenteditable]:not([contenteditable="false"])')) {
    // Keep native editing/navigation defaults, but never drive the parent menu or scene.
    event.stopPropagation()
    return
  }
  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  if (event.key === 'Escape') {
    if (event.type === 'keyup' && consumeEscapeKeyup) {
      consumeEscapeKeyup = false
      event.stopPropagation()
      return
    }
    if (previewMode.value === null) return
    event.stopPropagation()
    event.preventDefault()
    clearPreview()
    if (event.type === 'keydown') consumeEscapeKeyup = true
    return
  }
  if (event.key !== 'Tab') event.stopPropagation()
}
</script>

<template>
  <section v-if="props.visible" class="weather-preview" data-weather-preview
    :aria-labelledby="`${id}-weather-heading`" :aria-describedby="`${id}-weather-copy`"
    @click.stop @keydown="guardKeyboard" @keyup="guardKeyboard"
    @compositionstart.stop="clearPreview(); composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-weather-heading`">窗外插画 · 非实时天气</h3>
    <p :id="`${id}-weather-copy`">仅本次访问的离线插画，不是天气观测或预报。手动选择不改变真实猫作息、庭院时段或窗光采样。选择按钮仅建立文字预演，应用仍需另一次可信点击确认。</p>
    <p role="status" aria-live="polite" aria-atomic="true" data-weather-catalog-count-summary>
      当前：<span data-weather-catalog-current>{{ catalogOverview.current }}</span> ·
      与当前不同的候选数：<span data-weather-catalog-changed-count>{{ catalogOverview.changed }}</span> ·
      其中面板当前具备资格的候选数：<span data-weather-catalog-eligible-count>{{ catalogOverview.eligible }}</span>。
      仅为目录资格计数，不创建预演、不确认或应用；真实申请仍须可信选择，再由另一次可信点击确认。
    </p>
    <details data-weather-catalog>
      <summary>选择前查看四种插画对照 · {{ catalog ? `当前：${catalogOverview.current} · ${catalogOverview.guidance}` : '当前模式无效' }}（展开仅阅读）</summary>
      <template v-if="catalog">
        <p>当前：{{ catalog.current.label }}。{{ catalog.current.description }}</p>
        <details v-for="option in catalog.options" :key="option.mode" :data-weather-catalog-mode="option.mode"
          :data-weather-catalog-changed="option.changed" :data-weather-catalog-eligible="option.panelEligible">
          <summary data-weather-candidate-label>{{ option.label }}{{ option.changed ? '' : '（当前）' }} · {{ option.changed ? '候选不同' : '无需切换' }} · {{ option.panelEligible ? '面板具备资格' : '面板暂无资格' }} · 目录待满足 {{ option.unmetConditions.length }} 项</summary>
          <p>{{ option.label }}：{{ option.description }}</p>
          <p>当前 → 候选：{{ catalog.current.label }} → {{ option.label }}。</p>
          <p data-weather-catalog-summary>{{ option.summary }}</p>
          <ul v-if="option.unmetConditions.length" data-weather-catalog-unmet :aria-label="`「${option.label}」待满足条件`">
            <li v-for="condition in option.unmetConditions" :key="condition.key"
              :data-unmet-condition="condition.key">尚未满足：{{ condition.text }}</li>
          </ul>
          <ul :aria-label="`「${option.label}」插画影响范围`">
            <li v-for="effect in option.effects" :key="effect.key" :data-weather-catalog-effect="effect.key">{{ effect.text }}</li>
          </ul>
        </details>
      </template>
      <p v-else>当前插画模式无效，无法对照或预演。</p>
      <p>以下未满足项仅按目录自身未创建预演列出，不代替实际预演状态；面板资格不代表场景已接受。展开不会选择、预演或应用；切换仍需可信点击选择后再单独确认，确认必须是另一次可信点击，且预演仍有效、可用并与当前模式不同，才由原父级校验并请求切换。</p>
    </details>
    <div class="weather-options" role="group" aria-label="选择窗外插画的文字预演" :aria-describedby="`${id}-weather-copy`">
      <button v-for="option in options" :key="option.mode" type="button" :disabled="props.disabled"
        :aria-pressed="props.selected === option.mode" :data-weather-mode="option.mode"
        @click="selectPreview($event, option.mode)">{{ option.label }}{{ props.selected === option.mode ? '（当前）' : previewMode === option.mode ? '（预演中）' : '' }}</button>
    </div>
    <p data-weather-current role="status" aria-live="polite" aria-atomic="true">当前：{{ current()?.label ?? '未知插画模式' }}。{{ current()?.description }}</p>
    <div v-if="comparison()" role="status" aria-live="polite" aria-atomic="true" data-weather-comparison>
      <p>当前 → 拟议：{{ comparison()!.current.label }} → {{ comparison()!.proposed.label }}</p>
      <p>{{ comparison()!.proposed.description }}</p>
      <p>{{ comparison()!.changed ? '仅文字预演，尚未应用。确认后才请求切换现有插画。' : '模式未改变，无需应用。' }}</p>
      <p v-if="application()" :id="`${id}-confirmation`" data-weather-confirmation-summary>确认前条件已满足 {{ application()!.conditions.filter(condition => condition.satisfied).length }}/{{ application()!.conditions.length }} 项；{{ canApplyPreview() ? `仍需另一次可信点击“${applyLabel}”才会向原父级请求切换。` : '当前不可确认，需先重新建立有效且与当前不同的文字预演。' }}此摘要不代表场景已接受、已确认或已应用。</p>
      <details v-if="application()" data-weather-application>
        <summary>查看应用条件与影响范围 · 已满足 {{ application()!.conditions.filter(condition => condition.satisfied).length }}/{{ application()!.conditions.length }} 项 · 影响 {{ application()!.effects.length }} 项（插画 {{ application()!.effects.filter(effect => effect.key === 'illustration').length }} · 其余 {{ application()!.effects.filter(effect => effect.key !== 'illustration').length }} 项保持不变）（摘要不代表场景已接受或已应用）</summary>
        <h4 :id="`${id}-application-conditions`">应用条件</h4>
        <ul data-weather-conditions :aria-labelledby="`${id}-application-conditions`">
          <li v-for="condition in application()!.conditions" :key="condition.key"
            :data-condition="condition.key" :data-satisfied="condition.satisfied">{{ condition.text }}</li>
        </ul>
        <h4 :id="`${id}-application-effects`">影响范围</h4>
        <ul data-weather-effects :aria-labelledby="`${id}-application-effects`">
          <li v-for="effect in application()!.effects" :key="effect.key" :data-effect="effect.key">{{ effect.text }}</li>
        </ul>
      </details>
    </div>
    <div v-if="previewMode !== null" class="form-row end">
      <button type="button" data-weather-apply :aria-describedby="application() ? `${id}-confirmation` : undefined" :disabled="!canApplyPreview()" @click="applyPreview($event)">{{ applyLabel }}</button>
      <button type="button" data-weather-cancel :disabled="props.disabled" @click="cancelPreview($event)">取消插画「{{ offlineWeatherPreviewGuide(previewMode)?.label }}」预演</button>
    </div>
  </section>
</template>

<style scoped>
.weather-preview { min-width: 0; padding: 10px 0 4px; color: #fff; }
.weather-preview h3 { margin: 0; font-size: 13px; font-weight: 600; }
.weather-preview p { margin: 6px 0; color: #e4e7ec; font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.weather-options { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0; }
.weather-preview button { min-width: 48px; min-height: 44px; padding: 6px 8px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: #fff; font: inherit; font-size: 11px; cursor: pointer; touch-action: manipulation; }
.weather-preview button[aria-pressed='true'] { border-color: #ffffff55; }
.weather-preview button:hover:not(:disabled) { background: #ffffff18; }
.weather-preview button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.weather-preview button:disabled { color: #d5d9e0; cursor: default; }
</style>
