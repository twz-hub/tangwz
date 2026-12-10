import type { Token } from 'markdown-it'

// This exact title namespace is reserved for dimensions added by the editor.
const SIZE_TITLE = /^tangwz-image-size:(\d{1,6})x(\d{1,6})$/
const MAX_DIMENSION = 100_000

export interface MarkdownImageSize {
  width: number
  height: number
}

export function markdownImageSizeTitle(width: number, height: number): string {
  if (!isValidDimension(width) || !isValidDimension(height)) {
    throw new RangeError('Image dimensions must be positive integers within the supported range.')
  }
  return `tangwz-image-size:${width}x${height}`
}

export function parseMarkdownImageSizeTitle(title: string | null): MarkdownImageSize | null {
  if (!title) return null
  const match = SIZE_TITLE.exec(title)
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[2])
  return isValidDimension(width) && isValidDimension(height) ? { width, height } : null
}

export function applyMarkdownImageDimensions(token: Token): boolean {
  const size = parseMarkdownImageSizeTitle(token.attrGet('title')?.toString() ?? null)
  if (!size) return false
  token.attrSet('width', size.width)
  token.attrSet('height', size.height)
  const titleIndex = token.attrIndex('title')
  if (titleIndex >= 0) token.attrs?.splice(titleIndex, 1)
  return true
}

function isValidDimension(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_DIMENSION
}
