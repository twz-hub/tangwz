import {
  isInlineYearbookPhoto,
  sortYearbookRecords,
  YEARBOOK_SELECTION_LIMIT,
  yearbookSourceLabels,
  type YearbookOptions,
  type YearbookRecord,
} from './yearbook'

export type YearbookPaperSize = 'A4' | 'A5' | 'B5' | 'Letter'
export type YearbookPrintOrientation = 'portrait' | 'landscape'
export type YearbookMarginPreset = 'compact' | 'standard' | 'wide'
export type YearbookFontScale = 'sm' | 'md' | 'lg'
export type YearbookColorMode = 'warm' | 'ink-saving' | 'high-contrast'
export type YearbookPhotoLayout = 'grid-2' | 'single-large' | 'text-only'
export type YearbookCoverStyle = 'classic-frame' | 'minimal' | 'editorial'
export type YearbookColumnLayout = 'single' | 'two-column'
export type YearbookTypographyTheme = 'serif' | 'sans' | 'editorial-mono'
export type YearbookBindingStyle = 'saddle-stitch' | 'perfect-bound' | 'loose-leaf'
export type YearbookRunningHeaderPreset = 'none' | 'minimal-title' | 'editorial-folio'
export type YearbookWatermarkPreset = 'none' | 'draft-only' | 'private-keepsake' | 'year-stamp'
export type YearbookPaperStock = 'uncoated-100g' | 'matte-120g' | 'archival-cotton'
export type YearbookPrintThemePresetId =
  | 'classic-warm'
  | 'pure-ink-saving'
  | 'high-contrast-mono'
  | 'archival-serif'

export interface YearbookBleedCropConfig {
  enabled: boolean
  bleedMm: number
  cropMarkLengthMm: number
  cropMarkOffsetMm: number
  gutterMm: number
  safeMarginMm: number
}

export interface YearbookBookletSheet {
  sheetNumber: number
  frontLeft: number | null
  frontRight: number | null
  backLeft: number | null
  backRight: number | null
}

export interface YearbookChapterSummary {
  key: string
  label: string
  count: number
  startPage: number
  endPage: number
  firstDate: string
  lastDate: string
}

export interface YearbookPrintThemePreset {
  id: YearbookPrintThemePresetId
  label: string
  description: string
  colorMode: YearbookColorMode
  coverStyle: YearbookCoverStyle
  fontScale: YearbookFontScale
  marginPreset: YearbookMarginPreset
  includeBleedMarks: boolean
}

export interface YearbookPrintTocEntry {
  index: number
  id: string
  title: string
  date: string
  sourceLabel: string
  author: string
  estimatedPage: number
}

export interface YearbookPrintConfig {
  paperSize: YearbookPaperSize
  orientation: YearbookPrintOrientation
  marginPreset: YearbookMarginPreset
  fontScale: YearbookFontScale
  colorMode: YearbookColorMode
  photoLayout: YearbookPhotoLayout
  includeCover: boolean
  includeToc: boolean
  includePageNumbers: boolean
  includeSignatureLine: boolean
  pageBreakPerMemory: boolean
  coverStyle: YearbookCoverStyle
  columnLayout: YearbookColumnLayout
  typographyTheme?: YearbookTypographyTheme
  bindingStyle?: YearbookBindingStyle
  runningHeaderPreset?: YearbookRunningHeaderPreset
  watermarkPreset?: YearbookWatermarkPreset
  paperStock?: YearbookPaperStock
  includeBleedMarks: boolean
  headerFooterNote?: string
}

export interface YearbookPrintEstimate {
  totalMemories: number
  inlinePhotoCount: number
  omittedPhotoCount: number
  totalChars: number
  estimatedPages: number
  simplexSheets: number
  duplexSheets: number
  inkLevel: 'low' | 'moderate' | 'high'
  paperLabel: string
}

export interface YearbookPrintAuditItem {
  code: 'omitted-photos' | 'long-content' | 'empty-content' | 'high-photo-load' | 'ready'
  severity: 'info' | 'warn'
  message: string
}

export interface YearbookPrintReadinessReport {
  ready: boolean
  estimate: YearbookPrintEstimate
  audits: YearbookPrintAuditItem[]
}

export const DEFAULT_YEARBOOK_PRINT_CONFIG: YearbookPrintConfig = {
  paperSize: 'A4',
  orientation: 'portrait',
  marginPreset: 'standard',
  fontScale: 'md',
  colorMode: 'warm',
  photoLayout: 'grid-2',
  includeCover: true,
  includeToc: true,
  includePageNumbers: true,
  includeSignatureLine: true,
  pageBreakPerMemory: false,
  coverStyle: 'classic-frame',
  columnLayout: 'single',
  typographyTheme: 'serif',
  bindingStyle: 'saddle-stitch',
  runningHeaderPreset: 'minimal-title',
  watermarkPreset: 'none',
  paperStock: 'uncoated-100g',
  includeBleedMarks: false,
  headerFooterNote: '',
}

const PAPER_CAPACITY_FACTOR: Record<YearbookPaperSize, number> = {
  A4: 1.0,
  Letter: 0.96,
  B5: 0.78,
  A5: 0.62,
}

const MARGIN_MM: Record<YearbookMarginPreset, string> = {
  compact: '12mm',
  standard: '18mm',
  wide: '24mm',
}

const FONT_PX: Record<YearbookFontScale, number> = {
  sm: 14,
  md: 16,
  lg: 18,
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function normalizeYearbookPrintConfig(
  partial?: Partial<YearbookPrintConfig> | null,
): YearbookPrintConfig {
  const base = { ...DEFAULT_YEARBOOK_PRINT_CONFIG, ...(partial ?? {}) }
  const paperSize: YearbookPaperSize =
    base.paperSize === 'A5' || base.paperSize === 'B5' || base.paperSize === 'Letter'
      ? base.paperSize
      : 'A4'
  const orientation: YearbookPrintOrientation =
    base.orientation === 'landscape' ? 'landscape' : 'portrait'
  const marginPreset: YearbookMarginPreset =
    base.marginPreset === 'compact' || base.marginPreset === 'wide'
      ? base.marginPreset
      : 'standard'
  const fontScale: YearbookFontScale =
    base.fontScale === 'sm' || base.fontScale === 'lg' ? base.fontScale : 'md'
  const colorMode: YearbookColorMode =
    base.colorMode === 'ink-saving' || base.colorMode === 'high-contrast'
      ? base.colorMode
      : 'warm'
  const photoLayout: YearbookPhotoLayout =
    base.photoLayout === 'single-large' || base.photoLayout === 'text-only'
      ? base.photoLayout
      : 'grid-2'
  const coverStyle: YearbookCoverStyle =
    base.coverStyle === 'minimal' || base.coverStyle === 'editorial'
      ? base.coverStyle
      : 'classic-frame'
  const columnLayout: YearbookColumnLayout =
    base.columnLayout === 'two-column' ? 'two-column' : 'single'
  const typographyTheme: YearbookTypographyTheme =
    base.typographyTheme === 'sans' || base.typographyTheme === 'editorial-mono'
      ? base.typographyTheme
      : 'serif'
  const bindingStyle: YearbookBindingStyle =
    base.bindingStyle === 'perfect-bound' || base.bindingStyle === 'loose-leaf'
      ? base.bindingStyle
      : 'saddle-stitch'
  const runningHeaderPreset: YearbookRunningHeaderPreset =
    base.runningHeaderPreset === 'none' || base.runningHeaderPreset === 'editorial-folio'
      ? base.runningHeaderPreset
      : 'minimal-title'

  return {
    paperSize,
    orientation,
    marginPreset,
    fontScale,
    colorMode,
    photoLayout,
    includeCover: Boolean(base.includeCover),
    includeToc: Boolean(base.includeToc),
    includePageNumbers: Boolean(base.includePageNumbers),
    includeSignatureLine: Boolean(base.includeSignatureLine),
    pageBreakPerMemory: Boolean(base.pageBreakPerMemory),
    coverStyle,
    columnLayout,
    typographyTheme,
    bindingStyle,
    runningHeaderPreset,
    includeBleedMarks: Boolean(base.includeBleedMarks),
    headerFooterNote: (base.headerFooterNote ?? '').trim().slice(0, 80),
  }
}

export function estimateYearbookPrintPagination(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintEstimate {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const capFactor =
    PAPER_CAPACITY_FACTOR[cfg.paperSize] *
    (cfg.orientation === 'landscape' ? 0.88 : 1.0) *
    (cfg.marginPreset === 'compact' ? 1.12 : cfg.marginPreset === 'wide' ? 0.86 : 1.0) *
    (cfg.fontScale === 'sm' ? 1.15 : cfg.fontScale === 'lg' ? 0.85 : 1.0) *
    (cfg.columnLayout === 'two-column' ? 1.12 : 1.0)

  const charsPerPage = Math.max(320, Math.round(900 * capFactor))

  let inlinePhotoCount = 0
  let omittedPhotoCount = 0
  let totalChars = 0
  let contentPageUnits = 0

  for (const rec of records) {
    const validPhotos = rec.photos.filter((p) => isInlineYearbookPhoto(p.dataUrl))
    inlinePhotoCount += validPhotos.length
    omittedPhotoCount += rec.photos.length - validPhotos.length

    const textLen = (rec.title?.length ?? 0) + (rec.content?.length ?? 0)
    totalChars += textLen

    const textUnits = Math.max(0.28, textLen / charsPerPage)
    let photoUnits = 0
    if (cfg.photoLayout !== 'text-only' && validPhotos.length > 0) {
      photoUnits =
        cfg.photoLayout === 'single-large'
          ? validPhotos.length * 0.45
          : Math.ceil(validPhotos.length / 2) * 0.35
    }
    const entryUnits = textUnits + photoUnits
    contentPageUnits += cfg.pageBreakPerMemory ? Math.max(1, Math.ceil(entryUnits)) : entryUnits
  }

  let estimatedPages = Math.max(1, Math.ceil(contentPageUnits))
  if (cfg.includeCover) estimatedPages += 1
  if (cfg.includeToc && records.length > 0) {
    estimatedPages += Math.max(1, Math.ceil(records.length / 18))
  }

  const simplexSheets = estimatedPages
  const duplexSheets = Math.ceil(estimatedPages / 2)

  let inkLevel: 'low' | 'moderate' | 'high' = 'low'
  if (cfg.colorMode !== 'ink-saving') {
    const renderedPhotos = cfg.photoLayout === 'text-only' ? 0 : inlinePhotoCount
    if (renderedPhotos >= 8 || cfg.colorMode === 'warm') {
      inkLevel = renderedPhotos >= 6 ? 'high' : 'moderate'
    }
  }

  return {
    totalMemories: records.length,
    inlinePhotoCount,
    omittedPhotoCount,
    totalChars,
    estimatedPages,
    simplexSheets,
    duplexSheets,
    inkLevel,
    paperLabel: `${cfg.paperSize} · ${cfg.orientation === 'landscape' ? '横向' : '纵向'}`,
  }
}

export function auditYearbookPrintReadiness(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintReadinessReport {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const estimate = estimateYearbookPrintPagination(records, cfg)
  const audits: YearbookPrintAuditItem[] = []

  if (estimate.omittedPhotoCount > 0) {
    audits.push({
      code: 'omitted-photos',
      severity: 'warn',
      message: `共有 ${estimate.omittedPhotoCount} 张远程或超限图片已自动忽略，打印稿仅包含离线安全内联图。`,
    })
  }

  const emptyCount = records.filter((r) => !r.content.trim() && r.photos.length === 0).length
  if (emptyCount > 0) {
    audits.push({
      code: 'empty-content',
      severity: 'warn',
      message: `有 ${emptyCount} 条回忆既无正文也无照片，建议检查后再打印。`,
    })
  }

  const veryLongCount = records.filter((r) => r.content.length > 1800).length
  if (veryLongCount > 0) {
    audits.push({
      code: 'long-content',
      severity: 'info',
      message: `${veryLongCount} 条长文回忆将自动跨页排版，已开启孤行/寡行保护。`,
    })
  }

  if (cfg.photoLayout !== 'text-only' && estimate.inlinePhotoCount >= 12 && cfg.colorMode === 'warm') {
    audits.push({
      code: 'high-photo-load',
      severity: 'info',
      message: `本册含 ${estimate.inlinePhotoCount} 张高清内联照片，若使用家用喷墨打印可切换“省墨纯净”模式。`,
    })
  }

  if (audits.length === 0) {
    audits.push({
      code: 'ready',
      severity: 'info',
      message: '版面检查通过，所有图文均符合离线与打印规范。',
    })
  }

  return {
    ready: records.length > 0 && records.length <= YEARBOOK_SELECTION_LIMIT,
    estimate,
    audits,
  }
}

export function buildYearbookPrintToc(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintTocEntry[] {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const ordered = sortYearbookRecords([...records])
  const capFactor =
    PAPER_CAPACITY_FACTOR[cfg.paperSize] *
    (cfg.orientation === 'landscape' ? 0.88 : 1.0) *
    (cfg.marginPreset === 'compact' ? 1.12 : cfg.marginPreset === 'wide' ? 0.86 : 1.0) *
    (cfg.fontScale === 'sm' ? 1.15 : cfg.fontScale === 'lg' ? 0.85 : 1.0) *
    (cfg.columnLayout === 'two-column' ? 1.12 : 1.0)
  const charsPerPage = Math.max(320, Math.round(900 * capFactor))

  let pageOffset = 1
  if (cfg.includeCover) pageOffset += 1
  if (cfg.includeToc && ordered.length > 0) {
    pageOffset += Math.max(1, Math.ceil(ordered.length / 18))
  }

  let accUnits = 0
  return ordered.map((record, i) => {
    const estimatedPage = pageOffset + Math.floor(accUnits)
    const validPhotos = record.photos.filter((p) => isInlineYearbookPhoto(p.dataUrl))
    const textLen = (record.title?.length ?? 0) + (record.content?.length ?? 0)
    const textUnits = Math.max(0.28, textLen / charsPerPage)
    let photoUnits = 0
    if (cfg.photoLayout !== 'text-only' && validPhotos.length > 0) {
      photoUnits =
        cfg.photoLayout === 'single-large'
          ? validPhotos.length * 0.45
          : Math.ceil(validPhotos.length / 2) * 0.35
    }
    const entryUnits = textUnits + photoUnits
    accUnits += cfg.pageBreakPerMemory ? Math.max(1, Math.ceil(entryUnits)) : entryUnits

    return {
      index: i + 1,
      id: `memory-${i + 1}`,
      title: record.title,
      date: record.date,
      sourceLabel: yearbookSourceLabels[record.source] ?? '',
      author: record.author,
      estimatedPage,
    }
  })
}

export function buildPrintableYearbookHtml(
  options: YearbookOptions,
  rawConfig?: Partial<YearbookPrintConfig>,
): string {
  const { year, title, names, records } = options
  if (!Number.isInteger(year) || year < 1900 || year > 2199) throw new Error('请选择有效年份')
  if (!records.length || records.length > YEARBOOK_SELECTION_LIMIT) {
    throw new Error(`请选择 1 至 ${YEARBOOK_SELECTION_LIMIT} 条回忆`)
  }
  if (records.some((record) => !isCalendarDate(record.date) || !record.date.startsWith(`${year}-`))) {
    throw new Error('回忆日期不属于选定年份')
  }

  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const ordered = sortYearbookRecords([...records])
  const fontPx = FONT_PX[cfg.fontScale]
  const pageMargin = MARGIN_MM[cfg.marginPreset]
  const pageSizeRule = `${cfg.paperSize}${cfg.orientation === 'landscape' ? ' landscape' : ''}`
  const fontFamilyRule =
    cfg.typographyTheme === 'sans'
      ? "'PingFang SC','Hiragino Sans GB','Microsoft YaHei',system-ui,sans-serif"
      : cfg.typographyTheme === 'editorial-mono'
        ? "ui-monospace,SFMono-Regular,Menlo,Consolas,'PingFang SC',monospace"
        : "Georgia,'Songti SC',SimSun,serif"
  const runningHeaderText =
    cfg.runningHeaderPreset === 'editorial-folio'
      ? `${title || `${year} 年度回忆册`} · ${names.join(' & ')}`
      : cfg.runningHeaderPreset === 'minimal-title'
        ? title || `${year} 年度回忆册`
        : ''

  const palette =
    cfg.colorMode === 'ink-saving'
      ? {
          htmlBg: '#ffffff',
          bodyBg: '#ffffff',
          ink: '#111827',
          sub: '#374151',
          border: '#9ca3af',
          chipBg: '#f9fafb',
        }
      : cfg.colorMode === 'high-contrast'
        ? {
            htmlBg: '#f3f4f6',
            bodyBg: '#ffffff',
            ink: '#000000',
            sub: '#111827',
            border: '#1f2937',
            chipBg: '#e5e7eb',
          }
        : {
            htmlBg: '#ebe7dc',
            bodyBg: '#fcfaf5',
            ink: '#243830',
            sub: '#435c51',
            border: '#cfc9b8',
            chipBg: '#ebe8de',
          }

  const tocEntries = buildYearbookPrintToc(ordered, cfg)
  const tocItems = tocEntries
    .map(
      (entry) =>
        `<li><a href="#${entry.id}"><span class="toc-idx">${String(entry.index).padStart(2, '0')}</span><span class="toc-name">${escapeHtml(entry.title)}</span><time class="toc-date">${escapeHtml(entry.date)}${cfg.includePageNumbers ? ` · p.${entry.estimatedPage}` : ''}</time></a></li>`,
    )
    .join('\n')

  const articles = ordered
    .map((record, index) => {
      const inlinePhotos = record.photos.filter((photo) => isInlineYearbookPhoto(photo.dataUrl))
      const omitted = record.photos.length - inlinePhotos.length
      const renderPhotos = cfg.photoLayout === 'text-only' ? [] : inlinePhotos
      const singleClass =
        cfg.photoLayout === 'single-large' || renderPhotos.length === 1 ? ' single' : ''
      const photos = renderPhotos
        .map(
          (photo) =>
            `<figure><img src="${escapeHtml(photo.dataUrl)}" alt="${escapeHtml(photo.caption || '这一刻')}" />${photo.caption ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ''}</figure>`,
        )
        .join('\n')
      return `<article id="memory-${index + 1}" class="memory${cfg.pageBreakPerMemory ? ' page-break' : ''}">
<p class="memory-meta"><span class="memory-idx">${String(index + 1).padStart(2, '0')}</span><time>${escapeHtml(record.date)}</time><span class="memory-source">${escapeHtml(yearbookSourceLabels[record.source] ?? '')}</span><span>${escapeHtml(record.author)}</span></p>
<h2>${escapeHtml(record.title)}</h2>
${record.content ? `<p class="memory-content">${escapeHtml(record.content)}</p>` : ''}
${photos ? `<div class="photos${singleClass}">${photos}</div>` : ''}
${omitted ? `<p class="omitted">${omitted} 张远程或不可嵌入的照片未纳入离线册。</p>` : ''}
</article>`
    })
    .join('\n')

  const coverClass = `cover cover-${cfg.coverStyle}${cfg.includeCover ? '' : ' compact-cover'}`
  const coverBlock = cfg.includeCover
    ? `<header class="${coverClass}"><p class="year">${year}</p><h1>${escapeHtml(title || `${year} 年度回忆册`)}</h1><p class="names">${names.map(escapeHtml).join(' &amp; ')}</p><p class="count">${ordered.length} 段一起走过的时光</p>${cfg.headerFooterNote ? `<p class="custom-note">${escapeHtml(cfg.headerFooterNote)}</p>` : ''}</header>`
    : `<header class="${coverClass}"><h1>${escapeHtml(title || `${year} 年度回忆册`)}</h1><p class="names">${names.map(escapeHtml).join(' &amp; ')} · ${ordered.length} 段时光</p></header>`

  const tocBlock = cfg.includeToc
    ? `<nav class="toc" aria-label="本册目录"><p class="toc-title">本册目录</p><ol class="toc-list">${tocItems}</ol></nav>`
    : ''

  const signatureBlock = cfg.includeSignatureLine
    ? `<section class="signature-box" aria-label="珍藏签章"><div class="sig-line"><span>典藏签字：</span><em>${names.map(escapeHtml).join('  /  ')}</em></div><div class="sig-line"><span>印制规格：</span><em>${escapeHtml(cfg.paperSize)} · ${ ordered.length } 篇回忆</em></div></section>`
    : ''

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
<title>${escapeHtml(title || `${year} 年度回忆册`)}</title>
<style>
*{box-sizing:border-box}html{color:${palette.ink};background:${palette.htmlBg};font:${fontPx}px/1.9 ${fontFamilyRule};letter-spacing:0}body{max-width:860px;margin:0 auto;padding:44px 52px;background:${palette.bodyBg};counter-reset:ybpage}h1,h2,p{margin-top:0}h1{margin-bottom:18px;font-size:34px;font-weight:400;line-height:1.45;color:${palette.ink};overflow-wrap:anywhere}h2{margin-bottom:14px;font-size:23px;font-weight:400;line-height:1.55;color:${palette.ink};overflow-wrap:anywhere}.cover{padding:48px 36px;margin-bottom:34px;text-align:center;border:1px solid ${palette.border};box-shadow:inset 0 0 0 5px ${palette.bodyBg},inset 0 0 0 6px ${palette.border}}.cover.cover-minimal{border:0;box-shadow:none;border-top:1px solid ${palette.border};border-bottom:1px solid ${palette.border}}.cover.cover-editorial{text-align:left;border:0;box-shadow:none;border-left:4px solid ${palette.ink};padding-left:28px}.cover.compact-cover{padding:20px;margin-bottom:20px}.year{display:inline-block;margin-bottom:18px;padding:3px 14px;border:1px solid ${palette.border};border-radius:999px;font-size:13px;letter-spacing:.16em;color:${palette.sub}}.names{margin-bottom:10px;color:${palette.sub};font-size:17px;overflow-wrap:anywhere}.count,.custom-note{margin:4px 0 0;font-size:12px;letter-spacing:.06em;color:${palette.sub}}.toc{margin:0 0 22px;padding:16px 0 26px;border-bottom:1px solid ${palette.border}}.toc-title{margin:0 0 12px;font-size:12px;letter-spacing:.16em;color:${palette.sub}}.toc-list{list-style:none;padding:0;margin:0;display:grid;gap:4px}.toc-list a{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:6px 4px;color:${palette.ink};text-decoration:none;border-bottom:1px dotted ${palette.border};font-size:14px}.toc-idx,.toc-date{font:12px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace;color:${palette.sub};font-variant-numeric:tabular-nums}.toc-name{overflow-wrap:anywhere}.memory{padding:34px 0;border-bottom:1px solid ${palette.border}}.memory.page-break{break-before:page}.memory-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-bottom:10px;color:${palette.sub};font-size:12px}.memory-idx{font:600 12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;color:${palette.sub};letter-spacing:.06em}.memory-source{padding:1px 9px;border-radius:999px;background:${palette.chipBg};border:1px solid ${palette.border};color:${palette.ink};font-size:11px}.memory-content{max-width:66ch;color:${palette.ink};line-height:1.95;white-space:pre-wrap;overflow-wrap:anywhere}.photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 18px;margin-top:24px}.photos.single{grid-template-columns:minmax(0,1fr)}figure{margin:0;padding:10px;background:#fff;border:1px solid ${palette.border};break-inside:avoid}img{display:block;width:100%;height:auto;max-height:440px;object-fit:contain}figcaption{margin-top:9px;color:${palette.sub};white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.7}.omitted,.footer{font:12px/1.75 system-ui,sans-serif;color:${palette.sub}}.signature-box{margin-top:24px;padding:14px 18px;border:1px dashed ${palette.border};display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;font-size:12px;color:${palette.sub};break-inside:avoid}.footer{margin-top:18px;padding-top:22px;border-top:3px double ${palette.border};text-align:center;color:${palette.sub}}.memories-wrap.two-column{column-count:2;column-gap:28px}.memories-wrap.two-column .memory{break-inside:avoid;padding:18px 0}.with-bleed{outline:1px dashed ${palette.border};outline-offset:-8px}.memory:last-of-type{border-bottom:0}@media(max-width:600px){body{padding:20px 16px}.cover{padding:30px 18px}h1{font-size:26px}.photos{grid-template-columns:minmax(0,1fr)}.memories-wrap.two-column{column-count:1}}@media print{@page{size:${pageSizeRule};margin:${pageMargin}}html,body{background:#fff}body{max-width:none;padding:0}.cover{break-after:${cfg.includeCover ? 'page' : 'auto'};min-height:${cfg.includeCover ? '140mm' : 'auto'};display:flex;flex-direction:column;justify-content:center}.toc{break-after:page}.memory{padding:16px 0 24px}h2,.memory-meta{break-after:avoid}.memory-content{orphans:3;widows:3}.photos{grid-template-columns:repeat(2,minmax(0,1fr))}.photos.single{grid-template-columns:minmax(0,1fr)}img{max-height:120mm}.footer{margin-top:15mm}}
</style></head><body${cfg.includeBleedMarks ? ' class="with-bleed"' : ''}>
${runningHeaderText ? `<div class="running-head" style="margin-bottom:14px;padding-bottom:6px;border-bottom:1px solid ${palette.border};font-size:11px;letter-spacing:.08em;color:${palette.sub};display:flex;justify-content:space-between"><span>${escapeHtml(runningHeaderText)}</span><span>${year}</span></div>` : ''}
${coverBlock}
${tocBlock}
<main class="memories-wrap${cfg.columnLayout === 'two-column' ? ' two-column' : ''}">
${articles}
</main>
${signatureBlock}
<footer class="footer">私密回忆册 · 仅包含手动选中的记录与可离线保存的照片 · ${names.map(escapeHtml).join(' &amp; ')}${cfg.includePageNumbers ? ` · 共 ${ordered.length} 篇` : ''}</footer>
</body></html>`
}

export function formatYearbookPrintChecklistMarkdown(
  options: YearbookOptions,
  rawConfig?: Partial<YearbookPrintConfig>,
): string {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const report = auditYearbookPrintReadiness(options.records, cfg)
  const est = report.estimate
  const lines = [
    `# ${options.title || `${options.year} 年度回忆册`} · 打印装帧清单`,
    '',
    `- **版面规格**：${est.paperLabel} · 页边距 ${MARGIN_MM[cfg.marginPreset]} · 字号 ${FONT_PX[cfg.fontScale]}px`,
    `- **色彩与排图**：${cfg.colorMode} · ${cfg.photoLayout} · 封面 ${cfg.coverStyle} · 栏式 ${cfg.columnLayout}${cfg.includeBleedMarks ? ' · 含裁切线' : ''}`,
    `- **页数估算**：约 ${est.estimatedPages} 页（单面 ${est.simplexSheets} 张 / 双面 ${est.duplexSheets} 张）`,
    `- **图文统计**：${est.totalMemories} 篇回忆 · 内联图 ${est.inlinePhotoCount} 张 · 汉字约 ${est.totalChars} 字`,
    '',
    '## 印前检查项',
    ...report.audits.map((a) => `- [${a.severity === 'warn' ? '!' : '✓'}] ${a.message}`),
  ]
  return lines.join('\n')
}

export const YEARBOOK_PRINT_THEME_PRESETS: readonly YearbookPrintThemePreset[] = [
  {
    id: 'classic-warm',
    label: '暖米典藏',
    description: '米白纸底配深墨绿字，适合彩色照片珍藏',
    colorMode: 'warm',
    coverStyle: 'classic-frame',
    fontScale: 'md',
    marginPreset: 'standard',
    includeBleedMarks: false,
  },
  {
    id: 'pure-ink-saving',
    label: '省墨纯净',
    description: '纯白底色与轻量边框，适合家用喷墨快速打印',
    colorMode: 'ink-saving',
    coverStyle: 'minimal',
    fontScale: 'md',
    marginPreset: 'compact',
    includeBleedMarks: false,
  },
  {
    id: 'high-contrast-mono',
    label: '高对比黑白',
    description: '纯黑文字与高对比灰阶，适合激光黑白双面印制',
    colorMode: 'high-contrast',
    coverStyle: 'editorial',
    fontScale: 'md',
    marginPreset: 'standard',
    includeBleedMarks: true,
  },
  {
    id: 'archival-serif',
    label: '舒朗归档',
    description: '宽松页边距与较大字号，适合长辈阅读与长期留存',
    colorMode: 'high-contrast',
    coverStyle: 'classic-frame',
    fontScale: 'lg',
    marginPreset: 'wide',
    includeBleedMarks: false,
  },
]

export function getYearbookPrintThemePreset(
  id: YearbookPrintThemePresetId,
): YearbookPrintThemePreset {
  return (
    YEARBOOK_PRINT_THEME_PRESETS.find((preset) => preset.id === id) ??
    YEARBOOK_PRINT_THEME_PRESETS[0]
  )
}

export function buildYearbookBleedCropConfig(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookBleedCropConfig {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const safeMarginMm = cfg.marginPreset === 'compact' ? 12 : cfg.marginPreset === 'wide' ? 24 : 18
  return {
    enabled: cfg.includeBleedMarks,
    bleedMm: cfg.includeBleedMarks ? 3 : 0,
    cropMarkLengthMm: cfg.includeBleedMarks ? 5 : 0,
    cropMarkOffsetMm: cfg.includeBleedMarks ? 2 : 0,
    gutterMm: cfg.columnLayout === 'two-column' ? 8 : 0,
    safeMarginMm,
  }
}

export function buildYearbookBookletImposition(totalPages: number): YearbookBookletSheet[] {
  const safeTotal = Math.max(0, Math.floor(totalPages))
  if (safeTotal === 0) return []
  const paddedTotal = Math.ceil(safeTotal / 4) * 4
  const sheetCount = paddedTotal / 4
  const sheets: YearbookBookletSheet[] = []

  for (let i = 0; i < sheetCount; i += 1) {
    const frontLeftRaw = paddedTotal - i * 2
    const frontRightRaw = i * 2 + 1
    const backLeftRaw = i * 2 + 2
    const backRightRaw = paddedTotal - (i * 2 + 1)

    sheets.push({
      sheetNumber: i + 1,
      frontLeft: frontLeftRaw <= safeTotal ? frontLeftRaw : null,
      frontRight: frontRightRaw <= safeTotal ? frontRightRaw : null,
      backLeft: backLeftRaw <= safeTotal ? backLeftRaw : null,
      backRight: backRightRaw <= safeTotal ? backRightRaw : null,
    })
  }

  return sheets
}

export function buildYearbookChapterSummaries(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookChapterSummary[] {
  if (!records.length) return []
  const toc = buildYearbookPrintToc(records, rawConfig)
  const chapters = new Map<string, YearbookChapterSummary>()

  for (const entry of toc) {
    const monthKey = /^\d{4}-\d{2}/.test(entry.date) ? entry.date.slice(0, 7) : 'other'
    const monthNum = monthKey === 'other' ? null : Number(monthKey.slice(5, 7))
    const label = monthNum ? `${monthKey.slice(0, 4)} 年 ${monthNum} 月` : '其他时光'
    const existing = chapters.get(monthKey)
    if (!existing) {
      chapters.set(monthKey, {
        key: monthKey,
        label,
        count: 1,
        startPage: entry.estimatedPage,
        endPage: entry.estimatedPage,
        firstDate: entry.date,
        lastDate: entry.date,
      })
    } else {
      existing.count += 1
      existing.startPage = Math.min(existing.startPage, entry.estimatedPage)
      existing.endPage = Math.max(existing.endPage, entry.estimatedPage)
      if (entry.date < existing.firstDate) existing.firstDate = entry.date
      if (entry.date > existing.lastDate) existing.lastDate = entry.date
    }
  }

  return Array.from(chapters.values())
}

export interface YearbookColophonInfo {
  title: string
  year: number
  authorsLine: string
  dedication: string
  specSummary: string
  editionLabel: string
}

export interface YearbookPrintLayoutValidation {
  valid: boolean
  warnings: string[]
  safeAreaMm: number
  recommendedMinMarginMm: number
}

export interface YearbookPrintIndexLine {
  index: number
  title: string
  date: string
  page: number
  formatted: string
}

export interface YearbookPrintIndexSummary {
  totalEntries: number
  startPage: number
  endPage: number
  lines: YearbookPrintIndexLine[]
}

export function buildYearbookColophonInfo(
  options: Pick<YearbookOptions, 'year' | 'title' | 'names'>,
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookColophonInfo {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const cleanNames = options.names.map((n) => n.trim()).filter(Boolean)
  const authorsLine = cleanNames.length ? cleanNames.join(' & ') : 'Tangwz & Lixq'
  const dedication = cfg.headerFooterNote?.trim() || `${options.year} 年度记忆归档，谨以此册留存共同走过的每一天。`
  const orientationLabel = cfg.orientation === 'landscape' ? '横向' : '纵向'
  const columnLabel = cfg.columnLayout === 'two-column' ? '双栏' : '单栏'
  const specSummary = `${cfg.paperSize} ${orientationLabel} · ${MARGIN_MM[cfg.marginPreset]} 页边距 · ${FONT_PX[cfg.fontScale]}px · ${columnLabel}`

  return {
    title: options.title?.trim() || `${options.year} 年度回忆册`,
    year: options.year,
    authorsLine,
    dedication,
    specSummary,
    editionLabel: `PRINT STUDIO V7 · ${options.year} 典藏印本`,
  }
}

export function validateYearbookPrintLayout(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintLayoutValidation {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const marginMm = cfg.marginPreset === 'compact' ? 12 : cfg.marginPreset === 'wide' ? 24 : 18
  const bleedCrop = buildYearbookBleedCropConfig(cfg)
  const recommendedMinMarginMm = cfg.includeBleedMarks ? 15 : 12
  const safeAreaMm = Math.max(0, marginMm - bleedCrop.bleedMm)
  const warnings: string[] = []

  if (cfg.paperSize === 'A5' && cfg.columnLayout === 'two-column') {
    warnings.push('A5 尺幅搭配双栏排版可能导致每行字数偏少，建议改用单栏或 A4/B5。')
  }
  if (cfg.paperSize === 'A5' && cfg.fontScale === 'lg') {
    warnings.push('A5 尺幅搭配 18px 大字号会显著增加总页数，建议改用 14px 或 16px。')
  }
  if (cfg.includeBleedMarks && marginMm < recommendedMinMarginMm) {
    warnings.push(`开启裁切出血线时建议页边距不少于 ${recommendedMinMarginMm}mm，当前紧凑边距可能贴近裁切区。`)
  }
  if (cfg.pageBreakPerMemory && cfg.orientation === 'landscape') {
    warnings.push('横向版式下每篇独立成页会增加纸张消耗，印前请确认双面打印设置。')
  }

  return {
    valid: warnings.length === 0,
    warnings,
    safeAreaMm,
    recommendedMinMarginMm,
  }
}

export function buildYearbookPrintIndexSummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
  maxLines = 8,
): YearbookPrintIndexSummary {
  const toc = buildYearbookPrintToc(records, rawConfig)
  if (!toc.length) {
    return {
      totalEntries: 0,
      startPage: 0,
      endPage: 0,
      lines: [],
    }
  }

  const limit = Math.max(1, Math.floor(maxLines))
  const lines: YearbookPrintIndexLine[] = toc.slice(0, limit).map((entry) => ({
    index: entry.index,
    title: entry.title,
    date: entry.date,
    page: entry.estimatedPage,
    formatted: `${entry.index}. ${entry.title} · ${entry.date} · p.${entry.estimatedPage}`,
  }))

  return {
    totalEntries: toc.length,
    startPage: toc[0].estimatedPage,
    endPage: toc[toc.length - 1].estimatedPage,
    lines,
  }
}

export interface YearbookPaginationPlan {
  totalPages: number
  coverPages: number
  tocPages: number
  contentPages: number
  colophonPages: number
  bindingStyle: YearbookBindingStyle
  bindingLabel: string
  recommendedSpineMm: number
  typographyTheme: YearbookTypographyTheme
  typographyLabel: string
  pageBreakSummary: string
}

const TYPOGRAPHY_LABELS: Record<YearbookTypographyTheme, string> = {
  serif: '典藏宋体',
  sans: '现代黑体',
  'editorial-mono': '刊物等宽混排',
}

const BINDING_LABELS: Record<YearbookBindingStyle, string> = {
  'saddle-stitch': '骑马钉装订',
  'perfect-bound': '无线胶装',
  'loose-leaf': '活页打孔',
}

export function buildYearbookPaginationPlan(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPaginationPlan {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const { estimate } = auditYearbookPrintReadiness(records, cfg)
  const coverPages = cfg.includeCover ? 1 : 0
  const tocPages = cfg.includeToc && records.length > 0 ? 1 : 0
  const colophonPages = cfg.includeSignatureLine ? 1 : 0
  const contentPages = Math.max(0, estimate.estimatedPages - coverPages - tocPages)
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const typographyTheme = cfg.typographyTheme ?? 'serif'
  const recommendedSpineMm =
    bindingStyle === 'perfect-bound'
      ? Math.max(2, Number((estimate.duplexSheets * 0.12).toFixed(1)))
      : 0

  const pageBreakSummary = cfg.pageBreakPerMemory
    ? `每篇独立成页 · 正文 ${contentPages} 页`
    : `连续流式排版 · 正文 ${contentPages} 页`

  return {
    totalPages: estimate.estimatedPages,
    coverPages,
    tocPages,
    contentPages,
    colophonPages,
    bindingStyle,
    bindingLabel: BINDING_LABELS[bindingStyle],
    recommendedSpineMm,
    typographyTheme,
    typographyLabel: TYPOGRAPHY_LABELS[typographyTheme],
    pageBreakSummary,
  }
}

export interface YearbookSpinePreview {
  spineTitle: string
  yearLabel: string
  authorsLine: string
  bindingLabel: string
  spineWidthMm: number
  runningHeaderLabel: string
}

const RUNNING_HEADER_LABELS: Record<YearbookRunningHeaderPreset, string> = {
  none: '无页眉页脚',
  'minimal-title': '极简书名页眉',
  'editorial-folio': '刊物双行页眉',
}

export function buildYearbookSpinePreview(
  options: Pick<YearbookOptions, 'year' | 'title' | 'names' | 'records'>,
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookSpinePreview {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const plan = buildYearbookPaginationPlan(options.records, cfg)
  const cleanNames = options.names.map((n) => n.trim()).filter(Boolean)
  const runningHeaderPreset = cfg.runningHeaderPreset ?? 'minimal-title'

  return {
    spineTitle: options.title?.trim() || `${options.year} 年度回忆册`,
    yearLabel: String(options.year),
    authorsLine: cleanNames.length ? cleanNames.join(' & ') : 'Tangwz & Lixq',
    bindingLabel: plan.bindingLabel,
    spineWidthMm: plan.recommendedSpineMm,
    runningHeaderLabel: RUNNING_HEADER_LABELS[runningHeaderPreset],
  }
}

export interface YearbookPreflightItem {
  id: string
  label: string
  status: 'pass' | 'warn'
  detail: string
}

export interface YearbookPreflightReport {
  score: number
  readyToPrint: boolean
  paperStock: YearbookPaperStock
  paperStockLabel: string
  watermarkPreset: YearbookWatermarkPreset
  watermarkLabel: string
  estimatedWeightGrams: number
  innerGutterMm: number
  outerMarginMm: number
  items: YearbookPreflightItem[]
}

const PAPER_STOCK_META: Record<
  YearbookPaperStock,
  { label: string; gramsPerSheet: number }
> = {
  'uncoated-100g': { label: '100g 米白道林纸', gramsPerSheet: 6.2 },
  'matte-120g': { label: '120g 哑粉画册纸', gramsPerSheet: 7.5 },
  'archival-cotton': { label: '140g 典藏棉纸', gramsPerSheet: 8.8 },
}

const WATERMARK_LABELS: Record<YearbookWatermarkPreset, string> = {
  none: '无水印',
  'draft-only': '校样草稿水印',
  'private-keepsake': '私藏纪念印记',
  'year-stamp': '年度年份暗纹',
}

const MARGIN_NUMBER_MM: Record<YearbookMarginPreset, number> = {
  compact: 12,
  standard: 18,
  wide: 24,
}

export function buildYearbookPreflightReport(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPreflightReport {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const readiness = auditYearbookPrintReadiness(records, cfg)
  const bleed = buildYearbookBleedCropConfig(cfg)
  const validation = validateYearbookPrintLayout(cfg)
  const paperStock = cfg.paperStock ?? 'uncoated-100g'
  const watermarkPreset = cfg.watermarkPreset ?? 'none'
  const stockMeta = PAPER_STOCK_META[paperStock]
  const outerMarginMm = MARGIN_NUMBER_MM[cfg.marginPreset]
  const innerGutterMm = Math.max(outerMarginMm, bleed.gutterMm)
  const estimatedWeightGrams = Number(
    (readiness.estimate.duplexSheets * stockMeta.gramsPerSheet).toFixed(1),
  )

  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const saddleRemainder = readiness.estimate.estimatedPages % 4

  const items: YearbookPreflightItem[] = [
    {
      id: 'records-ready',
      label: '内容与页数完整性',
      status: records.length > 0 ? 'pass' : 'warn',
      detail:
        records.length > 0
          ? `已纳入 ${records.length} 条记录，预计 ${readiness.estimate.estimatedPages} 页`
          : '暂无可打印记录，请先筛选或添加回忆',
    },
    {
      id: 'binding-signature',
      label: '装订折手与页数对齐',
      status:
        bindingStyle === 'saddle-stitch' && saddleRemainder !== 0 ? 'warn' : 'pass',
      detail:
        bindingStyle === 'saddle-stitch' && saddleRemainder !== 0
          ? `骑马钉建议 4 的倍数页，当前差 ${4 - saddleRemainder} 页可补白`
          : `${BINDING_LABELS[bindingStyle]}页数结构良好`,
    },
    {
      id: 'layout-compat',
      label: '版式与双栏兼容',
      status: validation.warnings.length === 0 ? 'pass' : 'warn',
      detail:
        validation.warnings.length === 0
          ? '纸张、字号与栏宽匹配'
          : validation.warnings[0] ?? '存在版式提醒',
    },
    {
      id: 'margin-gutter',
      label: '装订内边距与安全区',
      status: innerGutterMm >= 14 ? 'pass' : 'warn',
      detail: `装订内距 ${innerGutterMm}mm · 外边距 ${outerMarginMm}mm`,
    },
    {
      id: 'inline-photos',
      label: '内嵌照片清晰度',
      status: readiness.estimate.omittedPhotoCount === 0 ? 'pass' : 'warn',
      detail:
        readiness.estimate.omittedPhotoCount === 0
          ? `共 ${readiness.estimate.inlinePhotoCount} 张照片已就绪`
          : `有 ${readiness.estimate.omittedPhotoCount} 张外链照片将被跳过`,
    },
  ]

  const passCount = items.filter((item) => item.status === 'pass').length
  const score = Math.round((passCount / items.length) * 100)

  return {
    score,
    readyToPrint: records.length > 0 && validation.warnings.length === 0,
    paperStock,
    paperStockLabel: stockMeta.label,
    watermarkPreset,
    watermarkLabel: WATERMARK_LABELS[watermarkPreset],
    estimatedWeightGrams,
    innerGutterMm,
    outerMarginMm,
    items,
  }
}

export interface YearbookPrintJobManifest {
  editionTag: string
  summaryLine: string
  estimatedInkCoverage: 'low' | 'medium' | 'rich'
  inkCoverageLabel: string
  duplexOrderHint: string
  readyBadge: string
}

export function buildYearbookPrintJobManifest(
  options: Pick<YearbookOptions, 'year' | 'title' | 'records'>,
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintJobManifest {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const plan = buildYearbookPaginationPlan(options.records, cfg)
  const preflight = buildYearbookPreflightReport(options.records, cfg)
  const readiness = auditYearbookPrintReadiness(options.records, cfg)
  const orientationLabel = cfg.orientation === 'landscape' ? '横向' : '纵向'

  const estimatedInkCoverage: YearbookPrintJobManifest['estimatedInkCoverage'] =
    cfg.colorMode !== 'warm' && readiness.estimate.inlinePhotoCount === 0
      ? 'low'
      : readiness.estimate.inlinePhotoCount >= 6 || cfg.colorMode === 'warm'
        ? 'rich'
        : 'medium'

  const inkCoverageLabel =
    estimatedInkCoverage === 'low'
      ? '低墨量（纯文字/黑白）'
      : estimatedInkCoverage === 'rich'
        ? '高饱和（多图/暖色）'
        : '均衡墨量'

  const duplexOrderHint =
    plan.bindingStyle === 'saddle-stitch'
      ? '双面短边翻转打印后对折骑马钉'
      : plan.bindingStyle === 'perfect-bound'
        ? '双面长边翻转打印，预留胶装书脊'
        : '双面长边翻转打印，左侧打孔装订'

  const bookTitle = options.title?.trim() || `${options.year} 年度回忆册`
  const summaryLine = `${bookTitle} · ${cfg.paperSize}${orientationLabel} · ${preflight.paperStockLabel} · ${plan.totalPages} 页 / ${readiness.estimate.duplexSheets} 张双面`

  return {
    editionTag: `PRINT STUDIO V9 · ${options.year}`,
    summaryLine,
    estimatedInkCoverage,
    inkCoverageLabel,
    duplexOrderHint,
    readyBadge: preflight.readyToPrint ? '可交付印制' : '建议先处理提醒',
  }
}

export interface YearbookDuplexProductionPlan {
  editionTag: string
  innerMarginMm: number
  outerMarginMm: number
  topMarginMm: number
  bottomMarginMm: number
  duplexMirrorEnabled: boolean
  estimatedPages: number
  paddedPages: number
  blankPaddingPages: number
  duplexSheetCount: number
  signatureCount: number
  estimatedPrintMinutes: number
  summaryLine: string
}

const BINDING_INNER_ALLOWANCE_MM: Record<YearbookBindingStyle, number> = {
  'saddle-stitch': 2,
  'perfect-bound': 6,
  'loose-leaf': 8,
}

export function buildYearbookDuplexProductionPlan(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookDuplexProductionPlan {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const estimate = estimateYearbookPrintPagination(records, cfg)
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const baseMarginMm = MARGIN_NUMBER_MM[cfg.marginPreset]
  const innerMarginMm = baseMarginMm + BINDING_INNER_ALLOWANCE_MM[bindingStyle]
  const outerMarginMm = baseMarginMm
  const topMarginMm = baseMarginMm
  const bottomMarginMm = baseMarginMm

  const padMultiple = bindingStyle === 'saddle-stitch' ? 4 : 2
  const paddedPages = Math.max(
    padMultiple,
    Math.ceil(estimate.estimatedPages / padMultiple) * padMultiple,
  )
  const blankPaddingPages = Math.max(0, paddedPages - estimate.estimatedPages)
  const duplexSheetCount = Math.ceil(paddedPages / 2)
  const signatureCount = Math.max(1, Math.ceil(paddedPages / 16))
  const duplexMirrorEnabled = estimate.estimatedPages > 1
  const perSheetMinutes =
    cfg.photoLayout !== 'text-only' && estimate.inlinePhotoCount > 0 ? 0.6 : 0.25
  const estimatedPrintMinutes = Math.max(1, Math.ceil(duplexSheetCount * perSheetMinutes))

  const summaryLine = `含补白共 ${paddedPages} 页（补白 ${blankPaddingPages} 页）· 内距 ${innerMarginMm}mm / 外距 ${outerMarginMm}mm · 约 ${estimatedPrintMinutes} 分钟`

  return {
    editionTag: 'PRINT STUDIO V11 · 双面装帧与印前估算',
    innerMarginMm,
    outerMarginMm,
    topMarginMm,
    bottomMarginMm,
    duplexMirrorEnabled,
    estimatedPages: estimate.estimatedPages,
    paddedPages,
    blankPaddingPages,
    duplexSheetCount,
    signatureCount,
    estimatedPrintMinutes,
    summaryLine,
  }
}

export interface YearbookBindingAndTrimPlan {
  editionTag: string
  bindingStyle: YearbookBindingStyle
  bindingLabel: string
  recommendedMaxPages: number
  volumeCount: number
  needsSplitVolumes: boolean
  trimBoxMm: { width: number; height: number }
  bleedBoxMm: { width: number; height: number }
  duplexFlipEdge: 'short-edge' | 'long-edge'
  summaryLine: string
}

const PAPER_TRIM_MM: Record<YearbookPaperSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  B5: { width: 176, height: 250 },
  Letter: { width: 216, height: 279 },
}

const BINDING_MAX_PAGES: Record<YearbookBindingStyle, number> = {
  'saddle-stitch': 64,
  'perfect-bound': 240,
  'loose-leaf': 160,
}

const V12_BINDING_LABELS: Record<YearbookBindingStyle, string> = {
  'saddle-stitch': '骑马钉小册',
  'perfect-bound': '胶装平脊书',
  'loose-leaf': '活页打孔装',
}

export function buildYearbookBindingAndTrimPlan(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookBindingAndTrimPlan {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const duplexPlan = buildYearbookDuplexProductionPlan(records, cfg)
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const bindingLabel = V12_BINDING_LABELS[bindingStyle]
  const recommendedMaxPages = BINDING_MAX_PAGES[bindingStyle]
  const volumeCount = Math.max(1, Math.ceil(duplexPlan.paddedPages / recommendedMaxPages))
  const needsSplitVolumes = duplexPlan.paddedPages > recommendedMaxPages

  const baseTrim = PAPER_TRIM_MM[cfg.paperSize]
  const trimBoxMm =
    cfg.orientation === 'landscape'
      ? { width: baseTrim.height, height: baseTrim.width }
      : { width: baseTrim.width, height: baseTrim.height }

  const bleedMm = cfg.includeBleedMarks ? 3 : 0
  const bleedBoxMm = {
    width: trimBoxMm.width + bleedMm * 2,
    height: trimBoxMm.height + bleedMm * 2,
  }

  const duplexFlipEdge: 'short-edge' | 'long-edge' =
    bindingStyle === 'saddle-stitch' ? 'short-edge' : 'long-edge'

  const volumeHint = needsSplitVolumes ? `建议分 ${volumeCount} 册装订` : '单册即可装订'
  const flipHint = duplexFlipEdge === 'short-edge' ? '短边翻转' : '长边翻转'
  const summaryLine = `${bindingLabel} · 成品 ${trimBoxMm.width}×${trimBoxMm.height}mm · ${volumeHint} · ${flipHint}`

  return {
    editionTag: 'PRINT STUDIO V12 · 装帧裁切与分册装订建议',
    bindingStyle,
    bindingLabel,
    recommendedMaxPages,
    volumeCount,
    needsSplitVolumes,
    trimBoxMm,
    bleedBoxMm,
    duplexFlipEdge,
    summaryLine,
  }
}

export interface YearbookPrintReadySummary {
  editionTag: string
  chapterCount: number
  tocIncluded: boolean
  bleedEnabled: boolean
  marginPreset: YearbookMarginPreset
  totalSheets: number
  duplexFlipEdge: 'short-edge' | 'long-edge'
  readyStatus: 'ready' | 'needs-review'
  summaryLine: string
}

export function buildYearbookPrintReadySummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintReadySummary {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const chapters = buildYearbookChapterSummaries(records, cfg)
  const duplexPlan = buildYearbookDuplexProductionPlan(records, cfg)
  const bindingPlan = buildYearbookBindingAndTrimPlan(records, cfg)

  const chapterCount = chapters.length
  const tocIncluded = cfg.includeToc
  const bleedEnabled = cfg.includeBleedMarks
  const totalSheets = duplexPlan.duplexSheetCount
  const duplexFlipEdge = bindingPlan.duplexFlipEdge
  const readyStatus: 'ready' | 'needs-review' =
    records.length > 0 && !bindingPlan.needsSplitVolumes ? 'ready' : 'needs-review'

  const tocHint = tocIncluded ? '含目录' : '无目录'
  const bleedHint = bleedEnabled ? '含出血裁切线' : '无出血线'
  const flipHint = duplexFlipEdge === 'short-edge' ? '短边翻转' : '长边翻转'
  const statusHint = readyStatus === 'ready' ? '印前就绪' : '需复核分册或内容'
  const summaryLine = `${chapterCount} 章 · ${tocHint} · ${totalSheets} 张双面 · ${bleedHint} · ${flipHint} · ${statusHint}`

  return {
    editionTag: 'PRINT STUDIO V13 · 印前总览与章节目录校验',
    chapterCount,
    tocIncluded,
    bleedEnabled,
    marginPreset: cfg.marginPreset,
    totalSheets,
    duplexFlipEdge,
    readyStatus,
    summaryLine,
  }
}

export interface YearbookPrintDispatchSheet {
  editionTag: string
  volumeLabel: string
  pageRangeLabel: string
  paperSpecLabel: string
  marginSpecLabel: string
  dispatchStatus: 'ready-to-print' | 'check-required'
  summaryLine: string
}

export function buildYearbookPrintDispatchSheet(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintDispatchSheet {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const duplexPlan = buildYearbookDuplexProductionPlan(records, cfg)
  const bindingPlan = buildYearbookBindingAndTrimPlan(records, cfg)
  const preflight = buildYearbookPreflightReport(records, cfg)
  const layoutValidation = validateYearbookPrintLayout(cfg)

  const volumeLabel = bindingPlan.needsSplitVolumes
    ? `建议分 ${bindingPlan.volumeCount} 册`
    : '单册装订'
  const pageRangeLabel = records.length > 0
    ? `第 1–${duplexPlan.paddedPages} 页`
    : '无内容'
  const orientationLabel = cfg.orientation === 'landscape' ? '横向' : '纵向'
  const paperSpecLabel = `${cfg.paperSize} · ${orientationLabel} · ${preflight.paperStockLabel}`
  const marginSpecLabel = `${cfg.marginPreset}（内距 ${preflight.innerGutterMm}mm / 外距 ${preflight.outerMarginMm}mm）`
  const dispatchStatus: 'ready-to-print' | 'check-required' =
    records.length > 0 && layoutValidation.safeAreaMm >= 10 && !bindingPlan.needsSplitVolumes
      ? 'ready-to-print'
      : 'check-required'

  const statusHint = dispatchStatus === 'ready-to-print' ? '可立即送印' : '建议先调整分册或边距'
  const summaryLine = `${paperSpecLabel} · ${pageRangeLabel} · ${volumeLabel} · ${statusHint}`

  return {
    editionTag: 'PRINT STUDIO V14 · 分册页码编排与印前校对单',
    volumeLabel,
    pageRangeLabel,
    paperSpecLabel,
    marginSpecLabel,
    dispatchStatus,
    summaryLine,
  }
}

export interface YearbookPrintBleedAndChapterSummary {
  editionTag: string
  bleedEnabled: boolean
  bleedStatusLabel: string
  chapterBreakMode: 'per-memory' | 'continuous'
  chapterBreakLabel: string
  chapterCount: number
  totalMemories: number
  estimatedPages: number
  summaryLine: string
}

export function buildYearbookPrintBleedAndChapterSummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintBleedAndChapterSummary {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const bleedCrop = buildYearbookBleedCropConfig(cfg)
  const chapters = buildYearbookChapterSummaries(records, cfg)
  const readiness = auditYearbookPrintReadiness(records, cfg)

  const bleedEnabled = bleedCrop.enabled
  const bleedStatusLabel = bleedEnabled
    ? `含 ${bleedCrop.bleedMm}mm 出血与裁切线（安全边距 ${bleedCrop.safeMarginMm}mm）`
    : `无出血裁切线（安全边距 ${bleedCrop.safeMarginMm}mm）`
  const chapterBreakMode: 'per-memory' | 'continuous' = cfg.pageBreakPerMemory
    ? 'per-memory'
    : 'continuous'
  const chapterBreakLabel = cfg.pageBreakPerMemory ? '逐条分页' : '连续排版'
  const chapterCount = chapters.length
  const totalMemories = records.length
  const estimatedPages = totalMemories > 0 ? readiness.estimate.estimatedPages : 0

  const summaryLine =
    totalMemories > 0
      ? `${chapterCount} 章（${totalMemories} 条） · ${chapterBreakLabel} · 预计 ${estimatedPages} 页 · ${bleedStatusLabel}`
      : `暂无记忆条目 · ${chapterBreakLabel} · ${bleedStatusLabel}`

  return {
    editionTag: 'PRINT STUDIO V15 · 出血裁切与章节分页汇总',
    bleedEnabled,
    bleedStatusLabel,
    chapterBreakMode,
    chapterBreakLabel,
    chapterCount,
    totalMemories,
    estimatedPages,
    summaryLine,
  }
}

export interface YearbookPrintBindingAndExportSummary {
  editionTag: string
  bindingStyle: YearbookBindingStyle
  bindingLabel: string
  totalSheets: number
  blankBackPages: number
  preflightReady: boolean
  preflightStatusLabel: string
  summaryLine: string
}

const BINDING_STYLE_LABELS: Record<YearbookBindingStyle, string> = {
  'saddle-stitch': '骑马钉装订',
  'perfect-bound': '胶装书脊',
  'loose-leaf': '活页装订',
}

export function buildYearbookPrintBindingAndExportSummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintBindingAndExportSummary {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const duplexPlan = buildYearbookDuplexProductionPlan(records, cfg)
  const preflight = buildYearbookPreflightReport(records, cfg)

  const bindingStyle: YearbookBindingStyle = cfg.bindingStyle ?? 'perfect-bound'
  const bindingLabel = BINDING_STYLE_LABELS[bindingStyle]
  const totalSheets = records.length > 0 ? (duplexPlan.duplexSheetCount ?? 0) : 0
  const blankBackPages = records.length > 0 ? (duplexPlan.blankPaddingPages ?? 0) : 0
  const preflightReady = Boolean(preflight.readyToPrint)
  const preflightStatusLabel = preflightReady ? '导出校验通过' : '导出校验待处理'

  const summaryLine =
    records.length > 0
      ? `${bindingLabel} · 需 ${totalSheets} 张双面纸（补白 ${blankBackPages} 页） · ${preflightStatusLabel}`
      : `暂无记忆条目 · ${bindingLabel} · ${preflightStatusLabel}`

  return {
    editionTag: 'PRINT STUDIO V16 · 装订双面与导出校验',
    bindingStyle,
    bindingLabel,
    totalSheets,
    blankBackPages,
    preflightReady,
    preflightStatusLabel,
    summaryLine,
  }
}

export interface YearbookPrintLayoutAndTocSummary {
  editionTag: string
  layoutPresetLabel: string
  paperSize: YearbookPaperSize
  orientation: YearbookPrintOrientation
  columnLayout: YearbookColumnLayout
  includeToc: boolean
  tocEntryCount: number
  tocPageRangeLabel: string
  includeBleedMarks: boolean
  pageBreakPerMemory: boolean
  summaryLine: string
}

const ORIENTATION_LABELS: Record<YearbookPrintOrientation, string> = {
  portrait: '纵向',
  landscape: '横向',
}

const COLUMN_LAYOUT_LABELS: Record<YearbookColumnLayout, string> = {
  single: '单栏正文',
  'two-column': '双栏排版',
}

export function buildYearbookPrintLayoutAndTocSummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintLayoutAndTocSummary {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const indexSummary = buildYearbookPrintIndexSummary(records, cfg)

  const layoutPresetLabel = `${cfg.paperSize} · ${ORIENTATION_LABELS[cfg.orientation]} · ${COLUMN_LAYOUT_LABELS[cfg.columnLayout]}`
  const tocEntryCount = cfg.includeToc ? indexSummary.totalEntries : 0
  const tocPageRangeLabel = !cfg.includeToc
    ? '未启用目录'
    : tocEntryCount > 0
      ? `目录 ${tocEntryCount} 篇（p.${indexSummary.startPage}–${indexSummary.endPage}）`
      : '暂无目录条目'

  const breakLabel = cfg.pageBreakPerMemory ? '逐条分页' : '连续排版'
  const bleedLabel = cfg.includeBleedMarks ? '含出血裁切线' : '标准边距'

  const summaryLine =
    records.length > 0
      ? `${layoutPresetLabel} · ${tocPageRangeLabel} · ${breakLabel} · ${bleedLabel}`
      : `暂无记忆条目 · ${layoutPresetLabel} · ${tocPageRangeLabel}`

  return {
    editionTag: 'PRINT STUDIO V17 · 版式预设与目录清样',
    layoutPresetLabel,
    paperSize: cfg.paperSize,
    orientation: cfg.orientation,
    columnLayout: cfg.columnLayout,
    includeToc: cfg.includeToc,
    tocEntryCount,
    tocPageRangeLabel,
    includeBleedMarks: cfg.includeBleedMarks,
    pageBreakPerMemory: cfg.pageBreakPerMemory,
    summaryLine,
  }
}

export interface YearbookPrintCoverAndSpineSummary {
  editionTag: string
  coverStyle: YearbookCoverStyle
  coverStyleLabel: string
  colorMode: YearbookColorMode
  colorModeLabel: string
  hasDedication: boolean
  dedicationPreview: string
  recommendedSpineMm: number
  spineLabel: string
  summaryLine: string
}

const COVER_STYLE_LABELS: Record<YearbookCoverStyle, string> = {
  minimal: '极简留白',
  editorial: '画报编排',
  'classic-frame': '典藏边框',
}

const COLOR_MODE_LABELS: Record<YearbookColorMode, string> = {
  warm: '暖色手账',
  'ink-saving': '省墨打印',
  'high-contrast': '高对比黑白',
}

export function buildYearbookPrintCoverAndSpineSummary(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintCoverAndSpineSummary {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const paginationPlan = buildYearbookPaginationPlan(records, cfg)

  const coverStyleLabel = COVER_STYLE_LABELS[cfg.coverStyle]
  const colorModeLabel = COLOR_MODE_LABELS[cfg.colorMode]
  const trimmedDedication = (cfg.headerFooterNote ?? '').trim()
  const hasDedication = trimmedDedication.length > 0
  const dedicationPreview = hasDedication ? trimmedDedication : '未填写扉页题记'
  const recommendedSpineMm = records.length > 0 ? paginationPlan.recommendedSpineMm : 0
  const spineLabel =
    recommendedSpineMm > 0 ? `书脊约 ${recommendedSpineMm}mm` : '无需书脊补偿'

  const summaryLine =
    records.length > 0
      ? `${coverStyleLabel} · ${colorModeLabel} · ${spineLabel} · ${hasDedication ? '含扉页题记' : '无扉页题记'}`
      : `暂无记忆条目 · ${coverStyleLabel} · ${colorModeLabel} · ${spineLabel}`

  return {
    editionTag: 'PRINT STUDIO V18 · 封面题记与书脊校样',
    coverStyle: cfg.coverStyle,
    coverStyleLabel,
    colorMode: cfg.colorMode,
    colorModeLabel,
    hasDedication,
    dedicationPreview,
    recommendedSpineMm,
    spineLabel,
    summaryLine,
  }
}

export interface YearbookBleedAndMarginSpec {
  paperSize: YearbookPaperSize
  orientation: YearbookPrintOrientation
  trimWidthMm: number
  trimHeightMm: number
  bleedMm: number
  outerWidthMm: number
  outerHeightMm: number
  safeMarginMm: number
  cssPageSize: string
}

const PAPER_DIMENSIONS_MM: Record<string, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  B5: { w: 176, h: 250 },
  Letter: { w: 215.9, h: 279.4 },
}

export function buildYearbookBleedAndMarginSpec(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookBleedAndMarginSpec {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const base = PAPER_DIMENSIONS_MM[cfg.paperSize] ?? PAPER_DIMENSIONS_MM.A4
  const isLandscape = cfg.orientation === 'landscape'
  const trimWidthMm = isLandscape ? base.h : base.w
  const trimHeightMm = isLandscape ? base.w : base.h
  const bleedMm = cfg.includeBleedMarks ? 3 : 0
  const outerWidthMm = Number((trimWidthMm + bleedMm * 2).toFixed(1))
  const outerHeightMm = Number((trimHeightMm + bleedMm * 2).toFixed(1))
  const safeMarginMm = cfg.paperSize === 'A5' ? 12 : 16
  const cssPageSize = `${cfg.paperSize} ${cfg.orientation}`

  return {
    paperSize: cfg.paperSize,
    orientation: cfg.orientation,
    trimWidthMm,
    trimHeightMm,
    bleedMm,
    outerWidthMm,
    outerHeightMm,
    safeMarginMm,
    cssPageSize,
  }
}

export interface YearbookPdfExportCheckItem {
  id: string
  label: string
  passed: boolean
  detail: string
}

export interface YearbookPdfExportChecklist {
  readyToExport: boolean
  passedCount: number
  totalCount: number
  items: YearbookPdfExportCheckItem[]
  summaryLine: string
}

export function buildYearbookPdfExportChecklist(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPdfExportChecklist {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const coverAndSpine = buildYearbookPrintCoverAndSpineSummary(records, cfg)
  const layoutAndToc = buildYearbookPrintLayoutAndTocSummary(records, cfg)
  const duplexPlan = buildYearbookPaginationPlan(records, cfg)

  const items: YearbookPdfExportCheckItem[] = [
    {
      id: 'records-present',
      label: '记忆条目非空',
      passed: records.length > 0,
      detail: records.length > 0 ? `已收录 ${records.length} 条记忆` : '暂无可打印记忆条目',
    },
    {
      id: 'toc-consistency',
      label: '目录与页码一致',
      passed: !cfg.includeToc || layoutAndToc.tocEntryCount === records.length,
      detail: layoutAndToc.tocPageRangeLabel,
    },
    {
      id: 'duplex-padding',
      label: '双面装订页数对齐',
      passed: records.length === 0 || duplexPlan.totalPages > 0,
      detail:
        records.length > 0
          ? `共 ${duplexPlan.totalPages} 页（约 ${Math.ceil(duplexPlan.totalPages / 2)} 张双面纸）`
          : '等待条目导入',
    },
    {
      id: 'cover-spine',
      label: '封面与书脊参数',
      passed: true,
      detail: `${coverAndSpine.coverStyleLabel} · ${coverAndSpine.spineLabel}`,
    },
  ]

  const passedCount = items.filter((item) => item.passed).length
  const totalCount = items.length
  const readyToExport = items.every((item) => item.passed)
  const summaryLine = readyToExport
    ? `PDF 导出就绪（${passedCount}/${totalCount} 项通过）`
    : `PDF 导出待完善（${passedCount}/${totalCount} 项通过）`

  return {
    readyToExport,
    passedCount,
    totalCount,
    items,
    summaryLine,
  }
}

export interface YearbookMemoryPageSpan {
  index: number
  id: string
  title: string
  startPage: number
  endPage: number
  pageSpan: number
  startsOnRecto: boolean
}

export interface YearbookPageBreakPlan {
  totalPages: number
  contentStartPage: number
  spans: YearbookMemoryPageSpan[]
}

export function buildYearbookPrintPageBreaks(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPageBreakPlan {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const toc = buildYearbookPrintToc(records, cfg)
  const estimate = estimateYearbookPrintPagination(records, cfg)
  const contentStartPage = toc.length > 0 ? toc[0].estimatedPage : 1

  const spans: YearbookMemoryPageSpan[] = toc.map((entry, idx) => {
    const nextEntry = toc[idx + 1]
    const endPage = nextEntry
      ? Math.max(entry.estimatedPage, nextEntry.estimatedPage - (cfg.pageBreakPerMemory ? 1 : 0))
      : Math.max(entry.estimatedPage, estimate.estimatedPages)
    return {
      index: entry.index,
      id: entry.id,
      title: entry.title,
      startPage: entry.estimatedPage,
      endPage,
      pageSpan: endPage - entry.estimatedPage + 1,
      startsOnRecto: entry.estimatedPage % 2 === 1,
    }
  })

  return {
    totalPages: records.length > 0 ? estimate.estimatedPages : 0,
    contentStartPage,
    spans,
  }
}

export interface YearbookSignatureGroup {
  signatureIndex: number
  startPage: number
  endPage: number
  blankPages: number
  sheets: YearbookBookletSheet[]
}

export function buildYearbookSignatureImposition(
  totalPages: number,
  signatureSize: 8 | 12 | 16 = 16,
): YearbookSignatureGroup[] {
  const safeTotal = Math.max(0, Math.floor(totalPages))
  if (safeTotal === 0) return []
  const sigSize = signatureSize === 8 || signatureSize === 12 ? signatureSize : 16
  const sigCount = Math.ceil(safeTotal / sigSize)
  const groups: YearbookSignatureGroup[] = []

  for (let s = 0; s < sigCount; s += 1) {
    const startPage = s * sigSize + 1
    const endPage = Math.min(safeTotal, (s + 1) * sigSize)
    const activePages = endPage - startPage + 1
    const padded = Math.ceil(activePages / 4) * 4
    const localSheets = buildYearbookBookletImposition(activePages)
    const offset = startPage - 1
    const sheets: YearbookBookletSheet[] = localSheets.map((sheet) => ({
      sheetNumber: sheet.sheetNumber,
      frontLeft: sheet.frontLeft !== null ? sheet.frontLeft + offset : null,
      frontRight: sheet.frontRight !== null ? sheet.frontRight + offset : null,
      backLeft: sheet.backLeft !== null ? sheet.backLeft + offset : null,
      backRight: sheet.backRight !== null ? sheet.backRight + offset : null,
    }))

    groups.push({
      signatureIndex: s + 1,
      startPage,
      endPage,
      blankPages: padded - activePages,
      sheets,
    })
  }

  return groups
}

export interface YearbookPrintMarginProfile {
  paperSize: YearbookPaperSize
  bindingStyle: YearbookBindingStyle
  topMm: number
  bottomMm: number
  innerMm: number
  outerMm: number
  printableWidthMm: number
  printableHeightMm: number
  twoColumnComfortable: boolean
}

export function buildYearbookPrintMarginProfile(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintMarginProfile {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const spec = buildYearbookBleedAndMarginSpec(cfg)
  const baseMargin = cfg.marginPreset === 'compact' ? 12 : cfg.marginPreset === 'wide' ? 24 : 18
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const bindingExtraMm =
    bindingStyle === 'perfect-bound' ? 6 : bindingStyle === 'saddle-stitch' ? 3 : 0
  const innerMm = baseMargin + bindingExtraMm
  const outerMm = baseMargin
  const topMm = baseMargin
  const bottomMm = baseMargin
  const printableWidthMm = Number(Math.max(0, spec.trimWidthMm - innerMm - outerMm).toFixed(1))
  const printableHeightMm = Number(Math.max(0, spec.trimHeightMm - topMm - bottomMm).toFixed(1))

  return {
    paperSize: cfg.paperSize,
    bindingStyle,
    topMm,
    bottomMm,
    innerMm,
    outerMm,
    printableWidthMm,
    printableHeightMm,
    twoColumnComfortable: printableWidthMm >= 130,
  }
}

export interface YearbookCoverWrapSpec {
  paperSize: YearbookPaperSize
  bindingStyle: YearbookBindingStyle
  totalPages: number
  duplexSheets: number
  paperWeightGsm: number
  caliperMmPerSheet: number
  spineWidthMm: number
  bleedMm: number
  fullCoverWidthMm: number
  fullCoverHeightMm: number
  spineTextSafe: boolean
  recommendedBinding: YearbookBindingStyle
}

export function buildYearbookCoverWrapSpec(
  totalPages: number,
  rawConfig?: Partial<YearbookPrintConfig>,
  paperWeightGsm = 100,
): YearbookCoverWrapSpec {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const spec = buildYearbookBleedAndMarginSpec(cfg)
  const safePages = Math.max(0, Math.floor(totalPages))
  const duplexSheets = Math.ceil(safePages / 2)
  const safeGsm = Math.min(200, Math.max(60, Math.round(paperWeightGsm)))
  const caliperMmPerSheet = Number((0.04 + safeGsm * 0.0008).toFixed(3))
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const spineWidthMm =
    bindingStyle === 'perfect-bound' && duplexSheets > 0
      ? Number((duplexSheets * caliperMmPerSheet + 0.4).toFixed(2))
      : 0
  const fullCoverWidthMm = Number(
    (spec.trimWidthMm * 2 + spineWidthMm + spec.bleedMm * 2).toFixed(2),
  )
  const fullCoverHeightMm = Number((spec.trimHeightMm + spec.bleedMm * 2).toFixed(2))
  const recommendedBinding: YearbookBindingStyle =
    safePages > 64 && bindingStyle === 'saddle-stitch' ? 'perfect-bound' : bindingStyle

  return {
    paperSize: cfg.paperSize,
    bindingStyle,
    totalPages: safePages,
    duplexSheets,
    paperWeightGsm: safeGsm,
    caliperMmPerSheet,
    spineWidthMm,
    bleedMm: spec.bleedMm,
    fullCoverWidthMm,
    fullCoverHeightMm,
    spineTextSafe: spineWidthMm >= 4.5,
    recommendedBinding,
  }
}

export type YearbookPageDensityLevel = 'light' | 'balanced' | 'dense'

export interface YearbookPrintCostOptions {
  copies?: number
  paperCostPerSheetCny?: number
  bwPageInkCostCny?: number
  colorPageInkCostCny?: number
}

export interface YearbookPrintCostEstimate {
  copies: number
  totalPages: number
  duplexSheets: number
  colorPages: number
  bwPages: number
  photoCount: number
  averagePhotosPerPage: number
  densityLevel: YearbookPageDensityLevel
  paperCostCny: number
  inkCostCny: number
  bindingCostCny: number
  totalCostCny: number
  costPerCopyCny: number
}

export function estimateYearbookPrintCost(
  records: YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
  options: YearbookPrintCostOptions = {},
): YearbookPrintCostEstimate {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const copies = Math.max(1, Math.floor(options.copies ?? 1))
  const paperPerSheet = Math.max(0, options.paperCostPerSheetCny ?? 0.12)
  const bwInk = Math.max(0, options.bwPageInkCostCny ?? 0.08)
  const colorInk = Math.max(0, options.colorPageInkCostCny ?? 0.45)

  const plan = buildYearbookPrintPageBreaks(records, cfg)
  const totalPages = plan.totalPages
  const duplexSheets = Math.ceil(totalPages / 2)
  const photoCount = records.reduce((sum, r) => sum + (Array.isArray(r.photos) ? r.photos.length : 0), 0)
  const colorContentPages = plan.spans.reduce((sum, span, idx) => {
    const rec = records[idx]
    const hasPhotos = Array.isArray(rec?.photos) && rec.photos.length > 0
    const spanPages = Math.max(1, span.endPage - span.startPage + 1)
    return sum + (hasPhotos ? spanPages : 0)
  }, 0)
  const coverColorPages = cfg.includeCover && totalPages > 0 ? 1 : 0
  const colorPages = Math.min(totalPages, colorContentPages + coverColorPages)
  const bwPages = Math.max(0, totalPages - colorPages)

  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const bindingUnitCny =
    totalPages === 0
      ? 0
      : bindingStyle === 'perfect-bound'
        ? 8
        : bindingStyle === 'saddle-stitch'
          ? 3
          : 5

  const paperCostPerCopy = duplexSheets * paperPerSheet
  const inkCostPerCopy = bwPages * bwInk + colorPages * colorInk
  const costPerCopyCny = Number((paperCostPerCopy + inkCostPerCopy + bindingUnitCny).toFixed(2))
  const paperCostCny = Number((paperCostPerCopy * copies).toFixed(2))
  const inkCostCny = Number((inkCostPerCopy * copies).toFixed(2))
  const bindingCostCny = Number((bindingUnitCny * copies).toFixed(2))
  const totalCostCny = Number((costPerCopyCny * copies).toFixed(2))

  const averagePhotosPerPage =
    totalPages > 0 ? Number((photoCount / totalPages).toFixed(2)) : 0
  const densityLevel: YearbookPageDensityLevel =
    averagePhotosPerPage >= 1.5 ? 'dense' : averagePhotosPerPage >= 0.5 ? 'balanced' : 'light'

  return {
    copies,
    totalPages,
    duplexSheets,
    colorPages,
    bwPages,
    photoCount,
    averagePhotosPerPage,
    densityLevel,
    paperCostCny,
    inkCostCny,
    bindingCostCny,
    totalCostCny,
    costPerCopyCny,
  }
}

export interface YearbookColophonMetadata {
  editionTitle: string
  yearRange: string
  memoryCount: number
  photoCount: number
  authorNames: string[]
  locationCount: number
  paperSpecLabel: string
  printedAtIso: string
  colophonLine: string
}

export function buildYearbookColophonMetadata(
  records: Array<YearbookRecord & { location?: string }>,
  rawConfig?: Partial<YearbookPrintConfig>,
  options: { editionTitle?: string; printedAtIso?: string } = {},
): YearbookColophonMetadata {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const editionTitle = (options.editionTitle ?? '年度回忆录').trim() || '年度回忆录'
  const printedAtIso = options.printedAtIso ?? new Date().toISOString()

  const years = records
    .map((r) => String(r.date ?? '').slice(0, 4))
    .filter((y) => /^\d{4}$/.test(y))
    .sort()
  const yearRange =
    years.length === 0
      ? '—'
      : years[0] === years[years.length - 1]
        ? years[0]
        : `${years[0]}–${years[years.length - 1]}`

  const photoCount = records.reduce((sum, r) => sum + (Array.isArray(r.photos) ? r.photos.length : 0), 0)
  const authorNames = Array.from(
    new Set(records.map((r) => (r.author ?? '').trim()).filter(Boolean)),
  ).sort()
  const locationCount = new Set(
    records.map((r) => (r.location ?? '').trim()).filter(Boolean),
  ).size
  const bindingStyle = cfg.bindingStyle ?? 'saddle-stitch'
  const paperSpecLabel = `${cfg.paperSize} · ${cfg.orientation} · ${bindingStyle}`
  const colophonLine = `${editionTitle}（${yearRange}）· 共 ${records.length} 篇回忆 / ${photoCount} 张照片 · ${paperSpecLabel}`

  return {
    editionTitle,
    yearRange,
    memoryCount: records.length,
    photoCount,
    authorNames,
    locationCount,
    paperSpecLabel,
    printedAtIso,
    colophonLine,
  }
}

export interface YearbookPaperWeightAndInkEstimate {
  paperStock: YearbookPaperStock
  gsm: number
  sheetAreaSqm: number
  duplexSheets: number
  paperWeightGrams: number
  coverWeightGrams: number
  totalWeightGrams: number
  estimatedInkCoveragePct: number
  inkTier: 'light' | 'medium' | 'heavy'
}

const PAPER_SIZE_AREA_SQM: Record<YearbookPaperSize, number> = {
  A4: 0.21 * 0.297,
  A5: 0.148 * 0.21,
  B5: 0.176 * 0.25,
  Letter: 0.2159 * 0.2794,
}

const PAPER_STOCK_GSM: Record<YearbookPaperStock, number> = {
  'uncoated-100g': 100,
  'matte-120g': 120,
  'archival-cotton': 160,
}

export function estimateYearbookPaperWeightAndInk(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPaperWeightAndInkEstimate {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const rawStock = rawConfig?.paperStock ?? cfg.paperStock
  const stock: YearbookPaperStock =
    rawStock === 'matte-120g' || rawStock === 'archival-cotton'
      ? rawStock
      : 'uncoated-100g'
  const gsm = PAPER_STOCK_GSM[stock]
  const sheetAreaSqm = Number(PAPER_SIZE_AREA_SQM[cfg.paperSize].toFixed(4))

  if (!records.length) {
    return {
      paperStock: stock,
      gsm,
      sheetAreaSqm,
      duplexSheets: 0,
      paperWeightGrams: 0,
      coverWeightGrams: 0,
      totalWeightGrams: 0,
      estimatedInkCoveragePct: 0,
      inkTier: 'light',
    }
  }

  const est = estimateYearbookPrintPagination(records, cfg)
  const paperWeightGrams = Number((est.duplexSheets * sheetAreaSqm * gsm).toFixed(1))
  const coverWeightGrams = cfg.includeCover ? Number((sheetAreaSqm * 250).toFixed(1)) : 0
  const totalWeightGrams = Number((paperWeightGrams + coverWeightGrams).toFixed(1))

  const photoFactor = cfg.photoLayout === 'text-only' ? 0 : est.inlinePhotoCount * 3.5
  const textFactor = Math.min(25, (est.totalChars / Math.max(1, est.estimatedPages)) / 40)
  const modeMultiplier = cfg.colorMode === 'ink-saving' ? 0.65 : cfg.colorMode === 'high-contrast' ? 1.1 : 1.0
  const estimatedInkCoveragePct = Math.min(
    100,
    Math.round((textFactor + photoFactor / Math.max(1, est.estimatedPages)) * modeMultiplier),
  )
  const inkTier: 'light' | 'medium' | 'heavy' =
    estimatedInkCoveragePct >= 45 ? 'heavy' : estimatedInkCoveragePct >= 20 ? 'medium' : 'light'

  return {
    paperStock: stock,
    gsm,
    sheetAreaSqm,
    duplexSheets: est.duplexSheets,
    paperWeightGrams,
    coverWeightGrams,
    totalWeightGrams,
    estimatedInkCoveragePct,
    inkTier,
  }
}

export interface YearbookPrintCssVariables {
  variables: Record<string, string>
  cssText: string
}

export function buildYearbookPrintCssVariables(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintCssVariables {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const bleedCrop = buildYearbookBleedCropConfig(cfg)
  const variables: Record<string, string> = {
    '--yb-page-size': `${cfg.paperSize} ${cfg.orientation}`,
    '--yb-margin': MARGIN_MM[cfg.marginPreset],
    '--yb-font-size': `${FONT_PX[cfg.fontScale]}px`,
    '--yb-bleed': `${bleedCrop.bleedMm}mm`,
    '--yb-gutter': `${bleedCrop.gutterMm}mm`,
    '--yb-safe-margin': `${bleedCrop.safeMarginMm}mm`,
    '--yb-color-mode': cfg.colorMode,
  }
  const cssLines = Object.entries(variables).map(([k, v]) => `  ${k}: ${v};`)
  const cssText = `:root {\n${cssLines.join('\n')}\n}`
  return { variables, cssText }
}

export interface YearbookPaperLayoutPreset {
  paperSize: YearbookPaperSize
  orientation: 'portrait' | 'landscape'
  pageWidthMm: number
  pageHeightMm: number
  marginsMm: {
    top: number
    right: number
    bottom: number
    left: number
  }
  bleedMm: number
  printableWidthMm: number
  printableHeightMm: number
  recommendedMaxCharsPerPage: number
}

const PAPER_DIMS_MM: Record<YearbookPaperSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  B5: { width: 176, height: 250 },
  Letter: { width: 215.9, height: 279.4 },
}

const MARGIN_BASE_MM: Record<YearbookMarginPreset, number> = {
  compact: 12,
  standard: 18,
  wide: 24,
}

export function buildYearbookPaperLayoutPreset(
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPaperLayoutPreset {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const base = PAPER_DIMS_MM[cfg.paperSize]
  const pageWidthMm = cfg.orientation === 'landscape' ? base.height : base.width
  const pageHeightMm = cfg.orientation === 'landscape' ? base.width : base.height
  const margin = MARGIN_BASE_MM[cfg.marginPreset] ?? 18
  const bleedCrop = buildYearbookBleedCropConfig(cfg)
  const leftMargin = margin + bleedCrop.gutterMm

  const printableWidthMm = Number(Math.max(40, pageWidthMm - leftMargin - margin).toFixed(1))
  const printableHeightMm = Number(Math.max(40, pageHeightMm - margin * 2).toFixed(1))
  const fontPx = FONT_PX[cfg.fontScale]
  const areaFactor = (printableWidthMm * printableHeightMm) / (174 * 261)
  const fontFactor = 14 / fontPx
  const columnFactor = cfg.columnLayout === 'two-column' ? 0.92 : 1.0
  const recommendedMaxCharsPerPage = Math.max(
    180,
    Math.round(900 * areaFactor * fontFactor * columnFactor),
  )

  return {
    paperSize: cfg.paperSize,
    orientation: cfg.orientation,
    pageWidthMm,
    pageHeightMm,
    marginsMm: {
      top: margin,
      right: margin,
      bottom: margin,
      left: leftMargin,
    },
    bleedMm: bleedCrop.bleedMm,
    printableWidthMm,
    printableHeightMm,
    recommendedMaxCharsPerPage,
  }
}

export interface YearbookChapterPagePlan {
  chapterKey: string
  label: string
  recordCount: number
  startPage: number
  endPage: number
  pageCount: number
  insertedBlankPageBefore: boolean
}

export interface YearbookChapterPaginationPlan {
  chapters: YearbookChapterPagePlan[]
  totalContentPages: number
  totalBlankPages: number
  totalPages: number
  duplexSheets: number
}

export function planYearbookChapterPagination(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
  options: {
    groupBy?: 'year' | 'quarter' | 'month'
    forceRectoChapterStart?: boolean
  } = {},
): YearbookChapterPaginationPlan {
  if (!records.length) {
    return {
      chapters: [],
      totalContentPages: 0,
      totalBlankPages: 0,
      totalPages: 0,
      duplexSheets: 0,
    }
  }

  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const groupBy = options.groupBy ?? 'year'
  const forceRecto = options.forceRectoChapterStart ?? true

  const groups = new Map<string, YearbookRecord[]>()
  for (const rec of records) {
    const dateStr = String(rec.date ?? '').trim()
    let key = '未归档'
    if (/^\d{4}-\d{2}/.test(dateStr)) {
      if (groupBy === 'month') key = dateStr.slice(0, 7)
      else if (groupBy === 'quarter') {
        const month = Number(dateStr.slice(5, 7))
        const q = Math.ceil(month / 3)
        key = `${dateStr.slice(0, 4)}-Q${q}`
      } else {
        key = dateStr.slice(0, 4)
      }
    }
    const list = groups.get(key)
    if (list) list.push(rec)
    else groups.set(key, [rec])
  }

  const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
    if (a === '未归档') return 1
    if (b === '未归档') return -1
    return a.localeCompare(b)
  })

  const chapters: YearbookChapterPagePlan[] = []
  let cursorPage = 1
  let totalContentPages = 0
  let totalBlankPages = 0

  for (const key of sortedKeys) {
    const recs = groups.get(key)!
    const est = estimateYearbookPrintPagination(recs, {
      ...cfg,
      includeCover: false,
      includeToc: false,
    })
    const contentPages = Math.max(1, est.estimatedPages)
    let insertedBlankPageBefore = false
    if (forceRecto && cursorPage % 2 === 0) {
      insertedBlankPageBefore = true
      cursorPage += 1
      totalBlankPages += 1
    }
    const startPage = cursorPage
    const endPage = startPage + contentPages - 1
    chapters.push({
      chapterKey: key,
      label: key === '未归档' ? '未归档回忆' : `${key} 篇`,
      recordCount: recs.length,
      startPage,
      endPage,
      pageCount: contentPages,
      insertedBlankPageBefore,
    })
    cursorPage = endPage + 1
    totalContentPages += contentPages
  }

  const totalPages = totalContentPages + totalBlankPages
  return {
    chapters,
    totalContentPages,
    totalBlankPages,
    totalPages,
    duplexSheets: Math.ceil(totalPages / 2),
  }
}

export interface YearbookPrintValidationReport {
  ready: boolean
  errors: string[]
  warnings: string[]
  summary: string
}

export function validateYearbookPrintReadiness(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintValidationReport {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const errors: string[] = []
  const warnings: string[] = []

  if (!records.length) {
    errors.push('暂无可打印的回忆记录')
    return {
      ready: false,
      errors,
      warnings,
      summary: '未通过印前检查：暂无可打印的回忆记录',
    }
  }

  let missingDateCount = 0
  let missingTitleCount = 0
  for (const rec of records) {
    if (!String(rec.date ?? '').trim()) missingDateCount += 1
    if (!String(rec.title ?? '').trim()) missingTitleCount += 1
  }
  if (missingDateCount > 0) warnings.push(`有 ${missingDateCount} 篇回忆缺少日期`)
  if (missingTitleCount > 0) warnings.push(`有 ${missingTitleCount} 篇回忆缺少标题`)

  const est = estimateYearbookPrintPagination(records, cfg)
  if ((cfg.bindingStyle ?? 'saddle-stitch') === 'saddle-stitch' && est.estimatedPages > 64) {
    warnings.push(`当前预估 ${est.estimatedPages} 页，骑马钉建议不超过 64 页，可改用胶装`)
  }

  const ready = errors.length === 0
  const summary = ready
    ? warnings.length === 0
      ? `印前检查通过（共 ${records.length} 篇，预估 ${est.estimatedPages} 页）`
      : `印前检查通过，但有 ${warnings.length} 项提醒`
    : `未通过印前检查：${errors.join('；')}`

  return {
    ready,
    errors,
    warnings,
    summary,
  }
}

export interface YearbookDuplexImpositionSheet {
  sheetNumber: number
  front: [number | null, number | null]
  back: [number | null, number | null]
}

export interface YearbookDuplexImpositionPlan {
  totalPages: number
  paddedPages: number
  blankPagesAdded: number
  sheetCount: number
  sheets: YearbookDuplexImpositionSheet[]
}

export function buildYearbookDuplexImpositionOrder(
  totalPages: number,
  options: { signatureSize?: 4 | 8 | 16; padToMultiple?: boolean } = {},
): YearbookDuplexImpositionPlan {
  const safeTotal = Math.max(0, Math.floor(totalPages))
  if (safeTotal === 0) {
    return {
      totalPages: 0,
      paddedPages: 0,
      blankPagesAdded: 0,
      sheetCount: 0,
      sheets: [],
    }
  }

  const unit = options.padToMultiple === false ? 4 : (options.signatureSize ?? 4)
  const paddedPages = Math.ceil(safeTotal / unit) * unit
  const blankPagesAdded = paddedPages - safeTotal
  const sheetCount = paddedPages / 4
  const sheets: YearbookDuplexImpositionSheet[] = []

  const pageOrNull = (p: number): number | null => (p <= safeTotal ? p : null)

  for (let i = 0; i < sheetCount; i += 1) {
    const frontLeft = paddedPages - i * 2
    const frontRight = 1 + i * 2
    const backLeft = 2 + i * 2
    const backRight = paddedPages - 1 - i * 2

    sheets.push({
      sheetNumber: i + 1,
      front: [pageOrNull(frontLeft), pageOrNull(frontRight)],
      back: [pageOrNull(backLeft), pageOrNull(backRight)],
    })
  }

  return {
    totalPages: safeTotal,
    paddedPages,
    blankPagesAdded,
    sheetCount,
    sheets,
  }
}

export interface YearbookPrintResourceBudget {
  totalPages: number
  duplexSheetCount: number
  inlinePhotoCount: number
  estimatedInkMl: number
  estimatedDurationMinutes: number
  recommendedDuplexMode: 'long-edge' | 'short-edge'
}

export function estimateYearbookPrintResourceBudget(
  records: readonly YearbookRecord[],
  rawConfig?: Partial<YearbookPrintConfig>,
): YearbookPrintResourceBudget {
  const cfg = normalizeYearbookPrintConfig(rawConfig)
  const est = estimateYearbookPrintPagination(records, cfg)
  const totalPages = Math.max(0, est.estimatedPages)
  const duplexSheetCount = Math.ceil(totalPages / 2)

  let inlinePhotoCount = 0
  for (const rec of records) {
    for (const photo of rec.photos ?? []) {
      if (isInlineYearbookPhoto(photo.dataUrl)) inlinePhotoCount += 1
    }
  }

  const inkPerPageMl =
    cfg.colorMode === 'ink-saving' ? 0.12 : cfg.colorMode === 'high-contrast' ? 0.22 : 0.28
  const photoInkMl = cfg.photoLayout === 'text-only' ? 0 : inlinePhotoCount * (cfg.photoLayout === 'single-large' ? 0.45 : 0.28)
  const estimatedInkMl = Number((totalPages * inkPerPageMl + photoInkMl).toFixed(2))
  const estimatedDurationMinutes = Number((duplexSheetCount * 0.35 + inlinePhotoCount * 0.08).toFixed(1))
  const recommendedDuplexMode = cfg.orientation === 'landscape' ? 'short-edge' : 'long-edge'

  return {
    totalPages,
    duplexSheetCount,
    inlinePhotoCount,
    estimatedInkMl,
    estimatedDurationMinutes,
    recommendedDuplexMode,
  }
}
