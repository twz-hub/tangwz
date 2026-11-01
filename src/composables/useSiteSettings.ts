import { readonly, ref } from 'vue'

import { fetchSiteSettings, type SiteSettings } from '@/lib/api'

/**
 * 系统设置（单行表）：全站共享的响应式副本。
 * App 挂载时 load 一次；/admin 保存后 apply 让全站立即生效。
 */
const settings = ref<SiteSettings | null>(null)
const loaded = ref(false)
let pending: Promise<void> | null = null
let revision = 0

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
      /* 加载失败允许后续重试，期间继续用 config 默认值 */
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
  return settings
}

export function useSiteSettingsReady() {
  return readonly(loaded)
}
