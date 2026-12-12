<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'

import Backdrop from '@/components/Backdrop.vue'
import ErrorBoundary from '@/components/ErrorBoundary.vue'
import { preloadRoute } from '@/router'

const route = useRoute()
let keyboardNavigation = false
let focusPending = false

watch(() => route.path, (_path, previous) => {
  focusPending = Boolean(previous) && keyboardNavigation
})

function focusContent(): void {
  const main = document.querySelector<HTMLElement>('[data-route-path]:is(main), [data-route-path] main')
  if (!main) return
  main.id ||= 'main-content'
  main.tabIndex = -1
  main.focus({ preventScroll: true })
  main.scrollIntoView({ block: 'start', behavior: 'instant' })
}

function prepareMainContent(): HTMLElement | null {
  const main = document.querySelector<HTMLElement>('[data-route-path]:is(main), [data-route-path] main')
  if (main) {
    main.id ||= 'main-content'
    main.tabIndex = -1
  }
  return main
}

function finishNavigation(): void {
  const main = prepareMainContent()
  if (!focusPending || !main || document.querySelector('[data-page-loading="true"], .page-enter-active, .profile-next-enter-active, .profile-previous-enter-active')) return
  focusPending = false
  const active = document.activeElement
  if (active && active !== document.body && active !== document.documentElement) return
  const heading = main?.querySelector<HTMLElement>('h1') ?? main
  if (heading) {
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') keyboardNavigation = true
}

function onPointerDown(event: PointerEvent): void {
  keyboardNavigation = false
  onLinkIntent(event)
}

function onLinkIntent(event: Event): void {
  const link = (event.target as Element | null)?.closest?.('a[href]')
  if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.hasAttribute('download')) return
  preloadRoute(link.href)
}

// 指针光泽跟随：限制到每帧一次，避免高频 pointermove 触发重复布局计算。
let pointerFrame: number | undefined
let pendingPointer: PointerEvent | null = null
let pointerEffects: MediaQueryList | undefined

function onPointerMove(event: PointerEvent): void {
  if (event.pointerType !== 'mouse' || !pointerEffects?.matches) return
  if (!(event.target instanceof Element) || !event.target.closest('.spotlight')) return
  pendingPointer = event
  if (pointerFrame !== undefined) return
  pointerFrame = window.requestAnimationFrame(() => {
    pointerFrame = undefined
    const current = pendingPointer
    pendingPointer = null
    if (!current) return
    const target = (current.target as HTMLElement | null)?.closest?.('.spotlight')
    if (!(target instanceof HTMLElement)) return
    const rect = target.getBoundingClientRect()
    target.style.setProperty('--mx', `${current.clientX - rect.left}px`)
    target.style.setProperty('--my', `${current.clientY - rect.top}px`)
  })
}

onMounted(() => {
  void nextTick(prepareMainContent)
  pointerEffects = window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)')
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('pointerover', onLinkIntent, { passive: true })
  window.addEventListener('focusin', onLinkIntent)
  window.addEventListener('site:page-ready', finishNavigation)
})
onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('pointerdown', onPointerDown)
  window.removeEventListener('pointerover', onLinkIntent)
  window.removeEventListener('focusin', onLinkIntent)
  window.removeEventListener('site:page-ready', finishNavigation)
  if (pointerFrame !== undefined) window.cancelAnimationFrame(pointerFrame)
})
</script>

<template>
  <Backdrop />
  <a class="skip-link" href="#main-content" @click.prevent="focusContent">跳到主要内容</a>
  <ErrorBoundary>
    <RouterView v-slot="{ Component, route }">
      <Transition name="page" mode="out-in" @after-enter="finishNavigation">
        <component
          :is="Component"
          :key="route.meta.profile ? 'personal-home' : String(route.name ?? route.path)"
          :data-route-path="route.path"
          @vue:mounted="prepareMainContent"
        />
      </Transition>
    </RouterView>
  </ErrorBoundary>
</template>
