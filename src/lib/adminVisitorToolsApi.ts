import { fetchJson } from '@/utils'
import type { CoupleMoment, GuestbookMessage } from './api'
import { ADMIN_MOMENT_PAGE_SIZE } from './adminVisitorTools'

// These cancelable public reads belong only to the explicitly opened admin tools.
// Do not attach the admin credential to public endpoints or traverse history here.
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

export async function readAdminGuestbook(signal: AbortSignal): Promise<GuestbookMessage[]> {
  const data = await fetchJson<{ messages: GuestbookMessage[] }>(
    `${API_BASE}/api/guestbook`, 8000, { signal },
  )
  return data.messages
}

export async function readAdminMomentPage(beforeId: number | undefined, pageSize: number, signal: AbortSignal): Promise<CoupleMoment[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > ADMIN_MOMENT_PAGE_SIZE) {
    throw new RangeError('动态分页条数超出允许范围。')
  }
  const params = new URLSearchParams({ limit: String(pageSize) })
  if (beforeId !== undefined) params.set('before_id', String(beforeId))
  const data = await fetchJson<{ moments: CoupleMoment[] }>(
    `${API_BASE}/api/couple/moments?${params}`, 8000, { signal },
  )
  return data.moments
}
