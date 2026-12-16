import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  buildYearbookCsvExport,
  buildYearbookExportSummary,
  buildYearbookHtml,
  buildYearbookJsonExport,
  measureYearbookCsvExportBytes,
  measureYearbookJsonExportBytes,
  escapeYearbookCsvCell,
  isInlineYearbookPhoto,
  countYearbookUtf8Bytes,
  sanitizeYearbookFilenamePart,
  YearbookExportTooLargeError,
} from '../src/lib/yearbook.ts'

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1cAAAAASUVORK5CYII='
const options = (records, patch = {}) => ({
  year: 2026,
  title: '我们的 2026',
  names: ['Tangwz', 'Lixq'],
  records,
  ...patch,
})
const record = (patch = {}) => ({
  key: 'diary:1', source: 'diary', title: '一起走过的一天', date: '2026-11-18',
  author: 'Tangwz', content: '河边散步', photos: [], ...patch,
})

test('export summary reports selected-record, source, author, month and photo accounting', () => {
  const summary = buildYearbookExportSummary(options([
    record({ key: 'moment:2', source: 'moment', date: '2026-12-03', author: 'Lixq', photos: [
      { dataUrl: tinyPng, caption: '冬日' },
      { dataUrl: 'https://secret.invalid/photo.jpg', caption: '远程照片' },
    ] }),
    record({ key: 'daily:7', source: 'daily', date: '2026-01-05', photos: [] }),
  ]))
  assert.equal(summary.recordCount, 2)
  assert.deepEqual(summary.sourceCounts, { diary: 0, daily: 1, album: 0, moment: 1 })
  assert.deepEqual(summary.authorCounts.map(row => row.author), ['Lixq', 'Tangwz'])
  assert.deepEqual(summary.monthCounts.map(row => [row.month, row.count, row.photoCount]), [['01', 1, 0], ['12', 1, 2]])
  assert.deepEqual([summary.totalPhotos, summary.inlinePhotoCount, summary.omittedPhotoCount], [2, 1, 1])
  assert.equal(summary.csvPhotoPolicy, 'omitted-inline-image-data')
  assert.ok(summary.textBytes > 0)
  assert.equal(summary.textBytes,
    countYearbookUtf8Bytes('一起走过的一天\n2026-12-03\nLixq\n河边散步')
      + countYearbookUtf8Bytes('一起走过的一天\n2026-01-05\nTangwz\n河边散步')
      + countYearbookUtf8Bytes('冬日；远程照片'))
  assert.equal(buildYearbookExportSummary(options([record({ photos: [
    { dataUrl: '', caption: 'A' }, { dataUrl: '', caption: 'B' },
  ] })]), { includeInlinePhotos: false, includePhotoCaptions: true }).textBytes,
  countYearbookUtf8Bytes('一起走过的一天\n2026-11-18\nTangwz\n河边散步') + countYearbookUtf8Bytes('A；B'))
  assert.equal(buildYearbookExportSummary(options([record({ photos: [
    { dataUrl: '', caption: 'A' }, { dataUrl: '', caption: '' }, { dataUrl: '', caption: 'B' },
  ] })]), { includeInlinePhotos: false, includePhotoCaptions: true }).textBytes,
  countYearbookUtf8Bytes('一起走过的一天\n2026-11-18\nTangwz\n河边散步') + countYearbookUtf8Bytes('A；B'))
  assert.equal(buildYearbookExportSummary(options([record({ title: 'x'.repeat(121) })])).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { title: '册名'.repeat(60) })).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { names: ['One', 'Two', 'Three'] })).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { title: '册名'.repeat(61) })).recordCount, 1)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: `diary:${'1'.repeat(200)}` })])), /标识格式无效/)
  assert.ok(summary.inlinePhotoBytes > 0)
  assert.ok(summary.largestRecordBytes >= tinyPng.length)
  assert.equal(countYearbookUtf8Bytes('Aé中😀'), 10)
  assert.equal(countYearbookUtf8Bytes('x\ud800'), 4)
})

test('HTML export keeps its legacy unrestricted names, photo count and caption-size behavior', () => {
  const fivePhotos = Array.from({ length: 5 }, (_, index) => ({ dataUrl: `https://photo.invalid/${index}`, caption: 'x'.repeat(300) }))
  const html = buildYearbookHtml(options([record({ photos: fivePhotos })], { names: ['Only one name'] }))
  assert.match(html, /Only one name/)
  assert.match(html, /5 张远程或不可嵌入的照片/)
})

test('summary rejects out-of-year, impossible-date, duplicate or mismatched identities and out-of-contract records', () => {
  assert.throws(() => buildYearbookExportSummary(options([record({ date: '2025-11-18' })])), /日期/)
  assert.throws(() => buildYearbookExportSummary(options([record({ date: '2026-02-30' })])), /日期/)
  assert.throws(() => buildYearbookExportSummary(options([record({ date: '2026-13-01' })])), /日期/)
  assert.throws(() => buildYearbookExportSummary(null), /参数格式/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'daily:1' })])), /来源不匹配/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: 'diary:01' })])), /来源不匹配/)
  assert.throws(() => buildYearbookExportSummary(options([record({ key: `diary:${'1'.repeat(200)}` })])), /标识格式无效/)
  assert.throws(() => buildYearbookExportSummary(options([record(), record()])), /重复/)
  assert.throws(() => buildYearbookExportSummary(options(Array.from({ length: 21 }, (_, index) => record({ key: `diary:${index + 1}` })))), /1 至 20/)
  assert.equal(buildYearbookExportSummary(options([record({ title: 'x'.repeat(121) })])).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { title: '册名'.repeat(60) })).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { names: ['One', 'Two', 'Three'] })).recordCount, 1)
  assert.equal(buildYearbookExportSummary(options([record()], { title: '册名'.repeat(61) })).recordCount, 1)
  const looseContract = { ...options([record({ photos: Array.from({ length: 5 }, (_, index) => ({ dataUrl: `https://photos.invalid/${index}`, caption: 'caption'.repeat(50) })) })]), names: ['One'] }
  assert.equal(buildYearbookExportSummary(looseContract).totalPhotos, 5)
  assert.equal(buildYearbookExportSummary(options([record({ photos: Array.from({ length: 5 }, (_, index) => ({ dataUrl: `https://photos.invalid/${index}`, caption: 'x'.repeat(241) })) })])).totalPhotos, 5)
  assert.equal(buildYearbookExportSummary(options([record({ photos: Array.from({ length: 5 }, (_, index) => ({ dataUrl: `https://photos.invalid/${index}`, caption: '' })) })])).totalPhotos, 5)
})

test('JSON embeds only validated inline images and optional image privacy mode strips data and captions', () => {
  const encoded = buildYearbookJsonExport(options([
    record({ key: 'moment:2', source: 'moment', date: '2026-12-01', photos: [
      { dataUrl: 'https://private.invalid/secret.jpg', caption: '不泄露链接' },
      { dataUrl: tinyPng, caption: '内嵌照片' },
      { dataUrl: 'data:image/png;base64,SGVsbG8=', caption: '错误签名' },
    ] }),
  ]))
  const data = JSON.parse(encoded)
  assert.equal(data.records[0].photos[0].dataUrl, null)
  assert.equal(data.records[0].photos[0].includedOffline, false)
  assert.equal(data.records[0].photos[1].dataUrl, tinyPng)
  assert.equal(data.records[0].photos[1].includedOffline, true)
  assert.equal(data.records[0].photos[2].dataUrl, null)
  assert.doesNotMatch(encoded, /private\.invalid|secret\.jpg/)
  assert.equal(measureYearbookJsonExportBytes(options([
    record({ key: 'moment:2', source: 'moment', date: '2026-12-01', photos: [{ dataUrl: tinyPng, caption: '内嵌照片' }] }),
  ]), true), countYearbookUtf8Bytes(buildYearbookJsonExport(options([
    record({ key: 'moment:2', source: 'moment', date: '2026-12-01', photos: [{ dataUrl: tinyPng, caption: '内嵌照片' }] }),
  ]), true)))
  const trickyContent = ['quote "', String.fromCharCode(92), ' tab', String.fromCharCode(9), ' return', String.fromCharCode(13), ' form', String.fromCharCode(12), ' back', String.fromCharCode(8), ' nul', String.fromCharCode(0), ' line', String.fromCharCode(10)].join('')
  const escapedJson = buildYearbookJsonExport(options([record({ content: trickyContent })]), false)
  assert.equal(JSON.parse(escapedJson).records[0].content, trickyContent)
  assert.match(escapedJson, /\\u0000/)
  const noPhotos = buildYearbookJsonExport(options([record({ photos: [{ dataUrl: tinyPng, caption: '私密说明' }] })]), false)
  const noPhotoData = JSON.parse(noPhotos)
  assert.equal(noPhotoData.records[0].photos[0].dataUrl, null)
  assert.equal(noPhotoData.summary.inlinePhotoCount, 0)
  assert.equal(noPhotoData.summary.omittedPhotoCount, 1)
  assert.doesNotMatch(noPhotos, /私密说明/)
  const noPhotosLargeCaption = buildYearbookJsonExport(options([record({ photos: [{ dataUrl: tinyPng, caption: '超长说明'.repeat(60) }] })]), false)
  assert.doesNotMatch(noPhotosLargeCaption, /超长说明/)
})

test('CSV carries UTF-8 BOM and CRLF, quotes text and blocks common spreadsheet formulas', () => {
  const csv = buildYearbookCsvExport(options([record({
    title: '=HYPERLINK("https://evil.invalid")',
    author: '  +cmd',
    content: '第一行, "引号"\r\n第二行',
    photos: [{ dataUrl: tinyPng, caption: '@SUM(1,1)' }, { dataUrl: 'https://secret.invalid/photo', caption: '说明' }],
  })]))
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.match(csv, /^﻿\"日期\",\"来源\",\"标题\",\"作者\",\"正文\",\"照片数\",\"可离线照片数\",\"照片说明\"\r\n/)
  assert.ok(csv.includes('\r\n'))
  assert.ok(csv.includes("'=HYPERLINK("))
  assert.ok(csv.includes("'  +cmd"))
  assert.ok(csv.includes('"第一行, ""引号""\r\n第二行"'))
  assert.ok(csv.includes("'@SUM(1,1)；说明"))
  assert.doesNotMatch(csv, /data:image|secret\.invalid/)
  const parseCsv = text => {
    const rows = []
    let cells = [], cell = '', quoted = false
    for (let index = 0; index < text.length; index++) {
      const character = text[index]
      if (character === '"' && quoted && text[index + 1] === '"') { cell += '"'; index++ }
      else if (character === '"') quoted = !quoted
      else if (character === ',' && !quoted) { cells.push(cell); cell = '' }
      else if (character === '\r' && text[index + 1] === '\n' && !quoted) {
        cells.push(cell); rows.push(cells); cells = []; cell = ''; index++
      } else cell += character
    }
    assert.equal(quoted, false, 'CSV must end outside a quoted field')
    cells.push(cell)
    rows.push(cells)
    return rows
  }
  const parsedRows = parseCsv(csv.replace(/^﻿/, ''))
  assert.deepEqual(parsedRows.map(row => row.length), [8, 8])
  assert.equal(measureYearbookCsvExportBytes(options([record({ content: '第一行, "引号"\r\n第二行' })]), true), countYearbookUtf8Bytes(buildYearbookCsvExport(options([record({ content: '第一行, "引号"\r\n第二行' })]), true)))
  assert.deepEqual(parsedRows[0], ['日期', '来源', '标题', '作者', '正文', '照片数', '可离线照片数', '照片说明'])
  assert.equal(parsedRows[1][4], '第一行, "引号"\r\n第二行')
  const noCaptions = buildYearbookCsvExport(options([record({ photos: [{ dataUrl: tinyPng, caption: '私密说明' }] })]), false)
  assert.deepEqual(parseCsv(noCaptions.replace(/^﻿/, '')).map(row => row.length), [7, 7])
  assert.doesNotMatch(noCaptions, /私密说明/)
})

test('CSV cell escaping handles quotes, multiline and formula prefixes', () => {
  assert.equal(escapeYearbookCsvCell('=1+1'), `"'=1+1"`)
  assert.equal(escapeYearbookCsvCell('-3'), `"'-3"`)
  assert.equal(escapeYearbookCsvCell('plain "quoted"'), `"plain ""quoted"""`)
  assert.equal(escapeYearbookCsvCell('​=cmd'), `"'​=cmd"`)
})

test('filename components strip paths, controls and bidi overrides, protect Windows names and preserve Unicode points', () => {
  const filename = sanitizeYearbookFilenamePart('../晚\u0000餐:*?<>|')
  assert.ok(!filename.includes('/') && !filename.includes('\\'))
  assert.ok(!/[\u0000-\u001f\u007f]/.test(filename))
  assert.equal(sanitizeYearbookFilenamePart('CON.txt'), '_CON.txt')
  assert.equal(sanitizeYearbookFilenamePart('COM1.csv'), '_COM1.csv')
  assert.equal(sanitizeYearbookFilenamePart(`report${String.fromCharCode(0x202e)}gpj.exe`).includes(String.fromCharCode(0x202e)), false)
  assert.equal(sanitizeYearbookFilenamePart('😀😀', 1), '😀')
  assert.equal(sanitizeYearbookFilenamePart('... '), '年度回忆册')
  assert.equal(sanitizeYearbookFilenamePart('报告', Number.NaN), '报告')
})

test('JSON and CSV fail before download when output exceeds chosen byte limit', () => {
  const large = options([record({ content: '长文'.repeat(500) })])
  for (const build of [
    () => buildYearbookJsonExport(large, false, 128),
    () => buildYearbookCsvExport(large, false, 128),
  ]) {
    assert.throws(build, error => error instanceof YearbookExportTooLargeError && error.observedBytes > error.limitBytes)
  }
})

test('view only exposes preview records, labels omissions and blocks download over configured limit', () => {
  const source = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../src/views/YearbookStructuredExport.css', import.meta.url), 'utf8')
  assert.match(source, /records: previewRecords\.value/)
  assert.match(source, /仅包含本次明确选择并已生成预览/)
  assert.match(source, /远程、不支持或过大的照片不会携带 URL/)
  assert.match(source, /:aria-labelledby="`\$\{exportInstanceId\}-heading`"/)
  assert.match(source, /:disabled="!exportReady"/)
  assert.match(source, /blob\.size > MAX_EXPORT_BYTES/)
  assert.match(source, /超限下界/)
  assert.match(source, /selectedExportByteLabel/)
  assert.match(styles, /@media print/)
})

test('inline-photo validation rejects unsupported media and oversized payloads', () => {
  assert.equal(isInlineYearbookPhoto(tinyPng), true)
  assert.equal(isInlineYearbookPhoto('data:image/png;base64,SGVsbG8='), false)
  assert.equal(isInlineYearbookPhoto('data:image/svg+xml;base64,PHN2Zz4='), false)
  assert.equal(isInlineYearbookPhoto('data:image/png;base64,' + 'A'.repeat(400_000)), false)
})
