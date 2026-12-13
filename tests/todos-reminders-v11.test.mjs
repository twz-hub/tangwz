import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  buildTodoReminderV11EscalationReport,
  buildTodoReminderV11Digest,
  formatV11DigestPlainText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v11', () => {
  it('buildTodoReminderV11EscalationReport classifies scheduled items into escalation tiers', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '高优逾期', author: 'tangwz', done: false },
      { id: 2, content: '普通逾期超过24h', author: 'lixq', done: false },
      { id: 3, content: '高优30分钟内到期', author: 'tangwz', done: false },
      { id: 4, content: '普通1.5小时内到期', author: 'lixq', done: false },
      { id: 5, content: '今晚到期', author: 'tangwz', done: false },
      { id: 6, content: '下周排期', author: 'lixq', done: false },
      { id: 7, content: '未排期事项', author: 'tangwz', done: false },
      { id: 8, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-12T08:00', priority: 'normal' },
      '3': { dueAt: '2026-12-13T10:30', priority: 'high' },
      '4': { dueAt: '2026-12-13T11:30', priority: 'normal' },
      '5': { dueAt: '2026-12-13T20:00', priority: 'medium' },
      '6': { dueAt: '2026-12-18T10:00', priority: 'normal' },
      '8': { dueAt: '2026-12-13T08:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const report = buildTodoReminderV11EscalationReport(model, now, 3)

    assert.equal(report.totalEvaluated, 6)
    assert.equal(report.hasCritical, true)
    assert.deepEqual(report.counts, {
      critical: 3,
      warning: 1,
      watch: 1,
      normal: 1,
    })
    assert.equal(report.topActionable.length, 3)
    assert.equal(report.topActionable[0].tier, 'critical')
    assert.match(report.summaryText, /严重预警 3 项/)
    assert.match(report.summaryText, /临近警告 1 项/)
  })

  it('buildTodoReminderV11Digest summarizes priority, author, and nextDueItem', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '已逾期', author: 'tangwz', done: false },
      { id: 2, content: '最近到期', author: 'lixq', done: false },
      { id: 3, content: '稍后到期', author: 'tangwz', done: false },
      { id: 4, content: '未排期', author: 'lixq', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T09:00', priority: 'high' },
      '2': { dueAt: '2026-12-13T11:00', priority: 'medium' },
      '3': { dueAt: '2026-12-14T09:00', priority: 'normal' },
      '4': { priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const digest = buildTodoReminderV11Digest(model, now)
    const escalation = buildTodoReminderV11EscalationReport(model, now)

    assert.equal(digest.totalPending, 3)
    assert.equal(digest.scheduledCount, 3)
    assert.equal(digest.unscheduledCount, 0)
    assert.deepEqual(digest.byPriority, { high: 1, medium: 1, normal: 1 })
    assert.deepEqual(digest.byAuthor, { tangwz: 2, lixq: 1 })
    assert.equal(digest.nextDueItem?.id, 2)

    const plain = formatV11DigestPlainText(digest, escalation)
    assert.match(plain, /【提醒摘要 v11】共 3 项待办（已排期 3 \/ 未排期 0）/)
    assert.match(plain, /优先级分布：高 1 · 中 1 · 普通 1/)
    assert.match(plain, /下一到期：最近到期（2026-12-13T11:00）/)
  })

  it('handles empty todo list gracefully', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const model = buildReminderCenterModel([], {}, now)
    const escalation = buildTodoReminderV11EscalationReport(model, now)
    const digest = buildTodoReminderV11Digest(model, now)

    assert.equal(escalation.totalEvaluated, 0)
    assert.equal(escalation.hasCritical, false)
    assert.equal(escalation.summaryText, '暂无已排期待办')
    assert.equal(digest.totalPending, 0)
    assert.equal(digest.nextDueItem, null)
    assert.equal(formatV11DigestPlainText(digest, escalation), '【提醒摘要 v11】当前暂无待办事项')
  })
})
