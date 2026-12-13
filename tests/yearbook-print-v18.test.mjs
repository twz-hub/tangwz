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
  buildYearbookPrintCoverAndSpineSummary,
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

test('buildYearbookPrintCoverAndSpineSummary returns default cover, color, and spine summary', () => {
  const summary = buildYearbookPrintCoverAndSpineSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
  })

  assert.equal(summary.editionTag, 'PRINT STUDIO V18 · 封面题记与书脊校样')
  assert.equal(summary.coverStyle, DEFAULT_YEARBOOK_PRINT_CONFIG.coverStyle)
  assert.equal(summary.colorMode, DEFAULT_YEARBOOK_PRINT_CONFIG.colorMode)
  assert.equal(typeof summary.hasDedication, 'boolean')
  assert.ok(summary.coverStyleLabel.length > 0)
  assert.ok(summary.colorModeLabel.length > 0)
  assert.ok(summary.spineLabel.length > 0)
  assert.match(summary.summaryLine, /暖色手账|省墨打印|高对比黑白/)
})

test('buildYearbookPrintCoverAndSpineSummary reflects custom cover, grayscale, perfect binding, and empty dedication', () => {
  const summary = buildYearbookPrintCoverAndSpineSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    coverStyle: 'classic-frame',
    colorMode: 'high-contrast',
    bindingStyle: 'perfect',
    headerFooterNote: '   ',
  })

  assert.equal(summary.coverStyle, 'classic-frame')
  assert.equal(summary.coverStyleLabel, '典藏边框')
  assert.equal(summary.colorMode, 'high-contrast')
  assert.equal(summary.colorModeLabel, '高对比黑白')
  assert.equal(summary.hasDedication, false)
  assert.equal(summary.dedicationPreview, '未填写扉页题记')
  assert.match(summary.summaryLine, /典藏边框 · 高对比黑白/)
  assert.match(summary.summaryLine, /无扉页题记/)
})

test('buildYearbookPrintCoverAndSpineSummary handles custom dedication and empty records gracefully', () => {
  const withDedication = buildYearbookPrintCoverAndSpineSummary(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    coverStyle: 'editorial',
    headerFooterNote: '  写给2026年的我们  ',
  })

  assert.equal(withDedication.coverStyleLabel, '画报编排')
  assert.equal(withDedication.hasDedication, true)
  assert.equal(withDedication.dedicationPreview, '写给2026年的我们')
  assert.match(withDedication.summaryLine, /含扉页题记/)

  const emptySummary = buildYearbookPrintCoverAndSpineSummary([])
  assert.equal(emptySummary.recommendedSpineMm, 0)
  assert.equal(emptySummary.spineLabel, '无需书脊补偿')
  assert.match(emptySummary.summaryLine, /^暂无记忆条目/)
})
