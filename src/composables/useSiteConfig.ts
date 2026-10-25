import { inject, type InjectionKey } from 'vue'

import { lixqConfig, tangwzConfig, type SiteConfig } from '@/config'

export type ProfileKey = 'tangwz' | 'lixq'

const SITE_CONFIG_KEY: InjectionKey<SiteConfig> = Symbol('site-config')
export const PROFILE_KEY: InjectionKey<string> = Symbol('profile-key')

/** 按路由 meta 里的 profile key 解析对应实例配置 */
export function resolveProfile(key: unknown): SiteConfig {
  return key === 'lixq' ? lixqConfig : tangwzConfig
}

/** 组件内获取当前主页实例的配置；未注入时（如单独渲染）回退 Tangwz */
export function useSiteConfig(): SiteConfig {
  return inject(SITE_CONFIG_KEY, tangwzConfig)
}

export { SITE_CONFIG_KEY }
