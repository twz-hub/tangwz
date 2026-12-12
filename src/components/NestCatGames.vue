<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { MEMORY_PAIRS, MEMORY_PAIR_COUNT, concealMemoryMismatch, createMemoryRound, flipMemoryCard, type CatGameId, type MemoryRound } from '@/nest/cat-games'

// Caller owns modal mutual exclusion, room pause/resume and unmounting after close.
const props = withDefaults(defineProps<{ available?: boolean }>(), { available: true })
const emit = defineEmits<{ close: []; completed: [game: CatGameId, moves: number] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const round = ref<MemoryRound | null>(null)
const ready = ref(false)
const composing = ref(false)
const status = computed(() => {
  const game = round.value
  if (!game) return '准备好后点击“开始翻牌”。没有倒计时，可以慢慢想。'
  const progress = `已配对 ${game.matched.length / 2} / ${MEMORY_PAIR_COUNT}，尝试 ${game.moves} 次。`
  if (game.phase === 'won') return `全部配对成功！麦麦陪你完成了这一轮。${progress}`
  if (game.phase === 'mismatch') return `这两张不同，记住它们后点击“盖回两张，继续”。${progress}`
  return `${game.revealed.length ? '再翻一张，找相同的图案。' : '请选择两张卡片。'}${progress}`
})
let seed = 1
let completed = false
let closed = false
let locked = false
let opener: HTMLElement | null = null
let previousOverflow = ''

function usable(): boolean { return ready.value && !closed && props.available && !composing.value && !document.hidden }
function start(): void {
  if (!usable()) return
  round.value = createMemoryRound(seed)
  seed = (seed + 1) >>> 0
  completed = false
}
function flip(index: number): void {
  if (!usable() || !round.value) return
  const before = round.value
  const after = flipMemoryCard(before, index)
  round.value = after
  if (after !== before && after.phase === 'won' && !completed) {
    completed = true // Set before synchronous parent listeners can run.
    emit('completed', 'memory', after.moves)
  }
}
function continueRound(): void {
  if (usable() && round.value) round.value = concealMemoryMismatch(round.value)
}
function visible(index: number): boolean {
  return !!round.value && (round.value.revealed.includes(index) || round.value.matched.includes(index))
}
function cardLabel(index: number): string {
  const game = round.value
  if (!game) return ''
  const prefix = `第 ${index + 1} 张，`
  if (!visible(index)) return `${prefix}未翻开`
  const label = MEMORY_PAIRS.find(pair => pair.id === game.cards[index]?.pair)?.label ?? ''
  return `${prefix}${label}${game.matched.includes(index) ? '，已配对' : '，已翻开'}`
}
function closeNative(): void {
  try { if (panel.value?.open) panel.value.close() } catch { /* Still release our own lifecycle. */ }
}
function release(): void {
  document.removeEventListener('visibilitychange', visibilityChanged)
  if (!locked) return
  locked = false
  document.body.style.overflow = previousOverflow
  if (opener?.isConnected) {
    try { opener.focus({ preventScroll: true }) } catch { /* A removed opener cannot trap cleanup. */ }
  }
  opener = null
}
function clear(): void {
  ready.value = false
  composing.value = false
  round.value = null
  completed = false
}
function close(): void {
  if (closed) return
  closed = true
  clear()
  closeNative()
  release()
  emit('close')
}
function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing.value || event.isComposing || event.keyCode === 229) {
    if (event.key === 'Enter' || event.key === 'Escape' || event.key === ' ') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
  // Tab, Enter and Space retain the native button/focus behavior.
}
function cancel(event: Event): void {
  event.preventDefault()
  if (!composing.value) close()
}
function visibilityChanged(): void { if (document.hidden) close() }
watch(() => props.available, available => { if (!available) close() }, { flush: 'sync' })
onMounted(() => {
  if (closed) return
  if (!props.available || document.hidden) { close(); return }
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  locked = true
  try {
    if (!panel.value || typeof panel.value.showModal !== 'function') { close(); return }
    panel.value.showModal() // Native modality supplies inertness and focus containment.
    if (!panel.value.open) { close(); return }
  } catch { close(); return }
  document.body.style.overflow = 'hidden'
  document.addEventListener('visibilitychange', visibilityChanged)
  ready.value = true
})
onBeforeUnmount(() => {
  closed = true
  clear()
  closeNative()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="cat-games" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-rules`" @close="close" @cancel="cancel" @keydown="keydown" @keyup.stop @pointerdown.stop @pointerup.stop @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
      <header>
        <h2 :id="`${id}-title`">和麦麦玩 · 记忆翻牌</h2>
        <button type="button" class="close" autofocus aria-label="关闭游戏并清空本轮" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
        </button>
      </header>
      <div class="game-content">
        <p :id="`${id}-rules`">翻开两张卡片，找齐四对相同的猫咪小物。不同的卡片会等你确认后再盖回，没有计时或失败惩罚。可用 Tab 选择按钮、Enter 或空格翻牌。</p>
        <div class="form-row">
          <button type="button" data-game-start :disabled="!ready || !available" @click="start">{{ round ? '重新开始（清空本轮）' : '开始翻牌' }}</button>
        </div>
        <p :id="`${id}-status`" class="status" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <ol v-if="round" class="cards" aria-label="四对记忆卡片" :aria-describedby="`${id}-status`">
          <li v-for="(card, index) in round.cards" :key="card.id">
            <button type="button" class="card" :class="{ revealed: visible(index), matched: round.matched.includes(index) }" :data-memory-card="index" :aria-label="cardLabel(index)" :aria-pressed="visible(index)" :aria-disabled="!ready || !available || visible(index) || round.phase !== 'playing'" @click="flip(index)">
              <template v-if="visible(index)">
                <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEMORY_PAIRS.find(pair => pair.id === card.pair)?.path" /></svg>
                <span>{{ MEMORY_PAIRS.find(pair => pair.id === card.pair)?.label }}</span>
                <small v-if="round.matched.includes(index)">已配对</small>
              </template>
              <template v-else><span class="card-back" aria-hidden="true">?</span><span>第 {{ index + 1 }} 张</span></template>
            </button>
          </li>
        </ol>
        <button v-if="round?.phase === 'mismatch'" type="button" data-game-continue :disabled="!ready || !available" @click="continueRound">盖回两张，继续</button>
        <p class="privacy">只在当前弹窗内游玩，不上传。完整胜局会在本机徽章中记录是否完成，并在本页临时排行榜留下匿名尝试次数；刷新或离页清空排行，不保存牌局。关闭、切到后台或离开即清空本轮牌局；重新打开不会自动开始。</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.cat-games { position: fixed; inset: 0; box-sizing: border-box; margin: auto; width: min(560px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.cat-games::backdrop { background: #081311b3; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; padding: 8px 12px; border: 1px solid #ffffff55; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .55; cursor: default; }
.close { flex: 0 0 44px; margin-left: auto; border: 0; }
.game-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
p { margin: 0 0 14px; overflow-wrap: anywhere; }
.form-row { flex-wrap: wrap; }
.status { margin-top: 14px; }
.cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 4px; margin: 0 0 16px; list-style: none; }
.cards li { min-width: 0; }
.card { display: flex; flex-direction: column; gap: 2px; width: 100%; min-height: 116px; padding: 8px 2px; transition: background-color .15s ease; }
.card[aria-disabled="true"] { cursor: default; }
.card.revealed { background: #385445; border-style: dashed; }
.card.matched { background: #243d33; border-style: solid; }
.card-back { font: 500 34px/1.2 serif; }
.card small { font-size: 11px; }
.privacy { margin: 16px 0 0; color: #c1d0c7; }
@media (max-width: 380px) { .game-content { padding: 12px; } .cards { gap: 8px; } .card { min-height: 110px; font-size: 12px; } }
@media (max-height: 430px) { .game-content { padding: 10px 14px; } .card { min-height: 94px; } }
@media (prefers-reduced-motion: reduce) { .card, .card:hover, .card:focus-visible, .card:active { transition: none; animation: none; transform: none; } }
</style>
