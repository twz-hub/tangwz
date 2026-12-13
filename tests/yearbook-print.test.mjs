import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

function loadTsModule(fileUrl) {
  const source = readFileSync(fileUrl, 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  const mod = { exports: {} }
  const customRequire = (specifier) => {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const resolved = new URL(`${specifier}.ts`, fileUrl)
      return loadTsModule(resolved)
    }
    throw new Error(`unexpected require: ${specifier}`)
  }
  const wrapped = new Function('exports', 'require', 'module', transpiled)
  wrapped(mod.exports, customRequire, mod)
  return mod.exports
}

const lib = loadTsModule(new URL('../src/lib/yearbook-print.ts', import.meta.url))

const sampleRecords = [
  {
    id: 'm1',
    title: '春日游园',
    date: '2026-04-01',
    author: 'tangwz',
    location: '杭州',
    mood: '开心',
    content: '一起去看了樱花。',
    photos: [],
  },
  {
    id: 'm2',
    title: '夏夜海风',
    date: '2026-08-12',
    author: 'lixq',
    location: '厦门',
    mood: '惬意',
    content: '海边散步吹风。',
    photos: [],
  },
]

test('buildYearbookBleedAndMarginSpec computes trim, bleed, and outer dimensions', () => {
  const a4Portrait = lib.buildYearbookBleedAndMarginSpec({
    paperSize: 'A4',
    orientation: 'portrait',
    includeBleedMarks: true,
  })
  assert.equal(a4Portrait.trimWidthMm, 210)
  assert.equal(a4Portrait.trimHeightMm, 297)
  assert.equal(a4Portrait.bleedMm, 3)
  assert.equal(a4Portrait.outerWidthMm, 216)
  assert.equal(a4Portrait.outerHeightMm, 303)
  assert.equal(a4Portrait.safeMarginMm, 16)
  assert.equal(a4Portrait.cssPageSize, 'A4 portrait')

  const a5Landscape = lib.buildYearbookBleedAndMarginSpec({
    paperSize: 'A5',
    orientation: 'landscape',
    includeBleedMarks: false,
  })
  assert.equal(a5Landscape.trimWidthMm, 210)
  assert.equal(a5Landscape.trimHeightMm, 148)
  assert.equal(a5Landscape.bleedMm, 0)
  assert.equal(a5Landscape.safeMarginMm, 12)
  assert.equal(a5Landscape.cssPageSize, 'A5 landscape')
})

test('buildYearbookPdfExportChecklist validates empty and populated records', () => {
  const emptyChecklist = lib.buildYearbookPdfExportChecklist([])
  assert.equal(emptyChecklist.readyToExport, false)
  assert.equal(emptyChecklist.passedCount, 3)
  assert.equal(emptyChecklist.totalCount, 4)

  const readyChecklist = lib.buildYearbookPdfExportChecklist(sampleRecords, {
    includeToc: true,
    coverStyle: 'editorial',
  })
  assert.equal(readyChecklist.readyToExport, true, JSON.stringify(readyChecklist.items))
  assert.equal(readyChecklist.passedCount, 4)
  assert.equal(readyChecklist.totalCount, 4)
  assert.match(readyChecklist.summaryLine, /PDF 导出就绪/)
})

test('buildYearbookPrintPageBreaks computes per-memory page spans and recto flags', () => {
  const emptyPlan = lib.buildYearbookPrintPageBreaks([])
  assert.equal(emptyPlan.totalPages, 0)
  assert.equal(emptyPlan.spans.length, 0)

  const plan = lib.buildYearbookPrintPageBreaks(sampleRecords, {
    includeCover: true,
    includeToc: true,
    pageBreakPerMemory: true,
  })
  assert.equal(plan.contentStartPage, 3)
  assert.equal(plan.spans.length, 2)
  assert.equal(plan.spans[0].startPage, 3)
  assert.equal(plan.spans[0].startsOnRecto, true)
  assert.equal(plan.spans[1].startPage, 4)
  assert.equal(plan.spans[1].startsOnRecto, false)
})

test('buildYearbookSignatureImposition splits pages into 8/16-page signatures with offset', () => {
  assert.deepEqual(lib.buildYearbookSignatureImposition(0), [])

  const groups = lib.buildYearbookSignatureImposition(10, 8)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].signatureIndex, 1)
  assert.equal(groups[0].startPage, 1)
  assert.equal(groups[0].endPage, 8)
  assert.equal(groups[0].blankPages, 0)
  assert.equal(groups[0].sheets.length, 2)
  assert.equal(groups[0].sheets[0].frontLeft, 8)
  assert.equal(groups[0].sheets[0].frontRight, 1)

  assert.equal(groups[1].signatureIndex, 2)
  assert.equal(groups[1].startPage, 9)
  assert.equal(groups[1].endPage, 10)
  assert.equal(groups[1].blankPages, 2)
  assert.equal(groups[1].sheets[0].frontLeft, null)
  assert.equal(groups[1].sheets[0].frontRight, 9)
})

test('buildYearbookPrintMarginProfile accounts for binding gutter and printable area', () => {
  const perfectBound = lib.buildYearbookPrintMarginProfile({
    paperSize: 'A4',
    marginPreset: 'standard',
    bindingStyle: 'perfect-bound',
  })
  assert.equal(perfectBound.innerMm, 24)
  assert.equal(perfectBound.outerMm, 18)
  assert.equal(perfectBound.printableWidthMm, 168)
  assert.equal(perfectBound.printableHeightMm, 261)
  assert.equal(perfectBound.twoColumnComfortable, true)

  const a5Wide = lib.buildYearbookPrintMarginProfile({
    paperSize: 'A5',
    marginPreset: 'wide',
    bindingStyle: 'loose-leaf',
  })
  assert.equal(a5Wide.innerMm, 24)
  assert.equal(a5Wide.printableWidthMm, 100)
  assert.equal(a5Wide.twoColumnComfortable, false)
})
