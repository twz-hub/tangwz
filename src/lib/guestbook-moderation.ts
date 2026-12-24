export type ModerationStatus = 'approved' | 'pending' | 'hidden'
export type ModerationRiskLevel = 'clean' | 'low' | 'high'
export type ModerationFilterStatus = 'all' | 'flagged' | 'pending' | 'approved' | 'hidden'

export interface ModerationRuleHit {
  code: string
  label: string
  weight: number
}

export interface MessageAuditResult {
  messageId: number
  riskLevel: ModerationRiskLevel
  score: number
  reasons: ModerationRuleHit[]
  EffectiveStatus: ModerationStatus
  effectiveStatus: ModerationStatus
  isAutoFlagged: boolean
}

export type ModerationStateMap = Record<string, ModerationStatus>

export const MODERATION_STATE_STORAGE_KEY = 'tangwz:guestbook-moderation'
export const MODERATION_HIDE_WALL_STORAGE_KEY = 'tangwz:guestbook-hide-flagged'

export function parseModerationMap(raw: string | null): ModerationStateMap {
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export interface AuditableGuestbookMessage {
  id: number
  nickname: string
  content: string
  created_at: number
}

interface HeuristicRule {
  code: string
  label: string
  weight: number
  pattern: RegExp
}

const HEURISTIC_RULES: readonly HeuristicRule[] = [
  {
    code: 'external_url',
    label: '外链网址',
    weight: 50,
    pattern: /https?:\/\/|www\.|\.[a-z]{2,4}\//i,
  },
  {
    code: 'spam_promotion',
    label: '广告引流',
    weight: 60,
    pattern: /(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领|引流|推广|博彩|赌博)/i,
  },
  {
    code: 'profanity',
    label: '不文明用语',
    weight: 80,
    pattern: /(?:傻逼|操你|妈的|去死|垃圾站|脑残|滚蛋)/i,
  },
  {
    code: 'repetition_flood',
    label: '重复刷屏',
    weight: 30,
    pattern: /(.)\1{6,}/,
  },
  {
    code: 'suspicious_code',
    label: '可疑代码片段',
    weight: 90,
    pattern: /<script|javascript:|onerror=|onload=/i,
  },
]

function isValidModerationStatus(val: unknown): val is ModerationStatus {
  return val === 'approved' || val === 'pending' || val === 'hidden'
}

export function evaluateGuestbookMessage(
  msg: AuditableGuestbookMessage,
  manualState?: ModerationStatus,
): MessageAuditResult {
  const combinedText = `${msg.nickname ?? ''} ${msg.content ?? ''}`.trim()
  const reasons: ModerationRuleHit[] = []
  let rawScore = 0

  for (const rule of HEURISTIC_RULES) {
    if (rule.pattern.test(combinedText)) {
      reasons.push({
        code: rule.code,
        label: rule.label,
        weight: rule.weight,
      })
      rawScore += rule.weight
    }
  }

  const score = Math.min(100, Math.max(0, rawScore))
  const riskLevel: ModerationRiskLevel =
    score >= 60 ? 'high' : score >= 30 ? 'low' : 'clean'
  const isAutoFlagged = score >= 30

  const effectiveStatus: ModerationStatus = isValidModerationStatus(manualState)
    ? manualState
    : riskLevel === 'high'
      ? 'pending'
      : 'approved'

  return {
    messageId: msg.id,
    riskLevel,
    score,
    reasons,
    EffectiveStatus: effectiveStatus,
    effectiveStatus,
    isAutoFlagged,
  }
}

export interface GuestbookAuditSummary {
  total: number
  approved: number
  pending: number
  hidden: number
  flagged: number
}

export function auditGuestbookList(
  messages: ReadonlyArray<AuditableGuestbookMessage>,
  stateMap: ModerationStateMap = {},
): {
  results: Map<number, MessageAuditResult>
  summary: GuestbookAuditSummary
} {
  const results = new Map<number, MessageAuditResult>()
  let approved = 0
  let pending = 0
  let hidden = 0
  let flagged = 0

  for (const msg of messages) {
    const manual = stateMap[String(msg.id)]
    const audit = evaluateGuestbookMessage(msg, manual)
    results.set(msg.id, audit)

    if (audit.EffectiveStatus === 'approved') approved += 1
    else if (audit.EffectiveStatus === 'pending') pending += 1
    else if (audit.EffectiveStatus === 'hidden') hidden += 1

    if (audit.EffectiveStatus === 'pending' || audit.isAutoFlagged) {
      flagged += 1
    }
  }

  return {
    results,
    summary: {
      total: messages.length,
      approved,
      pending,
      hidden,
      flagged,
    },
  }
}

export function filterModeratedMessages<T extends AuditableGuestbookMessage>(
  messages: readonly T[],
  stateMap: ModerationStateMap = {},
  options: { includeHidden?: boolean; includePending?: boolean } = {},
): T[] {
  const includeHidden = options.includeHidden ?? false
  const includePending = options.includePending ?? true

  return messages.filter((msg) => {
    const manual = stateMap[String(msg.id)]
    const audit = evaluateGuestbookMessage(msg, manual)
    if (audit.EffectiveStatus === 'hidden' && !includeHidden) return false
    if (audit.EffectiveStatus === 'pending' && !includePending) return false
    return true
  })
}
