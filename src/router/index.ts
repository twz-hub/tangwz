import { createRouter, createWebHistory } from 'vue-router'

import HomeView from '@/views/HomeView.vue'
import HubView from '@/views/HubView.vue'
import BlogListView from '@/views/BlogListView.vue'
import CoupleView from '@/views/CoupleView.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import { resolveProfile } from '@/composables/useSiteConfig'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 共同主页（门户）：两个个人主页并列的入口
    { path: '/', name: 'hub', component: HubView, meta: { title: 'Tangwz & Lixq' } },
    // 两个个人主页并列
    { path: '/tangwz', name: 'home', component: HomeView, meta: { profile: 'tangwz' } },
    { path: '/lixq', name: 'lixq-home', component: HomeView, meta: { profile: 'lixq' } },
    // /blog 与 /love 是最高频入口，直接打进首包（都很小），导航零加载；
    // 文章页（markdown-it ~100KB）和后台仍懒加载
    { path: '/blog', name: 'blog', component: BlogListView, meta: { title: 'Blog' } },
    { path: '/blog/:slug', name: 'blog-post', component: () => import('@/views/BlogPostView.vue'), meta: { title: 'Blog' } },
    { path: '/guestbook', name: 'guestbook', component: () => import('@/views/GuestbookView.vue'), meta: { title: '留言板' } },
    { path: '/about', name: 'about', component: () => import('@/views/AboutView.vue'), meta: { title: '关于' } },
    { path: '/admin', name: 'admin', component: () => import('@/views/AdminView.vue'), meta: { title: '后台管理' } },
    { path: '/admin/love', name: 'admin-love', component: () => import('@/views/CoupleAdminView.vue'), meta: { title: '情侣空间管理' } },
    { path: '/love', name: 'love', component: CoupleView, meta: { title: '情侣空间' } },
    { path: '/todos', name: 'todos', component: () => import('@/views/TodosView.vue'), meta: { title: '想做的事' } },
    // 兜底 404：未知路径给一个友好的迷路页
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView, meta: { title: '404' } },
  ],
  scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 },
})

// 个人主页按实例设置标题；共同主页用 meta.title
router.afterEach((to) => {
  document.title = to.meta.title
    ? String(to.meta.title)
    : resolveProfile(to.meta.profile).title
})
