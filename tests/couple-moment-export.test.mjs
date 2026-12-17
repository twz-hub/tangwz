import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  COUPLE_MOMENT_EXPORT_DEFAULT_BYTES,
  COUPLE_MOMENT_EXPORT_LIMIT_BYTES,
  COUPLE_MOMENT_EXPORT_RECORD_LIMIT,
  CoupleMomentExportTooLargeError,
  buildCoupleMomentExport,
  countCoupleMomentExportTextBytes,
  coupleMomentExportFilename,
  measureCoupleMomentExport,
  projectCoupleMomentExportRows,
  verifyCoupleMomentExportSize,
} from '../src/lib/couple-moment-export.ts'

const coupleViewSource = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
const exportComponentSource = readFileSync(new URL('../src/components/CoupleMomentExport.vue', import.meta.url), 'utf8')

function moment(id, patch = {}) {
  return {
    id,
    author: 'Tangwz',
    content: `第 ${id} 条公开记录`,
    images: [],
    created_at: new Date(`2026-05-${String(id).padStart(2, '0')}T12:00:00`).getTime(),
    ...patch,
  }
}

function parseJson(text) {
  return JSON.parse(text)
}

function parseCsv(text) {
  const rows = []
  let cells = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"'
      index++
    } else if (character === '"') {
      quoted = !quoted
    } else if (character === ',' && !quoted) {
      cells.push(cell)
      cell = ''
    } else if (character === '\r' && text[index + 1] === '\n' && !quoted) {
      cells.push(cell)
      rows.push(cells)
      cells = []
      cell = ''
      index++
    } else {
      cell += character
    }
  }
  assert.equal(quoted, false, 'CSV must finish outside a quoted cell')
  if (cell || cells.length) {
    cells.push(cell)
    rows.push(cells)
  }
  return rows
}

test('public CoupleView keeps browsing while export exists only in authenticated management tools', () => {
  const toolsSource = readFileSync(new URL('../src/components/guestbook/AdminVisitorTools.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(coupleViewSource, /CoupleMomentExport|导出当前命中动态|去管理台/)
  assert.match(coupleViewSource, /<CoupleMomentArchive/)
  assert.match(coupleViewSource, /<section\b[^>]*\bid="couple-moments"[^>]*class="moments glass liquid-glass"[^>]*>[\s\S]*<section\b[^>]*\bid="couple-album"[^>]*class="album glass liquid-glass"[^>]*aria-labelledby="couple-album-title"[^>]*>/)
  assert.match(toolsSource, /v-if="authenticated"/)
  assert.match(toolsSource, /<div v-if="momentsOpen"/)
  assert.match(toolsSource, /<CoupleMomentExport[\s\S]*:moments="momentArchive\.visible"/)
  assert.match(toolsSource, /:loaded-count="moments\.length"/)
  assert.match(toolsSource, /:invalid-filter="Boolean\(momentArchive\.error\)"/)
  assert.doesNotMatch(exportComponentSource, /coupleListMomentsPaged|fetchJson|localStorage|safeStorage|\/api\//)
  assert.match(exportComponentSource, /不会自动加载历史、读取私密手账或访问服务器/)
  assert.match(exportComponentSource, /不包含照片 URL、图片字节、搜索词、筛选条件或口令/)
  assert.match(exportComponentSource, /回收下载 URL/)
})

test('projection keeps only bounded public metadata and never copies image addresses', () => {
  const source = [moment(1, {
    author: 'A'.repeat(100),
    content: '正文'.repeat(400),
    images: ['data:image/png;base64,secret', '  ', 'https://example.invalid/private.jpg'],
  }), moment(2, { created_at: Number.NaN, content: null })]
  const before = structuredClone(source)
  const rows = projectCoupleMomentExportRows(source)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].author.length, 80)
  assert.equal(Array.from(rows[0].content).length, 500)
  assert.equal(rows[0].photoCount, 2)
  assert.equal(rows[0].date, '2026-05-01')
  assert.equal(rows[1].date, null)
  assert.equal(rows[1].content, '')
  assert.deepEqual(source, before)
  assert.doesNotMatch(JSON.stringify(rows), /data:image|example\.invalid|private\.jpg/)
})

test('JSON export is a versioned local projection with no image URL or filter state', () => {
  const result = buildCoupleMomentExport([
    moment(1, { content: '第一条', images: ['data:image/jpeg;base64,AAAA'] }),
    moment(2, { author: 'Lixq', content: '第二条', images: ['remote.jpg', ''] }),
  ], 'json')
  const data = parseJson(result.text)
  assert.deepEqual(Object.keys(data), ['format', 'version', 'records'])
  assert.equal(data.format, 'tangwz-couple-moments')
  assert.equal(data.version, 1)
  assert.deepEqual(data.records, [
    { date: '2026-05-01', author: 'Tangwz', content: '第一条', photoCount: 1 },
    { date: '2026-05-02', author: 'Lixq', content: '第二条', photoCount: 1 },
  ])
  assert.doesNotMatch(result.text, /data:image|remote\.jpg|查询|筛选|token/i)
  assert.equal(result.summary.recordCount, 2)
  assert.equal(result.summary.photoCount, 2)
  assert.equal(result.summary.format, 'json')
  assert.equal(result.summary.fileBytes, countCoupleMomentExportTextBytes(result.text))
  assert.equal(result.summary.limitBytes, COUPLE_MOMENT_EXPORT_DEFAULT_BYTES)
})

test('CSV export uses BOM/CRLF, quotes cells, and protects spreadsheet formula starters', () => {
  const result = buildCoupleMomentExport([moment(1, {
    author: '  +cmd',
    content: '=HYPERLINK("https://evil.invalid"), 第一行\r\n第二行',
    images: ['x'],
  })], 'csv')
  assert.equal(result.text.charCodeAt(0), 0xfeff)
  assert.match(result.text, /^﻿"日期","作者","正文","照片数"\r\n/)
  assert.match(result.text, /'  \+cmd/)
  assert.match(result.text, /'=HYPERLINK\(""https:\/\/evil\.invalid""\), 第一行/)
  assert.doesNotMatch(result.text, /data:image|remote|筛选条件/)
  const rows = parseCsv(result.text.replace(/^﻿/, ''))
  assert.deepEqual(rows, [
    ['日期', '作者', '正文', '照片数'],
    ['2026-05-01', "'  +cmd", "'=HYPERLINK(\"https://evil.invalid\"), 第一行\r\n第二行", '1'],
  ])
  assert.equal(result.summary.format, 'csv')
  assert.equal(result.summary.photoCount, 1)
  assert.equal(result.summary.fileBytes, countCoupleMomentExportTextBytes(result.text))
})

test('CSV protects formulas preceded by Arabic letter mark and preserves doubled quotes', () => {
  const result = buildCoupleMomentExport([moment(1, {
    author: '؜=1+1',
    content: 'He said "yes"',
  })], 'csv')
  const rows = parseCsv(result.text.replace(/^﻿/, ''))
  assert.deepEqual(rows[1], ['2026-05-01', "'؜=1+1", 'He said "yes"', '0'])
  assert.match(result.text, /"'؜=1\+1"/)
  assert.match(result.text, /"He said ""yes"""/)
})

test('JSON and CSV use the same selected records and report exact byte sizes', () => {
  const records = [moment(1), moment(2, { content: '😀'.repeat(20) })]
  const json = buildCoupleMomentExport(records, 'json', 500_000)
  const csv = buildCoupleMomentExport(records, 'csv', 500_000)
  assert.equal(json.summary.recordCount, csv.summary.recordCount)
  assert.equal(json.summary.photoCount, csv.summary.photoCount)
  assert.equal(json.summary.contentBytes, csv.summary.contentBytes)
  assert.equal(measureCoupleMomentExport(records, 'json', 500_000).fileBytes, json.summary.fileBytes)
  assert.equal(measureCoupleMomentExport(records, 'csv', 500_000).fileBytes, csv.summary.fileBytes)
  assert.equal(verifyCoupleMomentExportSize(json.text, json.summary.fileBytes, 500_000), true)
  assert.equal(verifyCoupleMomentExportSize(csv.text, csv.summary.fileBytes, 500_000), true)
  assert.equal(verifyCoupleMomentExportSize(json.text, json.summary.fileBytes + 1, 500_000), false)
  assert.equal(verifyCoupleMomentExportSize(json.text, json.summary.fileBytes, 1), false)
  assert.equal(verifyCoupleMomentExportSize(json.text, Number.NaN, 500_000), false)
})

test('byte limits fail closed and cannot exceed the hard maximum', () => {
  assert.throws(() => buildCoupleMomentExport([moment(1)], 'json', 1), CoupleMomentExportTooLargeError)
  const summary = measureCoupleMomentExport([moment(1)], 'json', Number.POSITIVE_INFINITY)
  assert.equal(summary.limitBytes, COUPLE_MOMENT_EXPORT_LIMIT_BYTES)
  assert.equal(summary.maximumBytes, COUPLE_MOMENT_EXPORT_LIMIT_BYTES)
  const many = Array.from({ length: 20 }, (_, index) => moment(index + 1, { content: 'x'.repeat(500) }))
  assert.throws(() => buildCoupleMomentExport(many, 'csv', 100), CoupleMomentExportTooLargeError)
})

test('record count is bounded and rejects an oversized loaded projection', () => {
  const records = Array.from({ length: COUPLE_MOMENT_EXPORT_RECORD_LIMIT + 1 }, (_, index) => moment((index % 28) + 1))
  assert.throws(() => projectCoupleMomentExportRows(records), /一次最多导出 2,000 条已加载动态/)
  assert.throws(() => buildCoupleMomentExport(records, 'json'), /一次最多导出 2,000 条已加载动态/)
})

test('filename never includes query, author, or image data and follows local date', () => {
  const date = new Date(2026, 8, 7, 23, 59)
  assert.equal(coupleMomentExportFilename('json', date), 'couple-moments-20260907.json')
  assert.equal(coupleMomentExportFilename('csv', date), 'couple-moments-20260907.csv')
  assert.doesNotMatch(coupleMomentExportFilename('json', date), /海边|Tangwz|data:/)
})

test('empty projections still produce a valid header-only file without a network dependency', () => {
  const json = buildCoupleMomentExport([], 'json')
  const csv = buildCoupleMomentExport([], 'csv')
  assert.deepEqual(parseJson(json.text), { format: 'tangwz-couple-moments', version: 1, records: [] })
  assert.deepEqual(parseCsv(csv.text.replace(/^﻿/, '')), [['日期', '作者', '正文', '照片数']])
  assert.equal(json.summary.recordCount, 0)
  assert.equal(csv.summary.recordCount, 0)
  assert.equal(json.summary.photoCount, 0)
  assert.equal(csv.summary.photoCount, 0)
})
