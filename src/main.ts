import { createApp, type Directive } from 'vue'

// 站名手写字体（自托管，OFL 许可，随构建部署）
import '@fontsource/pacifico/latin.css'

import App from './App.vue'
import { tilt } from './directives/tilt'
import { router } from './router'
import './style.css'

/**
 * v-reveal：滚动显现。元素进入视口时从下 18px 淡入浮起。
 * 列表错峰用 style="--rd: 0.1s"。系统"减少动态效果"时 CSS 侧直接取消。
 */
interface RevealElement extends HTMLElement {
  _revealIO?: IntersectionObserver
  _revealFrame?: number
  _revealTimer?: number
}

const reveal: Directive<RevealElement> = {
  mounted(el) {
    el.classList.add('reveal')
    let shown = false
    const show = (): void => {
      if (shown) return
      shown = true
      el.classList.add('is-visible')
      el._revealIO?.disconnect()
      if (el._revealTimer !== undefined) window.clearTimeout(el._revealTimer)
    }
    // 首屏内元素：等两帧让初始态渲染好再浮现（保留过渡）
    if (el.getBoundingClientRect().top < window.innerHeight) {
      el._revealFrame = requestAnimationFrame(() => {
        el._revealFrame = requestAnimationFrame(show)
      })
      el._revealTimer = window.setTimeout(show, 150)
      return
    }
    if (!('IntersectionObserver' in window)) {
      show()
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) show()
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    )
    io.observe(el)
    el._revealIO = io
    // 极端兜底：IO 长时间未回调（如后台标签页）也保证内容可见
    el._revealTimer = window.setTimeout(show, 6000)
  },
  unmounted(el) {
    el._revealIO?.disconnect()
    if (el._revealTimer !== undefined) window.clearTimeout(el._revealTimer)
    if (el._revealFrame !== undefined) window.cancelAnimationFrame(el._revealFrame)
  },
}

createApp(App).use(router).directive('reveal', reveal).directive('tilt', tilt).mount('#app')
