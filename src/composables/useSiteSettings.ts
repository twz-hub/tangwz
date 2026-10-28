import { ref } from 'vue'

import { fetchSiteSettings, type SiteSettings } from '@/lib/api'

/**
 * 系统设置（单行表）：全站共享的响应式副本。
 * App 挂载时 load 一次；/admin 保存后 apply 让全站立即生效。
 */
const settings = ref<SiteSettings | null>(null)
let loaded = false

export async function loadSiteSettings(): Promise<void> {
  if (loaded) return
  try {
    settings.value = await fetchSiteSettings()
    loaded = true
  } catch {
    /* 加载失败允许后续重试，期间继续用 config 默认值 */
  }
}

export function applySiteSettings(s: SiteSettings): void {
  settings.value = s
  loaded = true
}

export function useSiteSettings() {
  return settings
}
