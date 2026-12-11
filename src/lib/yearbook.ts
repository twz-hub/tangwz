export type YearbookSource = 'diary' | 'daily' | 'album' | 'moment'

export interface YearbookPhoto { dataUrl: string; caption: string }
export interface YearbookRecord {
  key: string
  source: YearbookSource
  title: string
  date: string
  author: string
  content: string
  photos: YearbookPhoto[]
}

export interface YearbookOptions {
  year: number
  title: string
  names: readonly string[]
  records: YearbookRecord[]
}

export const YEARBOOK_SELECTION_LIMIT = 20
export const yearbookSourceLabels: Record<YearbookSource, string> = {
  diary: '我们的日记', daily: '日常碎片', album: '照片夹', moment: '我们的动态',
}

export function isInlineYearbookPhoto(value: string): boolean {
  if (value.length > 400_000) return false
  const match = /^data:image\/(jpeg|png|webp|gif|avif);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2]!.length % 4 !== 0) return false
  let decoded: string
  try { decoded = atob(match[2]!) } catch { return false }
  if (match[1] === 'jpeg') return decoded.startsWith('\xff\xd8\xff')
  if (match[1] === 'png') return decoded.startsWith('\x89PNG\r\n\x1a\n')
  if (match[1] === 'webp') return decoded.startsWith('RIFF') && decoded.slice(8, 12) === 'WEBP'
  if (match[1] === 'gif') return decoded.startsWith('GIF87a') || decoded.startsWith('GIF89a')
  return decoded.slice(4, 8) === 'ftyp' && /avif|avis/.test(decoded.slice(8, 64))
}

export function sortYearbookRecords(records: YearbookRecord[]): YearbookRecord[] {
  return [...records].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function buildYearbookHtml(options: YearbookOptions): string {
  const { year, title, names, records } = options
  if (!Number.isInteger(year) || year < 1900 || year > 2199) throw new Error('请选择有效年份')
  if (!records.length || records.length > YEARBOOK_SELECTION_LIMIT) throw new Error(`请选择 1 至 ${YEARBOOK_SELECTION_LIMIT} 条回忆`)
  if (records.some((record) => !isCalendarDate(record.date) || !record.date.startsWith(`${year}-`))) {
    throw new Error('回忆日期不属于选定年份')
  }
  const ordered = sortYearbookRecords(records)
  const articles = ordered.map((record, index) => {
    const inlinePhotos = record.photos.filter((photo) => isInlineYearbookPhoto(photo.dataUrl))
    const omitted = record.photos.length - inlinePhotos.length
    const photos = inlinePhotos.map((photo) => `<figure><img src="${escapeHtml(photo.dataUrl)}" alt="${escapeHtml(photo.caption || '这一刻')}" />${photo.caption ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ''}</figure>`).join('\n')
    return `<article id="memory-${index + 1}" class="memory">
<p class="memory-meta"><time>${escapeHtml(record.date)}</time><span>${escapeHtml(yearbookSourceLabels[record.source] ?? '')}</span><span>${escapeHtml(record.author)}</span></p>
<h2>${escapeHtml(record.title)}</h2>
${record.content ? `<p class="memory-content">${escapeHtml(record.content)}</p>` : ''}
${photos ? `<div class="photos">${photos}</div>` : ''}
${omitted ? `<p class="omitted">${omitted} 张远程或不可嵌入的照片未纳入离线册。</p>` : ''}
</article>`
  }).join('\n')
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
<title>${escapeHtml(title || `${year} 年度回忆册`)}</title>
<style>
*{box-sizing:border-box}html{color:#273d35;background:#eef1ef;font:16px/1.9 Georgia,'Songti SC',SimSun,serif;letter-spacing:0}body{max-width:860px;margin:0 auto;padding:42px 50px;background:#fff}h1,h2,p{margin-top:0}h1{font-size:34px;font-weight:400;line-height:1.5;overflow-wrap:anywhere}h2{font-size:23px;font-weight:400;line-height:1.65;overflow-wrap:anywhere}.cover{padding:55px 0 45px;border-bottom:2px solid #467d70}.year{font-size:15px;color:#66766f}.names{color:#536f65;font-size:17px;overflow-wrap:anywhere}.count{font-size:12px;color:#5b705f}.memory{padding:35px 0;border-bottom:1px solid #d6ded9}.memory-meta{display:flex;flex-wrap:wrap;gap:7px 16px;color:#536e57;font-size:12px}.memory-content{white-space:pre-wrap;overflow-wrap:anywhere}.photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 18px;margin-top:24px}figure{margin:0;break-inside:avoid}img{display:block;width:100%;height:auto;max-height:460px;object-fit:contain}figcaption{margin-top:8px;color:#617268;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}.omitted,.footer{font:12px/1.7 system-ui,sans-serif;color:#6d7873}.footer{padding-top:25px}.memory:last-of-type{border-bottom:0}@media(max-width:600px){body{padding:22px}h1{font-size:28px}.cover{padding:25px 0}.photos{grid-template-columns:minmax(0,1fr)}}@media print{@page{size:A4;margin:18mm}html,body{background:#fff}body{max-width:none;padding:0}.cover{break-after:page;min-height:150mm;display:flex;flex-direction:column;justify-content:center}.memory{padding:15px 0 25px}h2,.memory-meta{break-after:avoid}.memory-content{orphans:3;widows:3}.photos{grid-template-columns:repeat(2,minmax(0,1fr))}img{max-height:120mm}.footer{margin-top:15mm}}
</style></head><body>
<header class="cover"><p class="year">${year}</p><h1>${escapeHtml(title || `${year} 年度回忆册`)}</h1><p class="names">${names.map(escapeHtml).join(' &amp; ')}</p><p class="count">${ordered.length} 段一起走过的时光</p></header>
${articles}
<footer class="footer">私密回忆册 · 仅包含手动选中的记录与可离线保存的照片</footer>
</body></html>`
}
