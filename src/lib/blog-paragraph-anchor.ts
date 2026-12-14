/** Allocate after headings: old heading links win. Suffixes handle duplicate text
 * and hash collisions. Text edits or inserting identical paragraphs can change IDs. */
export function paragraphAnchorId(text: string, used: Set<string>): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619)
  const base = `p-${(hash >>> 0).toString(36)}`
  let id = base
  let suffix = 2
  while (used.has(id)) id = `${base}-${suffix++}`
  used.add(id)
  return id
}
