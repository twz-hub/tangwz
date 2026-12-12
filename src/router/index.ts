import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'

import { trackProfileHome } from '@/composables/useProfileHome'
import { pageMetadata } from '@/lib/site-metadata'
import { applyMetadata } from '@/lib/seo'

// 共同门户与个人主页均按需加载；公开入口支持链接意图预取
const lazyViews = {
  hub: () => import('@/views/HubView.vue'),
  home: () => import('@/views/HomeView.vue'),
  'lixq-home': () => import('@/views/HomeView.vue'),
  blog: () => import('@/views/BlogListView.vue'),
  'blog-post': () => import('@/views/BlogPostView.vue'),
  guestbook: () => import('@/views/GuestbookView.vue'),
  about: () => import('@/views/AboutView.vue'),
  todos: () => import('@/views/TodosView.vue'),
  love: () => import('@/views/CoupleView.vue'),
}

const preloaded = new Map<string, Promise<unknown>>()

/** 只预取公开页面的代码，不请求个人数据；失败后下一次导航仍可重试。 */
export function preloadRoute(href: string): void {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return
  let url: URL
  try { url = new URL(href, window.location.href) } catch { return }
  if (url.origin !== window.location.origin) return
  const name = String(router.resolve(url.pathname).name ?? '')
  if (!(name in lazyViews)) return
  const cacheKey = name === 'lixq-home' ? 'home' : name
  if (preloaded.has(cacheKey)) return
  const load = lazyViews[name as keyof typeof lazyViews]()
  preloaded.set(cacheKey, load)
  void load.catch(() => preloaded.delete(cacheKey))
}

async function waitForPage(path: string, hash: string): Promise<void> {
  await nextTick()
  const started = performance.now()
  await new Promise<void>((resolve) => {
    let frame = 0
    const done = (): void => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(done, 15_000)
    const check = (): void => {
      const page = document.querySelector<HTMLElement>('[data-route-path]')
      const ready = page?.dataset.routePath === path
        && !page.matches('.page-enter-active, .page-leave-active')
        && !page.querySelector('.profile-next-enter-active, .profile-next-leave-active, .profile-previous-enter-active, .profile-previous-leave-active')
        && page.dataset.pageLoading !== 'true'
      const movedAway = router.currentRoute.value.path !== path || router.currentRoute.value.hash !== hash
      if (ready || movedAway || performance.now() - started > 15_000) done()
      else frame = requestAnimationFrame(check)
    }
    frame = requestAnimationFrame(check)
  })
}

/**
 * 等 savedPosition 目标位置之上的懒加载图片就绪再恢复坐标：
 * 图片 decode 撑高文档后原先的钳制坐标才有效。带总时长上限，慢图不无限阻塞。
 */
async function settleImagesAbove(top: number): Promise<void> {
  const images = Array.from(document.querySelectorAll<HTMLImageElement>('.markdown img, .post-body img'))
    .filter((img) => !img.complete && img.getBoundingClientRect().top < top + window.innerHeight)
  if (images.length === 0) return
  const deadline = performance.now() + 2500
  await Promise.race([
    Promise.all(images.map((img) => {
      if (img.loading === 'lazy') img.loading = 'eager'
      return img.decode().catch(() => undefined)
    })),
    new Promise((resolve) => setTimeout(resolve, Math.max(0, deadline - performance.now()))),
  ])
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 共同主页（门户）：两个个人主页并列的入口
    { path: '/', name: 'hub', component: lazyViews.hub, meta: { title: 'Tangwz & Lixq' } },
    // 两个个人主页并列
    { path: '/tangwz', name: 'home', component: lazyViews.home, meta: { profile: 'tangwz' } },
    { path: '/lixq', name: 'lixq-home', component: lazyViews['lixq-home'], meta: { profile: 'lixq' } },
    // /blog 与 /love 等公开入口懒加载，链接意图预取可缩短导航等待；
    // 文章页（markdown-it ~100KB）和后台仍懒加载
    { path: '/blog', name: 'blog', component: lazyViews.blog, meta: { title: 'Blog' } },
    { path: '/blog/:slug', name: 'blog-post', component: lazyViews['blog-post'], meta: { title: 'Blog' } },
    { path: '/guestbook', name: 'guestbook', component: lazyViews.guestbook, meta: { title: '留言板' } },
    { path: '/about', name: 'about', component: lazyViews.about, meta: { title: '关于' } },
    { path: '/admin', name: 'admin', component: () => import('@/views/AdminView.vue'), meta: { title: '后台管理' } },
    { path: '/admin/love', name: 'admin-love', component: () => import('@/views/CoupleAdminView.vue'), meta: { title: '情侣空间管理' } },
    { path: '/love', name: 'love', component: lazyViews.love, meta: { title: '情侣空间' } },
    { path: '/nest', name: 'nest', component: () => import('@/views/NestView.vue'), meta: { title: '我们的小窝' } },
    { path: '/todos', name: 'todos', component: lazyViews.todos, meta: { title: '想做的事' } },
    { path: '/trips', name: 'trips', component: () => import('@/views/TravelView.vue'), meta: { title: '一起出发' } },
    { path: '/memories', name: 'memories', component: () => import('@/views/YearbookView.vue'), meta: { title: '年度回忆册' } },
    // 兜底 404：未知路径给一个友好的迷路页
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue'), meta: { title: '404' } },
  ],
  async scrollBehavior(to, from, savedPosition) {
    if (to.path === from.path && to.hash === from.hash && !savedPosition) return false
    await waitForPage(to.path, to.hash)
    if (router.currentRoute.value.path !== to.path || router.currentRoute.value.hash !== to.hash) return false
    window.dispatchEvent(new Event('site:page-ready'))
    // popstate 时 from 必有匹配路由，savedPosition 只可能走这一条恢复路径
    if (savedPosition) {
      // 正文图片懒加载且无尺寸占位：文档还没被图片撑高时坐标会被钳制，恢复位置漂移。
      // 先等目标位置之前的图片就绪（有上限，慢图不无限等）。
      await settleImagesAbove(savedPosition.top ?? 0)
      if (router.currentRoute.value.path !== to.path || router.currentRoute.value.hash !== to.hash) return false
      return { ...savedPosition, behavior: 'instant' }
    }
    if (to.hash) {
      let id: string
      try { id = decodeURIComponent(to.hash.slice(1)) } catch { return { top: 0, behavior: 'instant' } }
      const el = document.getElementById(id)
      // 异步正文和锚点前的图片均由页面就绪状态协调；锚点彻底不存在时回顶，别继承上一页的滚动位置。
      return el ? { el, top: 24, behavior: 'instant' } : { top: 0, behavior: 'instant' }
    }
    return { top: 0, behavior: 'instant' }
  },
})

trackProfileHome(router)

// 个人主页按实例设置标题；共同主页用 meta.title
router.afterEach((to, from) => {
  if (to.path === from.path) return
  applyMetadata(pageMetadata(to.path))
})
