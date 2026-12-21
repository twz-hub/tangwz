<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'

import NestStation from '@/components/NestStation.vue'
import NestVisitorNote from '@/components/NestVisitorNote.vue'
// Keep the small companion panel in the lazy Nest route, without separate Pages asset routes.
import NestVisitorGreetings from '@/components/NestVisitorGreetings.vue'
import NestRoomGrowth from '@/components/NestRoomGrowth.vue'
import NestDecorationShop from '@/components/NestDecorationShop.vue'
import NestVisitorActivity from '@/components/NestVisitorActivity.vue'
const NestWeatherPreview = defineAsyncComponent({
  loader: () => import('@/components/NestWeatherPreview.vue'),
  loadingComponent: { render: () => '窗外插画目录加载中…' },
  errorComponent: { render: () => '窗外插画目录暂时无法打开' },
})
const NestCatInteractionCards = defineAsyncComponent({ loader: () => import('@/components/NestCatInteractionCards.vue'), errorComponent: { render: () => '互动卡暂时无法打开，请关闭后重试' } })
const NestAchievementWall = defineAsyncComponent({ loader: () => import('@/components/NestAchievementWall.vue'), errorComponent: { render: () => '徽章墙暂时无法打开，请关闭后重试' } })
const NestCatStatus = defineAsyncComponent({ loader: () => import('@/components/NestCatStatus.vue'), errorComponent: { render: () => '麦麦的状态暂时无法打开，请关闭后重试' } })
const NestCatDiaryLane13 = defineAsyncComponent({
  loader: () => import('@/components/NestCatDiaryLane13.vue'),
  loadingComponent: { render: () => '成长小笺加载中…' },
  errorComponent: { render: () => '成长小笺暂时无法打开，请关闭后重试' },
})
const NestDecorationPlanner = defineAsyncComponent({
  loader: () => import('@/components/NestDecorationPlanner.vue'),
  loadingComponent: { render: () => '墙饰预演加载中…' },
  errorComponent: { render: () => '墙饰预演暂时无法打开，请关闭后重试' },
})
import { ROOM_GROWTH_KEY, parseRoomGrowth, recordRoomGrowthInteraction, serializeRoomGrowth, toggleRoomGrowthDecoration, type RoomGrowthState } from '@/nest/room-growth'
import { VISITOR_ACHIEVEMENTS_KEY, serializeVisitorAchievements, applyVisitorAchievementEvent, createVisitorAchievementState, loadVisitorAchievements } from '@/nest/visitor-achievements'
import type { NestCatSound } from '@/nest/nest-audio'
import { createVoiceBubbleQueue, pushVoiceBubble, dismissVoiceBubble, advanceVoiceBubble, type VoiceBubbleId } from '@/nest/voice-bubbles'
import { createVisitorLeaderboardState, recordVisitorLeaderboardScore, clearVisitorLeaderboard } from '@/nest/visitor-leaderboard'
import { createCatGrowthVisit } from '@/nest/cat-growth'
import { createCatCollectionState, recordCatCollectionInteraction } from '@/nest/cat-collection'
import { createVisitorBoard } from '@/nest/visitor-board'
import { createVisitorActivityLog, isVisitorActivityReplayBoardId, type VisitorActivityLog } from '@/nest/visitor-activity'
import { createOfflineWeatherPreviewController, type OfflineWeatherPreviewMode } from '@/nest/offline-weather-preview'
import type { FurnitureLayoutId } from '@/nest/furniture-editor'
import { ROOM_AMBIENCES, type RoomAmbienceId } from '@/nest/room-ambience'
import {
  isRoomAmbienceFavorite, parseRoomAmbienceCombos, parseRoomAmbienceFavorites, ROOM_AMBIENCE_COMBOS_KEY, ROOM_AMBIENCE_COMBOS_LIMIT, ROOM_AMBIENCE_FAVORITES_KEY,
  sampleRoomAmbienceSuggestion, saveRoomAmbienceCombo, removeRoomAmbienceCombo, serializeRoomAmbienceCombos,
  serializeRoomAmbienceFavorites, toggleRoomAmbienceFavorite as toggleFavorite,
} from '@/nest/room-ambience-favorites'
import {
  createRoomAmbienceRotationState, pauseRoomAmbienceRotation, resumeRoomAmbienceRotation,
  changeRotationChoice, nextRoomAmbience, ROTATION_DIRECTIONS, ROTATION_INTERVALS, sampleRoomAmbienceRotation, type RotationChoice,
} from '@/nest/room-ambience-rotation'
import {
  changeRoutineReminder, createRoutineReminderHistory, createRoutineReminderState, recordRoutineReminder,
  routineReminderText, sampleRoutineReminder,
  type RoutineReminderAction, type RoutineReminderHistory, type RoutineReminderState,
} from '@/nest/routine-reminder'
import { broadcast, CAT_NOTES_KEY, houseChannel, isCatAction, noteCatAction, parseCatNotes } from '@/content/nest-station'
import type { EnhancedNestScene as EnhancedNestSceneType } from '@/nest/enhanced-scene'
import type { NestInteraction, NestSpot, NestState } from '@/nest/scene'
import { createVisitorReactionGate } from '@/nest/visitor-reaction'
import { sampleTouchVector, validTouchFrameSample, type TouchPace, type TouchFrameSample } from '@/nest/touch-controls'
import { isVisitorGreetingMood } from '@/nest/visitor-greetings'
import type { CatInteractionAction } from '@/nest/cat-interaction-cards'
import { shouldHandleActionMenuNavigation } from '@/nest/accessibility-policy'
import type { RoomTimeMode, VisitorMood, VisitorReactionResult } from '@/nest/visitor-reaction'
import { createVisitorJourneyState, reduceVisitorJourney, type VisitorJourneyState } from '@/nest/visitor-journey'
import { sampleCatStatus, type CatStatusSnapshot } from '@/nest/cat-status'
import { getShelfBook, type ReadingBookId, type RecordBookId, type ShelfBookId } from '@/nest/bookshelf-catalog'
import type { JournalBook } from '@/lib/nest-journal'
import { getNestObject, type NestObjectId } from '@/content/nest-objects'
import { OBJECT_DISCOVERIES_KEY, parseObjectDiscoveries } from '@/lib/nest-object-discoveries'
import { safeStorage } from '@/utils'
import { useProfileHome } from '@/composables/useProfileHome'

const { homePath } = useProfileHome()
const NestHotspots = defineAsyncComponent(() => import('@/components/NestHotspots.vue'))
const NestVisitorJourneyComponent = shallowRef<typeof import('@/components/NestVisitorJourney.vue')['default'] | null>(null)
const NestAudioControls = defineAsyncComponent({
  loader: () => import('@/components/NestAudioControls.vue'),
  errorComponent: { render: () => '声音控件暂时不可用' },
})
const NestJournal = defineAsyncComponent(() => import('@/components/NestJournal.vue'))
const NestReadingBook = defineAsyncComponent(() => import('@/components/NestReadingBook.vue'))
const NestRecordBook = defineAsyncComponent(() => import('@/components/NestRecordBook.vue'))
const NestObjectAtlas = shallowRef<typeof import('@/components/NestObjectAtlas.vue').default>()
const NestCatDiary = defineAsyncComponent(() => import('@/components/NestCatDiary.vue'))
const NestPhotoMode = shallowRef<typeof import('@/components/NestPhotoMode.vue').default>()
const NestVisitorWall = shallowRef<typeof import('@/components/NestVisitorWall.vue').default>()
const NestVisitorPhotos = shallowRef<typeof import('@/components/NestVisitorPhotos.vue').default>()
const NestCatGames = shallowRef<typeof import('@/components/NestCatGames.vue').default>()
const NestCatOutfits = defineAsyncComponent(() => import('@/components/NestCatOutfits.vue'))
const NestRoomFestivals = defineAsyncComponent(() => import('@/components/NestRoomFestivals.vue'))
const NestAchievements = defineAsyncComponent(() => import('@/components/NestAchievements.vue'))
const NestVoiceBubbles = defineAsyncComponent(() => import('@/components/NestVoiceBubbles.vue'))
const NestFurnitureEditor = defineAsyncComponent(() => import('@/components/NestFurnitureEditor.vue'))
const NestVisitorLeaderboard = defineAsyncComponent(() => import('@/components/NestVisitorLeaderboard.vue'))
const NestCatGrowth = defineAsyncComponent({ loader: () => import('@/components/NestCatGrowth.vue'), errorComponent: { render: () => '暂时无法打开陪伴手记' } })
const NestCatCollection = defineAsyncComponent({ loader: () => import('@/components/NestCatCollection.vue'), errorComponent: { render: () => '暂时无法打开猫图鉴' } })
const NestVisitorBoard = defineAsyncComponent({ loader: () => import('@/components/NestVisitorBoard.vue'), errorComponent: { render: () => '暂时无法打开留言板' } })
const catGrowthVisit = createCatGrowthVisit()
const catGrowth = shallowRef(catGrowthVisit.getState())
const catStatus = shallowRef<CatStatusSnapshot>(sampleCatStatus({ available: false }))
const catPresentation = shallowRef<import('@/nest/cat-routine').CatPresentationSnapshot | null>(null)
const routineReminder = shallowRef(createRoutineReminderState())
const routineReminderHistory = shallowRef<RoutineReminderHistory>(createRoutineReminderHistory())
const routineNotice = ref('')
const dismissedCatCue = ref<string | null>(null)
const catCueText = computed(() => {
  if (routineNotice.value) return routineNotice.value
  const cue = catPresentation.value?.cue
  if (!catPresentation.value?.available || !cue || dismissedCatCue.value === cue) return ''
  return ({ rest: '眯一会儿，尾巴也要休息。', observe: '醒啦，看看窗外有什么。', play: '尾巴准备好了，想轻轻玩一会儿。', feed: '到我的安静饭点了。', pet: '刚才的摸摸，我记在这会儿的好心情里。', 'after-feed': '吃过啦，慢慢梳一梳毛。', 'after-play': '玩够一小会儿，抬头等你再来。' })[cue]
})
watch(() => catPresentation.value?.cue, () => { dismissedCatCue.value = null })
const catCollection = shallowRef(createCatCollectionState())
const visitorBoard = createVisitorBoard()
const visitorActivityLog: VisitorActivityLog = createVisitorActivityLog()
const visitorActivityOpen = ref(false)
const diaryLane13Open = ref(false)
const diaryLane13Date = shallowRef(new Date())
const decorationPlannerOpen = ref(false)
const localPanel = ref<'growth' | 'collection' | 'board' | 'greetings' | 'shop' | 'achievement-wall' | 'status' | 'decoration-planner' | 'cat-interactions' | 'visitor-journey'>()
const greetingStatus = ref('')
const catInteractionReceipt = ref<CatInteractionAction | null>(null)
let panelToken = 0
let catInteractionSessionToken = -1
let catInteractionSceneGeneration = -1
let catInteractionScene: EnhancedNestSceneType | null = null
let shopToggleHandler: (id: unknown) => void = () => {}
let sceneGeneration = 0
const voiceBubbles = shallowRef(createVoiceBubbleQueue())
const leaderboard = shallowRef(createVisitorLeaderboardState())
const leaderboardOpen = ref(false)
const furnitureLayout = ref<FurnitureLayoutId>('original')
function readAchievements(): { state: ReturnType<typeof createVisitorAchievementState>; storageAvailable: boolean } {
  try { return loadVisitorAchievements(window.localStorage) }
  catch { return { state: createVisitorAchievementState(), storageAvailable: false } }
}
const initialAchievements = readAchievements()
const achievements = shallowRef(initialAchievements.state)
const achievementsStored = ref(initialAchievements.storageAvailable)
const achievementsOpen = ref(false)
const gameOpen = ref(false)
const diaryOpen = ref(false)
const diaryDate = shallowRef(new Date())
const photoOpen = ref(false)
const wallOpen = ref(false)
const visitorPhotosOpen = ref(false)
const catOutfit = ref<'none' | 'bow' | 'scarf'>('none')
const roomFestival = ref<'none' | 'spring' | 'winter'>('none')
const roomFestivalSeasonal = ref(false)
const featureLoading = ref(false)
const featureError = ref('')
let featureGeneration = 0
let gameSessionToken = 0
const noActiveGame = () => false
let isCurrentGame = noActiveGame
let gameCompletionHandler: (game: unknown, moves?: unknown) => void = () => {}
let gameReplayKeepsakeHandler: (boardId: unknown, report: (result: ReturnType<VisitorActivityLog['recordReplayKeepsake']>) => void) => void = (_boardId, report) => report('invalid')
const challengeBestMoves = ref<number | null>(null)
let gameRecordResetHandler: () => void = () => {}
let gameRecordModule: typeof import('@/nest/game-record') | null = null
let visitorJourneyModule: typeof import('@/nest/visitor-journey') | null = null
let visitorJourneyComponentLoaded = false
const visitorJourney = shallowRef<VisitorJourneyState>(createVisitorJourneyState())
let journeySessionToken = 0
const visitorJourneyOpen = ref(false)
const gameRecord = shallowRef<import('@/nest/game-record').GameRecord>({ version: 1, memoryBestMoves: null })
const gameRecordStored = ref(false)
let resumeAfterPhoto = false
const inputOverlayBlocked = computed(() => visitorOpen.value || photoOpen.value || wallOpen.value || visitorPhotosOpen.value || gameOpen.value || featureLoading.value)
const atlasLoading = ref(false)
const atlasLoadError = ref(false)
const atlasOpen = ref(false)
const atlasInitialId = ref<NestObjectId>()
const discoveredObjects = ref(parseObjectDiscoveries(safeStorage.get(OBJECT_DISCOVERIES_KEY)))
const discoveriesStored = ref(true)
const latestObject = ref<ReturnType<typeof getNestObject>>()
const visitTime = new Date()
const stationSeed = Math.floor(Math.random() * 3)
const stationOpen = ref(false)
const stationTrigger = ref<HTMLButtonElement>()
const catNotes = ref(parseCatNotes(safeStorage.get(CAT_NOTES_KEY), visitTime.getTime()))
const catStored = ref(true)
let resumeAfterStation = false
let lastInteractionRevision = 0
let resumeAfterAtlas = false
const activeShelfBook = ref<ShelfBookId>('diary')
const shelfSwitching = ref(false)
const readingBook = computed<ReadingBookId | null>(() => {
  const book = getShelfBook(activeShelfBook.value)
  return book && book.kind !== 'journal' && book.kind !== 'record' ? activeShelfBook.value as ReadingBookId : null
})
const recordBook = computed<RecordBookId | null>(() => getShelfBook(activeShelfBook.value)?.kind === 'record' ? activeShelfBook.value as RecordBookId : null)
let shelfChange = 0

const canvasRef = ref<HTMLCanvasElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const canvasKey = ref(0)
const ready = ref(false)
const error = ref(false)
const dragging = ref(false)
const canvasPointers = new Set<number>()
const settledInside = ref(false)
const actionsOpen = ref(false)
const actionsRef = ref<HTMLElement | null>(null)
const actionsButton = ref<HTMLButtonElement | null>(null)
const audioMounted = ref(false)
const audioControls = ref<{ playCat(kind: NestCatSound): boolean; stopMusic(): void }>()
const musicActive = ref(false)
const roomGrowth = shallowRef(parseRoomGrowth(safeStorage.get(ROOM_GROWTH_KEY)))
const growthStored = ref(true)
const toyUnavailable = ref(false)
const visitorOpen = ref(false)
const roomTimeMode = ref<RoomTimeMode>('auto')
const roomAmbience = ref<RoomAmbienceId>('home')
const roomAmbienceFavorites = shallowRef(parseRoomAmbienceFavorites(safeStorage.get(ROOM_AMBIENCE_FAVORITES_KEY)))
const roomAmbienceCombos = shallowRef(parseRoomAmbienceCombos(safeStorage.get(ROOM_AMBIENCE_COMBOS_KEY)))
const roomAmbienceComboNotice = ref('')
const roomAmbienceFavoriteNotice = ref('')
const ambienceRotation = shallowRef(createRoomAmbienceRotationState())
let actionsSession = 0
// Deleting a combo renumbers slots. Keep selection tied to the saved sequence.
const rotationPlans = computed(() => [
  ...(roomAmbienceFavorites.value.length > 1 ? [{ id: 'favorites', label: '全部收藏', order: roomAmbienceFavorites.value }] : []),
  ...roomAmbienceCombos.value.map(combo => ({ id: `combo:${combo.ids.join(',')}`, label: `组合 ${combo.slot + 1}`, order: combo.ids })),
])
type RotationPlan = typeof rotationPlans.value[number]
const rotationPlanId = ref(rotationPlans.value[0]?.id ?? 'favorites')
const rotationPlan = computed(() => rotationPlans.value.find(plan => plan.id === rotationPlanId.value))
const currentRoomAmbienceLabel = computed(() => ROOM_AMBIENCES.find(option => option.id === roomAmbience.value)?.label ?? '未知氛围')
const nextRotationAmbienceLabel = computed(() => {
  const next = nextRoomAmbience(rotationPlan.value?.order ?? [], roomAmbience.value, ambienceRotation.value.direction)
  return ROOM_AMBIENCES.find(option => option.id === next)?.label ?? '暂无可预览项目'
})
function resetRotationAfterEdit(): void {
  ambienceRotation.value = pauseRoomAmbienceRotation(ambienceRotation.value)
  if (!rotationPlan.value) rotationPlanId.value = rotationPlans.value[0]?.id ?? 'favorites'
}
const roomAmbienceSuggestion = shallowRef<ReturnType<typeof sampleRoomAmbienceSuggestion>>(null)
const roomAmbienceShareInput = ref('')
const roomAmbienceShareComposing = ref(false)
const roomAmbienceSharePreview = shallowRef<RoomAmbienceSharePreview | null>(null)
const roomAmbienceShareNotice = ref('')
const roomAmbienceShareInputId = `${useId()}-room-ambience-share`
const roomAmbienceShareStatusId = `${roomAmbienceShareInputId}-status`
const roomAmbienceShareHintId = `${roomAmbienceShareInputId}-hint`
const roomAmbienceShareExportId = `${roomAmbienceShareInputId}-export`
let roomAmbienceShareSession = 0
const roomAmbienceSuggestionOption = computed(() => ROOM_AMBIENCES.find(option => option.id === roomAmbienceSuggestion.value?.ambience))
const roomAmbienceOptions = computed(() => ROOM_AMBIENCES.map(({ id, label }) => ({
  id, label, favorite: isRoomAmbienceFavorite(roomAmbienceFavorites.value, id),
})))
const roomAmbienceFavoriteOptions = computed(() => roomAmbienceFavorites.value.map((id, index, favorites) => ({
  ...roomAmbienceOptions.value.find(option => option.id === id)!,
  canMoveEarlier: index > 0, canMoveLater: index < favorites.length - 1,
})))
const weatherLinked = ref(false)
const weatherPreview = createOfflineWeatherPreviewController()
const weatherPreviewMode = ref<OfflineWeatherPreviewMode>('auto')
const roomLightDetailEnabled = ref(false)
const acceptVisitorReaction = createVisitorReactionGate()
const state = ref<NestState>({
  phase: 'far', lightsOn: true, tvChannel: 2, hovered: null,
  mode: 'overview', spot: 'entry', feedback: null,
  bookOpen: false, journalSection: 'diary', curtainsOpen: true, gardenLightsOn: true, lying: false,
})
const busy = computed(() => state.value.phase === 'entering' || state.value.phase === 'leaving')
const inside = computed(() => settledInside.value)
const walking = computed(() => state.value.mode === 'walk')
const roomActionsEnabled = computed(() => inside.value && walking.value && state.value.phase !== 'leaving')
// A visit-local preference: touch visitors get discoverable targets without hover.
const hotspotsEnabled = ref(false)
const hotspotsAvailable = computed(() => ready.value && inside.value && !busy.value && !error.value
  && !state.value.bookOpen && !shelfSwitching.value && !atlasOpen.value && !atlasLoading.value && !stationOpen.value && !inputOverlayBlocked.value)
const visitorReactionAvailable = computed(() => ready.value && inside.value && !busy.value && !error.value && !state.value.bookOpen && !shelfSwitching.value && !atlasOpen.value && !atlasLoading.value && !stationOpen.value && !visitorPhotosOpen.value)
const catPresentationVisible = computed(() => visitorReactionAvailable.value && !inputOverlayBlocked.value && !visitorOpen.value)
watch(catPresentationVisible, visible => {
  if (!visible) {
    clearRoomFrame()
    scene?.clearCatPresentation?.()
  }
}, { flush: 'sync' })
// Keep sound across room camera moves, but never across privacy overlays or exit.
const audioPaused = computed(() => !ready.value || !inside.value || error.value || state.value.phase === 'leaving'
  || state.value.bookOpen || shelfSwitching.value || atlasOpen.value || atlasLoading.value || stationOpen.value || inputOverlayBlocked.value)
watch(audioPaused, paused => { if (paused) audioControls.value?.stopMusic() })
watch(actionsOpen, open => {
  actionsSession++
  routineNotice.value = ''
  if (open) updateRoomAmbienceSuggestion()
  else { clearRoomAmbienceShare(); clearLocalPanel(); roomAmbienceSuggestion.value = null }
}, { flush: 'sync' })
watch(roomAmbience, clearRoomAmbienceShare, { flush: 'sync' })
// The receipt belongs to this scene visit, not to the requesting panel session.
const catInteractionReceiptEligible = computed(() => visitorReactionAvailable.value
  && state.value.phase === 'inside' && !inputOverlayBlocked.value)
watch(catInteractionReceiptEligible, eligible => { if (!eligible) catInteractionReceipt.value = null }, { flush: 'sync' })
const hotspotsVisible = computed(() => hotspotsAvailable.value && hotspotsEnabled.value && !dragging.value && !actionsOpen.value)
const channelNames = ['电视已关闭', '暖色放映', '山间暮色']
const labels: Record<NestInteraction, string> = {
  tv: '电视', lamp: '落地灯', sofa: '坐在沙发上', cat: '摸摸猫', fire: '添一把火', yarn: '毛线球', wand: '逗猫棒', art: '换幅挂画',
  tea: '喝杯热茶', book: '翻开我们的书', curtain: '窗帘', door: '进屋', gardenLight: '庭院灯', chime: '轻碰风铃',
  bed: '躺在床上', swing: '荡秋千', feed: '喂猫咪', bench: '坐在长椅上', tree: '摇一摇树',
  birdbath: '小鸟饮水', plant: '给绿萝浇水',
}
const spots: Array<{ value: NestSpot; label: string }> = [
  { value: 'entry', label: '玄关' }, { value: 'sofa', label: '沙发' },
  { value: 'cat', label: '猫咪身边' }, { value: 'window', label: '窗边' },
  { value: 'fire', label: '壁炉旁' },
  { value: 'art', label: '挂画前' },
  { value: 'yarn', label: '毛线球旁' },
  { value: 'table', label: '茶几旁' },
  { value: 'bed', label: '床上' },
  { value: 'swing', label: '秋千上' },
  { value: 'bench', label: '长椅上' },
  { value: 'garden', label: '院子里' },
]
const joystickRef = ref<HTMLElement | null>(null)
const joystickX = ref(0)
const joystickY = ref(0)
let joystickPointerId: number | null = null
const JOYSTICK_RADIUS = 40
const touchPace = ref<TouchPace>('normal')
const touchFrames = shallowRef<TouchFrameSample | null>(null)
function setTouchPace(): void {
  stopMoving()
  touchPace.value = touchPace.value === 'normal' ? 'precise' : 'normal'
}
function sampleTouchFrames(): void {
  touchFrames.value = !document.hidden && ready.value && !inputOverlayBlocked.value && scene?.isRunning()
    ? validTouchFrameSample(scene.getPerformanceStats?.()) : null
}
const icons = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  reset: 'M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
  home: 'M12 3 2 12h3v9h6v-6h2v6h6v-9h3L12 3zm5 16h-2v-6H9v6H7v-8l5-4.5 5 4.5V19z',
  room: 'M4 3h16v18h-2v-2H6v2H4V3zm2 2v12h12V5H6zm8 6h2v2h-2v-2z',
  overview: 'm12 3 10 6-10 6L2 9l10-6zm-7.8 6 7.8 4.68L19.8 9 12 4.32 4.2 9zM2 13l10 6 10-6v2l-10 6-10-6v-2z',
  chevron: 'm7 10 5 5 5-5H7z',
  tv: 'M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2h4v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z',
  lamp: 'M9 2h6l5 12h-7v6h4v2H7v-2h4v-6H4L9 2zm1.33 2L7 12h10L13.67 4h-3.34z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.59 3.81 15.26 3 17 3c3.08 0 5.5 2.42 5.5 5.5 0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  fire: 'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04C16.51 16.85 14.36 19 11.71 19z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z',
  minus: 'M5 11h14v2H5v-2z',
  more: 'M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  tea: 'M18 3H4v12a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4v-1h1a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3h-1zm0 2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1V5zM6 5h10v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5zM2 21h20v2H2v-2z',
  book: 'M21 3H3a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h7a2 2 0 0 1 2 2 2 2 0 0 1 2-2h7a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1zM4 5h7v13H4V5zm16 13h-7V5h7v13z',
  curtain: 'M2 3h20v2h-1v16h-7l-2-7-2 7H3V5H2V3zm3 2v14h3.5L11 10V5H5zm8 0v5l2.5 9H19V5h-6z',
  art: 'M21 3H3v18h18V3zm-2 16H5V5h14v14zM6 17h12l-4-5-3 4-2-3-3 4zm3-7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  yarn: 'M12 2a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7V2zm0 4a5 5 0 1 0 5 5h-2a3 3 0 1 1-3-3V6zm1-4v8h8V8h-6V2h-2zm7 12v4a2 2 0 0 0 2 2v2a4 4 0 0 1-4-4v-4h2z',
  gardenLight: 'M9 21h6v-1H9v1zm3-20a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-3.26A7 7 0 0 0 12 1zm2.85 11.1-.85.6V16h-4v-3.3l-.85-.6A5 5 0 1 1 14.85 12.1z',
  chime: 'M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z',
  swing: 'M3 3h2v18H3V3zm16 0h2v18h-2V3zM5 6h14v2H5V6zm4 2h2v7a1 1 0 0 0 2 0V8h2v7a3 3 0 0 1-6 0V8zM6 17h12v2H6v-2z',
  bowl: 'M6 20h12c1.1 0 2-.9 2-2v-2H4v2c0 1.1.9 2 2 2zm12-11c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM4 7c-1.1 0-2 .9-2 2 0 1.1.9 2 2 2s2-.9 2-2-.9-2-2-2zm14 7H6c-1.1 0-2 .9-2 2v2h16v-2c0-1.1-.9-2-2-2z',
  bird: 'M21 10.5c0-3-2.5-5.5-5.5-5.5-1.2 0-2.3.4-3.2 1L4 2.5v3.1l4.6 3.1C8.2 9.7 8 10.8 8 12c0 4.4 3.6 8 8 8h3l2 2v-2.5c.9-1.1 1.5-2.5 1.5-4 0-1.6-.6-3-1.5-4.1V10.5zM17.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  water: 'M12 2c-4 5.3-7 9.1-7 12.5a7 7 0 0 0 14 0C19 11.1 16 7.3 12 2zm0 17a4.5 4.5 0 0 1-4.5-4.5c0-.6.1-1.2.3-1.8A4.5 4.5 0 0 1 12 8.5a4.5 4.5 0 0 1 4.2 4.2c.2.6.3 1.2.3 1.8A4.5 4.5 0 0 1 12 19z',
}

let scene: EnhancedNestSceneType | null = null
let observer: ResizeObserver | null = null
let disposed = false
let readyFrame = 0
const heldKeys = new Set<string>()

function joystickDown(event: PointerEvent): void {
  if (inputOverlayBlocked.value || joystickPointerId !== null || busy.value || !walking.value || event.button !== 0) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  try {
    target.setPointerCapture(event.pointerId)
  } catch {
    // setPointerCapture 在指针 ID 无活跃指针时抛 NotFoundError，静默处理
  }
  joystickPointerId = event.pointerId
  updateJoystick(event)
}

function updateJoystick(event: PointerEvent): void {
  if (joystickRef.value && joystickPointerId === event.pointerId) {
    const rect = joystickRef.value.getBoundingClientRect()
    const x = event.clientX - rect.left - rect.width / 2
    const y = event.clientY - rect.top - rect.height / 2
    const vector = sampleTouchVector(x, y, Math.min(JOYSTICK_RADIUS, (rect.width - 44) / 2), touchPace.value)
    joystickX.value = vector.x
    joystickY.value = vector.y
    scene?.setMovement(vector.forward, vector.sideways)
  }
}

function joystickMove(event: PointerEvent): void {
  if (joystickPointerId === event.pointerId) updateJoystick(event)
}

function joystickUp(event: PointerEvent): void {
  if (joystickPointerId === event.pointerId) {
    joystickPointerId = null
    joystickX.value = 0
    joystickY.value = 0
    scene?.stopMoving()
  }
}

function syncMovement(): void {
  let forward = Number(heldKeys.has('KeyW')) - Number(heldKeys.has('KeyS'))
  let sideways = Number(heldKeys.has('KeyD')) - Number(heldKeys.has('KeyA'))
  scene?.setMovement(Math.max(-1, Math.min(1, forward)), Math.max(-1, Math.min(1, sideways)))
}

function stopMoving(): void {
  heldKeys.clear()
  joystickPointerId = null
  joystickX.value = 0
  joystickY.value = 0
  scene?.stopMoving()
}

function releaseKeys(): void {
  heldKeys.clear()
  syncMovement()
}

function changeView(view: 'far' | 'overview' | 'walk'): void {
  if (inputOverlayBlocked.value) return
  actionsOpen.value = false
  latestObject.value = undefined
  stopMoving()
  if (view === 'far') scene?.leaveNest()
  else if (view === 'overview') scene?.inspectRoom()
  else scene?.enterNest()
}

function visit(event: Event): void {
  if (inputOverlayBlocked.value) return
  stopMoving()
  const spot = (event.target as HTMLSelectElement).value as NestSpot
  scene?.visit(spot)
}

function petCat(): void {
  if (inputOverlayBlocked.value) return
  stopMoving()
  if (walking.value && !state.value.lying) scene?.visit('cat')
  scene?.activate('cat')
}

function resetView(): void {
  if (inputOverlayBlocked.value) return
  actionsOpen.value = false
  stopMoving()
  scene?.resetView()
}

function openJournal(): void {
  if (inputOverlayBlocked.value || atlasOpen.value || stationOpen.value) return
  stopMoving()
  actionsOpen.value = false
  latestObject.value = undefined
  if (!inside.value) scene?.inspectRoom()
  if (!state.value.bookOpen) scene?.activate('book')
}

function closeJournal(): void {
  shelfChange++
  shelfSwitching.value = false
  if (state.value.bookOpen) {
    if (scene) scene.activate('book')
    else state.value.bookOpen = false
  }
  canvasRef.value?.focus({ preventScroll: true })
  void nextTick(() => {
    // A book switch can detach the modal's original trigger before it restores focus.
    if (!disposed && !state.value.bookOpen && document.activeElement === document.body) {
      document.querySelector<HTMLButtonElement>('[aria-label="打开书架"]')?.focus({ preventScroll: true })
    }
  })
}

async function switchShelfBook(id: ShelfBookId): Promise<void> {
  if (!getShelfBook(id) || id === activeShelfBook.value) return
  const change = ++shelfChange
  shelfSwitching.value = true
  // Release the old modal's focus and scroll locks before mounting the next book.
  await nextTick()
  if (disposed || change !== shelfChange || !state.value.bookOpen) return
  activeShelfBook.value = id
  scene?.selectShelfBook(id)
  shelfSwitching.value = false
}

function pauseInput(): void {
  stopMoving()
  cancelPointer()
}

function clearBoard(): void {
  visitorBoard.reset()
  localPanel.value = undefined
  greetingStatus.value = ''
}

function clearLocalPanel(clearActivity = true): void {
  panelToken++
  actionsSession++
  ambienceRotation.value = pauseRoomAmbienceRotation(ambienceRotation.value)
  routineNotice.value = ''
  roomAmbienceComboNotice.value = ''
  // A normal menu close keeps the live baseline so the very next minute can
  // trigger an alert. Closing the scene or hiding the page clears it separately.
  if (actionsOpen.value || !featureAvailable()) routineReminder.value = sampleRoutineReminder(routineReminder.value, undefined, false)
  catInteractionSessionToken = -1
  catInteractionSceneGeneration = -1
  catInteractionScene = null
  shopToggleHandler = () => {}
  if (localPanel.value === 'visitor-journey') {
    visitorJourneyOpen.value = false
    journeySessionToken++
    visitorJourney.value = Object.freeze({ ...visitorJourney.value, sessionToken: journeySessionToken })
  }
  visitorActivityOpen.value = false
  if (clearActivity) visitorActivityLog.clear()
  diaryLane13Open.value = false
  decorationPlannerOpen.value = false
  clearBoard()
  reminderHandler = () => {}
}

function clearRoomAmbienceShare(): void {
  roomAmbienceShareSession++
  roomAmbienceShareInput.value = ''
  roomAmbienceShareComposing.value = false
  roomAmbienceSharePreview.value = null
  roomAmbienceShareNotice.value = ''
}

function clearRoomFrame(): void {
  clearRoomAmbienceShare()
  actionsSession++
  catPresentation.value = null
  roomAmbienceSuggestion.value = null
  roomAmbienceComboNotice.value = ''
  ambienceRotation.value = pauseRoomAmbienceRotation(ambienceRotation.value)
  routineNotice.value = ''
  routineReminder.value = sampleRoutineReminder(routineReminder.value, undefined, false)
}

function pageHidden(): void {
  clearRoomAmbienceShare()
  touchFrames.value = null
  clearRoomFrame()
  scene?.clearCatPresentation?.()
  catInteractionReceipt.value = null
  actionsOpen.value = false
  clearLocalPanel()
  visitorJourney.value = createVisitorJourneyState(sceneGeneration, lastInteractionRevision, ++journeySessionToken)
}

function visibilityChanged(): void {
  if (document.hidden) {
    pauseInput()
    pageHidden()
    featureGeneration++
    featureLoading.value = false
    const resume = (photoOpen.value || visitorPhotosOpen.value || gameOpen.value) && resumeAfterPhoto
    photoOpen.value = false
    wallOpen.value = false
    visitorPhotosOpen.value = false
    gameOpen.value = false
    gameSessionToken++
    isCurrentGame = noActiveGame
    gameCompletionHandler = () => {}
    gameRecordResetHandler = () => {}
    resumeAfterPhoto = false
    // start() retains intent while hidden without scheduling frames.
    if (resume && ready.value) scene?.start()
    // Unmounting clears component-only text and photo URLs.
    visitorOpen.value = false
  }
}

function updateRoomAmbienceSuggestion(): void {
  const date = featureAvailable() ? scene?.getFrameDate?.() : undefined
  roomAmbienceSuggestion.value = date ? sampleRoomAmbienceSuggestion(date) : null
}

async function toggleActions(): Promise<void> {
  if (inputOverlayBlocked.value) return
  stopMoving()
  actionsOpen.value = !actionsOpen.value
  toyUnavailable.value = false
  if (actionsOpen.value) {
    // Only fetch and mount audio controls after the first explicit menu open.
    audioMounted.value = true
    await nextTick()
    actionsRef.value?.querySelector<HTMLButtonElement>('.actions-panel button:not(:disabled)')?.focus()
  }
}

function closeActions(event: Event): void {
  if (event.target instanceof Node && !actionsRef.value?.contains(event.target)) actionsOpen.value = false
}

function actionsKey(event: KeyboardEvent): void {
  if (!actionsOpen.value || event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    actionsOpen.value = false
    clearBoard()
    actionsButton.value?.focus()
    return
  }
  if (!shouldHandleActionMenuNavigation(event.key, event.target as HTMLElement | null, event.isComposing, event.keyCode)) return
  const buttons = [...(actionsRef.value?.querySelectorAll<HTMLButtonElement>('.actions-panel button:not(:disabled)') ?? [])]
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
  buttons[next]?.focus()
}

function performAction(kind: NestObjectId | 'book'): void {
  if (inputOverlayBlocked.value) return
  if (kind === 'yarn') { playToy('yarn'); return }
  stopMoving()
  actionsOpen.value = false
  if (walking.value) {
    const destination = { tea: 'table', book: 'table', curtain: 'window', art: 'art', cat: 'cat', fire: 'fire' } as const
    scene?.visit(destination[kind])
  }
  scene?.activate(kind)
  canvasRef.value?.focus({ preventScroll: true })
}

function sampleHotspots(): Array<{ kind: string; label: string; x: number; y: number }> {
  return scene?.getNestScene().getInteractionHotspots() ?? []
}

function activateHotspot(kind: string): void {
  if (!hotspotsVisible.value || !['cat', 'tea', 'lamp', 'curtain'].includes(kind)) return
  stopMoving()
  // Spatial targets are already in view; unlike the menu, don't move the camera.
  scene?.activate(kind as NestInteraction)
}

function updateRoomGrowth(next: RoomGrowthState): void {
  if (next === roomGrowth.value) return
  const previous = roomGrowth.value.selected
  roomGrowth.value = next
  growthStored.value = safeStorage.set(ROOM_GROWTH_KEY, serializeRoomGrowth(next))
  if (previous.length !== next.selected.length || previous.some((id, i) => id !== next.selected[i])) {
    scene?.setRoomGrowth(next.selected)
  }
}

function toggleGrowth(id: unknown): void {
  if (disposed || document.hidden || !actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value) return
  updateRoomGrowth(toggleRoomGrowthDecoration(roomGrowth.value, id))
}

function selectCatOutfit(value: 'none' | 'bow' | 'scarf'): void {
  if (!actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value) return
  catOutfit.value = value
  scene?.setCatOutfit(value)
}

function selectRoomFestival(value: 'none' | 'spring' | 'winter'): void {
  if (disposed || document.hidden || !actionsOpen.value || !featureAvailable() || !visitorReactionAvailable.value || inputOverlayBlocked.value) return
  roomFestivalSeasonal.value = false
  roomFestival.value = value
  scene?.setRoomFestival(value)
}

function greetFromGrowth(): void {
  if (disposed || document.hidden || !actionsOpen.value || localPanel.value !== 'growth'
    || !featureAvailable() || !visitorReactionAvailable.value || inputOverlayBlocked.value) return
  const care = catGrowth.value.care
  if (!care.includes('cat') || !(care.includes('wand') || care.includes('yarn') || catGrowth.value.memoryWon)) return
  scene?.reactToVisitor('affectionate')
}

function setSeasonalRoomFestivals(enabled: boolean): void {
  if (disposed || document.hidden || !actionsOpen.value || !featureAvailable() || !visitorReactionAvailable.value || inputOverlayBlocked.value) return
  roomFestivalSeasonal.value = enabled
  if (scene) scene.setSeasonalRoomFestivals(enabled)
  else if (enabled) roomFestival.value = 'none'
}

function selectFurniture(value: FurnitureLayoutId): void {
  if (!actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value || document.hidden) return
  furnitureLayout.value = value
  scene?.setFurnitureLayout(value)
}

function dismissBubble(id: VoiceBubbleId): void { voiceBubbles.value = dismissVoiceBubble(voiceBubbles.value, id) }
function advanceBubble(): void { voiceBubbles.value = advanceVoiceBubble(voiceBubbles.value) }
function clearLeaderboard(): void {
  if (actionsOpen.value && !inputOverlayBlocked.value && !document.hidden) leaderboard.value = clearVisitorLeaderboard(leaderboard.value)
}

async function loadJourneyPanel(panel: number): Promise<void> {
  if (!actionsOpen.value || localPanel.value !== 'visitor-journey' || panel !== panelToken || disposed || document.hidden) return
  const token = ++journeySessionToken, generation = sceneGeneration
  visitorJourney.value = Object.freeze({ ...visitorJourney.value, sessionToken: token })
  visitorJourneyOpen.value = true
  if (!visitorJourneyModule) visitorJourneyModule = await import('@/nest/visitor-journey')
  if (disposed || token !== journeySessionToken || generation !== sceneGeneration || document.hidden || !actionsOpen.value || localPanel.value !== 'visitor-journey' || panel !== panelToken) return
  if (!visitorJourneyComponentLoaded) {
    NestVisitorJourneyComponent.value = (await import('@/components/NestVisitorJourney.vue')).default
    visitorJourneyComponentLoaded = true
  }
  if (disposed || token !== journeySessionToken || generation !== sceneGeneration || document.hidden || !actionsOpen.value || localPanel.value !== 'visitor-journey' || panel !== panelToken) return
  visitorJourney.value = Object.freeze({ ...visitorJourney.value, sessionToken: token })
  visitorJourneyOpen.value = true
}

function toggleVisitorJourney(): void {
  if (!actionsOpen.value || !featureAvailable()) return
  if (localPanel.value === 'visitor-journey') clearLocalPanel()
  else toggleLocalPanel('visitor-journey')
}

function requestJourneyReaction(event: MouseEvent, mood: VisitorMood, token: number, targetGeneration: number): void {
  if (!visitorJourneyOpen.value || token !== journeySessionToken || targetGeneration !== sceneGeneration
    || !actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value || document.hidden
    || !visitorJourneyModule?.visitorJourneyRewards(visitorJourney.value).some(reward => reward.earned && reward.mood === mood)
    || !(event instanceof MouseEvent) || event.type !== 'click' || !event.isTrusted) return
  acceptVisitorReaction(performance.now(), () => scene?.reactToVisitor?.(mood) === true)
}

function playToy(kind: 'wand' | 'yarn'): void {
  if (!visitorReactionAvailable.value || inputOverlayBlocked.value || document.hidden) return
  stopMoving()
  if (scene?.playCatToy(kind)) {
    toyUnavailable.value = false
    actionsOpen.value = false
    clearBoard()
    canvasRef.value?.focus({ preventScroll: true })
  } else {
    toyUnavailable.value = true
  }
}

function recordInteraction(interaction: NestState['interaction'], recordCare: ReturnType<typeof catGrowthVisit.beginScene> = catGrowthVisit.beginScene()): void {
  if (disposed || document.hidden || !catInteractionReceiptEligible.value) catInteractionReceipt.value = null
  if (!interaction || !Number.isSafeInteger(interaction.revision) || interaction.revision <= lastInteractionRevision) return
  lastInteractionRevision = interaction.revision
  visitorJourney.value = reduceVisitorJourney(visitorJourney.value, {
    type: 'completion', sessionToken: journeySessionToken, sceneGeneration,
    revision: interaction.revision, kind: interaction.kind,
    eligible: !disposed && !error.value && state.value.phase === 'inside' && !state.value.bookOpen && !busy.value && !document.hidden && catInteractionReceiptEligible.value,
  })
  const eligibleVisitInteraction = !disposed && !error.value && state.value.phase === 'inside' && !state.value.bookOpen && !busy.value && !document.hidden
  if (!eligibleVisitInteraction) return
  if (!disposed && !error.value && (interaction.kind === 'cat' || interaction.kind === 'feed' || interaction.kind === 'wand' || interaction.kind === 'yarn')) scene?.noteCatPresentationInteraction?.(interaction.kind, interaction.revision)
  if (!disposed && !error.value && catInteractionReceiptEligible.value) {
    if (interaction.kind === 'cat') catInteractionReceipt.value = 'pet'
    else if (interaction.kind === 'wand' || interaction.kind === 'yarn') catInteractionReceipt.value = interaction.kind
  }
  if (interaction.kind === 'cat' || interaction.kind === 'feed') visitorActivityLog.record('care')
  else if (interaction.kind === 'wand' || interaction.kind === 'yarn') visitorActivityLog.record('play')
  else visitorActivityLog.record('explore')
  if (recordCare(interaction)) catGrowth.value = catGrowthVisit.getState()
  catCollection.value = recordCatCollectionInteraction(catCollection.value, interaction)
  toyUnavailable.value = false
  if (interaction.kind === 'cat' || interaction.kind === 'feed') voiceBubbles.value = pushVoiceBubble(voiceBubbles.value, interaction.kind)
  if (interaction.kind === 'wand' || interaction.kind === 'yarn') voiceBubbles.value = pushVoiceBubble(voiceBubbles.value, 'toy')
  updateRoomGrowth(recordRoomGrowthInteraction(roomGrowth.value, interaction.kind))
  recordAchievement({ type: 'interaction', object: interaction.kind })
  if (!audioPaused.value) {
    if (interaction.kind === 'cat' || interaction.kind === 'feed') audioControls.value?.playCat('meow')
    if (interaction.kind === 'wand' || interaction.kind === 'yarn') audioControls.value?.playCat('toy')
  }
  if (isCatAction(interaction.kind)) {
    catNotes.value = noteCatAction(catNotes.value, interaction.kind, new Date().getTime())
    catStored.value = safeStorage.set(CAT_NOTES_KEY, JSON.stringify(catNotes.value))
  }
  const object = getNestObject(interaction.kind)
  if (!object) return
  latestObject.value = object
  if (!discoveredObjects.value.includes(object.id)) {
    discoveredObjects.value = [...discoveredObjects.value, object.id]
    discoveriesStored.value = safeStorage.set(OBJECT_DISCOVERIES_KEY, JSON.stringify(discoveredObjects.value))
  }
}

function recordAchievement(event: unknown): void {
  const next = applyVisitorAchievementEvent(achievements.value, event)
  if (next === achievements.value) return
  achievements.value = next
  achievementsStored.value = safeStorage.set(VISITOR_ACHIEVEMENTS_KEY, serializeVisitorAchievements(next))
}

function resetAchievements(): void {
  if (!actionsOpen.value || inputOverlayBlocked.value || document.hidden) return
  achievements.value = createVisitorAchievementState()
  achievementsStored.value = safeStorage.set(VISITOR_ACHIEVEMENTS_KEY, serializeVisitorAchievements(achievements.value))
}

function recordReplayKeepsake(
  boardId: unknown,
  report: (result: ReturnType<VisitorActivityLog['recordReplayKeepsake']>) => void,
  expectedToken = gameSessionToken,
): void {
  if (expectedToken !== gameSessionToken || !gameOpen.value || disposed || !ready.value || error.value || document.hidden || !isVisitorActivityReplayBoardId(boardId)) {
    report('invalid')
    return
  }
  report(visitorActivityLog.recordReplayKeepsake(boardId))
}

function completeGame(game: unknown, moves?: unknown, expectedToken = gameSessionToken): void {
  if (expectedToken !== gameSessionToken || !gameOpen.value || disposed || !ready.value || error.value || document.hidden || !gameRecordModule) return
  if (gameRecordModule?.isMemoryChallengeScore(game, moves)) {
    challengeBestMoves.value = challengeBestMoves.value === null ? moves : Math.min(challengeBestMoves.value, moves)
    return
  }
  if (!gameRecordModule || !gameRecordModule.isMemoryWinScore(game, moves)) return
  if (catGrowthVisit.recordMemoryWin(game)) catGrowth.value = catGrowthVisit.getState()
  recordAchievement({ type: 'game-won', game: 'memory' })
  leaderboard.value = recordVisitorLeaderboardScore(leaderboard.value, { challenge: 'memory', moves })
  const next = gameRecordModule.recordGameWin(gameRecord.value, game, moves)
  if (next !== gameRecord.value) {
    gameRecord.value = next
    gameRecordStored.value = safeStorage.set(gameRecordModule.GAME_RECORD_KEY, gameRecordModule.serializeGameRecord(next))
  }
}

function toggleDiary(): void {
  diaryDate.value = new Date()
  diaryOpen.value = !diaryOpen.value
}

function toggleDiaryLane13(): void {
  if (!actionsOpen.value || !featureAvailable()) return
  if (diaryLane13Open.value) {
    clearLocalPanel()
    return
  }
  clearLocalPanel()
  diaryLane13Date.value = new Date()
  diaryLane13Open.value = true
}

function toggleVisitorActivity(): void {
  if (!actionsOpen.value || !featureAvailable()) return
  if (visitorActivityOpen.value) {
    clearLocalPanel()
    return
  }
  clearLocalPanel(false)
  visitorActivityOpen.value = true
}

function toggleDecorationPlanner(): void {
  if (!actionsOpen.value || !featureAvailable()) return
  if (decorationPlannerOpen.value) {
    clearLocalPanel()
    return
  }
  clearLocalPanel()
  decorationPlannerOpen.value = true
}

function toggleDecoration(id: unknown): void {
  if (!actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value || document.hidden) return
  updateRoomGrowth(toggleRoomGrowthDecoration(roomGrowth.value, id))
}

function setWeatherPreview(mode: OfflineWeatherPreviewMode): void {
  if (!actionsOpen.value || !featureAvailable() || !scene) return
  if (mode === weatherPreview.getMode()) return
  scene.setRoomWeatherPreview(mode)
  weatherPreview.setMode(mode)
  weatherPreviewMode.value = weatherPreview.getMode()
}

function featureAvailable(): boolean {
  return !disposed && ready.value && inside.value && !busy.value && !error.value && !document.hidden
    && !state.value.bookOpen && !shelfSwitching.value && !stationOpen.value && !atlasOpen.value && !atlasLoading.value
    && !inputOverlayBlocked.value
}

async function openFeature(kind: 'photo' | 'photos' | 'wall' | 'game'): Promise<void> {
  if (!featureAvailable()) return
  const generation = ++featureGeneration
  featureLoading.value = true
  featureError.value = ''
  stopMoving()
  cancelPointer()
  try {
    if (kind === 'photo' && !NestPhotoMode.value) NestPhotoMode.value = (await import('@/components/NestPhotoMode.vue')).default
    if (kind === 'photos' && !NestVisitorPhotos.value) NestVisitorPhotos.value = (await import('@/components/NestVisitorPhotos.vue')).default
    if (kind === 'wall' && !NestVisitorWall.value) NestVisitorWall.value = (await import('@/components/NestVisitorWall.vue')).default
    if (kind === 'game') {
      if (!gameRecordModule) {
        const loaded = await import('@/nest/game-record')
        if (disposed || generation !== featureGeneration) return
        gameRecordModule = loaded
        gameRecord.value = loaded.parseGameRecord(safeStorage.get(loaded.GAME_RECORD_KEY))
      }
      if (!NestCatGames.value) NestCatGames.value = (await import('@/components/NestCatGames.vue')).default
    }
    if (generation !== featureGeneration) return
    featureLoading.value = false
    if (!featureAvailable()) return
    actionsOpen.value = false
    latestObject.value = undefined
    photoOpen.value = false
    visitorPhotosOpen.value = false
    wallOpen.value = false
    gameOpen.value = false
    if (kind === 'photo' || kind === 'photos' || kind === 'game') {
      resumeAfterPhoto = scene?.isRunning() ?? false
      scene?.stop()
      photoOpen.value = kind === 'photo'
      visitorPhotosOpen.value = kind === 'photos'
      gameOpen.value = kind === 'game'
      if (kind === 'game') {
        const token = ++gameSessionToken
        const gameScene = scene
        const current = () => scene === gameScene && token === gameSessionToken && gameOpen.value
          && !disposed && ready.value && !error.value && !document.hidden
        isCurrentGame = current
        gameCompletionHandler = (game, moves) => {
          if (current()) completeGame(game, moves, token)
        }
        gameReplayKeepsakeHandler = (boardId, report) => {
          if (!current()) { report('invalid'); return }
          recordReplayKeepsake(boardId, report, token)
        }
        gameRecordResetHandler = () => {
          if (!gameRecordModule || !current()) return
          gameRecord.value = gameRecordModule.clearGameRecord(gameRecord.value)
          gameRecordStored.value = safeStorage.set(gameRecordModule.GAME_RECORD_KEY, gameRecordModule.serializeGameRecord(gameRecord.value))
        }
      }
    } else wallOpen.value = true
  } catch {
    if (generation === featureGeneration) featureError.value = '暂时无法打开，请重试。'
  } finally {
    if (generation === featureGeneration) featureLoading.value = false
  }
}

async function closeFeature(): Promise<void> {
  const resume = (photoOpen.value || visitorPhotosOpen.value || gameOpen.value) && resumeAfterPhoto
  const previousScene = scene
  const generation = featureGeneration
  gameSessionToken++
  isCurrentGame = noActiveGame
  gameCompletionHandler = () => {}
  gameReplayKeepsakeHandler = (_boardId, report) => report('invalid')
  gameRecordResetHandler = () => {}
  photoOpen.value = false
  visitorPhotosOpen.value = false
  wallOpen.value = false
  gameOpen.value = false
  resumeAfterPhoto = false
  await nextTick()
  if (disposed || generation !== featureGeneration || previousScene !== scene) return
  // Retain the running intent even if the page hides before modal teardown.
  if (resume && ready.value && !error.value) scene?.start()
  if (!state.value.bookOpen && !atlasOpen.value && !stationOpen.value && !inputOverlayBlocked.value) actionsButton.value?.focus({ preventScroll: true })
}

function captureScenePhoto(source: 'photo' | 'photos'): Promise<Blob> {
  const allowed = source === 'photo' ? photoOpen.value : visitorPhotosOpen.value
  if (disposed || !allowed || !ready.value || error.value || !scene || document.hidden || state.value.bookOpen) {
    return Promise.reject(new Error('照片暂时无法拍摄，请重新打开拍照模式。'))
  }
  const generation = featureGeneration
  const previousScene = scene
  // capturePhoto synchronously renders and copies WebGL pixels before returning
  // its encoding promise; do not defer this call behind a microtask/await.
  const pending = scene.capturePhoto()
  return pending.then(photo => {
    const stillOpen = source === 'photo' ? photoOpen.value : visitorPhotosOpen.value
    if (generation === featureGeneration && previousScene === scene && !disposed && stillOpen && !document.hidden && photo.size > 0) {
      visitorActivityLog.record('keepsake')
      recordAchievement({ type: 'photo-captured' })
    }
    return photo
  })
}

function capturePhoto(): Promise<Blob> { return captureScenePhoto('photo') }
function captureVisitorPhoto(): Promise<Blob> { return captureScenePhoto('photos') }

function greetVisitor(mood: VisitorMood): VisitorReactionResult {
  if (!isVisitorGreetingMood(mood) || !actionsOpen.value || localPanel.value !== 'greetings'
    || !featureAvailable() || !visitorReactionAvailable.value || document.hidden || !scene) {
    greetingStatus.value = '现在暂时无法回应这张问候卡。'
    return 'unavailable'
  }
  const result = acceptVisitorReaction(performance.now(), () => scene?.reactToVisitor?.(mood) === true)
  greetingStatus.value = result === 'accepted' ? '麦麦在当前页面回应了你的问候。'
    : result === 'cooldown' ? '麦麦刚刚回应过，稍等一会儿再试试。' : '现在暂时无法回应这张问候卡。'
  return result
}

function reactFromWall(mood: VisitorMood): VisitorReactionResult {
  if (!wallOpen.value || disposed || !ready.value || error.value || busy.value || !inside.value || photoOpen.value
    || state.value.bookOpen || shelfSwitching.value || stationOpen.value || atlasOpen.value || atlasLoading.value || document.hidden) return 'unavailable'
  return acceptVisitorReaction(performance.now(), () => scene?.reactToVisitor?.(mood) === true)
}

function openVisitorNote(): void {
  if (disposed || !ready.value || !inside.value || busy.value || state.value.bookOpen || shelfSwitching.value || stationOpen.value || inputOverlayBlocked.value || atlasOpen.value || atlasLoading.value) return
  actionsOpen.value = false
  latestObject.value = undefined
  stopMoving()
  cancelPointer()
  // Keep rendering alive so the chosen reaction can be seen behind the dialog.
  visitorOpen.value = true
}

async function closeVisitorNote(): Promise<void> {
  if (!visitorOpen.value) return
  visitorOpen.value = false
  await nextTick()
  if (disposed || state.value.bookOpen || atlasOpen.value || stationOpen.value || inputOverlayBlocked.value) return
  actionsButton.value?.focus({ preventScroll: true })
}

function reactToVisitor(mood: VisitorMood): VisitorReactionResult {
  // Only the fixed mood leaves this UI. Never pass preview text to the scene.
  if (disposed || !visitorOpen.value || !ready.value || error.value || busy.value || !inside.value || state.value.bookOpen || shelfSwitching.value || stationOpen.value || atlasOpen.value || atlasLoading.value || document.hidden) return 'unavailable'
  return acceptVisitorReaction(performance.now(), () => scene?.reactToVisitor?.(mood) === true)
}

function toggleWeatherLink(): void {
  if (!actionsOpen.value || !ready.value || !inside.value || busy.value || error.value || document.hidden || state.value.bookOpen || inputOverlayBlocked.value || !scene || roomTimeMode.value !== 'auto') return
  weatherLinked.value = !weatherLinked.value
  scene.setRoomWeatherLink(weatherLinked.value)
}

function toggleRoomLightDetail(): void {
  if (!actionsOpen.value || !visitorReactionAvailable.value || inputOverlayBlocked.value || document.hidden || !scene) return
  roomLightDetailEnabled.value = !roomLightDetailEnabled.value
  scene.setRoomLightDetail(roomLightDetailEnabled.value)
}

type ReminderEventHandler = (
  event: MouseEvent,
  action: RoutineReminderAction,
  sample: RoutineReminderState,
) => void

let reminderHandler: ReminderEventHandler = () => {}

function createReminderHandler(
  token: number,
  owner: EnhancedNestSceneType | null,
  generation: number,
): ReminderEventHandler {
  return (event, action, sample) => {
    if (!owner || disposed || scene !== owner || generation !== sceneGeneration || token !== panelToken
      || localPanel.value !== 'status' || !acceptsActionClick(event) || event.type !== 'click' || sample !== routineReminder.value
      || !sample.slot || owner.getCatPresentation?.()?.available !== true) return
    const date = owner.getFrameDate?.()
    if (sampleRoutineReminder(sample, date, true) !== sample) return
    // Consume the current window silently, even when a longer lead includes it.
    routineReminder.value = sampleRoutineReminder(changeRoutineReminder(sample, action), date, true)
    routineNotice.value = ''
  }
}

function sampleCatStatusSnapshot(next: NestState = state.value): void {
  const currentScene = scene
  const presentation = currentScene?.getCatPresentation?.()
  const routineDate = presentation?.available && featureAvailable() ? currentScene?.getFrameDate?.() : undefined
  // Opening the panel can precede the first visible minute callback. Seed it silently.
  if (!routineReminder.value.slot) routineReminder.value = sampleRoutineReminder(routineReminder.value, routineDate, !!routineDate)
  catStatus.value = sampleCatStatus({
    available: !!currentScene && !disposed && !error.value && next.phase === 'inside' && !next.bookOpen,
    behavior: currentScene?.getCatBehavior?.(),
    mood: currentScene?.getCatMood?.(),
    // Clearing the presentation retains the previous routine until the next frame.
    routine: presentation?.available ? presentation.routine : undefined,
    routineDate,
    seasonalTitle: next.catSeasonalActivity?.title,
    care: catGrowth.value.care,
  })
}

function toggleLocalPanel(panel: NonNullable<typeof localPanel.value>): void {
  if (!actionsOpen.value || !featureAvailable()) return
  if (localPanel.value === panel) clearLocalPanel()
  else {
    clearLocalPanel()
    const token = panelToken
    localPanel.value = panel
    reminderHandler = panel === 'status'
      ? createReminderHandler(token, scene, sceneGeneration)
      : () => {}
    if (panel === 'visitor-journey') { visitorJourneyOpen.value = true; void loadJourneyPanel(token) }
    if (panel === 'cat-interactions') {
      catInteractionSessionToken = token
      catInteractionSceneGeneration = sceneGeneration
      catInteractionScene = scene
    }
    if (panel === 'shop') shopToggleHandler = id => {
      if (panelToken === token && localPanel.value === 'shop') toggleGrowth(id)
    }
    if (panel === 'status') sampleCatStatusSnapshot()
  }
}

function performCatInteraction(event: MouseEvent, action: unknown, sessionToken: number, eventGeneration: number): void {
  const expectedScene = catInteractionScene
  const expectedGeneration = catInteractionSceneGeneration
  if (!(event instanceof MouseEvent) || event.type !== 'click' || !event.isTrusted
    || (action !== 'pet' && action !== 'wand' && action !== 'yarn')
    || sessionToken !== catInteractionSessionToken || sessionToken !== panelToken
    || eventGeneration !== catInteractionSceneGeneration || expectedGeneration !== sceneGeneration || !expectedScene || expectedScene !== catInteractionScene || expectedScene !== scene
    || !actionsOpen.value || localPanel.value !== 'cat-interactions' || !featureAvailable()
    || !visitorReactionAvailable.value || document.hidden) return

  // A card only requests an existing scene action. It never records completion;
  // recordInteraction remains bound to a genuine current scene revision.
  actionsOpen.value = false
  clearLocalPanel()
  if (action === 'pet') petCat()
  else playToy(action)
}

function resetCatCollection(): void {
  if (actionsOpen.value && localPanel.value === 'collection' && featureAvailable()) catCollection.value = createCatCollectionState()
}

function acceptsActionClick(event: MouseEvent): boolean {
  return actionsOpen.value && featureAvailable() && event instanceof MouseEvent && event.isTrusted
}

function rotationFrame(date?: Date) {
  // An empty order invalidates a missing plan instead of starting a different one.
  return { date, favorites: roomAmbienceFavorites.value, order: rotationPlan.value?.order ?? [],
    current: roomAmbience.value, available: featureAvailable() }
}

function rotationHandler(choice?: RotationChoice | RotationPlan) {
  const session = actionsSession, owner = scene, generation = sceneGeneration
  // Rebuilding the catalog on a favorite or combo edit retires all old controls.
  const rotation = ambienceRotation.value, plan = rotationPlan.value
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => {
    if (!owner || owner !== scene || generation !== sceneGeneration || session !== actionsSession
      || rotation !== ambienceRotation.value || !plan || plan !== rotationPlan.value
      || !acceptsActionClick(event) || event.type !== 'click' || event.isComposing || event.keyCode === 229
      || owner.getCatPresentation?.()?.available !== true) return
    if (typeof choice === 'object') {
      if (choice === plan || !rotationPlans.value.includes(choice)) return
      actionsSession++
      rotationPlanId.value = choice.id
      ambienceRotation.value = pauseRoomAmbienceRotation(rotation)
    } else if (choice !== undefined) ambienceRotation.value = changeRotationChoice(rotation, choice)
    else ambienceRotation.value = rotation.paused
      ? resumeRoomAmbienceRotation(rotationFrame(owner.getFrameDate?.()), rotation)
      : pauseRoomAmbienceRotation(rotation)
  }
}

function sampleRoomFrame(owner: EnhancedNestSceneType, date: Date | undefined): void {
  const previous = routineReminder.value
  const next = sampleRoutineReminder(previous, date, !!date)
  routineReminder.value = next
  // Only the first frame in a lead window announces it. Quiet hours and
  // recovery baselines are represented by the pure model, not a UI timer.
  const notice = routineReminderText(previous, next)
  if (notice) {
    routineReminderHistory.value = recordRoutineReminder(routineReminderHistory.value, previous, date)
    if (!actionsOpen.value) routineNotice.value = notice
  } else if (!next.slot || previous.slotKey !== next.slotKey || previous.notifiedKey !== next.notifiedKey) routineNotice.value = ''
  if (ambienceRotation.value.paused) return
  const step = sampleRoomAmbienceRotation(ambienceRotation.value, rotationFrame(date))
  // A successful setter can publish another state in the same call stack.
  ambienceRotation.value = step.state
  if (step.candidate && owner.setRoomAmbience(step.candidate) && scene === owner
    && ambienceRotation.value === step.state && featureAvailable()) roomAmbience.value = step.candidate
}

function changeRoomAmbience(value: RoomAmbienceId, event: MouseEvent): void {
  if (!acceptsActionClick(event) || !scene || !ROOM_AMBIENCES.some(item => item.id === value)) return
  if (scene.setRoomAmbience(value)) {
    ambienceRotation.value = pauseRoomAmbienceRotation(ambienceRotation.value)
    roomAmbience.value = value
  }
}

function toggleRoomAmbienceFavorite(value: unknown, event: MouseEvent): void {
  if (!acceptsActionClick(event)) return
  const next = toggleFavorite(roomAmbienceFavorites.value, value)
  if (!next) return
  roomAmbienceFavorites.value = next
  resetRotationAfterEdit()
  roomAmbienceFavoriteNotice.value = safeStorage.set(ROOM_AMBIENCE_FAVORITES_KEY, serializeRoomAmbienceFavorites(next))
    ? '' : '浏览器未能保存；收藏仍暂存在本次页面。'
}

function applyFavoriteAmbience(id: RoomAmbienceId, event: MouseEvent): void {
  if (roomAmbienceFavorites.value.includes(id)) changeRoomAmbience(id, event)
}

const ROOM_AMBIENCE_SHARE_MAX_LENGTH = 48
type RoomAmbienceSharePreview = Readonly<
  | { status: 'malformed' | 'version-mismatch' | 'unknown-ambience' }
  | { status: 'current'; ambienceId: RoomAmbienceId; currentId: RoomAmbienceId }
  | { status: 'conflict'; ambienceId: RoomAmbienceId; currentId: RoomAmbienceId }
>
function createRoomAmbienceShareCode(value: unknown): string | null {
  const id = ROOM_AMBIENCES.find(option => option.id === value)?.id
  return id ? `nest-ambience:1:${id}` : null
}
function previewRoomAmbienceShare(value: unknown, current: RoomAmbienceId): RoomAmbienceSharePreview {
  if (typeof value !== 'string' || value.length > ROOM_AMBIENCE_SHARE_MAX_LENGTH) return Object.freeze({ status: 'malformed' })
  const match = /^nest-ambience:([0-9]{1,8}):([a-z][a-z0-9-]{0,31})$/.exec(value.trim())
  if (!match) return Object.freeze({ status: 'malformed' })
  if (match[1] !== '1') return Object.freeze({ status: 'version-mismatch' })
  const ambienceId = match[2]
  if (!ROOM_AMBIENCES.some(option => option.id === ambienceId)) return Object.freeze({ status: 'unknown-ambience' })
  return Object.freeze({ status: ambienceId === current ? 'current' : 'conflict', ambienceId: ambienceId as RoomAmbienceId, currentId: current })
}
function roomAmbienceShareCommitId(preview: RoomAmbienceSharePreview | null, current: RoomAmbienceId): RoomAmbienceId | null {
  return preview?.status === 'conflict' && preview.currentId === current && preview.ambienceId !== current
    && ROOM_AMBIENCES.some(option => option.id === preview.ambienceId) ? preview.ambienceId : null
}
const currentRoomAmbienceShareCode = computed(() => createRoomAmbienceShareCode(roomAmbience.value))

function editRoomAmbienceShare(event: Event): void {
  const target = event.target as HTMLInputElement | null
  if (!target || typeof target.value !== 'string' || !actionsOpen.value || !featureAvailable()) return
  roomAmbienceShareSession++
  roomAmbienceShareInput.value = target.value.slice(0, ROOM_AMBIENCE_SHARE_MAX_LENGTH + 1)
  roomAmbienceSharePreview.value = null
  roomAmbienceShareNotice.value = ''
}

function composeRoomAmbienceShare(active: boolean): void {
  roomAmbienceShareSession++
  roomAmbienceShareComposing.value = active
  roomAmbienceSharePreview.value = null
  roomAmbienceShareNotice.value = ''
}

function roomAmbienceShareHandler(apply = false) {
  const session = actionsSession, shareSession = roomAmbienceShareSession, owner = scene, generation = sceneGeneration
  const input = roomAmbienceShareInput.value, preview = roomAmbienceSharePreview.value
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }): void => {
    if (!owner || owner !== scene || generation !== sceneGeneration || session !== actionsSession || shareSession !== roomAmbienceShareSession
      || input !== roomAmbienceShareInput.value || preview !== roomAmbienceSharePreview.value || roomAmbienceShareComposing.value
      || !acceptsActionClick(event) || event.type !== 'click' || event.isComposing || event.keyCode === 229
      || owner.getCatPresentation?.()?.available !== true) return
    if (!apply) {
      if (!input) return
      roomAmbienceSharePreview.value = previewRoomAmbienceShare(input, roomAmbience.value)
      roomAmbienceShareNotice.value = ''
      return
    }
    const candidate = roomAmbienceShareCommitId(preview, roomAmbience.value)
    if (!candidate) return
    clearRoomAmbienceShare()
    changeRoomAmbience(candidate, event)
    if (scene === owner && generation === sceneGeneration && session === actionsSession && featureAvailable()) {
      roomAmbienceShareNotice.value = roomAmbience.value === candidate ? '已应用分享的固定光影预设。' : '场景暂未接受该预设，当前灯光未变。'
    }
  }
}

const roomAmbienceShareMessage = computed(() => {
  const preview = roomAmbienceSharePreview.value
  if (!preview) return ''
  const label = (id: RoomAmbienceId) => ROOM_AMBIENCES.find(option => option.id === id)!.label
  switch (preview.status) {
    case 'malformed': return '分享码格式无效；只接受固定预设 ID，不接受额外字段或场景数据。'
    case 'version-mismatch': return '分享码版本不兼容，未更改当前灯光。'
    case 'unknown-ambience': return '分享码中的预设不在固定目录内，未更改当前灯光。'
    case 'current': return `分享的「${label(preview.ambienceId)}」与当前相同，无需应用。`
    case 'conflict': return `预演：当前「${label(preview.currentId)}」→「${label(preview.ambienceId)}」。尚未应用；确认后仅尝试改变现有室内灯光。`
  }
})

function favoriteOrderHandler(id: RoomAmbienceId, offset: -1 | 1) {
  const favorites = roomAmbienceFavorites.value, session = actionsSession, owner = scene, generation = sceneGeneration
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => {
    if (!owner || favorites !== roomAmbienceFavorites.value || session !== actionsSession || owner !== scene || generation !== sceneGeneration
      || !visitorReactionAvailable.value || !acceptsActionClick(event) || event.type !== 'click' || event.isComposing || event.keyCode === 229) return
    const index = favorites.indexOf(id), target = index + offset
    if (index < 0 || target < 0 || target >= favorites.length) return
    const next = [...favorites]
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    roomAmbienceFavorites.value = Object.freeze(next)
    resetRotationAfterEdit()
    roomAmbienceFavoriteNotice.value = safeStorage.set(ROOM_AMBIENCE_FAVORITES_KEY, serializeRoomAmbienceFavorites(next))
      ? '' : '浏览器未能保存；收藏仍暂存在本次页面。'
  }
}

function ambienceComboHandler(slot?: number) {
  const session = actionsSession, owner = scene, generation = sceneGeneration
  const combos = roomAmbienceCombos.value, favorites = roomAmbienceFavorites.value
  const selectedPlan = rotationPlanId.value
  return (event: MouseEvent & { isComposing?: boolean; keyCode?: number }) => {
    if (!owner || owner !== scene || generation !== sceneGeneration || session !== actionsSession
      || combos !== roomAmbienceCombos.value || favorites !== roomAmbienceFavorites.value || selectedPlan !== rotationPlanId.value
      || !acceptsActionClick(event) || event.type !== 'click' || event.isComposing || event.keyCode === 229) return
    if (slot === undefined && favorites.length < 2) return
    const next = slot === undefined ? saveRoomAmbienceCombo(combos, favorites) : removeRoomAmbienceCombo(combos, slot)
    if (!next || next === combos) {
      roomAmbienceComboNotice.value = next ? '当前顺序已收藏。' : '组合已满，请先移除一组。'
      return
    }
    roomAmbienceCombos.value = next
    resetRotationAfterEdit()
    roomAmbienceComboNotice.value = safeStorage.set(ROOM_AMBIENCE_COMBOS_KEY, serializeRoomAmbienceCombos(next))
      ? (slot === undefined ? '已保存当前光影组合。' : '已移除光影组合。')
      : '浏览器未能保存；组合仍暂存在本次页面。'
  }
}

function changeSuggestedRoomAmbience(event: MouseEvent): void {
  const suggestion = roomAmbienceSuggestion.value
  if (suggestion && suggestion.ambience !== roomAmbience.value) changeRoomAmbience(suggestion.ambience, event)
}

function changeRoomTime(mode: RoomTimeMode): void {
  if (disposed || !ready.value || busy.value || state.value.bookOpen || inputOverlayBlocked.value || atlasOpen.value || stationOpen.value) return
  stopMoving()
  scene?.setRoomTimeMode?.(mode)
  roomTimeMode.value = mode
}

function openStation(): void {
  if (inputOverlayBlocked.value || busy.value || state.value.bookOpen || atlasLoading.value || atlasOpen.value || stationOpen.value || (!ready.value && !error.value)) return
  actionsOpen.value = false
  stopMoving()
  resumeAfterStation = scene?.isRunning() ?? false
  scene?.stop()
  stationOpen.value = true
}

async function closeStation(): Promise<void> {
  if (!stationOpen.value) return
  stationOpen.value = false
  await nextTick()
  if (disposed) return
  if (resumeAfterStation && ready.value) scene?.start()
  resumeAfterStation = false
  if (!inputOverlayBlocked.value && !atlasOpen.value && !state.value.bookOpen) stationTrigger.value?.focus({ preventScroll: true })
}

async function openAtlas(id?: NestObjectId): Promise<void> {
  if (!ready.value || busy.value || state.value.bookOpen || stationOpen.value || inputOverlayBlocked.value || atlasOpen.value || atlasLoading.value) return
  stopMoving()
  atlasLoading.value = true
  atlasLoadError.value = false
  try {
    if (!NestObjectAtlas.value) NestObjectAtlas.value = (await import('@/components/NestObjectAtlas.vue')).default
  } catch {
    atlasLoadError.value = true
    return
  } finally { atlasLoading.value = false }
  if (disposed || !ready.value || busy.value || state.value.bookOpen || stationOpen.value || inputOverlayBlocked.value) return
  actionsOpen.value = false
  atlasInitialId.value = id
  resumeAfterAtlas = scene?.isRunning() ?? false
  scene?.stop()
  atlasOpen.value = true
}

async function closeAtlas(): Promise<void> {
  atlasOpen.value = false
  await nextTick()
  if (disposed) return
  if (resumeAfterAtlas && ready.value) scene?.start()
  resumeAfterAtlas = false
}

async function visitAtlasObject(id: NestObjectId): Promise<void> {
  await closeAtlas()
  if (disposed || !ready.value || !scene) return
  const destination = { tea: 'table', curtain: 'window', art: 'art', yarn: 'yarn', cat: 'cat', fire: 'fire' } as const
  stopMoving()
  scene.visit(destination[id])
  scene.activate(id, true)
  canvasRef.value?.focus({ preventScroll: true })
}

function resize(): void {
  const el = stageRef.value
  if (el) scene?.resize(el.clientWidth, el.clientHeight)
}

function invalidateFeatures(): void {
  featureGeneration++
  gameSessionToken++
  isCurrentGame = noActiveGame
  gameCompletionHandler = () => {}
  gameReplayKeepsakeHandler = (_boardId, report) => report('invalid')
  gameRecordResetHandler = () => {}
  featureLoading.value = false
  photoOpen.value = false
  visitorPhotosOpen.value = false
  wallOpen.value = false
  gameOpen.value = false
  resumeAfterPhoto = false
}

async function initialize(): Promise<void> {
  clearRoomFrame()
  catInteractionReceipt.value = null
  const generation = ++sceneGeneration
  visitorJourneyOpen.value = false
  journeySessionToken++
  visitorJourney.value = createVisitorJourneyState(generation, 0, journeySessionToken)
  if (readyFrame) cancelAnimationFrame(readyFrame)
  clearBoard()
  actionsOpen.value = false
  invalidateFeatures()
  visitorOpen.value = false
  stopMoving()
  lastInteractionRevision = 0
  latestObject.value = undefined
  ready.value = false
  error.value = false
  canvasPointers.clear()
  dragging.value = false
  settledInside.value = false
  scene?.dispose()
  scene = null
  canvasKey.value += 1
  await nextTick()
  try {
    // Defer the model and scene implementation until the canvas is ready.
    const [catModule, enhancedModule] = await Promise.all([
      import('@/nest/build-cat'),
      import('@/nest/enhanced-scene'),
    ])
    if (disposed || generation !== sceneGeneration || !canvasRef.value) return
    const recordCare = catGrowthVisit.beginScene()
    const desiredRoomMode = roomTimeMode.value
    const desiredAmbience = roomAmbience.value
    const desiredFestival = roomFestival.value
    const desiredSeasonal = roomFestivalSeasonal.value
    const desiredRoomLightDetail = roomLightDetailEnabled.value
    const desiredWeatherPreview = weatherPreviewMode.value
    let owner: EnhancedNestSceneType | null = null
    owner = new enhancedModule.EnhancedNestScene(
      canvasRef.value,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      catModule.buildCat,
      (next) => {
        if (disposed || generation !== sceneGeneration) return
        if (next.bookOpen || next.phase !== 'inside') {
          visitorOpen.value = false
          if (wallOpen.value || photoOpen.value || visitorPhotosOpen.value || gameOpen.value || featureLoading.value) {
            const resume = (photoOpen.value || visitorPhotosOpen.value || gameOpen.value) && resumeAfterPhoto
            invalidateFeatures()
            if (resume) scene?.start()
          }
        }
        if (next.bookOpen && !state.value.bookOpen) {
          stopMoving(); actionsOpen.value = false; clearBoard()
          latestObject.value = undefined
          activeShelfBook.value = getShelfBook(next.shelfBookId)?.id ?? next.journalSection
          shelfSwitching.value = false
        }
        if (next.phase !== 'inside') { actionsOpen.value = false; clearLocalPanel() }
        if ((next.phase === 'entering' || next.phase === 'leaving' || next.mode !== 'walk') && (heldKeys.size || joystickPointerId !== null)) stopMoving()
        if (next.phase === 'inside' || next.phase === 'far') settledInside.value = next.phase === 'inside'
        state.value = next
        if (actionsOpen.value) updateRoomAmbienceSuggestion()
        if (next.roomTimeMode) roomTimeMode.value = next.roomTimeMode
        if (next.roomAmbience) roomAmbience.value = next.roomAmbience
        if (next.roomFestival !== undefined) roomFestival.value = next.roomFestival
        if (next.roomFestivalSeasonal !== undefined) roomFestivalSeasonal.value = next.roomFestivalSeasonal
        // Seed the new scene's sticky revision before routing real callbacks.
        if (visitorJourneyModule && visitorJourney.value.sceneGeneration < generation) visitorJourney.value = visitorJourneyModule.reduceVisitorJourney(visitorJourney.value, { type: 'scene', sceneGeneration: generation, revision: next.interaction?.revision ?? 0 })
        // Consume sticky revisions even when hidden/ineligible, but never award them then.
        recordInteraction(next.interaction, recordCare)
        if (actionsOpen.value && localPanel.value === 'status') sampleCatStatusSnapshot(next)
      },
      { autoConfig: true, adaptivePerformance: true },
      snapshot => {
        if (!owner || scene !== owner || disposed || generation !== sceneGeneration || document.hidden || !catPresentationVisible.value) return
        catPresentation.value = snapshot
        const date = snapshot.available ? owner.getFrameDate?.() : undefined
        sampleRoomFrame(owner, date)
        if (actionsOpen.value) updateRoomAmbienceSuggestion()
        if (actionsOpen.value && localPanel.value === 'status') sampleCatStatusSnapshot()
      },
    )
    scene = owner
    if (desiredRoomMode !== 'auto') scene.setRoomTimeMode?.(desiredRoomMode)
    if (desiredAmbience !== 'home') scene.setRoomAmbience?.(desiredAmbience)
    if (desiredWeatherPreview !== 'auto') scene.setRoomWeatherPreview?.(desiredWeatherPreview)
    if (weatherLinked.value) scene.setRoomWeatherLink(weatherLinked.value)
    if (desiredRoomLightDetail) scene.setRoomLightDetail(true)
    if (roomGrowth.value.selected.length) scene.setRoomGrowth(roomGrowth.value.selected)
    if (catOutfit.value !== 'none') scene.setCatOutfit(catOutfit.value)
    if (desiredSeasonal) scene.setSeasonalRoomFestivals(true)
    else if (desiredFestival !== 'none') scene.setRoomFestival(desiredFestival)
    if (furnitureLayout.value !== 'original') scene.setFurnitureLayout(furnitureLayout.value)
    resize()
    scene.start()
    readyFrame = requestAnimationFrame(() => { if (!disposed && generation === sceneGeneration) ready.value = true })
    // 开发期调试出口：让自动化脚本能取到场景实例，用于截图与内省。
    if (import.meta.env.DEV) {
      ;(window as unknown as { __nest?: unknown }).__nest = scene
    }
  } catch {
    if (disposed || generation !== sceneGeneration) return
    sceneGeneration++
    catInteractionReceipt.value = null
    error.value = true
    scene?.dispose()
    scene = null
  }
}

function contextLost(event: Event): void {
  if (event.target !== canvasRef.value) return
  audioControls.value?.stopMusic()
  event.preventDefault()
  sceneGeneration++
  visitorJourneyOpen.value = false
  journeySessionToken++
  visitorJourney.value = createVisitorJourneyState(sceneGeneration, 0, journeySessionToken)
  catInteractionReceipt.value = null
  clearBoard()
  actionsOpen.value = false
  invalidateFeatures()
  visitorOpen.value = false
  stopMoving()
  cancelAnimationFrame(readyFrame)
  scene?.dispose()
  scene = null
  ready.value = false
  error.value = true
}

function onDown(event: PointerEvent): void {
  if (inputOverlayBlocked.value) return
  scene?.pointerDown(event)
  if (event.button === 0 && !busy.value) {
    canvasPointers.add(event.pointerId)
    dragging.value = true
  }
}

function endCanvasPointer(event: PointerEvent): void {
  const tracked = canvasPointers.delete(event.pointerId)
  // An outside release must cancel picking, not leave a stale canvas press.
  if (tracked && event.target !== canvasRef.value) scene?.pointerCancel()
  dragging.value = canvasPointers.size > 0
}

function onUp(event: PointerEvent): void {
  if (inputOverlayBlocked.value) return
  scene?.pointerUp(event)
  endCanvasPointer(event)
}

function cancelPointer(event?: PointerEvent): void {
  scene?.pointerCancel()
  if (event) endCanvasPointer(event)
  else { canvasPointers.clear(); dragging.value = false }
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || busy.value || state.value.bookOpen || atlasOpen.value || stationOpen.value || inputOverlayBlocked.value) return
  if (walking.value && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) {
    event.preventDefault()
    heldKeys.add(event.code)
    syncMovement()
    return
  }
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1],
  }
  const move = moves[event.key]
  if (move) {
    event.preventDefault()
    scene?.rotate(...move)
  } else if (event.key === 'Home') {
    event.preventDefault()
    resetView()
  } else if (event.key === '+' || event.key === '-' || event.key === '=') {
    event.preventDefault()
    scene?.zoom(event.key !== '-')
  }
}

function onKeyUp(event: KeyboardEvent): void {
  if (!heldKeys.delete(event.code)) return
  event.preventDefault()
  syncMovement()
}

function onPageKey(event: KeyboardEvent): void {
  if (state.value.bookOpen || atlasOpen.value || stationOpen.value || inputOverlayBlocked.value) return
  if (actionsOpen.value && event.key === 'Escape') { actionsKey(event); return }
  if (actionsOpen.value) return
  if (event.target === canvasRef.value || !(event.target instanceof HTMLElement)) return
  if (event.target.closest('select, input, textarea, [contenteditable="true"]')) return
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) onKey(event)
}

onMounted(() => {
  hotspotsEnabled.value = window.matchMedia('(pointer: coarse)').matches
  window.addEventListener('blur', pauseInput)
  window.addEventListener('pagehide', pageHidden)
  document.addEventListener('webglcontextlost', contextLost, true)
  document.addEventListener('pointerup', endCanvasPointer, true)
  document.addEventListener('pointercancel', endCanvasPointer, true)
  window.addEventListener('keydown', onPageKey)
  window.addEventListener('keyup', onKeyUp)
  document.addEventListener('visibilitychange', visibilityChanged)
  document.addEventListener('pointerdown', closeActions)
  observer = new ResizeObserver(resize)
  if (stageRef.value) observer.observe(stageRef.value)
  void initialize()
})

onBeforeUnmount(() => {
  disposed = true
  clearRoomFrame()
  catInteractionReceipt.value = null
  visitorActivityLog.dispose()
  catGrowthVisit.dispose()
  visitorBoard.dispose()
  invalidateFeatures()
  stopMoving()
  window.removeEventListener('blur', pauseInput)
  window.removeEventListener('pagehide', pageHidden)
  document.removeEventListener('webglcontextlost', contextLost, true)
  document.removeEventListener('pointerup', endCanvasPointer, true)
  document.removeEventListener('pointercancel', endCanvasPointer, true)
  window.removeEventListener('keydown', onPageKey)
  window.removeEventListener('keyup', onKeyUp)
  document.removeEventListener('visibilitychange', visibilityChanged)
  document.removeEventListener('pointerdown', closeActions)
  cancelAnimationFrame(readyFrame)
  observer?.disconnect()
  scene?.dispose()
  scene = null
})
</script>

<template>
  <div class="nest-page" :class="{ 'is-inside': inside, 'is-walk': walking, 'is-overview': inside && !walking }" :data-phase="state.phase" :data-mode="state.mode">
    <header class="nest-top">
      <div class="nest-top-start"><RouterLink class="nest-icon back-link" :to="homePath" aria-label="返回主页">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.back" /></svg>
        <span class="tool-label" aria-hidden="true">主页</span>
        <span class="nest-tooltip">返回主页</span>
      </RouterLink>
        <button ref="stationTrigger" class="nest-icon station-trigger" type="button" aria-label="窗边电台：晚安电台与麦麦手记" aria-haspopup="dialog" :disabled="(!ready && !error) || busy || atlasLoading" @click="openStation">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="m5 8 12-6M6 12h10m-9 4h3"/><circle cx="16" cy="16" r="2"/></svg>
          <span class="tool-label" aria-hidden="true">电台</span>
          <span class="nest-tooltip">窗边电台 · 麦麦手记</span>
        </button>
      </div>
      <div class="nest-heading">
        <h1>我们的小窝</h1>
        <div v-if="walking" class="spot-picker">
          <select aria-label="室内位置" :value="state.spot ?? ''" :disabled="!roomActionsEnabled" @change="visit">
            <option v-if="state.spot === null" value="" disabled>当前位置</option>
            <option v-for="spot in spots" :key="spot.value" :value="spot.value">{{ spot.label }}</option>
          </select>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path :d="icons.chevron" /></svg>
        </div>
        <p v-else><span class="station-prefix">电台来信 · </span>{{ broadcast(houseChannel(visitTime, state.curtainsOpen), stationSeed)[0] }}</p>
      </div>
      <div class="nest-top-tools">
        <button v-if="musicActive && !audioPaused" class="nest-icon" type="button" aria-label="停止昼夜音乐" @click="audioControls?.stopMusic(); actionsButton?.focus({ preventScroll: true })">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 6h12v12H6z" /></svg>
          <span class="tool-label" aria-hidden="true">音乐</span>
          <span class="nest-tooltip">停止昼夜音乐</span>
        </button>
        <button class="nest-icon" type="button" aria-label="打开书架" :disabled="!ready || busy" @click="openJournal">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.book" /></svg>
          <span class="tool-label" aria-hidden="true">书架</span>
          <span class="nest-tooltip">打开书架</span>
        </button>
        <button class="nest-icon" type="button" aria-label="还原视角" :disabled="!ready || busy" @click="resetView">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.reset" /></svg>
          <span class="tool-label" aria-hidden="true">还原</span>
          <span class="nest-tooltip">还原视角</span>
        </button>
      </div>
    </header>

    <main ref="stageRef" class="nest-stage" :class="{ 'is-dragging': dragging, 'has-hover': state.hovered }" :aria-busy="(!ready && !error) || busy">
      <canvas
        :key="canvasKey"
        ref="canvasRef"
        class="nest-canvas"
        :class="{ 'is-ready': ready }"
        :tabindex="ready ? 0 : -1"
        :aria-hidden="!ready"
        aria-label="小窝三维场景"
        @pointerdown="onDown"
        @pointermove="!visitorOpen && scene?.pointerMove($event)"
        @pointerup="onUp"
        @pointercancel="cancelPointer"
        @lostpointercapture="cancelPointer"
        @pointerleave="!dragging && scene?.pointerCancel()"
        @keydown="onKey"
        @blur="releaseKeys"
        @webglcontextlost="contextLost"
      ></canvas>
      <NestHotspots v-if="hotspotsAvailable" :enabled="hotspotsVisible" :sample="sampleHotspots" @activate="activateHotspot" />
      <aside v-if="catPresentationVisible && catCueText && !actionsOpen" class="cat-rhythm-bubble" data-cat-rhythm-bubble>
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5 11 3 4l6 3h6l6-3-2 7v5c-2 5-12 5-14 0v-5Zm3 2h1m6 0h1m-6 4h4" /></svg>
        <span><small>{{ routineNotice ? '作息时段提醒 · 本次访问' : '麦麦的小心情 · 本次场景创作' }}</small>{{ catCueText }}</span>
        <button type="button" :aria-label="routineNotice ? '收起作息时段提醒' : '收起麦麦这句心情'" @click="routineNotice ? routineNotice = '' : dismissedCatCue = catPresentation?.cue ?? null">×</button>
      </aside>
      <button v-if="hotspotsAvailable" class="hotspots-toggle" type="button" :aria-pressed="hotspotsEnabled" aria-label="物件热点" @click="hotspotsEnabled = !hotspotsEnabled">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 8v8M8 12h8" /></svg>
        <span>热点</span>
      </button>
      <aside v-if="ready && inside && latestObject && !state.bookOpen && !atlasOpen && !busy" class="object-note" aria-label="物件的小故事">
        <button type="button" class="object-note-read" :aria-label="`读读${latestObject.title}的故事`" @click="openAtlas(latestObject.id)"><small>小窝物件图鉴</small><span>{{ latestObject.title }}<span aria-hidden="true"> ↗</span></span></button>
        <button type="button" class="object-note-dismiss" aria-label="收起故事提示" @click="latestObject = undefined"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      </aside>
      <div v-if="!ready" class="scene-state" :role="error ? 'alert' : 'status'">
        <template v-if="error">
          <p>小窝暂时未能打开</p>
          <button class="retry-button" type="button" @click="initialize">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path :d="icons.reset" /></svg>
            重新加载
          </button>
        </template>
        <template v-else><span class="loading-mark" aria-hidden="true"></span><p>小窝准备中</p></template>
      </div>
    </main>

    <div v-if="ready && walking" class="touch-assist" data-nest-touch-assist>
      <button type="button" :aria-pressed="touchPace === 'precise'" @click="setTouchPace">{{ touchPace === 'precise' ? '慢步 · 精细转向' : '正常步速' }}</button>
      <button type="button" @click="sampleTouchFrames">查看当前帧率</button>
      <output v-if="touchFrames">{{ touchFrames.fps.toFixed(0) }} FPS · 均值 {{ touchFrames.avgFps.toFixed(0) }} · 最低 {{ touchFrames.minFps.toFixed(0) }} · {{ touchFrames.preset }}{{ touchFrames.limited ? ' · 已降档' : '' }}（点击时快照，非设备跑分）</output>
      <output v-else>帧率未采样；静止或暂停时不估算。</output>
    </div>
    <div v-if="ready && walking" class="walk-joystick" role="application" aria-label="虚拟摇杆">
      <div class="joystick-bg" ref="joystickRef" @pointerdown="joystickDown" @pointermove="joystickMove" @pointerup="joystickUp" @pointercancel="joystickUp" @lostpointercapture="joystickUp">
        <div class="joystick-knob" :style="{ transform: `translate(${joystickX}px, ${joystickY}px)` }"></div>
      </div>
    </div>

    <footer v-if="ready" class="nest-controls">
      <div class="view-switch" role="group" aria-label="小窝视角">
        <button type="button" :aria-pressed="!inside && !walking" :disabled="busy" @click="changeView('far')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path :d="icons.home" /></svg>
          <span>庭院</span>
        </button>
        <button type="button" :aria-pressed="inside && !walking" :disabled="busy" @click="changeView('overview')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path :d="icons.overview" /></svg>
          <span>全景</span>
        </button>
        <button type="button" :aria-pressed="inside && walking" :disabled="busy" @click="changeView('walk')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path :d="icons.room" /></svg>
          <span>进屋</span>
        </button>
      </div>
      <div class="interaction-row" role="group" :aria-label="inside ? (walking ? '小窝互动' : '视角工具') : '庭院互动'">
        <template v-if="!inside">
          <button class="nest-icon" type="button" aria-label="庭院漫游" :disabled="busy" @click="scene?.visit('garden')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.room" /></svg>
            <span class="tool-label" aria-hidden="true">庭院</span>
            <span class="nest-tooltip">庭院漫游</span>
          </button>
          <button class="nest-icon" type="button" aria-label="坐长椅" :disabled="busy" @click="scene?.visit('bench')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M4 4h16v8H4V4zm-2 9h20v4h-2v4h-2v-4H6v4H4v-4H2v-4z" /></svg>
            <span class="tool-label" aria-hidden="true">长椅</span>
            <span class="nest-tooltip">坐长椅</span>
          </button>
          <button class="nest-icon" type="button" aria-label="庭院灯" :aria-pressed="state.gardenLightsOn" :disabled="busy" @click="scene?.activate('gardenLight')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.gardenLight" /></svg>
            <span class="tool-label" aria-hidden="true">灯光</span>
            <span class="nest-tooltip">{{ state.gardenLightsOn ? '关庭院灯' : '开庭院灯' }}</span>
          </button>
          <button class="nest-icon" type="button" aria-label="轻碰风铃" :disabled="busy" @click="scene?.activate('chime')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.chime" /></svg>
            <span class="tool-label" aria-hidden="true">风铃</span>
            <span class="nest-tooltip">轻碰风铃</span>
          </button>
          <button class="nest-icon" type="button" aria-label="小鸟饮水" :disabled="busy" @click="scene?.activate('birdbath')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.bird" /></svg>
            <span class="tool-label" aria-hidden="true">饮水</span>
            <span class="nest-tooltip">小鸟饮水</span>
          </button>
          <button class="nest-icon" type="button" aria-label="摇一摇树" :disabled="busy" @click="scene?.activate('tree')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 2 5 11h4v3h6v-3h4L12 2zM9 16h6v2H9v-2zm1 4h4v2h-4v-2z" /></svg>
            <span class="tool-label" aria-hidden="true">摇树</span>
            <span class="nest-tooltip">摇一摇树</span>
          </button>
          <button class="nest-icon" type="button" aria-label="荡秋千" :disabled="busy || inside" @click="scene?.activate('swing')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.swing" /></svg>
            <span class="tool-label" aria-hidden="true">秋千</span>
            <span class="nest-tooltip">荡秋千</span>
          </button>
        </template>
        <template v-else-if="walking">
          <button class="nest-icon" type="button" :aria-label="`切换电视：${channelNames[state.tvChannel]}`" :disabled="!roomActionsEnabled" @click="scene?.activate('tv')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.tv" /></svg>
            <span class="tool-label" aria-hidden="true">电视</span>
            <span class="nest-tooltip">{{ channelNames[state.tvChannel] }}</span>
            <span class="state-dot" :class="{ 'is-on': state.tvChannel > 0 }" aria-hidden="true"></span>
          </button>
          <button class="nest-icon" type="button" aria-label="落地灯" :aria-pressed="state.lightsOn" :disabled="!roomActionsEnabled" @click="scene?.activate('lamp')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.lamp" /></svg>
            <span class="tool-label" aria-hidden="true">灯光</span>
            <span class="nest-tooltip">{{ state.lightsOn ? '关灯' : '开灯' }}</span>
          </button>
          <button class="nest-icon" type="button" aria-label="摸摸猫" :disabled="!roomActionsEnabled" @click="petCat">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path :d="icons.heart" /></svg>
            <span class="tool-label" aria-hidden="true">摸猫</span>
            <span class="nest-tooltip">摸摸猫</span>
          </button>
          <button class="nest-icon" type="button" aria-label="喂猫咪" :disabled="!roomActionsEnabled" @click="scene?.activate('feed')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.bowl" /></svg>
            <span class="tool-label" aria-hidden="true">喂猫</span>
            <span class="nest-tooltip">喂猫咪</span>
          </button>
          <button class="nest-icon" type="button" aria-label="给绿萝浇水" :disabled="!roomActionsEnabled" @click="scene?.activate('plant')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.water" /></svg>
            <span class="tool-label" aria-hidden="true">浇水</span>
            <span class="nest-tooltip">给绿萝浇水</span>
          </button>
          <button class="nest-icon" type="button" aria-label="添一把火" :disabled="!roomActionsEnabled" @click="scene?.activate('fire')">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path :d="icons.fire" /></svg>
            <span class="tool-label" aria-hidden="true">添火</span>
            <span class="nest-tooltip">添一把火</span>
          </button>
          <button class="nest-icon" type="button" :aria-label="state.lying ? '起身' : '躺在床上'" :aria-pressed="state.lying" :disabled="!roomActionsEnabled" @click="scene?.activate('bed')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M19 7H5c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zm0 12H5V9h14v10z" /></svg>
            <span class="tool-label" aria-hidden="true">{{ state.lying ? '起身' : '躺下' }}</span>
            <span class="nest-tooltip">{{ state.lying ? '起身' : '躺在床上' }}</span>
          </button>
        </template>
        <span v-if="!inside || walking" class="tool-divider" aria-hidden="true"></span>
        <button class="nest-icon" type="button" aria-label="缩小" :disabled="busy" @click="scene?.zoom(false)">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.minus" /></svg>
          <span class="tool-label" aria-hidden="true">缩小</span>
          <span class="nest-tooltip">缩小</span>
        </button>
        <button class="nest-icon" type="button" aria-label="放大" :disabled="busy" @click="scene?.zoom(true)">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.plus" /></svg>
          <span class="tool-label" aria-hidden="true">放大</span>
          <span class="nest-tooltip">放大</span>
        </button>
        <div v-if="inside" ref="actionsRef" class="room-actions" @keydown="actionsKey" @focusout="(event) => { if (!actionsRef?.contains(event.relatedTarget as Node)) actionsOpen = false }">
          <button
            ref="actionsButton"
            data-object-atlas-trigger
            class="nest-icon actions-toggle"
            type="button"
            aria-label="更多互动"
            aria-controls="nest-object-actions"
            :aria-expanded="actionsOpen"
            :disabled="busy"
            @click="toggleActions"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path :d="icons.more" /></svg>
            <span class="tool-label" aria-hidden="true">互动</span>
            <span v-if="!actionsOpen" class="nest-tooltip">更多互动</span>
          </button>
          <div v-show="actionsOpen" id="nest-object-actions" class="actions-panel" role="group" aria-label="室内物件">
            <button type="button" aria-haspopup="dialog" @click="openVisitorNote">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM4 4h16v12H5.2L4 17.2V4zm3 3h10v2H7V7zm0 4h7v2H7v-2z" /></svg>
              <span>本机小纸条 · 麦麦</span>
            </button>
            <div class="room-time-options" role="group" aria-label="房间光线（仅本次访问，不改变庭院时段）">
              <span>房间光线 · 仅本次</span>
              <button v-for="option in ([{ value: 'auto', label: '自动' }, { value: 'day', label: '日光' }, { value: 'night', label: '夜灯' }] as const)" :key="option.value" type="button" :aria-pressed="roomTimeMode === option.value" @click="changeRoomTime(option.value)">{{ option.label }}</button>
            </div>
            <div class="room-ambience-favorites" role="group" aria-label="室内氛围（只改变现有灯光）">
              <span>灯光氛围 · 本次访问</span>
              <div v-for="option in roomAmbienceOptions" :key="option.id" class="ambience-option">
                <button type="button" :aria-pressed="roomAmbience === option.id" :disabled="!visitorReactionAvailable"
                  @click="event => changeRoomAmbience(option.id, event)">{{ option.label }}</button>
                <button type="button" class="favorite-toggle" :aria-pressed="option.favorite" :aria-label="`收藏${option.label}`"
                  :disabled="!visitorReactionAvailable" @click="event => toggleRoomAmbienceFavorite(option.id, event)">
                  <svg viewBox="0 0 24 24" width="15" height="15" :fill="option.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8l-6.2 3.3L7 14.2 2 9.3l6.9-1L12 2z" /></svg>
                  收藏
                </button>
              </div>
              <div v-if="roomAmbienceFavoriteOptions.length" class="favorite-apply-list" role="group" aria-label="切换已收藏光影">
                <span>{{ roomAmbienceFavoriteNotice ? '本页收藏' : '本机收藏' }} · 点击预设切换灯光，方向键按钮调整轮换顺序</span>
                <div v-for="option in roomAmbienceFavoriteOptions" :key="option.id" class="favorite-apply-option">
                  <button type="button" data-room-ambience-favorite-apply :aria-pressed="roomAmbience === option.id" :disabled="!visitorReactionAvailable"
                    @click="event => applyFavoriteAmbience(option.id, event)">{{ option.label }}</button>
                  <button type="button" :aria-label="`将${option.label}轮换顺序上移`" :disabled="!visitorReactionAvailable || !option.canMoveEarlier" :onClick="favoriteOrderHandler(option.id, -1)">上移</button>
                  <button type="button" :aria-label="`将${option.label}轮换顺序下移`" :disabled="!visitorReactionAvailable || !option.canMoveLater" :onClick="favoriteOrderHandler(option.id, 1)">下移</button>
                </div>
              </div>
              <details class="room-ambience-share" data-room-ambience-share @toggle="event => { if (!(event.target as HTMLDetailsElement).open) clearRoomAmbienceShare() }">
                <summary>分享室内固定光影预设</summary>
                <p>分享码仅含版本和固定预设名，不含光线数值、场景状态或访问数据。复制后请自行交给对方；导入先预演，再单独确认，不会自动应用。</p>
                <label :for="roomAmbienceShareExportId">当前预设分享码</label>
                <input :id="roomAmbienceShareExportId" class="field" data-room-ambience-share-export :value="currentRoomAmbienceShareCode" readonly aria-label="当前室内光影预设分享码（手动复制）" />
                <label :for="roomAmbienceShareInputId">粘贴收到的分享码</label>
                <input :id="roomAmbienceShareInputId" class="field" data-room-ambience-share-input :value="roomAmbienceShareInput"
                  :maxlength="ROOM_AMBIENCE_SHARE_MAX_LENGTH + 1" :disabled="!visitorReactionAvailable" :aria-describedby="`${roomAmbienceShareHintId} ${roomAmbienceShareStatusId}`"
                  @input="editRoomAmbienceShare" @compositionstart="composeRoomAmbienceShare(true)" @compositionend="composeRoomAmbienceShare(false)" />
                <small :id="roomAmbienceShareHintId">粘贴不会访问链接或场景；只识别固定目录中的一个预设 ID。</small>
                <button type="button" data-room-ambience-share-preview :disabled="!visitorReactionAvailable || roomAmbienceShareComposing || !roomAmbienceShareInput"
                  :onClick="roomAmbienceShareHandler()">预演导入</button>
                <p :id="roomAmbienceShareStatusId" role="status" aria-live="polite" aria-atomic="true">{{ roomAmbienceShareMessage || roomAmbienceShareNotice }}</p>
                <button v-if="roomAmbienceSharePreview?.status === 'conflict'" type="button" data-room-ambience-share-apply
                  :disabled="!visitorReactionAvailable || roomAmbienceShareComposing" :aria-describedby="roomAmbienceShareStatusId" :onClick="roomAmbienceShareHandler(true)">
                  确认应用「{{ ROOM_AMBIENCES.find(option => option.id === (roomAmbienceSharePreview as Extract<RoomAmbienceSharePreview, { status: 'conflict' }>).ambienceId)?.label }}」
                </button>
                <button v-if="roomAmbienceShareInput || roomAmbienceSharePreview" type="button" data-room-ambience-share-cancel @click="clearRoomAmbienceShare">取消导入</button>
              </details>
              <div v-if="roomAmbienceFavoriteOptions.length > 1 || roomAmbienceCombos.length" class="ambience-combos" role="group" aria-label="保存的光影组合">
                <span>组合收藏 · 只保存顺序，不应用或启动轮换</span>
                <button type="button" :disabled="!visitorReactionAvailable || roomAmbienceFavorites.length < 2" :onClick="ambienceComboHandler()">保存当前组合</button>
                <div v-for="combo in roomAmbienceCombos" :key="combo.slot" class="favorite-combo-actions">
                  <span :id="`nest-ambience-combo-${combo.slot}`">组合 {{ combo.slot + 1 }} · {{ combo.ids.map(id => roomAmbienceOptions.find(option => option.id === id)!.label).join(' → ') }}</span>
                  <button type="button" :disabled="!visitorReactionAvailable" :aria-describedby="`nest-ambience-combo-${combo.slot}`" :onClick="ambienceComboHandler(combo.slot)">移除组合 {{ combo.slot + 1 }}</button>
                </div>
                <small>已保存 {{ roomAmbienceCombos.length }} / {{ ROOM_AMBIENCE_COMBOS_LIMIT }} 组</small>
                <p v-if="roomAmbienceComboNotice" class="favorite-notice" role="status">{{ roomAmbienceComboNotice }}</p>
              </div>
              <p v-if="roomAmbienceFavoriteNotice" class="favorite-notice" role="status">{{ roomAmbienceFavoriteNotice }}</p>
              <div v-if="roomAmbienceSuggestion && roomAmbienceSuggestionOption" class="room-ambience-suggestion">
                <span>本地时段建议 · {{ roomAmbienceSuggestion.periodLabel }}（不自动切换）</span>
                <button type="button" :disabled="!visitorReactionAvailable" :aria-disabled="roomAmbience === roomAmbienceSuggestionOption.id" @click="changeSuggestedRoomAmbience">
                  {{ roomAmbience === roomAmbienceSuggestionOption.id ? '正在使用' : '试试' }}{{ roomAmbienceSuggestionOption.label }}
                </button>
              </div>
              <div v-if="rotationPlans.length" class="room-ambience-rotation" role="group" aria-label="室内光影组合自动轮换">
                <span>{{ rotationPlan?.label ?? '尚无可用顺序' }} · 每 {{ ambienceRotation.intervalMinutes }} 分钟尝试切换 · {{ ambienceRotation.direction === 'forward' ? '正序' : '逆序' }} · 不追赶错过的时段</span>
                <small role="status" aria-atomic="true">当前已应用：{{ currentRoomAmbienceLabel }} · 下一档预览：{{ nextRotationAmbienceLabel }}</small>
                <small>换方案、调节奏或改方向后会暂停，点开始才轮换。</small>
                <div class="rotation-plan-options" role="group" aria-label="选择轮换顺序">
                  <button v-for="plan in rotationPlans" :key="plan.id" type="button" :aria-pressed="rotationPlanId === plan.id" :disabled="!visitorReactionAvailable" :onClick="rotationHandler(plan)">
                    {{ plan.id === 'favorites' ? '按全部收藏轮换' : `按${plan.label} 轮换` }}
                  </button>
                </div>
                <div class="rotation-options" role="group" aria-label="轮换节奏和方向">
                  <button v-for="minutes in ROTATION_INTERVALS" :key="minutes" type="button" :aria-pressed="ambienceRotation.intervalMinutes === minutes" :disabled="!visitorReactionAvailable" :onClick="rotationHandler(minutes)">{{ minutes }} 分钟</button>
                  <button v-for="direction in ROTATION_DIRECTIONS" :key="direction" type="button" :aria-pressed="ambienceRotation.direction === direction" :disabled="!visitorReactionAvailable" :onClick="rotationHandler(direction)">{{ direction === 'forward' ? '正序' : '逆序' }}</button>
                </div>
                <button type="button" :disabled="!visitorReactionAvailable || !rotationPlan" :aria-pressed="!ambienceRotation.paused" :onClick="rotationHandler()">
                  {{ ambienceRotation.paused ? '开始自动轮换' : '暂停自动轮换' }}
                </button>
              </div>
            </div>
            <button type="button" :aria-pressed="weatherLinked && roomTimeMode === 'auto'" :disabled="roomTimeMode !== 'auto'" @click="toggleWeatherLink">季节窗光联动 · 非实时天气</button>
            <NestWeatherPreview class="room-local-feature" :selected="weatherPreviewMode"
              :visible="actionsOpen && featureAvailable()" :disabled="!featureAvailable()" @select="setWeatherPreview" />
            <button type="button" :aria-pressed="roomLightDetailEnabled" @click="toggleRoomLightDetail">室内柔光与接触影细节</button>
            <p v-if="actionsOpen && state.catSeasonalActivity" class="room-local-feature seasonal-cat-note">{{ state.catSeasonalActivity.title }}：{{ state.catSeasonalActivity.description }} <span>（访客本地季节小动作）</span></p>
            <template v-if="actionsOpen">
              <NestCatOutfits class="room-local-feature" :selected="catOutfit" @select="selectCatOutfit" />
              <NestRoomFestivals class="room-local-feature" :selected="roomFestival" :seasonal-enabled="roomFestivalSeasonal" :disabled="!visitorReactionAvailable" @select="selectRoomFestival" @seasonal="setSeasonalRoomFestivals" />
              <NestFurnitureEditor class="room-local-feature" :selected="furnitureLayout" :disabled="!visitorReactionAvailable" @select="selectFurniture" @reset="selectFurniture('original')" />
              <NestVoiceBubbles class="room-local-feature" :state="voiceBubbles" @dismiss="dismissBubble" @advance="advanceBubble" />
            </template>
            <button type="button" :disabled="atlasLoading" @click="openAtlas()">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.art" /></svg>
              <span>{{ atlasLoading ? '正在翻开图鉴…' : `物件图鉴 · ${discoveredObjects.length}/6` }}</span>
            </button>
            <button type="button" @click="performAction('tea')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.tea" /></svg>
              <span>喝杯热茶</span>
            </button>
            <button type="button" :aria-pressed="state.bookOpen" @click="performAction('book')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.book" /></svg>
              <span>{{ state.bookOpen ? '合上手账' : '翻开手账' }}</span>
            </button>
            <button type="button" :aria-pressed="!state.curtainsOpen" @click="performAction('curtain')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.curtain" /></svg>
              <span>{{ state.curtainsOpen ? '拉上窗帘' : '拉开窗帘' }}</span>
            </button>
            <button type="button" @click="performAction('art')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.art" /></svg>
              <span>换幅挂画</span>
            </button>
            <button type="button" @click="playToy('yarn')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.yarn" /></svg>
              <span>拨动毛线球</span>
            </button>
            <button type="button" @click="playToy('wand')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m4 21 12-17c4 2 4 6 2 8"/><circle cx="17" cy="15" r="2"/></svg>
              <span>晃动逗猫棒</span>
            </button>
            <button type="button" :disabled="featureLoading" aria-haspopup="dialog" @click="openFeature('game')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
              <span>麦麦小游戏合集</span>
            </button>
            <button type="button" :aria-expanded="achievementsOpen" aria-controls="nest-achievements" @click="achievementsOpen = !achievementsOpen">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M8 3h8v7a4 4 0 0 1-8 0V3zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v6m-4 0h8"/></svg>
              <span>本机成就徽章</span>
            </button>
            <div v-if="achievementsOpen" id="nest-achievements" class="room-diary"><NestAchievements :state="achievements" :storage-available="achievementsStored" @reset="resetAchievements" /></div>
            <button type="button" :aria-expanded="leaderboardOpen" aria-controls="nest-local-ranking" @click="leaderboardOpen = !leaderboardOpen">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 20h16M6 20V10h4v10m0-16h4v16m0-6h4v6"/></svg>
              <span>本次翻牌排行榜</span>
            </button>
            <div v-if="leaderboardOpen" id="nest-local-ranking" class="room-diary"><NestVisitorLeaderboard :state="leaderboard" @clear="clearLeaderboard" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'growth'" aria-controls="nest-cat-care" @click="toggleLocalPanel('growth')">麦麦陪伴手记</button>
            <div v-if="actionsOpen && localPanel === 'growth'" id="nest-cat-care" class="room-diary"><NestCatGrowth :state="catGrowth" @greet="greetFromGrowth" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'shop'" aria-controls="nest-decoration-shop" @click="toggleLocalPanel('shop')">小窝装饰目录</button>
            <div v-if="actionsOpen && localPanel === 'shop'" id="nest-decoration-shop" class="room-diary"><NestDecorationShop :state="roomGrowth" :storage-available="growthStored" :disabled="!visitorReactionAvailable" @toggle="shopToggleHandler" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'achievement-wall'" aria-controls="nest-achievement-wall" @click="toggleLocalPanel('achievement-wall')">本机探访徽章</button>
            <div v-if="actionsOpen && localPanel === 'achievement-wall'" id="nest-achievement-wall" class="room-diary"><NestAchievementWall :state="achievements" :storage-available="achievementsStored" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'status'" aria-controls="nest-cat-status" @click="toggleLocalPanel('status')">麦麦现在的状态</button>
            <div v-if="actionsOpen && localPanel === 'status'" id="nest-cat-status" class="room-diary"><NestCatStatus :snapshot="catStatus" :reminder="routineReminder" :history="routineReminderHistory" @reminder="reminderHandler" /></div>
            <button type="button" :aria-expanded="localPanel === 'visitor-journey'" aria-controls="nest-visitor-journey" @click="toggleVisitorJourney">本次相伴小径</button>
            <div v-if="actionsOpen && localPanel === 'visitor-journey' && NestVisitorJourneyComponent" id="nest-visitor-journey" class="room-diary">
              <component :is="NestVisitorJourneyComponent" :state="visitorJourney" :session-token="journeySessionToken" :scene-generation="sceneGeneration" :visible="actionsOpen && visitorReactionAvailable" :disabled="!visitorReactionAvailable" @react="requestJourneyReaction" />
            </div>
            <button type="button" :aria-expanded="visitorActivityOpen" aria-controls="nest-visitor-activity" @click="toggleVisitorActivity">本次访问足迹贴纸</button>
            <div class="room-diary"><NestVisitorActivity :log="visitorActivityLog" :visible="visitorActivityOpen" @close="toggleVisitorActivity" /></div>
            <button type="button" :aria-expanded="decorationPlannerOpen" aria-controls="nest-decoration-planner" @click="toggleDecorationPlanner">墙饰摆放预演</button>
            <div v-if="actionsOpen && decorationPlannerOpen" id="nest-decoration-planner" class="room-diary">
              <NestDecorationPlanner :state="roomGrowth" :selected-layout="furnitureLayout" :theme="roomFestival" :disabled="!visitorReactionAvailable" @select-layout="selectFurniture" @toggle-decoration="toggleDecoration" />
            </div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'collection'" aria-controls="nest-cat-collection" @click="toggleLocalPanel('collection')">本次猫图鉴</button>
            <div v-if="actionsOpen && localPanel === 'collection'" id="nest-cat-collection" class="room-diary"><NestCatCollection :state="catCollection" @reset="resetCatCollection" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'board'" aria-controls="nest-visitor-board" @click="toggleLocalPanel('board')">本页访客留言板</button>
            <div v-if="actionsOpen && localPanel === 'board'" id="nest-visitor-board" class="room-diary"><NestVisitorBoard :board="visitorBoard" /></div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'cat-interactions'" aria-controls="nest-cat-interactions" @click="toggleLocalPanel('cat-interactions')">猫咪互动卡</button>
            <div v-if="actionsOpen && localPanel === 'cat-interactions'" id="nest-cat-interactions" class="room-local-feature">
              <NestCatInteractionCards :disabled="!visitorReactionAvailable" :receipt="catInteractionReceipt" :session-token="catInteractionSessionToken" :scene-generation="catInteractionSceneGeneration" @perform="performCatInteraction" />
            </div>
            <button type="button" :aria-expanded="actionsOpen && localPanel === 'greetings'" aria-controls="nest-visitor-greetings" @click="toggleLocalPanel('greetings')">给麦麦打个招呼</button>
            <div v-if="actionsOpen && localPanel === 'greetings'" id="nest-visitor-greetings" class="room-local-feature">
              <NestVisitorGreetings :disabled="!actionsOpen || !visitorReactionAvailable" :status="greetingStatus" @greet="greetVisitor" />
            </div>
            <button type="button" :disabled="featureLoading" aria-haspopup="dialog" @click="openFeature('photo')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 7h5l2-3h4l2 3h5v13H3z"/><circle cx="12" cy="13" r="4"/></svg>
              <span>房间拍照</span>
            </button>
            <button type="button" :disabled="featureLoading" aria-haspopup="dialog" @click="openFeature('wall')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 3h18v15H8l-5 3V3zM7 7h10M7 11h7"/></svg>
              <span>本机纸条墙</span>
            </button>
            <button type="button" :disabled="featureLoading" aria-haspopup="dialog" @click="openFeature('photos')">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m4 17 5-4 3 2 3-4 5 5"/></svg>
              <span>访客合影墙 · 本机临时</span>
            </button>
            <button type="button" :aria-expanded="diaryOpen" aria-controls="nest-cat-diary" @click="toggleDiary">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path :d="icons.book" /></svg>
              <span>{{ diaryOpen ? '收起麦麦小日记' : '展开麦麦小日记' }}</span>
            </button>
            <div v-if="diaryOpen" id="nest-cat-diary" class="room-diary"><NestCatDiary :date="diaryDate" /></div>
            <button type="button" :aria-expanded="diaryLane13Open" aria-controls="nest-cat-diary-lane13" @click="toggleDiaryLane13">{{ diaryLane13Open ? '收起成长小笺' : '展开成长小笺' }}</button>
            <div v-if="actionsOpen && diaryLane13Open" id="nest-cat-diary-lane13" class="room-diary"><NestCatDiaryLane13 :date="diaryLane13Date" /></div>
            <p v-if="featureLoading || featureError" class="feature-status" role="status">{{ featureLoading ? '正在打开…' : featureError }}</p>
            <p class="toy-feedback" role="status" :class="{ 'sr-only': !toyUnavailable }">{{ toyUnavailable ? '等麦麦停下来再试试。' : '' }}</p>
            <div v-if="audioMounted" class="room-audio">
              <NestAudioControls ref="audioControls" :visible="ready" :paused="audioPaused" :music-phase="state.musicPhase" @music-active="musicActive = $event" :environment="state.curtainsOpen ? 'wind' : 'room'" />
            </div>
            <NestRoomGrowth class="room-growth-panel" :state="roomGrowth" :storage-available="growthStored" :disabled="!visitorReactionAvailable" @toggle="toggleGrowth" />
          </div>
        </div>
      </div>
      <span v-if="state.hovered" class="object-label">{{ labels[state.hovered] }}</span>
    </footer>
    <div class="nest-feedback" role="status" aria-live="polite" aria-atomic="true">
      <span v-if="atlasLoadError">图鉴暂时未能打开，请刷新后重试</span>
      <span v-else-if="ready && state.feedback">{{ state.feedback }}</span>
    </div>
    <template v-if="state.bookOpen && !shelfSwitching">
      <NestRecordBook v-if="recordBook" :key="recordBook" :book-id="recordBook" @choose="switchShelfBook" @close="closeJournal" />
      <NestReadingBook v-else-if="readingBook" :key="readingBook" :book-id="readingBook" @choose="switchShelfBook" @close="closeJournal" />
      <NestJournal v-else :initial-book="activeShelfBook as JournalBook" @choose="switchShelfBook" @close="closeJournal" />
    </template>
    <NestObjectAtlas v-if="atlasOpen" :initial-id="atlasInitialId" :discovered="discoveredObjects" :storage-available="discoveriesStored" @close="closeAtlas" @visit="visitAtlasObject" />
    <NestStation v-if="stationOpen" :curtains-open="state.curtainsOpen" :seed="stationSeed" :notes="catNotes" :stored="catStored" @close="closeStation" />
    <NestVisitorNote v-if="visitorOpen" :react="reactToVisitor" :available="visitorReactionAvailable" @close="closeVisitorNote" />
    <NestPhotoMode v-if="photoOpen && NestPhotoMode" :capture="capturePhoto" :available="ready && !error" @close="closeFeature" />
    <NestVisitorPhotos v-if="visitorPhotosOpen && NestVisitorPhotos" :capture="captureVisitorPhoto" :available="ready && !error" @close="closeFeature" />
    <NestCatGames v-if="gameOpen && NestCatGames" :key="gameSessionToken" :is-current-game="isCurrentGame" :available="ready && !error" :challenge-best-moves="challengeBestMoves" :record="gameRecord" :record-storage-available="gameRecordStored" :memory-won="achievements.memoryWon" @reset-record="gameRecordResetHandler" @completed="gameCompletionHandler" @replay-keepsake="gameReplayKeepsakeHandler" @close="closeFeature" />
    <NestVisitorWall v-if="wallOpen && NestVisitorWall" :react="reactFromWall" :available="visitorReactionAvailable" @close="closeFeature" />
  </div>
</template>

<style scoped>
.touch-assist { position: fixed; z-index: 6; left: max(16px, env(safe-area-inset-left)); top: calc(max(12px, env(safe-area-inset-top)) + 64px); display: flex; flex-wrap: wrap; gap: 4px; max-width: min(300px, calc(100vw - 32px)); color: #fff; background: #172c28ed; border-radius: 12px; padding: 4px; font-size: 11px; }
.touch-assist button { min-height: 44px; min-width: 44px; padding: 6px 10px; color: inherit; background: #ffffff12; border: 0; border-radius: 8px; touch-action: manipulation; }
.touch-assist button:focus-visible { outline: 2px solid white; }
.touch-assist output { flex-basis: 100%; padding: 4px 6px; line-height: 1.5; }
@media (max-height: 500px) { .touch-assist { top: auto; bottom: max(12px, env(safe-area-inset-bottom)); left: 132px; max-width: min(240px, calc(100vw - 300px)); } }
.cat-rhythm-bubble { position: absolute; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); z-index: 3; display: flex; align-items: center; gap: 10px; width: max-content; max-width: min(440px, calc(100% - 32px)); padding: 10px 12px; transform: translateX(-50%); border: 1px solid #e5edcf55; border-radius: 18px 18px 18px 5px; color: #f5f2df; background: #23372eea; box-shadow: 0 8px 24px #091a1340; font: 14px/1.5 'Songti SC', SimSun, serif; }.cat-rhythm-bubble > span { display: grid; min-width: 0; gap: 3px; }.cat-rhythm-bubble small { color: #c7d8be; font: 10px/1.4 system-ui, sans-serif; }.cat-rhythm-bubble button { flex: 0 0 36px; width: 36px; height: 36px; border: 0; border-radius: 50%; color: inherit; background: #ffffff12; font-size: 23px; }.cat-rhythm-bubble button:focus-visible { outline: 2px solid #dceacb; }
.object-note { position: absolute; top: 16px; right: 16px; z-index: 3; display: flex; max-width: calc(100% - 32px); border: 1px solid #e2e7ce33; border-radius: 5px; color: #eeedde; background: #24362ee8; box-shadow: 0 8px 24px #091a1326; }
.object-note button { border: 0; background: transparent; color: inherit; cursor: pointer; min-height: 44px; }
.object-note-read { display: grid; gap: 3px; padding: 10px 13px; text-align: left; font: 13px/1.4 'Songti SC', SimSun, serif; }
.object-note-read small { color: #bec9b5; font-size: 10px; line-height: 1.4; }
.object-note-dismiss { display: grid; place-items: center; min-width: 44px; padding: 8px; border-left: 1px solid #e2e7ce19 !important; }
.object-note button:focus-visible { outline: 2px solid #c3e1cb; outline-offset: 2px; }
.object-note button:hover { background: #f3f0dc12; }
.is-walk .object-note { top: calc(max(20px, env(safe-area-inset-top)) + 88px); right: max(18px, env(safe-area-inset-right)); }
@media (max-height: 539px) { .object-note { top: 8px; right: 8px; }.object-note-read { padding-block: 6px; } }
@media (max-height: 539px) and (min-width: 480px) { .is-walk .object-note { top: calc(max(12px, env(safe-area-inset-top)) + 72px); } }
.nest-page {
  --nest-surface: rgba(19, 29, 31, 0.75);
  position: relative;
  z-index: 1;
  height: 100vh;
  height: 100dvh;
  min-height: 420px;
  overflow: hidden;
  background: rgba(4, 9, 12, 0.65);
  color: #edf3f0;
  letter-spacing: 0;
}

.nest-page.is-overview { --nest-extra-row: 0px; }

.nest-top {
  position: absolute;
  z-index: 3;
  top: max(28px, env(safe-area-inset-top));
  left: max(40px, env(safe-area-inset-left));
  right: max(40px, env(safe-area-inset-right));
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  align-items: center;
  gap: 20px;
}

.nest-top-tools { display: flex; gap: 8px; justify-content: flex-end; }
.nest-top-start { display: flex; gap: 8px; }
.nest-top .station-trigger .nest-tooltip { left: 0; right: auto; }

.nest-heading {
  text-align: center;
}

.nest-heading h1 {
  font-size: 24px;
  line-height: 1.5;
  font-weight: 500;
}

.nest-heading p {
  margin-top: 4px;
  color: rgba(227, 237, 231, 0.55);
  font-size: 13px;
}

.spot-picker {
  position: relative;
  display: inline-flex;
  align-items: center;
  margin-top: 5px;
  color: #f1f4ee;
}

.spot-picker select {
  appearance: none;
  min-width: 116px;
  min-height: 44px;
  padding: 7px 32px 7px 14px;
  border: 1px solid rgba(237, 243, 240, 0.2);
  border-radius: 6px;
  background: rgba(18, 27, 29, 0.78);
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-align: center;
  cursor: pointer;
  backdrop-filter: blur(12px);
}

.spot-picker option { background: #192522; color: #edf3f0; }
.spot-picker svg { position: absolute; right: 8px; pointer-events: none; }

.hotspots-toggle { position: absolute; z-index: 3; left: 12px; bottom: 12px; display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 72px; min-height: 44px; padding: 8px 10px; border: 1px solid #ffffff38; border-radius: 22px; background: #13201eeb; color: #fff; font-size: 12px; cursor: pointer; touch-action: manipulation; }
.hotspots-toggle[aria-pressed='true'] { border-color: #ffffff99; background: #354c42ed; }
.hotspots-toggle:active { background: #496158; }
.hotspots-toggle:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.is-walk .hotspots-toggle { top: calc(max(20px, env(safe-area-inset-top)) + 100px); bottom: auto; left: max(12px, env(safe-area-inset-left)); }
/* Labels stay inside the original 44px hit target on every pointer type.
   Absolute tooltips remain supplemental, so narrow rows cannot collide. */
.nest-controls .nest-icon, .nest-top .nest-icon { box-sizing: border-box; grid-template-rows: 18px 14px; align-content: center; row-gap: 1px; padding: 3px 0; border-radius: 12px; }
.nest-controls .nest-icon > svg, .nest-top .nest-icon > svg { width: 18px; height: 18px; }
.tool-label { display: block; max-width: 100%; font-size: 11px; line-height: 14px; font-weight: 500; white-space: nowrap; color: inherit; }
.nest-controls .state-dot { top: 4px; right: 6px; bottom: auto; }

.nest-stage {
  position: absolute;
  inset: calc(max(28px, env(safe-area-inset-top)) + 84px) 0 calc(max(28px, env(safe-area-inset-bottom)) + 124px);
  outline-offset: -8px;
}

.nest-canvas {
  display: block;
  width: 100%;
  height: 100%;
  opacity: 0;
  touch-action: none;
  cursor: grab;
  outline-offset: -6px;
}

.nest-canvas.is-ready {
  opacity: 1;
}

.has-hover .nest-canvas {
  cursor: pointer;
}

.is-dragging .nest-canvas {
  cursor: grabbing;
}

.scene-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  font-size: 14px;
  color: rgba(237, 243, 240, 0.72);
}

.loading-mark {
  width: 24px;
  height: 24px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-top-color: #c2d8cd;
  border-radius: 50%;
  animation: waiting 1s linear infinite;
}

@keyframes waiting { to { transform: rotate(360deg); } }

.retry-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: var(--nest-surface);
  cursor: pointer;
}

.nest-icon {
  position: relative;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 50%;
  background: transparent;
  color: rgba(237, 243, 240, 0.7);
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.18s, color 0.18s, transform 0.18s var(--ease-soft);
}

.nest-top .nest-icon {
  border-color: rgba(237, 243, 240, 0.12);
  background: rgba(18, 27, 29, 0.55);
  backdrop-filter: blur(12px);
}

.nest-icon[aria-pressed='true'] {
  color: #f2dfb5;
  background: rgba(242, 223, 181, 0.09);
}

.nest-icon:disabled {
  opacity: 0.4;
}

.nest-tooltip {
  position: absolute;
  z-index: 5;
  bottom: calc(100% + 10px);
  left: 50%;
  transform: translate(-50%, 3px);
  width: max-content;
  max-width: 180px;
  padding: 5px 9px;
  font-size: 12px;
  line-height: 1.4;
  color: #edf3f0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: #152022;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 0.15s, transform 0.15s;
}

.nest-top .nest-tooltip {
  top: calc(100% + 10px);
  bottom: auto;
  right: 0;
  left: auto;
  transform: translateY(3px);
}

.nest-top .back-link .nest-tooltip {
  left: 0;
  right: auto;
}

.nest-icon:focus-visible .nest-tooltip {
  opacity: 1;
  visibility: visible;
}

.nest-controls {
  position: absolute;
  z-index: 3;
  bottom: max(28px, env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  max-width: calc(100% - 24px);
}

.view-switch {
  display: grid;
  grid-template-columns: repeat(3, 84px);
  padding: 4px;
  gap: 4px;
  border: 1px solid rgba(237, 243, 240, 0.14);
  border-radius: 28px;
  background: var(--nest-surface);
  backdrop-filter: blur(20px);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.14), inset 0 1px rgba(255, 255, 255, 0.06);
}

.view-switch button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 10px;
  border: 0;
  border-radius: 24px;
  background: transparent;
  color: rgba(237, 243, 240, 0.58);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

.view-switch button[aria-pressed='true'] {
  color: #edf3f0;
  background: rgba(195, 218, 204, 0.15);
  box-shadow: inset 0 1px rgba(255, 255, 255, 0.08);
}

.view-switch button:disabled {
  cursor: wait;
}

.interaction-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.is-overview .interaction-row { width: auto; max-width: none; flex-wrap: nowrap; }

.tool-divider {
  width: 1px;
  height: 18px;
  margin: 0 5px;
  background: rgba(237, 243, 240, 0.16);
}

.state-dot {
  position: absolute;
  bottom: 5px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
}

.state-dot.is-on { background: #b8d6c8; }

.object-label {
  position: absolute;
  bottom: calc(100% + 14px);
  padding: 3px 9px;
  border-radius: 4px;
  color: #e2ede7;
  background: rgba(18, 27, 29, 0.8);
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
}

.walk-joystick {
  position: absolute;
  z-index: 3;
  left: max(28px, env(safe-area-inset-left));
  bottom: max(28px, env(safe-area-inset-bottom));
  width: 120px;
  height: 120px;
}

.joystick-bg {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: rgba(19, 29, 31, 0.28);
  border: 1px solid rgba(237, 243, 240, 0.22);
  backdrop-filter: blur(3px);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  cursor: grab;
}

.joystick-bg:active {
  cursor: grabbing;
}

.joystick-knob {
  position: absolute;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(180, 214, 200, 0.3);
  border: 2px solid rgba(180, 214, 200, 0.6);
  left: 50%;
  top: 50%;
  margin-left: -22px;
  margin-top: -22px;
  transition: transform 0.05s linear;
}

.room-actions {
  position: relative;
  z-index: 5;
  flex: 0 0 44px;
}

.actions-toggle {
  border-color: rgba(237, 243, 240, 0.22);
  background: var(--nest-surface);
  color: #edf3f0;
  backdrop-filter: blur(12px);
}

.actions-toggle .nest-tooltip { left: auto; right: 0; transform: translateY(3px); }

.actions-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 12px);
  width: 188px;
  max-height: calc(100dvh - 292px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
  border: 1px solid rgba(237, 243, 240, 0.2);
  border-radius: 8px;
  background: rgba(19, 29, 31, 0.97);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}

.actions-panel button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #edf3f0;
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}

.actions-panel button svg { flex: 0 0 20px; color: #fff; }
.room-time-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; padding: 4px; border-block: 1px solid #ffffff26; }
.room-time-options > span { grid-column: 1 / -1; padding: 4px; color: #d1ded7; font-size: 12px; }
.room-time-options button { justify-content: center; padding: 6px 2px; text-align: center; }
.room-time-options button[aria-pressed='true'] { background: #ffffff24; outline: 1px solid #ffffff80; outline-offset: -2px; }
.room-ambience-favorites { display: grid; gap: 4px; padding: 6px 4px; border-bottom: 1px solid #ffffff26; }
.room-ambience-favorites span { color: #d1ded7; font-size: 12px; line-height: 1.5; }
.ambience-option { display: grid; grid-template-columns: minmax(0, 1fr) 56px; gap: 4px; }
.room-ambience-favorites button { justify-content: center; min-width: 0; gap: 3px; padding: 4px 2px; font-size: 12px; text-align: center; }
.room-ambience-favorites button[aria-pressed='true'] { background: #ffffff24; outline: 1px solid #ffffff80; outline-offset: -2px; }
.favorite-toggle svg { width: 15px; height: 15px; }
.favorite-apply-list { display: flex; flex-wrap: wrap; gap: 4px; }
.favorite-apply-list span { flex-basis: 100%; }
.favorite-apply-list button { flex: 1 1 60px; width: auto; }
.room-ambience-share { margin-top: 6px; border-top: 1px solid #ffffff26; padding-top: 6px; font-size: 11px; }
.room-ambience-share summary { min-height: 36px; align-content: center; cursor: pointer; }
.room-ambience-share label { display: block; margin-top: 6px; color: #d1ded7; }
.room-ambience-share input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 36px; margin-top: 3px; padding: 4px 6px; font-size: 11px; }
.room-ambience-share > p { margin: 6px 0; color: #d1ded7; font-size: 11px; overflow-wrap: anywhere; }
.room-ambience-share button { min-height: 36px; font-size: 11px; }
.favorite-apply-option { display: grid; grid-template-columns: minmax(0, 1fr) 48px 48px; gap: 4px; }
.favorite-apply-option > button { justify-content: center; width: auto; min-width: 0; padding-inline: 2px; font-size: 12px; }
.favorite-apply-option > button:disabled { opacity: .52; }
.favorite-apply-option > button:focus-visible { outline: 2px solid #fff1cf; outline-offset: 2px; }
.favorite-apply-option > button[aria-pressed='true'] { background: #ffffff24; outline: 1px solid #ffffff80; outline-offset: -2px; }
@media (max-width: 380px) { .favorite-apply-option { grid-template-columns: minmax(0, 1fr) 44px 44px; gap: 2px; } .favorite-apply-option > button { font-size: 11px; } }
.ambience-combos { display: grid; gap: 4px; padding-top: 5px; border-top: 1px solid #ffffff1c; }
.ambience-combos span, .ambience-combos small { color: #d1ded7; font-size: 12px; }
.favorite-combo-actions { display: flex; flex-wrap: wrap; gap: 4px; }
.favorite-combo-actions button { flex: 1 1 90px; width: auto; }
.room-ambience-rotation { display: grid; gap: 4px; }
.room-ambience-rotation small { font-size: 12px; line-height: 1.5; color: #d1ded7; }
.rotation-plan-options, .rotation-options { display: flex; flex-wrap: wrap; gap: 4px; }
.rotation-plan-options button { flex: 1 1 90px; width: auto; }
.rotation-options button { flex: 1 1 52px; width: auto; }
.favorite-notice { margin: 0; color: #ffe1b0; font-size: 12px; line-height: 1.4; }
.room-ambience-suggestion { display: grid; gap: 3px; padding-top: 5px; border-top: 1px solid #ffffff1c; }
.room-ambience-suggestion button { color: #fff1cf; background: #c99a4b2e; }
.actions-panel button:hover, .actions-panel button:focus-visible { background: rgba(237, 243, 240, 0.1); }
.actions-panel button[aria-pressed='true'] svg { color: #e6ba9d; }
.room-audio, .room-growth-panel, .room-local-feature, .room-ambience-favorites, .toy-feedback, .room-diary, .feature-status { grid-column: 1 / -1; min-width: 0; }
.seasonal-cat-note { margin: 0; padding: 4px 8px; color: #d1ded7; font-size: 12px; line-height: 1.5; }
.feature-status { margin: 4px; color: #edf3f0; font-size: 12px; }
.room-audio { padding: 4px 0; }
.toy-feedback { margin: 0; padding: 4px 8px; font-size: 12px; color: #e6ba9d; }
.toy-feedback.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }

.nest-feedback {
  position: absolute;
  z-index: 4;
  left: 50%;
  top: calc(max(28px, env(safe-area-inset-top)) + 100px);
  transform: translateX(-50%);
  max-width: calc(100% - 40px);
  pointer-events: none;
  text-align: center;
  font-size: 13px;
  line-height: 1.6;
}

.nest-feedback span {
  display: block;
  padding: 8px 14px;
  border: 1px solid rgba(237, 243, 240, 0.16);
  border-radius: 6px;
  background: rgba(19, 29, 31, 0.9);
  color: #edf3f0;
  backdrop-filter: blur(16px);
}

.nest-page.is-walk::before {
  content: '';
  position: absolute;
  z-index: 2;
  inset: 0 0 auto;
  height: 160px;
  background: linear-gradient(rgba(8, 17, 17, 0.7), transparent);
  pointer-events: none;
}

.nest-page.is-walk .nest-stage { inset: 0; }
.is-walk .nest-heading { text-shadow: 0 2px 12px rgba(0, 0, 0, 0.55); }
.is-walk .nest-heading h1 { font-size: 20px; }
.is-walk .interaction-row {
  padding: 4px;
  border: 1px solid rgba(237, 243, 240, 0.14);
  border-radius: 28px;
  background: var(--nest-surface);
  backdrop-filter: blur(20px);
}

.is-walk .nest-controls .nest-icon { color: #edf3f0; }
.is-walk .nest-controls .nest-icon[aria-pressed='true'] { color: #f2dfb5; }

@media (max-width: 1000px) {
  .is-walk .nest-controls { flex-direction: column; gap: 10px; }
  .walk-joystick { bottom: calc(max(22px, env(safe-area-inset-bottom)) + 142px + var(--nest-extra-row, 0px)); }
  .actions-panel { bottom: calc(100% + 12px); }
}

@media (hover: hover) and (pointer: fine) {
  .nest-icon:not(:disabled):hover { background: rgba(237, 243, 240, 0.08); color: #fff; transform: translateY(-2px); }
  .nest-icon:hover .nest-tooltip { opacity: 1; visibility: visible; }
  .view-switch button:not(:disabled):hover { color: #fff; }
}

.nest-icon:not(:disabled):active { transform: scale(0.94); }

@media (min-width: 760px) and (min-height: 501px) {
  .nest-stage {
    top: calc(max(28px, env(safe-area-inset-top)) + 72px);
    bottom: calc(max(28px, env(safe-area-inset-bottom)) + 72px);
  }
  .nest-controls { flex-direction: row; gap: 24px; }
  .object-label { left: 50%; transform: translateX(-50%); }
  .is-walk .nest-controls { gap: 18px; }
}

@media (min-width: 760px) and (max-width: 1000px) and (min-height: 501px) {
  .is-walk .nest-controls { flex-direction: column; gap: 10px; }
}

@media (max-width: 600px) {
  .walk-joystick { left: max(16px, env(safe-area-inset-left)); width: 104px; height: 104px; }
  .nest-top { top: max(22px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left)); right: max(10px, env(safe-area-inset-right)); grid-template-columns: max-content minmax(0, 1fr) max-content; gap: 4px; }
  .nest-top-tools, .nest-top-start { gap: 0; }
  .spot-picker select { min-width: min(116px, 100%); max-width: 100%; }
  .spot-picker { max-width: 100%; }
  .nest-heading h1 { font-size: 20px; }
  .nest-heading p { font-size: 12px; }
  .nest-stage { inset: calc(max(22px, env(safe-area-inset-top)) + 78px) 0 calc(max(22px, env(safe-area-inset-bottom)) + 138px + var(--nest-extra-row, 0px)); }
  .is-overview .nest-stage { bottom: calc(max(22px, env(safe-area-inset-bottom)) + 124px); }
  .nest-controls { bottom: max(22px, env(safe-area-inset-bottom)); gap: 14px; }
  .interaction-row { gap: 2px; }
  .tool-divider { margin: 0 3px; }
  .nest-feedback { top: calc(max(22px, env(safe-area-inset-top)) + 102px); }
  .is-walk .nest-top { top: max(16px, env(safe-area-inset-top)); }
}

@media (max-width: 400px) {
  .nest-top { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-areas: "start tools" "heading heading"; row-gap: 2px; }
  .nest-top-start { grid-area: start; }
  .nest-top-tools { grid-area: tools; }
  .nest-heading { grid-area: heading; min-width: 0; }
  .nest-heading h1 { font-size: 18px; line-height: 1.2; }
  .nest-heading p { margin-top: 0; }
  .nest-stage { top: calc(max(22px, env(safe-area-inset-top)) + 124px); }
}

@media (max-width: 448px) {
  .nest-page { --nest-extra-row: 46px; }
  .interaction-row { max-width: min(100%, 228px); flex-wrap: wrap; justify-content: center; }
  .is-walk .interaction-row { max-width: min(100%, 238px); }
  .tool-divider { display: none; }
}

@media (min-width: 449px) and (max-width: 500px) {
  .nest-page.is-walk { --nest-extra-row: 46px; }
  .is-walk .interaction-row { max-width: 238px; flex-wrap: wrap; justify-content: center; }
  .is-walk .tool-divider { display: none; }
}

@media (max-width: 360px) {
  .station-prefix { display: none; }
}

@media (max-height: 650px) {
  .walk-joystick { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 136px + var(--nest-extra-row, 0px)); }
  .nest-top { top: max(12px, env(safe-area-inset-top)); }
  .nest-heading h1 { font-size: 18px; }
  .nest-heading p { margin-top: 0; }
  .nest-stage { top: calc(max(12px, env(safe-area-inset-top)) + 64px); bottom: calc(max(12px, env(safe-area-inset-bottom)) + 122px + var(--nest-extra-row, 0px)); }
  .nest-controls { bottom: max(12px, env(safe-area-inset-bottom)); gap: 6px; }
  .nest-feedback { top: calc(max(12px, env(safe-area-inset-top)) + 95px); }
}

@media (max-height: 500px) and (min-width: 480px) {
  .walk-joystick { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 24px); left: max(16px, env(safe-area-inset-left)); width: 104px; height: 104px; }
  .nest-page { min-height: 320px; }
  .nest-stage { inset: calc(max(12px, env(safe-area-inset-top)) + 53px) env(safe-area-inset-right) calc(max(12px, env(safe-area-inset-bottom)) + 66px) env(safe-area-inset-left); }
  .is-overview .nest-stage { top: max(28px, env(safe-area-inset-top)); bottom: calc(max(12px, env(safe-area-inset-bottom)) + 44px); }
  .nest-controls { bottom: max(12px, env(safe-area-inset-bottom)); width: max-content; flex-direction: row; gap: 12px; max-width: calc(100% - max(12px, env(safe-area-inset-left)) - max(12px, env(safe-area-inset-right))); }
  .view-switch { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 272px; min-width: 176px; }
  .view-switch button { gap: 6px; padding-inline: 6px; }
  .interaction-row { max-width: 100%; flex-wrap: nowrap; justify-content: center; gap: 2px; }
  .is-walk .interaction-row { width: 238px; flex-wrap: wrap; }
  .tool-divider { display: none; }
  .is-walk .nest-controls { left: auto; right: max(18px, env(safe-area-inset-right)); width: 272px; transform: none; flex-direction: column; gap: 6px; }
  .actions-panel { bottom: calc(100% + 6px); right: 0; width: min(504px, calc(100vw - 80px)); max-height: calc(100dvh - 160px); padding: 4px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .room-time-options { grid-column: span 2; }
  .room-time-options > span { text-align: center; }
  .actions-panel button { flex-direction: column; justify-content: center; gap: 2px; min-height: 44px; padding: 2px; font-size: 12px; line-height: 16px; text-align: center; }
  .actions-panel button svg { width: 18px; height: 18px; flex: 0 0 18px; }
  .nest-feedback { top: calc(max(12px, env(safe-area-inset-top)) + 86px); }
  .is-walk .nest-heading h1 { font-size: 18px; }
  .spot-picker { margin-top: 0; }
}

@media (max-height: 500px) and (min-width: 480px) and (max-width: 759px) {
  .nest-page:not(.is-overview):not(.is-walk) .nest-stage { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 104px); }
  .interaction-row { width: 228px; flex: 0 0 auto; flex-wrap: wrap; }
}

@media (max-width: 400px) and (max-height: 650px) {
  .nest-stage { top: calc(max(12px, env(safe-area-inset-top)) + 124px); }
}

@media (prefers-reduced-motion: reduce) {
  .nest-icon:not(:disabled):hover,
  .nest-icon:not(:disabled):active { transform: none; }
  .loading-mark { animation: none; }
  .nest-icon, .nest-tooltip, .view-switch button { transition: none; }
}
</style>
