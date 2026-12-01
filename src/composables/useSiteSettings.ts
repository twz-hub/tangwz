import { readonly, ref } from 'vue'

import { fetchSiteSettings, type SiteSettings } from '@/lib/api'

/**
 * 系统设置（单行表）：全站共享的响应式副本。
 * 首个消费者触发加载；/admin 保存后 apply 让全站立即生效。
 */
const settings = ref<SiteSettings | null>(null)
const loaded = ref(false)
let pending: Promise<void> | null = null
let revision = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined

export async function loadSiteSettings(): Promise<void> {
  if (loaded.value) return
  if (pending) return pending
  const startedAtRevision = revision
  pending = (async () => {
    try {
      const result = await fetchSiteSettings()
      // 后台保存后的本地值优先于此前发出的 GET。
      if (revision === startedAtRevision) {
        settings.value = result
        loaded.value = true
      }
    } catch {
      // 首屏瞬时失败若不重试，显式城市/头像会整会话回落 config 默认值：30 秒后补一次
      if (retryTimer === undefined && revision === startedAtRevision) {
        retryTimer = setTimeout(() => {
          retryTimer = undefined
          void loadSiteSettings()
        }, 30_000)
      }
    } finally {
      pending = null
    }
  })()
  return pending
}

export function applySiteSettings(s: SiteSettings): void {
  revision += 1
  settings.value = s
  loaded.value = true
}

export function useSiteSettings() {
  void loadSiteSettings()
  return settings
}

export function useSiteSettingsReady() {
  void loadSiteSettings()
  return readonly(loaded)
}
