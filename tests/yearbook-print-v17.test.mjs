import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z0-9]+$/i.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context)
    }
    return nextResolve(specifier, context)
  },
})

const {
  buildYearbookPrintLayoutAndTocSummary,
  DEFAULT_YEARBOOK_PRINT_CONFIG,
} = await import('../src/lib/yearbook-print.ts')

const sampleRecords = [
  {
    id: 'm-1',
    source: 'moment',
    date: '2026-02-14',
    title: '春日漫步',
    content: '一起沿着湖边走了很久，风很轻。',
    author: 'Tangwz',
    photos: [{ dataUrl: 'data:image/jpeg;base64,AAAA', caption: '湖边' }],
  },
  {
    id: 'm-2',
    source: 'blog',
    date: '2026-06-21',
    title: '夏至夜话',
    content: '写下今年最想记住的几件小事。',
    author: 'Lixq',
    photos: [],
  },
]

test('buildYearbookPrintLayoutAndTocSummary returns default layout preset and TOC summary', () => {
  const summary = buildYearbookPrintLayoutAndTocSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
  })

  assert.equal(summary.editionTag, 'PRINT STUDIO V17 · 版式预设与目录清样')
  assert.equal(summary.paperSize, 'A4')
  assert.equal(summary.orientation, 'portrait')
  assert.equal(summary.columnLayout, 'single')
  assert.equal(summary.includeToc, true)
  assert.equal(summary.tocEntryCount, 2)
  assert.match(summary.layoutPresetLabel, /A4 · 纵向 · 单栏正文/)
  assert.match(summary.tocPageRangeLabel, /^目录 2 篇（p\.\d+–\d+）$/)
  assert.match(summary.summaryLine, /A4 · 纵向 · 单栏正文/)
})

test('buildYearbookPrintLayoutAndTocSummary reflects custom layout, disabled TOC, and page-break options', () => {
  const summary = buildYearbookPrintLayoutAndTocSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    paperSize: 'A5',
    orientation: 'landscape',
    columnLayout: 'two-column',
    includeToc: false,
    includeBleedMarks: true,
    pageBreakPerMemory: true,
  })

  assert.equal(summary.paperSize, 'A5')
  assert.equal(summary.orientation, 'landscape')
  assert.equal(summary.columnLayout, 'two-column')
  assert.equal(summary.includeToc, false)
  assert.equal(summary.tocEntryCount, 0)
  assert.equal(summary.tocPageRangeLabel, '未启用目录')
  assert.equal(summary.includeBleedMarks, true)
  assert.equal(summary.pageBreakPerMemory, true)
  assert.match(summary.summaryLine, /A5 · 横向 · 双栏排版/)
  assert.match(summary.summaryLine, /未启用目录/)
  assert.match(summary.summaryLine, /逐条分页/)
  assert.match(summary.summaryLine, /含出血裁切线/)
})

test('buildYearbookPrintLayoutAndTocSummary handles empty records gracefully', () => {
  const summary = buildYearbookPrintLayoutAndTocSummary([])

  assert.equal(summary.tocEntryCount, 0)
  assert.equal(summary.tocPageRangeLabel, '暂无目录条目')
  assert.match(summary.summaryLine, /^暂无记忆条目/)
})
