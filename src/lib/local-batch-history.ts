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
 * These are history presentation filters, not portable search/view schemes. */
export function saveLocalBatchFilterPreset(presets: readonly LocalBatchFilterPreset[], name: string,
  filter: LocalBatchHistoryFilter): LocalBatchFilterPreset[] | null {
  if (typeof name !== 'string') return null
  const label = name.trim().normalize('NFKC')
  const copy = copyLocalBatchFilter(filter)
  if (!label || [...label].length > 24 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(label) || !copy ||
    presets.length >= localBatchFilterPresetLimit || presets.some(row => typeof row?.name === 'string' && row.name.toLowerCase() === label.toLowerCase())) return null
  return [...presets, { name: label, filter: copy }].map(row => ({ name: row.name, filter: { ...row.filter } }))
}
/** Presentation only: never searches reversible snapshots, names or filter payloads.
 * Filtering does not redefine the full active suffix used by rollback. */
export function filterLocalBatchHistory(history: LocalBatchHistory, filter: LocalBatchHistoryFilter): readonly LocalBatchEntry[] {
  if (!copyLocalBatchFilter(filter)) return []
  const query = filter.query.trim().normalize('NFKC').toLowerCase()
  return history.entries.slice(-localBatchHistoryLimit).filter(entry =>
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
