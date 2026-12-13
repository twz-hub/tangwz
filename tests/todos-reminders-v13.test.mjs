import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReminderCenterModel,
  evaluateTodoReminderV13Escalation,
  buildTodoReminderV13BatchPlan,
  formatV13EscalationDigestText,
} from '../src/lib/todoReminders.ts'

describe('Todos Reminders v13', () => {
  it('evaluateTodoReminderV13Escalation assigns tiers and cadenceMinutes by overdue/urgency', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const todos = [
      { id: 1, content: '已完成项', author: 'tangwz', done: true },
      { id: 2, content: '无截止时间', author: 'lixq', done: false },
      { id: 3, content: '高优逾期', author: 'tangwz', done: false },
      { id: 4, content: '普通逾期45分钟', author: 'lixq', done: false },
      { id: 5, content: '普通刚逾期10分钟', author: 'tangwz', done: false },
      { id: 6, content: '高优30分钟后到期', author: 'lixq', done: false },
      { id: 7, content: '三天后到期', author: 'tangwz', done: false },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T08:00', priority: 'high' },
      '2': { priority: 'medium' },
      '3': { dueAt: '2026-12-13T09:30', priority: 'high' },
      '4': { dueAt: '2026-12-13T09:15', priority: 'normal' },
      '5': { dueAt: '2026-12-13T09:50', priority: 'normal' },
      '6': { dueAt: '2026-12-13T10:30', priority: 'high' },
      '7': { dueAt: '2026-12-16T10:00', priority: 'normal' },
    }

    const model = buildReminderCenterModel(todos, reminders, now)
    const byId = new Map(model.items.map((it) => [it.id, evaluateTodoReminderV13Escalation(it, now)]))

    const doneEval = evaluateTodoReminderV13Escalation(
      { ...model.items[0], done: true },
      now,
    )
    assert.equal(doneEval.tier, 'none')
    assert.equal(doneEval.cadenceMinutes, 0)

    assert.equal(byId.get(2).tier, 'none')

    assert.equal(byId.get(3).tier, 'urgent')
    assert.equal(byId.get(3).cadenceMinutes, 15)
    assert.equal(byId.get(3).overdueMinutes, 30)

    assert.equal(byId.get(4).tier, 'firm')
    assert.equal(byId.get(4).cadenceMinutes, 60)
    assert.equal(byId.get(4).overdueMinutes, 45)

    assert.equal(byId.get(5).tier, 'gentle')
    assert.equal(byId.get(5).cadenceMinutes, 180)
    assert.equal(byId.get(5).overdueMinutes, 10)

    assert.equal(byId.get(6).tier, 'firm')
    assert.equal(byId.get(6).cadenceMinutes, 30)
    assert.equal(byId.get(6).overdueMinutes, 0)

    assert.equal(byId.get(7).tier, 'none')
    assert.equal(byId.get(7).cadenceMinutes, 0)
  })

  it('buildTodoReminderV13BatchPlan aggregates tiers and quiet-hours deferrals', () => {
    const nowLate = new Date('2026-12-13T21:30:00').getTime()
    const quiet = { enabled: true, startHour: 22, endHour: 8 }
    const todos = [
      { id: 1, content: '高优待办', author: 'tangwz', done: false },
      { id: 2, content: '普通待办', author: 'lixq', done: false },
      { id: 3, content: '已完成忽略', author: 'tangwz', done: true },
    ]
    const reminders = {
      '1': { dueAt: '2026-12-13T21:00', priority: 'high' },
      '2': { dueAt: '2026-12-14T10:00', priority: 'normal' },
      '3': { dueAt: '2026-12-13T20:00', priority: 'high' },
    }

    const model = buildReminderCenterModel(todos, reminders, nowLate)
    const plan = buildTodoReminderV13BatchPlan(model, nowLate, quiet)

    assert.equal(plan.totalEvaluated, 2)
    assert.equal(plan.escalatedCount, 1)
    assert.equal(plan.deferredCount, 1)
    assert.deepEqual(plan.byTier, {
      none: 1,
      gentle: 0,
      firm: 0,
      urgent: 1,
    })
    assert.equal(plan.reschedulePlans.length, 2)
    assert.equal(plan.reschedulePlans[0].nextDueAt, '2026-12-14T08:00')
    assert.equal(plan.reschedulePlans[0].deferredByQuietHours, true)
    assert.equal(plan.reschedulePlans[1].nextDueAt, '2026-12-14T09:00')
    assert.equal(plan.reschedulePlans[1].deferredByQuietHours, false)
  })

  it('formatV13EscalationDigestText formats empty and populated plans', () => {
    const now = new Date('2026-12-13T10:00:00').getTime()
    const emptyModel = buildReminderCenterModel([], {}, now)
    const emptyPlan = buildTodoReminderV13BatchPlan(emptyModel, now)
    assert.equal(formatV13EscalationDigestText(emptyPlan), '【提醒摘要 v13】当前暂无待办事项')

    const todos = [{ id: 1, content: '紧急事项', author: 'tangwz', done: false }]
    const reminders = { '1': { dueAt: '2026-12-13T09:00', priority: 'high' } }
    const model = buildReminderCenterModel(todos, reminders, now)
    const plan = buildTodoReminderV13BatchPlan(model, now)
    const text = formatV13EscalationDigestText(plan)

    assert.match(text, /【提醒摘要 v13】共评估 1 项待办（升级提醒 1 项，静默顺延 0 项）/)
    assert.match(text, /升级分布：紧急 1 · 重点 0 · 轻度 0 · 常规 0/)
  })
})
