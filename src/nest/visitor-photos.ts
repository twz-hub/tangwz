/** Session-only visitor photographs. These blobs are never persisted or sent anywhere. */
import { composePhoto, PHOTO_MAX_BYTES, type PhotoOptions } from './photo-mode.ts'

export const VISITOR_PHOTO_CAPACITY = 4
export const VISITOR_PHOTO_TOTAL_BYTES = 24_000_000

const VALIDATE_OPTIONS: PhotoOptions = { composition: 'original', filter: 'original', frame: 'none' }
const PACKAGE_MAGIC = 'NESTPH01'
const PACKAGE_HEADER_BYTES = 12
export const VISITOR_PHOTO_PACKAGE_MAX_BYTES = VISITOR_PHOTO_TOTAL_BYTES + PACKAGE_HEADER_BYTES + VISITOR_PHOTO_CAPACITY * 4

/** Binary, images-only package: versioned magic, count, lengths, then PNG bytes.
 * No filenames, dates, text, identity, scene state or achievement records. */
export function packageVisitorPhotos(photos: readonly Blob[]): Blob {
  if (!photos.length || photos.length > VISITOR_PHOTO_CAPACITY) throw new Error('合影包需要 1 至 4 张照片。')
  const header = new Uint8Array(PACKAGE_HEADER_BYTES + photos.length * 4)
  header.set(Array.from(PACKAGE_MAGIC, char => char.charCodeAt(0)))
  const view = new DataView(header.buffer)
  view.setUint32(8, photos.length)
  let total = 0
  photos.forEach((photo, index) => {
    if (!(photo instanceof Blob) || photo.type !== 'image/png' || photo.size < 33 || photo.size > PHOTO_MAX_BYTES) throw new Error('合影包照片无效。')
    total += photo.size
    view.setUint32(PACKAGE_HEADER_BYTES + index * 4, photo.size)
  })
  if (total > VISITOR_PHOTO_TOTAL_BYTES) throw new Error('合影包超过 24 MB。')
  return new Blob([header, ...photos], { type: 'application/octet-stream' })
}

/** Validate structure before decoding; normalize sequentially and commit nothing on failure.
 * isCurrent stops further decoding after the owning dialog/session has been invalidated. */
export async function readVisitorPhotoPackage(file: Blob, currentCount: number, currentBytes: number, isCurrent: () => boolean): Promise<Blob[]> {
  const checkCurrent = () => { if (!isCurrent()) throw new Error('合影导入已取消。') }
  checkCurrent()
  if (!(file instanceof Blob) || file.size < PACKAGE_HEADER_BYTES || file.size > VISITOR_PHOTO_PACKAGE_MAX_BYTES
    || !Number.isSafeInteger(currentCount) || currentCount < 0 || currentCount > VISITOR_PHOTO_CAPACITY
    || !Number.isSafeInteger(currentBytes) || currentBytes < 0 || currentBytes > VISITOR_PHOTO_TOTAL_BYTES) throw new Error('合影包无效或过大。')
  const header = new Uint8Array(await file.slice(0, PACKAGE_HEADER_BYTES + VISITOR_PHOTO_CAPACITY * 4).arrayBuffer())
  checkCurrent()
  if (!Array.from(PACKAGE_MAGIC).every((char, index) => header[index] === char.charCodeAt(0))) throw new Error('不支持的合影包格式。')
  const view = new DataView(header.buffer)
  const count = view.getUint32(8)
  if (!count || count > VISITOR_PHOTO_CAPACITY || count + currentCount > VISITOR_PHOTO_CAPACITY) throw new Error('导入后最多保留 4 张合影，请先移除照片。')
  let offset = PACKAGE_HEADER_BYTES + count * 4
  if (header.length < offset) throw new Error('合影包不完整。')
  const sizes: number[] = []
  for (let index = 0; index < count; index++) {
    const size = view.getUint32(PACKAGE_HEADER_BYTES + index * 4)
    if (size < 33 || size > PHOTO_MAX_BYTES) throw new Error('合影包照片尺寸无效。')
    sizes.push(size)
  }
  const inputBytes = sizes.reduce((sum, size) => sum + size, 0)
  if (offset + inputBytes !== file.size || inputBytes + currentBytes > VISITOR_PHOTO_TOTAL_BYTES) throw new Error('合影包不完整或空间已满。')
  const photos: Blob[] = []
  let bytes = currentBytes
  for (const size of sizes) {
    checkCurrent()
    const normalized = await prepareVisitorPhoto(file.slice(offset, offset + size, 'image/png'), bytes)
    checkCurrent()
    photos.push(normalized)
    bytes += normalized.size
    offset += size
  }
  return photos
}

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
