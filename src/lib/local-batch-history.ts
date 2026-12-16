/** Import-draft decisions only. Callers project out names, filters and content.
 * Instances belong to one component: no storage, clocks, timers or global state. */
export const localBatchHistoryLimit = 6
export type LocalBatchAction = 'skip' | 'copy' | 'replace' | 'select-all' | 'select-conflicts' | 'clear-selection'
export interface LocalBatchEntry {
  id: number
  action: LocalBatchAction
  selected: number
  changed: number
  blocked: number
  transitions: Array<{ from: LocalBatchAction | '原状态'; to: LocalBatchAction; count: number }>
  state: 'active' | 'undone' | 'invalid'
  before: string
  after: string
}
export interface LocalBatchHistory { next: number; entries: readonly LocalBatchEntry[] }
export const localBatchActions: readonly LocalBatchAction[] = ['skip', 'copy', 'replace', 'select-all', 'select-conflicts', 'clear-selection']
export interface LocalBatchHistoryFilter {
  query: string
  action: 'all' | LocalBatchAction
  state: 'all' | LocalBatchEntry['state']
  blocked: 'all' | 'blocked' | 'unblocked'
}
export function emptyLocalBatchFilter(): LocalBatchHistoryFilter {
  return { query: '', action: 'all', state: 'all', blocked: 'all' }
}
function copyLocalBatchFilter(filter: LocalBatchHistoryFilter): LocalBatchHistoryFilter | null {
  if (!filter || typeof filter.query !== 'string' || filter.query.length > 80 ||
    !['all', ...localBatchActions].includes(filter.action) || !['all', 'active', 'undone', 'invalid'].includes(filter.state) ||
    !['all', 'blocked', 'unblocked'].includes(filter.blocked) || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(filter.query)) return null
  return { query: filter.query, action: filter.action, state: filter.state, blocked: filter.blocked }
}
export const localBatchFilterPresetLimit = 3
export interface LocalBatchHistoryDetailFilter {
  minChanged: number
  minBlocked: number
  from: 'all' | '原状态' | LocalBatchAction
  to: 'all' | LocalBatchAction
}
export function emptyLocalBatchDetailFilter(): LocalBatchHistoryDetailFilter {
  return { minChanged: 0, minBlocked: 0, from: 'all', to: 'all' }
}
export function copyLocalBatchDetailFilter(filter: LocalBatchHistoryDetailFilter): LocalBatchHistoryDetailFilter | null {
  return !!filter && Object.keys(filter).length === 4 &&
    Object.keys(filter).every(key => ['minChanged', 'minBlocked', 'from', 'to'].includes(key)) &&
    [filter.minChanged, filter.minBlocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) &&
    ['all', '原状态', ...localBatchActions].includes(filter.from) && ['all', ...localBatchActions].includes(filter.to)
    ? { minChanged: filter.minChanged, minBlocked: filter.minBlocked, from: filter.from, to: filter.to } : null
}
export interface LocalBatchFilterPreset { name: string; filter: LocalBatchHistoryFilter; details?: LocalBatchHistoryDetailFilter }
function copyLocalBatchFilterPreset(preset: LocalBatchFilterPreset): LocalBatchFilterPreset | null {
  const filter = copyLocalBatchFilter(preset?.filter)
  const details = copyLocalBatchDetailFilter(preset?.details ?? emptyLocalBatchDetailFilter())
  return typeof preset?.name === 'string' && filter && details
    ? { name: preset.name, filter, details } : null
}
/** Explicit panel-memory copies only; never overwrite a duplicate or evict another preset.
 * These are history presentation filters, never article search/view schemes. */
export function saveLocalBatchFilterPreset(presets: readonly LocalBatchFilterPreset[], name: string,
  filter: LocalBatchHistoryFilter, details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): LocalBatchFilterPreset[] | null {
  if (!Array.isArray(presets) || typeof name !== 'string') return null
  const label = name.trim().normalize('NFKC')
  const copy = copyLocalBatchFilter(filter)
  const detailCopy = copyLocalBatchDetailFilter(details)
  if (!label || [...label].length > 24 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(label) || !copy || !detailCopy ||
    presets.length >= localBatchFilterPresetLimit || presets.some(row => typeof row?.name === 'string' && row.name.normalize('NFKC').toLowerCase() === label.toLowerCase())) return null
  const existing = presets.map(copyLocalBatchFilterPreset)
  if (existing.some(row => !row) || presets.some((row, index) => row.details === undefined && existing[index]?.details &&
    Object.keys(row).some(key => !['name', 'filter', 'details'].includes(key)))) return null
  return [...existing as LocalBatchFilterPreset[], { name: label, filter: copy, details: detailCopy }]
}
/** Updates preserve order and require the exact currently held target. Copies never
 * mutate the original list; duplicate names cannot replace another preset. */
export function updateLocalBatchFilterPreset(presets: readonly LocalBatchFilterPreset[], target: LocalBatchFilterPreset,
  name: string, filter: LocalBatchHistoryFilter, details?: LocalBatchHistoryDetailFilter): LocalBatchFilterPreset[] | null {
  if (!Array.isArray(presets)) return null
  const label = typeof name === 'string' ? name.trim().normalize('NFKC') : ''
  const copy = copyLocalBatchFilter(filter)
  const detailCopy = copyLocalBatchDetailFilter(details ?? target?.details ?? emptyLocalBatchDetailFilter())
  if (!presets.includes(target) || presets.length > localBatchFilterPresetLimit || !label || [...label].length > 24 ||
    /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(label) || !copy || !detailCopy ||
    presets.some(row => row !== target && row.name.normalize('NFKC').toLowerCase() === label.toLowerCase())) return null
  const existing = presets.map(row => row === target ? { name: label, filter: copy, details: detailCopy } : copyLocalBatchFilterPreset(row))
  return existing.some(row => !row) || presets.some((row, index) => row !== target && row.details === undefined && existing[index]?.details &&
    Object.keys(row).some(key => !['name', 'filter', 'details'].includes(key))) ? null : existing as LocalBatchFilterPreset[]
}

export const localBatchFilterShareLimit = 1024
/** v1 remains an exact four-field public format for compatibility. Query text is
 * readable to recipients; no name, import payload, reversible decision or identity is shared. */
export function encodeLocalBatchFilter(filter: LocalBatchHistoryFilter): string {
  const copy = copyLocalBatchFilter(filter)
  if (!copy) throw new Error('filter')
  return JSON.stringify({ format: 'tangwz-batch-history-filter', version: 1, filter: copy })
}
export function decodeLocalBatchFilter(raw: string): LocalBatchHistoryFilter {
  if (typeof raw !== 'string' || raw.length > localBatchFilterShareLimit) throw new Error('size')
  const value = JSON.parse(raw)
  if (!value || Array.isArray(value) || value.format !== 'tangwz-batch-history-filter' || value.version !== 1 ||
    Object.keys(value).length !== 3 || Object.keys(value).some(key => !['format', 'version', 'filter'].includes(key)) ||
    !value.filter || Array.isArray(value.filter) || Object.keys(value.filter).length !== 4 ||
    Object.keys(value.filter).some(key => !['query', 'action', 'state', 'blocked'].includes(key))) throw new Error('format')
  const copy = copyLocalBatchFilter(value.filter)
  if (!copy) throw new Error('filter')
  return copy
}
export interface LocalBatchFilterBundle {
  version: 1 | 2
  filter: LocalBatchHistoryFilter
  details: LocalBatchHistoryDetailFilter
}
const bundleFilterFields: readonly string[] = ['query', 'action', 'state', 'blocked', 'minChanged', 'minBlocked', 'from', 'to']
/** v2 flattens the four existing filter fields and four bounded detail fields inside
 * `filter`; this keeps the envelope shape stable while v1 decoding stays strict. */
export function encodeLocalBatchFilterBundle(filter: LocalBatchHistoryFilter,
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): string {
  const base = copyLocalBatchFilter(filter)
  const extra = copyLocalBatchDetailFilter(details)
  if (!base || !extra) throw new Error('filter')
  const raw = JSON.stringify({ format: 'tangwz-batch-history-filter', version: 2, filter: { ...base, ...extra } })
  if (raw.length > localBatchFilterShareLimit) throw new Error('size')
  return raw
}
export function decodeLocalBatchFilterBundle(raw: string): LocalBatchFilterBundle {
  if (typeof raw !== 'string' || raw.length > localBatchFilterShareLimit) throw new Error('size')
  const value = JSON.parse(raw)
  if (!value || Array.isArray(value) || value.format !== 'tangwz-batch-history-filter' ||
    Object.keys(value).length !== 3 || Object.keys(value).some(key => !['format', 'version', 'filter'].includes(key)) ||
    !value.filter || Array.isArray(value.filter)) throw new Error('format')
  if (value.version === 1) return { version: 1, filter: decodeLocalBatchFilter(raw), details: emptyLocalBatchDetailFilter() }
  if (value.version !== 2 || Object.keys(value.filter).length !== 8 ||
    Object.keys(value.filter).some(key => !bundleFilterFields.includes(key))) throw new Error('format')
  const { minChanged, minBlocked, from, to, ...base } = value.filter
  const filter = copyLocalBatchFilter(base)
  const details = copyLocalBatchDetailFilter({ minChanged, minBlocked, from, to })
  if (!filter || !details) throw new Error('filter')
  return { version: 2, filter, details }
}

export const localBatchHistoryExportLimit = 12_000
export interface LocalBatchHistoryExportPlan {
  payload: string
  format: 'json' | 'csv'
  retained: number
  displayed: number
  statistics: LocalBatchHistoryStatistics
  characters: number
  limit: number
}
/** Export the visible redacted decisions, never LocalBatchEntry itself. The caller
 * supplies a display filter, not an arbitrary selection of replayable snapshots. */
export function encodeLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  format: 'json' | 'csv', details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): string {
  if (!copyLocalBatchFilter(filter) || !copyLocalBatchDetailFilter(details) || !['json', 'csv'].includes(format) || !Array.isArray(history.entries) ||
    history.entries.length > localBatchHistoryLimit) throw new Error('history')
  const projection = projectLocalBatchHistory(history, filter, details)
  const entries = projection.entries.map(entry => {
    if (!Number.isSafeInteger(entry.id) || entry.id < 1 || !localBatchActions.includes(entry.action) ||
      !['active', 'undone', 'invalid'].includes(entry.state) ||
      ![entry.selected, entry.changed, entry.blocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) ||
      entry.changed + entry.blocked > entry.selected || !Array.isArray(entry.transitions) || entry.transitions.length > 18 ||
      entry.transitions.some(row => ![...localBatchActions, '原状态'].includes(row.from) || !localBatchActions.includes(row.to) ||
        !Number.isSafeInteger(row.count) || row.count < 1 || row.count > entry.changed) ||
      entry.transitions.reduce((sum, row) => sum + row.count, 0) > entry.changed) throw new Error('history')
    const { id, action, state, selected, changed, blocked } = entry
    return { id, action, state, selected, changed, blocked,
      transitions: entry.transitions.map(({ from, to, count }) => ({ from, to, count })) }
  })
  const raw = format === 'json' ? JSON.stringify({ format: 'tangwz-batch-decisions', version: 2,
    scope: 'visible', retained: projection.retained, displayed: projection.entries.length,
    statistics: projection.statistics, entries }) : [
    ['范围', '当前显示的批量决定'], ['保留批次数', projection.retained], ['当前显示批次数', projection.entries.length],
    ['导出批次数', projection.entries.length],
    ['活动批次', projection.statistics.active], ['已撤销批次', projection.statistics.undone], ['已失效批次', projection.statistics.invalid],
    ['重复覆盖项数合计（非唯一项目数）', projection.statistics.selected], ['重复改变项数合计（非唯一项目数）', projection.statistics.changed],
    ['重复阻止项数合计（非唯一项目数）', projection.statistics.blocked],
    ['批次序号', '动作', '状态', '覆盖项数', '改变项数', '阻止项数', '决定变化'],
    ...entries.map(entry => [entry.id, localBatchActionLabel(entry.action), localBatchStateLabel(entry.state),
      entry.selected, entry.changed, entry.blocked, localBatchSummary(entry)]),
  ].map(row => row.join(',')).join('\n') + '\n'
  // CSV cells contain only validated fixed enums/counts, never caller text.
  if (raw.length > localBatchHistoryExportLimit) throw new Error('size')
  return raw
}

export interface LocalBatchHistoryStatistics {
  retained: number
  displayed: number
  active: number
  undone: number
  invalid: number
  selected: number
  changed: number
  blocked: number
}
export interface LocalBatchHistoryProjection {
  retained: number
  entries: readonly LocalBatchEntry[]
  statistics: LocalBatchHistoryStatistics
}
function validLocalBatchEntry(entry: LocalBatchEntry): boolean {
  return !!entry && Number.isSafeInteger(entry.id) && entry.id > 0 && localBatchActions.includes(entry.action) &&
    ['active', 'undone', 'invalid'].includes(entry.state) &&
    [entry.selected, entry.changed, entry.blocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) &&
    entry.changed + entry.blocked <= entry.selected && Array.isArray(entry.transitions) && entry.transitions.length <= 18 &&
    entry.transitions.every(row => !!row && [...localBatchActions, '原状态'].includes(row.from) && localBatchActions.includes(row.to) &&
      Number.isSafeInteger(row.count) && row.count >= 1 && row.count <= entry.changed) &&
    entry.transitions.reduce((sum, row) => sum + row.count, 0) <= entry.changed
}
/** One redacted projection drives both display statistics and file exports. Item
 * counts are repeated per-action totals, not unique identities across batches. */
export function projectLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): LocalBatchHistoryProjection {
  const empty = { retained: 0, displayed: 0, active: 0, undone: 0, invalid: 0, selected: 0, changed: 0, blocked: 0 }
  if (!history || !Array.isArray(history.entries) || history.entries.length > localBatchHistoryLimit) return { retained: 0, entries: [], statistics: empty }
  const retained = history.entries.length
  if (!copyLocalBatchFilter(filter) || !copyLocalBatchDetailFilter(details) || !history.entries.every(validLocalBatchEntry))
    return { retained, entries: [], statistics: { ...empty, retained } }
  const query = filter.query.trim().normalize('NFKC').toLowerCase()
  const canonicalEntries = history.entries as readonly LocalBatchEntry[]
  const entries = canonicalEntries.slice(-localBatchHistoryLimit).filter(entry =>
    entry.changed >= details.minChanged && entry.blocked >= details.minBlocked &&
    ((details.from === 'all' && details.to === 'all') || entry.transitions.some(row =>
      (details.from === 'all' || row.from === details.from) && (details.to === 'all' || row.to === details.to))) &&
    (filter.action === 'all' || entry.action === filter.action) &&
    (filter.state === 'all' || entry.state === filter.state) &&
    (filter.blocked === 'all' || (filter.blocked === 'blocked' ? entry.blocked > 0 : entry.blocked === 0)) &&
    (!query || `第 ${entry.id} 次 ${localBatchActionLabel(entry.action)} 覆盖 ${entry.selected} 项 改变 ${entry.changed} 项 阻止 ${entry.blocked} 项 ${localBatchStateLabel(entry.state)} ${localBatchSummary(entry)}`
      .normalize('NFKC').toLowerCase().includes(query)))
  const statistics: LocalBatchHistoryStatistics = { retained, displayed: entries.length, active: 0, undone: 0, invalid: 0,
    selected: 0, changed: 0, blocked: 0 }
  for (const entry of entries) {
    statistics[entry.state]++
    statistics.selected += entry.selected
    statistics.changed += entry.changed
    statistics.blocked += entry.blocked
  }
  return { retained, entries, statistics }
}
/** One exact redacted projection supplies the preview and eventual download bytes. */
export function planLocalBatchHistoryExport(history: LocalBatchHistory, filter: LocalBatchHistoryFilter, format: 'json' | 'csv',
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): LocalBatchHistoryExportPlan {
  const projection = projectLocalBatchHistory(history, filter, details)
  const payload = encodeLocalBatchHistory(history, filter, format, details)
  return { payload, format, retained: projection.retained, displayed: projection.entries.length,
    statistics: projection.statistics, characters: payload.length, limit: localBatchHistoryExportLimit }
}
/** A count-only alternative to row-bearing exports and filter sharing. Query text,
 * preset names, ids, transitions and reversible decisions never enter the payload.
 * Invalid presentation filters retain the canonical retained count but display zero. */
export function encodeLocalBatchCountSummary(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): string {
  const { statistics } = projectLocalBatchHistory(history, filter, details)
  return JSON.stringify({ format: 'tangwz-batch-count-summary', version: 1, scope: 'displayed',
    counting: 'repeated-items-not-unique', statistics: { ...statistics } })
}

/** Presentation only: never searches reversible snapshots, names or filter payloads.
 * Filtering does not redefine the full active suffix used by rollback. */
export function filterLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): readonly LocalBatchEntry[] {
  return projectLocalBatchHistory(history, filter, details).entries
}
export interface LocalBatchRollback {
  history: LocalBatchHistory
  id: number
  before: string
  current: string
  steps: number
  changed: number
}
export const localBatchActionLabel = (action: LocalBatchAction) => action === 'skip' ? '跳过' : action === 'copy' ? '另存'
  : action === 'replace' ? '替换' : action === 'select-all' ? '选择全部' : action === 'select-conflicts' ? '只选冲突' : action === 'clear-selection' ? '清空选择' : '未识别动作'
export function localBatchSummary(entry: Pick<LocalBatchEntry, 'transitions'>): string {
  return entry.transitions.map(row => `${row.from === '原状态' ? row.from : localBatchActionLabel(row.from)} → ${localBatchActionLabel(row.to)} ${row.count} 项`).join('；')
}
export const localBatchStateLabel = (state: LocalBatchEntry['state']) => state === 'active' ? '可撤销草案' : state === 'undone' ? '已撤销' : '逐项编辑后已失效'
export function emptyLocalBatchHistory(): LocalBatchHistory { return { next: 1, entries: [] } }

/** No-op/blocked-only attempts do not evict a useful undo. */
export function recordLocalBatch(history: LocalBatchHistory, before: string, after: string,
  counts: Pick<LocalBatchEntry, 'action' | 'selected' | 'changed' | 'blocked' | 'transitions'>): LocalBatchHistory {
  const actions: string[] = ['skip', 'copy', 'replace', 'select-all', 'select-conflicts', 'clear-selection']
  if (before === after || !counts.changed) {
    if (before.length > 4096 || after.length > 4096 || !actions.includes(counts.action) ||
      ![counts.selected, counts.changed, counts.blocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) ||
      counts.changed + counts.blocked > counts.selected) throw new Error('invalid batch')
    return history
  }
  if (before.length > 4096 || after.length > 4096 || !actions.includes(counts.action) ||
    ![counts.selected, counts.changed, counts.blocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) ||
    counts.changed + counts.blocked > counts.selected || !Array.isArray(counts.transitions) || counts.transitions.length > 18 ||
    counts.transitions.some(row => ![...actions, '原状态'].includes(row.from) || !actions.includes(row.to) ||
      !Number.isSafeInteger(row.count) || row.count < 1 || row.count > counts.changed) ||
    counts.transitions.reduce((sum, row) => sum + row.count, 0) > counts.changed) throw new Error('invalid batch')
  const latest = [...history.entries].reverse().find(entry => entry.state === 'active')
  const base = latest && latest.after !== before ? invalidateLocalBatches(history) : history
  const transitions = [...counts.transitions.reduce((map, row) => {
    const key = `${row.from}→${row.to}`
    map.set(key, (map.get(key) ?? 0) + row.count)
    return map
  }, new Map<string, number>())].map(([pair, count]) => {
    const [from, to] = pair.split('→')
    return { from: from as LocalBatchAction | '原状态', to: to as LocalBatchAction, count }
  })
  if (transitions.length > 18) throw new Error('too many transitions')
  const entry: LocalBatchEntry = {
    ...counts, transitions, id: history.next, state: 'active', before, after,
  }
  const entries = [...base.entries, entry].slice(-localBatchHistoryLimit)
  return { next: history.next + 1, entries }
}

/** Retain bounded decision summaries but release obsolete reversible snapshots. */
export function invalidateLocalBatches(history: LocalBatchHistory): LocalBatchHistory {
  return { next: history.next, entries: history.entries.map(entry => entry.state === 'active'
    ? { ...entry, state: 'invalid', before: '', after: '' } : entry) }
}

/** Roll back a whole active suffix, never one historical edit underneath newer edits. */
export function planLocalBatchRollback(history: LocalBatchHistory, id: number, current: string): LocalBatchRollback | null {
  const active = history.entries.filter(entry => entry.state === 'active')
  const index = active.findIndex(entry => entry.id === id)
  if (index < 0 || active.at(-1)?.after !== current) return null
  const suffix = active.slice(index)
  if (suffix.some((entry, i) => i > 0 && suffix[i - 1]!.after !== entry.before)) return null
  return { history, id, current, before: suffix[0]!.before, steps: suffix.length,
    changed: suffix.reduce((sum, entry) => sum + entry.changed, 0) }
}

/** History and draft identity make confirmation one-use, including ABA states. */
export function applyLocalBatchRollback(history: LocalBatchHistory, plan: LocalBatchRollback, current: string): LocalBatchHistory | null {
  if (plan.history !== history || current !== plan.current || !planLocalBatchRollback(history, plan.id, current)) return null
  return { next: history.next, entries: history.entries.map(entry => entry.state === 'active' && entry.id >= plan.id
    ? { ...entry, state: 'undone', before: '', after: '' } : entry) }
}
