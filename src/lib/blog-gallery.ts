export interface BlogGalleryImage {
  src: string
  caption: string
  width: number
  height: number
}
export interface BlogGalleryResult {
  images: BlogGalleryImage[]
  truncated: boolean
}

export const BLOG_GALLERY_LIMIT = 40
const MAX_NODES = 20_000
const EXCLUDED = 'pre,code,script,style,noscript,template,svg,button,[hidden],[aria-hidden="true"],[inert]'

function isInlineBitmap(src: string): boolean {
  if (src.length > 400_000) return false
  const match = /^data:image\/(jpeg|png|webp|gif|avif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src)
  if (!match || match[2]!.length % 4 !== 0) return false
  let bytes: string
  try { bytes = atob(match[2]!) } catch { return false }
  if (match[1] === 'jpeg') return bytes.startsWith('\xff\xd8\xff')
  if (match[1] === 'png') return bytes.startsWith('\x89PNG\r\n\x1a\n')
  if (match[1] === 'webp') return bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP'
  if (match[1] === 'gif') return bytes.startsWith('GIF87a') || bytes.startsWith('GIF89a')
  return bytes.slice(4, 8) === 'ftyp' && /avif|avis/.test(bytes.slice(8, 64))
}

/** Reuse article sources verbatim, never resolve a relative URL against another page. */
export function isSafeGallerySource(src: string): boolean {
  if (!src || src.length > 400_000 || /[\u0000- \u007f\\]/u.test(src)) return false
  if (src.startsWith('data:')) return isInlineBitmap(src)
  if (src.length > 2048) return false
  if (src.startsWith('/')) {
    return /^\/(?!\/)[A-Za-z0-9._\-/]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(src) &&
      !src.split('/').some(segment => segment === '.' || segment === '..')
  }
  if (!/^https:\/\/[^/?#]+/i.test(src)) return false
  try {
    const url = new URL(src)
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password
  } catch { return false }
}

function caption(value: string): string {
  let result = '', length = 0
  // Bound both work and output; don't split a Unicode surrogate pair.
  for (const char of value) {
    if (++length > 240) break
    result += /[\u0000-\u001f\u007f]/u.test(char) ? ' ' : char
  }
  return result.trim()
}
function dimension(value: string | null, natural: number): number | undefined {
  const parsed = value !== null && /^\d{1,5}$/.test(value) ? Number(value) : natural
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 32768 ? parsed : undefined
}

/** Walk only this rendered article, with bounded traversal and no Markdown/network work. */
export function extractBlogGallery(body: HTMLElement | null): BlogGalleryResult {
  const images: BlogGalleryImage[] = []
  let truncated = false, visited = 0
  if (!body?.isConnected) return { images, truncated }
  let node: Node | null = body.firstChild
  while (node) {
    if (++visited > MAX_NODES) { truncated = true; break }
    if (node.nodeType === 1) {
      const element = node as HTMLElement
      if (!element.matches(EXCLUDED)) {
        if (element.tagName === 'IMG') {
          const image = element as HTMLImageElement
          const src = image.getAttribute('src') ?? ''
          if (isSafeGallerySource(src)) {
            if (images.length === BLOG_GALLERY_LIMIT) { truncated = true; break }
            const width = dimension(image.getAttribute('width'), image.naturalWidth)
            const height = dimension(image.getAttribute('height'), image.naturalHeight)
            images.push({ src, caption: caption(image.getAttribute('alt') ?? ''),
              width: width && height ? width : 320, height: width && height ? height : 180 })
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
  return { images, truncated }
}
