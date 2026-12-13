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
  buildYearbookPrintReadySummary,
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

test('buildYearbookPrintReadySummary returns ready status and v13 metadata for standard config', () => {
  const summary = buildYearbookPrintReadySummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    includeToc: true,
    includeBleedMarks: false,
    bindingStyle: 'saddle-stitch',
  })

  assert.equal(summary.editionTag, 'PRINT STUDIO V13 · 印前总览与章节目录校验')
  assert.ok(summary.chapterCount >= 1)
  assert.equal(summary.tocIncluded, true)
  assert.equal(summary.bleedEnabled, false)
  assert.equal(summary.duplexFlipEdge, 'short-edge')
  assert.equal(summary.readyStatus, 'ready')
  assert.match(summary.summaryLine, /含目录/)
  assert.match(summary.summaryLine, /无出血线/)
  assert.match(summary.summaryLine, /短边翻转/)
  assert.match(summary.summaryLine, /印前就绪/)
})

test('buildYearbookPrintReadySummary reflects bleed marks, no-toc, and long-edge flip', () => {
  const summary = buildYearbookPrintReadySummary(sampleRecords, {
    includeToc: false,
    includeBleedMarks: true,
    bindingStyle: 'perfect-bound',
    marginPreset: 'wide',
  })

  assert.equal(summary.tocIncluded, false)
  assert.equal(summary.bleedEnabled, true)
  assert.equal(summary.marginPreset, 'wide')
  assert.equal(summary.duplexFlipEdge, 'long-edge')
  assert.equal(summary.readyStatus, 'ready')
  assert.match(summary.summaryLine, /无目录/)
  assert.match(summary.summaryLine, /含出血裁切线/)
  assert.match(summary.summaryLine, /长边翻转/)
})

test('buildYearbookPrintReadySummary marks needs-review when empty or exceeding volume limit', () => {
  const emptySummary = buildYearbookPrintReadySummary([])
  assert.equal(emptySummary.readyStatus, 'needs-review')
  assert.match(emptySummary.summaryLine, /需复核分册或内容/)

  const manyRecords = Array.from({ length: 70 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    key: `m-${idx + 1}`,
    source: 'moment',
    date: '2026-03-01',
    title: `记忆 ${idx + 1}`,
    content: '一段简短的日常记录。',
    author: 'Tangwz',
    photos: [],
  }))

  const splitSummary = buildYearbookPrintReadySummary(manyRecords, {
    bindingStyle: 'saddle-stitch',
    pageBreakPerMemory: true,
  })
  assert.equal(splitSummary.readyStatus, 'needs-review')
})
