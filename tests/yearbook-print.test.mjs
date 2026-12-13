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
