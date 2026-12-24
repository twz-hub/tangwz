import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

const cases = [
  ['about/AboutTimelineSection', 'copyTimelineReport', 'copyFeedback'],
  ['todos/TodosCalendarView', 'copyMonthAgenda', 'copyAgendaHint'],
  ['yearbook/YearbookPrintPanel', 'copyPrintChecklist', 'copyHint'],
  ['travel/TripPlannerPanel', 'exportShareCard', 'statusMsg'],
  ['travel/TravelMapAggregation', 'copyWithNotice', 'copyStatus'],
  ['travel/TravelFootprintStats', 'copyReport', 'copied', true],
  ['travel/TravelPhotoWall', 'exportBatchManifestJson', 'copyNotice'],
  ['travel/TravelPhotoWall', 'copyStoryCaption', 'copyNotice'],
  ['travel/TravelPhotoWall', 'copyShareBundle', 'copyNotice'],
  ['travel/TravelPhotoWall', 'copyAlbumMarkdown', 'v10Copied', true],
  ['travel/TravelPhotoWall', 'copyMarkdownIndex', 'copyNotice'],
]

function loadHandler(component, name, feedback, navigator) {
  const file = new URL(`../src/components/${component}.vue`, import.meta.url)
  const source = parse(readFileSync(file, 'utf8')).descriptor.scriptSetup.content
  const script = ts.createSourceFile('setup.ts', source, ts.ScriptTarget.ES2022)
  const handler = script.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)
  const code = ts.transpileModule(handler.getText(script), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const report = () => 'report'
  const context = {
    navigator, setTimeout() {}, clearTimeout() {}, copyTimer: null, v10CopyTimer: null,
    props: { records: [{}] }, config: {}, monthModel: {}, filteredMilestones: {}, timelineStats: {},
    activePlan: {}, scheduleItems: {}, stats: {}, coupleNames: {}, v5Insights: {}, v6Insights: {}, v7Insights: {},
    batchMode: {}, filteredPhotos: { value: [{}] }, favoritedIds: {}, favoritedSet: {}, storyFormattedCaption: { value: 'caption' },
    formatTimelineMarkdown: report, exportMonthAgendaMarkdown: report, formatYearbookPrintChecklistMarkdown: report,
    formatTripShareCard: report, formatFootprintReportText: report, formatFootprintV5Summary: report,
    formatFootprintV6Digest: report, formatFootprintV7Digest: report, formatTravelAlbumMarkdown: report,
    formatTravelPhotoWallMarkdown: report, buildTravelPhotoExportManifest: () => [{}],
    buildTravelPhotoShareBundle: () => ({ title: 'album', summaryLine: 'summary', markdown: 'story', itemCount: 1 }),
    [feedback]: {},
  }
  const copy = vm.runInNewContext(`${code}\n${name}`, context)
  return { copy: () => copy('summary', '已复制摘要'), status: context[feedback] }
}

for (const [component, name, feedback, flag] of cases) {
  test(`${name} reports success only after a completed clipboard write`, async () => {
    const navigator = {}
    const { copy, status } = loadHandler(component, name, feedback, navigator)
    const checkFailure = () => flag ? assert.equal(status.value, false) : assert.match(status.value, /复制失败|复制未成功/)
    await copy()
    checkFailure()

    const pending = Promise.withResolvers()
    const writes = []
    navigator.clipboard = { writeText(text) { writes.push(text); return pending.promise } }
    const copying = copy()
    assert.equal(writes.length, 1)
    assert.match(writes[0], /\S/)
    checkFailure()
    pending.resolve()
    await copying
    if (flag) assert.equal(status.value, true)
    else assert.match(status.value, /^已复制/)

    navigator.clipboard.writeText = async () => { throw new Error('Permission denied') }
    await copy()
    checkFailure()
  })
}
