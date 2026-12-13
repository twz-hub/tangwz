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
  computeWidgetInteractionHeatmap,
  planWidgetRefreshSchedule,
  buildHubFocusStreakSummary,
  filterVisibleHubWidgetsByContext,
  packHubWidgetSlots,
  formatHubCompactDigest,
  summarizeHubWidgetEngagement,
  rankHubWidgetsByPriority,
  diffHubWidgetLayoutSnapshots,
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

  it('computes widget interaction heatmap and ignores invalid events', () => {
    const morning = new Date(2026, 11, 13, 9, 0).getTime()
    const evening = new Date(2026, 11, 13, 20, 0).getTime()
    const heatmap = computeWidgetInteractionHeatmap([
      { widgetId: 'pomo', timestamp: morning },
      { widgetId: 'pomo', timestamp: evening },
      { widgetId: 'quote', timestamp: morning },
      { widgetId: '  ', timestamp: morning },
      { widgetId: 'broken', timestamp: -1 },
    ])
    assert.equal(heatmap.totalInteractions, 3)
    assert.equal(heatmap.topWidgetId, 'pomo')
    assert.equal(heatmap.peakPeriod, 'morning')
    assert.equal(heatmap.byWidget.pomo.count, 2)
    assert.equal(heatmap.byPeriod.morning, 2)
    assert.equal(heatmap.byPeriod.evening, 1)

    const empty = computeWidgetInteractionHeatmap([])
    assert.equal(empty.totalInteractions, 0)
    assert.equal(empty.topWidgetId, null)
    assert.equal(empty.peakPeriod, null)
  })

  it('plans widget refresh schedule by visibility, priority, and staleness', () => {
    const now = 1_700_000_000_000
    const plan = planWidgetRefreshSchedule(
      [
        { id: 'hidden-w', visible: false, priority: 'high', lastUpdatedAt: 0 },
        { id: 'fresh-w', visible: true, priority: 'high', staleAfterMs: 60_000, lastUpdatedAt: now - 10_000 },
        { id: 'stale-low', visible: true, priority: 'low', staleAfterMs: 30_000, lastUpdatedAt: now - 40_000 },
        { id: 'stale-high', visible: true, priority: 'high', staleAfterMs: 30_000, lastUpdatedAt: 0 },
      ],
      now,
      5_000,
    )
    assert.deepEqual(plan.skippedHiddenIds, ['hidden-w'])
    assert.deepEqual(plan.dueNowIds, ['stale-high', 'stale-low'])
    assert.deepEqual(plan.upcomingIds, ['fresh-w'])
    assert.equal(plan.nextRefreshInMs, 50_000)
  })

  it('builds hub focus streak summary with longest streak and consistency', () => {
    const summary = buildHubFocusStreakSummary(
      [
        { date: '2026-12-08', focusMinutes: 25, focusSessions: 1, mood: 'calm', targetMinutes: 60 },
        { date: '2026-12-09', focusMinutes: 50, focusSessions: 2, mood: 'sunny', targetMinutes: 60 },
        { date: '2026-12-10', focusMinutes: 75, focusSessions: 3, mood: 'sparkle', targetMinutes: 60 },
        { date: '2026-12-12', focusMinutes: 30, focusSessions: 1, mood: 'cozy', targetMinutes: 60 },
        { date: '2026-12-13', focusMinutes: 40, focusSessions: 2, mood: 'sunny', targetMinutes: 60 },
      ],
      '2026-12-13',
      10,
    )
    assert.equal(summary.currentStreakDays, 2)
    assert.equal(summary.longestStreakDays, 3)
    assert.equal(summary.totalActiveDays, 5)
    assert.equal(summary.consistencyPct, 50)
    assert.deepEqual(summary.bestDay, { date: '2026-12-10', minutes: 75 })
  })

  it('filters visible hub widgets by viewport, compact mode, and day period', () => {
    const widgets = [
      { id: 'desktop-only', title: 'Desktop', minViewport: 'desktop', priority: 'high' },
      { id: 'pomo', title: 'Pomo', priority: 'medium', preferredPeriods: ['morning'] },
      { id: 'quote', title: 'Quote', priority: 'low', compactAllowed: false },
      { id: 'pinned', title: 'Pinned', pinned: true, priority: 'low' },
    ]

    const mobile = filterVisibleHubWidgetsByContext(widgets, {
      viewport: 'mobile',
      dayPeriod: 'morning',
      compactMode: true,
    })
    assert.deepEqual(
      mobile.visible.map((w) => w.id),
      ['pinned', 'pomo'],
    )
    assert.deepEqual(mobile.boostedIds, ['pomo'])
    assert.deepEqual(mobile.hiddenIds, ['desktop-only', 'quote'])
  })

  it('packs widget slots into responsive rows and computes utilization', () => {
    const plan = packHubWidgetSlots(
      [
        { id: 'w1', colSpan: 2 },
        { id: 'w2', colSpan: 2 },
        { id: 'w3', colSpan: 1 },
      ],
      3,
    )
    assert.equal(plan.totalRows, 2)
    assert.equal(plan.rows[0].items.length, 1)
    assert.equal(plan.rows[0].remainingCols, 1)
    assert.equal(plan.rows[1].items.length, 2)
    assert.equal(plan.rows[1].usedCols, 3)
    assert.equal(plan.utilizationPct, 83)
  })

  it('formats compact hub digest string', () => {
    const digest = formatHubCompactDigest({
      daily: { date: '2026-12-13', mood: 'sunny', memo: '冲刺', focusSessions: 2, focusMinutes: 50 },
      countdown: {
        daysTogether: 365,
        nextAnniversaryYears: 1,
        nextAnniversaryDate: '2026-12-13',
        daysUntilAnniversary: 0,
        nextMilestoneDays: 500,
        daysUntilMilestone: 135,
        milestoneProgressPct: 50,
      },
      sync: {
        status: 'both-fresh',
        latestByAuthor: { tangwz: null, lixq: null },
        gapMinutes: 5,
        prompt: '',
      },
    })
    assert.ok(digest.includes('2026-12-13'))
    assert.ok(digest.includes('「冲刺」'))
    assert.ok(digest.includes('专注2次/50m'))
    assert.ok(digest.includes('相伴第365天'))
    assert.ok(digest.includes('双人已同步'))
  })

  it('summarizes widget engagement and filters invalid dwell events', () => {
    const summary = summarizeHubWidgetEngagement([
      { widgetId: 'pomo', dwellMs: 120_000, interactions: 3, completed: true },
      { widgetId: 'pomo', dwellMs: 60_000, interactions: 1, completed: false },
      { widgetId: 'quote', dwellMs: 30_000, interactions: 2, completed: true },
      { widgetId: '', dwellMs: 10_000 },
      { widgetId: 'bad', dwellMs: -5 },
    ])

    assert.equal(summary.engagedWidgetCount, 2)
    assert.equal(summary.totalDwellMs, 210_000)
    assert.equal(summary.topWidgetId, 'pomo')
    assert.deepEqual(summary.items[0], {
      widgetId: 'pomo',
      totalDwellMs: 180_000,
      sessions: 2,
      avgDwellMs: 90_000,
      totalInteractions: 4,
      completionRatePct: 50,
    })
  })

  it('ranks hub widgets by time-of-day, unread count, pinned, and muted state', () => {
    const ranking = rankHubWidgetsByPriority(
      [
        { id: 'muted-w', basePriority: 'high', unreadCount: 5, muted: true },
        { id: 'pomo', basePriority: 'medium', preferredPeriods: ['morning'] },
        { id: 'couple', basePriority: 'low', unreadCount: 4 },
        { id: 'pinned', basePriority: 'low', pinned: true },
      ],
      { dayPeriod: 'morning', boostUnread: true },
    )

    assert.equal(ranking.topWidgetId, 'pinned')
    assert.equal(ranking.unreadTotal, 9)
    assert.deepEqual(
      ranking.ranked.map((r) => r.id),
      ['pinned', 'pomo', 'couple', 'muted-w'],
    )
    assert.equal(ranking.ranked[3].score, -1)
    assert.deepEqual(ranking.ranked[3].reasons, ['muted'])
  })

  it('diffs and validates widget layout snapshots', () => {
    const diff = diffHubWidgetLayoutSnapshots(
      [
        { id: 'a', colSpan: 1 },
        { id: 'b', colSpan: 2 },
        { id: 'c', colSpan: 1 },
      ],
      [
        { id: 'c', colSpan: 1 },
        { id: 'b', colSpan: 3 },
        { id: 'd', colSpan: 2 },
      ],
    )

    assert.equal(diff.isValid, true)
    assert.deepEqual(diff.issues, [])
    assert.deepEqual(diff.addedIds, ['d'])
    assert.deepEqual(diff.removedIds, ['a'])
    assert.deepEqual(diff.movedIds, ['c', 'b'])
    assert.deepEqual(diff.resizedIds, ['b'])
    assert.deepEqual(diff.unchangedIds, [])

    const invalid = diffHubWidgetLayoutSnapshots([], [
      { id: 'x', colSpan: 0 },
      { id: 'x', colSpan: 1 },
    ])
    assert.equal(invalid.isValid, false)
    assert.deepEqual(invalid.issues, ['invalid-colSpan:x', 'duplicate-widget-id:x'])
  })
})
