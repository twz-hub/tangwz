/** Local scene-only photographs. No DOM capture, persistence or external resources. */
export const PHOTO_MAX_EDGE = 2048
export const PHOTO_MAX_PIXELS = 2_000_000
export const PHOTO_MAX_BYTES = 12_000_000
export type PhotoComposition = 'original' | 'square' | 'landscape'
export type PhotoFilter = 'original' | 'warm' | 'mono'
export type PhotoFrame = 'none' | 'paper'
export interface PhotoOptions { composition: PhotoComposition; filter: PhotoFilter; frame: PhotoFrame }

function dimensions(width: number, height: number): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new Error('场景画面尺寸无效，请等场景就绪后重试。')
  }
}

export function boundedPhotoSize(width: number, height: number): { width: number; height: number } {
  dimensions(width, height)
  const scale = Math.min(1, PHOTO_MAX_EDGE / width, PHOTO_MAX_EDGE / height, Math.sqrt(PHOTO_MAX_PIXELS / (width * height)))
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) }
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => {
        if (!blob || blob.type !== 'image/png' || !blob.size || blob.size > PHOTO_MAX_BYTES) reject(new Error('无法生成照片，请重试。'))
        else resolve(blob)
      }, 'image/png')
    } catch (error) { reject(error) }
  })
}

/**
 * Integration contract: render MUST synchronously render the CURRENT actual WebGL scene.
 * It must not await, schedule a frame, capture DOM, or include any private HTML overlays.
 * With preserveDrawingBuffer=false the drawImage below MUST happen in that same task,
 * before the first await. The owned, bounded 2D copy survives asynchronous PNG encoding.
 * Caller must reject unavailable/disposed/context-lost scenes before calling this helper.
 */
export async function captureScenePhoto(sceneCanvas: HTMLCanvasElement, render: () => void): Promise<Blob> {
  const size = boundedPhotoSize(sceneCanvas.width, sceneCanvas.height)
  const copy = makeCanvas(size.width, size.height)
  try {
    const context = copy.getContext('2d')
    if (!context) throw new Error('浏览器无法创建照片画布。')
    render()
    context.drawImage(sceneCanvas, 0, 0, size.width, size.height)
    return await encode(copy)
  } finally { copy.width = copy.height = 0 }
}

/** Validate the small PNG header BEFORE asking a browser decoder to allocate pixels. */
async function validatePhoto(blob: Blob): Promise<void> {
  if (blob.type !== 'image/png' || blob.size < 33 || blob.size > PHOTO_MAX_BYTES) throw new Error('照片来源无效或过大，请重新拍摄。')
  const bytes = new Uint8Array(await blob.slice(0, 33).arrayBuffer())
  const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]
  if (!signature.every((value, index) => bytes[index] === value)) throw new Error('照片来源不是有效的 PNG。')
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = data.getUint32(16), height = data.getUint32(20)
  dimensions(width, height)
  if (width > PHOTO_MAX_EDGE || height > PHOTO_MAX_EDGE || width * height > PHOTO_MAX_PIXELS) throw new Error('照片像素过大，请重新拍摄。')
}

async function decodePhoto(blob: Blob): Promise<{ image: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('浏览器无法读取照片，请重试。'))
      image.src = url
    })
    return { image, width: image.naturalWidth, height: image.naturalHeight, close: () => { image.src = ''; URL.revokeObjectURL(url) } }
  } catch (error) { URL.revokeObjectURL(url); throw error }
}

export function photoCrop(width: number, height: number, composition: PhotoComposition): { x: number; y: number; width: number; height: number } {
  dimensions(width, height)
  if (!['original', 'square', 'landscape'].includes(composition)) throw new Error('无效的构图。')
  const ratio = composition === 'square' ? 1 : composition === 'landscape' ? 4 / 3 : width / height
  const cropWidth = Math.min(width, height * ratio)
  const cropHeight = Math.min(height, width / ratio)
  return { x: (width - cropWidth) / 2, y: (height - cropHeight) / 2, width: cropWidth, height: cropHeight }
}

/** One decoded source + one bounded output; all scratch pixels released even on failure. */
export async function composePhoto(blob: Blob, options: PhotoOptions): Promise<Blob> {
  if (!['original', 'warm', 'mono'].includes(options.filter) || !['none', 'paper'].includes(options.frame)) throw new Error('无效的照片样式。')
  await validatePhoto(blob)
  const decoded = await decodePhoto(blob)
  let output: HTMLCanvasElement | undefined
  try {
    dimensions(decoded.width, decoded.height)
    if (decoded.width > PHOTO_MAX_EDGE || decoded.height > PHOTO_MAX_EDGE || decoded.width * decoded.height > PHOTO_MAX_PIXELS) throw new Error('照片像素过大。')
    const crop = photoCrop(decoded.width, decoded.height, options.composition)
    const size = boundedPhotoSize(Math.max(1, Math.floor(crop.width)), Math.max(1, Math.floor(crop.height)))
    output = makeCanvas(size.width, size.height)
    const context = output.getContext('2d')
    if (!context) throw new Error('浏览器无法创建照片画布。')
    const border = options.frame === 'paper' ? Math.max(1, Math.floor(Math.min(size.width, size.height) * .035)) : 0
    // Frame goes inside the bounded output; preserve the scene crop's aspect ratio.
    const innerScale = Math.max(0, Math.min((size.width - border * 2) / crop.width, (size.height - border * 2) / crop.height))
    if (!innerScale) throw new Error('照片尺寸太小，无法添加相框。')
    const width = crop.width * innerScale, height = crop.height * innerScale
    context.fillStyle = '#f3eddf'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(decoded.image, crop.x, crop.y, crop.width, crop.height, (size.width - width) / 2, (size.height - height) / 2, width, height)
    // CPU color transforms work even on browsers without CanvasRenderingContext2D.filter.
    // Only scene pixels are filtered, never the paper frame.
    if (options.filter !== 'original') {
      const x = Math.ceil((size.width - width) / 2), y = Math.ceil((size.height - height) / 2)
      const image = context.getImageData(x, y, Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)))
      for (let i = 0; i < image.data.length; i += 4) {
        const r = image.data[i]!, g = image.data[i + 1]!, b = image.data[i + 2]!
        if (options.filter === 'mono') {
          const luminance = Math.round(.2126 * r + .7152 * g + .0722 * b)
          image.data[i] = image.data[i + 1] = image.data[i + 2] = luminance
        } else {
          image.data[i] = Math.min(255, r * 1.05 + 5)
          image.data[i + 1] = Math.min(255, g * 1.015 + 2)
          image.data[i + 2] = b * .94
        }
      }
      context.putImageData(image, x, y)
    }
    return await encode(output)
  } finally {
    decoded.close()
    if (output) output.width = output.height = 0
  }
}

export function photoError(error: unknown): string {
  return error instanceof Error && error.name === 'SecurityError'
    ? '画面含有浏览器不允许导出的跨域素材，未生成照片。请关闭相关素材后重试。'
    : '无法生成照片（场景未就绪、图片不可读取或浏览器限制）。请重试；没有保存或上传。'
}
