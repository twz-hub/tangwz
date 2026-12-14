/** Session-only visitor photographs. These blobs are never persisted or sent anywhere. */
import { composePhoto, PHOTO_MAX_BYTES, type PhotoOptions } from './photo-mode.ts'

export const VISITOR_PHOTO_CAPACITY = 4
export const VISITOR_PHOTO_TOTAL_BYTES = 24_000_000

const VALIDATE_OPTIONS: PhotoOptions = { composition: 'original', filter: 'original', frame: 'none' }

/**
 * Accept only actual PNG image data that the browser can decode and re-encode.
 * A Blob type or forged PNG header alone is not sufficient. The input and
 * normalized output are both bounded before they can be retained by the dialog.
 */
export async function prepareVisitorPhoto(blob: Blob, currentBytes: number): Promise<Blob> {
  if (!(blob instanceof Blob) || !Number.isSafeInteger(currentBytes) || currentBytes < 0 || currentBytes > VISITOR_PHOTO_TOTAL_BYTES) {
    throw new Error('照片来源无效，请重新拍摄。')
  }
  const remaining = VISITOR_PHOTO_TOTAL_BYTES - currentBytes
  if (blob.size > remaining || blob.size > PHOTO_MAX_BYTES) {
    throw new Error('本次合影空间已满，请先移除照片后重试。')
  }
  const normalized = await composePhoto(blob, VALIDATE_OPTIONS)
  if (normalized.size > remaining) throw new Error('本次合影空间已满，请先移除照片后重试。')
  return normalized
}
