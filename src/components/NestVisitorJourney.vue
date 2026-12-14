<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { VISITOR_JOURNEY_CATEGORIES, VISITOR_JOURNEY_LABELS, visitorJourneyMood, visitorJourneyRewards, type VisitorJourneyReward, type VisitorJourneyState } from '@/nest/visitor-journey'
import type { VisitorMood } from '@/nest/visitor-reaction'

const props = withDefaults(defineProps<{
  state: VisitorJourneyState
  sessionToken: number
  sceneGeneration: number
  visible?: boolean
  disabled?: boolean
}>(), { visible: true, disabled: false })
const emit = defineEmits<{
  react: [event: MouseEvent, mood: VisitorMood, sessionToken: number, sceneGeneration: number]
}>()
const id = useId()
const opened = ref<VisitorJourneyReward | null>(null)
const requested = ref(false)
const composing = ref(false)
const hidden = ref(typeof document === 'undefined' || document.hidden)
let active = true
const epoch = ref(0)
const validScene = computed(() => props.state.sessionToken === props.sessionToken && props.state.sceneGeneration === props.sceneGeneration)
const rewards = computed(() => visitorJourneyRewards(props.state))
const selected = computed(() => rewards.value.find(reward => reward.id === opened.value && reward.earned))
const available = computed(() => props.visible && !props.disabled && !hidden.value && validScene.value)

function clear(): void { epoch.value++; opened.value = null; requested.value = false; composing.value = false }
function accepts(event: MouseEvent, version: number, session: number, generation: number): boolean {
  return active && available.value && !document.hidden && !composing.value && version === epoch.value
    && session === props.sessionToken && generation === props.sceneGeneration
    && event instanceof MouseEvent && event.type === 'click' && event.isTrusted
}

// Each rendered closure expires on hide/close/session/scene change, including detached DOM nodes.
const openHandlers = computed(() => {
  const version = epoch.value, session = props.sessionToken, generation = props.sceneGeneration
  // Depend on the same presentation revision as the action handler.
  void opened.value; void hidden.value; void props.visible; void props.disabled; void props.state
  return Object.fromEntries(rewards.value.map(reward => [reward.id, (event: MouseEvent) => {
    if (!accepts(event, version, session, generation) || !visitorJourneyMood(props.state, reward.id)) return
    clear()
    opened.value = reward.id
  }])) as Record<VisitorJourneyReward, (event: MouseEvent) => void>
})
const requestReaction = computed(() => {
  const version = epoch.value, session = props.sessionToken, generation = props.sceneGeneration
  const reward = opened.value
  return (event: MouseEvent) => {
    if (!accepts(event, version, session, generation) || !reward || opened.value !== reward || requested.value) return
    const mood = visitorJourneyMood(props.state, reward)
    if (!mood) return
    requested.value = true
    emit('react', event, mood, session, generation)
  }
})
function visibilityChanged(): void { hidden.value = document.hidden; if (hidden.value) clear() }
function guardKeyboard(event: KeyboardEvent): void {
  if (composing.value || event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    if (['Enter', ' ', 'Escape'].includes(event.key)) event.preventDefault()
    return
  }
  if (event.key !== 'Tab' && event.key !== 'Escape') event.stopPropagation()
}
watch(() => [props.visible, props.disabled, props.sessionToken, props.sceneGeneration, props.state.sessionToken, props.state.sceneGeneration], clear, { flush: 'sync' })
watch(() => props.state, () => { if (opened.value && !visitorJourneyMood(props.state, opened.value)) clear() }, { flush: 'sync' })
onMounted(() => { document.addEventListener('visibilitychange', visibilityChanged); visibilityChanged() })
onBeforeUnmount(() => { active = false; clear(); document.removeEventListener('visibilitychange', visibilityChanged) })
</script>

<template>
  <section v-if="visible && validScene" class="visitor-journey" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-boundary`"
    @keydown="guardKeyboard" @keyup="guardKeyboard" @focusout="composing = false"
    @compositionstart.stop="clear(); composing = true" @compositionend.stop="composing = false">
    <h3 :id="`${id}-title`">这一趟的相伴小径</h3>
    <p :id="`${id}-boundary`">只记本次页面里的真实互动；查看、留言和请求招呼都不算完成。纸饰仅在本页展示，不保存、不上传，也不改变本机徽章或解锁物件。</p>
    <ul class="visit-facts" aria-label="本次真实互动类别">
      <li v-for="category in VISITOR_JOURNEY_CATEGORIES" :key="category" :class="{ completed: state.categories.includes(category) }">
        <span aria-hidden="true">{{ state.categories.includes(category) ? '✓' : '○' }}</span>
        {{ VISITOR_JOURNEY_LABELS[category] }} · {{ state.categories.includes(category) ? '已体验' : '未体验' }}
      </li>
    </ul>
    <p class="boundary">玩耍任选逗猫棒或毛线球；屋内风物为茶杯、窗帘、壁炉和挂画，重复同一种不累加。全部都是自选体验，不必赶着完成。</p>
    <ol class="journey-rewards" aria-label="本次相伴纸饰">
      <li v-for="reward in rewards" :key="reward.id" :class="{ earned: reward.earned }" :data-journey-reward="reward.id">
        <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false">
          <circle cx="32" cy="32" r="30" class="seal" />
          <path :d="reward.path" stroke-linejoin="round" />
        </svg>
        <div><h4>{{ reward.title }}</h4><span class="reward-state">{{ reward.earned ? '本次已获得' : '尚未获得 · 自选' }}</span><p>{{ reward.description }}</p>
          <button v-if="reward.earned" type="button" :disabled="!available" :aria-expanded="opened === reward.id" :aria-controls="`${id}-keepsake`"
            @click="openHandlers[reward.id]($event)">欣赏{{ reward.reward }}</button>
        </div>
      </li>
    </ol>
    <div v-if="selected && available" :id="`${id}-keepsake`" class="keepsake" role="group" :aria-label="selected.reward">
      <p class="reward-copy">{{ selected.reward }} · 本次相伴的小小纪念，离开页面就收起。</p>
      <p :id="`${id}-mood`">固定心情建议：{{ selected.moodLabel }}。欣赏不会让猫反应；下面的按钮只请求固定招呼，由场景与共享冷却决定是否接受，不代表互动完成。</p>
      <button type="button" :disabled="requested || !available" :aria-describedby="`${id}-mood`" @click="requestReaction">请求：{{ selected.moodLabel }}</button>
      <p v-if="requested" role="status" aria-live="polite" aria-atomic="true">已发出固定招呼请求，不表示场景接受或互动完成。</p>
    </div>
  </section>
</template>

<style scoped>
.visitor-journey { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
h3, h4, p { margin: 0 0 8px; }
h3 { font-size: 17px; } h4 { font-size: 15px; }
p, .reward-state { color: #e0e8df; }
.visit-facts { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 0; list-style: none; }
.visit-facts li { border-bottom: 1px dashed #ffffff60; }
.visit-facts .completed { border-bottom-style: solid; }
.boundary { font-size: 12px; }
.journey-rewards { display: grid; gap: 12px; padding: 0; list-style: none; }
.journey-rewards li { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; padding: 12px; border: 1px dashed #ffffff65; border-radius: 12px; }
.journey-rewards .earned { border-style: solid; box-shadow: inset 3px 0 #fff; }
.seal { stroke-dasharray: 2 4; opacity: .7; }
.earned .seal { stroke-dasharray: none; }
.earned svg { fill: #ffffff12; }
.reward-state { display: block; margin-bottom: 5px; font-size: 12px; }
.keepsake { padding: 12px; border-block: 1px solid #ffffff60; }
.reward-copy { color: #fff; }
button { min-width: 44px; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff75; border-radius: 6px; background: transparent; color: #fff; font: inherit; overflow-wrap: anywhere; cursor: pointer; touch-action: manipulation; }
button:hover:not(:disabled) { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .6; cursor: default; }
@media (max-width: 380px) { .journey-rewards li { grid-template-columns: 44px minmax(0, 1fr); padding: 10px; gap: 8px; } svg { width: 44px; height: 44px; } }
@media (forced-colors: active) { .visitor-journey, p, .reward-state, button { color: CanvasText; } .earned svg { fill: none; } .seal { opacity: 1; } .journey-rewards .earned { box-shadow: none; border-width: 2px; } }
</style>
