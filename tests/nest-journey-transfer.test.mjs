import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import * as route from '../src/nest/visitor-journey-route.ts'
import { createVisitorJourneyState, visitorJourneyRewards } from '../src/nest/visitor-journey.ts'

const custom = stops => ({ presetId: 'custom', stops })

test('route codes round-trip every ordered selection of one through five fixed stops and all presets', () => {
  const ids = route.VISITOR_JOURNEY_ROUTE_STOPS.map(stop => stop.id)
  const codes = new Set()
  let count = 0
  function check(stops) {
    if (stops.length) {
      const original = custom(stops)
      const code = route.encodeVisitorJourneyRoute(original)
      assert.equal(typeof code, 'string')
      assert.ok(code.length <= 64 && /^nest1:custom:[a-z,]+$/.test(code))
      assert.equal(codes.has(code), false, 'different ordered selections have different codes')
      codes.add(code)
      const restored = route.decodeVisitorJourneyRoute(code)
      assert.deepEqual({ presetId: restored.presetId, stops: [...restored.stops] }, original)
      assert.ok(Object.isFrozen(restored) && Object.isFrozen(restored.stops))
      assert.equal(route.encodeVisitorJourneyRoute(restored), code)
      count++
    }
    if (stops.length < 5) for (const id of ids) if (!stops.includes(id)) check([...stops, id])
  }
  check([])
  assert.equal(count, 3619)
  for (const preset of route.VISITOR_JOURNEY_ROUTE_PRESETS) {
    const original = route.createVisitorJourneyRoute(preset.id)
    const code = route.encodeVisitorJourneyRoute(original)
    const presetCode = route.decodeVisitorJourneyRoute(code)
    assert.equal(presetCode.presetId, original.presetId)
    assert.deepEqual([...presetCode.stops], [...original.stops])
    const presetRestore = route.decodeVisitorJourneyRoute(` \n${code}\t `)
    assert.equal(presetRestore.presetId, original.presetId)
    assert.deepEqual([...presetRestore.stops], [...original.stops], 'surrounding copied whitespace is harmless')
  }
})

test('route decoding rejects unknown versions, malformed or oversized data and never coerces objects', () => {
  let reads = 0
  const object = { toString() { reads++; return 'nest1:custom:tea' } }
  const hostile = new Proxy({}, { get() { reads++; throw new Error('not text') } })
  for (const value of [undefined, null, false, 1, [], ['nest1:custom:tea'], object, hostile, 'x'.repeat(100000),
    '', 'nest1', 'nest2:custom:tea', 'NEST1:custom:tea', 'nest1:unknown:tea', 'nest1:custom:',
    'nest1:custom:pet,pet', 'nest1:custom:pet,', 'nest1:custom:,pet', 'nest1:custom:pet,,tea',
    'nest1:custom:pet,feed,play,tea,curtain,fire', 'nest1:company:pet,feed', 'nest1:quiet:art,curtain,tea',
    'nest1:room:pet,feed,play,tea,art', 'nest1:custom:cat', 'nest1:custom:__proto__',
    'nest1:custom:Tea', 'nest1:custom: pet', 'nest1:custom:tea\n,pet', 'nest1:custom:tea\u0000',
    'nest1:custom:tea:completed', 'nest1:custom:tea?done=1', 'nest1:custom:tea#done',
    'https://example.test/nest1:custom:tea', '{"presetId":"custom","stops":["tea"]}',
    'nest1:custom:ｔｅａ', 'nest1:custom:te‮a',
  ]) assert.equal(route.decodeVisitorJourneyRoute(value), null)
  assert.equal(reads, 0)
})

test('export accepts only exact route snapshots, rejecting getters and extra visit or identity data', () => {
  let reads = 0
  const getter = Object.defineProperty({ stops: ['tea'] }, 'presetId', { enumerable: true, get() { reads++; return 'custom' } })
  const stops = ['tea']
  Object.defineProperty(stops, '0', { enumerable: true, get() { reads++; return 'tea' } })
  for (const value of [null, [], getter, custom(stops), custom(new Array(1)), custom(['tea', 'tea']),
    { ...custom(['tea']), completed: true }, { ...custom(['tea']), identity: 'private' },
    { ...custom(['tea']), [Symbol('extra')]: true }, new Proxy({}, { ownKeys() { throw new Error('not a snapshot') } }),
  ]) assert.equal(route.encodeVisitorJourneyRoute(value), null)
  assert.equal(reads, 0)
  const foreign = vm.runInNewContext('({presetId:"custom", stops:["tea", "pet"]})')
  assert.equal(route.encodeVisitorJourneyRoute(foreign), 'nest1:custom:tea,pet')
})

test('restoring is one undoable route-only edit; identical or rejected codes preserve the exact history', () => {
  const editor = route.createVisitorJourneyRouteEditor()
  const initial = editor.getState()
  const code = 'nest1:custom:fire,tea,pet'
  const restored = editor.apply('restore', code)
  assert.equal(restored.route.presetId, 'custom')
  assert.deepEqual([...restored.route.stops], ['fire', 'tea', 'pet'])
  assert.deepEqual([restored.undo, restored.redo], [1, 0])
  assert.equal(editor.apply('restore', code), null)
  assert.equal(editor.getState(), restored)
  const undone = editor.apply('undo')
  assert.equal(undone.route, initial.route)
  for (const noChange of ['nest1:company:pet,feed,play', 'nest2:custom:tea', 'nest1:custom:pet,pet', undefined]) {
    assert.equal(editor.apply('restore', noChange), null)
    assert.equal(editor.getState(), undone, 'no-op restore does not lose redo')
  }
  assert.equal(editor.apply('redo').route, restored.route)
  assert.notEqual(editor.getState(), restored, 'restoring history never revives a prior callback envelope')
  editor.apply('undo')
  assert.equal(editor.apply('restore', 'nest1:quiet:tea,curtain,art').redo, 0)
  assert.equal(editor.apply('redo'), null)
  for (let index = 0; index < 10; index++) {
    editor.apply('restore', index % 2 ? code : 'nest1:custom:tea')
  }
  assert.equal(editor.getState().undo, 6)
  const facts = createVisitorJourneyState(4, 3, 2)
  const before = JSON.stringify(facts)
  const view = route.visitorJourneyRouteView(editor.getState().route, facts)
  assert.equal(view.completed, 0)
  assert.equal(visitorJourneyRewards(facts).some(item => item.earned), false)
  assert.equal(JSON.stringify(facts), before, 'restoring cannot invent a scene completion, reward or session')
})
