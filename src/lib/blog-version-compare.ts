export const VERSION_MAX_UNITS = 16_000
export const VERSION_MAX_LINES = 200

interface VersionLine {
  number: number
  text: string
}

export interface VersionRow {
  old: VersionLine | null
  current: VersionLine | null
  unchanged: boolean
}

export interface VersionComparison {
  rows: VersionRow[]
  oldTruncated: boolean
  currentTruncated: boolean
  added: number
  removed: number
}

// Bound raw text before normalizing/scanning it. Do not split a surrogate pair or CRLF.
export function boundVersionInput(text: string): string {
  if (text.length <= VERSION_MAX_UNITS) return text
  let end = VERSION_MAX_UNITS
  const before = text.charCodeAt(end - 1)
  const after = text.charCodeAt(end)
  if ((before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff) || (before === 13 && after === 10)) end--
  return text.slice(0, end)
}

function readLines(raw: string) {
  const text = boundVersionInput(raw).replace(/\r\n?/g, '\n')
  // Retain empty lines, including the empty final line after a trailing newline.
  const lines = text === '' ? [] : text.split('\n', VERSION_MAX_LINES + 1)
  const truncated = raw.length > VERSION_MAX_UNITS || lines.length > VERSION_MAX_LINES
  if (lines.length > VERSION_MAX_LINES) lines.pop()
  return { lines, truncated }
}

export function compareMarkdownVersions(oldMarkdown: string, currentMarkdown: string): VersionComparison {
  const old = readLines(oldMarkdown)
  const current = readLines(currentMarkdown)
  const m = old.lines.length, n = current.lines.length
  // Intern lines once, then compare numeric IDs. LCS is capped at 40,000 cells
  // regardless of raw document size, and traceback emits at most 400 rows.
  const ids = new Map<string, number>()
  function lineIds(lines: string[]): number[] {
    return lines.map(line => {
      let id = ids.get(line)
      if (id === undefined) { id = ids.size; ids.set(line, id) }
      return id
    })
  }
  const a = lineIds(old.lines), b = lineIds(current.lines)
  const stride = n + 1
  const lcs = new Uint16Array((m + 1) * stride)
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      const k = i * stride + j
      lcs[k] = a[i] === b[j] ? 1 + lcs[k + stride + 1] : Math.max(lcs[k + stride], lcs[k + 1])
    }
  }

  const rows: VersionRow[] = []
  const at = (lines: string[], i: number) => ({ number: i + 1, text: lines[i] })
  let i = 0, j = 0, added = 0, removed = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      rows.push({ old: at(old.lines, i++), current: at(current.lines, j++), unchanged: true })
    } else if (i < m && (j === n || lcs[(i + 1) * stride + j] >= lcs[i * stride + j + 1])) {
      // Prefer a removal when repeated lines allow multiple equally short diffs.
      rows.push({ old: at(old.lines, i++), current: null, unchanged: false })
      removed++
    } else {
      rows.push({ old: null, current: at(current.lines, j++), unchanged: false })
      added++
    }
  }
  return { rows, oldTruncated: old.truncated, currentTruncated: current.truncated, added, removed }
}

// Side-by-side display only: zip removals and additions within each change block.
// Paired lines are not claimed to have any textual or semantic correspondence.
export function splitVersionRows(rows: readonly VersionRow[]): VersionRow[] {
  const result: VersionRow[] = []
  let removed: VersionLine[] = [], added: VersionLine[] = []
  function flush() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      result.push({ old: removed[i] ?? null, current: added[i] ?? null, unchanged: false })
    }
    removed = []
    added = []
  }
  for (const row of rows) {
    if (row.unchanged) { flush(); result.push(row) }
    else {
      if (row.old) removed.push(row.old)
      if (row.current) added.push(row.current)
    }
  }
  flush()
  return result
}
