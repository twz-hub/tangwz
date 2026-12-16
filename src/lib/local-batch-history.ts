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
export interface LocalBatchFilterPreset { name: string; filter: LocalBatchHistoryFilter }
/** Explicit panel-memory copies only; never overwrite a duplicate or evict another preset.
 * These are history presentation filters, never article search/view schemes. */
export function saveLocalBatchFilterPreset(presets: readonly LocalBatchFilterPreset[], name: string,
  filter: LocalBatchHistoryFilter): LocalBatchFilterPreset[] | null {
  if (typeof name !== 'string') return null
  const label = name.trim().normalize('NFKC')
  const copy = copyLocalBatchFilter(filter)
  if (!label || [...label].length > 24 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(label) || !copy ||
    presets.length >= localBatchFilterPresetLimit || presets.some(row => typeof row?.name === 'string' && row.name.normalize('NFKC').toLowerCase() === label.toLowerCase())) return null
  return [...presets, { name: label, filter: copy }].map(row => ({ name: row.name, filter: { ...row.filter } }))
}
/** Updates preserve order and require the exact currently held target. Copies never
 * mutate the original list; duplicate names cannot replace another preset. */
export function updateLocalBatchFilterPreset(presets: readonly LocalBatchFilterPreset[], target: LocalBatchFilterPreset,
  name: string, filter: LocalBatchHistoryFilter): LocalBatchFilterPreset[] | null {
  const label = typeof name === 'string' ? name.trim().normalize('NFKC') : ''
  const copy = copyLocalBatchFilter(filter)
  if (!presets.includes(target) || presets.length > localBatchFilterPresetLimit || !label || [...label].length > 24 ||
    /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(label) || !copy ||
    presets.some(row => row !== target && row.name.normalize('NFKC').toLowerCase() === label.toLowerCase())) return null
  return presets.map(row => row === target ? { name: label, filter: copy } : { name: row.name, filter: { ...row.filter } })
}

export interface LocalBatchHistoryDetailFilter {
  minChanged: number
  minBlocked: number
  from: 'all' | '原状态' | LocalBatchAction
  to: 'all' | LocalBatchAction
}
export function emptyLocalBatchDetailFilter(): LocalBatchHistoryDetailFilter {
  return { minChanged: 0, minBlocked: 0, from: 'all', to: 'all' }
}
function validLocalBatchDetails(filter: LocalBatchHistoryDetailFilter): boolean {
  return !!filter && Object.keys(filter).length === 4 &&
    Object.keys(filter).every(key => ['minChanged', 'minBlocked', 'from', 'to'].includes(key)) &&
    [filter.minChanged, filter.minBlocked].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8) &&
    ['all', '原状态', ...localBatchActions].includes(filter.from) && ['all', ...localBatchActions].includes(filter.to)
}

export const localBatchFilterShareLimit = 1024
/** Sharing requires explicit disclosure: query text is readable, but no preset name,
 * import payload, reversible decision or profile identity belongs in this format. */
export function encodeLocalBatchFilter(filter: LocalBatchHistoryFilter): string {
  const copy = copyLocalBatchFilter(filter)
  if (!copy) throw new Error('filter')
  return JSON.stringify({ format: 'tangwz-batch-history-filter', version: 1, filter: copy })
}
export function decodeLocalBatchFilter(raw: string): LocalBatchHistoryFilter {
  if (typeof raw !== 'string' || raw.length > localBatchFilterShareLimit) throw new Error('size')
  const value = JSON.parse(raw)
  if (!value || Array.isArray(value) || value.format !== 'tangwz-batch-history-filter' || value.version !== 1 ||
    Object.keys(value).some(key => !['format', 'version', 'filter'].includes(key)) ||
    !value.filter || Array.isArray(value.filter) || Object.keys(value.filter).length !== 4 ||
    Object.keys(value.filter).some(key => !['query', 'action', 'state', 'blocked'].includes(key))) throw new Error('format')
  const copy = copyLocalBatchFilter(value.filter)
  if (!copy) throw new Error('filter')
  return copy
}

export const localBatchHistoryExportLimit = 12_000
/** Export the visible redacted decisions, never LocalBatchEntry itself. The caller
 * supplies a display filter, not an arbitrary selection of replayable snapshots. */
export function encodeLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  format: 'json' | 'csv', details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): string {
  if (!copyLocalBatchFilter(filter) || !validLocalBatchDetails(details) || !['json', 'csv'].includes(format) || !Array.isArray(history.entries) ||
    history.entries.length > localBatchHistoryLimit) throw new Error('history')
  const entries = filterLocalBatchHistory(history, filter, details).map(entry => {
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
  const raw = format === 'json' ? JSON.stringify({ format: 'tangwz-batch-decisions', version: 1,
    scope: 'visible', retained: history.entries.length, entries }) : [
    ['范围', '当前显示的批量决定'], ['保留批次数', history.entries.length], ['导出批次数', entries.length],
    ['批次序号', '动作', '状态', '覆盖项数', '改变项数', '阻止项数', '决定变化'],
    ...entries.map(entry => [entry.id, localBatchActionLabel(entry.action), localBatchStateLabel(entry.state),
      entry.selected, entry.changed, entry.blocked, localBatchSummary(entry)]),
  ].map(row => row.join(',')).join('\n') + '\n'
  // CSV cells contain only validated fixed enums/counts, never caller text.
  if (raw.length > localBatchHistoryExportLimit) throw new Error('size')
  return raw
}

/** Presentation only: never searches reversible snapshots, names or filter payloads.
 * Filtering does not redefine the full active suffix used by rollback. */
export function filterLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter,
  details: LocalBatchHistoryDetailFilter = emptyLocalBatchDetailFilter()): readonly LocalBatchEntry[] {
  if (!copyLocalBatchFilter(filter) || !validLocalBatchDetails(details)) return []
  const query = filter.query.trim().normalize('NFKC').toLowerCase()
  return history.entries.slice(-localBatchHistoryLimit).filter(entry =>
    entry.changed >= details.minChanged && entry.blocked >= details.minBlocked &&
    ((details.from === 'all' && details.to === 'all') || entry.transitions.some(row =>
      (details.from === 'all' || row.from === details.from) && (details.to === 'all' || row.to === details.to))) &&
    (filter.action === 'all' || entry.action === filter.action) &&
    (filter.state === 'all' || entry.state === filter.state) &&
    (filter.blocked === 'all' || (filter.blocked === 'blocked' ? entry.blocked > 0 : entry.blocked === 0)) &&
    (!query || `第 ${entry.id} 次 ${localBatchActionLabel(entry.action)} 覆盖 ${entry.selected} 项 改变 ${entry.changed} 项 阻止 ${entry.blocked} 项 ${localBatchStateLabel(entry.state)} ${localBatchSummary(entry)}`
      .normalize('NFKC').toLowerCase().includes(query)))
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
