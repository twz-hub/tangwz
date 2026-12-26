export interface YearbookPosterStats {
  diary: number
  daily: number
  album: number
  moment: number
  totalEntries: number
  totalPhotos: number
  activeMonths: number
}

export interface YearbookPosterHighlight {
  title: string
  date: string
  excerpt?: string
}

export type YearbookPosterTheme = 'midnight' | 'aurora' | 'warm-paper'

export interface YearbookPosterThemeConfig {
  key: YearbookPosterTheme
  label: string
  bgStops: [string, string, string]
  glowColors: [string, string, string]
  cardFill: string
  cardStroke: string
  textStrong: string
  textSub: string
  accentText: string
  accentFill: string
  accentStroke: string
  barColor: string
}

export const POSTER_THEMES: Record<YearbookPosterTheme, YearbookPosterThemeConfig> = {
  midnight: {
    key: 'midnight',
    label: '深夜星空',
    bgStops: ['#090d16', '#111827', '#1a1635'],
    glowColors: ['rgba(99, 102, 241, 0.28)', 'rgba(236, 72, 153, 0.22)', 'rgba(113, 185, 168, 0.18)'],
    cardFill: 'rgba(255, 255, 255, 0.055)',
    cardStroke: 'rgba(255, 255, 255, 0.16)',
    textStrong: '#f8fafc',
    textSub: 'rgba(203, 213, 225, 0.78)',
    accentText: '#c7f3e3',
    accentFill: 'rgba(113, 185, 168, 0.18)',
    accentStroke: 'rgba(113, 185, 168, 0.45)',
    barColor: '#818cf8',
  },
  aurora: {
    key: 'aurora',
    label: '极光青翠',
    bgStops: ['#051518', '#0b292e', '#112233'],
    glowColors: ['rgba(45, 212, 191, 0.26)', 'rgba(56, 189, 248, 0.22)', 'rgba(167, 139, 250, 0.18)'],
    cardFill: 'rgba(255, 255, 255, 0.06)',
    cardStroke: 'rgba(153, 246, 228, 0.22)',
    textStrong: '#f0fdfa',
    textSub: 'rgba(204, 251, 241, 0.8)',
    accentText: '#99f6e4',
    accentFill: 'rgba(20, 184, 166, 0.2)',
    accentStroke: 'rgba(45, 212, 191, 0.45)',
    barColor: '#2dd4bf',
  },
  'warm-paper': {
    key: 'warm-paper',
    label: '暖暮典藏',
    bgStops: ['#1c1412', '#2b1d19', '#231829'],
    glowColors: ['rgba(251, 146, 60, 0.24)', 'rgba(244, 114, 182, 0.22)', 'rgba(250, 204, 21, 0.15)'],
    cardFill: 'rgba(255, 247, 237, 0.06)',
    cardStroke: 'rgba(254, 215, 170, 0.22)',
    textStrong: '#fff7ed',
    textSub: 'rgba(254, 215, 170, 0.82)',
    accentText: '#fed7aa',
    accentFill: 'rgba(249, 115, 22, 0.18)',
    accentStroke: 'rgba(251, 146, 60, 0.45)',
    barColor: '#fb923c',
  },
}

export interface YearbookPosterData {
  year: number
  title: string
  names: [string, string]
  daysTogether?: number | null
  stats: YearbookPosterStats
  highlight?: YearbookPosterHighlight | null
  quote?: string
  theme?: YearbookPosterTheme
  monthlyCounts?: number[]
  topTags?: Array<{ tag: string; count: number }>
  customFooter?: string
}

export function computeMonthlyDistribution(dates: string[], targetYear?: number): number[] {
  const counts = Array.from({ length: 12 }, () => 0)
  const prefix = targetYear ? `${targetYear}-` : ''
  for (const d of dates) {
    if (prefix && !d.startsWith(prefix)) continue
    const match = /^\d{4}-(\d{2})/.exec(d.trim())
    if (!match) continue
    const m = Number(match[1])
    if (m >= 1 && m <= 12) {
      counts[m - 1] = (counts[m - 1] ?? 0) + 1
    }
  }
  return counts
}

export function buildYearbookPosterSummary(data: YearbookPosterData): {
  themeConfig: YearbookPosterThemeConfig
  peakMonth: { month: number; count: number } | null
  normalizedMonths: number[]
  topTagLabels: string[]
} {
  const themeConfig = POSTER_THEMES[data.theme ?? 'midnight'] ?? POSTER_THEMES.midnight
  const normalizedMonths = Array.from({ length: 12 }, (_, i) => Math.max(0, Number(data.monthlyCounts?.[i] ?? 0)))
  let peakMonth: { month: number; count: number } | null = null
  normalizedMonths.forEach((count, idx) => {
    if (count > 0 && (!peakMonth || count > peakMonth.count)) {
      peakMonth = { month: idx + 1, count }
    }
  })
  const topTagLabels = (data.topTags ?? [])
    .slice(0, 4)
    .map((item) => `#${item.tag}(${item.count})`)
  return { themeConfig, peakMonth, normalizedMonths, topTagLabels }
}

export function computeDaysTogether(anniversary?: string, now = new Date()): number | null {
  if (!anniversary) return null
  const match = /^\d{4}-\d{2}-\d{2}/.exec(anniversary.trim())
  if (!match) return null
  const start = new Date(`${match[0]}T00:00:00Z`)
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== match[0]) return null
  const today = new Date(0)
  today.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = (today.getTime() - start.getTime()) / 86_400_000 + 1
  return diff > 0 ? diff : null
}

export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number,
  maxLines = 3,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const lines: string[] = []
  let current = ''
  for (const ch of clean) {
    const next = current + ch
    if (measureWidth(next) > maxWidth && current) {
      lines.push(current)
      current = ch
      if (lines.length >= maxLines) break
    } else {
      current = next
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current)
  } else if (lines.length === maxLines && current) {
    let last = lines[maxLines - 1]!
    while (last.length > 1 && measureWidth(`${last}…`) > maxWidth) {
      last = last.slice(0, -1)
    }
    lines[maxLines - 1] = `${last}…`
  }
  return lines
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function renderYearbookPoster(data: YearbookPosterData): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas export is only available in a browser environment.')
  }

  const width = 900
  const height = 1200
  const dpr = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * dpr
  canvas.height = height * dpr

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法初始化画布上下文')
  }

  // Wait briefly for web fonts if available, but never block or fail if unavailable
  if (typeof document.fonts?.ready !== 'undefined') {
    await Promise.race([
      document.fonts.ready.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 400)),
    ])
  }

  ctx.scale(dpr, dpr)

  const { themeConfig, normalizedMonths, topTagLabels } = buildYearbookPosterSummary(data)

  // 1. Theme gradient background
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, themeConfig.bgStops[0])
  bg.addColorStop(0.5, themeConfig.bgStops[1])
  bg.addColorStop(1, themeConfig.bgStops[2])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Ambient glow blobs
  const drawGlow = (cx: number, cy: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  }
  drawGlow(180, 180, 340, themeConfig.glowColors[0])
  drawGlow(740, 320, 320, themeConfig.glowColors[1])
  drawGlow(450, 960, 380, themeConfig.glowColors[2])

  // 2. Main glass card
  const pad = 56
  const cardW = width - pad * 2
  const cardH = height - pad * 2
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 28)
  ctx.fillStyle = themeConfig.cardFill
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = themeConfig.cardStroke
  ctx.stroke()

  const sansFont = '"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif'
  const serifFont = 'Georgia, "Songti SC", SimSun, serif'

  // 3. Year badge
  const badgeText = `${data.year} YEARBOOK · ${themeConfig.label}`
  ctx.font = `600 16px ${sansFont}`
  const badgeW = ctx.measureText(badgeText).width + 36
  const badgeX = (width - badgeW) / 2
  const badgeY = pad + 56
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, 36, 18)
  ctx.fillStyle = themeConfig.accentFill
  ctx.fill()
  ctx.strokeStyle = themeConfig.accentStroke
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = themeConfig.accentText
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeText, width / 2, badgeY + 18)

  // 4. Title
  ctx.fillStyle = themeConfig.textStrong
  ctx.font = `600 44px ${serifFont}`
  const titleLines = wrapTextLines(
    data.title || `${data.year} 年度回忆册`,
    cardW - 100,
    (s) => ctx.measureText(s).width,
    2,
  )
  let cursorY = badgeY + 86
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, cursorY)
    cursorY += 56
  }

  // 5. Couple names & days together
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)'
  ctx.font = `500 22px ${sansFont}`
  ctx.fillText(`${data.names[0]}  &  ${data.names[1]}`, width / 2, cursorY + 14)
  cursorY += 52

  if (data.daysTogether && data.daysTogether > 0) {
    const daysText = `在一起第 ${data.daysTogether} 天`
    ctx.font = `500 16px ${sansFont}`
    const pillW = ctx.measureText(daysText).width + 32
    drawRoundedRect(ctx, (width - pillW) / 2, cursorY, pillW, 34, 17)
    ctx.fillStyle = 'rgba(236, 72, 153, 0.16)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(236, 72, 153, 0.38)'
    ctx.stroke()
    ctx.fillStyle = '#fbcfe8'
    ctx.fillText(daysText, width / 2, cursorY + 17)
    cursorY += 62
  } else {
    cursorY += 20
  }

  // Divider
  ctx.beginPath()
  ctx.moveTo(pad + 60, cursorY)
  ctx.lineTo(width - pad - 60, cursorY)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 1
  ctx.stroke()
  cursorY += 42

  // 6. Stats Grid (2x2)
  const statItems = [
    { label: '日记本', value: data.stats.diary },
    { label: '日常碎碎念', value: data.stats.daily },
    { label: '相册故事', value: data.stats.album },
    { label: '情侣动态', value: data.stats.moment },
  ]
  const gridGap = 20
  const innerPad = pad + 52
  const boxW = (width - innerPad * 2 - gridGap) / 2
  const boxH = 124

  statItems.forEach((item, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const bx = innerPad + col * (boxW + gridGap)
    const by = cursorY + row * (boxH + gridGap)

    drawRoundedRect(ctx, bx, by, boxW, boxH, 18)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(203, 213, 225, 0.78)'
    ctx.font = `400 17px ${sansFont}`
    ctx.fillText(item.label, bx + 26, by + 38)

    ctx.fillStyle = '#f8fafc'
    ctx.font = `600 40px ${sansFont}`
    ctx.fillText(String(item.value), bx + 26, by + 84)
  })

  cursorY += boxH * 2 + gridGap + 34

  // Summary line
  ctx.textAlign = 'center'
  ctx.fillStyle = '#cbd5e1'
  ctx.font = `400 18px ${sansFont}`
  ctx.fillText(
    `共 ${data.stats.totalEntries} 条回忆  ·  ${data.stats.totalPhotos} 张照片  ·  ${data.stats.activeMonths} 个活跃月份`,
    width / 2,
    cursorY,
  )
  cursorY += 48

  // 7. Highlight / Quote card
  const highlightTitle = data.highlight?.title || ''
  const highlightBody = data.highlight?.excerpt || data.quote || ''
  if (highlightTitle || highlightBody) {
    const hBoxH = 190
    drawRoundedRect(ctx, innerPad, cursorY, width - innerPad * 2, hBoxH, 20)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#94a3b8'
    ctx.font = `500 14px ${sansFont}`
    ctx.fillText(
      data.highlight ? `年度精选 · ${data.highlight.date}` : '年度寄语',
      innerPad + 28,
      cursorY + 34,
    )

    let textY = cursorY + 70
    if (highlightTitle) {
      ctx.fillStyle = '#f1f5f9'
      ctx.font = `600 22px ${sansFont}`
      const tLines = wrapTextLines(highlightTitle, width - innerPad * 2 - 56, (s) => ctx.measureText(s).width, 1)
      ctx.fillText(tLines[0] ?? '', innerPad + 28, textY)
      textY += 36
    }
    if (highlightBody) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)'
      ctx.font = `400 17px ${sansFont}`
      const bLines = wrapTextLines(highlightBody, width - innerPad * 2 - 56, (s) => ctx.measureText(s).width, 2)
      for (const line of bLines) {
        ctx.fillText(line, innerPad + 28, textY)
        textY += 28
      }
    }
  }

  // 8. Monthly mini bar chart & top tags
  const maxMonthCount = Math.max(1, ...normalizedMonths)
  if (normalizedMonths.some((c) => c > 0)) {
    const chartTop = cursorY + 206
    const chartW = width - innerPad * 2
    const barGap = 10
    const barW = (chartW - barGap * 11) / 12
    const maxBarH = 38
    normalizedMonths.forEach((count, mIdx) => {
      const bx = innerPad + mIdx * (barW + barGap)
      const bh = count > 0 ? Math.max(6, Math.round((count / maxMonthCount) * maxBarH)) : 3
      const by = chartTop + maxBarH - bh
      drawRoundedRect(ctx, bx, by, barW, bh, 3)
      ctx.fillStyle = count > 0 ? themeConfig.barColor : 'rgba(255, 255, 255, 0.12)'
      ctx.fill()
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)'
      ctx.font = `400 11px ${sansFont}`
      ctx.fillText(`${mIdx + 1}月`, bx + barW / 2, chartTop + maxBarH + 14)
    })
  }
  if (topTagLabels.length > 0) {
    ctx.textAlign = 'center'
    ctx.fillStyle = themeConfig.accentText
    ctx.font = `500 13px ${sansFont}`
    ctx.fillText(`年度热词：${topTagLabels.join('  ·  ')}`, width / 2, height - pad - 64)
  }

  // 9. Footer
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(148, 163, 184, 0.78)'
  ctx.font = `400 15px ${sansFont}`
  ctx.fillText(data.customFooter?.trim() || 'tangwz.cn · 年度回忆海报', width / 2, height - pad - 36)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('生成 PNG 图片失败'))
    }, 'image/png')
  })
}

export async function downloadYearbookPoster(
  data: YearbookPosterData,
  filename = `tangwz-yearbook-${data.year}.png`,
): Promise<void> {
  const blob = await renderYearbookPoster(data)
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
