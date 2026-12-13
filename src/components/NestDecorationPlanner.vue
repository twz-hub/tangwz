<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, useId } from 'vue'
import {
  decorationCurrentSummary,
  decorationLayoutCatalog,
  decorationLayoutChecklist,
  decorationLayoutComparison,
  decorationLayoutCommitId,
  decorationLayoutPlan,
  decorationPlanToggleId,
  decorationThemeLabel,
} from '@/nest/decoration-planner'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, sampleFurnitureLayout, type FurnitureLayoutId } from '@/nest/furniture-editor'
import type { RoomFestival } from '@/nest/room-festivals'
import type { RoomGrowthDecorationId, RoomGrowthState } from '@/nest/room-growth'

const props = withDefaults(defineProps<{
  state: RoomGrowthState
  selectedLayout: FurnitureLayoutId
  theme: RoomFestival
  disabled?: boolean
  visible?: boolean
}>(), { disabled: false, visible: true })
const emit = defineEmits<{
  'select-layout': [id: FurnitureLayoutId]
  'toggle-decoration': [id: RoomGrowthDecorationId]
}>()
const id = useId()
const previewLayout = ref<FurnitureLayoutId | null>(null)
const composing = ref(false)

const plan = computed(() => decorationLayoutPlan(props.state, props.selectedLayout))
const currentSummary = computed(() => decorationCurrentSummary(props.state, props.selectedLayout))
const layoutCatalog = computed(() => decorationLayoutCatalog(props.state, props.selectedLayout, props.disabled))
const preview = computed(() => previewLayout.value
  ? decorationLayoutPlan(props.state, previewLayout.value)
  : null)
const comparison = computed(() => previewLayout.value
  ? decorationLayoutComparison(props.state, props.selectedLayout, previewLayout.value)
  : null)
const checklist = computed(() => previewLayout.value
  ? decorationLayoutChecklist(props.state, props.selectedLayout, previewLayout.value, props.disabled)
  : null)
const layoutButtons = computed(() => layoutCatalog.value.map(({ id, label, current, changedCount }) => {
  const { description } = FURNITURE_LAYOUTS.find(layout => layout.id === id)!
  const marker = current ? '（当前）' : previewLayout.value === id ? '（预演中）' : ''
  const impact = current ? '' : changedCount ? ` · 采用后移动 ${changedCount} 件墙饰` : ' · 墙饰位置不变'
  return { id, label: label + marker, description: description + impact, placements: sampleFurnitureLayout(id) }
}))
// Both drawings reuse the exact canonical plans; absent keepsakes stay absent.
const previewFrames = computed(() => preview.value ? [
  { side: 'current', label: `当前：${plan.value.layout.label}`, plan: plan.value },
  { side: 'candidate', label: `预演：${preview.value.layout.label}（尚未采用）`, plan: preview.value },
] : [])
function wallCoordinates(position: readonly [number, number, number]) {
  return { x: 18 + ((position[2] + 2.1) / 2.6) * 112, y: 43 - ((position[1] - 2.1) / .7) * 28 }
}
function wallPoint(position: readonly [number, number, number]): string {
  const { x, y } = wallCoordinates(position)
  return `translate(${x} ${y})`
}
// Only the canonical comparison's moved, placed items get an origin and a trail.
const previewMoves = computed(() => !preview.value || !comparison.value ? []
  : comparison.value.items.filter(item => item.changed).map(item => ({
    id: item.id,
    from: wallCoordinates(plan.value.placed.find(placed => placed.id === item.id)!.placement.position),
    to: wallCoordinates(preview.value!.placed.find(placed => placed.id === item.id)!.placement.position),
  })))
const alternateLayouts = computed(() => layoutCatalog.value.filter(option => !option.current))
const eligibleLayoutCount = computed(() => alternateLayouts.value.filter(option => option.commitId !== null).length)
const layoutCatalogSummary = computed(() => `安全布局 ${layoutCatalog.value.length} 种 · 当前：${plan.value.layout.label} · 采用条件满足 ${eligibleLayoutCount.value}/${alternateLayouts.value.length} 个候选（仍需有效预演与确认）`)
const themeLabel = computed(() => decorationThemeLabel(props.theme))

function clearPreview(): void {
  previewLayout.value = null
}

function startComposition(): void {
  composing.value = true
  clearPreview()
}

watch(() => [props.state, props.selectedLayout, props.theme, props.disabled, props.visible], clearPreview)

function visibilityChanged(): void {
  if (document.hidden) clearPreview()
}

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})
onBeforeUnmount(clearPreview)
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibilityChanged)
})

function trustedClick(event: MouseEvent): boolean {
  return props.visible && !props.disabled && !document.hidden && !composing.value
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}

function selectPreview(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event) || !isFurnitureLayoutId(value)) return
  previewLayout.value = value
}

function applyPreview(event: MouseEvent): void {
  if (!trustedClick(event)) return
  const validId = decorationLayoutCommitId(props.selectedLayout, previewLayout.value, props.disabled)
  if (!validId) return
  emit('select-layout', validId)
  clearPreview()
}

function toggleDecoration(event: MouseEvent, value: unknown): void {
  if (!trustedClick(event)) return
  const validId = decorationPlanToggleId(props.state, value, props.disabled)
  if (validId) emit('toggle-decoration', validId)
}

function guardKeyboard(event: KeyboardEvent): void {
  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  if (event.key === 'Escape' && previewLayout.value) {
    clearPreview()
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (event.key !== 'Tab' && event.key !== 'Escape') event.stopPropagation()
}
</script>

<template>
  <section class="decoration-planner" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-hint`"
    data-decoration-planner @keydown="guardKeyboard" @keyup="guardKeyboard" @click.stop
    @compositionstart.stop="startComposition" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">墙饰摆放预演</h3>
    <p :id="`${id}-hint`" class="hint">只预演现有的安全墙饰布局；不会移动家具、书架或书本。选择布局仅建立预演，采用仍需另一次可信点击确认。</p>
    <p class="theme" role="status" aria-live="polite">当前装饰主题：{{ themeLabel }}</p>

    <details class="current-summary" data-current-decoration-summary>
      <summary>当前墙饰：共 {{ currentSummary.total }} 件 · 已摆放 {{ currentSummary.placed }} · 已收起 {{ currentSummary.stored }} · 未解锁 {{ currentSummary.locked }}</summary>
      <ul aria-label="当前墙饰状态">
        <li v-for="item in currentSummary.items" :key="item.id" :data-current-decoration="item.id">
          <strong>{{ item.title }}</strong>
          <span>{{ item.selected ? '当前已摆放' : item.unlocked ? '当前已收起' : '当前未解锁' }}</span>
          <span>{{ item.conditionLabel }}</span>
          <span v-if="item.selected">{{ item.placementLabel }}</span>
        </li>
      </ul>
      <p>采用布局只改变已摆放墙饰的位置，不会解锁或摆放已收起的墙饰。</p>
      <p data-decoration-current-layout-summary>当前安全布局：{{ plan.layout.label }}；本次采用只会比较 {{ currentSummary.placed }} 件已摆放墙饰的位置，已收起 {{ currentSummary.stored }} 件、未解锁 {{ currentSummary.locked }} 件均不自动摆放。</p>
    </details>

    <details class="current-summary" data-decoration-layout-catalog :aria-labelledby="`${id}-layout-catalog-summary`">
      <summary :id="`${id}-layout-catalog-summary`" data-decoration-layout-catalog-summary>{{ layoutCatalogSummary }} · 展开仅查看</summary>
      <p>满足采用条件只表示候选符合清单；查看或计数不创建预演，也不会采用布局。</p>
      <ul aria-label="现有安全布局">
        <li v-for="option in layoutCatalog" :key="option.id" :data-decoration-layout-option="option.id">
          <strong>{{ option.label }}{{ option.current ? ' · 当前布局' : '' }}</strong>
          <details class="current-summary" :data-decoration-layout-detail="option.id">
            <summary :id="`${id}-layout-impact-${option.id}`">{{ option.label }}：逐件位置与影响（只读） · <span :data-decoration-layout-effect-summary="option.id">采用时：移动 {{ option.effectCounts.moved }} · 原位不变 {{ option.effectCounts.unchanged }} · 已收起 {{ option.effectCounts.stored }} · 未解锁 {{ option.effectCounts.locked }}（件墙饰）</span></summary>
            <ul :aria-labelledby="`${id}-layout-impact-${option.id}`">
              <li v-for="item in option.items" :key="item.id" :data-layout-decoration="item.id" :data-layout-effect="item.effect">
                <strong>{{ item.title }}</strong><span>{{ item.conditionLabel }}</span><span>{{ item.effectLabel }}</span>
                <template v-if="item.effect === 'moved' || item.effect === 'unchanged'">
                  <span>当前：{{ item.beforeLabel }}</span><span>采用后：{{ item.afterLabel }}</span>
                </template>
              </li>
            </ul>
          </details>
          <details class="current-summary" :data-decoration-layout-conditions="option.id" :aria-labelledby="`${id}-layout-conditions-${option.id}`">
            <summary :id="`${id}-layout-conditions-${option.id}`">{{ option.label }}：{{ option.current ? '当前布局，无需重复采用' : option.commitId ? '布局条件满足，仍需有效预演与确认' : '布局条件未满足' }} · 已满足 {{ option.conditions.filter(condition => condition.met).length }}/{{ option.conditions.length }} 项条件 · {{ option.current ? '当前布局无需采用' : option.conditions.every(condition => condition.met) ? '采用条件已满足' : `仍需满足 ${option.conditions.filter(condition => !condition.met).length} 项` }} · 查看采用条件（只读）</summary>
            <ul :aria-labelledby="`${id}-layout-conditions-${option.id}`">
              <li v-for="condition in option.conditions" :key="condition.id" :data-layout-condition="condition.id">
                <span :aria-label="condition.met ? '满足' : '不满足'">{{ condition.met ? '满足' : '不满足' }}</span><span>{{ condition.label }}</span>
              </li>
            </ul>
            <p>{{ option.adoptionLabel }}</p>
            <p v-if="!option.current && !option.changedCount">已摆放墙饰移动数为零，不代表已采用此布局；已收起或未解锁墙饰不会自动摆放。</p>
          </details>
        </li>
      </ul>
      <p>已收起 {{ currentSummary.stored }} 件、未解锁 {{ currentSummary.locked }} 件均不受影响；查看目录不会预演或采用布局。</p>
    </details>

    <div class="layouts" role="group" aria-label="预演墙饰布局" :aria-describedby="`${id}-hint`">
      <button v-for="option in layoutButtons" :key="option.id" type="button"
        :data-decoration-plan-preview="option.id" :data-layout-choice="option.id" :disabled="disabled"
        :aria-pressed="previewLayout === option.id" :aria-label="`${option.label}：${option.description}`"
        @click="selectPreview($event, option.id)">
        <span class="layout-choice-copy"><strong>{{ option.label }}</strong><small>{{ option.description }}</small></span>
        <svg class="layout-miniature" viewBox="0 0 150 50" aria-hidden="true" focusable="false">
          <path class="layout-wall" d="M12 43V9h126v34" />
          <path class="layout-rail" d="M17 38h116" />
          <g v-for="item in option.placements" :key="item.id" class="layout-ornament"
            :class="[`ornament-${item.id}`, { 'is-stored': !plan.items.find(current => current.id === item.id)?.selected }]"
            :transform="wallPoint(item.position)">
            <circle r="5.5" /><path v-if="item.id === 'wall-sprig'" d="M0-3v6m-3-2 3-2 3 2" />
            <path v-else-if="item.id === 'keepsake-shelf'" d="M-4 2h8M-3 1l1-3h4l1 3" />
            <path v-else d="M0-3v5m-3-3h6" />
          </g>
        </svg>
      </button>
    </div>
    <p class="layout-legend">左墙位置示意：亮色为已摆放墙饰；淡色仅示意收起或未解锁的位置，不代表已摆放。采用不移动地面家具。</p>
    <p class="preview" aria-live="polite" aria-atomic="true">
      {{ preview ? `当前：${plan.layout.label}；预演：${preview.layout.label}。${comparison?.changedCount ? `${comparison.changedCount} 件已摆放墙饰将移动。` : '已摆放墙饰的位置不变。'}` : `当前布局：${plan.layout.label}。选择一个布局查看位置对比。` }}
    </p>
    <div v-if="preview" class="preview-diptych" data-layout-diptych>
      <figure v-for="frame in previewFrames" :key="frame.side" :data-layout-frame="frame.side">
        <figcaption>{{ frame.label }}</figcaption>
        <svg viewBox="0 0 150 50" aria-hidden="true" focusable="false">
          <path class="layout-wall" d="M12 43V9h126v34" />
          <path class="layout-rail" d="M17 38h116" />
          <g v-if="frame.side === 'candidate'" class="move-overlay">
            <g v-for="move in previewMoves" :key="move.id" :data-layout-move="move.id">
              <circle class="move-origin" :cx="move.from.x" :cy="move.from.y" r="5.5" />
              <line class="move-trail" :x1="move.from.x" :y1="move.from.y" :x2="move.to.x" :y2="move.to.y" />
            </g>
          </g>
          <g v-for="item in frame.plan.placed" :key="item.id" :data-preview-ornament="item.id"
            class="layout-ornament" :transform="wallPoint(item.placement.position)">
            <circle r="5.5" /><path v-if="item.id === 'wall-sprig'" d="M0-3v6m-3-2 3-2 3 2" />
            <path v-else-if="item.id === 'keepsake-shelf'" d="M-4 2h8M-3 1l1-3h4l1 3" />
            <path v-else d="M0-3v5m-3-3h6" />
          </g>
        </svg>
        <p v-if="!frame.plan.placed.length" class="empty-wall">当前没有已摆放墙饰</p>
      </figure>
      <p class="diptych-note">并排图只画已摆放墙饰；左为当前，右为预演，候选图中虚线圆为原位，连线通向实线新位置，位置细节见下方清单。收起和未解锁项不补画，预演不会改动场景。</p>
    </div>
    <section v-if="checklist" class="checklist" aria-label="采用条件与影响清单">
      <h4 :id="`${id}-conditions`">「{{ preview?.layout.label }}」采用条件</h4>
      <ul class="conditions" :aria-labelledby="`${id}-conditions`">
        <li v-for="condition in checklist.conditions" :key="condition.id">
          <span :aria-label="condition.met ? '满足' : '不满足'">{{ condition.met ? '满足' : '不满足' }}</span>{{ condition.label }}
        </li>
      </ul>
      <p :id="`${id}-impact-summary`" class="impact-summary">{{ checklist.changedCount }} 件已摆放墙饰将移动；其他墙饰按下列状态保持不变或不占位置。</p>
      <h4>完整影响</h4>
      <ul class="comparison" :aria-label="`「${preview?.layout.label}」全部墙饰采用影响`" :aria-describedby="`${id}-impact-summary`">
        <li v-for="item in checklist.items" :key="item.id" :data-impact="item.effect">
          <strong>{{ item.title }}</strong><span>{{ item.conditionLabel }}</span><span>{{ item.effectLabel }}</span>
          <template v-if="item.effect === 'moved' || item.effect === 'unchanged'">
            <span>之前：{{ item.beforeLabel }}</span><span>之后：{{ item.afterLabel }}</span>
          </template>
        </li>
      </ul>
    </section>
    <p v-if="preview?.guidance" class="guidance">{{ preview.guidance }}</p>
    <p v-if="checklist" :id="`${id}-adoption`" class="adoption" role="status">
      <template v-if="previewLayout === selectedLayout">这是当前布局，无需重复采用。</template>
      <template v-else-if="checklist.commitId">
        {{ checklist.changedCount ? '条件满足' : '墙饰位置不变，但布局尚未切换' }}；点击下方按钮才会采用此布局。
      </template>
      <template v-else>当前不满足采用条件；预演不会改变布局。</template>
    </p>
    <div class="preview-actions">
      <button type="button" class="apply" data-decoration-plan-apply :aria-describedby="preview && checklist ? `${id}-adoption` : undefined" :disabled="disabled || !previewLayout || previewLayout === selectedLayout"
        @click="applyPreview($event)">
        {{ !preview ? '请先预演布局' : previewLayout === selectedLayout ? `已是「${preview.layout.label}」，无需切换` : `采用布局「${preview.layout.label}」` }}
      </button>
      <button v-if="previewLayout" type="button" class="cancel" data-decoration-plan-cancel :disabled="disabled"
        @click="clearPreview">取消布局「{{ preview?.layout.label }}」预演</button>
    </div>

    <ul class="decorations" aria-label="已有墙饰">
      <li v-for="item in plan.items" :key="item.id">
        <span><strong>{{ item.title }}</strong><small>{{ item.unlocked ? item.selected ? '已摆放' : '已解锁' : '未解锁' }}</small></span>
        <small class="placement">{{ item.placementLabel }}</small>
        <button type="button" :data-decoration-plan-toggle="item.id" :disabled="disabled || !item.unlocked"
          :aria-pressed="item.selected" :aria-label="`${item.unlocked ? item.selected ? '收起' : '摆放' : '未解锁'}「${item.title}」，${item.unlocked ? item.selected ? '已摆放' : '已解锁' : '尚未解锁'}`"
          @click="toggleDecoration($event, item.id)">{{ item.unlocked ? item.selected ? '收起' : '摆放' : '未解锁' }}「{{ item.title }}」</button>
      </li>
    </ul>
    <p v-if="!preview && !plan.items.some(item => item.unlocked)" class="guidance">{{ plan.guidance }}</p>
    <p v-else-if="!preview && !plan.placed.length" class="guidance">{{ plan.guidance }}</p>
    <p class="privacy">预演和按钮只调用当前访问中的已有装饰状态，不购买、不上传、不新增保存；关闭或离开后预演清空。</p>
  </section>
</template>

<style scoped>
.decoration-planner { min-width: 0; color: #fff; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 14px; font-weight: 600; }
.hint, .theme, .preview, .privacy { margin: 7px 0 0; color: #e4e7ec; }
.current-summary { margin-top: 8px; color: #e4e7ec; }
.current-summary summary { min-height: 32px; padding: 4px 0; color: #fff; cursor: pointer; }
.current-summary ul { display: grid; gap: 5px; margin: 5px 0 0; padding: 0; list-style: none; }
.current-summary li { display: grid; gap: 1px; padding-left: 8px; border-left: 2px solid #ffffff40; }
.current-summary li span, .current-summary p { color: #e4e7ec; }
.current-summary p { margin: 6px 0 0; }
.theme, .preview { color: #fff; }
.layouts { display: grid; gap: 5px; margin-top: 10px; }
.layouts button, .apply, .decorations button { display: flex; align-items: center; gap: 8px; min-width: 44px; min-height: 44px; padding: 7px 9px; border: 1px solid transparent; border-radius: 8px; color: #fff; background: transparent; font: inherit; text-align: left; cursor: pointer; touch-action: manipulation; }
.layouts button { position: relative; width: 100%; justify-content: space-between; gap: 10px; overflow: hidden; border-color: #ffffff20; background: linear-gradient(115deg, #ffffff0b, #ffffff03 65%, #ffffff09); }
.layouts button[aria-pressed='true'] { border-color: #d6c6a5a8; background: linear-gradient(115deg, #d6c6a526, #ffffff08); box-shadow: inset 0 0 0 1px #d6c6a51c, 0 0 18px #d6c6a512; }
.layout-legend { margin: 6px 0 0; color: #e4e7ec; font-size: 11px; }
.layout-choice-copy { display: grid; gap: 2px; min-width: 120px; text-align: left; }
.layout-choice-copy strong { font-weight: 650; }
.layouts small { color: #e4e7ec; }
.layout-miniature { width: min(36%, 150px); min-width: 94px; height: 44px; overflow: visible; }
.layout-wall, .layout-rail { fill: none; stroke: #ffffff55; stroke-width: 1.2; }
.layout-rail { stroke: #ffffff86; stroke-width: 2; }
.layout-ornament circle { fill: #ffffff1c; stroke: #fff; stroke-width: 1.6; }
.layout-ornament path { fill: none; stroke: #fff; stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
.layout-ornament.is-stored { opacity: .3; }
.preview-diptych { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
.preview-diptych figure { min-width: 0; margin: 0; padding: 10px 6px; border: 1px solid #ffffff50; border-radius: 10px; }
.preview-diptych figure[data-layout-frame='candidate'] { border-style: dashed; }
.preview-diptych figcaption { min-height: 3.2em; font-weight: 600; }
.preview-diptych svg { display: block; width: 100%; height: auto; }
.move-overlay { pointer-events: none; }
.move-origin, .move-trail { fill: none; stroke: #ffffff80; stroke-width: 1; stroke-dasharray: 2 2; }
.move-trail { stroke-width: .8; }
.empty-wall { margin: 4px 0 0; color: #e4e7ec; }
.diptych-note { grid-column: 1 / -1; margin: 0; color: #e4e7ec; }
@media (max-width: 360px) { .preview-diptych { grid-template-columns: 1fr; } .preview-diptych figcaption { min-height: 0; } }
@media (max-width: 420px) { .layout-miniature { width: 90px; min-width: 90px; } .layout-choice-copy { min-width: 0; } }
button[aria-pressed='true'] { border-color: #ffffff40; background: #ffffff10; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { color: #d5d9e0; cursor: default; }
.preview-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }
.apply, .cancel { justify-content: center; border-color: #ffffff30; }
.apply { flex: 1 1 180px; }
.cancel { flex: 0 0 auto; }
.guidance, .comparison, .checklist { margin: 7px 0 0; color: #fff; }
.checklist h4 { margin: 8px 0 0; font-size: 12px; }
.conditions, .comparison { display: grid; gap: 5px; padding: 0; list-style: none; }
.conditions li { display: flex; gap: 6px; }
.impact-summary, .adoption { margin: 7px 0 0; color: #fff; }

.comparison li { display: grid; gap: 1px; padding-left: 8px; border-left: 2px solid #ffffff40; }
.comparison span, .placement { color: #e4e7ec; }
.decorations { display: grid; gap: 5px; margin: 12px 0 0; padding: 0; list-style: none; }
.decorations li { display: flex; align-items: center; gap: 8px; min-width: 0; }
.decorations li > span { display: grid; min-width: 0; flex: 1; }
.decorations small { color: #d5d9e0; }
.placement { flex: 0 1 auto; }
.decorations button { flex: 0 0 auto; justify-content: center; }
</style>
