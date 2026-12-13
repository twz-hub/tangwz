<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { CAT_INTERACTION_CARDS, CAT_INTERACTION_GOALS, CAT_PAPER_CHASE_START, getCatPaperChaseNode, getCatPaperChaseChoice, getCatInteractionChoices, getCatInteractionCatalog, getCatInteractionReceiptRelation, getCatInteractionRequestExplanation, getCatInteractionRequestGuide, isCatInteractionAction, type CatInteractionAction, type CatInteractionGoal, type CatPaperChaseNodeId } from '@/nest/cat-interaction-cards'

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
const requestedAction = ref<CatInteractionAction | null>(null)
const illustratedSelection = ref<CatInteractionAction | null>(null)
// Authored still poses explain the selected card, not a timeline of scene events.
const selectionPoses: Record<CatInteractionAction, readonly { label: string, transform: string, trail: string }[]> = {
  pet: [
    { label: '手掌靠近', transform: 'translate(8 1) rotate(-16 14 14)', trail: 'M13 37q4-5 10-5' },
    { label: '轻轻抚过', transform: 'translate(27 8) rotate(12 14 14)', trail: 'M29 5q10-3 18 3' },
    { label: '留一点空隙', transform: 'translate(10 0) rotate(-8 14 14)', trail: 'M28 30h9' },
  ],
  wand: [
    { label: '玩具在一侧', transform: 'translate(4 1) rotate(-22 14 14)', trail: 'M12 35q-3-8 1-13' },
    { label: '换一个方向', transform: 'translate(29 0) rotate(28 14 14)', trail: 'M26 7q12-7 24 0' },
    { label: '停一停再玩', transform: 'translate(14 8) rotate(-4 14 14)', trail: 'M15 41h12' },
  ],
  yarn: [
    { label: '线团落在地面', transform: 'translate(2 28) scale(.8)', trail: 'M4 55h18' },
    { label: '轻轻滚一小段', transform: 'translate(19 28) rotate(24 11 11) scale(.8)', trail: 'M3 48q8-4 15 0' },
    { label: '留在一旁', transform: 'translate(5 28) scale(.8)', trail: 'M27 49h8' },
  ],
}
const selectionFeedback = computed(() => selectedCard.value && illustratedSelection.value === selection.value
  && props.visible && !props.disabled && !documentHidden.value && !composing.value ? selectedCard.value : null)
const requestedCard = computed(() => CAT_INTERACTION_CARDS.find(card => card.id === requestedAction.value))
const gestureArt: Record<CatInteractionAction, string> = {
  pet: 'M6 17V9a1.5 1.5 0 0 1 3 0v3-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v7c0 5-3 7-6 7s-4-2-6-4l-3-3a1.5 1.5 0 0 1 2-2Z',
  wand: 'M4 23 14 9M14 9l2-5 4-2M14 9l5 1 4-3M14 9l1 5 5 1M9 5l1-2M3 11l2-1',
  yarn: 'M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM4 7q8-1 13 9M3 11q7-1 12 7M10 3q7 4 9 10M15 18c0 6 9 6 9 1q0-3-2-2',
}
// Fixed authored riddles are a panel-only game, never a scene response.
const riddles = [
  { answer: 'pet', clue: '不用玩具，只用手掌轻轻靠近，适合安静陪伴。' },
  { answer: 'wand', clue: '细杆带着小玩具移动，让目光追随它的方向。' },
  { answer: 'yarn', clue: '圆圆一团绕着线，沿地面滚一滚。' },
] as const
const riddle = ref<number | null>(null)
const guessAnswer = ref<CatInteractionAction | null>(null)
const riddleRevision = ref(0)
const guessCorrect = computed(() => riddle.value !== null && guessAnswer.value === riddles[riddle.value]?.answer)
const guessFeedback = computed(() => {
  if (!guessAnswer.value || riddle.value === null) return '选一个答案试试；答错可以重试，也可以随时换题。'
  const label = CAT_INTERACTION_CARDS.find(card => card.id === guessAnswer.value)!.label
  return guessCorrect.value
    ? `猜对了，是「${label}」！可以换题继续玩。这只是线索答案，不是场景响应，也不计互动进度。`
    : `你试了「${label}」，还不符合这条线索。再看一看，换个答案试试。`
})
// This bounded local story never calls the interaction/request path.
const paperDisclosure = ref<HTMLDetailsElement | null>(null)
const paperNodeId = ref<CatPaperChaseNodeId | null>(null)
const paperRevision = ref(0)
const paperNode = computed(() => getCatPaperChaseNode(paperNodeId.value))
const paperStep = computed(() => paperNodeId.value === null ? 0 : paperNodeId.value === 'start' ? 1
  : paperNode.value?.outcome === null ? 2 : 3)

function resetPaperChase(): void {
  paperRevision.value++
  paperNodeId.value = null
}

// Snapshot the rendered step and session; even detached start/restart/exit buttons expire.
function paperHandler(command: 'start' | 'restart' | 'stop' | 'choice', choiceId?: string): (event: MouseEvent) => void {
  const revision = paperRevision.value
  const nodeId = paperNodeId.value
  const session = props.sessionToken
  const generation = props.sceneGeneration
  return event => {
    if (!acceptsClick(event) || !paperDisclosure.value?.open || revision !== paperRevision.value
      || session !== props.sessionToken || generation !== props.sceneGeneration || nodeId !== paperNodeId.value) return
    if (command === 'stop') {
      resetPaperChase()
    } else if ((command === 'start' && nodeId === null) || (command === 'restart' && paperNode.value?.outcome)) {
      resetPaperChase()
      paperNodeId.value = CAT_PAPER_CHASE_START
    } else if (command === 'choice') {
      const choice = getCatPaperChaseChoice(nodeId, choiceId)
      if (!choice) return
      paperRevision.value++
      paperNodeId.value = choice.next
    }
  }
}

function paperDisclosureChanged(event: Event): void {
  if (event.currentTarget === paperDisclosure.value && !paperDisclosure.value?.open) resetPaperChase()
}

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
  illustratedSelection.value = null
  requestedAction.value = null
  selection.value = null
  composing.value = false
}

function resetRiddle(): void {
  riddleRevision.value++
  riddle.value = null
  guessAnswer.value = null
}

// Capture the rendered round so detached controls cannot answer or advance a new one.
function riddleHandler(command: 'next' | 'stop' | CatInteractionAction): (event: MouseEvent) => void {
  const revision = riddleRevision.value
  return event => {
    if (revision !== riddleRevision.value || !acceptsClick(event)) return
    if (command === 'stop') {
      resetRiddle()
    } else if (command === 'next') {
      riddle.value = riddle.value === null ? 0 : (riddle.value + 1) % riddles.length
      guessAnswer.value = null
      riddleRevision.value++
    } else if (riddle.value !== null && !guessCorrect.value && isCatInteractionAction(command)) {
      guessAnswer.value = command
    }
  }
}

function riddleDisclosure(event: Event): void {
  if (!(event.currentTarget as HTMLDetailsElement).open) resetRiddle()
}

function resetChoices(): void {
  clearSelection()
  resetRiddle()
  resetPaperChase()
  goal.value = 'all'
}

function chooseGoal(event: MouseEvent, value: unknown): void {
  if (!acceptsClick(event) || !CAT_INTERACTION_GOALS.some(item => item.id === value)) return
  clearSelection()
  goal.value = value as CatInteractionGoal
}

function suggest(event: MouseEvent): void {
  if (!acceptsClick(event)) return
  requestedAction.value = null
  const index = choices.value.findIndex(card => card.id === selection.value)
  selection.value = choices.value[(index + 1) % choices.value.length]?.id ?? null
  illustratedSelection.value = selection.value
}

function acceptsClick(event: MouseEvent): boolean {
  return active && props.visible && !props.disabled && !document.hidden && !composing.value
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}

function select(event: MouseEvent, action: unknown): void {
  if (acceptsClick(event) && isCatInteractionAction(action) && choices.value.some(card => card.id === action)) {
    requestedAction.value = null
    selection.value = action
    illustratedSelection.value = action
  }
}

function cancelSelection(event: MouseEvent): void {
  if (acceptsClick(event)) clearSelection()
}

function perform(event: MouseEvent): void {
  if (!acceptsClick(event) || !isCatInteractionAction(selection.value)) return
  const action = selection.value
  // Consume this confirmation before dispatch: a request never marks progress.
  clearSelection()
  requestedAction.value = action
  emit('perform', event, action, props.sessionToken, props.sceneGeneration)
}

function guardKeyboard(event: KeyboardEvent): void {
  const isComposing = composing.value || event.isComposing || event.keyCode === 229
  if (isComposing) {
    resetPaperChase()
    illustratedSelection.value = null
    requestedAction.value = null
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
watch(composing, value => {
  if (value) {
    resetRiddle()
    resetPaperChase()
    illustratedSelection.value = null
    requestedAction.value = null
  }
}, { flush: 'sync' })

onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
})
onBeforeUnmount(() => {
  active = false
  resetChoices()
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
    <details ref="paperDisclosure" class="request-guide paper-chase" data-cat-paper-chase @toggle="paperDisclosureChanged">
      <summary>可选小游戏 · 麦麦的纸条寻踪（仅面板）</summary>
      <p :id="`${id}-paper-note`" class="note">固定创作的分支故事，仅在本面板寻找纸条，与真实互动请求／场景回执独立。不会让猫行动，不选互动卡，不计陪伴、发现或徽章进度，不保存或上传；收起或离开即清空。</p>
      <div v-if="paperNode" :key="paperRevision" class="paper-page" :data-cat-paper-node="paperNode.id">
        <p :id="`${id}-paper-step`" class="note" data-cat-paper-step>纸条故事 · 第 {{ paperStep }} / 3 步 · 非互动进度</p>
        <h4 :id="`${id}-paper-title`">{{ paperNode.title }}</h4>
        <p :id="`${id}-paper-story`" class="description" data-cat-paper-story>{{ paperNode.story }}</p>
        <div v-if="paperNode.choices.length" class="actions" role="group" :aria-labelledby="`${id}-paper-title`" :aria-describedby="`${id}-paper-story ${id}-paper-note`">
          <button v-for="choice in paperNode.choices" :key="choice.id" type="button" :data-cat-paper-choice="choice.id"
            :disabled="disabled || composing" :onClick="paperHandler('choice', choice.id)">{{ choice.label }}</button>
        </div>
        <p v-if="paperNode.outcome" data-cat-paper-ending class="note" role="status" aria-live="polite" aria-atomic="true">{{ paperNode.outcome === 'found' ? '故事收尾：找到纸条了。' : '故事岔路：这次没找到。' }} 仅是纸上结局，不是场景成功或互动完成，也不记录任何进度。</p>
        <div class="actions">
          <button v-if="paperNode.outcome" type="button" data-cat-paper-restart :disabled="disabled || composing" :onClick="paperHandler('restart')">从第一张重新找</button>
          <button type="button" data-cat-paper-stop :disabled="disabled || composing" :onClick="paperHandler('stop')">结束本次纸条寻踪</button>
        </div>
      </div>
      <button v-else type="button" data-cat-paper-start :disabled="disabled || composing" :onClick="paperHandler('start')">翻开第一张纸条</button>
    </details>
    <details class="request-guide clue-game" data-cat-clue-game @toggle="riddleDisclosure">
      <summary>可选小游戏 · 线索猜卡</summary>
      <p :id="`${id}-clue-note`" class="note">固定创作线索，只在本面板猜卡，不判断猫的心情；试答和换题不会选卡、请求互动或记进度。也可以跳过，直接选卡。</p>
      <div v-if="riddle !== null" :key="riddleRevision" class="clue-round">
        <p :id="`${id}-clue`" class="description" data-cat-clue>第 {{ riddle + 1 }} / {{ riddles.length }} 题 · {{ riddles[riddle]?.clue }}</p>
        <div class="actions" role="group" aria-label="猜哪张互动卡" :aria-describedby="`${id}-clue ${id}-clue-note`">
          <button v-for="card in CAT_INTERACTION_CARDS" :key="card.id" type="button" :data-cat-clue-answer="card.id"
            :aria-pressed="guessAnswer === card.id" :disabled="disabled || composing || guessCorrect"
            :onClick="riddleHandler(card.id)">猜「{{ card.label }}」</button>
        </div>
        <p class="note" data-cat-clue-feedback role="status" aria-live="polite" aria-atomic="true">{{ guessFeedback }}</p>
      </div>
      <div class="actions">
        <button type="button" data-cat-clue-next :disabled="disabled || composing" :onClick="riddleHandler('next')">{{ riddle === null ? '出一道题' : guessCorrect ? '下一题，继续玩' : '换一道题' }}</button>
        <button v-if="riddle !== null" type="button" data-cat-clue-stop :disabled="disabled || composing" :onClick="riddleHandler('stop')">结束猜卡</button>
      </div>
    </details>
    <div class="actions" role="group" aria-label="这次想怎样陪伴" :aria-describedby="`${id}-goal-note`">
      <button v-for="item in CAT_INTERACTION_GOALS" :key="item.id" type="button" :data-cat-interaction-goal="item.id"
        :aria-pressed="goal === item.id" :disabled="disabled" @click="chooseGoal($event, item.id)">{{ item.label }}</button>
    </div>
    <p :id="`${id}-goal-note`" class="note">按你的偏好筛选，不判断猫的心情。也可以点“帮我选一个”；推荐只选卡，仍须另点请求。</p>
    <button type="button" data-cat-interaction-suggest :disabled="disabled || composing || (choices.length === 1 && !!selection)" @click="suggest">{{ selection ? (choices.length > 1 ? '换一个建议' : '已选本组唯一建议') : '帮我选一个' }}</button>
    <ul class="cards" role="list" aria-label="选择猫咪互动" :aria-describedby="`${id}-note`">
      <li v-for="card in choices" :key="card.id" class="gesture-card" :class="{ 'is-selected': selection === card.id }" :data-gesture="card.id">
        <svg class="gesture-art" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><path :d="gestureArt[card.id]" /></svg>
        <button type="button" :data-cat-interaction-card="card.id" :disabled="disabled" :aria-pressed="selection === card.id"
          :aria-describedby="`${id}-intro-${card.id}`" @click="select($event, card.id)">
          {{ card.label }}{{ selection === card.id ? '（已选）' : '' }}
        </button>
      </li>
    </ul>
    <figure v-if="selectionFeedback" class="selection-story" :key="selectionFeedback.id" :data-cat-selection-story="selectionFeedback.id">
      <figcaption>
        <span class="selection-stamp">仅选卡 · 未请求</span>
        <strong>{{ selectionFeedback.label }} · 动作小分镜</strong>
        <span>固定创作示意，非场景画面；三幅姿态不表示互动正在发生或已完成。</span>
      </figcaption>
      <ol class="pose-strip" aria-label="所选卡片的固定动作示意">
        <li v-for="pose in selectionPoses[selectionFeedback.id]" :key="pose.label" class="pose-tile" data-cat-selection-pose>
          <svg viewBox="0 0 72 64" aria-hidden="true" focusable="false">
            <path class="pose-cat" d="M39 54q-5-5-4-12l-1-13 9 7q6-2 11 0l9-7-1 14q1 9-6 12M40 44h2m12 0h2m-11 5q3 3 6 0M30 58h37" />
            <path class="pose-trail" :d="pose.trail" />
            <path :d="gestureArt[selectionFeedback.id]" :transform="pose.transform" />
          </svg>
          <span>{{ pose.label }}</span>
        </li>
      </ol>
      <p class="selection-boundary">只是在阅读「{{ selectionFeedback.label }}」卡片。想发起请求，请另点下方“请求”按钮；真实回执独立显示在上方。</p>
    </figure>
    <div v-if="requestedCard" class="request-feedback" :key="requestedCard.id" data-cat-interaction-request-feedback role="status" aria-live="polite" aria-atomic="true">
      <svg viewBox="0 0 96 32" aria-hidden="true" focusable="false" :data-cat-request-art="requestedCard.id">
        <path :d="gestureArt[requestedCard.id]" transform="translate(2 2)" />
        <path class="request-route" d="M34 16h26m-5-5 5 5-5 5" />
        <path class="request-open-end" d="M82 4h9v24h-9M74 4h-5v24h5" />
      </svg>
      <div class="request-copy">
        <strong>本面板已发送 · {{ requestedCard.label }}</strong>
        <p>请求已发出：{{ requestedCard.label }}。不代表场景接受或完成，请留意独立场景回执。</p>
        <small>空框仅标示结果未在此确认；不会自动改成完成标记。</small>
      </div>
    </div>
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
.paper-page { padding: 10px; border-left: 2px solid #ffffff80; background: #ffffff08; border-radius: 6px; }
.paper-page h4 { margin: 8px 0; font-size: 1em; }
.paper-page .actions + .actions, .paper-page > .actions:last-child { margin-top: 8px; }
summary { padding: 8px 0; min-height: 44px; box-sizing: border-box; cursor: pointer; }
summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.request-guide ol { padding-left: 22px; margin: 8px 0; color: #d3e0d8; }
.request-guide li + li { margin-top: 4px; }
.gesture-card { position: relative; display: grid; justify-items: center; gap: 7px; padding: 14px 5px 5px; border: 1px solid #ffffff26; border-radius: 12px; }
.gesture-card.is-selected { border-color: #ffffffa0; box-shadow: inset 0 2px 0 #ffffff60; }
.gesture-art { width: 38px; height: 38px; fill: none; stroke: #fff; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; transform-origin: 50% 70%; }
.is-selected[data-gesture="pet"] .gesture-art { animation: gesture-pet 650ms var(--ease-spring, ease-out); }
.is-selected[data-gesture="wand"] .gesture-art { animation: gesture-wand 650ms var(--ease-spring, ease-out); }
.is-selected[data-gesture="yarn"] .gesture-art { animation: gesture-yarn 650ms var(--ease-spring, ease-out); }
.selection-story { margin: 12px 0; padding: 12px; border: 1px solid #ffffff45; border-radius: 12px; background: #ffffff08; }
.selection-story figcaption { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.selection-story figcaption > span:last-child { flex-basis: 100%; color: #d3e0d8; font-size: 12px; }
.selection-stamp { padding: 2px 7px; border: 1px dashed #ffffff80; border-radius: 4px; font-size: 12px; }
.pose-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 0; margin: 12px 0; list-style: none; }
.pose-tile { min-width: 0; display: grid; justify-items: center; align-content: start; gap: 4px; padding: 6px 2px; border-radius: 6px; background: #ffffff09; text-align: center; font-size: 12px; }
.pose-tile svg { width: 100%; max-width: 96px; height: auto; fill: none; stroke: #fff; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.pose-cat { stroke-opacity: .7; }
.pose-trail { stroke-dasharray: 2 3; }
.selection-boundary { margin: 0; padding-top: 8px; border-top: 1px solid #ffffff26; color: #d3e0d8; font-size: 12px; }
.request-feedback { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-left: 2px solid #ffffffa0; background: #ffffff09; border-radius: 6px; }
.request-feedback svg { width: 96px; height: 32px; flex: 0 1 96px; min-width: 72px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; animation: request-send 500ms ease-out; }
.request-open-end { stroke-dasharray: 3 3; opacity: .7; }
.request-copy { min-width: 0; flex: 1; }
.request-copy strong { display: block; margin-bottom: 4px; }
.request-copy small { display: block; margin-top: 5px; color: #d3e0d8; }
.request-feedback p { margin: 0; }
@keyframes gesture-pet { 30% { transform: translateY(3px) rotate(-8deg); } 65% { transform: translateY(1px) rotate(6deg); } }
@keyframes gesture-wand { 30% { transform: rotate(16deg); } 65% { transform: rotate(-12deg); } }
@keyframes gesture-yarn { 35% { transform: translateX(4px) rotate(18deg); } 70% { transform: translateX(-2px) rotate(-9deg); } }
@keyframes request-send { from { opacity: .35; transform: translateX(-6px); } to { opacity: 1; transform: translateX(0); } }
@media (prefers-reduced-motion: reduce) { .gesture-card.is-selected .gesture-art, .request-feedback svg { animation: none; transform: none; } }
@media (max-width: 360px) { .cards { grid-template-columns: 1fr; } .gesture-card { grid-template-columns: 38px minmax(0, 1fr); align-items: center; padding: 5px; } }
</style>
