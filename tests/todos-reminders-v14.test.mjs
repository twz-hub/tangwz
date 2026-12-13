import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  evaluateTodoReminderV14WorkloadBalance,
  buildTodoReminderV14FocusSession,
  formatV14WorkloadDigestText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v14', () => {
  it('evaluateTodoReminderV14WorkloadBalance handles empty and single-author models', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyReport = evaluateTodoReminderV14WorkloadBalance(emptyModel)
    assert.equal(emptyReport.totalPending, 0)
    assert.equal(emptyReport.isBalanced, true)
    assert.equal(emptyReport.rebalanceCandidates.length, 0)

    const singleTodos = [
      { id: 1, content: '整理照片', author: 'tangwz', done: false },
    ]
    const singleReminders = {
      '1': { dueAt: '2026-12-13T12:00', priority: 'normal' },
    }
    const singleModel = buildReminderCenterModel(singleTodos, singleReminders, now)
    const singleReport = evaluateTodoReminderV14WorkloadBalance(singleModel)
    assert.equal(singleReport.totalPending, 1)
    assert.equal(singleReport.authors.length, 1)
    assert.equal(singleReport.isBalanced, true)
    assert.equal(singleReport.imbalanceScore, 0)
  })

  it('evaluateTodoReminderV14WorkloadBalance detects imbalance and suggests rebalance candidates', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '高优逾期', author: 'tangwz', done: false },
      { id: 2, content: '高优今日', author: 'tangwz', done: false },
      { id: 3, content: '普通待办', author: 'tangwz', done: false },
      { id: 4, content: '轻度待办', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T15:00', priority: 'high' },
      '3': { dueAt: '2026-12-14T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-14T11:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const report = evaluateTodoReminderV14WorkloadBalance(model, 2)

    assert.equal(report.totalPending, 4)
    assert.equal(report.authors[0].author, 'tangwz')
    assert.equal(report.authors[0].loadScore, 8)
    assert.equal(report.authors[1].author, 'lixq')
    assert.equal(report.authors[1].loadScore, 1)
    assert.equal(report.imbalanceScore, 7)
    assert.equal(report.isBalanced, false)
    assert.equal(report.rebalanceCandidates.length, 2)
    assert.equal(report.rebalanceCandidates[0].fromAuthor, 'tangwz')
    assert.equal(report.rebalanceCandidates[0].toAuthor, 'lixq')
    assert.equal(report.rebalanceCandidates[0].id, 3)
  })

  it('buildTodoReminderV14FocusSession respects quiet hours and time budget', () => {
    const nowDay = new Date('2026-12-13T10:00:00').getTime()
    const nowNight = new Date('2026-12-13T23:00:00').getTime()
    const quiet = { enabled: true, startHour: 22, endHour: 8 }

    const todos = [
      { id: 1, content: '高优A', author: 'tangwz', done: false },
      { id: 2, content: '高优B', author: 'lixq', done: false },
      { id: 3, content: '中优C', author: 'tangwz', done: false },
      { id: 4, content: '普通D', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:30', priority: 'high' },
      '2': { dueAt: '2026-12-13T11:00', priority: 'high' },
      '3': { dueAt: '2026-12-13T12:00', priority: 'medium' },
      '4': { dueAt: '2026-12-14T10:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, nowDay)

    const quietSession = buildTodoReminderV14FocusSession(model, nowNight, { quietHours: quiet })
    assert.equal(quietSession.activeInQuietHours, true)
    assert.equal(quietSession.selectedItems.length, 0)
    assert.equal(quietSession.estimatedMinutes, 0)

    const daySession = buildTodoReminderV14FocusSession(model, nowDay, {
      maxItems: 3,
      maxMinutes: 35,
      quietHours: quiet,
    })
    assert.equal(daySession.activeInQuietHours, false)
    assert.equal(daySession.selectedItems.length, 3)
    assert.equal(daySession.estimatedMinutes, 35)
    assert.deepEqual(
      daySession.selectedItems.map((i) => i.id),
      [1, 2, 4],
    )
  })

  it('formatV14WorkloadDigestText formats empty and populated reports', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyReport = evaluateTodoReminderV14WorkloadBalance(emptyModel)
    assert.equal(formatV14WorkloadDigestText(emptyReport), '【提醒摘要 v14】当前暂无待办事项')

    const todos = [
      { id: 1, content: '高优事项', author: 'tangwz', done: false },
      { id: 2, content: '中优事项', author: 'tangwz', done: false },
      { id: 3, content: '普通事项', author: 'tangwz', done: false },
      { id: 4, content: '另一人事项', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T11:00', priority: 'medium' },
      '3': { dueAt: '2026-12-14T10:00', priority: 'normal' },
      '4': { dueAt: '2026-12-14T11:00', priority: 'normal' },
    }
    const model = buildReminderCenterModel(todos, reminders, now)
    const report = evaluateTodoReminderV14WorkloadBalance(model)
    const focus = buildTodoReminderV14FocusSession(model, now)
    const text = formatV14WorkloadDigestText(report, focus)

    assert.match(text, /【提醒摘要 v14】共 4 项待办（负载差 6，建议协同分担 3 项）/)
    assert.match(text, /专注建议：建议专注 30 分钟处理 3 项高优待办/)
  })
})
