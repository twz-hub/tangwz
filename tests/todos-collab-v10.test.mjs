import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCollabActivityDigest,
  batchAssignAndHandoff,
  getSharedChecklistTemplates,
  instantiateChecklistTemplate,
} from '../src/lib/todos-collab-v10.ts'

describe('Todos Collab v10', () => {
  it('buildCollabActivityDigest summarizes checkins, handoffs, and completions in window', () => {
    const todos = [
      { id: 1, author: 'tangwz', content: '预订餐厅', done: true },
      { id: 2, author: 'lixq', content: '买电影票', done: false },
    ]
    const collabMap = {
      '1': {
        assignee: 'tangwz',
        updatedAt: 2000,
        checkins: [
          { id: 'c1', author: 'tangwz', message: '已订好靠窗位', createdAt: 1500 },
          { id: 'c0', author: 'tangwz', message: '窗口外旧打卡', createdAt: 500 },
        ],
      },
      '2': {
        assignee: 'lixq',
        handoff: 'needs-review',
        updatedAt: 2500,
      },
    }

    const digest = buildCollabActivityDigest(todos, {
      collabMap,
      sinceTs: 1000,
      untilTs: 3000,
      limit: 5,
    })

    assert.equal(digest.totalEvents, 3)
    assert.equal(digest.eventsByActor.tangwz, 2)
    assert.equal(digest.eventsByActor.lixq, 1)
    assert.equal(digest.highlights[0].todoId, 2)
    assert.equal(digest.highlights[0].kind, 'handoff')
    assert.match(digest.summaryText, /共 3 条协作动态/)
  })

  it('batchAssignAndHandoff applies newer updates and skips stale timestamps', () => {
    const initial = {
      '1': { assignee: 'tangwz', handoff: 'none', updatedAt: 2000 },
      '2': { assignee: 'lixq', updatedAt: 1000 },
    }

    const result = batchAssignAndHandoff(
      initial,
      [
        { todoId: 1, assignee: 'lixq', handoff: 'waiting-partner', updatedAt: 1500 }, // stale
        { todoId: 2, assignee: 'shared', handoff: 'needs-review', updatedAt: 2500 }, // newer
        { todoId: 3, assignee: 'tangwz', updatedAt: 3000 }, // new entry
      ],
      { nowTs: 3000 },
    )

    assert.deepEqual(result.appliedIds, ['2', '3'])
    assert.deepEqual(result.skippedIds, ['1'])
    assert.equal(result.nextMap['1'].assignee, 'tangwz')
    assert.equal(result.nextMap['2'].assignee, 'shared')
    assert.equal(result.nextMap['2'].handoff, 'needs-review')
    assert.equal(result.nextMap['3'].assignee, 'tangwz')
  })

  it('getSharedChecklistTemplates and instantiateChecklistTemplate deduplicate existing items', () => {
    const templates = getSharedChecklistTemplates()
    assert.equal(templates.length, 3)
    assert.deepEqual(
      templates.map((t) => t.id),
      ['weekend-date', 'trip-prep', 'home-reset'],
    )

    const created = instantiateChecklistTemplate('weekend-date', {
      existingContents: ['预订周末餐厅'],
      defaultAuthor: 'lixq',
    })

    assert.equal(created.length, 2)
    assert.equal(created[0].content, '挑选想看的电影或展览')
    assert.equal(created[0].author, 'lixq')
    assert.equal(created[1].content, '准备合照或拍立得相纸')
    assert.equal(created[1].assignee, 'shared')
    assert.equal(created[1].author, 'lixq')
  })
})
