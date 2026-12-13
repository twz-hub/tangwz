import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatPomoClock,
  recordFocusCompletion,
  computeHubWidgetHealthScore,
  planHubWidgetLayout,
  summarizeHubCoupleSync,
  recommendHubWidgetPresetByTime,
  aggregateHubWidgetBadges,
  summarizeHubFocusGoalProgress,
  summarizeHubWeeklyFocusTrend,
  buildHubDailyBriefing,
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

  it('recommends widget presets by time of day', () => {
    const morning = recommendHubWidgetPresetByTime(new Date(2026, 11, 13, 9, 0))
    assert.equal(morning.period, 'morning')
    assert.equal(morning.pomoPreset, 'focus-25')
    assert.equal(morning.ambientScene, 'cafe-breeze')

    const afternoon = recommendHubWidgetPresetByTime(new Date(2026, 11, 13, 15, 0))
    assert.equal(afternoon.period, 'afternoon')
    assert.equal(afternoon.pomoPreset, 'deep-45')
    assert.equal(afternoon.ambientScene, 'rain-window')

    const evening = recommendHubWidgetPresetByTime(new Date(2026, 11, 13, 20, 0))
    assert.equal(evening.period, 'evening')
    assert.equal(evening.ambientScene, 'night-hearth')

    const lateNight = recommendHubWidgetPresetByTime(new Date(2026, 11, 13, 1, 30))
    assert.equal(lateNight.period, 'late-night')
    assert.equal(lateNight.pomoPreset, 'short-break-5')
    assert.equal(lateNight.ambientScene, 'starlight-waves')
  })

  it('aggregates widget badges sorted by priority', () => {
    const summary = aggregateHubWidgetBadges({
      countdown: {
        daysTogether: 360,
        nextAnniversaryYears: 1,
        nextAnniversaryDate: '2026-12-18',
        daysUntilAnniversary: 5,
        nextMilestoneDays: 365,
        daysUntilMilestone: 5,
        milestoneProgressPct: 90,
      },
      streak: {
        streakDays: 3,
        weeklyMinutes: 150,
        weeklySessions: 6,
        goalMetToday: false,
        goalProgressPct: 40,
        last7Days: [],
      },
      sync: {
        status: 'empty',
        latestByAuthor: { tangwz: null, lixq: null },
        gapMinutes: null,
        prompt: '还没有双人微状态，发一条打个招呼吧',
      },
      daily: {
        date: '2026-12-13',
        mood: 'cozy',
        memo: '',
        focusSessions: 1,
        focusMinutes: 25,
      },
    })

    assert.equal(summary.totalCount, 4)
    assert.equal(summary.highPriorityCount, 2)
    assert.equal(summary.badges[0].priority, 'high')
    assert.equal(summary.badges[summary.badges.length - 1].priority, 'low')
    assert.ok(summary.headline.includes('1 周年'))
  })

  it('summarizes daily focus goal progress across states', () => {
    const notStarted = summarizeHubFocusGoalProgress(
      { date: '2026-12-13', mood: 'cozy', memo: '', focusSessions: 0, focusMinutes: 0 },
      60,
    )
    assert.equal(notStarted.status, 'not-started')
    assert.equal(notStarted.remainingMinutes, 60)
    assert.equal(notStarted.estimatedPomosRemaining, 3)

    const inProgress = summarizeHubFocusGoalProgress(
      { date: '2026-12-13', mood: 'calm', memo: 'hi', focusSessions: 1, focusMinutes: 25 },
      60,
    )
    assert.equal(inProgress.status, 'in-progress')
    assert.equal(inProgress.remainingMinutes, 35)
    assert.equal(inProgress.estimatedPomosRemaining, 2)

    const met = summarizeHubFocusGoalProgress(
      { date: '2026-12-13', mood: 'sunny', memo: 'hi', focusSessions: 2, focusMinutes: 60 },
      60,
      4,
    )
    assert.equal(met.status, 'goal-met')
    assert.equal(met.progressPct, 100)
    assert.ok(met.summaryText.includes('连续 4 天'))

    const exceeded = summarizeHubFocusGoalProgress(
      { date: '2026-12-13', mood: 'sparkle', memo: 'hi', focusSessions: 3, focusMinutes: 75 },
      60,
    )
    assert.equal(exceeded.status, 'exceeded')
    assert.equal(exceeded.remainingMinutes, 0)
    assert.ok(exceeded.summaryText.includes('15 分钟'))
  })

  it('summarizes weekly focus trend and best day', () => {
    const empty = summarizeHubWeeklyFocusTrend([], 60)
    assert.equal(empty.totalDays, 0)
    assert.equal(empty.bestDay, null)
    assert.equal(empty.trend, 'steady')

    const rising = summarizeHubWeeklyFocusTrend(
      [
        { date: '2026-12-08', sessions: 1, focusMinutes: 25 },
        { date: '2026-12-09', sessions: 1, focusMinutes: 30 },
        { date: '2026-12-10', sessions: 2, focusMinutes: 60 },
        { date: '2026-12-11', sessions: 3, focusMinutes: 75 },
      ],
      60,
    )
    assert.equal(rising.totalDays, 4)
    assert.equal(rising.totalSessions, 7)
    assert.equal(rising.totalMinutes, 190)
    assert.equal(rising.goalMetDays, 2)
    assert.deepEqual(rising.bestDay, { date: '2026-12-11', minutes: 75 })
    assert.equal(rising.trend, 'up')
  })

  it('builds daily briefing with greeting, highlights, and action hint', () => {
    const briefing = buildHubDailyBriefing({
      countdown: {
        daysTogether: 360,
        nextAnniversaryYears: 1,
        nextAnniversaryDate: '2026-12-18',
        daysUntilAnniversary: 5,
        nextMilestoneDays: 365,
        daysUntilMilestone: 5,
        milestoneProgressPct: 90,
      },
      daily: { date: '2026-12-13', mood: 'sunny', memo: '', focusSessions: 1, focusMinutes: 25 },
      sync: { status: 'both-fresh', prompt: '' },
      now: new Date(2026, 11, 13, 9, 30),
    })
    assert.ok(briefing.greeting.includes('早安'))
    assert.equal(briefing.highlights.length, 3)
    assert.ok(briefing.actionHint.includes('便签'))
  })
})
