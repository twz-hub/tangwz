import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHubComponentDigestV12,
  filterHubActionsByPriorityV12,
} from '../src/lib/hub-components-v12.ts'

test('hub-components-v12: buildHubComponentDigestV12 summarizes optimal state with no todos', () => {
  const report = {
    cards: [],
    totalMetrics: 0,
    generatedAt: '2026-12-13T00:00:00Z',
  }
  const digest = buildHubComponentDigestV12(report)
  assert.equal(digest.statusLabel, '运行正常')
  assert.equal(digest.highPriorityCount, 0)
  assert.equal(digest.topAction?.id, 'open-love')
  assert.deepEqual(digest.actionRoutes, ['/love'])
})

test('hub-components-v12: buildHubComponentDigestV12 marks pending todos and counts high priority', () => {
  const report = {
    cards: [],
    totalMetrics: 0,
    generatedAt: '2026-12-13T00:00:00Z',
  }
  const digest = buildHubComponentDigestV12(report, undefined, undefined, {
    pendingTodos: 3,
    unreadGuestbook: 2,
  })
  assert.equal(digest.statusLabel, '有待办')
  assert.equal(digest.highPriorityCount, 1)
  assert.equal(digest.topAction?.id, 'open-todos')
  assert.deepEqual(digest.actionRoutes, ['/todos', '/guestbook', '/love'])
})

test('hub-components-v12: filterHubActionsByPriorityV12 separates high and normal actions', () => {
  const report = {
    cards: [],
    totalMetrics: 0,
    generatedAt: '2026-12-13T00:00:00Z',
  }
  const digest = buildHubComponentDigestV12(report, undefined, undefined, {
    pendingTodos: 1,
    unreadGuestbook: 1,
  })
  const high = filterHubActionsByPriorityV12(digest.snapshot.actions, 'high')
  const normal = filterHubActionsByPriorityV12(digest.snapshot.actions, 'normal')
  assert.equal(high.length, 1)
  assert.equal(high[0].id, 'open-todos')
  assert.equal(normal.length, 2)
})
