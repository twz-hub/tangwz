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
  buildYearbookPrintBindingAndExportSummary,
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

test('buildYearbookPrintBindingAndExportSummary returns default binding and duplex sheet summary', () => {
  const summary = buildYearbookPrintBindingAndExportSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
  })

  assert.equal(summary.editionTag, 'PRINT STUDIO V16 · 装订双面与导出校验')
  assert.equal(summary.bindingStyle, 'saddle-stitch')
  assert.equal(summary.bindingLabel, '骑马钉装订')
  assert.equal(typeof summary.totalSheets, 'number')
  assert.equal(typeof summary.blankBackPages, 'number')
  assert.equal(typeof summary.preflightReady, 'boolean')
  assert.match(summary.summaryLine, /骑马钉装订/)
  assert.match(summary.summaryLine, /需 \d+ 张双面纸/)
})

test('buildYearbookPrintBindingAndExportSummary reflects saddle-stitch binding style', () => {
  const summary = buildYearbookPrintBindingAndExportSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    bindingStyle: 'saddle-stitch',
  })

  assert.equal(summary.bindingStyle, 'saddle-stitch')
  assert.equal(summary.bindingLabel, '骑马钉装订')
  assert.match(summary.summaryLine, /骑马钉装订/)
})

test('buildYearbookPrintBindingAndExportSummary handles empty records gracefully', () => {
  const summary = buildYearbookPrintBindingAndExportSummary([])

  assert.equal(summary.totalSheets, 0)
  assert.equal(summary.blankBackPages, 0)
  assert.match(summary.summaryLine, /^暂无记忆条目/)
})
