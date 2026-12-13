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
  buildYearbookBindingAndTrimPlan,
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

test('buildYearbookBindingAndTrimPlan computes trim, bleed, and flip edge for saddle-stitch', () => {
  const plan = buildYearbookBindingAndTrimPlan(sampleRecords, {
    ...DEFAULT_YEARBOOK_PRINT_CONFIG,
    paperSize: 'A4',
    orientation: 'portrait',
    bindingStyle: 'saddle-stitch',
    includeBleedMarks: false,
  })

  assert.equal(plan.editionTag, 'PRINT STUDIO V12 · 装帧裁切与分册装订建议')
  assert.equal(plan.bindingStyle, 'saddle-stitch')
  assert.equal(plan.bindingLabel, '骑马钉小册')
  assert.equal(plan.recommendedMaxPages, 64)
  assert.equal(plan.volumeCount, 1)
  assert.equal(plan.needsSplitVolumes, false)
  assert.deepEqual(plan.trimBoxMm, { width: 210, height: 297 })
  assert.deepEqual(plan.bleedBoxMm, { width: 210, height: 297 })
  assert.equal(plan.duplexFlipEdge, 'short-edge')
  assert.match(plan.summaryLine, /骑马钉小册 · 成品 210×297mm · 单册即可装订 · 短边翻转/)
})

test('buildYearbookBindingAndTrimPlan handles landscape orientation, bleed marks, and perfect-bound', () => {
  const plan = buildYearbookBindingAndTrimPlan(sampleRecords, {
    paperSize: 'A5',
    orientation: 'landscape',
    bindingStyle: 'perfect-bound',
    includeBleedMarks: true,
  })

  assert.equal(plan.bindingStyle, 'perfect-bound')
  assert.equal(plan.bindingLabel, '胶装平脊书')
  assert.equal(plan.recommendedMaxPages, 240)
  assert.deepEqual(plan.trimBoxMm, { width: 210, height: 148 })
  assert.deepEqual(plan.bleedBoxMm, { width: 216, height: 154 })
  assert.equal(plan.duplexFlipEdge, 'long-edge')
  assert.match(plan.summaryLine, /长边翻转/)
})

test('buildYearbookBindingAndTrimPlan recommends splitting volumes when exceeding max pages', () => {
  const manyRecords = Array.from({ length: 70 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    source: 'moment',
    date: '2026-03-01',
    title: `记忆 ${idx + 1}`,
    content: '一段简短的日常记录。',
    author: 'Tangwz',
    photos: [],
  }))

  const plan = buildYearbookBindingAndTrimPlan(manyRecords, {
    bindingStyle: 'saddle-stitch',
    pageBreakPerMemory: true,
  })

  assert.equal(plan.needsSplitVolumes, true)
  assert.ok(plan.volumeCount >= 2)
  assert.match(plan.summaryLine, /建议分 \d+ 册装订/)
})
