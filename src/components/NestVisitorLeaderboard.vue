<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { VISITOR_LEADERBOARD_LIMIT, VISITOR_LEADERBOARD_MAX_MOVES, isVisitorLeaderboardState, visitorLeaderboardScores, type VisitorLeaderboardState } from '@/nest/visitor-leaderboard'

// An embedded native-control panel. Its owner holds this visit's state and any modal lifecycle.
const props = defineProps<{ state: VisitorLeaderboardState }>()
const emit = defineEmits<{ clear: [] }>()
const id = useId()
const composing = ref(false)
const confirmingClear = ref(false)
const entries = computed(() => visitorLeaderboardScores(props.state))
const hasScores = computed(() => isVisitorLeaderboardState(props.state) && props.state.entries.length > 0)
watch(hasScores, has => { if (!has) confirmingClear.value = false })

function requestClear(): void {
  if (!composing.value && hasScores.value) confirmingClear.value = true
}
function cancelClear(): void {
  if (!composing.value) confirmingClear.value = false
}
function confirmClear(): void {
  if (composing.value || !confirmingClear.value || !hasScores.value) return
  confirmingClear.value = false
  emit('clear') // Only the owner can replace state; never mutate an injected snapshot.
}
function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if ((composing.value || event.isComposing || event.keyCode === 229)
    && (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape')) event.preventDefault()
  // Normal Tab/Enter/Space and the containing modal's native Escape retain their defaults.
}
</script>

<template>
  <section class="visitor-leaderboard" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @keyup.stop @pointerdown.stop @pointerup.stop @compositionstart.stop="composing = true" @compositionend.stop="composing = false">
    <h2 :id="`${id}-title`">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 3h8v2h4v4a5 5 0 0 1-5 5h-.2a4 4 0 0 1-1.8 1.9V19h4v2H7v-2h4v-3.1A4 4 0 0 1 9.2 14H9a5 5 0 0 1-5-5V5h4zm0 4H6v2a3 3 0 0 0 2 2.8zm8 4.8A3 3 0 0 0 18 9V7h-2zM10 5v7a2 2 0 0 0 4 0V5z" /></svg>
      本机 · 本次访问排行榜
    </h2>
    <p :id="`${id}-privacy`" class="privacy">这是本机本次访问的离线匿名成绩，不是其他访客或站主的成绩。不收集姓名或自填文字，不上传、不共享、不跨设备同步，也不写入浏览器存储。刷新或离开小窝后清空。</p>
    <p class="rules">仅记录真实赢得四对记忆翻牌后的尝试次数（4 至 {{ VISITOR_LEADERBOARD_MAX_MOVES }} 次），不比较速度。只保留最近 {{ VISITOR_LEADERBOARD_LIMIT }} 局，尝试越少越靠前，同分按匿名局序号先后排列。此榜只是本次游玩的自我记录，不是经过验证的竞赛排名。</p>
    <section class="challenge" :aria-labelledby="`${id}-memory`">
      <h3 :id="`${id}-memory`">记忆配对</h3>
      <ol v-if="entries.length" aria-label="记忆配对本次成绩（尝试少者优先，同分按局序号先后）">
        <li v-for="entry in entries" :key="entry.round">
          <span>匿名第 {{ entry.round }} 局</span>
          <span class="score">{{ entry.moves }} 次尝试</span>
        </li>
      </ol>
      <p v-else class="empty">本次还没有完整胜局成绩。</p>
    </section>
    <div v-if="confirmingClear" class="confirmation" role="group" :aria-labelledby="`${id}-clear`">
      <p :id="`${id}-clear`">确定清空本次全部匿名成绩？不能撤销，不影响本机徽章、照片或书架。</p>
      <div class="form-row end">
        <button type="button" @click="cancelClear">取消清空</button>
        <button type="button" @click="confirmClear">确定清空本次成绩</button>
      </div>
    </div>
    <div v-else class="form-row end">
      <button type="button" :disabled="!hasScores" @click="requestClear">清空本次成绩…</button>
    </div>
  </section>
</template>

<style scoped>
.visitor-leaderboard { min-width: 0; color: #fff; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
h2 { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; font-size: 18px; font-weight: 550; }
h2 svg { flex: 0 0 24px; color: #fff; }
p { margin: 8px 0; }
.privacy, .rules, .challenge p { color: #e0e8df; }
.challenge { padding: 12px 0; border-bottom: 1px solid #ffffff26; }
h3 { margin: 0; font-size: 16px; font-weight: 550; }
ol { margin: 12px 0; padding-left: 28px; }
li { padding: 6px 0 6px 4px; }
.score { margin-left: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.empty { font-size: 13px; }
.confirmation { padding: 12px 0; }
.form-row { flex-wrap: wrap; gap: 8px; margin-top: 12px; }
button { min-width: 44px; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
button:disabled { opacity: .55; cursor: default; }
</style>
