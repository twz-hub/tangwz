import type { CoupleTodo } from './api.ts'

export type TodoExportFormat = 'json' | 'csv'
export const TODO_EXPORT_MAX_SOURCE = 2_000
export const TODO_EXPORT_MAX_RECORDS = 500
export const TODO_EXPORT_MAX_BYTES = 500_000
export const TODO_EXPORT_LIMITS = [100_000, 250_000, TODO_EXPORT_MAX_BYTES] as const

export interface TodoExportOptions {
  includeCreatedDate: boolean
  includeLocalSchedule: boolean
}

export interface TodoExportReminder {
  dueAt?: string
  priority?: 'normal' | 'medium' | 'high'
}

export interface TodoExportRow {
  content: string
  author: 'tangwz' | 'lixq'
  done: boolean
  createdDate?: string | null
  localDueAt?: string | null
  localPriority?: 'normal' | 'medium' | 'high'
}

export interface TodoExportSummary {
  recordCount: number
  pendingCount: number
  doneCount: number
  unavailableDates: number
  fileBytes: number
}

export interface TodoExportResult {
  text: string
  summary: TodoExportSummary
}

const encoder = new TextEncoder()

export function todoExportBytes(text: string): number {
  return encoder.encode(text).byteLength
}

function validateOptions(options: TodoExportOptions): void {
  if (!options || typeof options.includeCreatedDate !== 'boolean'
    || typeof options.includeLocalSchedule !== 'boolean') {
    throw new Error('导出字段设置无效，请重新选择。')
  }
}

function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  if (year < 1000 || year > 9999) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

/** A local, timezone-free reminder is not a UTC instant or a recurring event. */
export function todoExportLocalDueAt(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 19) return null
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value)
  if (!match || !validDay(match[1]!)) return null
  if (match[2] !== undefined && (Number(match[2]) > 23 || Number(match[3]) > 59
    || Number(match[4] ?? 0) > 59)) return null
  return value
}

function localCreatedDate(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return validDay(key) ? key : null
}

/** Only selected, currently supplied records are projected; unknown IDs never widen scope. */
export function projectTodoExportRows(
  todos: readonly CoupleTodo[],
  selectedIds: readonly number[],
  options: TodoExportOptions,
  reminders: Readonly<Record<string, TodoExportReminder | undefined>> = {},
): TodoExportRow[] {
  validateOptions(options)
  if (!Array.isArray(todos) || todos.length > TODO_EXPORT_MAX_SOURCE) {
    throw new Error(`当前筛选最多支持 ${TODO_EXPORT_MAX_SOURCE} 项；请先缩小筛选范围。`)
  }
  if (!Array.isArray(selectedIds) || selectedIds.length === 0
    || selectedIds.length > TODO_EXPORT_MAX_RECORDS) {
    throw new Error(`请明确选择 1–${TODO_EXPORT_MAX_RECORDS} 项，不会将空选择扩大为全部。`)
  }
  const wanted = new Set<number>()
  for (const id of selectedIds) {
    if (!Number.isSafeInteger(id) || id <= 0 || wanted.has(id)) {
      throw new Error('选择包含无效或重复事项，请重新勾选。')
    }
    wanted.add(id)
  }
  const sourceIds = new Set<number>()
  const rows: TodoExportRow[] = []
  for (const todo of todos) {
    if (!todo || !Number.isSafeInteger(todo.id) || todo.id <= 0 || sourceIds.has(todo.id)) {
      throw new Error('当前事项身份无效或重复，已暂停导出。')
    }
    sourceIds.add(todo.id)
    if (!wanted.has(todo.id)) continue
    if (typeof todo.content !== 'string' || todo.content.length > 4_000
      || Array.from(todo.content).length > 1_000 || typeof todo.done !== 'boolean'
      || (todo.author !== 'tangwz' && todo.author !== 'lixq')) {
      throw new Error('所选事项字段无效或正文过长；不会静默裁切导出。')
    }
    const row: TodoExportRow = { content: todo.content, author: todo.author, done: todo.done }
    if (options.includeCreatedDate) row.createdDate = localCreatedDate(todo.created_at)
    if (options.includeLocalSchedule) {
      const reminder = reminders[String(todo.id)]
      row.localDueAt = todoExportLocalDueAt(reminder?.dueAt)
      row.localPriority = reminder?.priority === 'high' || reminder?.priority === 'medium'
        ? reminder.priority : 'normal'
    }
    rows.push(row)
  }
  if (rows.length !== wanted.size) throw new Error('部分所选事项已不在当前筛选中，请重新勾选。')
  return rows
}

function csvCell(value: string): string {
  // Prefix formula-like cells even after whitespace, invisible and bidi formatting controls.
  const safe = /^[\s\u0000-\u001f\u007f؜​-‏‪-‮⁠-⁯﻿]*[=+@-]/u.test(value)
    ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

/** Exact, bounded serialization shared by the preview and the explicit download. */
export function buildTodoExport(
  todos: readonly CoupleTodo[],
  selectedIds: readonly number[],
  format: TodoExportFormat,
  options: TodoExportOptions,
  reminders: Readonly<Record<string, TodoExportReminder | undefined>> = {},
  byteLimit = 250_000,
): TodoExportResult {
  if (format !== 'json' && format !== 'csv') throw new Error('不支持的导出格式。')
  if (!Number.isSafeInteger(byteLimit) || byteLimit < 1 || byteLimit > TODO_EXPORT_MAX_BYTES) {
    throw new Error('文件大小上限无效，单次硬上限为 500 KB。')
  }
  const rows = projectTodoExportRows(todos, selectedIds, options, reminders)
  const chunks: string[] = []
  const summary: TodoExportSummary = {
    recordCount: rows.length, pendingCount: 0, doneCount: 0, unavailableDates: 0, fileBytes: 0,
  }
  function append(text: string): void {
    const bytes = todoExportBytes(text)
    if (summary.fileBytes + bytes > byteLimit) throw new Error('文件超过所选大小上限；请减少勾选事项或提高本机上限。')
    summary.fileBytes += bytes
    chunks.push(text)
  }
  if (format === 'json') {
    append('{"format":"tangwz-todos-selection","version":1,"records":[\n')
  } else {
    const headers = ['正文', '创建者', '完成状态']
    if (options.includeCreatedDate) headers.push('创建日期（访客本地）')
    if (options.includeLocalSchedule) headers.push('本机到期安排（无时区）', '本机优先级')
    append(`﻿${headers.map(csvCell).join(',')}\r\n`)
  }
  rows.forEach((row, index) => {
    if (row.done) summary.doneCount++
    else summary.pendingCount++
    if (options.includeCreatedDate && row.createdDate === null) summary.unavailableDates++
    if (options.includeLocalSchedule && row.localDueAt === null) summary.unavailableDates++
    if (format === 'json') {
      append(`${index ? ',\n' : ''}${JSON.stringify(row)}`)
    } else {
      const cells = [row.content, row.author, row.done ? '已完成' : '待完成']
      if (options.includeCreatedDate) cells.push(row.createdDate ?? '')
      if (options.includeLocalSchedule) cells.push(row.localDueAt ?? '', row.localPriority ?? 'normal')
      append(`${cells.map(csvCell).join(',')}\r\n`)
    }
  })
  if (format === 'json') append('\n]}\n')
  return { text: chunks.join(''), summary }
}

export function todoExportFilename(format: TodoExportFormat): string {
  if (format !== 'json' && format !== 'csv') throw new Error('不支持的导出格式。')
  return `todos-selection.${format}`
}
