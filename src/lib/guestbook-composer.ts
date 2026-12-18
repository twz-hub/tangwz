export const GUESTBOOK_NICKNAME_LIMIT = 20
export const GUESTBOOK_CONTENT_LIMIT = 500

export interface GuestbookReplyTarget {
  id: number
  nickname: string
  content: string
}

export interface GuestbookDraftSnapshot {
  rawNickname: string
  rawContent: string
  nickname: string
  content: string
  target: GuestbookReplyTarget | null
  revision: number
}

export type GuestbookSubmitState = 'idle' | 'posting' | 'confirmed' | 'uncertain' | 'rejected'

export interface PreparedGuestbookDraft {
  nickname: string
  content: string
}

export type DraftValidationResult = {
  ok: true
  draft: PreparedGuestbookDraft
} | {
  ok: false
  error: string
}

export interface MentionInsertionResult {
  text: string
  inserted: boolean
  reason: 'inserted' | 'already-present' | 'capacity'
}

export interface GuestbookSubmitFailure {
  kind: 'rate-limit' | 'uncertain' | 'rejected'
  message: string
}

/**
 * 留言接口在 Worker 侧按 JavaScript 字符串长度限制输入；这里也按 UTF-16
 * code unit 计数，避免在页面里宣称能发布而服务端静默截断。
 */
export function prepareGuestbookDraft(nickname: string, content: string): DraftValidationResult {
  const cleanNickname = nickname.trim()
  const cleanContent = content.trim()
  if (!cleanContent) return { ok: false, error: '写点什么再发布吧' }
  if (cleanNickname.length > GUESTBOOK_NICKNAME_LIMIT) {
    return { ok: false, error: `昵称最多 ${GUESTBOOK_NICKNAME_LIMIT} 个字，请删减后再发布` }
  }
  if (cleanContent.length > GUESTBOOK_CONTENT_LIMIT) {
    return { ok: false, error: `留言最多 ${GUESTBOOK_CONTENT_LIMIT} 个字，请删减后再发布` }
  }
  return {
    ok: true,
    draft: {
      nickname: cleanNickname || '匿名',
      content: cleanContent,
    },
  }
}

/**
 * 选中楼中楼目标时只补充可见的 @ 提示，不裁掉访客已经写好的草稿。
 * 目标不会送到后端作为 parent_id；这是给公开普通留言看的上下文提示。
 */
export function insertGuestbookMention(
  current: string,
  nickname: string,
  limit = GUESTBOOK_CONTENT_LIMIT,
): MentionInsertionResult {
  const cleanNickname = nickname.trim() || '匿名'
  const mention = `@${cleanNickname} `
  if (current.startsWith(mention)) {
    return { text: current, inserted: false, reason: 'already-present' }
  }
  const next = `${mention}${current}`
  if (next.length > limit) {
    return { text: current, inserted: false, reason: 'capacity' }
  }
  return { text: next, inserted: true, reason: 'inserted' }
}

export function cloneGuestbookReplyTarget(
  target: GuestbookReplyTarget | null | undefined,
): GuestbookReplyTarget | null {
  if (!target) return null
  return { id: target.id, nickname: target.nickname, content: target.content }
}

export function sameGuestbookReplyTarget(
  left: GuestbookReplyTarget | null | undefined,
  right: GuestbookReplyTarget | null | undefined,
): boolean {
  if (!left || !right) return left === right
  return left.id === right.id && left.nickname === right.nickname && left.content === right.content
}

export function sameGuestbookDraft(
  snapshot: GuestbookDraftSnapshot,
  current: { nickname: string; content: string; target: GuestbookReplyTarget | null; revision: number },
): boolean {
  return snapshot.revision === current.revision &&
    snapshot.rawNickname === current.nickname &&
    snapshot.rawContent === current.content &&
    sameGuestbookReplyTarget(snapshot.target, current.target)
}

export function findGuestbookSensitiveHints(nickname: string, content: string): string[] {
  const text = `${nickname} ${content}`.trim()
  if (!text) return []
  const terms: Array<{ label: string; pattern: RegExp }> = [
    { label: '外链网址', pattern: /https?:\/\/|www\./i },
    { label: '引流/广告词', pattern: /(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领)/i },
    { label: '不文明用语', pattern: /(?:傻逼|操你|妈的|去死|垃圾站)/i },
  ]
  return terms.filter((item) => item.pattern.test(text)).map((item) => item.label)
}

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('status' in error)) return null
  const value = (error as { status?: unknown }).status
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message.trim() ? error.message : '发布失败，请检查网络后再试'
}

/**
 * 429 的响应结果确定是服务端拒绝；网络/超时和 5xx 不能证明 POST 没有落库，
 * 所以提示先确认，而不是让页面自动重复发布同一段文字。
 */
export function classifyGuestbookSubmitFailure(error: unknown): GuestbookSubmitFailure {
  const status = errorStatus(error)
  if (status === 429) {
    return {
      kind: 'rate-limit',
      message: '发布太频繁啦，草稿已保留；稍后可以从这里继续。',
    }
  }
  if (status === null || status >= 500 || status === 408 || status === 504) {
    return {
      kind: 'uncertain',
      message: '暂时无法确认留言是否发布成功。草稿已保留，请先刷新公开留言，再决定是否重新发布。',
    }
  }
  return { kind: 'rejected', message: errorMessage(error) }
}

export function describeGuestbookReplyTarget(target: GuestbookReplyTarget | null): string {
  return target ? `回应 @${target.nickname}` : '留言内容'
}

export function describeGuestbookPublishSuccess(
  target: GuestbookReplyTarget | null,
  draftChanged: boolean,
  refreshSucceeded: boolean,
): string {
  const kind = target ? '公开回应' : '公开留言'
  if (!refreshSucceeded) {
    return draftChanged
      ? `${kind}已提交；你正在编辑的新草稿已保留，列表暂未刷新。`
      : `${kind}已提交，列表暂未刷新。`
  }
  return draftChanged
    ? `${kind}已发布；你正在编辑的新草稿已保留。`
    : `${kind}已发布。`
}
