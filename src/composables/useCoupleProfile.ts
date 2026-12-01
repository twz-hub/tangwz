import { ref } from 'vue'

import { fetchCoupleProfile, type CoupleProfile } from '@/lib/api'

/**
 * 情侣空间档案（单行表）：全站共享的响应式副本。
 * 头像在系统设置与情侣槽位两张表各存一份（Worker 写入时双向镜像），
 * 读取方按"本表 || 另表"兜底；这里公开加载一份，供站外页面（Hub/个人主页/博客）兜底使用。
 */
const profile = ref<CoupleProfile | null>(null)
const loaded = ref(false)
let pending: Promise<void> | null = null
let pendingTag: { revision: number } | null = null
let revision = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined

export async function loadCoupleProfile(): Promise<void> {
  if (loaded.value) return
  // 在途请求起始于旧 revision（refresh 刚递增过）时不能直接复用：它的回包会被守卫丢弃，
  // 复用它等于本次 refresh 静默 no-op 且没有任何重试路径——必须作废另起新请求
  if (pending && pendingTag?.revision === revision) return pending
  const startedAtRevision = revision
  const tag: { revision: number } = { revision: startedAtRevision }
  const request = (async () => {
    try {
      const result = await fetchCoupleProfile()
      // 后台保存后的本地值优先于此前发出的 GET（与 useSiteSettings 同款 revision 守卫）
      if (revision === startedAtRevision) {
        if (result) profile.value = result
        loaded.value = true
      }
    } catch {
      // 首屏瞬时失败 30 秒后补一次，避免兜底链整会话缺一环
      if (retryTimer === undefined && revision === startedAtRevision) {
        retryTimer = setTimeout(() => {
          retryTimer = undefined
          void loadCoupleProfile()
        }, 30_000)
      }
    } finally {
      // 只清理自己：迟到回包不能误清新请求的 pending
      if (pendingTag === tag) {
        pending = null
        pendingTag = null
      }
    }
  })()
  pending = request
  pendingTag = tag
  return request
}

/** 后台保存后强制重拉（镜像发生在服务端，本地副本需要同步） */
export async function refreshCoupleProfile(): Promise<void> {
  revision += 1
  loaded.value = false
  await loadCoupleProfile()
}

/** 情侣空间后台保存后直接应用本地已知值，免去一次回包等待 */
export function applyCoupleProfile(p: CoupleProfile): void {
  revision += 1
  profile.value = p
  loaded.value = true
}

export function useCoupleProfile() {
  void loadCoupleProfile()
  return profile
}
