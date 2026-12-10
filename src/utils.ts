import { reportRequestFailure } from './lib/request-diagnostics.ts'

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

/** 共用 JSON 请求：保留 HTTP 状态，超时与调用方取消分别处理。 */
export async function fetchJson<T>(
  url: string,
  timeoutMs = 5000,
  options: RequestInit = {},
): Promise<T> {
  const controller = new AbortController()
  const cancel = (): void => controller.abort(options.signal?.reason)
  if (options.signal?.aborted) cancel()
  else options.signal?.addEventListener('abort', cancel, { once: true })
  let timedOut = false
  const timer = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const headers = new Headers(options.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers,
    })
    const data: unknown = await response.json().catch((error: unknown) => {
      if (controller.signal.aborted) throw error
      return undefined
    })
    if (!response.ok) {
      const detail = data && typeof data === 'object' && 'error' in data &&
        typeof data.error === 'string' ? data.error : ''
      throw new HttpError(response.status, detail || `HTTP ${response.status}`)
    }
    if (data === undefined) throw new Error('服务返回了无效数据，请稍后再试')
    return data as T
  } catch (error) {
    if (timedOut) reportRequestFailure(url, 'timeout')
    else if (!options.signal?.aborted && error instanceof HttpError && error.status >= 500) reportRequestFailure(url, `http-${error.status}`)
    else if (!options.signal?.aborted && !(error instanceof HttpError)) reportRequestFailure(url, error instanceof TypeError ? 'network' : 'invalid-json')
    if (timedOut) throw new Error('请求超时，请稍后再试')
    throw error
  } finally {
    globalThis.clearTimeout(timer)
    options.signal?.removeEventListener('abort', cancel)
  }
}

/** 禁用存储或空间不足时仍允许当前页面继续使用。 */
export const safeStorage = {
  get(key: string): string | null {
    try { return localStorage.getItem(key) } catch { return null }
  },
  set(key: string, value: string): boolean {
    try { localStorage.setItem(key, value); return true } catch { return false }
  },
  remove(key: string): void {
    try { localStorage.removeItem(key) } catch { /* 存储可能被浏览器禁用 */ }
  },
}

/** 头像文件压成 size×size 正方形 data URL（居中裁剪），小图直接存库最省事 */
export async function fileToSquircleDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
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
  } finally {
    bitmap.close()
  }
}

/** 从 File 里筛出图片文件（选图/粘贴/拖拽共用） */
export function imageFilesFrom(list: FileList | File[] | null | undefined): File[] {
  if (!list) return []
  return Array.from(list).filter((f) => f.type.startsWith('image/'))
}

export interface PhotoBlobAsset {
  blob: Blob
  width: number
  height: number
}

export interface PhotoDataUrlAsset {
  dataUrl: string
  width: number
  height: number
}

/** Return the encoded dimensions with the upload so Markdown can reserve the image ratio. */
export async function fileToPhotoBlobWithDimensions(
  file: File,
  maxEdge = 2048,
  targetBytes = 1_500_000,
): Promise<PhotoBlobAsset> {
  const bitmap = await createImageBitmap(file)
  try {
    const attempts: Array<[number, number]> = [
      [maxEdge, 0.85],
      [Math.round(maxEdge * 0.8), 0.78],
      [Math.round(maxEdge * 0.65), 0.68],
    ]
    let last: Blob | null = null
    let lastWidth = 0
    let lastHeight = 0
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
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      )
      if (blob) {
        last = blob
        lastWidth = w
        lastHeight = h
        if (blob.size <= targetBytes) break
      }
    }
    if (!last) throw new Error('图片压缩失败')
    return { blob: last, width: lastWidth, height: lastHeight }
  } finally {
    bitmap.close()
  }
}

/**
 * 照片/截图等比压成 JPEG Blob（R2 上传用，质量优先，比 data URL 档位大）。
 * 逐级降参直到不超过 targetBytes，尽力而为。
 */
export async function fileToPhotoBlob(
  file: File,
  maxEdge = 2048,
  targetBytes = 1_500_000,
): Promise<Blob> {
  return (await fileToPhotoBlobWithDimensions(file, maxEdge, targetBytes)).blob
}

/**
 * 照片/截图压成等比缩放的 JPEG data URL（不裁剪），R2 不可用时的降级路线。
 * 逐级降尺寸降质量直到不超过 targetBytes（data URL 字符数），尽力而为不抛错。
 */
export async function fileToPhotoDataUrlWithDimensions(
  file: File,
  targetBytes = 350_000,
): Promise<PhotoDataUrlAsset> {
  const bitmap = await createImageBitmap(file)
  try {
    const attempts: Array<[number, number]> = [
      [1280, 0.8],
      [1080, 0.72],
      [900, 0.62],
      [720, 0.5],
    ]
    let last = ''
    let lastWidth = 0
    let lastHeight = 0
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
      lastWidth = w
      lastHeight = h
      if (last.length <= targetBytes) break
    }
    return { dataUrl: last, width: lastWidth, height: lastHeight }
  } finally {
    bitmap.close()
  }
}

export async function fileToPhotoDataUrl(file: File, targetBytes = 350_000): Promise<string> {
  return (await fileToPhotoDataUrlWithDimensions(file, targetBytes)).dataUrl
}
