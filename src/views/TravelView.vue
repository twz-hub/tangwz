<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'
import PageNav from '@/components/PageNav.vue'
import DatePicker from '@/components/DatePicker.vue'
import { downloadTravelOfflinePack } from '@/utils/travelOfflinePack'

import Lightbox from '@/components/Lightbox.vue'
// 路线图集异步加载：其样式不计入 TravelView 首访闭包预算，解锁后才渲染
const TravelRouteAtlas = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelRouteAtlas))
const TravelMapAggregation = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelMapAggregation))
const TravelEditorStyles = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelEditorStyles))
const TripPlannerPanel = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TripPlannerPanel))
const TravelBudgetCalc = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelBudgetCalc))
const TravelStoryPlayer = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelStoryPlayer))
const TravelRouteAnimator = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelRouteAnimator))
const TravelPhotoWall = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelPhotoWall))
const TravelFootprintStats = defineAsyncComponent(() => import('@/components/travel/asyncPanels').then((m) => m.TravelFootprintStats))

import { coupleCheckAuth, type CoupleAuthor } from '@/lib/api'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import {
  listTrips, createTrip, updateTrip, deleteTrip, importTripTodo, archiveTripJournal,
  listPlaces, getPlace, createPlace, updatePlace, deletePlace, buildTravelShareText, buildTravelShareCardData,
  type Trip, type TripInput, type Place, type PlaceInput, type PlaceSummary, type TravelShareTemplate,
} from '@/lib/couple-travel'
import { buildTravelStorySlides, type TravelStorySlide } from '@/lib/travel-story'
import { fileToPhotoDataUrl, HttpError, imageFilesFrom, safeStorage } from '@/utils'
import { createCoupleAuthStorage } from '@/lib/couple-auth-storage'

const authStorage = createCoupleAuthStorage(safeStorage)
const route = useRoute()
const profile = useCoupleProfile()
const author = ref<CoupleAuthor | null>(null)
const token = ref('')
const candidate = ref('')
const unlockInput = ref<HTMLInputElement | null>(null)
const authenticating = ref(false)
const authError = ref('')
const tab = ref<'plans' | 'places' | 'planner'>(route.query.view === 'places' ? 'places' : route.query.view === 'planner' ? 'planner' : 'plans')
const trips = ref<Trip[]>([])
const tripsMore = ref(false)
const tripsLoaded = ref(false)
const places = ref<PlaceSummary[]>([])
const placesMore = ref(false)
const placesLoaded = ref(false)
const loading = ref(false)
const busy = ref(false)
const imageBusy = ref(false)
const error = ref('')
const notice = ref('')
const tripEditor = ref(false)
const editingTrip = ref<Trip | null>(null)
const selectedTripId = ref<number | null>(null)
const placeEditor = ref(false)
const editingPlace = ref<Place | null>(null)
const selectedPlace = ref<Place | null>(null)
const archiveOpen = ref(false)
const archiveBook = ref<'diary' | 'album'>('diary')
const archiveContent = ref('')
const archivePhotos = ref<PlaceInput['photos']>([])
const lightbox = ref<{ images: string[]; index: number } | null>(null)
const storyState = shallowRef<{ title: string; slides: TravelStorySlide[]; opener: HTMLElement } | null>(null)
const posterOpen = ref(false)
const posterCanvas = ref<HTMLCanvasElement | null>(null)
const posterCloseButton = ref<HTMLButtonElement | null>(null)
const shareCardOpen = ref(false)
const previewOpen = computed(() => Boolean(storyState.value || lightbox.value || posterOpen.value || shareCardOpen.value))
const shareCloseButton = ref<HTMLButtonElement | null>(null)
const shareTemplate = ref<TravelShareTemplate>('summary')
const shareIncludeItinerary = ref(true)
const shareIncludeChecklist = ref(false)
const shareNote = ref('')
const shareCardData = computed(() => selectedTrip.value
  ? buildTravelShareCardData(selectedTrip.value, [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'])
  : null)
const sharePreviewText = computed(() => selectedTrip.value
  ? buildTravelShareText(selectedTrip.value, [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'], {
    template: shareTemplate.value,
    includeItinerary: shareIncludeItinerary.value,
    includeChecklist: shareIncludeChecklist.value,
    customNote: shareNote.value,
  })
  : '')
const placesYear = ref('all')
const placesCity = ref('all')
const LINKED_CITY_KEY = 'tangwz:travel-linked-city'
function readLinkedCity(): string {
  try {
    if (typeof sessionStorage === 'undefined') return 'all'
    const saved = sessionStorage.getItem(LINKED_CITY_KEY)?.trim()
    return saved || 'all'
  } catch {
    return 'all'
  }
}
const linkedCity = ref<string>(readLinkedCity())
function setLinkedCity(city: string) {
  const next = city.trim() || 'all'
  linkedCity.value = next
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (next === 'all') sessionStorage.removeItem(LINKED_CITY_KEY)
      else sessionStorage.setItem(LINKED_CITY_KEY, next)
    }
  } catch {
    // ignore storage errors
  }
}
function clearLinkedCity() {
  setLinkedCity('all')
}
const linkedTrips = computed(() => {
  if (linkedCity.value === 'all') return trips.value
  const target = linkedCity.value.trim().toLowerCase()
  return trips.value.filter((trip) => trip.destination.trim().toLowerCase() === target)
})
function locateTripOnMap(trip: Trip) {
  chooseTrip(trip)
  if (trip.destination.trim()) {
    setLinkedCity(trip.destination.trim())
  }
}
const dragTarget = ref<'place' | 'archive' | null>(null)
const tripBaseline = ref('')
const placeBaseline = ref('')
let alive = true
let generation = 0
let actionId = 0
let draftOwner: CoupleAuthor | null = null
let tripsOffset = 0
let placesOffset = 0
let listController: AbortController | undefined
let detailController: AbortController | undefined

const DAY_MS = 86_400_000
function today(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
function parseIsoDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const ms = Date.UTC(y, m - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
  return ms
}
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const emptyTrip = (): TripInput => ({ title: '', destination: '', start_date: today(), end_date: today(), status: 'planning', itinerary: [], checklist: [] })
const emptyPlace = (): PlaceInput => ({ name: '', city: '', visited_on: today(), note: '', photos: [] })
const tripForm = ref<TripInput>(emptyTrip())
const placeForm = ref<PlaceInput>(emptyPlace())
const selectedTrip = computed(() => trips.value.find((trip) => trip.id === selectedTripId.value) ?? null)
type PendingDelete = { target: 'trip' | 'place'; id: number; version: number; trigger: HTMLElement | null }
const deleteTarget = shallowRef<PendingDelete | null>(null)
const deletePanel = ref<HTMLElement | null>(null)
const planningTrip = computed(() => trips.value.find((trip) => trip.status === 'planning'))
const working = computed(() => busy.value || imageBusy.value || loading.value)
const tripDirty = computed(() => tripEditor.value && JSON.stringify(tripForm.value) !== tripBaseline.value)
const placeDirty = computed(() => placeEditor.value && JSON.stringify(placeForm.value) !== placeBaseline.value)
const archiveDirty = computed(() => Boolean(archiveContent.value.trim() || archivePhotos.value.length))
const years = computed(() => [...new Set(places.value.map((place) => place.visited_on.slice(0, 4)))].sort().reverse())
const cities = computed(() => [...new Set(places.value.map((place) => place.city.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')))
const filteredPlaces = computed(() => places.value.filter((place) =>
  (placesYear.value === 'all' || place.visited_on.startsWith(placesYear.value))
  && (placesCity.value === 'all' || place.city.trim() === placesCity.value),
))
const hasActivePlaceFilter = computed(() => placesYear.value !== 'all' || placesCity.value !== 'all')
const sortedItinerary = computed(() => selectedTrip.value
  ? [...selectedTrip.value.itinerary].sort((a, b) => a.date.localeCompare(b.date))
  : [])
const checklistStats = computed(() => {
  const list = selectedTrip.value?.checklist ?? []
  const done = list.filter((item) => item.done).length
  const total = list.length
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
})
const tripDays = (trip: Trip): number | null => {
  const start = parseIsoDate(trip.start_date)
  const end = parseIsoDate(trip.end_date)
  if (start === null || end === null || end < start) return null
  return Math.round((end - start) / DAY_MS) + 1
}
const dayLabel = (trip: Trip, date: string): string => {
  const start = parseIsoDate(trip.start_date)
  const current = parseIsoDate(date)
  if (start === null || current === null) return '日程'
  const diff = Math.round((current - start) / DAY_MS) + 1
  return diff >= 1 && diff <= 99 ? `Day ${diff}` : '日程'
}
const authorName = (who: string): string => who === 'lixq' ? profile.value?.name2 || 'Lixq' : profile.value?.name1 || 'Tangwz'
const paths = {
  plus: 'M12 5v14M5 12h14', edit: 'm4 16 11-11 4 4L8 20H4v-4zM13 7l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  close: 'M6 6l12 12M18 6 6 18', lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  photo: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8h.01',
  book: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
  check: 'm5 12 4 4L19 6', save: 'M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8',
  calendar: 'M7 2v2M17 2v2M3.5 8.5h17M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
}
const newId = (): string => crypto.randomUUID()
let posterRestoreFocus: HTMLElement | null = null
let shareRestoreFocus: HTMLElement | null = null

function activeFocusableElement(): HTMLElement | null {
  const active = document.activeElement
  return active && typeof (active as HTMLElement).focus === 'function' ? active as HTMLElement : null
}

function restoreFocus(target: HTMLElement | null): void {
  if (target && target.isConnected !== false) target.focus({ preventScroll: true })
}
function beginDelete(target: 'trip' | 'place', event?: Event): void {
  const record = target === 'trip' ? selectedTrip.value : selectedPlace.value
  if (working.value || !record || record.author !== author.value) return
  const trigger = event?.currentTarget as HTMLElement | null | undefined
  deleteTarget.value = { target, id: record.id, version: record.version, trigger: trigger ?? activeFocusableElement() }
}
function restoreDeleteFocus(pending: PendingDelete): void {
  if (!alive || !author.value || working.value || deleteTarget.value || !document.hasFocus()) return
  const record = pending.target === 'trip' ? selectedTrip.value : selectedPlace.value
  if (record?.id === pending.id && pending.trigger?.isConnected) restoreFocus(pending.trigger)
  else document.getElementById(pending.target === 'trip' ? 'trip-tab' : 'place-tab')?.focus({ preventScroll: true })
}
function cancelDelete(): void {
  const pending = deleteTarget.value
  if (!pending || working.value) return
  const current = generation
  const active = document.activeElement
  deleteTarget.value = null
  if (deletePanel.value?.contains(active)) void nextTick(() => {
    if (current === generation && (document.activeElement === active || document.activeElement === document.body)) restoreDeleteFocus(pending)
  })
}
function trapDialogTab(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return
  const current = event.currentTarget
  const dialog = current && typeof (current as HTMLElement).matches === 'function' && (current as HTMLElement).matches('[data-travel-focus-dialog]')
    ? current as HTMLElement
    : document.querySelector<HTMLElement>('[data-travel-focus-dialog]')
  if (!dialog) return
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
    .filter(element => element.isConnected !== false && element.getAttribute('aria-hidden') !== 'true')
  if (focusable.length === 0) {
    event.preventDefault()
    return
  }
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement
  if (!dialog.contains(active) || event.shiftKey && active === first) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus({ preventScroll: true })
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus({ preventScroll: true })
  }
}

function stopRequests(): void { listController?.abort(); detailController?.abort(); generation++; actionId++; loading.value = false; busy.value = false; imageBusy.value = false; authenticating.value = false }
function resetTransientPreviews(): void {
  storyState.value = null
  posterOpen.value = false
  shareCardOpen.value = false
  deleteTarget.value = null
  dragTarget.value = null
  posterRestoreFocus = null
  shareRestoreFocus = null
  shareTemplate.value = 'summary'
  shareIncludeItinerary.value = true
  shareIncludeChecklist.value = false
  shareNote.value = ''
}
function clearPrivate(): void {
  stopRequests()
  trips.value = []; places.value = []; tripsLoaded.value = false; placesLoaded.value = false; tripsMore.value = false; placesMore.value = false
  selectedTripId.value = null; selectedPlace.value = null; editingTrip.value = null; editingPlace.value = null
  tripEditor.value = false; placeEditor.value = false; archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []
  tripForm.value = emptyTrip(); placeForm.value = emptyPlace(); lightbox.value = null; deleteTarget.value = null; resetTransientPreviews()
  placesYear.value = 'all'; placesCity.value = 'all'; dragTarget.value = null
  draftOwner = null; tripsOffset = 0; placesOffset = 0
}
function focusUnlockInput(): void {
  void nextTick(() => unlockInput.value?.focus({ preventScroll: true }))
}
function lock(): void {
  if (busy.value || imageBusy.value || !canDiscard()) return
  const closePreview = previewOpen.value
  clearPrivate(); author.value = null; token.value = ''; candidate.value = ''; error.value = ''; notice.value = ''
  authStorage.clear()
  if (closePreview) focusUnlockInput()
}
function handleError(cause: unknown): void {
  if (cause instanceof HttpError && cause.status === 401) {
    const closePreview = previewOpen.value
    // Keep the editor in memory so the same author can resume after authentication.
    const archiveSource = archiveDirty.value ? selectedTrip.value : null
    draftOwner = author.value
    resetTransientPreviews()
    stopRequests(); author.value = null; token.value = ''; candidate.value = ''; authenticating.value = false; authError.value = '口令已失效，请重新解锁。尚未保存的内容仍在本页。'; error.value = ''; notice.value = ''
    trips.value = archiveSource ? [archiveSource] : []; places.value = []; selectedPlace.value = null; lightbox.value = null; tripsLoaded.value = false; placesLoaded.value = false; tripsMore.value = false; placesMore.value = false
    tripsOffset = 0; placesOffset = 0
    authStorage.clear()
    if (closePreview) focusUnlockInput()
  } else error.value = cause instanceof Error ? cause.message : '暂时未能完成，请重试'
}
async function login(saved?: string): Promise<void> {
  if (authenticating.value) return
  const value = (saved ?? candidate.value).trim()
  if (!value) { authError.value = '请输入情侣口令'; return }
  const attempt = authStorage.begin(value, saved !== undefined)
  const current = ++generation
  authenticating.value = true; authError.value = ''
  try {
    const who = await coupleCheckAuth(value)
    if (!alive || current !== generation) return
    if (!who) {
      attempt.reject()
      authError.value = '口令不对，再想想'
      return
    }
    if (attempt.stale()) {
      authError.value = '共享登录状态已变化，请重新输入情侣口令。'
      return
    }
    const previousAuthor = draftOwner
    if (previousAuthor && previousAuthor !== who && (tripDirty.value || placeDirty.value || archiveDirty.value)) {
      authError.value = '请用刚才的身份解锁，再保存尚未完成的记录。'; return
    }
    token.value = value; author.value = who; candidate.value = ''; draftOwner = who
    attempt.remember(who)
    if (tab.value === 'plans') await loadTripList()
    else await loadPlaceList()
  } catch (cause) { if (alive && current === generation) authError.value = cause instanceof Error ? cause.message : '暂时无法解锁' }
  finally { if (current === generation) authenticating.value = false }
}

function invalidateRefreshedDelete(target: 'trip' | 'place', records: readonly { id: number; version: number }[], more: boolean): void {
  const pending = deleteTarget.value
  if (pending?.target !== target) return
  const refreshed = records.find((record) => record.id === pending.id)
  if (refreshed ? refreshed.version !== pending.version : !more) deleteTarget.value = null
}
async function loadTripList(more = false): Promise<boolean> {
  if (!author.value || loading.value || more && (busy.value || imageBusy.value)) return false
  const current = generation
  const start = more ? tripsOffset : 0
  const archiveSource = archiveDirty.value ? selectedTrip.value : null
  listController?.abort(); listController = new AbortController(); loading.value = true; error.value = ''
  try {
    const result = await listTrips(token.value, start, listController.signal)
    if (!alive || current !== generation) return false
    invalidateRefreshedDelete('trip', result.trips, more)
    const known = new Set(trips.value.map((trip) => trip.id))
    trips.value = more ? [...trips.value, ...result.trips.filter((trip) => !known.has(trip.id))] : [...result.trips]
    // A retained archive draft must stay attached to its trip across a first-page refresh.
    if (!more && archiveSource && !trips.value.some((trip) => trip.id === archiveSource.id)) trips.value.push(archiveSource)
    tripsOffset = start + result.trips.length
    tripsMore.value = result.hasMore
    tripsLoaded.value = true
    if (selectedTripId.value === null || !trips.value.some((trip) => trip.id === selectedTripId.value)) {
      selectedTripId.value = planningTrip.value?.id ?? trips.value[0]?.id ?? null
    }
    return true
  } catch (cause) { if (alive && current === generation) handleError(cause); return false }
  finally { if (current === generation) loading.value = false }
}
async function loadPlaceList(more = false): Promise<boolean> {
  if (!author.value || loading.value || more && (busy.value || imageBusy.value)) return false
  const current = generation
  const start = more ? placesOffset : 0
  listController?.abort(); listController = new AbortController(); loading.value = true; error.value = ''
  try {
    const result = await listPlaces(token.value, start, listController.signal)
    if (!alive || current !== generation) return false
    invalidateRefreshedDelete('place', result.places, more)
    const selected = selectedPlace.value
    if (selected) {
      const latest = result.places.find(place => place.id === selected.id)
      if (latest ? latest.version !== selected.version : !more && !result.hasMore) selectedPlace.value = null
    }
    const known = new Set(places.value.map((place) => place.id))
    places.value = more ? [...places.value, ...result.places.filter((place) => !known.has(place.id))] : result.places
    placesOffset = start + result.places.length
    placesMore.value = result.hasMore; placesLoaded.value = true
    return true
  } catch (cause) { if (alive && current === generation) handleError(cause); return false }
  finally { if (current === generation) loading.value = false }
}
function canDiscard(): boolean {
  return !(tripDirty.value || placeDirty.value || archiveDirty.value) || window.confirm('离开会放弃尚未保存的内容，继续吗？')
}
async function changeTab(next: 'plans' | 'places' | 'planner'): Promise<void> {
  if (next === tab.value || working.value || loading.value || !canDiscard()) return
  tripEditor.value = false; placeEditor.value = false; archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []; error.value = ''; notice.value = ''; deleteTarget.value = null
  tab.value = next
  if (next === 'places' && !placesLoaded.value) await loadPlaceList()
  else if (next === 'plans' && !tripsLoaded.value) await loadTripList()
  const focusId = next === 'plans' ? 'trip-tab' : next === 'places' ? 'place-tab' : 'planner-tab'
  document.getElementById(focusId)?.focus({ preventScroll: true })
}
function chooseTrip(trip: Trip): void {
  if (working.value || !canDiscard()) return
  selectedTripId.value = trip.id; tripEditor.value = false; archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []; error.value = ''; notice.value = ''; deleteTarget.value = null
}
function editTrip(trip: Trip | null): void {
  if (working.value || !canDiscard()) return
  deleteTarget.value = null
  editingTrip.value = trip
  tripForm.value = trip ? clone({ title: trip.title, destination: trip.destination, start_date: trip.start_date, end_date: trip.end_date, status: trip.status, itinerary: trip.itinerary, checklist: trip.checklist.map(({ id, content, done }) => ({ id, content, done })) }) : emptyTrip()
  tripBaseline.value = JSON.stringify(tripForm.value); tripEditor.value = true; archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []; error.value = ''; notice.value = ''
}
function fillItineraryDays(): void {
  if (working.value || tripForm.value.itinerary.length >= 60) return
  const start = parseIsoDate(tripForm.value.start_date)
  const end = parseIsoDate(tripForm.value.end_date)
  if (start === null || end === null || end < start) {
    error.value = '请先选择有效的出发与返程日期'
    return
  }
  const days = Math.round((end - start) / DAY_MS) + 1
  if (days > 30) {
    error.value = '按日期补全最多支持 30 天内的行程'
    return
  }
  error.value = ''
  const existing = new Set(tripForm.value.itinerary.map((item) => item.date))
  for (let i = 0; i < days && tripForm.value.itinerary.length < 60; i++) {
    const date = new Date(start + i * DAY_MS).toISOString().slice(0, 10)
    if (!existing.has(date)) {
      tripForm.value.itinerary.push({ id: newId(), date, content: '' })
      existing.add(date)
    }
  }
  tripForm.value.itinerary.sort((a, b) => a.date.localeCompare(b.date))
}
function replaceTrip(trip: Trip): void {
  const pending = deleteTarget.value
  if (pending?.target === 'trip' && (pending.id !== trip.id || pending.version !== trip.version)) deleteTarget.value = null
  const index = trips.value.findIndex((old) => old.id === trip.id)
  if (index === -1) trips.value.unshift(trip)
  else trips.value.splice(index, 1, trip)
  selectedTripId.value = trip.id
}
async function saveTrip(): Promise<void> {
  if (working.value) return
  const input = clone(tripForm.value); const current = generation; const operation = ++actionId
  busy.value = true; error.value = ''; notice.value = ''
  try {
    const trip = editingTrip.value ? await updateTrip(token.value, editingTrip.value.id, input, editingTrip.value.version) : await createTrip(token.value, input)
    if (!alive || current !== generation || operation !== actionId) return
    replaceTrip(trip); tripEditor.value = false
    if (!await loadTripList()) return
    notice.value = '行程已保存'
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
async function toggleChecklist(index: number): Promise<void> {
  const trip = selectedTrip.value
  if (!trip || working.value) return
  const input: TripInput = { title: trip.title, destination: trip.destination, start_date: trip.start_date, end_date: trip.end_date, status: trip.status, itinerary: clone(trip.itinerary), checklist: trip.checklist.map(({ id, content, done }, i) => ({ id, content, done: i === index ? !done : done })) }
  const current = generation; const operation = ++actionId; busy.value = true; error.value = ''; notice.value = ''
  try { const result = await updateTrip(token.value, trip.id, input, trip.version); if (alive && current === generation) replaceTrip(result) }
  catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
function activateChecklist(index: number, event: MouseEvent): void {
  event.preventDefault()
  void toggleChecklist(index)
}
async function importTodo(itemId: string): Promise<void> {
  const trip = selectedTrip.value
  if (!trip || working.value) return
  const current = generation; const operation = ++actionId; busy.value = true; error.value = ''; notice.value = ''
  try {
    const result = await importTripTodo(token.value, trip.id, itemId, trip.version)
    if (!alive || current !== generation) return
    replaceTrip(result.trip); notice.value = result.alreadyImported ? '这项已经加入想做的事' : '已加入你的想做的事'
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
async function archiveTrip(): Promise<void> {
  const trip = selectedTrip.value
  if (!trip || working.value || trip.journal_id !== null) return
  const current = generation; const operation = ++actionId; busy.value = true; error.value = ''; notice.value = ''
  try {
    const result = await archiveTripJournal(token.value, trip.id, { version: trip.version, book: archiveBook.value, content: archiveContent.value, photos: archivePhotos.value })
    if (!alive || current !== generation) return
    replaceTrip(result.trip)
    if (result.alreadyArchived) {
      notice.value = '这个行程已存入书架，本次没有写入，草稿仍留在本页。'
      return
    }
    archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []; notice.value = '旅行回忆已存入书架'
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
function startPlace(): void {
  if (working.value || !canDiscard()) return
  deleteTarget.value = null
  editingPlace.value = null; placeForm.value = emptyPlace(); placeBaseline.value = JSON.stringify(placeForm.value)
  placeEditor.value = true; selectedPlace.value = null; error.value = ''; notice.value = ''
}
async function openPlace(item: PlaceSummary): Promise<void> {
  if (working.value || !canDiscard()) return
  deleteTarget.value = null
  const current = generation; const operation = ++actionId; detailController?.abort(); detailController = new AbortController(); busy.value = true; error.value = ''
  try {
    const result = await getPlace(token.value, item.id, detailController.signal)
    if (!alive || current !== generation || operation !== actionId) return
    selectedPlace.value = result; placeEditor.value = false
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
function editPlace(): void {
  const place = selectedPlace.value
  if (!place || working.value || !canDiscard()) return
  deleteTarget.value = null
  editingPlace.value = place; placeForm.value = clone({ name: place.name, city: place.city, visited_on: place.visited_on, note: place.note, photos: place.photos })
  placeBaseline.value = JSON.stringify(placeForm.value); placeEditor.value = true; error.value = ''; notice.value = ''
}
async function savePlace(): Promise<void> {
  if (working.value) return
  const current = generation; const operation = ++actionId; busy.value = true; error.value = ''; notice.value = ''
  try {
    const result = editingPlace.value ? await updatePlace(token.value, editingPlace.value.id, clone(placeForm.value), editingPlace.value.version) : await createPlace(token.value, clone(placeForm.value))
    if (!alive || current !== generation) return
    const { photos, ...summary } = result
    const index = places.value.findIndex((old) => old.id === result.id)
    if (index < 0) places.value.unshift(summary)
    else places.value.splice(index, 1, summary)
    places.value.sort((a, b) => b.visited_on.localeCompare(a.visited_on) || b.id - a.id)
    selectedPlace.value = result; placeEditor.value = false
    if (!await loadPlaceList()) return
    notice.value = '这一站已保存'
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (operation === actionId) busy.value = false }
}
async function removeSelected(): Promise<void> {
  const pending = deleteTarget.value
  if (working.value || !pending) return
  const { target, id, version } = pending
  const record = target === 'trip' ? selectedTrip.value : selectedPlace.value
  if (record?.id !== id || record.version !== version) { deleteTarget.value = null; return }
  if (target === 'trip' && !canDiscard()) { cancelDelete(); return }
  const active = document.activeElement
  let restore = deletePanel.value?.contains(active)
  const trackFocus = (event: FocusEvent): void => {
    if (event.target !== active && event.target !== document.body && event.target !== document.documentElement) restore = false
  }
  if (restore) document.addEventListener('focusin', trackFocus, true)
  const current = generation; const operation = ++actionId; busy.value = true; error.value = ''; notice.value = ''
  try {
    await (target === 'trip' ? deleteTrip : deletePlace)(token.value, id, version)
    if (!alive || current !== generation) return
    deleteTarget.value = null
    if (target === 'trip') {
      archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []
      trips.value = trips.value.filter((old) => old.id !== id); selectedTripId.value = planningTrip.value?.id ?? trips.value[0]?.id ?? null
      if (!await loadTripList()) return
    } else {
      places.value = places.value.filter((old) => old.id !== id); selectedPlace.value = null
      if (!await loadPlaceList()) return
    }
    if (alive && current === generation) notice.value = '记录已删除'
  } catch (cause) {
    if (!alive || current !== generation) return
    deleteTarget.value = null
    handleError(cause)
  } finally {
    if (operation === actionId) busy.value = false
    await nextTick()
    document.removeEventListener('focusin', trackFocus, true)
    if (restore && current === generation && operation === actionId) restoreDeleteFocus(pending)
  }
}
async function appendPhotoFiles(files: File[], target: 'place' | 'archive'): Promise<void> {
  if (!files.length || working.value) return
  const current = generation; const list = target === 'place' ? placeForm.value.photos : archivePhotos.value
  imageBusy.value = true; error.value = ''; notice.value = ''
  try {
    if (files.length > 4 - list.length) throw new Error('每份回忆最多夹 4 张照片，请减少后再选')
    for (const file of files) {
      if (file.size > 30_000_000) throw new Error('单张照片请小于 30 MB')
      const dataUrl = await fileToPhotoDataUrl(file)
      if (!alive || current !== generation) return
      if (dataUrl.length > 400_000) throw new Error('照片仍过大，请缩小后重试')
      list.push({ id: newId(), dataUrl, caption: '' })
    }
  } catch (cause) { if (alive && current === generation) handleError(cause) }
  finally { if (current === generation) imageBusy.value = false }
}
async function addPhotos(event: Event, target: 'place' | 'archive'): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = imageFilesFrom(input.files); input.value = ''
  await appendPhotoFiles(files, target)
}
function handlePhotoPaste(event: ClipboardEvent, target: 'place' | 'archive'): void {
  const files = imageFilesFrom(event.clipboardData?.files)
  if (!files.length) return
  event.preventDefault()
  void appendPhotoFiles(files, target)
}
function handlePhotoDrop(event: DragEvent, target: 'place' | 'archive'): void {
  dragTarget.value = null
  const files = imageFilesFrom(event.dataTransfer?.files)
  if (!files.length) return
  void appendPhotoFiles(files, target)
}
function resetPlaceFilters(): void { placesYear.value = 'all'; placesCity.value = 'all' }
watch([lightbox, posterOpen, shareCardOpen, tab, selectedPlace, placeEditor], () => {
  storyState.value = null
}, { flush: 'sync' })
function openStoryMode(place: Place, event: Event): void {
  if (previewOpen.value || !event.currentTarget) return
  const slides = buildTravelStorySlides([place])
  if (!slides.length) return
  storyState.value = { title: place.name, slides, opener: event.currentTarget as HTMLElement }
}
function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1)
  return `${out}…`
}
function renderPosterCanvas(): void {
  const canvas = posterCanvas.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = 720
  const H = 1040
  const dpr = 2
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#071315')
  bg.addColorStop(0.55, '#0b1e22')
  bg.addColorStop(1, '#081218')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Ambient glow blobs
  const glow1 = ctx.createRadialGradient(140, 140, 10, 140, 140, 280)
  glow1.addColorStop(0, 'rgba(139, 224, 196, 0.22)')
  glow1.addColorStop(1, 'rgba(139, 224, 196, 0)')
  ctx.fillStyle = glow1
  ctx.fillRect(0, 0, W, H)

  const glow2 = ctx.createRadialGradient(W - 110, H - 180, 10, W - 110, H - 180, 300)
  glow2.addColorStop(0, 'rgba(99, 102, 241, 0.18)')
  glow2.addColorStop(1, 'rgba(99, 102, 241, 0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, W, H)

  // Outer glass card
  ctx.strokeStyle = 'rgba(190, 226, 210, 0.2)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(36, 36, W - 72, H - 72, 24)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)'
  ctx.fill()
  ctx.stroke()

  // Header
  ctx.fillStyle = '#8be0c4'
  ctx.font = '600 14px system-ui, -apple-system, sans-serif'
  ctx.fillText(`${authorName('tangwz')} & ${authorName('lixq')} · TRAVEL FOOTPRINT`, 72, 92)

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 38px system-ui, -apple-system, sans-serif'
  ctx.fillText('旅行足迹海报', 72, 142)

  ctx.fillStyle = '#b9d0c4'
  ctx.font = '400 15px system-ui, -apple-system, sans-serif'
  ctx.fillText(`生成于 ${today()}`, 72, 174)

  // Stats grid (2x2)
  const totalTrips = trips.value.length
  const totalPlaces = places.value.length
  const totalCities = cities.value.length
  const totalDays = trips.value.reduce((sum, t) => sum + (tripDays(t) ?? 0), 0)
  const totalPhotos = places.value.reduce((sum, p) => sum + (p.photo_count || 0), 0)
  const stats = [
    { label: '行程计划', value: String(totalTrips), unit: '次' },
    { label: '走过城市', value: String(totalCities), unit: '座' },
    { label: '足迹站点', value: String(totalPlaces), unit: '处' },
    { label: totalDays > 0 ? '累计天数' : '珍藏照片', value: String(totalDays > 0 ? totalDays : totalPhotos), unit: totalDays > 0 ? '天' : '张' },
  ]
  const cardW = (W - 144 - 20) / 2
  const cardH = 104
  stats.forEach((item, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 72 + col * (cardW + 20)
    const y = 212 + row * (cardH + 16)
    ctx.beginPath()
    ctx.roundRect(x, y, cardW, cardH, 16)
    ctx.fillStyle = 'rgba(139, 224, 196, 0.06)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(190, 226, 210, 0.16)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = '#b9d0c4'
    ctx.font = '500 14px system-ui, -apple-system, sans-serif'
    ctx.fillText(item.label, x + 22, y + 34)

    ctx.fillStyle = '#ffffff'
    ctx.font = '700 34px system-ui, -apple-system, sans-serif'
    ctx.fillText(item.value, x + 22, y + 78)
    const valW = ctx.measureText(item.value).width
    ctx.fillStyle = '#8be0c4'
    ctx.font = '500 15px system-ui, -apple-system, sans-serif'
    ctx.fillText(item.unit, x + 28 + valW, y + 77)
  })

  // Recent destinations section
  const listTop = 474
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 18px system-ui, -apple-system, sans-serif'
  ctx.fillText('近期足迹与目的地', 72, listTop)

  const recentPlaces = places.value.slice(0, 6).map((p) => ({
    title: p.name,
    sub: p.city || '未知城市',
    date: p.visited_on,
  }))
  const recentTrips = trips.value.slice(0, 6).map((t) => ({
    title: t.title,
    sub: t.destination,
    date: t.start_date,
  }))
  const items = recentPlaces.length ? recentPlaces : recentTrips

  if (!items.length) {
    ctx.beginPath()
    ctx.roundRect(72, listTop + 24, W - 144, 120, 16)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)'
    ctx.fill()
    ctx.fillStyle = '#9cb4a8'
    ctx.font = '400 15px system-ui, -apple-system, sans-serif'
    ctx.fillText('还没有足迹记录，去记下第一站吧。', 96, listTop + 90)
  } else {
    items.forEach((item, idx) => {
      const y = listTop + 24 + idx * 72
      ctx.beginPath()
      ctx.roundRect(72, y, W - 144, 60, 12)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(190, 226, 210, 0.1)'
      ctx.stroke()

      // Dot
      ctx.beginPath()
      ctx.arc(96, y + 30, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#8be0c4'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = '600 16px system-ui, -apple-system, sans-serif'
      ctx.fillText(truncateText(ctx, item.title, 300), 116, y + 27)

      ctx.fillStyle = '#b9d0c4'
      ctx.font = '400 13px system-ui, -apple-system, sans-serif'
      ctx.fillText(truncateText(ctx, item.sub, 280), 116, y + 47)

      ctx.fillStyle = '#8be0c4'
      ctx.font = '500 13px system-ui, -apple-system, sans-serif'
      const dateW = ctx.measureText(item.date).width
      ctx.fillText(item.date, W - 96 - dateW, y + 35)
    })
  }

  // Footer
  ctx.strokeStyle = 'rgba(190, 226, 210, 0.14)'
  ctx.beginPath()
  ctx.moveTo(72, H - 104)
  ctx.lineTo(W - 72, H - 104)
  ctx.stroke()

  ctx.fillStyle = '#9cb4a8'
  ctx.font = '400 13px system-ui, -apple-system, sans-serif'
  ctx.fillText('www.tangwz.cn · 一起出发，把走过的路留在这里', 72, H - 72)
}
async function openPoster(event?: Event): Promise<void> {
  const trigger = event?.currentTarget
  posterRestoreFocus = trigger && typeof (trigger as HTMLElement).focus === 'function' ? trigger as HTMLElement : activeFocusableElement()
  posterOpen.value = true
  await nextTick()
  if (posterOpen.value) posterCloseButton.value?.focus({ preventScroll: true })
  renderPosterCanvas()
}
function closePoster(): void {
  posterOpen.value = false
  const target = posterRestoreFocus
  posterRestoreFocus = null
  restoreFocus(target)
}
function downloadPoster(): void {
  const canvas = posterCanvas.value
  if (!canvas) return
  const link = document.createElement('a')
  link.download = `travel-footprint-${today()}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
async function openShareCard(event?: Event): Promise<void> {
  if (!selectedTrip.value) return
  const trigger = event?.currentTarget
  shareRestoreFocus = trigger && typeof (trigger as HTMLElement).focus === 'function' ? trigger as HTMLElement : activeFocusableElement()
  shareCardOpen.value = true
  await nextTick()
  if (shareCardOpen.value) shareCloseButton.value?.focus({ preventScroll: true })
}
function closeShareCard(): void {
  shareCardOpen.value = false
  const target = shareRestoreFocus
  shareRestoreFocus = null
  restoreFocus(target)
}
async function copyShareCard(): Promise<void> {
  if (!selectedTrip.value) return
  const current = generation
  const template = shareTemplate.value
  error.value = ''; notice.value = ''
  const text = buildTravelShareText(
    selectedTrip.value,
    [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'],
    {
      template,
      includeItinerary: shareIncludeItinerary.value,
      includeChecklist: shareIncludeChecklist.value,
      customNote: shareNote.value,
    },
  )
  try {
    await navigator.clipboard.writeText(text)
    if (!alive || current !== generation) return
    notice.value = template === 'markdown' ? '已复制 Markdown 行程单' : '已复制旅行分享卡文案'
  } catch {
    if (!alive || current !== generation) return
    error.value = '复制失败，请手动选择复制'
  }
}
function downloadShareCardMarkdown(): void {
  if (!selectedTrip.value) return
  const md = buildTravelShareText(
    selectedTrip.value,
    [profile.value?.name1 || 'Tangwz', profile.value?.name2 || 'Lixq'],
    {
      template: 'markdown',
      includeItinerary: true,
      includeChecklist: true,
      customNote: shareNote.value,
    },
  )
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = `trip-${selectedTrip.value.id}-${selectedTrip.value.start_date}.md`
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  notice.value = '已下载 Markdown 行程单'
}
function cancelEditing(): void {
  if (working.value || !canDiscard()) return
  tripEditor.value = false; placeEditor.value = false; archiveOpen.value = false; archiveContent.value = ''; archivePhotos.value = []; error.value = ''
}
watch(() => route.query.view, (value) => { if (value === 'places' || value === 'planner') void changeTab(value) })
const linkagePlace = computed(() => typeof route.query.place === 'string' ? route.query.place.trim() : '')
const linkageDate = computed(() => typeof route.query.date === 'string' ? route.query.date.trim() : '')
const linkageHighlight = computed(() => typeof route.query.highlight === 'string' ? route.query.highlight.trim() : '')
const linkageDismissed = ref(false)
const hasLinkageQuery = computed(() => Boolean(linkagePlace.value || linkageDate.value || linkageHighlight.value))
const linkageSummary = computed(() => {
  const parts: string[] = []
  if (linkagePlace.value) parts.push(`地点「${linkagePlace.value}」`)
  if (linkageDate.value) parts.push(`日期「${linkageDate.value}」`)
  if (linkageHighlight.value) parts.push(`关键词「${linkageHighlight.value}」`)
  return parts.join(' · ')
})
function isPlaceLinkageMatch(place: { id?: string | number; name?: string; city?: string; visited_on?: string; note?: string }): boolean {
  if (!hasLinkageQuery.value || linkageDismissed.value) return false
  const p = linkagePlace.value.toLowerCase()
  const d = linkageDate.value.toLowerCase()
  const h = linkageHighlight.value.toLowerCase()
  const name = (place.name || '').toLowerCase()
  const city = (place.city || '').toLowerCase()
  const visitedOn = (place.visited_on || '').toLowerCase()
  const note = (place.note || '').toLowerCase()
  const id = String(place.id ?? '').toLowerCase()
  return Boolean(
    (p && (city.includes(p) || name.includes(p)))
    || (d && visitedOn.includes(d))
    || (h && (id === h || name.includes(h) || city.includes(h) || note.includes(h)))
  )
}
watch([linkagePlace, linkageDate, linkageHighlight], () => {
  linkageDismissed.value = false
  if (hasLinkageQuery.value && tab.value !== 'places') void changeTab('places')
}, { immediate: true })
onBeforeRouteLeave(() => !working.value && canDiscard())
const beforeUnload = (event: BeforeUnloadEvent): void => { if (tripDirty.value || placeDirty.value || archiveDirty.value || working.value) { event.preventDefault(); event.returnValue = '' } }
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  document.addEventListener('keydown', trapDialogTab, true)
  const saved = authStorage.savedToken()
  if (saved) void login(saved)
})
onBeforeUnmount(() => { alive = false; clearPrivate(); window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('keydown', trapDialogTab, true) })
</script>

<template>
  <div class="travel-page" :class="{ 'is-locked': !author }" data-private-surface>
    <main class="travel-container">
      <TravelEditorStyles v-if="!author || tripEditor || placeEditor || archiveOpen || deleteTarget" />
      <PageNav back-to="/love" back-label="情侣空间" />
      <header class="travel-heading">
        <div><p class="travel-kicker">{{ authorName('tangwz') }} &amp; {{ authorName('lixq') }}</p><h1>一起出发</h1></div>
        <div class="travel-header-actions"><button v-if="author" class="travel-poster-btn" type="button" :disabled="working" @click="openPoster">足迹海报</button><RouterLink to="/memories">年度回忆册</RouterLink><button v-if="author" class="travel-icon" type="button" aria-label="锁上出行记录" title="锁上出行记录" :disabled="busy || imageBusy" @click="lock"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.lock" /></svg></button></div>
      </header>
      <div v-if="hasLinkageQuery && !linkageDismissed" class="travel-linkage-banner" role="status" aria-live="polite">
        <span>跨页联动高亮：{{ linkageSummary }}</span>
        <button type="button" class="travel-linkage-close" aria-label="关闭跨页联动高亮提示" @click="linkageDismissed = true">关闭</button>
      </div>

      <form v-if="!author" class="travel-unlock" @submit.prevent="login()">
        <div class="travel-unlock-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path :d="paths.map" /></svg></div>
        <h2>两个人的旅程</h2>
        <p class="travel-unlock-sub">输入情侣口令，解锁旅行计划与走过的每一站</p>
        <label for="travel-token">情侣口令</label>
        <div class="form-row"><input ref="unlockInput" id="travel-token" v-model="candidate" class="field" type="password" autocomplete="current-password" :disabled="authenticating" required /><button class="travel-primary" :disabled="authenticating">{{ authenticating ? '正在解锁…' : '解锁' }}</button></div>
        <p v-if="authError" class="travel-error" role="alert">{{ authError }}</p>
      </form>

      <template v-else>
        <div class="travel-topline"><div class="travel-tabs" role="tablist" aria-label="出行记录"><button id="trip-tab" type="button" role="tab" :aria-selected="tab === 'plans'" aria-controls="trip-panel" :tabindex="tab === 'plans' ? 0 : -1" :disabled="working || loading" @click="changeTab('plans')" @keydown.right.prevent="changeTab('places')" @keydown.left.prevent="changeTab('planner')">行程计划</button><button id="place-tab" type="button" role="tab" :aria-selected="tab === 'places'" aria-controls="place-panel" :tabindex="tab === 'places' ? 0 : -1" :disabled="working || loading" @click="changeTab('places')" @keydown.left.prevent="changeTab('plans')" @keydown.right.prevent="changeTab('planner')">去过的地方</button><button id="planner-tab" type="button" role="tab" :aria-selected="tab === 'planner'" aria-controls="planner-panel" :tabindex="tab === 'planner' ? 0 : -1" :disabled="working || loading" @click="changeTab('planner')" @keydown.left.prevent="changeTab('places')" @keydown.right.prevent="changeTab('plans')">行程规划器</button></div><span>{{ authorName(author) }}</span></div>
        <p v-if="error" class="travel-error" role="alert">{{ error }} <button v-if="!working && !tripEditor && !placeEditor" class="travel-link" @click="tab === 'plans' ? loadTripList() : loadPlaceList()">重新读取</button></p>
        <p v-if="notice" class="travel-notice" role="status">{{ notice }}</p>
        <p v-if="imageBusy" class="travel-notice" role="status">正在处理照片…</p>

        <section v-if="tab === 'plans'" id="trip-panel" role="tabpanel" aria-labelledby="trip-tab">
          <div class="travel-section-head"><h2>下一次，一起去</h2><button class="travel-primary" type="button" :disabled="working || Boolean(planningTrip)" @click="editTrip(null)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.plus" /></svg>新行程</button></div>
          <p v-if="loading" class="travel-state" role="status">正在读取行程…</p>
          <form v-if="tripEditor" class="travel-editor" @submit.prevent="saveTrip">
            <h3>{{ editingTrip ? '编辑行程' : '新行程' }}</h3>
            <fieldset :disabled="working">
              <div class="travel-fields"><label>行程名称<input v-model="tripForm.title" maxlength="120" required placeholder="海边的一个周末" /></label><label>目的地<input v-model="tripForm.destination" maxlength="160" required placeholder="城市或地方" /></label></div>
              <div class="travel-fields"><DatePicker v-model="tripForm.start_date" class="field" label="出发日期" /><DatePicker v-model="tripForm.end_date" class="field" label="返程日期" /><label>状态<select v-model="tripForm.status"><option value="planning">计划中</option><option value="completed">已完成</option></select></label></div>
              <div class="travel-editor-heading"><h4>每日安排</h4><div class="travel-editor-actions"><button class="travel-link" type="button" :disabled="tripForm.itinerary.length >= 60" @click="fillItineraryDays"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.calendar" /></svg>按日期补全每日</button><button class="travel-link" type="button" :disabled="tripForm.itinerary.length >= 60" @click="tripForm.itinerary.push({ id: newId(), date: tripForm.start_date, content: '' })"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.plus" /></svg>添加安排</button></div></div>
              <div v-for="(day, index) in tripForm.itinerary" :key="day.id" class="travel-plan-row"><DatePicker v-model="day.date" class="field" :label="`安排 ${index + 1} 日期`" /><label class="travel-grow"><span class="sr-only">安排 {{ index + 1 }} 内容</span><textarea v-model="day.content" rows="2" maxlength="1000" required :aria-label="`安排 ${index + 1} 内容`" /></label><button class="travel-icon" type="button" :aria-label="`移除安排 ${index + 1}`" title="移除安排" @click="tripForm.itinerary.splice(index, 1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button></div>
              <div class="travel-editor-heading"><h4>准备清单</h4><button class="travel-link" type="button" :disabled="tripForm.checklist.length >= 60" @click="tripForm.checklist.push({ id: newId(), content: '', done: false })"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.plus" /></svg>添加准备</button></div>
              <div v-for="(item, index) in tripForm.checklist" :key="item.id" class="travel-check-edit"><input v-model="item.done" type="checkbox" :aria-label="`准备 ${index + 1} 已完成`" /><input v-model="item.content" class="travel-grow" maxlength="240" required :aria-label="`准备 ${index + 1} 内容`" /><button class="travel-icon" type="button" :aria-label="`移除准备 ${index + 1}`" title="移除准备" @click="tripForm.checklist.splice(index, 1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button></div>
              <footer class="travel-form-actions"><button class="travel-link" type="button" @click="cancelEditing">取消编辑</button><button class="travel-primary" type="submit"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.save" /></svg>{{ busy ? '保存中…' : '保存行程' }}</button></footer>
            </fieldset>
          </form>

          <div v-else class="travel-workspace">
            <div v-if="linkedCity !== 'all'" class="travel-linkage-banner" role="status">
              <span>已联动城市：<strong>{{ linkedCity }}</strong>（{{ linkedTrips.length }} 个匹配行程）</span>
              <button class="travel-link" type="button" @click="clearLinkedCity">清除联动</button>
            </div>
            <aside class="travel-index" aria-label="行程列表">
              <div v-for="trip in linkedTrips" :key="trip.id" class="travel-index-card" :class="{ 'is-linked': linkedCity !== 'all' && trip.destination.trim().toLowerCase() === linkedCity.toLowerCase(), 'is-active': trip.id === selectedTripId }">
                <button type="button" class="travel-index-item" :aria-current="trip.id === selectedTripId ? 'true' : undefined" :disabled="working" @click="locateTripOnMap(trip)"><span>{{ trip.title }}</span><small>{{ trip.destination }} · {{ trip.status === 'planning' ? '计划中' : '已完成' }}</small><time>{{ trip.start_date }}</time></button>
                <button v-if="trip.destination.trim()" type="button" class="travel-link travel-locate-btn" :disabled="working" @click.stop="locateTripOnMap(trip)">在地图中定位</button>
              </div>
              <p v-if="!linkedTrips.length && !loading" class="travel-state">{{ linkedCity !== 'all' ? `「${linkedCity}」暂无匹配行程。` : '还没有行程。' }}<button v-if="linkedCity !== 'all'" class="travel-link" type="button" @click="clearLinkedCity">查看全部</button></p>
              <button v-if="tripsMore" class="travel-link" type="button" :disabled="working" @click="loadTripList(true)">更早的行程</button>
            </aside>
            <article v-if="selectedTrip" class="travel-detail">
              <header class="travel-detail-heading"><div><span class="travel-status" :class="selectedTrip.status === 'planning' ? 'is-planning' : 'is-done'">{{ selectedTrip.status === 'planning' ? '计划中' : '已完成' }}</span><h3>{{ selectedTrip.title }}</h3><p>{{ selectedTrip.destination }}<span> · </span>{{ selectedTrip.start_date }} — {{ selectedTrip.end_date }}</p></div><div class="travel-detail-tools"><button class="travel-link" type="button" :disabled="working" @click="openShareCard">分享卡</button><button class="travel-link" type="button" :disabled="working" @click="downloadTravelOfflinePack({ trip: selectedTrip })">离线包</button><button class="travel-icon" type="button" aria-label="编辑行程" title="编辑行程" :disabled="working" @click="editTrip(selectedTrip)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.edit" /></svg></button><button v-if="selectedTrip.author === author" class="travel-icon" type="button" aria-label="删除行程" title="删除行程" :disabled="working" @click="beginDelete('trip', $event)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.trash" /></svg></button></div></header>
              <div class="travel-overview">
                <span v-if="tripDays(selectedTrip)" class="travel-chip">共 {{ tripDays(selectedTrip) }} 天</span>
                <span class="travel-chip">{{ sortedItinerary.length }} 站安排</span>
                <div class="travel-progress-wrap">
                  <span>已准备 {{ checklistStats.done }} / {{ checklistStats.total }}</span>
                  <div class="travel-progress" aria-hidden="true"><span :style="{ width: `${checklistStats.pct}%` }" /></div>
                </div>
              </div>
              <div class="travel-itinerary"><h4>每日安排</h4><TravelRouteAnimator v-if="sortedItinerary.length" :places="filteredPlaces" :trip="selectedTrip" /><p v-if="!sortedItinerary.length" class="travel-state">还没有安排。</p><ol><li v-for="day in sortedItinerary" :key="day.id"><div class="travel-stop-meta"><span class="travel-day-badge">{{ dayLabel(selectedTrip, day.date) }}</span><time>{{ day.date }}</time></div><div class="travel-stop-card"><p>{{ day.content }}</p></div></li></ol></div>
              <div class="travel-checklist"><div class="travel-editor-heading"><h4>准备清单</h4><RouterLink to="/todos" class="travel-link">想做的事</RouterLink></div><p v-if="!selectedTrip.checklist.length" class="travel-state">还没有准备事项。</p><ul><li v-for="(item, index) in selectedTrip.checklist" :key="item.id"><label><input type="checkbox" :checked="item.done" :disabled="working" @click="activateChecklist(index, $event)" /><span :class="{ done: item.done }">{{ item.content }}</span></label><button class="travel-link" type="button" :disabled="working || Boolean(item.todo_id)" @click="importTodo(item.id)">{{ item.todo_id ? '已加入' : '加入待办' }}</button></li></ul></div>
              <TravelBudgetCalc :trip-id="selectedTrip.id" :trip-title="selectedTrip.title" />
              <div v-if="selectedTrip.status === 'completed' || (selectedTrip.journal_id !== null && (archiveOpen || archiveDirty))" class="travel-archive"><p v-if="selectedTrip.journal_id" class="travel-notice">已存入书架 <RouterLink to="/nest">去翻一翻</RouterLink><button v-if="archiveOpen" class="travel-link" type="button" :disabled="working" @click="archiveOpen = false">收起草稿</button><button v-else-if="archiveDirty" class="travel-link" type="button" :disabled="working" @click="archiveOpen = true">继续编辑草稿</button></p><button v-else class="travel-link" type="button" :disabled="working" @click="archiveOpen = !archiveOpen"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.book" /></svg>{{ archiveOpen ? '收起归档' : '把这次旅行写进书里' }}</button>
                <form v-if="archiveOpen" @submit.prevent="archiveTrip" @paste="handlePhotoPaste($event, 'archive')"><fieldset :disabled="working"><label>存入哪一本<select v-model="archiveBook"><option value="diary">我们的日记</option><option value="album">照片夹</option></select></label><label>旅行感想<textarea v-model="archiveContent" rows="4" maxlength="10000" placeholder="想记住的风景、路上的小事…" /></label><div class="travel-photo-editor"><figure v-for="(photo, index) in archivePhotos" :key="photo.id"><img :src="photo.dataUrl" :alt="photo.caption || `旅行照片 ${index+1}`" /><input v-model="photo.caption" :aria-label="`旅行照片 ${index+1} 注释`" maxlength="240" /><button class="travel-icon" type="button" :aria-label="`移除旅行照片 ${index+1}`" @click="archivePhotos.splice(index,1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button></figure></div><label class="travel-upload" :class="{ 'is-drag': dragTarget === 'archive' }" @dragover.prevent="dragTarget = 'archive'" @dragleave="dragTarget = null" @drop.prevent="handlePhotoDrop($event, 'archive')"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.photo" /></svg>夹入照片 {{ archivePhotos.length }}/4 · 可粘贴或拖拽<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple :disabled="working || archivePhotos.length>=4" @change="addPhotos($event,'archive')" /></label><button class="travel-primary" type="submit" :disabled="selectedTrip.journal_id !== null">存入书架</button></fieldset></form>
              </div>
            </article>
            <div v-else class="travel-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.map" /></svg><h3>下一站，去哪里？</h3><button class="travel-link" type="button" :disabled="working" @click="editTrip(null)">写下第一个计划</button></div>
          </div>
          <TravelMapAggregation v-if="!tripEditor" :trips="trips" :places="places" :active-city="linkedCity" @filter-city="setLinkedCity($event)" />
        </section>

        <TripPlannerPanel v-else-if="tab === 'planner'" id="planner-panel" role="tabpanel" aria-labelledby="planner-tab" />

        <section v-else id="place-panel" role="tabpanel" aria-labelledby="place-tab">
          <div class="travel-section-head"><h2>一起去过的地方</h2><button class="travel-primary" type="button" :disabled="working" @click="startPlace"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.plus" /></svg>记下一站</button></div>
          <TravelRouteAtlas v-if="!placeEditor" :places="filteredPlaces" :all-places="places" :selected-id="selectedPlace?.id ?? null" :active-city="placesCity" :disabled="working" @select="openPlace" @filter-city="placesCity = $event" />
          <TravelRouteAnimator v-if="!placeEditor && (filteredPlaces.length || selectedTrip?.itinerary.length)" :places="filteredPlaces" :trip="selectedTrip" />
          <TravelMapAggregation v-if="!placeEditor" :trips="trips" :places="places" :active-city="placesCity" @filter-city="placesCity = $event" />
          <TravelFootprintStats v-if="!placeEditor" :trips="trips" :places="places" :active-city="placesCity" :author-name="authorName" @filter-city="placesCity = $event" @filter-year="placesYear = $event" />
          <TravelPhotoWall v-if="!placeEditor" :places="places" :selected-place="selectedPlace" :token="token" :disabled="working" :author-name="authorName" :linked-city="linkedCity" @update:linked-city="setLinkedCity($event)" @switch-to-plans="changeTab('plans')" @select-place="openPlace" @open-lightbox="lightbox = $event" />
          <div class="travel-place-filter"><div class="travel-filter-fields"><label>年份<select v-model="placesYear"><option value="all">全部年份</option><option v-for="year in years" :key="year" :value="year">{{ year }} 年</option></select></label><label>城市<select v-model="placesCity"><option value="all">全部城市</option><option v-for="city in cities" :key="city" :value="city">{{ city }}</option></select></label><button v-if="hasActivePlaceFilter" class="travel-link" type="button" @click="resetPlaceFilters">重置筛选</button></div><span>{{ filteredPlaces.length }} / {{ places.length }} 条记录</span></div>
          <p v-if="loading" class="travel-state" role="status">正在读取足迹…</p>
          <form v-if="placeEditor" class="travel-editor" @submit.prevent="savePlace" @paste="handlePhotoPaste($event, 'place')"><h3>{{ editingPlace ? '编辑这一站' : '记下一站' }}</h3><fieldset :disabled="working"><div class="travel-fields"><label>地点名称<input v-model="placeForm.name" maxlength="120" placeholder="那家小店、海边或一座山" required /></label><label>城市<input v-model="placeForm.city" maxlength="120" required /></label><DatePicker v-model="placeForm.visited_on" label="到访日期" class="field" /></div><label>关于那一天<textarea v-model="placeForm.note" maxlength="12000" rows="6" /></label><div class="travel-photo-editor"><figure v-for="(photo,index) in placeForm.photos" :key="photo.id"><img :src="photo.dataUrl" :alt="photo.caption || `足迹照片 ${index+1}`" /><input v-model="photo.caption" :aria-label="`足迹照片 ${index+1} 注释`" maxlength="240" placeholder="关于这一刻" /><button class="travel-icon" type="button" :aria-label="`移除足迹照片 ${index+1}`" @click="placeForm.photos.splice(index,1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button></figure></div><label class="travel-upload" :class="{ 'is-drag': dragTarget === 'place' }" @dragover.prevent="dragTarget = 'place'" @dragleave="dragTarget = null" @drop.prevent="handlePhotoDrop($event, 'place')"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.photo" /></svg>夹入照片 {{ placeForm.photos.length }}/4 · 可粘贴或拖拽<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple :disabled="working || placeForm.photos.length >= 4" @change="addPhotos($event,'place')" /></label><footer class="travel-form-actions"><button class="travel-link" type="button" @click="cancelEditing">取消编辑</button><button class="travel-primary" type="submit">{{ busy ? '保存中…' : '保存这一站' }}</button></footer></fieldset></form>
          <div v-else class="travel-workspace">
            <aside class="travel-index" aria-label="旅行足迹"><a v-for="place in filteredPlaces" :key="place.id" :href="`#place-${place.id}`" class="travel-index-item" :class="{ 'is-disabled': working, 'is-linkage-highlight': isPlaceLinkageMatch(place) }" :aria-current="place.id === selectedPlace?.id ? 'true' : undefined" :aria-disabled="working ? 'true' : undefined" @click.prevent="!working && openPlace(place)"><span>{{ place.name }}</span><small>{{ place.city }} · {{ place.photo_count }} 张照片</small><time>{{ place.visited_on }}</time></a><p v-if="!filteredPlaces.length && !loading" class="travel-state">{{ hasActivePlaceFilter ? '当前筛选下还没有足迹。' : '这一页还没有足迹。' }}<button v-if="hasActivePlaceFilter" class="travel-link" type="button" @click="resetPlaceFilters">查看全部</button></p><button v-if="placesMore" class="travel-link" type="button" :disabled="working" @click="loadPlaceList(true)">更早的足迹</button></aside>
            <article v-if="selectedPlace" class="travel-detail" :class="{ 'is-linkage-highlight': isPlaceLinkageMatch(selectedPlace) }"><header class="travel-detail-heading"><div><span class="travel-status is-done">{{ selectedPlace.city }}</span><h3>{{ selectedPlace.name }}</h3><p>{{ selectedPlace.visited_on }} · {{ authorName(selectedPlace.author) }}</p></div><div class="travel-detail-tools"><RouterLink class="travel-link travel-cross-link" :to="{ path: '/memories', query: { place: selectedPlace.city || selectedPlace.name, date: selectedPlace.visited_on } }">查看同地/同日年鉴</RouterLink><RouterLink class="travel-link travel-cross-link" :to="{ path: '/guestbook', query: { place: selectedPlace.city || selectedPlace.name, date: selectedPlace.visited_on } }">查看同地留言</RouterLink><button v-if="selectedPlace.photos.length" class="travel-link" type="button" :disabled="working" @click="openStoryMode(selectedPlace, $event)">故事模式</button><template v-if="selectedPlace.author === author"><button class="travel-icon" type="button" aria-label="编辑足迹" title="编辑足迹" :disabled="working" @click="editPlace"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.edit" /></svg></button><button class="travel-icon" type="button" aria-label="删除足迹" title="删除足迹" :disabled="working" @click="beginDelete('place', $event)"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.trash" /></svg></button></template></div></header><p class="travel-place-note">{{ selectedPlace.note }}</p><div class="travel-photo-gallery"><figure v-for="(photo,index) in selectedPlace.photos" :key="photo.id"><button type="button" :aria-label="`查看足迹照片 ${index+1}`" @click="lightbox = { images: selectedPlace.photos.map(item => item.dataUrl), index }"><img :src="photo.dataUrl" :alt="photo.caption || `足迹照片 ${index+1}`" /></button><figcaption v-if="photo.caption">{{ photo.caption }}</figcaption></figure></div></article>
            <div v-else class="travel-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.map" /></svg><h3>把走过的路留在这里</h3><button class="travel-link" type="button" @click="startPlace">记下一个地方</button></div>
          </div>
        </section>
        <div v-if="deleteTarget" ref="deletePanel" class="travel-delete" role="alert"><span>{{ deleteTarget.target === 'trip' ? '删除这个行程？已导入的待办和书架回忆会保留。' : '删除这一站及其照片？' }}</span><button class="travel-link" type="button" :disabled="working" @click="cancelDelete">保留</button><button class="travel-danger" type="button" :disabled="working" @click="removeSelected">确认删除</button></div>
      </template>
    </main>
    <Lightbox v-if="lightbox" :images="lightbox.images" :index="lightbox.index" @close="lightbox = null" />
    <TravelStoryPlayer v-if="storyState" :slides="storyState.slides" :title="storyState.title" :opener="storyState.opener" @close="storyState = null" />
    <div v-if="posterOpen" class="travel-poster-backdrop" role="dialog" data-travel-focus-dialog aria-modal="true" aria-label="旅行足迹海报" @click.self="closePoster" @keydown.esc="closePoster" @keydown="trapDialogTab">
      <div class="travel-poster-modal">
        <header class="travel-poster-head">
          <h3>旅行足迹海报</h3>
          <button ref="posterCloseButton" class="travel-icon" type="button" aria-label="关闭海报" @click="closePoster"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button>
        </header>
        <div class="travel-poster-body"><canvas ref="posterCanvas" class="travel-poster-canvas" /></div>
        <footer class="travel-poster-foot">
          <button class="travel-link" type="button" @click="closePoster">关闭</button>
          <button class="travel-primary" type="button" @click="downloadPoster">下载 PNG</button>
        </footer>
      </div>
    </div>
    <div v-if="shareCardOpen && selectedTrip" class="travel-poster-backdrop" role="dialog" data-travel-focus-dialog aria-modal="true" aria-label="旅行分享卡" @click.self="closeShareCard" @keydown.esc="closeShareCard" @keydown="trapDialogTab">
      <div class="travel-poster-modal travel-share-modal">
        <header class="travel-poster-head">
          <h3>旅行分享卡</h3>
          <button ref="shareCloseButton" class="travel-icon" type="button" aria-label="关闭分享卡" @click="closeShareCard"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths.close" /></svg></button>
        </header>
        <div class="travel-share-card">
          <div class="travel-share-modes" role="group" aria-label="分享模板">
            <button type="button" class="travel-chip" :class="{ 'is-active': shareTemplate === 'summary' }" @click="shareTemplate = 'summary'; shareIncludeItinerary = false; shareIncludeChecklist = false">精简卡片</button>
            <button type="button" class="travel-chip" :class="{ 'is-active': shareTemplate === 'detailed' }" @click="shareTemplate = 'detailed'; shareIncludeItinerary = true; shareIncludeChecklist = true">详细行程</button>
            <button type="button" class="travel-chip" :class="{ 'is-active': shareTemplate === 'markdown' }" @click="shareTemplate = 'markdown'; shareIncludeItinerary = true; shareIncludeChecklist = true">Markdown</button>
          </div>
          <p class="travel-share-couple">{{ profile?.name1 || 'Tangwz' }} &amp; {{ profile?.name2 || 'Lixq' }}</p>
          <h4>{{ selectedTrip.title }}</h4>
          <p class="travel-share-meta">{{ selectedTrip.destination }} · {{ selectedTrip.start_date }} ~ {{ selectedTrip.end_date }}</p>
          <div class="travel-share-stats">
            <span>{{ selectedTrip.status === 'completed' ? '已完成' : '规划中' }}</span>
            <span v-if="shareCardData">共 {{ shareCardData.days }} 天</span>
            <span>行程 {{ selectedTrip.itinerary.length }} 项</span>
            <span>准备 {{ checklistStats.done }}/{{ checklistStats.total }} ({{ checklistStats.pct }}%)</span>
          </div>
          <div class="travel-share-toggles">
            <label><input v-model="shareIncludeItinerary" type="checkbox" /> 附带每日行程</label>
            <label><input v-model="shareIncludeChecklist" type="checkbox" /> 附带准备清单</label>
          </div>
          <input v-model="shareNote" class="field" type="text" maxlength="80" placeholder="添加一句旅行寄语（选填）…" aria-label="旅行寄语" />
          <pre class="travel-share-preview">{{ sharePreviewText }}</pre>
        </div>
        <footer class="travel-poster-foot">
          <button class="travel-link" type="button" @click="closeShareCard">关闭</button>
          <button class="travel-link" type="button" @click="downloadShareCardMarkdown">导出 .md</button>
          <button class="travel-primary" type="button" @click="copyShareCard">复制分享文案</button>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped src="./TravelView.css"></style>

<style scoped>
.travel-linkage-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-radius: 12px;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 12px;
  font-size: 0.875rem;
  background: #fffbeb;
  border: 1px solid #b45309;
  color: #431407;
}
.travel-linkage-banner button {
  color: #431407;
}
.travel-linkage-close {
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid #9a3412;
  background: transparent;
  color: #431407;
  cursor: pointer;
}
.is-linkage-highlight {
  outline: 2px solid #d97706;
  outline-offset: 2px;
  background: rgba(251, 191, 36, 0.12);
}
.travel-cross-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 10px;
}
.travel-page :deep(button:focus-visible),
.travel-page :deep(a:focus-visible),
.travel-page :deep(input:focus-visible),
.travel-page :deep(select:focus-visible),
.travel-page :deep(textarea:focus-visible) {
  outline: 2px solid #b45309;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .travel-page :deep(button),
  .travel-page :deep(.travel-link),
  .travel-page :deep(.travel-icon),
  .travel-page :deep(.travel-chip) {
    min-height: 44px;
    min-width: 44px;
  }
}
</style>


