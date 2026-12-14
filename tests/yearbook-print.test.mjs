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

test('buildYearbookCoverWrapSpec computes spine width, full cover wrap, and binding recommendation', () => {
  const zeroPages = lib.buildYearbookCoverWrapSpec(0, { bindingStyle: 'perfect-bound' })
  assert.equal(zeroPages.spineWidthMm, 0)
  assert.equal(zeroPages.spineTextSafe, false)

  const perfect = lib.buildYearbookCoverWrapSpec(80, {
    paperSize: 'A4',
    orientation: 'portrait',
    bindingStyle: 'perfect-bound',
    includeBleedMarks: true,
  }, 100)
  assert.equal(perfect.duplexSheets, 40)
  assert.equal(perfect.caliperMmPerSheet, 0.12)
  assert.equal(perfect.spineWidthMm, 5.2)
  assert.equal(perfect.spineTextSafe, true)
  assert.equal(perfect.fullCoverWidthMm, 431.2)
  assert.equal(perfect.fullCoverHeightMm, 303)

  const thickSaddle = lib.buildYearbookCoverWrapSpec(72, { bindingStyle: 'saddle-stitch' })
  assert.equal(thickSaddle.spineWidthMm, 0)
  assert.equal(thickSaddle.recommendedBinding, 'perfect-bound')
})

test('estimateYearbookPrintCost computes paper, ink, binding costs and photo density', () => {
  const emptyCost = lib.estimateYearbookPrintCost([])
  assert.equal(emptyCost.totalPages, 0)
  assert.equal(emptyCost.totalCostCny, 0)
  assert.equal(emptyCost.densityLevel, 'light')

  const photoRecords = [
    { ...sampleRecords[0], photos: [{ dataUrl: 'a.jpg' }, { dataUrl: 'b.jpg' }, { dataUrl: 'c.jpg' }] },
    { ...sampleRecords[1], photos: [] },
  ]
  const cost = lib.estimateYearbookPrintCost(photoRecords, {
    includeCover: true,
    includeToc: true,
    bindingStyle: 'perfect-bound',
  }, { copies: 2 })
  assert.equal(cost.copies, 2)
  assert.equal(cost.photoCount, 3)
  assert.ok(cost.colorPages >= 1)
  assert.equal(cost.bindingCostCny, 16)
  assert.equal(cost.totalCostCny, Number((cost.costPerCopyCny * 2).toFixed(2)))
})

test('buildYearbookColophonMetadata summarizes year range, authors, locations, and spec', () => {
  const emptyColophon = lib.buildYearbookColophonMetadata([], {}, { printedAtIso: '2026-12-13T00:00:00.000Z' })
  assert.equal(emptyColophon.yearRange, '—')
  assert.equal(emptyColophon.memoryCount, 0)
  assert.deepEqual(emptyColophon.authorNames, [])

  const multiYearRecords = [
    { ...sampleRecords[0], date: '2025-05-01' },
    { ...sampleRecords[1], date: '2026-08-12' },
  ]
  const colophon = lib.buildYearbookColophonMetadata(multiYearRecords, {
    paperSize: 'A4',
    orientation: 'portrait',
    bindingStyle: 'perfect-bound',
  }, { editionTitle: '双人年鉴', printedAtIso: '2026-12-13T00:00:00.000Z' })
  assert.equal(colophon.editionTitle, '双人年鉴')
  assert.equal(colophon.yearRange, '2025–2026')
  assert.equal(colophon.memoryCount, 2)
  assert.deepEqual(colophon.authorNames, ['lixq', 'tangwz'])
  assert.equal(colophon.locationCount, 2)
  assert.match(colophon.colophonLine, /双人年鉴（2025–2026）/)
})

test('estimateYearbookPaperWeightAndInk computes physical weight and ink coverage', () => {
  const empty = lib.estimateYearbookPaperWeightAndInk([])
  assert.equal(empty.totalWeightGrams, 0)
  assert.equal(empty.estimatedInkCoveragePct, 0)

  const heavy = lib.estimateYearbookPaperWeightAndInk(sampleRecords, {
    paperSize: 'A4',
    paperStock: 'archival-cotton',
    colorMode: 'ink-saving',
    includeCover: true,
  })
  assert.equal(heavy.paperStock, 'archival-cotton')
  assert.equal(heavy.gsm, 160)
  assert.ok(heavy.paperWeightGrams > 0)
  assert.ok(heavy.coverWeightGrams > 0)
  assert.equal(heavy.totalWeightGrams, Number((heavy.paperWeightGrams + heavy.coverWeightGrams).toFixed(1)))
})

test('buildYearbookPrintCssVariables emits deterministic CSS variables and :root block', () => {
  const css = lib.buildYearbookPrintCssVariables({
    paperSize: 'B5',
    orientation: 'landscape',
    marginPreset: 'wide',
    fontScale: 'lg',
    includeBleedMarks: true,
    columnLayout: 'two-column',
  })
  assert.equal(css.variables['--yb-page-size'], 'B5 landscape')
  assert.equal(css.variables['--yb-margin'], '24mm')
  assert.equal(css.variables['--yb-font-size'], '18px')
  assert.equal(css.variables['--yb-bleed'], '3mm')
  assert.equal(css.variables['--yb-gutter'], '8mm')
  assert.match(css.cssText, /:root \{/)
  assert.match(css.cssText, /--yb-page-size: B5 landscape;/)
})

test('buildYearbookPaperLayoutPreset computes physical dimensions, margins, and char capacity', () => {
  const a4Portrait = lib.buildYearbookPaperLayoutPreset({
    paperSize: 'A4',
    orientation: 'portrait',
    marginPreset: 'normal',
    fontScale: 'md',
    columnLayout: 'single',
  })
  assert.equal(a4Portrait.pageWidthMm, 210)
  assert.equal(a4Portrait.pageHeightMm, 297)
  assert.equal(a4Portrait.marginsMm.top, 18)
  assert.ok(a4Portrait.printableWidthMm > 150)
  assert.ok(a4Portrait.recommendedMaxCharsPerPage >= 180)

  const a5Landscape = lib.buildYearbookPaperLayoutPreset({
    paperSize: 'A5',
    orientation: 'landscape',
    marginPreset: 'wide',
  })
  assert.equal(a5Landscape.pageWidthMm, 210)
  assert.equal(a5Landscape.pageHeightMm, 148)
  assert.equal(a5Landscape.marginsMm.top, 24)
})

test('planYearbookChapterPagination groups chapters and inserts blank verso pages for recto start', () => {
  const empty = lib.planYearbookChapterPagination([])
  assert.equal(empty.totalPages, 0)
  assert.deepEqual(empty.chapters, [])

  const multiChapterRecords = [
    { ...sampleRecords[0], date: '2025-05-01' },
    { ...sampleRecords[1], date: '2026-08-12' },
    { ...sampleRecords[0], id: 'rec-undated', date: '' },
  ]
  const plan = lib.planYearbookChapterPagination(multiChapterRecords, {
    paperSize: 'A4',
  }, {
    groupBy: 'year',
    forceRectoChapterStart: true,
  })
  assert.equal(plan.chapters.length, 3)
  assert.equal(plan.chapters[0].chapterKey, '2025')
  assert.equal(plan.chapters[0].startPage, 1)
  assert.equal(plan.chapters[1].startPage % 2, 1)
  assert.equal(plan.chapters[2].chapterKey, '未归档')
  assert.equal(plan.totalPages, plan.totalContentPages + plan.totalBlankPages)
  assert.equal(plan.duplexSheets, Math.ceil(plan.totalPages / 2))
})

test('validateYearbookPrintReadiness reports errors on empty records and warnings on missing metadata', () => {
  const emptyReport = lib.validateYearbookPrintReadiness([])
  assert.equal(emptyReport.ready, false)
  assert.ok(emptyReport.errors.length > 0)

  const incompleteRecords = [
    { ...sampleRecords[0], date: '', title: '' },
    sampleRecords[1],
  ]
  const warnReport = lib.validateYearbookPrintReadiness(incompleteRecords, {
    bindingStyle: 'saddle-stitch',
  })
  assert.equal(warnReport.ready, true)
  assert.equal(warnReport.warnings.length, 2)
  assert.match(warnReport.summary, /印前检查通过/)
})

test('buildYearbookDuplexImpositionOrder computes saddle-stitch sheets and blank fillers', () => {
  const empty = lib.buildYearbookDuplexImpositionOrder(0)
  assert.equal(empty.sheetCount, 0)
  assert.equal(empty.paddedPages, 0)

  const plan = lib.buildYearbookDuplexImpositionOrder(6, { signatureSize: 8 })
  assert.equal(plan.totalPages, 6)
  assert.equal(plan.paddedPages, 8)
  assert.equal(plan.blankPagesAdded, 2)
  assert.equal(plan.sheetCount, 2)
  assert.deepEqual(plan.sheets[0].front, [null, 1])
  assert.deepEqual(plan.sheets[0].back, [2, null])
  assert.deepEqual(plan.sheets[1].front, [6, 3])
  assert.deepEqual(plan.sheets[1].back, [4, 5])
})

test('estimateYearbookPrintResourceBudget estimates ink, sheets, duration, and duplex mode', () => {
  const inkSaving = lib.estimateYearbookPrintResourceBudget(sampleRecords, {
    colorMode: 'ink-saving',
    orientation: 'portrait',
    photoLayout: 'grid-2',
  })
  const warmSingle = lib.estimateYearbookPrintResourceBudget(sampleRecords, {
    colorMode: 'warm',
    orientation: 'landscape',
    photoLayout: 'single-large',
  })
  assert.ok(inkSaving.totalPages > 0)
  assert.equal(inkSaving.duplexSheetCount, Math.ceil(inkSaving.totalPages / 2))
  assert.equal(inkSaving.recommendedDuplexMode, 'long-edge')
  assert.equal(warmSingle.recommendedDuplexMode, 'short-edge')
  assert.ok(warmSingle.estimatedInkMl >= inkSaving.estimatedInkMl)
})
