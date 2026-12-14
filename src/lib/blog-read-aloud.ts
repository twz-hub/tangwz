export interface ReadAloudText {
  chunks: string[]
  truncated: boolean
}

const EXCLUDED = 'pre,code,kbd,samp,script,style,noscript,template,img,svg,figure,figcaption,.article-image,.image-caption,button,input,textarea,select,audio,video,iframe,[hidden],[aria-hidden="true"],[inert],[contenteditable="true"]'
const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'BR', 'TR', 'TD', 'TH'])
const MAX_CODE_POINTS = 24_000
const MAX_CHUNKS = 120
const MAX_CHUNK_CODE_POINTS = 240
const MAX_NODES = 20_000

/** Extract bounded, visible prose from the already-rendered article DOM. */
export function extractRenderedProse(body: HTMLElement): ReadAloudText {
  const chunks: string[] = []
  let buffer = ''
  let chunkLength = 0
  let codePoints = 0
  let visited = 0
  let truncated = false

  const flush = (): void => {
    const text = buffer.trim()
    if (text) chunks.push(text)
    buffer = ''
    chunkLength = 0
  }
  const push = (text: string): void => {
    for (let char of text) {
      if (codePoints >= MAX_CODE_POINTS || chunks.length >= MAX_CHUNKS) {
        truncated = true
        return
      }
      if (char !== '\n' && /\s/u.test(char)) char = ' '
      if (char === ' ' && (!buffer || buffer.endsWith(' '))) continue
      buffer += char
      codePoints++
      chunkLength++
      // for...of iterates Unicode code points, so a chunk never splits a pair.
      if (chunkLength >= MAX_CHUNK_CODE_POINTS || /[。！？!?；;\n]/u.test(char)) flush()
    }
  }

  // Pointer-based depth-first traversal avoids recursion and allocating a list
  // from a potentially large childNodes collection. Never leaves `body`.
  let node: Node | null = body.firstChild
  while (node && !truncated) {
    if (++visited > MAX_NODES) { truncated = true; break }
    if (node.nodeType === 3) push(node.textContent ?? '')
    else if (node.nodeType === 1) {
      const element = node as HTMLElement
      if (!element.matches(EXCLUDED)) {
        if (BLOCKS.has(element.tagName)) push('\n')
        if (element.firstChild) { node = element.firstChild; continue }
      } else push(' ')
    }

    if (node.nextSibling) { node = node.nextSibling; continue }
    let parent = node.parentNode as HTMLElement | null
    node = null
    while (parent && parent !== body) {
      if (parent.nextSibling) { node = parent.nextSibling; break }
      parent = parent.parentNode as HTMLElement | null
    }
  }
  flush()
  return { chunks, truncated }
}
