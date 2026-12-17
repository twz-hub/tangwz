import type { CoupleMoment } from './api'

export const ADMIN_MOMENT_PAGE_SIZE = 20

/**
 * Keep only fields needed by the management archive. The public endpoint's
 * existing response also contains image data; this projection retains counts,
 * never image URLs or data URLs, and enforces a strictly descending page.
 */
export function projectAdminMomentPage(
  page: readonly CoupleMoment[],
  alreadyLoaded: ReadonlySet<number>,
  beforeId?: number,
): CoupleMoment[] {
  if (!Array.isArray(page) || page.length > ADMIN_MOMENT_PAGE_SIZE) {
    throw new Error('动态分页返回异常，请收起后重新读取。')
  }
  const pageIds = new Set<number>()
  const projected: CoupleMoment[] = []
  let previousId = beforeId ?? Number.POSITIVE_INFINITY
  for (const item of page) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0
      || item.id >= previousId
      || pageIds.has(item.id)
      || typeof item.author !== 'string'
      || typeof item.content !== 'string'
      || typeof item.created_at !== 'number') {
      throw new Error('动态分页返回异常，请收起后重新读取。')
    }
    pageIds.add(item.id)
    previousId = item.id
    if (alreadyLoaded.has(item.id)) continue
    projected.push({
      id: item.id,
      author: item.author,
      content: item.content,
      created_at: item.created_at,
      images: Array.isArray(item.images)
        ? item.images.filter((image: unknown) => typeof image === 'string' && image.trim().length > 0)
          .map(() => 'photo-count-only')
        : [],
    })
  }
  return projected
}
