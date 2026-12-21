<script setup lang="ts">
import { computed, getCurrentInstance, h, onBeforeUnmount, onMounted, ref, useId, watch, withCtx } from 'vue'
import { VISITOR_JOURNEY_CATEGORIES, VISITOR_JOURNEY_LABELS, visitorJourneyMood, visitorJourneyRewards, type VisitorJourneyReward, type VisitorJourneyState } from '@/nest/visitor-journey'
import type { VisitorMood } from '@/nest/visitor-reaction'
import {
  VISITOR_JOURNEY_ROUTE_PRESETS, VISITOR_JOURNEY_ROUTE_STOPS, createVisitorJourneyRouteEditor,
  encodeVisitorJourneyRoute, decodeVisitorJourneyRoute, visitorJourneyRouteView,
} from '@/nest/visitor-journey-route'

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

const routeOpen = ref(false), transferOpen = ref(false), routeCodeDraft = ref('')
const routeSurface = ref<HTMLDetailsElement | null>(null), transferSurface = ref<HTMLDetailsElement | null>(null)
let routeEditor: ReturnType<typeof createVisitorJourneyRouteEditor> | null = null
const route = ref<ReturnType<ReturnType<typeof createVisitorJourneyRouteEditor>['getState']> | null>(null)
const routeView = computed(() => visitorJourneyRouteView(route.value?.route, props.state))
const routeCode = computed(() => route.value && encodeVisitorJourneyRoute(route.value.route))
const routeDraft = computed(() => decodeVisitorJourneyRoute(routeCodeDraft.value))
const routeCodeInput = () => {
  const version = epoch.value, session = props.sessionToken, generation = props.sceneGeneration
  return (event: Event) => {
    const target = event.target as HTMLInputElement | null
    if (!accepts(event, version, session, generation, 'input') || !routeOpen.value || !transferOpen.value
      || target !== transferSurface.value?.querySelector('[data-route-import]')) return
    routeCodeDraft.value = target?.value.slice(0, 65) ?? ''
    epoch.value++
  }
}
// Shared native construction only; one versioned disclosure listener owns all route edits.
function routeButton(action: string, id: string, label: string, attrs: Record<string, unknown> = {}) {
  return h('button', { type: 'button', disabled: !available.value, 'data-route-action': action, 'data-route-id': id, ...attrs }, label)
}
const RouteContent = withCtx(() => {
  const history = route.value, view = routeView.value
  if (!history || !view) return null
  const current = history.route
  return [
    h('div', { class: 'route-presets', role: 'group', 'aria-label': '路线编辑', 'aria-describedby': id + '-route-boundary' }, [
      ...VISITOR_JOURNEY_ROUTE_PRESETS.map(item => routeButton('preset', item.id, item.title, { 'aria-pressed': current.presetId === item.id })),
      ...(['undo', 'redo'] as const).map(action => routeButton(action, '', `${action === 'undo' ? '撤回' : '重做'}（${history[action]}）`, { disabled: !available.value || !history[action] })),
      routeButton('prune', '', '从路线移除已体验项', { disabled: !available.value || !view.completed || view.completed === view.count }),
    ]),
    h('fieldset', { class: 'route-choices' }, [h('legend', `自选项目 · ${view.count}/5 项`),
      h('div', { class: 'route-choice-buttons' }, VISITOR_JOURNEY_ROUTE_STOPS.map(item => {
        const selected = current.stops.includes(item.id)
        return routeButton('toggle', item.id, item.label, { 'aria-pressed': selected, disabled: !available.value || (selected ? view.count === 1 : view.count === 5) })
      })),
    ]),
    h('ol', { class: 'route-stops', 'aria-label': view.title }, view.rows.map((row, index) =>
      h('li', { key: row.id, 'data-journey-route-stop': row.id, class: { completed: row.completed } }, [
        h('p', `${row.label} · ${row.completed ? '已体验' : '待体验'}：${row.entrance}`),
        h('div', { class: 'route-reorder' }, [-1, 1].map(direction => routeButton('move', row.id,
          (direction < 0 ? '提前' : '后移') + row.label, { key: direction, 'data-route-direction': direction, disabled: !available.value || (direction < 0 ? index === 0 : index === view.count - 1) }))),
      ]))),
  ]
}, getCurrentInstance())
function clearRoute(restoreFocus = false) {
  const surface = routeSurface.value, focused = surface?.contains(document.activeElement)
  if (surface) surface.open = false
  routeOpen.value = false; route.value = null; routeEditor = null
  clearTransfer()
  if (restoreFocus && focused && !document.hidden) surface?.querySelector('summary')?.focus()
}
function closeTransfer(restoreFocus: boolean) {
  const surface = transferSurface.value, focused = restoreFocus && surface?.contains(document.activeElement)
  clearTransfer()
  if (focused && routeOpen.value && !document.hidden) surface?.querySelector('summary')?.focus()
}
function clear() {
  epoch.value++
  opened.value = null
  requested.value = false
  composing.value = false
  clearRoute(false)
}
function clearTransfer() { if (transferSurface.value) transferSurface.value.open = false; transferOpen.value = false; routeCodeDraft.value = ''; epoch.value++ }
function transferDisclosure(event: Event & { currentTarget: HTMLDetailsElement }) {
  const surface = event.currentTarget
  if (surface !== transferSurface.value) return
  if (!surface.open || !active || !available.value || document.hidden || !routeOpen.value || composing.value) clearTransfer()
  else transferOpen.value = true
}

function routeDisclosure(event: Event & { currentTarget: HTMLDetailsElement }) {
  const { currentTarget: surface } = event
  if (surface !== routeSurface.value) return
  if (!surface.open || !active || !available.value || document.hidden || composing.value) {
    if (routeOpen.value || surface.open) clearRoute(true)
    return
  }
  if (!routeOpen.value) {
    routeEditor = createVisitorJourneyRouteEditor()
    route.value = routeEditor.getState()
    routeOpen.value = true
  }
}

// One versioned handler serves all temporary controls; detached stale handlers expire.
const routeAction = computed(() => {
  const snapshot = route.value, facts = props.state, presentation = epoch.value
  const session = props.sessionToken, generation = props.sceneGeneration
  return (event: MouseEvent) => {
    const surface = routeSurface.value
    const button = (event.target as Element | null)?.closest?.('button') as HTMLButtonElement | null
    if (surface?.open && event.currentTarget === surface && routeOpen.value && snapshot === route.value && facts === props.state
      && routeView.value && button && surface.contains(button) && !button.disabled && accepts(event, presentation, session, generation)) {
      const next = routeEditor?.apply(button.getAttribute('data-route-action'), button.getAttribute('data-route-action') === 'restore' ? routeCodeDraft.value : button.getAttribute('data-route-id'), Number(button.getAttribute('data-route-direction')), facts)
      if (next) { route.value = next; closeTransfer(true) }
    }
  }
})

function accepts(event: Event & Partial<Pick<KeyboardEvent, 'isComposing' | 'keyCode'>>, version: number, session: number, generation: number, type = 'click') {
  return active && available.value && !document.hidden && !composing.value && version === epoch.value
    && session === props.sessionToken && generation === props.sceneGeneration
    && event.type === type && event.isTrusted && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229
}

// Each rendered closure expires on hide/close/session/scene change, including detached DOM nodes.
function openRewardHandler(reward: VisitorJourneyReward) {
  const version = epoch.value, session = props.sessionToken, generation = props.sceneGeneration
  return (event: MouseEvent) => {
    if (!accepts(event, version, session, generation) || !visitorJourneyMood(props.state, reward)) return
    clear()
    opened.value = reward
  }
}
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
function visibilityChanged() { hidden.value = document.hidden; if (hidden.value) clear() }
function guardKeyboard(event: KeyboardEvent) {
  if (event.key === 'Tab') return
  if (composing.value || event.isComposing || event.keyCode === 229) {
    if (event.type === 'keydown' && event.key === 'Enter') event.preventDefault()
  } else if (event.key === 'Escape') {
    if (event.type !== 'keydown' || !routeSurface.value?.contains(event.target as Node) || !(routeOpen.value || event.repeat)) return
    if (!event.defaultPrevented && !event.repeat) {
      event.preventDefault()
      if (transferOpen.value && transferSurface.value?.contains(event.target as Node)) closeTransfer(true)
      else clearRoute(true)
    }
  }
  event.stopPropagation()
}
watch([
  () => props.visible, () => props.disabled, () => props.sessionToken, () => props.sceneGeneration,
  () => props.state.sessionToken, () => props.state.sceneGeneration,
], clear, { flush: 'sync' })
watch(() => props.state, () => { if (opened.value && !visitorJourneyMood(props.state, opened.value)) clear() }, { flush: 'sync' })
onMounted(() => { document.addEventListener('visibilitychange', visibilityChanged); visibilityChanged() })
onBeforeUnmount(() => { active = false; clear(); document.removeEventListener('visibilitychange', visibilityChanged) })

const JourneyContent = withCtx(() => {
  if (!props.visible || !validScene.value) return null
  const reward = selected.value
  return h('section', { class: 'visitor-journey', 'aria-labelledby': id + '-title', onKeydown: guardKeyboard, onKeyup: guardKeyboard,
    onCompositionstart: (event: CompositionEvent) => { event.stopPropagation(); clear(); composing.value = true }, onCompositionend: (event: CompositionEvent) => { event.stopPropagation(); composing.value = false } }, [
    h('h3', { id: id + '-title' }, '这一趟的相伴小径'),
    h('ul', { class: 'visit-facts', 'aria-label': '本次真实互动类别' }, VISITOR_JOURNEY_CATEGORIES.map(category => {
      const completed = props.state.categories.includes(category)
      return h('li', { key: category, class: { completed } }, [h('span', { 'aria-hidden': 'true' }, completed ? '✓' : '○'),
        `${VISITOR_JOURNEY_LABELS[category]} · ${completed ? '已体验' : '未体验'}`])
    })),
    h('p', { class: 'boundary' }, '玩耍任选逗猫棒或毛线球；风物含茶杯、窗帘、壁炉、挂画，同种不累加。全部都是自选体验。'),
    h('details', { ref: routeSurface, class: 'journey-route', 'data-journey-route': '', open: routeOpen.value,
      onToggle: routeDisclosure, onClick: routeAction.value }, [
      h('summary', '自选探访小径（不触发互动）'),
      routeOpen.value && routeView.value ? h('div', [
        h('p', { id: id + '-route-boundary', class: 'boundary' }, 'Tab/Shift+Tab 浏览，Enter/空格操作，Escape 逐层收起并回标题。顺序自选，不自动移动/互动。'),
        h('p', routeView.value.summary),
        h('details', { ref: transferSurface, class: 'route-transfer', open: transferOpen.value, onToggle: transferDisclosure }, [
          h('summary', '路线分享／恢复'),
          transferOpen.value ? h('div', { class: 'route-transfer-fields' }, [
            h('label', ['路线分享码', h('input', { class: 'field', readOnly: true, value: routeCode.value ?? '' })]),
            h('input', { type: 'text', class: 'field', 'aria-label': '粘贴路线代码', 'data-route-import': '', value: routeCodeDraft.value,
              maxLength: 65, autoComplete: 'off', spellcheck: false, onInput: routeCodeInput() }),
            routeDraft.value && h('p', { class: 'route-preview', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
              `仅预览，不恢复体验：${routeDraft.value.stops.map(stop => VISITOR_JOURNEY_ROUTE_STOPS.find(item => item.id === stop)?.label).join('、')}`),
            routeButton('restore', '', '采用待恢复路线', { disabled: !available.value || !routeDraft.value || encodeVisitorJourneyRoute(routeDraft.value) === routeCode.value }),
          ]) : null,
        ]),
        RouteContent(),
      ]) : null,
    ]),
    h('ol', { class: 'journey-rewards' }, rewards.value.map(item =>
      h('li', { key: item.id, class: { earned: item.earned }, 'data-journey-reward': item.id }, [
        h('svg', { viewBox: '0 0 64 64', width: '64', height: '64', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'aria-hidden': 'true', focusable: 'false' }, [
          h('circle', { cx: '32', cy: '32', r: '30', class: 'seal' }),
          h('path', { d: item.path, 'stroke-linejoin': 'round' }),
        ]),
        h('div', [h('h4', item.title), h('span', { class: 'reward-state' }, item.earned ? '本次已获得' : '尚未获得 · 自选'), h('p', item.description),
          item.earned ? h('button', { type: 'button', disabled: !available.value, 'aria-expanded': opened.value === item.id,
            'aria-controls': id + '-keepsake', onClick: openRewardHandler(item.id) }, '欣赏' + item.reward) : null,
        ]),
      ]))),
    reward && available.value ? h('div', { id: id + '-keepsake', class: 'keepsake', role: 'group', 'aria-label': reward.reward }, [
      h('p', { class: 'reward-copy' }, reward.reward + ' · 离页清空'),
      h('p', { id: id + '-mood' }, '欣赏不触发反应；固定招呼仅请求，由场景与共享冷却决定是否接受，不代表互动完成。'),
      h('button', { type: 'button', disabled: requested.value || !available.value, 'aria-describedby': id + '-mood', onClick: requestReaction.value }, '请求：' + reward.moodLabel),
      requested.value ? h('p', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, '已请求；不表示场景接受或互动完成。') : null,
    ]) : null,
  ])
}, getCurrentInstance())
</script>
<template><JourneyContent /></template>

<style scoped>
.visitor-journey { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.journey-route { margin: 12px 0; border-block: 1px solid #ffffff50; }
.journey-route > summary { min-height: 44px; padding: 10px 4px; cursor: pointer; font-weight: 600; }
.route-presets, .route-choice-buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-block: 8px; }
.route-presets button { flex: 1 1 140px; text-align: left; }
.route-choices { min-width: 0; margin: 8px 0; padding: 8px; border: 1px dashed #ffffff60; border-radius: 8px; }
.route-choices legend { padding-inline: 6px; }
.route-transfer { margin-block: 8px; }
.route-transfer-fields { display: grid; gap: 6px; padding-block: 8px; }
.route-transfer input { width: 100%; min-width: 0; }
.route-preview { border-inline-start: 2px solid #fff; padding-inline-start: 8px; }
.route-choice-buttons button[aria-pressed="true"] { border-style: solid; box-shadow: inset 0 -2px #fff; }
.route-stops { display: grid; gap: 8px; margin: 8px 0; padding: 0; list-style: none; }
.route-stops li { min-width: 0; padding: 8px; border: 1px dashed #ffffff55; border-radius: 8px; }
.route-stops li.completed { border-style: solid; }
.route-reorder { display: flex; gap: 6px; }
.route-reorder button { min-width: 52px; padding-inline: 8px; }
.journey-route button:focus-visible, .journey-route summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.journey-route button:disabled { opacity: .55; }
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
