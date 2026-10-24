import { createRouter, createWebHistory } from 'vue-router'

import HomeView from '@/views/HomeView.vue'
import HubView from '@/views/HubView.vue'
import { resolveProfile } from '@/composables/useSiteConfig'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 共同主页（门户）：两个个人主页并列的入口
    { path: '/', name: 'hub', component: HubView, meta: { title: 'Tangwz & Lixq' } },
    // 两个个人主页并列
    { path: '/tangwz', name: 'home', component: HomeView, meta: { profile: 'tangwz' } },
    { path: '/lixq', name: 'lixq-home', component: HomeView, meta: { profile: 'lixq' } },
    { path: '/blog', name: 'blog', component: () => import('@/views/BlogListView.vue'), meta: { title: 'Blog' } },
    { path: '/blog/:slug', name: 'blog-post', component: () => import('@/views/BlogPostView.vue') },
    { path: '/guestbook', name: 'guestbook', component: () => import('@/views/GuestbookView.vue') },
    { path: '/about', name: 'about', component: () => import('@/views/AboutView.vue') },
    { path: '/admin', name: 'admin', component: () => import('@/views/AdminView.vue') },
    { path: '/admin/love', name: 'admin-love', component: () => import('@/views/CoupleAdminView.vue') },
    { path: '/love', name: 'love', component: () => import('@/views/CoupleView.vue') },
    { path: '/expenses', name: 'expenses', component: () => import('@/views/ExpensesView.vue'), meta: { title: '共同记账' } },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

// 个人主页按实例设置标题；共同主页用 meta.title
router.afterEach((to) => {
  document.title = to.meta.title
    ? String(to.meta.title)
    : resolveProfile(to.meta.profile).title
})
