import { computed, ref } from 'vue'
import type { Router } from 'vue-router'

import type { ProfileKey } from '@/composables/useSiteConfig'

const STORAGE_KEY = 'tangwz:home-profile'
const trackedRouters = new WeakSet<Router>()

function isProfile(value: unknown): value is ProfileKey {
  return value === 'tangwz' || value === 'lixq'
}

function readProfile(): ProfileKey | undefined {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY)
    return isProfile(stored) ? stored : undefined
  } catch {
    return undefined
  }
}

const profile = ref<ProfileKey | undefined>(readProfile())
const homePath = computed(() => profile.value ? `/${profile.value}` : '/')

function rememberProfile(value: unknown): void {
  if (!isProfile(value)) return
  profile.value = value
  try {
    window.sessionStorage.setItem(STORAGE_KEY, value)
  } catch {
    // This tab can still return to its personal home when storage is blocked.
  }
}

export function trackProfileHome(router: Router): void {
  if (trackedRouters.has(router)) return
  trackedRouters.add(router)
  rememberProfile(router.currentRoute.value.meta.profile)
  router.afterEach((to, _from, failure) => {
    if (!failure) rememberProfile(to.meta.profile)
  })
}

export function useProfileHome() {
  return { homePath }
}
