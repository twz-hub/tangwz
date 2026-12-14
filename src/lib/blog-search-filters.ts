import { parseBlogCollectionTag } from './blog-collections-minimal.ts'

export const matchLabels = { phrase: '完整词句', all: '包含全部词', any: '包含任一词', advanced: '全部词与组合条件' }
export const scopeLabels = { all: '所有字段', title: '标题', summary: '摘要', tags: '标签', author: '作者' }
export const orderLabels = { loaded: '原列表顺序', newest: '最新优先', oldest: '最早优先', title: '按标题', relevance: '相关度优先' }
export type SearchScope = keyof typeof scopeLabels
export interface SearchClause { value: string; field: SearchScope; excluded: boolean }
export interface BlogFilters {
  q: string
  tag: string
  collection: string
  saved: boolean
  match: keyof typeof matchLabels
  in: SearchScope
  sort: keyof typeof orderLabels
  where: SearchClause[]
}
export interface SearchPreset extends BlogFilters { name: string }
export const presetKey = 'tangwz:blog-search-presets'
export const presetLimit = 5
export const searchKey = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)
}

/** Only keep filter data, never other URL keys, date drilldowns or local result data. */
export function readPresets(raw: string | null, decode: (value: string) => SearchClause[]): SearchPreset[] {
  if (!raw || raw.length > 16_000) return []
  const rows: unknown = JSON.parse(raw)
  if (!Array.isArray(rows)) return []
  const result: SearchPreset[] = []
  for (const item of rows.slice(0, presetLimit)) {
    if (!item || !text(item.name, 32) || !item.name.trim() || !text(item.q, 80) || !text(item.tag, 120)
      || !text(item.collection, 160) || (item.collection && !parseBlogCollectionTag(item.collection))
      || typeof item.saved !== 'boolean' || typeof item.match !== 'string' || !Object.hasOwn(matchLabels, item.match)
      || typeof item.in !== 'string' || !Object.hasOwn(scopeLabels, item.in)
      || typeof item.sort !== 'string' || !Object.hasOwn(orderLabels, item.sort) || !Array.isArray(item.where)) continue
    const name = item.name.trim()
    const where = decode(JSON.stringify(item.where))
    if (where.length !== item.where.length || result.some(other => searchKey(other.name) === searchKey(name))) continue
    const { q, tag, collection, saved, match, in: scope, sort } = item
    result.push({ name, q, tag, collection, saved, match, in: scope, sort, where })
  }
  return result
}
