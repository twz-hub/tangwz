<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { safeStorage } from '@/utils'
import {
  YARN_PUSH_DIRECTIONS, YARN_PUSH_MAX_MOVES, createYarnPushRound, dailyYarnPushBoard,
  getYarnPushBoard, getYarnPushMoveGuide, moveYarnPush, rankYarnPushScores,
  recordYarnPushScore, refreshYarnPushRound, undoYarnPush, yarnPushCellLabel,
  yarnPushDay, yarnPushRoundSummary,
  type YarnPushBoardId, type YarnPushDirection, type YarnPushRound, type YarnPushScore,
} from '@/nest/yarn-push'
import {
  createYarnPushReplay, moveYarnPushReplay, moveYarnPushReplayBy, yarnPushReplayCellLabel,
  yarnPushReplayFrame, yarnPushReplayNavigation, yarnPushReplayStatus,
  type YarnPushReplay, type YarnPushReplayAction,
} from '@/nest/yarn-push-replay'
import {
  YARN_PUSH_REPLAY_MEMORY_KEY, YARN_PUSH_REPLAY_STEP_SIZES,
  lookupYarnPushReplayBookmark,
  parseYarnPushReplayMemory, rememberYarnPushReplayPosition,
  serializeYarnPushReplayMemory, yarnPushReplayMemoryStatus,
  type YarnPushReplayStepSize,
} from '@/nest/yarn-push-replay-memory'

import {
  YARN_PUSH_REPLAY_TRAIL_FILTERS, compareYarnPushReplayFrames, createYarnPushReplayTrail,
  isYarnPushReplayTrailFilter, yarnPushReplaySegment, yarnPushReplayTrailNeighbours,
  yarnPushReplayTrailPage, yarnPushReplayTrailTarget,
  type YarnPushReplayTrailFilter,
} from '@/nest/yarn-push-replay-trail'

const props = withDefaults(defineProps<{ available?: boolean; ready?: boolean; isCurrent?: () => boolean }>(), { available: true, ready: true, isCurrent: () => true })
const emit = defineEmits<{
  'replay-keepsake': [boardId: YarnPushBoardId, report: (result: 'added' | 'duplicate' | 'full' | 'invalid' | 'disposed') => void]
}>()
const rulesId = `yarn-push-rules-${useId()}`
const keysId = `yarn-push-keys-${useId()}`
const round = ref<YarnPushRound | null>(null)
const scores = ref<readonly YarnPushScore[]>([])
const day = ref<string | null>(null)
const selectedBoard = ref<YarnPushBoardId | null>(null)
const status = ref('')
const hiddenPage = ref(false)
const composing = ref(false)
const pendingRestart = ref<YarnPushRound | null>(null)
const replay = ref<YarnPushReplay | null>(null)
const replayIndex = ref(0)
const replayStepSize = ref<YarnPushReplayStepSize>(1)
const replayNotice = ref('')
const replayKeepsakeSent = ref(false)
const replayOpener = ref<HTMLButtonElement | null>(null)
const replaySurface = ref<HTMLDivElement | null>(null)
const recordsSurface = ref<HTMLDetailsElement | null>(null)
const replayId = `yarn-push-replay-${useId()}`
const replayDescriptionId = `yarn-push-replay-description-${useId()}`
const trailId = `yarn-push-trail-${useId()}`
const trailSummaryId = `yarn-push-trail-summary-${useId()}`
const trailSurface = ref<HTMLDetailsElement | null>(null)
const trailOpen = ref(false)
const trailFilter = ref<YarnPushReplayTrailFilter>('all')
const trailPage = ref(0)
const trailAnchor = ref<number | null>(null)
const replayTrail = computed(() => createYarnPushReplayTrail(replay.value))
const visibleTrail = computed(() => yarnPushReplayTrailPage(replayTrail.value, trailFilter.value, trailPage.value))
const trailComparison = computed(() => trailAnchor.value === null ? null
  : compareYarnPushReplayFrames(replayTrail.value, trailAnchor.value, replayIndex.value))
const trailSegment = computed(() => trailAnchor.value === null ? null
  : yarnPushReplaySegment(replayTrail.value, trailAnchor.value, replayIndex.value))
const trailNeighbours = computed(() => yarnPushReplayTrailNeighbours(replayTrail.value, trailFilter.value, replayIndex.value))
const replayCurrentFrame = computed(() => yarnPushReplayFrame(replay.value, replayIndex.value))
const replayNavigation = computed(() => yarnPushReplayNavigation(replay.value, replayIndex.value))
const replayStatus = computed(() => yarnPushReplayStatus(replay.value, replayIndex.value))
const replayFinished = computed(() => !!replay.value && replay.value.moves > 0
  && replayIndex.value === replay.value.frames.length - 1)
const replayKeepsakeAvailable = computed(() => replayFinished.value && !replayKeepsakeSent.value)
const replayChangeDescription = computed(() => {
  const frame = replayCurrentFrame.value
  const current = replay.value && getYarnPushBoard(replay.value.boardId)
  if (!frame || !current) return ''
  const push = frame.kind === 'push' && frame.crateFrom !== null && frame.crateTo !== null
    ? `本步毛线箱从第 ${Math.floor(frame.crateFrom / current.width) + 1} 行第 ${frame.crateFrom % current.width + 1} 列移到第 ${Math.floor(frame.crateTo / current.width) + 1} 行第 ${frame.crateTo % current.width + 1} 列。`
    : ''
  const placed = frame.newlyPlaced.length ? `新归位 ${frame.newlyPlaced.length} 箱。` : ''
  return [push, placed].filter(Boolean).join(' ')
})
const replayAnnouncement = computed(() => [replayStatus.value, replayChangeDescription.value, replayNotice.value].filter(Boolean).join(' '))
const replayRows = computed(() => {
  const current = replay.value && getYarnPushBoard(replay.value.boardId)
  return current ? Array.from({ length: current.height }, (_, y) =>
    Array.from({ length: current.width }, (_, x) => y * current.width + x)) : []
})
const replayActions = Object.freeze([
  Object.freeze({ id: 'first' as const, label: '回到起点' }),
  Object.freeze({ id: 'previous' as const, label: '上一步' }),
  Object.freeze({ id: 'next' as const, label: '下一步' }),
  Object.freeze({ id: 'last' as const, label: '回到末步' }),
])
let replayEpoch = 0
let disposed = false
let revision = 0
let midnightTimer: ReturnType<typeof setTimeout> | null = null
const board = computed(() => getYarnPushBoard(round.value?.boardId ?? selectedBoard.value))
const visibleScores = computed(() => board.value ? rankYarnPushScores(scores.value, board.value.id) : [])
const rows = computed(() => board.value ? Array.from({ length: board.value.height }, (_, y) =>
  Array.from({ length: board.value!.width }, (_, x) => y * board.value!.width + x)) : [])
const active = computed(() => round.value?.phase === 'playing')
const enabled = computed(() => props.available && props.ready && !hiddenPage.value && !composing.value)
const canUndo = computed(() => !replay.value && !!round.value?.history.length && round.value.phase !== 'won' && round.value.phase !== 'expired')
const summary = computed(() => round.value ? yarnPushRoundSummary(round.value) : `${board.value?.label ?? '今日题目'}，尚未开始。`)
const guides = computed(() => round.value && active.value ? YARN_PUSH_DIRECTIONS.map(direction =>
  getYarnPushMoveGuide(round.value!, direction.id, new Date())) : [])
function usable(): boolean { return !disposed && enabled.value && !document.hidden && props.isCurrent() }
function trusted(event: Event): boolean { return usable() && event.isTrusted && !event.defaultPrevented }
function action(callback: (event: MouseEvent) => void): (event: MouseEvent) => void {
  const expected = revision, snapshot = round.value, proposal = pendingRestart.value
  return event => {
    if (expected !== revision || snapshot !== round.value || proposal !== pendingRestart.value || !trusted(event)) return
    callback(event)
  }
}
function boardKeys(): (event: KeyboardEvent) => void {
  const expected = revision, snapshot = round.value
  return event => { if (expected === revision && snapshot === round.value) keyboard(event) }
}
function clearTrail(restoreFocus = false): void {
  const focused = trailSurface.value?.contains(document.activeElement) === true
  trailOpen.value = false
  trailFilter.value = 'all'
  trailPage.value = 0
  trailAnchor.value = null
  if (restoreFocus && focused) trailSurface.value?.querySelector('summary')?.focus()
}
function trailDisclosure(event: Event): void {
  const target = event.currentTarget as HTMLDetailsElement | null
  if (!target || target !== trailSurface.value) return
  if (!target.open) { if (trailOpen.value) replayEpoch++; clearTrail(true); return }
  if (!usable() || !replay.value || !replayTrail.value) { target.open = false; return }
  if (trailOpen.value) return
  replayEpoch++
  trailOpen.value = true
}
function trailAction(callback: () => void): (event: MouseEvent) => void {
  const expected = replayEpoch, source = round.value, snapshot = replay.value
  const filter = trailFilter.value, page = trailPage.value, cursor = replayIndex.value
  return event => {
    refresh()
    if (!trailOpen.value || !trailSurface.value?.open || !snapshot || !replayTrail.value
      || expected !== replayEpoch || source !== round.value || snapshot !== replay.value
      || cursor !== replayIndex.value || filter !== trailFilter.value || page !== trailPage.value
      || event.type !== 'click' || !trusted(event)) return
    callback()
  }
}
function filterTrail(filter: YarnPushReplayTrailFilter): void {
  if (!isYarnPushReplayTrailFilter(filter) || filter === trailFilter.value) return
  replayEpoch++
  trailFilter.value = filter
  trailPage.value = 0
}
function pageTrail(delta: -1 | 1): void {
  const next = trailPage.value + delta
  if (!yarnPushReplayTrailPage(replayTrail.value, trailFilter.value, next)) return
  replayEpoch++
  trailPage.value = next
}
function visitTrail(index: number): void {
  const target = yarnPushReplayTrailTarget(replayTrail.value, trailFilter.value, trailPage.value, index)
  if (target === null || target === replayIndex.value) return
  replayEpoch++
  replayIndex.value = target
  replayNotice.value = `已手动跳到目录第 ${target} 步；没有应用到当前棋盘。`
  persistReplayPosition()
}
function visitTrailNeighbour(direction: 'previous' | 'next'): void {
  const target = trailNeighbours.value?.[direction]
  if (target === null || target === undefined) return
  const projection = yarnPushReplayTrailPage(replayTrail.value, trailFilter.value, 0)
  if (!projection) return
  let page = 0
  while (page < projection.pageCount && yarnPushReplayTrailTarget(replayTrail.value, trailFilter.value, page, target) === null) page++
  if (page >= projection.pageCount) return
  trailPage.value = page
  visitTrail(target)
}
function pinTrail(): void {
  if (!replayTrail.value || !replayCurrentFrame.value || trailAnchor.value === replayIndex.value) return
  replayEpoch++
  trailAnchor.value = replayIndex.value
  replayNotice.value = `已在本次回放夹住第 ${replayIndex.value} 步，用于只读位置对照；不写入本机记忆。`
}
function unpinTrail(): void {
  if (trailAnchor.value === null) return
  replayEpoch++
  trailAnchor.value = null
  replayNotice.value = '已移除本次回放的位置对照。'
}
function clearReplay(restoreFocus = false): void {
  clearTrail()
  const wasOpen = replay.value !== null
  const records = recordsSurface.value
  const focusInsideReplay = wasOpen && replaySurface.value?.contains(document.activeElement) === true
  if (!wasOpen) {
    replayIndex.value = 0
    replayStepSize.value = 1
    replayNotice.value = ''
    replayKeepsakeSent.value = false
    return
  }
  const opener = replayOpener.value
  replayEpoch++
  const expected = replayEpoch
  replay.value = null
  replayIndex.value = 0
  replayStepSize.value = 1
  replayNotice.value = ''
  replayKeepsakeSent.value = false
  if (restoreFocus || focusInsideReplay) void nextTick(() => {
    if (disposed || expected !== replayEpoch || replay.value || !props.available || !props.ready
      || document.hidden || !props.isCurrent()) return
    if (!records?.open) { records?.querySelector('summary')?.focus(); return }
    if (!restoreFocus && !focusInsideReplay) return
    if (opener?.isConnected) opener.focus()
    else records.querySelector('summary')?.focus()
  })
}
function recordsDisclosure(event: Event): void {
  const disclosure = event.currentTarget
  if (!(disclosure as HTMLDetailsElement | null)?.open) clearReplay(true)
}
function readReplayMemory() {
  try {
    const raw = window.localStorage.getItem(YARN_PUSH_REPLAY_MEMORY_KEY)
    return { parsed: parseYarnPushReplayMemory(raw), unavailable: false }
  } catch {
    return { parsed: parseYarnPushReplayMemory(null), unavailable: true }
  }
}

function persistReplayPosition(): void {
  const snapshot = replay.value
  if (!snapshot) return
  const { parsed, unavailable } = readReplayMemory()
  if (unavailable) {
    replayNotice.value = yarnPushReplayMemoryStatus('unavailable')
    return
  }
  if (parsed.status === 'invalid') {
    replayNotice.value = yarnPushReplayMemoryStatus('invalid')
    return
  }
  const memory = rememberYarnPushReplayPosition(parsed.memory, snapshot, replayIndex.value, replayStepSize.value)
  if (!memory) return
  if (!safeStorage.set(YARN_PUSH_REPLAY_MEMORY_KEY, serializeYarnPushReplayMemory(memory))) {
    replayNotice.value = yarnPushReplayMemoryStatus('write-failed')
  }
}

function openReplay(event: MouseEvent): void {
  if (!trusted(event) || event.type !== 'click') return
  refresh()
  if (!usable() || !round.value || replay.value || pendingRestart.value) return
  const snapshot = createYarnPushReplay(round.value)
  if (!snapshot) { status.value = '本局尚无可回看的有效步骤。'; return }
  const memoryRead = readReplayMemory()
  const parsed = memoryRead.parsed
  const lookup = parsed.status === 'valid'
    ? lookupYarnPushReplayBookmark(parsed.memory, snapshot)
    : { status: 'none' as const, cursor: 0, stepSize: 1 as const }
  replayNotice.value = memoryRead.unavailable ? yarnPushReplayMemoryStatus('unavailable')
    : parsed.status === 'invalid' ? yarnPushReplayMemoryStatus('invalid')
      : yarnPushReplayMemoryStatus(lookup.status)
  revision++
  replayEpoch++
  const expected = replayEpoch
  const source = round.value
  replay.value = snapshot
  replayIndex.value = lookup.cursor
  replayStepSize.value = lookup.stepSize
  replayKeepsakeSent.value = false
  void nextTick(() => {
    if (expected === replayEpoch && replay.value === snapshot && round.value === source && usable()) {
      replaySurface.value?.focus()
    }
  })
}
function replayAction(callback: () => void): (event: MouseEvent | KeyboardEvent) => void {
  const expected = replayEpoch, source = round.value, snapshot = replay.value, index = replayIndex.value
  return event => {
    if (event.type !== 'click') return
    refresh()
    if (expected !== replayEpoch || source !== round.value || snapshot !== replay.value
      || index !== replayIndex.value || !snapshot || !trusted(event)) return
    callback()
  }
}
function navigateReplay(target: YarnPushReplayAction): void {
  const next = moveYarnPushReplay(replay.value, replayIndex.value, target)
  if (next === null || next === replayIndex.value) return
  replayEpoch++
  replayIndex.value = next
  replayNotice.value = target === 'first' ? '已回到回放起点。'
    : target === 'previous' ? '已回退一步。' : target === 'next' ? '已前进一步。' : '已跳到回放末步。'
  persistReplayPosition()
}
function navigateReplayBy(delta: number): void {
  const next = moveYarnPushReplayBy(replay.value, replayIndex.value, delta)
  if (next === null || next === replayIndex.value) return
  replayEpoch++
  replayIndex.value = next
  replayNotice.value = delta < 0 ? `已快退 ${Math.abs(delta)} 步。` : `已快进 ${delta} 步。`
  persistReplayPosition()
}
function replayFastDisabled(delta: -1 | 1): boolean {
  const navigation = replayNavigation.value
  if (!enabled.value || !navigation) return true
  return delta < 0 ? !navigation.canPrevious : !navigation.canNext
}
function replayStepChange(): (event: Event) => void {
  const expected = replayEpoch, source = round.value, snapshot = replay.value, index = replayIndex.value
  return event => {
    const value = (event.target as HTMLSelectElement | null)?.value
    const step = Number(value)
    if (event.type !== 'change' || !event.isTrusted || event.defaultPrevented || !snapshot
      || expected !== replayEpoch || source !== round.value || snapshot !== replay.value
      || index !== replayIndex.value || !Number.isSafeInteger(step)
      || !YARN_PUSH_REPLAY_STEP_SIZES.includes(step as YarnPushReplayStepSize) || !trusted(event)) return
    replayStepSize.value = step as YarnPushReplayStepSize
    replayEpoch++
    replayNotice.value = `手动快进／快退每次 ${step} 步。左右键仍为单步。`
    persistReplayPosition()
  }
}
function replayKeepsakeAction(): (event: MouseEvent) => void {
  const expected = replayEpoch, source = round.value, snapshot = replay.value, index = replayIndex.value
  return event => {
    refresh()
    if (event.type !== 'click' || !event.isTrusted || event.defaultPrevented || !snapshot
      || expected !== replayEpoch || source !== round.value || snapshot !== replay.value
      || index !== replayIndex.value || !replayFinished.value || replayKeepsakeSent.value || !trusted(event)) return
    replayKeepsakeSent.value = true
    emit('replay-keepsake', snapshot.boardId, result => {
      if (!replay.value || replay.value !== snapshot) return
      replayNotice.value = result === 'added' || result === 'duplicate'
        ? '已确认本次回放纪念；可在既有足迹贴纸册中查看，本次确认不计游戏成绩。'
        : result === 'full' ? '本次访问足迹册已满，未能增加回放纪念；当前回放不计游戏成绩。'
          : '本次访问已结束或不可用，未留下回放纪念；当前游玩不受影响。'
    })
  }
}
function closeReplay(): void {
  revision++
  clearReplay(true)
}
function replayKeys(): (event: KeyboardEvent) => void {
  const expected = replayEpoch, source = round.value, snapshot = replay.value, index = replayIndex.value
  return event => {
    if (event.type !== 'keydown' || event.defaultPrevented) return
    if (event.repeat || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return
    const withinReplay = replaySurface.value?.contains(event.target as Node) === true
    const returnKey = event.key === 'Escape' && withinReplay
    if (!returnKey && event.target !== event.currentTarget) return
    refresh()
    if (expected !== replayEpoch || source !== round.value || snapshot !== replay.value
      || index !== replayIndex.value || !snapshot || !trusted(event)) return
    const directions: Record<string, YarnPushReplayAction> = {
      ArrowLeft: 'previous', ArrowRight: 'next', Home: 'first', End: 'last',
    }
    const target = directions[event.key]
    const fastDelta = event.key === 'PageUp' ? -replayStepSize.value
      : event.key === 'PageDown' ? replayStepSize.value : 0
    if (!target && !fastDelta && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (event.key === 'Escape') closeReplay()
    else if (target) navigateReplay(target)
    else navigateReplayBy(fastDelta)
  }
}
function replayDisabled(target: YarnPushReplayAction): boolean {
  const navigation = replayNavigation.value
  if (!enabled.value || !navigation) return true
  return target === 'first' || target === 'previous' ? !navigation.canPrevious : !navigation.canNext
}
function replayCellClass(cell: number): Record<string, boolean> {
  const current = replay.value && getYarnPushBoard(replay.value.boardId)
  const frame = replayCurrentFrame.value
  return { wall: !!current?.walls.includes(cell), target: !!current?.targets.includes(cell),
    player: frame?.player === cell, crate: !!frame?.crates.includes(cell) }
}
function replayCellLabel(cell: number): string {
  return yarnPushReplayCellLabel(replay.value, replayIndex.value, cell)
}
function refresh(date = new Date()): void {
  if (disposed || !props.available || !props.ready || document.hidden) return
  if (!props.isCurrent()) { clear(); return }
  const nextDay = yarnPushDay(date), nextBoard = dailyYarnPushBoard(date)
  if (!nextDay || !nextBoard) {
    clear(); day.value = null; selectedBoard.value = null
    status.value = '本地日期不可用，暂时不能开始。'
    return
  }
  selectedBoard.value = nextBoard.id
  if (day.value !== nextDay) {
    revision++; clearReplay(); pendingRestart.value = null; scores.value = []; day.value = nextDay
    if (round.value) {
      round.value = refreshYarnPushRound(round.value, date)
      status.value = '本地日期已变化，旧棋盘仅供查看，请重新开始今天的题目。'
    } else status.value = '今日题目已准备好，点击开始。'
  }
  if (midnightTimer !== null) clearTimeout(midnightTimer)
  const nextMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
  const delay = Math.max(1_000, Math.min(2_147_000_000, nextMidnight - date.getTime() + 50))
  midnightTimer = setTimeout(() => { midnightTimer = null; refresh() }, delay)
}
function begin(): void {
  refresh()
  if (!usable() || !selectedBoard.value || replay.value) return
  revision++; pendingRestart.value = null
  round.value = createYarnPushRound(selectedBoard.value, new Date())
  status.value = round.value ? '推动毛线箱到目标垫；推错时可以撤回。' : '日期刚刚变化，请再次开始。'
}
function start(event: MouseEvent): void {
  if (!trusted(event) || replay.value) return
  refresh()
  if (round.value?.phase === 'playing' && round.value.moves > 0) {
    pendingRestart.value = round.value
    status.value = '重新开始会丢弃当前棋盘步骤，请单独确认。'
  } else begin()
}
function confirmRestart(event: MouseEvent): void {
  if (!trusted(event) || replay.value) return
  const candidate = pendingRestart.value
  refresh()
  if (!candidate || candidate !== round.value || candidate !== pendingRestart.value) return
  begin()
}
function cancelRestart(event: MouseEvent): void {
  if (!trusted(event)) return
  pendingRestart.value = null; status.value = '继续当前棋盘。'
}
function move(direction: YarnPushDirection): void {
  refresh()
  if (!usable() || !round.value || !active.value || replay.value) return
  const captured = revision, before = round.value, date = new Date()
  const guide = getYarnPushMoveGuide(before, direction, date)
  const next = moveYarnPush(before, direction, date)
  if (captured !== revision) return
  pendingRestart.value = null
  if (next === before) { status.value = guide.label; return }
  round.value = next
  if (next.phase === 'won') {
    scores.value = recordYarnPushScore(scores.value, next)
    status.value = '全部归位！成绩只在本次弹窗保留。'
  } else if (next.phase === 'exhausted') status.value = '步数已用完，可撤回一步或重新开始。'
  else if (next.phase === 'expired') status.value = '日期已变化，请重新开始今天的题目。'
  else status.value = guide.label
}
function undo(): void {
  refresh()
  if (!usable() || !round.value || !canUndo.value) return
  const next = undoYarnPush(round.value, new Date())
  if (next !== round.value) {
    round.value = next; pendingRestart.value = null
    status.value = next.phase === 'expired' ? '日期已变化，请重新开始。' : '已撤回一步，步数和推动次数同时还原。'
  }
}
function moveClick(direction: YarnPushDirection, event: MouseEvent): void {
  if (trusted(event)) move(direction)
}
function undoClick(event: MouseEvent): void { if (trusted(event)) undo() }
function keyboard(event: KeyboardEvent): void {
  if (!trusted(event) || replay.value || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return
  const directions: Record<string, YarnPushDirection> = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' }
  const direction = directions[event.key]
  if (!direction && event.key.toLowerCase() !== 'z') return
  // Only the focusable board region handles keys. Form controls elsewhere in
  // the dialog retain native arrows, IME and shortcuts; held keys do not race.
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return
  if (direction) move(direction)
  else undo()
}
function cellLabel(index: number): string { return round.value ? yarnPushCellLabel(round.value, index) : '' }
function cellClass(index: number): Record<string, boolean> {
  return { wall: !!board.value?.walls.includes(index), target: !!board.value?.targets.includes(index),
    player: round.value?.player === index, crate: !!round.value?.crates.includes(index) }
}
function clear(): void {
  revision++; clearReplay(); pendingRestart.value = null; round.value = null; status.value = ''; scores.value = []; composing.value = false
  if (midnightTimer !== null) { clearTimeout(midnightTimer); midnightTimer = null }
}
function visibility(): void {
  hiddenPage.value = document.hidden
  if (document.hidden) clear()
  else refresh()
}
function compositionStart(): void { composing.value = true; clearReplay(); pendingRestart.value = null }
function compositionEnd(): void { composing.value = false }
watch(round, () => clearReplay(true), { flush: 'sync' })
watch(() => [props.available, props.ready, props.isCurrent()], ([available, ready, current]) => {
  if (!available || !ready || !current) clear()
  else refresh()
}, { flush: 'sync' })
onMounted(() => {
  hiddenPage.value = document.hidden
  document.addEventListener('visibilitychange', visibility)
  refresh()
})
onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', visibility)
  clear()
})
</script>

<template>
  <section class="yarn-push-lazy" data-yarn-push-lazy :aria-describedby="rulesId" @compositionstart="compositionStart" @compositionend="compositionEnd">
    <p :id="rulesId">毛线推箱是独立的离线小玩法：每天按本地日期选择三道固定题之一，最多 {{ YARN_PUSH_MAX_MOVES }} 步。不会保存棋盘、成绩或胜局；回看时只可选择性记住本题的回放位置和手动步进大小。不访问网络、不计入成长、徽章或记忆胜局。</p>
    <p>本地日期：{{ day ?? '不可用' }} · {{ board?.label ?? '题目待准备' }}。这不是在线每日竞赛。</p>
    <p>固定题目包括门廊归位、窗边转弯与休息角；按浏览器本地日历日选择，不生成新关卡。</p>
    <p role="status" aria-live="polite" aria-atomic="true" data-yarn-push-lazy-status>{{ status || '准备开始' }} {{ summary }}</p>
    <button type="button" data-yarn-push-lazy-start :disabled="!enabled || !selectedBoard || !!replay" :onClick="action(start)">{{ round ? '重新开始今天的题目' : '开始今天的题目' }}</button>
    <div v-if="pendingRestart && !replay" class="yarn-push-restart" role="group" aria-label="确认重新开始">
      <p>将丢弃这局的 {{ pendingRestart.moves }} 步，不会清空已完成成绩。</p>
      <button type="button" data-yarn-push-confirm :onClick="action(confirmRestart)">确认重新开始</button>
      <button type="button" :onClick="action(cancelRestart)">保留当前棋盘</button>
    </div>
    <template v-if="round && board">
      <div v-show="!replay" data-yarn-push-live :inert="!!replay">
      <p :id="keysId">聚焦棋盘后用方向键移动，Z 撤回；也可以使用下方四个方向按钮。只推一个箱子，不能拉回或连推。</p>
      <div class="yarn-push-keyboard" tabindex="0" role="group" aria-label="毛线推箱键盘操作区" :aria-describedby="keysId" data-yarn-push-keyboard :onKeydown="boardKeys()">
        <div class="yarn-push-lazy-board" role="table" :aria-label="`${board.label}，只读棋盘位置`">
          <div v-for="(row, y) in rows" :key="y" role="row" class="yarn-push-row">
            <span v-for="index in row" :key="index" role="cell" class="yarn-push-lazy-cell" :class="cellClass(index)" :aria-label="cellLabel(index)">
              <svg v-if="round.crates.includes(index)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m7 7 10 10M17 7 7 17"/><circle v-if="board.targets.includes(index)" cx="12" cy="12" r="10" stroke-dasharray="2 2"/></svg>
              <svg v-else-if="round.player === index" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 10-1-6 6 3h4l6-3-1 6v6c0 5-14 5-14 0zM8 13h1m6 0h1m-5 3h2"/></svg>
              <svg v-else-if="board.targets.includes(index)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke-dasharray="3 2"/></svg>
            </span>
          </div>
        </div>
      </div>
      <p class="yarn-push-legend">猫脸：麦麦 · 方箱：毛线 · 虚线圆垫：目标 · 方箱外圈：已归位。文字位置也可通过棋盘单元读取。</p>
      <div v-if="!replay" class="yarn-push-lazy-actions" role="group" aria-label="毛线推箱操作">
        <button v-for="direction in YARN_PUSH_DIRECTIONS" :key="direction.id" type="button" :data-yarn-push-lazy-move="direction.id" :disabled="!enabled || !active" :onClick="action(event => moveClick(direction.id, event))">{{ direction.label }}</button>
        <button type="button" data-yarn-push-lazy-undo :disabled="!enabled || !canUndo" :onClick="action(undoClick)">撤回一步</button>
      </div>
      <details v-if="!replay && guides.length" data-yarn-push-guide>
        <summary>查看当前四向走法（不代走）</summary>
        <ul><li v-for="guide in guides" :key="guide.direction">{{ guide.label }}</li></ul>
        <p>仅提示当前一步及非目标墙角风险，不是解题提示，不保证后续仍有解。撤回可恢复上一步。</p>
      </details>
      </div>
    </template>
    <details ref="recordsSurface" class="yarn-push-lazy-score" data-yarn-push-records @toggle="recordsDisclosure">
      <summary>本题本次弹窗记录：{{ visibleScores.length }} 条成绩（最多五条）</summary>
      <ol v-if="visibleScores.length"><li v-for="(score, index) in visibleScores" :key="index">{{ score.moves }} 步，推动 {{ score.pushes }} 次</li></ol>
      <p v-else>暂无胜局；只比较同一道固定题，不跨题目排名。</p>
      <p>只留最近五局匿名胜局；切换日期、收起玩法、关闭弹窗或切到后台时清空，不代表全站排行。</p>
      <button v-if="round && round.moves > 0 && round.phase !== 'expired'" ref="replayOpener" type="button"
        data-yarn-push-replay-open :disabled="!enabled || !!replay || !!pendingRestart"
        :aria-expanded="!!replay" :aria-controls="replay ? replayId : undefined"
        :onClick="action(openReplay)">回看本局步骤（只读）</button>
      <div v-if="replay && replayCurrentFrame && board" :id="replayId" ref="replaySurface" class="yarn-push-replay"
        role="region" tabindex="0" aria-label="本局步骤复盘（只读）"
        :aria-describedby="replayDescriptionId" data-yarn-push-replay :onKeydown="replayKeys()">
        <p role="status" aria-live="polite" aria-atomic="true" data-yarn-push-replay-status>{{ replayAnnouncement }}</p>
        <p :id="replayDescriptionId">仅回看尚未撤回的步骤，不代走、不改棋盘、不计成绩，无自动播放。聚焦此区后左右键单步、PageUp／PageDown 按所选步长快退／快进，Home／End 跳到边界，Escape 返回当前棋盘。</p>
        <div class="yarn-push-lazy-board" role="table" :aria-label="`${board.label}复盘第 ${replayIndex} 步，只读位置`">
          <div v-for="(row, y) in replayRows" :key="y" role="row" class="yarn-push-row">
            <span v-for="cell in row" :key="cell" role="cell" class="yarn-push-lazy-cell"
              :class="replayCellClass(cell)" :aria-label="replayCellLabel(cell)">
              <span v-if="replayCurrentFrame.player === cell" class="yarn-push-replay-symbol" aria-hidden="true">猫</span>
              <span v-else-if="replayCurrentFrame.crates.includes(cell)" class="yarn-push-replay-symbol" aria-hidden="true">{{ board.targets.includes(cell) ? '归位' : '箱' }}</span>
              <svg v-else-if="board.targets.includes(cell)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke-dasharray="3 2"/></svg>
            </span>
          </div>
        </div>
        <p class="yarn-push-legend">猫：麦麦 · 箱：毛线 · 归位：目标上的毛线 · 虚线圆垫：目标。各单元格带完整文字位置。</p>
        <p>第 {{ replayNavigation?.index ?? 0 }} 步 / {{ replayNavigation?.count ? replayNavigation.count - 1 : 0 }} 步。</p>
        <div class="yarn-push-replay-actions" role="group" aria-label="手动选择复盘步骤">
          <button v-for="option in replayActions" :key="option.id" type="button"
            :data-yarn-push-replay-move="option.id" :disabled="replayDisabled(option.id)"
            :onClick="replayAction(() => navigateReplay(option.id))">{{ option.label }}</button>
        </div>
        <label class="yarn-push-replay-step">
          <span>手动回放步长（无自动播放）</span>
          <select data-yarn-push-replay-step-size :value="replayStepSize" :disabled="!enabled" :onChange="replayStepChange()">
            <option v-for="size in YARN_PUSH_REPLAY_STEP_SIZES" :key="size" :value="size">每次 {{ size }} 步</option>
          </select>
        </label>
        <div class="yarn-push-replay-actions" role="group" aria-label="按所选步长手动快退与快进">
          <button type="button" data-yarn-push-replay-fast="back" :disabled="replayFastDisabled(-1)"
            :onClick="replayAction(() => navigateReplayBy(-replayStepSize))">快退 {{ replayStepSize }} 步</button>
          <button type="button" data-yarn-push-replay-fast="forward" :disabled="replayFastDisabled(1)"
            :onClick="replayAction(() => navigateReplayBy(replayStepSize))">快进 {{ replayStepSize }} 步</button>
        </div>
        <details ref="trailSurface" class="yarn-push-trail" data-yarn-push-trail
          :aria-describedby="trailOpen ? trailSummaryId : undefined" @toggle="trailDisclosure">
          <summary>已走步骤目录与位置对照（只读，展开不跳步）</summary>
          <template v-if="trailOpen && visibleTrail">
            <p :id="trailSummaryId" role="status" aria-live="polite" aria-atomic="true" data-yarn-push-trail-summary>{{ visibleTrail.summary }}</p>
            <div class="yarn-push-replay-actions" role="group" aria-label="筛选已走步骤目录" :aria-describedby="trailSummaryId">
              <button v-for="option in YARN_PUSH_REPLAY_TRAIL_FILTERS" :key="option.id" type="button"
                :data-yarn-push-trail-filter="option.id" :aria-pressed="trailFilter === option.id"
                :disabled="!enabled" :onClick="trailAction(() => filterTrail(option.id))">{{ option.label }}</button>
            </div>
            <ol v-if="visibleTrail.entries.length" :id="trailId" :aria-describedby="trailSummaryId" data-yarn-push-trail-list>
              <li v-for="entry in visibleTrail.entries" :key="entry.index">
                <button type="button" :data-yarn-push-trail-step="entry.index" :disabled="!enabled"
                  :aria-current="replayIndex === entry.index ? 'step' : undefined"
                  :onClick="trailAction(() => visitTrail(entry.index))">{{ entry.label }}{{ replayIndex === entry.index ? '（当前回看）' : '' }}</button>
                <p>{{ entry.detail }}</p>
              </li>
            </ol>
            <p v-else data-yarn-push-trail-empty>本局已走路径没有这一类步骤；筛选不会生成走法或要求重新游玩。</p>
            <div class="yarn-push-replay-actions" role="group" aria-label="已走步骤目录分页" :aria-describedby="trailSummaryId">
              <button type="button" data-yarn-push-trail-page="previous" :disabled="!enabled || !visibleTrail.canPrevious"
                :onClick="trailAction(() => pageTrail(-1))">上一页目录</button>
              <button type="button" data-yarn-push-trail-page="next" :disabled="!enabled || !visibleTrail.canNext"
                :onClick="trailAction(() => pageTrail(1))">下一页目录</button>
            </div>
            <p v-if="trailNeighbours">{{ trailNeighbours.summary }}</p>
            <div class="yarn-push-replay-actions" role="group" aria-label="手动跳到相邻同类步骤">
              <button type="button" data-yarn-push-trail-neighbour="previous" :disabled="!enabled || trailNeighbours?.previous == null"
                :onClick="trailAction(() => visitTrailNeighbour('previous'))">前一处同类步骤</button>
              <button type="button" data-yarn-push-trail-neighbour="next" :disabled="!enabled || trailNeighbours?.next == null"
                :onClick="trailAction(() => visitTrailNeighbour('next'))">后一处同类步骤</button>
            </div>
            <button type="button" data-yarn-push-trail-pin :disabled="!enabled" :onClick="trailAction(pinTrail)">夹住当前第 {{ replayIndex }} 步作对照</button>
            <div v-if="trailComparison" data-yarn-push-trail-comparison>
              <p role="status" aria-live="polite" aria-atomic="true">{{ trailComparison.summary }}</p>
              <p>{{ trailComparison.player }} {{ trailComparison.placed }}</p>
              <p v-if="trailSegment">{{ trailSegment.summary }} {{ trailSegment.boundary }}</p>
              <p>不再占箱的位置：{{ trailComparison.vacated.join('、') || '无' }}；新增占箱的位置：{{ trailComparison.occupied.join('、') || '无' }}；仍占箱的位置 {{ trailComparison.unchanged }} 处。</p>
              <button type="button" data-yarn-push-trail-unpin :disabled="!enabled" :onClick="trailAction(unpinTrail)">移除第 {{ trailComparison.anchor }} 步对照</button>
            </div>
            <p>目录只含本局已走步骤，不解题、不代走。夹页仅在当前展开的回放内存，收起目录、回放失效或关闭即清除；本机书签不保存夹页。</p>
          </template>
        </details>
        <p>本机仅记忆每道固定题的路径指纹、回看位置和步长，不保存棋局。关闭玩法后须重新走出相同路径才可恢复该位置；不同路径从起点开始。</p>
        <button v-if="replayKeepsakeAvailable" type="button" data-yarn-push-replay-keepsake :disabled="!enabled"
          :onClick="replayKeepsakeAction()">确认完成回放，留下本页纪念贴纸</button>
        <p v-if="replayFinished">末步不代表游戏胜利或看过每一中间步；只有上方独立确认才请求本页纪念，不保存完成状态。贴纸沿用“更多互动 → 本次访问足迹贴纸”入口，关闭贴纸册、菜单、后台或离页会清空。若本次访问足迹已满，将说明未能加入。</p>
        <button type="button" data-yarn-push-replay-close :onClick="replayAction(closeReplay)">返回当前棋盘（不应用复盘）</button>
      </div>
    </details>
  </section>
</template>

<style scoped>
.yarn-push-lazy { display: grid; gap: 8px; padding: 10px 0; color: #edf3f0; min-width: 0; }
.yarn-push-lazy p, .yarn-push-lazy li { margin: 0; color: #cbd8d0; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.yarn-push-lazy button { min-height: 44px; padding: 8px 12px; border: 1px solid #ffffff38; border-radius: 7px; background: #192723cc; color: inherit; font: inherit; cursor: pointer; }
.yarn-push-lazy > button { justify-self: start; }
.yarn-push-lazy button:disabled { opacity: .45; cursor: default; }
.yarn-push-keyboard { width: min(100%, 360px); margin: 4px auto; border-radius: 8px; }
.yarn-push-lazy-board { overflow: hidden; border: 1px solid #ffffff32; border-radius: 8px; background: #101b19aa; }
.yarn-push-row { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.yarn-push-lazy-cell { display: grid; min-width: 0; aspect-ratio: 1; place-items: center; border: 1px solid #ffffff12; color: #dcebe1; }
.yarn-push-lazy-cell svg { width: 70%; height: 70%; }
.yarn-push-lazy-cell.wall { background: repeating-linear-gradient(45deg, #293b34, #293b34 6px, #334a40 6px, #334a40 7px); }
.yarn-push-lazy-cell.target { background: #9f755b33; color: #e5bd91; }
.yarn-push-lazy-cell.player { background: #789d8b55; color: #fff; }
.yarn-push-lazy-cell.crate { color: #f3d6a8; }
.yarn-push-lazy-cell.crate.target { background: #668f7655; color: #a9dfbd; }
.yarn-push-lazy-actions, .yarn-push-restart { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.yarn-push-restart p { flex-basis: 100%; }
.yarn-push-lazy-actions button { min-width: 72px; font-size: 12px; }
.yarn-push-lazy button:focus-visible, .yarn-push-keyboard:focus-visible, .yarn-push-lazy summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.yarn-push-lazy summary { min-height: 44px; align-content: center; cursor: pointer; font-size: 12px; }
.yarn-push-lazy ul, .yarn-push-lazy ol { padding-left: 22px; }
[data-yarn-push-live] { display: grid; gap: 8px; min-width: 0; }
.yarn-push-replay {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px dashed #ffffff50;
  border-radius: 8px;
  background: #101b19aa;
}
.yarn-push-replay > .yarn-push-lazy-board {
  width: min(100%, 300px);
  justify-self: center;
  box-sizing: border-box;
}
.yarn-push-replay-symbol { font-size: 12px; font-weight: 600; }
.yarn-push-replay-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  min-width: 0;
}
.yarn-push-replay-actions button { min-width: 0; overflow-wrap: anywhere; }
.yarn-push-replay-step { display: grid; gap: 5px; min-width: 0; color: #dcebe1; font-size: 12px; }
.yarn-push-replay-step span { overflow-wrap: anywhere; }
.yarn-push-replay-step select { min-height: 44px; max-width: 100%; padding: 7px 9px; border: 1px solid #ffffff50; border-radius: 7px; background: #192723cc; color: inherit; font: inherit; }
.yarn-push-replay-step select:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.yarn-push-replay:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.yarn-push-trail { min-width: 0; border-top: 1px dashed #ffffff38; }
.yarn-push-trail > :not(summary) { margin-top: 8px; }
.yarn-push-trail ol { display: grid; gap: 8px; margin-block: 0; min-width: 0; }
.yarn-push-trail li { min-width: 0; }
.yarn-push-trail li button { width: 100%; text-align: start; font-size: 12px; overflow-wrap: anywhere; }
.yarn-push-trail [aria-current="step"] { outline: 1px solid currentColor; outline-offset: -3px; }
.yarn-push-trail [data-yarn-push-trail-comparison] { display: grid; gap: 6px; min-width: 0; }
@media (max-width: 360px) {
  .yarn-push-lazy-actions button { min-width: 64px; padding-inline: 6px; }
  .yarn-push-replay { padding: 8px; }
  .yarn-push-replay-actions button { padding-inline: 6px; font-size: 12px; }
}
@media (forced-colors: active) { .yarn-push-lazy-cell.wall { background: CanvasText; } .yarn-push-lazy-cell { border-color: CanvasText; } .yarn-push-lazy-cell svg { stroke: CanvasText; } }
</style>
