export interface MindMapHeading {
  id: string
  title: string
  level: number
  children: MindMapHeading[]
}

export interface MindMapOutline {
  roots: MindMapHeading[]
  count: number
  truncated: boolean
  titlesTruncated: boolean
}

export const MIND_MAP_MAX_HEADINGS = 80
export const MIND_MAP_MAX_TITLE_CODE_POINTS = 240
const MAX_VISITED_NODES = 20_000
const EXCLUDED = 'pre,code,script,style,noscript,template,svg,[hidden],[aria-hidden="true"],[inert]'

function headingTitle(text: string): { title: string; truncated: boolean } {
  const points: string[] = []
  let space = false
  for (const point of text) {
    if (/\s/u.test(point)) { space = points.length > 0; continue }
    if (space) { points.push(' '); space = false }
    points.push(point)
    if (points.length > MIND_MAP_MAX_TITLE_CODE_POINTS) {
      return { title: `${points.slice(0, MIND_MAP_MAX_TITLE_CODE_POINTS - 1).join('').trimEnd()}…`, truncated: true }
    }
  }
  return { title: points.join(''), truncated: false }
}

/** Heading hierarchy only, from the existing article DOM; never invent IDs or concepts.
 * A skipped heading level attaches to the nearest preceding lower-level heading.
 * The traversal and output are bounded and never leave the supplied article body.
 */
export function buildBlogMindMap(body: HTMLElement | null): MindMapOutline {
  const result: MindMapOutline = { roots: [], count: 0, truncated: false, titlesTruncated: false }
  if (!body || !body.isConnected) return result
  const stack: MindMapHeading[] = []
  const ids = new Set<string>()
  let visited = 0
  let node: Node | null = body.firstChild
  while (node) {
    if (++visited > MAX_VISITED_NODES) { result.truncated = true; break }
    if (node.nodeType === 1) {
      const element = node as HTMLElement
      if (!element.matches(EXCLUDED)) {
        if (/^H[1-4]$/.test(element.tagName)) {
          const id = element.id
          const { title, truncated } = headingTitle(element.textContent ?? '')
          if (id && title && !ids.has(id)) {
            if (result.count === MIND_MAP_MAX_HEADINGS) { result.truncated = true; break }
            result.titlesTruncated ||= truncated
            const heading: MindMapHeading = { id, title, level: Number(element.tagName[1]), children: [] }
            while (stack.length && stack[stack.length - 1]!.level >= heading.level) stack.pop()
            const parent = stack[stack.length - 1]
            const siblings = parent ? parent.children : result.roots
            siblings.push(heading)
            stack.push(heading)
            ids.add(id)
            result.count++
          }
        }
        if (element.firstChild) { node = element.firstChild; continue }
      }
    }
    if (node.nextSibling) { node = node.nextSibling; continue }
    let parent = node.parentNode
    node = null
    while (parent && parent !== body) {
      if (parent.nextSibling) { node = parent.nextSibling; break }
      parent = parent.parentNode
    }
  }
  return result
}
