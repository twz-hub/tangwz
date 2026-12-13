<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { CAT_INTERACTION_CARDS, CAT_INTERACTION_GOALS, getCatInteractionChoices, getCatInteractionCatalog, getCatInteractionReceiptRelation, getCatInteractionRequestExplanation, getCatInteractionRequestGuide, isCatInteractionAction, type CatInteractionAction, type CatInteractionGoal } from '@/nest/cat-interaction-cards'

const props = withDefaults(defineProps<{
  disabled?: boolean
  visible?: boolean
  receipt?: CatInteractionAction | null
  sessionToken: number
  sceneGeneration: number
}>(), { disabled: false, visible: true, receipt: null })
const emit = defineEmits<{
  perform: [event: MouseEvent, action: CatInteractionAction, sessionToken: number, sceneGeneration: number]
}>()
const id = useId()
const selection = ref<CatInteractionAction | null>(null)
const goal = ref<CatInteractionGoal>('all')
const choices = computed(() => getCatInteractionChoices(goal.value))
const selectedCard = computed(() => CAT_INTERACTION_CARDS.find(card => card.id === selection.value))
const requestExplanation = computed(() => getCatInteractionRequestExplanation(selection.value))
const receiptRelation = computed(() => getCatInteractionReceiptRelation(selection.value, props.receipt))
const composing = ref(false)
const documentHidden = ref(false)
const panelState = computed(() => ({
  visible: props.visible,
  disabled: props.disabled,
  documentHidden: documentHidden.value,
  composing: composing.value,
}))
const catalog = computed(() => getCatInteractionCatalog(
  props.disabled || !props.visible || documentHidden.value ? null : props.receipt, panelState.value))
const requestGuide = computed(() => getCatInteractionRequestGuide(selection.value, panelState.value))
const catalogGuides = computed(() => CAT_INTERACTION_CARDS.map(card =>
  getCatInteractionRequestGuide(card.id, panelState.value)!,
))
const requestableCount = computed(() => catalogGuides.value.filter(guide => guide.canRequest).length)
const catalogStatus = computed(() => {
  const blockers = new Set(catalogGuides.value.flatMap(guide => guide.blockers))
  return blockers.size
    ? `暂不可请求：${[...blockers].map(blocker => blocker.replace(/。$/, '')).join('、')}`
    : '请求条件满足'
})
const receiptLabel = computed(() => {
  if (props.disabled || !props.visible || documentHidden.value) return ''
  switch (props.receipt) {
    case 'pet': return '场景已确认：摸摸麦麦。'
    case 'wand': return '场景已确认：逗猫棒互动。'
    case 'yarn': return '场景已确认：毛线球互动。'
    default: return ''
  }
})
let active = true

function clearSelection(): void {
  selection.value = null
  composing.value = false
}

function resetChoices(): void {
  clearSelection()
  goal.value = 'all'
}

function chooseGoal(event: MouseEvent, value: unknown): void {
  if (!acceptsClick(event) || !CAT_INTERACTION_GOALS.some(item => item.id === value)) return
  clearSelection()
  goal.value = value as CatInteractionGoal
}

function suggest(event: MouseEvent): void {
  if (!acceptsClick(event)) return
  const index = choices.value.findIndex(card => card.id === selection.value)
  selection.value = choices.value[(index + 1) % choices.value.length]?.id ?? null
}

function acceptsClick(event: MouseEvent): boolean {
  return active && props.visible && !props.disabled && !document.hidden && !composing.value
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}

function select(event: MouseEvent, action: unknown): void {
  if (acceptsClick(event) && isCatInteractionAction(action) && choices.value.some(card => card.id === action)) selection.value = action
}

function cancelSelection(event: MouseEvent): void {
  if (acceptsClick(event)) clearSelection()
}

function perform(event: MouseEvent): void {
  if (!acceptsClick(event) || !isCatInteractionAction(selection.value)) return
  const action = selection.value
  // Consume this confirmation before dispatch: a request never marks progress.
  clearSelection()
  emit('perform', event, action, props.sessionToken, props.sceneGeneration)
}

function guardKeyboard(event: KeyboardEvent): void {
  const isComposing = composing.value || event.isComposing || event.keyCode === 229
  if (isComposing) {
    // Keep every composition key, including Escape/Tab, inside the panel.
    event.stopPropagation()
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') event.preventDefault()
    return
  }
  // Outside IME composition, preserve native focus navigation and panel Escape.
  if (event.key === 'Escape' || event.key === 'Tab') return
  event.stopPropagation()
}

function visibilityChanged(): void {
  documentHidden.value = document.hidden
  if (documentHidden.value) resetChoices()
}

watch(() => [props.disabled, props.visible], () => {
  if (props.disabled || !props.visible) resetChoices()
}, { flush: 'sync' })
watch(() => [props.sessionToken, props.sceneGeneration], resetChoices, { flush: 'sync' })

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})
onBeforeUnmount(() => {
  active = false
  clearSelection()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <section v-if="visible && !documentHidden" class="cat-interaction-cards" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-note`"
    @keydown="guardKeyboard" @keyup="guardKeyboard" @focusout="composing = false"
    @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">陪麦麦玩一会儿</h3>
    <p :id="`${id}-note`" class="note">先选卡片阅读说明，再点击“请求”按钮。这里只请求互动，是否可用及完成进度以场景为准；不收集文字，也不保存或上传。</p>
    <p class="note" role="status" data-cat-interaction-receipt aria-live="polite" aria-atomic="true">{{ receiptLabel }}</p>
    <details class="request-guide" data-cat-interaction-catalog>
      <summary data-cat-interaction-count-summary>三种互动 · 选择前对照 · 本面板允许请求 {{ requestableCount }} / {{ catalog.length }} 种 · {{ catalogStatus }}</summary>
      <p class="note" data-cat-interaction-catalog-receipt>{{ receiptLabel || '暂无场景回执' }}（不代表本次请求完成）</p>
      <p :id="`${id}-catalog-note`" class="note">这里只对照说明，无需选择卡片；展开不会请求互动。三张卡共用面板资格，不表示场景里同样可用；允许请求后仍须先选卡，再可信点击“请求”按钮。下列“所选”指对应卡片，当前回执不证明下一次请求完成。</p>
      <ol aria-label="互动请求条件对照" :aria-describedby="`${id}-catalog-note`">
        <li v-for="card in catalog" :key="card.id" :data-cat-interaction-catalog-entry="card.id">
          <details class="request-guide" :data-cat-interaction-catalog-details="card.id">
            <summary :data-cat-interaction-catalog-summary="card.id">{{ card.label }} · {{ card.readinessLabel }} · 查看条件与回执说明</summary>
            <p :id="`${id}-intro-${card.id}`" class="description">{{ card.description }}</p>
            <p class="readiness" :data-cat-interaction-catalog-readiness="card.id">{{ card.readiness }}</p>
            <p class="explanation">{{ card.requestExplanation }}</p>
            <p class="receipt-relation">{{ card.receiptRelation }}</p>
          </details>
        </li>
      </ol>
    </details>
    <div class="actions" role="group" aria-label="这次想怎样陪伴" :aria-describedby="`${id}-goal-note`">
      <button v-for="item in CAT_INTERACTION_GOALS" :key="item.id" type="button" :data-cat-interaction-goal="item.id"
        :aria-pressed="goal === item.id" :disabled="disabled" @click="chooseGoal($event, item.id)">{{ item.label }}</button>
    </div>
    <p :id="`${id}-goal-note`" class="note">按你的偏好筛选，不判断猫的心情。也可以点“帮我选一个”；推荐只选卡，仍须另点请求。</p>
    <button type="button" data-cat-interaction-suggest :disabled="disabled || composing || (choices.length === 1 && !!selection)" @click="suggest">{{ selection ? (choices.length > 1 ? '换一个建议' : '已选本组唯一建议') : '帮我选一个' }}</button>
    <ul class="cards" role="list" aria-label="选择猫咪互动" :aria-describedby="`${id}-note`">
      <li v-for="card in choices" :key="card.id">
        <button type="button" :data-cat-interaction-card="card.id" :disabled="disabled" :aria-pressed="selection === card.id"
          :aria-describedby="`${id}-intro-${card.id}`" @click="select($event, card.id)">
          {{ card.label }}{{ selection === card.id ? '（已选）' : '' }}
        </button>
      </li>
    </ul>
    <p :id="`${id}-description`" class="description" data-cat-interaction-description role="status" aria-live="polite" aria-atomic="true">{{ selectedCard ? selectedCard.description : '选择一张卡片，看看怎样陪麦麦。' }}</p>
    <template v-if="selectedCard && requestGuide">
      <p class="note" data-cat-interaction-observation>{{ selectedCard.observation }}</p>
      <p class="readiness" :id="`${id}-readiness`" data-cat-interaction-readiness>{{ requestGuide.readiness }}</p>
      <p class="receipt-relation" data-cat-interaction-request-receipt-summary>请求条件：{{ requestGuide.canRequest ? '本面板无阻塞项' : `本面板有 ${requestGuide.blockers.length} 项阻塞` }}；回执关系：{{ receiptRelation }} 请求路径：选卡后可信点击“请求：{{ selectedCard.performLabel }}”发起请求；只有当前有效场景新的真实互动 revision 才确认。</p>
      <details :key="requestGuide.action" class="request-guide" data-cat-interaction-guide>
        <summary :id="`${id}-steps-${requestGuide.action}`">{{ requestGuide.label }} · {{ requestGuide.canRequest ? '本面板可请求 · 不代表场景接受或完成' : '本面板暂不可请求 · 查看原因' }} · 请求步骤与确认边界 · 展开仅阅读，不会请求互动</summary>
        <ol :aria-labelledby="`${id}-steps-${requestGuide.action}`"><li v-for="step in requestGuide.steps" :key="step">{{ step }}</li></ol>
        <p class="explanation" data-cat-interaction-explanation>{{ requestExplanation }}</p>
        <p class="receipt-relation" data-cat-interaction-receipt-relation>{{ receiptRelation }}</p>
      </details>
      <div class="actions">
        <button type="button" data-cat-interaction-perform :disabled="!requestGuide.canRequest" :aria-describedby="`${id}-description ${id}-readiness`" @click="perform">请求：{{ selectedCard.performLabel }}</button>
        <button type="button" data-cat-interaction-cancel @click="cancelSelection">取消选择「{{ selectedCard.label }}」</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.cat-interaction-cards { min-width: 0; color: #f5f5ed; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 1rem; }
.note, .description { margin: 8px 0; color: #d3e0d8; }
.cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 10px 0; padding: 0; list-style: none; }
button { box-sizing: border-box; width: 100%; min-width: 44px; min-height: 44px; padding: 7px 10px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: inherit; font: inherit; white-space: normal; overflow-wrap: anywhere; cursor: pointer; touch-action: manipulation; }
button[aria-pressed="true"] { background: #ffffff20; border-color: #ffffffa0; }
[data-cat-interaction-suggest] { margin: 6px 0 8px; }
button:hover:not(:disabled) { background: #ffffff12; }
button:active:not(:disabled) { background: #ffffff20; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:disabled { opacity: .6; cursor: default; }
.actions { display: flex; gap: 6px; flex-wrap: wrap; }
.actions button { flex: 1 1 160px; }
.readiness, .explanation, .receipt-relation { margin: 8px 0; color: #d3e0d8; }
.request-guide { margin: 8px 0; }
summary { padding: 8px 0; min-height: 44px; box-sizing: border-box; cursor: pointer; }
summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.request-guide ol { padding-left: 22px; margin: 8px 0; color: #d3e0d8; }
.request-guide li + li { margin-top: 4px; }
@media (max-width: 360px) { .cards { grid-template-columns: 1fr; } }
</style>
