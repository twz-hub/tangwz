import assert from 'node:assert/strict'
import test from 'node:test'
import { createYarnPushRound, moveYarnPush } from '../src/nest/yarn-push.ts'
import { createYarnPushReplay } from '../src/nest/yarn-push-replay.ts'
import * as trail from '../src/nest/yarn-push-replay-trail.ts'

const plans = {
  porch: ['up', 'right', 'down', 'right', 'up'],
  window: ['right', 'up', 'left', 'up', 'right'],
  alcove: ['up', 'up', 'down', 'down', 'left', 'up', 'up'],
}
function snapshot(id = 'porch', directions = plans[id]) {
  const round = directions.reduce((value, direction) => moveYarnPush(value, direction), createYarnPushRound(id))
  return createYarnPushReplay(round)
}

test('trail reconstructs canonical poses and ignores supplied display annotations', () => {
  const replay = snapshot()
  const forgedLabels = { ...replay, frames: replay.frames.map(frame => ({ ...frame,
    label: 'untrusted text', kind: 'walk', newlyPlaced: [], index: 999, placed: 999 })) }
  const result = trail.createYarnPushReplayTrail(forgedLabels)
  assert.ok(result)
  assert.equal(result.entries[0].label, '起始位置')
  assert.equal(result.entries[1].kind, 'push')
  assert.equal(result.entries[1].newlyPlaced, 1)
  assert.doesNotMatch(JSON.stringify(result), /untrusted text|999/)
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result.entries) && Object.isFrozen(result.entries[1]))
  assert.ok(Object.isFrozen(result.replay.frames[1].crates))
  assert.equal(replay.frames[1].kind, 'push')
})

test('trail rejects missing, malformed, impossible, truncated and excessive pose paths', () => {
  const good = snapshot()
  for (const bad of [null, [], {}, { ...good, moves: 101 }, { ...good, moves: 1.5 },
    { ...good, frames: good.frames.slice(1) }, { ...good, frames: [...good.frames, good.frames.at(-1)] },
    { ...good, frames: new Array(good.moves + 1) },
    { ...good, frames: Object.assign(new Array(good.moves + 1), { 0: good.frames[0], [good.moves]: good.frames.at(-1) }) },
    { ...good, frames: good.frames.map((frame, i) => i === 1 ? null : frame) },
    { ...good, frames: good.frames.map((frame, i) => i === 2 ? { ...frame, player: 0 } : frame) },
    { ...good, frames: good.frames.map((frame, i) => i === good.moves ? { ...frame, pushes: 0 } : frame) },
    { ...good, boardId: 'private' }, { ...good, phase: 'playing' }, { ...good, day: '2026-02-31' },
  ]) assert.equal(trail.createYarnPushReplayTrail(bad), null)
  assert.equal(trail.yarnPushReplayTrailPage(null, 'all', 0), null)
  assert.equal(trail.yarnPushReplayTrailTarget(null, 'all', 0, 0), null)
})

test('trail pages are bounded at six rows and membership rejects hidden or nonexistent targets', () => {
  const long = snapshot('porch', Array.from({ length: 100 }, (_, i) => i % 2 ? 'up' : 'down'))
  assert.equal(long.phase, 'exhausted')
  const result = trail.createYarnPushReplayTrail(long)
  const indices = []
  for (let page = 0; page < 17; page++) {
    const projection = trail.yarnPushReplayTrailPage(result, 'all', page)
    assert.ok(Object.isFrozen(projection) && Object.isFrozen(projection.entries))
    assert.equal(projection.pageCount, 17)
    assert.ok(projection.entries.length <= 6)
    assert.equal(projection.canPrevious, page > 0)
    assert.equal(projection.canNext, page < 16)
    indices.push(...projection.entries.map(entry => entry.index))
  }
  assert.deepEqual(indices, Array.from({ length: 101 }, (_, i) => i))
  assert.equal(trail.yarnPushReplayTrailTarget(result, 'all', 0, 6), null)
  assert.equal(trail.yarnPushReplayTrailTarget(result, 'all', 1, 6), 6)
  for (const page of [-1, 1.5, 17, NaN, Infinity]) assert.equal(trail.yarnPushReplayTrailPage(result, 'all', page), null)
  for (const filter of ['unknown', '__proto__', null]) assert.equal(trail.yarnPushReplayTrailPage(result, filter, 0), null)
})

test('push and placement filters retain canonical order without counting the start as an event', () => {
  for (const [id, directions] of Object.entries(plans)) {
    const replay = snapshot(id, directions), result = trail.createYarnPushReplayTrail(replay)
    for (const [filter, predicate] of [['push', frame => frame.kind === 'push'], ['placed', frame => frame.index > 0 && frame.newlyPlaced.length]]) {
      const page = trail.yarnPushReplayTrailPage(result, filter, 0)
      assert.deepEqual(page.entries.map(entry => entry.index), replay.frames.filter(predicate).map(frame => frame.index))
      assert.ok(page.entries.every(entry => entry.index > 0))
    }
  }
  const result = trail.createYarnPushReplayTrail(snapshot('porch', ['down', 'up']))
  const empty = trail.yarnPushReplayTrailPage(result, 'placed', 0)
  assert.equal(empty.count, 0)
  assert.equal(empty.pageCount, 1)
  assert.equal(empty.canNext, false)
  assert.match(empty.summary, /共 0 条/)
  assert.equal(trail.yarnPushReplayTrailTarget(result, 'placed', 0, 0), null)
})

test('neighbour navigation excludes the current step and respects the selected category', () => {
  const result = trail.createYarnPushReplayTrail(snapshot())
  const pushIndices = result.entries.filter(entry => entry.kind === 'push').map(entry => entry.index)
  const first = pushIndices[0], last = pushIndices.at(-1)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'push', 0).previous, null)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'push', 0).next, first)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'push', first).next, last)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'push', last).next, null)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'push', last).previous, first)
  assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'all', 0).next, 1)
  for (const cursor of [-1, 1.5, 101, Infinity]) assert.equal(trail.yarnPushReplayTrailNeighbours(result, 'all', cursor), null)
})

test('comparison reports occupied locations rather than asserting individual crate trajectories', () => {
  const result = trail.createYarnPushReplayTrail(snapshot())
  const change = trail.compareYarnPushReplayFrames(result, 0, 1)
  assert.deepEqual(change.vacated, ['第 3 行第 3 列'])
  assert.deepEqual(change.occupied, ['第 2 行第 3 列'])
  assert.equal(change.unchanged, 1)
  assert.match(change.player, /第 4 行第 3 列 → 第 3 行第 3 列/)
  assert.match(change.placed, /0 → 1 \/ 2/)
  const reverse = trail.compareYarnPushReplayFrames(result, 1, 0)
  assert.deepEqual(reverse.vacated, change.occupied)
  assert.deepEqual(reverse.occupied, change.vacated)
  const same = trail.compareYarnPushReplayFrames(result, 2, 2)
  assert.deepEqual(same.vacated, [])
  assert.deepEqual(same.occupied, [])
  assert.equal(same.unchanged, 2)
  assert.match(same.player, /不变/)
  assert.match(same.summary, /不识别同一箱子的身份/)
  assert.ok(Object.isFrozen(change) && Object.isFrozen(change.vacated))
  for (const cursor of [-1, 1.5, 99, NaN]) assert.equal(trail.compareYarnPushReplayFrames(result, 0, cursor), null)
})

test('interval counts are chronological, bounded, and do not claim unique placements or scores', () => {
  const replay = snapshot(), result = trail.createYarnPushReplayTrail(replay)
  const forward = trail.yarnPushReplaySegment(result, 0, replay.moves)
  const reverse = trail.yarnPushReplaySegment(result, replay.moves, 0)
  assert.deepEqual(reverse, forward)
  assert.equal(forward.pushes, replay.pushes)
  assert.equal(forward.walks + forward.pushes, replay.moves)
  assert.equal(forward.placementEvents, 2)
  assert.match(forward.boundary, /不是不同箱子数、净增加数、成绩或最优路线评价/)
  assert.equal(trail.yarnPushReplaySegment(result, 2, 2).pushes, 0)
  assert.match(trail.yarnPushReplaySegment(result, 2, 2).summary, /没有区间移动/)
  assert.equal(trail.yarnPushReplaySegment(result, -1, 2), null)
  assert.equal(trail.yarnPushReplaySegment(result, 0, Infinity), null)
  assert.equal(trail.yarnPushReplaySegment(null, 0, 0), null)
})
