import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTravelOfflineHtml } from '../src/utils/travelOfflinePack.ts'

test('buildTravelOfflineHtml renders trip details, itinerary, checklist and escapes HTML', () => {
  const html = buildTravelOfflineHtml({
    exportedAt: '2026-12-12',
    trip: {
      id: 1,
      author: 'tangwz',
      title: '厦门 <看海>',
      destination: '厦门',
      start_date: '2026-12-20',
      end_date: '2026-12-22',
      status: 'planning',
      cover_image: '',
      note: '记得带相机',
      itinerary: [
        { id: 'd1', date: '2026-12-20', content: '鼓浪屿：日光岩、菽庄花园，早点坐船' },
      ],
      checklist: [
        { id: 'c1', content: '身份证', done: true },
        { id: 'c2', content: '防晒霜', done: false },
      ],
      created_at: 1,
      updated_at: 1,
    },
  })

  assert.match(html, /厦门 &lt;看海&gt;/)
  assert.match(html, /第 1 天 · 2026-12-20/)
  assert.match(html, /鼓浪屿：日光岩、菽庄花园/)
  assert.match(html, /行前清单（1\/2）/)
  assert.match(html, /离线导出于 2026-12-12/)
})
