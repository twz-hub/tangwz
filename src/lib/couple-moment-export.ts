import type { CoupleMoment } from './api'
import { momentArchiveDay } from './couple-moment-archive.ts'

export type CoupleMomentExportFormat = 'json' | 'csv'

export interface CoupleMomentExportRow {
  date: string | null
  author: string
  content: string
  photoCount: number
}

export interface CoupleMomentExportSummary {
  format: CoupleMomentExportFormat
  recordCount: number
  photoCount: number
  contentBytes: number
  fileBytes: number
  limitBytes: number
  maximumBytes: number
}

export interface CoupleMomentExportResult {
  text: string
  summary: CoupleMomentExportSummary
}

export const COUPLE_MOMENT_EXPORT_LIMIT_BYTES = 500_000
export const COUPLE_MOMENT_EXPORT_DEFAULT_BYTES = 250_000
export const COUPLE_MOMENT_EXPORT_RECORD_LIMIT = 2_000
export const COUPLE_MOMENT_EXPORT_LIMITS = [100_000, 250_000, COUPLE_MOMENT_EXPORT_LIMIT_BYTES] as const

export class CoupleMomentExportTooLargeError extends Error {
  readonly observedBytes: number
  readonly limitBytes: number

  constructor(observedBytes: number, limitBytes: number) {
    super(`导出内容超过 ${limitBytes.toLocaleString()} B 上限。`)
    this.name = 'CoupleMomentExportTooLargeError'
    this.observedBytes = observedBytes
    this.limitBytes = limitBytes
  }
}

function utf8Bytes(value: string): number {
  let bytes = 0
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code < 0x80) bytes++
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length
      && value.charCodeAt(index + 1) >= 0xdc00 && value.charCodeAt(index + 1) <= 0xdfff) {
      bytes += 4
      index++
    } else bytes += 3
  }
  return bytes
}

function boundedText(value: unknown, maximumCodePoints: number): string {
  if (typeof value !== 'string') return ''
  return Array.from(value).slice(0, maximumCodePoints).join('')
}

function countPhotoMetadata(moment: CoupleMoment): number {
  if (!Array.isArray(moment.images)) return 0
  let count = 0
  for (const image of moment.images) {
    if (typeof image === 'string' && image.trim()) count++
  }
  return count
}

/**
 * Project public records to a deliberately small export contract.
 * Image addresses and bytes are never copied into the result.
 */
export function projectCoupleMomentExportRows(
  moments: readonly CoupleMoment[],
): CoupleMomentExportRow[] {
  if (!Array.isArray(moments) || moments.length > COUPLE_MOMENT_EXPORT_RECORD_LIMIT) {
    throw new Error(`一次最多导出 ${COUPLE_MOMENT_EXPORT_RECORD_LIMIT.toLocaleString()} 条已加载动态。`)
  }
  return moments.map((moment) => ({
    date: momentArchiveDay(moment.created_at) || null,
    author: boundedText(moment.author, 80),
    content: boundedText(moment.content, 500),
    photoCount: countPhotoMetadata(moment),
  }))
}

function clampLimit(limitBytes: number): number {
  if (!Number.isFinite(limitBytes)) return COUPLE_MOMENT_EXPORT_LIMIT_BYTES
  return Math.max(1, Math.min(COUPLE_MOMENT_EXPORT_LIMIT_BYTES, Math.floor(limitBytes)))
}

function safeCsvCell(value: string | number): string {
  const raw = String(value)
  const protectedText = /^[\s؜﻿​‎-‏‪-‮⁦-⁩]*[=+@-]/u.test(raw)
    ? `'${raw}`
    : raw
  return `"${protectedText.replaceAll('"', '""')}"`
}

function serializeRows(
  rows: readonly CoupleMomentExportRow[],
  format: CoupleMomentExportFormat,
  limitBytes: number,
): CoupleMomentExportResult {
  if (format !== 'json' && format !== 'csv') throw new Error('不支持的动态导出格式。')
  if (rows.length > COUPLE_MOMENT_EXPORT_RECORD_LIMIT) {
    throw new Error(`一次最多导出 ${COUPLE_MOMENT_EXPORT_RECORD_LIMIT.toLocaleString()} 条动态。`)
  }
  const limit = clampLimit(limitBytes)
  const chunks: string[] = []
  let bytes = 0
  let contentBytes = 0
  let photoCount = 0

  const append = (chunk: string): void => {
    const size = utf8Bytes(chunk)
    if (bytes + size > limit) throw new CoupleMomentExportTooLargeError(bytes + size, limit)
    chunks.push(chunk)
    bytes += size
  }

  if (format === 'json') {
    append('{"format":"tangwz-couple-moments","version":1,"records":[\n')
    rows.forEach((row, index) => {
      const serialized = JSON.stringify(row)
      append(index ? `,\n${serialized}` : serialized)
      contentBytes += utf8Bytes(row.author) + utf8Bytes(row.content)
      photoCount += row.photoCount
    })
    append('\n]}')
  } else {
    append('﻿"日期","作者","正文","照片数"\r\n')
    rows.forEach((row) => {
      const line = [
        row.date ?? '',
        row.author,
        row.content,
        row.photoCount,
      ].map(safeCsvCell).join(',')
      append(`${line}\r\n`)
      contentBytes += utf8Bytes(row.author) + utf8Bytes(row.content)
      photoCount += row.photoCount
    })
  }

  return {
    text: chunks.join(''),
    summary: {
      format,
      recordCount: rows.length,
      photoCount,
      contentBytes,
      fileBytes: bytes,
      limitBytes: limit,
      maximumBytes: COUPLE_MOMENT_EXPORT_LIMIT_BYTES,
    },
  }
}

/** Preview/export only the supplied local projection; this helper never fetches records. */
export function buildCoupleMomentExport(
  moments: readonly CoupleMoment[],
  format: CoupleMomentExportFormat,
  limitBytes = COUPLE_MOMENT_EXPORT_DEFAULT_BYTES,
): CoupleMomentExportResult {
  const rows = projectCoupleMomentExportRows(moments)
  return serializeRows(rows, format, limitBytes)
}

/** A summary-only call still applies the exact serializer and hard byte bound. */
export function measureCoupleMomentExport(
  moments: readonly CoupleMoment[],
  format: CoupleMomentExportFormat,
  limitBytes = COUPLE_MOMENT_EXPORT_DEFAULT_BYTES,
): CoupleMomentExportSummary {
  return buildCoupleMomentExport(moments, format, limitBytes).summary
}

/** Filename is fixed to a local date and cannot include search text or author data. */
export function coupleMomentExportFilename(format: CoupleMomentExportFormat, date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const extension = format === 'csv' ? 'csv' : 'json'
  return `couple-moments-${year}${month}${day}.${extension}`
}

export function verifyCoupleMomentExportSize(
  text: string,
  expectedBytes: number,
  limitBytes: number,
): boolean {
  if (typeof text !== 'string' || !Number.isSafeInteger(expectedBytes) || expectedBytes < 0) return false
  const size = utf8Bytes(text)
  return size === expectedBytes && size <= clampLimit(limitBytes)
}

export function countCoupleMomentExportTextBytes(value: string): number {
  return utf8Bytes(value)
}
