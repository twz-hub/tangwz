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
  buildYearbookDuplexProductionPlan,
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

test('buildYearbookDuplexProductionPlan computes saddle-stitch padding and margins', () => {
  const plan = buildYearbookDuplexProductionPlan(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    marginPreset: 'standard',
    bindingStyle: 'saddle-stitch',
  })

  assert.equal(plan.editionTag, 'PRINT STUDIO V11 · 双面装帧与印前估算')
  assert.equal(plan.innerMarginMm, 20)
  assert.equal(plan.outerMarginMm, 18)
  assert.equal(plan.topMarginMm, 18)
  assert.equal(plan.bottomMarginMm, 18)
  assert.equal(plan.paddedPages % 4, 0)
  assert.equal(plan.blankPaddingPages, plan.paddedPages - plan.estimatedPages)
  assert.equal(plan.duplexSheetCount, plan.paddedPages / 2)
  assert.equal(plan.duplexMirrorEnabled, true)
  assert.ok(plan.estimatedPrintMinutes >= 1)
  assert.match(plan.summaryLine, /含补白共 \d+ 页/)
})

test('buildYearbookDuplexProductionPlan adjusts inner margin for perfect-bound and loose-leaf', () => {
  const perfect = buildYearbookDuplexProductionPlan(sampleRecords, {
    marginPreset: 'compact',
    bindingStyle: 'perfect-bound',
  })
  assert.equal(perfect.innerMarginMm, 18)
  assert.equal(perfect.outerMarginMm, 12)
  assert.equal(perfect.paddedPages % 2, 0)

  const looseLeaf = buildYearbookDuplexProductionPlan(sampleRecords, {
    marginPreset: 'wide',
    bindingStyle: 'loose-leaf',
  })
  assert.equal(looseLeaf.innerMarginMm, 32)
  assert.equal(looseLeaf.outerMarginMm, 24)
  assert.equal(looseLeaf.paddedPages % 2, 0)
})

test('buildYearbookDuplexProductionPlan handles empty records and text-only print time', () => {
  const emptyPlan = buildYearbookDuplexProductionPlan([], {
    includeCover: false,
    includeToc: false,
    bindingStyle: 'perfect-bound',
    photoLayout: 'text-only',
  })

  assert.equal(emptyPlan.estimatedPages, 1)
  assert.equal(emptyPlan.paddedPages, 2)
  assert.equal(emptyPlan.blankPaddingPages, 1)
  assert.equal(emptyPlan.duplexMirrorEnabled, false)
  assert.equal(emptyPlan.signatureCount, 1)
  assert.equal(emptyPlan.estimatedPrintMinutes, 1)
})
