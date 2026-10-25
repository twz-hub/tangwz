/** 带超时的 fetch，超时或网络错误都会 reject */
export async function fetchJson<T>(url: string, timeoutMs = 5000): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    return (await response.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

/** 头像文件压成 size×size 正方形 data URL（居中裁剪），小图直接存库最省事 */
export async function fileToSquircleDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 不可用')
  const scale = Math.max(size / bitmap.width, size / bitmap.height)
  const w = bitmap.width * scale
  const h = bitmap.height * scale
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h)
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** 从 File 里筛出图片文件（选图/粘贴/拖拽共用） */
export function imageFilesFrom(list: FileList | File[] | null | undefined): File[] {
  if (!list) return []
  return Array.from(list).filter((f) => f.type.startsWith('image/'))
}

/**
 * 照片/截图压成等比缩放的 JPEG data URL（不裁剪），直接嵌进动态/正文存库。
 * 逐级降尺寸降质量直到不超过 targetBytes（data URL 字符数），尽力而为不抛错。
 */
export async function fileToPhotoDataUrl(
  file: File,
  targetBytes = 350_000,
): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const attempts: Array<[number, number]> = [
    [1280, 0.8],
    [1080, 0.72],
    [900, 0.62],
    [720, 0.5],
  ]
  let last = ''
  for (const [edge, quality] of attempts) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas 不可用')
    ctx.drawImage(bitmap, 0, 0, w, h)
    last = canvas.toDataURL('image/jpeg', quality)
    if (last.length <= targetBytes) break
  }
  return last
}
