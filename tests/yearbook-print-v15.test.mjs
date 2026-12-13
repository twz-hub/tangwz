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
  buildYearbookPrintBleedAndChapterSummary,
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

test('buildYearbookPrintBleedAndChapterSummary returns continuous layout and no-bleed summary by default', () => {
  const summary = buildYearbookPrintBleedAndChapterSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    includeBleedMarks: false,
    pageBreakPerMemory: false,
  })

  assert.equal(summary.editionTag, 'PRINT STUDIO V15 · 出血裁切与章节分页汇总')
  assert.equal(summary.bleedEnabled, false)
  assert.equal(summary.chapterBreakMode, 'continuous')
  assert.equal(summary.chapterBreakLabel, '连续排版')
  assert.equal(summary.totalMemories, 2)
  assert.ok(summary.chapterCount >= 1)
  assert.ok(summary.estimatedPages >= 1)
  assert.match(summary.bleedStatusLabel, /^无出血裁切线（安全边距 \d+mm）$/)
  assert.match(summary.summaryLine, /连续排版/)
})

test('buildYearbookPrintBleedAndChapterSummary reflects bleed marks and per-memory page breaks', () => {
  const summary = buildYearbookPrintBleedAndChapterSummary(sampleRecords, {
    includeBleedMarks: true,
    pageBreakPerMemory: true,
    marginPreset: 'wide',
  })

  assert.equal(summary.bleedEnabled, true)
  assert.equal(summary.chapterBreakMode, 'per-memory')
  assert.equal(summary.chapterBreakLabel, '逐条分页')
  assert.match(summary.bleedStatusLabel, /^含 \d+mm 出血与裁切线（安全边距 \d+mm）$/)
  assert.match(summary.summaryLine, /逐条分页/)
  assert.match(summary.summaryLine, /含 \d+mm 出血与裁切线/)
})

test('buildYearbookPrintBleedAndChapterSummary handles empty records gracefully', () => {
  const summary = buildYearbookPrintBleedAndChapterSummary([])

  assert.equal(summary.totalMemories, 0)
  assert.equal(summary.chapterCount, 0)
  assert.equal(summary.estimatedPages, 0)
  assert.match(summary.summaryLine, /^暂无记忆条目/)
})
