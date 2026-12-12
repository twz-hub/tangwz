<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

/**
 * 回到顶部按钮：顶部哨兵离开视口时出现。
 * 用 IntersectionObserver 而不是 scroll 事件（部分内嵌浏览器不为程序化滚动派发事件）。
 * 哨兵绝对定位于页面根（各页根都是 position: relative），组件放在根级容器内即可。
 */
const sentinel = ref<HTMLElement>()
const visible = ref(false)
let observer: IntersectionObserver | undefined

onMounted(() => {
  if (!sentinel.value) return
  observer = new IntersectionObserver(([entry]) => {
    visible.value = !entry.isIntersecting
  }, { rootMargin: '240px 0px 0px 0px' })
  observer.observe(sentinel.value)
})

onUnmounted(() => observer?.disconnect())

function backToTop(): void {
  const page = sentinel.value?.closest('main') ?? sentinel.value?.parentElement
  const target = page?.querySelector<HTMLElement>('h1') ?? page
  if (target) {
    const temporaryTabIndex = !target.hasAttribute('tabindex')
    if (temporaryTabIndex) target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
    if (temporaryTabIndex) target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true })
  }
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  window.scrollTo({ top: 0, behavior })
}
</script>

<template>
  <div ref="sentinel" class="top-sentinel" aria-hidden="true"></div>
  <Transition name="top-btn">
    <button v-if="visible" class="back-top" type="button" aria-label="回到顶部" title="回到顶部" @click="backToTop">
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  </Transition>
</template>

<style scoped>
.top-sentinel {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
}

.back-top {
  position: fixed;
  right: 26px;
  bottom: calc(30px + env(safe-area-inset-bottom, 0px));
  z-index: 50;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(15, 23, 42, 0.55);
  color: var(--text-normal);
  display: grid;
  place-items: center;
  cursor: pointer;
  touch-action: manipulation;
}

.back-top:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .back-top:hover {
    background: rgba(129, 140, 248, 0.25);
    color: var(--text-strong);
  }
}

.back-top:active {
  transform: scale(0.94);
}

@media (max-width: 540px) {
  .back-top {
    right: max(16px, env(safe-area-inset-right, 0px));
    bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .back-top,
  .top-btn-enter-from,
  .top-btn-leave-to {
    transform: none;
  }
}
</style>
