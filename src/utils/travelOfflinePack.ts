export interface TravelOfflineTrip {
  title: string
  destination: string
  start_date: string
  end_date: string
  note?: string
  itinerary: { id?: string; date: string; content: string }[]
  checklist: { id: string; content: string; done: boolean }[]
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface TravelOfflinePackInput {
  trip: TravelOfflineTrip
  exportedAt?: string
}

export function buildTravelOfflineHtml(input: TravelOfflinePackInput): string {
  const { trip } = input
  const exportedAt = input.exportedAt ?? new Date().toISOString().slice(0, 10)
  const itinerary = [...trip.itinerary].sort((a, b) => a.date.localeCompare(b.date))
  const checklist = trip.checklist

  const daysHtml = itinerary.map((day, idx) => `
<section class="day">
  <h2>第 ${idx + 1} 天 · ${escapeHtml(day.date)}</h2>
  ${day.content ? `<p class="note">${escapeHtml(day.content)}</p>` : ''}
</section>`).join('\n')

  const checklistHtml = checklist.length
    ? `<section class="day">
  <h2>行前清单（${checklist.filter((c) => c.done).length}/${checklist.length}）</h2>
  <ul class="checklist">
    ${checklist.map((c) => `<li class="${c.done ? 'done' : ''}">${c.done ? '✓ ' : '○ '}${escapeHtml(c.content)}</li>`).join('\n    ')}
  </ul>
</section>`
    : ''

  const dateRange = [trip.start_date, trip.end_date].filter(Boolean).join(' ~ ') || '待定日期'
  const note = trip.note ? `<p class="summary">${escapeHtml(trip.note)}</p>` : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(trip.title)} · 旅行离线包</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0b1020; color: #e2e8f0; line-height: 1.6; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px 56px; }
  header { padding: 24px; border-radius: 16px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); margin-bottom: 24px; }
  h1 { margin: 0 0 8px; font-size: 26px; color: #fff; }
  .sub { font-size: 13px; color: #94a3b8; }
  .summary { margin: 12px 0 0; color: #cbd5e1; white-space: pre-wrap; }
  .day { margin-bottom: 24px; padding: 16px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
  .day h2 { font-size: 16px; color: #a5b4fc; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px; margin: 0 0 12px; }
  .spots { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .chip { font-size: 12px; padding: 3px 10px; border-radius: 999px; background: rgba(129,140,248,0.16); color: #c7d2fe; }
  .note { margin: 8px 0 0; font-size: 13px; color: #cbd5e1; white-space: pre-wrap; }
  .checklist { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; font-size: 13.5px; }
  .checklist li.done { color: #6ee7b7; text-decoration: line-through; opacity: 0.8; }
  footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; }
  @media print { body { background: #fff; color: #0f172a; } header, .day { border-color: #cbd5e1; background: #fff; } h1, .day h2 { color: #0f172a; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>${escapeHtml(trip.title)}</h1>
    <div class="sub">${escapeHtml(trip.destination || '目的地待定')} · ${escapeHtml(dateRange)} · 共 ${itinerary.length} 天行程</div>
    ${note}
  </header>
  ${daysHtml || '<p class="sub">暂无每日行程安排。</p>'}
  ${checklistHtml}
  <footer>离线导出于 ${escapeHtml(exportedAt)} · Tangwz &amp; Lixq</footer>
</main>
</body>
</html>`
}

export function downloadTravelOfflinePack(input: TravelOfflinePackInput): void {
  const html = buildTravelOfflineHtml(input)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const safeTitle = (input.trip.title || 'trip').replace(/[\\/:*?"<>|]/g, '-')
  a.href = url
  a.download = `${safeTitle}-offline.html`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
