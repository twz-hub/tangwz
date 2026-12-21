import { VISITOR_JOURNEY_CATEGORIES, VISITOR_JOURNEY_LABELS, VISITOR_JOURNEY_OBJECTS, type VisitorJourneyState } from './visitor-journey.ts'

export const VISITOR_JOURNEY_ROUTE_LIMIT = 5
export type VisitorJourneyStopId = 'pet' | 'feed' | 'play' | 'tea' | 'curtain' | 'fire' | 'art'
export type VisitorJourneyRoutePresetId = 'company' | 'quiet' | 'room'
export interface VisitorJourneyRoute {
  readonly presetId: VisitorJourneyRoutePresetId | 'custom'
  readonly stops: readonly VisitorJourneyStopId[]
}

const stop = (id: VisitorJourneyStopId, label: string, entrance: string) => Object.freeze({ id, label, entrance })
export const VISITOR_JOURNEY_ROUTE_HISTORY_LIMIT = 6

/** Private, bounded edit history. It stores routes only, never visit facts or completion events. */
export function createVisitorJourneyRouteEditor() {
  let frames = [createVisitorJourneyRoute()!], cursor = 0
  const view = () => Object.freeze({ route: frames[cursor]!, undo: cursor, redo: frames.length - cursor - 1 })
  let state = view()
  return Object.freeze({
    getState: () => state,
    apply(action: unknown, id?: unknown, direction?: unknown, facts?: unknown) {
      if (action === 'undo' || action === 'redo') {
        const target = cursor + (action === 'undo' ? -1 : 1)
        if (target < 0 || target >= frames.length) return null
        cursor = target
      } else {
        const next = applyVisitorJourneyRouteAction(frames[cursor], action, id, direction, facts)
        if (!next) return null
        frames = [...frames.slice(0, cursor + 1), next].slice(-VISITOR_JOURNEY_ROUTE_HISTORY_LIMIT - 1)
        cursor = frames.length - 1
      }
      // A fresh envelope also expires a callback after an undo/redo round trip (ABA).
      return state = view()
    },
  })
}

export const VISITOR_JOURNEY_ROUTE_STOPS = Object.freeze([
  stop('pet', VISITOR_JOURNEY_LABELS.pet, '工具栏「摸摸猫」或猫咪互动卡'),
  stop('feed', VISITOR_JOURNEY_LABELS.feed, '工具栏「喂猫咪」'),
  stop('play', VISITOR_JOURNEY_LABELS.play, '更多互动「逗猫棒」或「毛线球」任选'),
  stop('tea', '喝杯热茶', '更多互动「喝杯热茶」'),
  stop('curtain', '看看窗帘', '更多互动「拉上」或「拉开窗帘」'),
  stop('fire', '添一把火', '工具栏「添一把火」'),
  stop('art', '换幅挂画', '更多互动「换幅挂画」'),
])

export const VISITOR_JOURNEY_ROUTE_PRESETS = Object.freeze([
  Object.freeze({ id: 'company', title: '陪麦麦一会儿', stops: Object.freeze(['pet', 'feed', 'play'] as const) }),
  Object.freeze({ id: 'quiet', title: '安静看风物', stops: Object.freeze(['tea', 'curtain', 'art'] as const) }),
  Object.freeze({ id: 'room', title: '满屋走走', stops: Object.freeze(['pet', 'feed', 'play', 'tea', 'fire'] as const) }),
])

type Stop = Omit<typeof VISITOR_JOURNEY_ROUTE_STOPS[number], 'place'> & { readonly completed: boolean }
export type VisitorJourneyRouteView = {
  readonly title: string
  readonly rows: readonly Stop[]
  readonly completed: number
  readonly count: number
  readonly summary: string
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const stopDefinition = (id: unknown) => VISITOR_JOURNEY_ROUTE_STOPS.find(item => item.id === id)
const presetDefinition = (id: unknown) => VISITOR_JOURNEY_ROUTE_PRESETS.find(item => item.id === id)
/** Copy data descriptors only: input getters and array iterators are never evaluated. */
function ownValue(value: object, key: PropertyKey, enumerable: boolean): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key)
  if (!descriptor || descriptor.enumerable !== enumerable || !Object.hasOwn(descriptor, 'value')) {
    throw new TypeError('Expected an own data field')
  }
  return descriptor.value
}

function fixedList(value: unknown, allowed: readonly string[]): readonly string[] | null {
  if (!Array.isArray(value)) return null
  const length = ownValue(value, 'length', false)
  if (!integer(length) || length > allowed.length) return null
  // Own symbols, non-enumerable extras and sparse/inherited indexes are not route data.
  if (Reflect.ownKeys(value).length !== length + 1) return null
  const result: string[] = []
  for (let index = 0; index < length; index++) {
    const item = ownValue(value, String(index), true)
    if (typeof item !== 'string' || !allowed.includes(item) || result.includes(item)) {
      return null
    }
    result.push(item)
  }
  return Object.freeze(result)
}

function snapshot(value: unknown, keys: readonly string[], allowed: readonly (readonly string[])[]): Record<string, unknown> | null {
  try {
    if (!record(value) || Reflect.ownKeys(value).length !== keys.length) return null
    const copy = Object.create(null) as Record<string, unknown>
    for (const key of keys) {
      copy[key] = ownValue(value, key, true)
    }
    for (let index = 0; index < allowed.length; index++) {
      const key = keys[index + keys.length - allowed.length]!
      const list = fixedList(copy[key], allowed[index]!)
      if (!list) return null
      copy[key] = list
    }
    return copy
  } catch { return null }
}
function freezeRoute(presetId: VisitorJourneyRoute['presetId'], stops: readonly VisitorJourneyStopId[]): VisitorJourneyRoute {
  return Object.freeze({ presetId, stops: Object.freeze([...stops]) })
}

const STOP_IDS = VISITOR_JOURNEY_ROUTE_STOPS.map(item => item.id)
const FACT_IDS = [VISITOR_JOURNEY_CATEGORIES, VISITOR_JOURNEY_OBJECTS] as const
function routeSnapshot(value: unknown): VisitorJourneyRoute | null {
  const source = snapshot(value, ['presetId', 'stops'], [STOP_IDS])
  if (!source || typeof source.presetId !== 'string' || !(source.stops as string[]).length || (source.stops as string[]).length > VISITOR_JOURNEY_ROUTE_LIMIT) return null
  const preset = presetDefinition(source.presetId)
  if (source.presetId !== 'custom' && (!preset || preset.stops.length !== (source.stops as string[]).length || !preset.stops.every((id, index) => id === (source.stops as string[])[index]))) return null
  return Object.freeze(source) as unknown as VisitorJourneyRoute
}
function factsSnapshot(value: unknown): VisitorJourneyState | null {
  const source = snapshot(value, ['sessionToken', 'sceneGeneration', 'lastRevision', 'categories', 'objects'], FACT_IDS)
  if (!source || !integer(source.sessionToken) || !integer(source.sceneGeneration) || !integer(source.lastRevision)
    || (source.categories as string[]).includes('objects') !== ((source.objects as string[]).length > 0)) return null
  return Object.freeze(source) as unknown as VisitorJourneyState
}
function hasCompleted(state: VisitorJourneyState, id: VisitorJourneyStopId): boolean {
  if (id === 'pet' || id === 'feed' || id === 'play') return state.categories.includes(id)
  return state.objects.includes(id)
}

export function createVisitorJourneyRoute(presetId: unknown = 'company'): VisitorJourneyRoute | null {
  const preset = presetDefinition(presetId)
  return preset ? freezeRoute(preset.id, preset.stops) : null
}

/** A short versioned text code contains only a fixed route plan, never visit facts. */
export function encodeVisitorJourneyRoute(value: unknown): string | null {
  try {
    const current = routeSnapshot(value)
    return current ? `nest1:${current.presetId}:${current.stops.join(',')}` : null
  } catch { return null }
}

/** Reject non-text, oversized, unknown and malformed codes before constructing fixed data. */
export function decodeVisitorJourneyRoute(value: unknown): VisitorJourneyRoute | null {
  if (typeof value !== 'string' || value.length > 64) return null
  const code = value.trim(), match = code.length <= 64 && /^nest1:(company|quiet|room|custom):([a-z]+(?:,[a-z]+)*)$/.exec(code)
  return match ? routeSnapshot({ presetId: match[1], stops: match[2]!.split(',') }) : null
}

/** A read-only view of existing visit facts; order never imposes a completion order. */
export function visitorJourneyRouteView(route: unknown, facts: unknown): VisitorJourneyRouteView | null {
  try {
    const current = routeSnapshot(route), visit = factsSnapshot(facts)
    if (!current || !visit) return null
    const rows: Stop[] = [], count = current.stops.length
    let completed = 0, suggestion: Stop | undefined
    for (const id of current.stops) {
      const item = stopDefinition(id)!, done = hasCompleted(visit, id)
      const row = Object.freeze({ ...item, completed: done })
      rows.push(row)
      if (done) completed++
      else suggestion ??= row
    }
    Object.freeze(rows)
    const title = current.presetId === 'custom' ? '自选小径' : presetDefinition(current.presetId)!.title
    const ending = suggestion ? `下一项自选建议：${suggestion.label}。` : '所选项目都已体验。'
    return Object.freeze({ title, rows, completed, count, summary: `${title}：已体验 ${completed}/${count} 项。${ending}` })
  } catch { return null }
}

export function applyVisitorJourneyRouteAction(route: unknown, action: unknown, id: unknown, direction?: unknown, facts?: unknown): VisitorJourneyRoute | null {
  try {
    const current = routeSnapshot(route)
    if (!current) return null
    if (action === 'restore') {
      const restored = decodeVisitorJourneyRoute(id)
      return restored && encodeVisitorJourneyRoute(restored) !== encodeVisitorJourneyRoute(current) ? restored : null
    }
    if (action === 'prune') {
      const visit = factsSnapshot(facts)
      if (!visit) return null
      const remaining = current.stops.filter(id => !hasCompleted(visit, id))
      return remaining.length && remaining.length < current.stops.length ? freezeRoute('custom', remaining) : null
    }
    if (action === 'preset') return current.presetId === id ? null : createVisitorJourneyRoute(id)
    if (action === 'toggle') {
      const item = stopDefinition(id), selected = current.stops.includes(id as VisitorJourneyStopId)
      if (!item || selected && current.stops.length < 2 || !selected && current.stops.length >= VISITOR_JOURNEY_ROUTE_LIMIT) return null
      return freezeRoute('custom', selected ? current.stops.filter(stop => stop !== id) : [...current.stops, id as VisitorJourneyStopId])
    }
    if (action === 'move') {
      if (direction !== -1 && direction !== 1) return null
      const stops = [...current.stops], index = stops.indexOf(id as VisitorJourneyStopId), target = index + direction
      if (index < 0 || target < 0 || target >= stops.length) return null
      ;[stops[index], stops[target]] = [stops[target]!, stops[index]!]
      return freezeRoute('custom', stops)
    }
    return null
  } catch { return null }
}
