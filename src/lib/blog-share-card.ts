import { canonicalUrl, publicAuthorUrl, SITE_ORIGIN, type PageMetadata } from './site-metadata.ts'

export const SHARE_CARD_WIDTH = 1200
export const SHARE_CARD_HEIGHT = 630
export interface BlogShareCardData {
  title: string
  description: string
  author: string
  date: string
  url: string
}

/** Public metadata only: no body, images, auth, user input, remote fonts or requests. */
export function blogShareCardData(meta: PageMetadata): BlogShareCardData | null {
  const url = canonicalUrl(meta.path)
  if (meta.noindex || meta.status !== 200 || meta.type !== 'article' || !meta.publishedArticle
    || !meta.articleTitle || !new URL(url).pathname.startsWith('/blog/')) return null
  const authorUrl = publicAuthorUrl(meta.author)
  return {
    title: meta.articleTitle,
    description: meta.description,
    author: authorUrl === `${SITE_ORIGIN}/tangwz` ? 'Tangwz' : authorUrl === `${SITE_ORIGIN}/lixq` ? 'Lixq' : meta.author ?? '',
    date: meta.datePublished?.slice(0, 10) ?? '',
    url,
  }
}

/** Wrap by code point (including CJK); ellipsis is visible, never silent clipping. */
export function shareCardLines(text: string, measure: (value: string) => number, width: number, maxLines: number): string[] {
  const points = Array.from(text.replace(/\s+/gu, ' ').trim())
  const lines: string[] = []
  let line = ''
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!
    if (line && measure(line + point) > width) {
      lines.push(line.trimEnd())
      line = ''
      if (lines.length === maxLines) {
        let last = lines.pop()!
        while (last && measure(last + '…') > width) last = Array.from(last).slice(0, -1).join('')
        lines.push(last.trimEnd() + '…')
        return lines
      }
    }
    // A separator at a wrap boundary must not consume the next line's width.
    if (line || point !== ' ') line += point
  }
  if (line.trim()) lines.push(line.trim())
  return lines
}

/** Fixed-size, text-only local drawing. No drawImage/toDataURL/network access. */
export function drawBlogShareCard(canvas: HTMLCanvasElement, data: BlogShareCardData): void {
  canvas.width = SHARE_CARD_WIDTH
  canvas.height = SHARE_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.fillStyle = '#111827'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#6366f1'
  ctx.fillRect(0, 0, 12, canvas.height)
  const text = (value: string, size: number, color: string, y: number, count: number, lineHeight: number, weight = 400) => {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`
    ctx.fillStyle = color
    shareCardLines(value, line => ctx.measureText(line).width, 1056, count)
      .forEach((line, index) => ctx.fillText(line, 72, y + index * lineHeight))
  }
  text('Tangwz & Lixq · Blog', 25, '#c7d2fe', 66, 1, 32, 600)
  text(data.title, 52, '#ffffff', 147, 3, 66, 700)
  text(data.description, 26, '#cbd5e1', 365, 3, 36)
  text([data.author, data.date].filter(Boolean).join(' · '), 23, '#c7d2fe', 506, 1, 30)
  text(data.url, 20, '#cbd5e1', 556, 2, 27)
}

export function blogShareCardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob?.size && blob.type === 'image/png' ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png')
  })
}
