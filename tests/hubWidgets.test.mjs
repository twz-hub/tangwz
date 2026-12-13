import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatPomoClock,
  recordFocusCompletion,
  computeHubWidgetHealthScore,
  planHubWidgetLayout,
  summarizeHubCoupleSync,
} from '../src/lib/hubWidgets.ts'

describe('hubWidgets', () => {
  it('formats pomo clock and records focus completion', () => {
    assert.equal(formatPomoClock(125), '02:05')
    const rec = recordFocusCompletion(null, '2026-12-13', 1500)
    assert.equal(rec.sessions, 1)
    assert.equal(rec.focusMinutes, 25)
  })

  it('computes widget health score and next suggestion', () => {
    const thriving = computeHubWidgetHealthScore({
      focusMinutes: 50,
      dailyGoalMinutes: 50,
      hasMemo: true,
      mood: 'sunny',
      capsuleCount: 2,
    })
    assert.equal(thriving.score, 100)
    assert.equal(thriving.level, 'thriving')

    const warming = computeHubWidgetHealthScore({
      focusMinutes: 10,
      dailyGoalMinutes: 50,
      hasMemo: false,
      mood: 'calm',
      capsuleCount: 0,
    })
    assert.equal(warming.level, 'warming')
    assert.ok(warming.nextSuggestion.includes('专注'))
  })

  it('plans responsive widget layout with pinned-first ordering', () => {
    const plan = planHubWidgetLayout(
      [
        { id: 'a', title: 'A', weight: 2 },
        { id: 'b', title: 'B', pinned: true, weight: 1 },
        { id: 'c', title: 'C', hidden: true, weight: 1 },
        { id: 'd', title: 'D', weight: 1 },
      ],
      2,
    )
    assert.equal(plan.visibleCount, 3)
    assert.equal(plan.hiddenCount, 1)
    assert.equal(plan.pinnedCount, 1)
    assert.equal(plan.columns[0][0].id, 'b')
  })

  it('summarizes couple capsule sync status', () => {
    const now = 1_700_000_000_000
    assert.equal(summarizeHubCoupleSync([], now).status, 'empty')

    const oneSided = summarizeHubCoupleSync(
      [{ id: '1', author: 'tangwz', statusText: 'coding', emoji: '💻', updatedAt: now - 1000 }],
      now,
    )
    assert.equal(oneSided.status, 'one-sided')

    const fresh = summarizeHubCoupleSync(
      [
        { id: '1', author: 'tangwz', statusText: 'coding', emoji: '💻', updatedAt: now - 60_000 },
        { id: '2', author: 'lixq', statusText: 'reading', emoji: '📖', updatedAt: now - 180_000 },
      ],
      now,
    )
    assert.equal(fresh.status, 'both-fresh')
    assert.equal(fresh.gapMinutes, 2)
  })
})
