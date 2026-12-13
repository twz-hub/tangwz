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
  buildYearbookPrintDispatchSheet,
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

test('buildYearbookPrintDispatchSheet returns ready-to-print dispatch sheet for standard config', () => {
  const sheet = buildYearbookPrintDispatchSheet(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    paperSize: 'A4',
    orientation: 'portrait',
    marginPreset: 'standard',
  })

  assert.equal(sheet.editionTag, 'PRINT STUDIO V14 · 分册页码编排与印前校对单')
  assert.equal(sheet.volumeLabel, '单册装订')
  assert.equal(sheet.dispatchStatus, 'ready-to-print')
  assert.match(sheet.pageRangeLabel, /^第 1–\d+ 页$/)
  assert.match(sheet.paperSpecLabel, /A4 · 纵向/)
  assert.match(sheet.marginSpecLabel, /standard（内距 \d+mm \/ 外距 \d+mm）/)
  assert.match(sheet.summaryLine, /可立即送印/)
})

test('buildYearbookPrintDispatchSheet reflects landscape orientation and split-volume check-required', () => {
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

  const sheet = buildYearbookPrintDispatchSheet(manyRecords, {
    paperSize: 'A5',
    orientation: 'landscape',
    bindingStyle: 'saddle-stitch',
    pageBreakPerMemory: true,
  })

  assert.equal(sheet.dispatchStatus, 'check-required')
  assert.match(sheet.volumeLabel, /^建议分 \d+ 册$/)
  assert.match(sheet.paperSpecLabel, /A5 · 横向/)
  assert.match(sheet.summaryLine, /建议先调整分册或边距/)
})

test('buildYearbookPrintDispatchSheet handles empty records gracefully', () => {
  const sheet = buildYearbookPrintDispatchSheet([])

  assert.equal(sheet.pageRangeLabel, '无内容')
  assert.equal(sheet.dispatchStatus, 'check-required')
  assert.match(sheet.summaryLine, /建议先调整分册或边距/)
})
