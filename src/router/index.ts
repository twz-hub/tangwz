import { createRouter, createWebHistory } from 'vue-router'

import HomeView from '@/views/HomeView.vue'
import { resolveProfile } from '@/composables/useSiteConfig'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { profile: 'tangwz' } },
    { path: '/lixq', name: 'lixq-home', component: HomeView, meta: { profile: 'lixq' } },
    { path: '/blog', name: 'blog', component: () => import('@/views/BlogListView.vue') },
    { path: '/blog/:slug', name: 'blog-post', component: () => import('@/views/BlogPostView.vue') },
    { path: '/admin', name: 'admin', component: () => import('@/views/AdminView.vue') },
    { path: '/admin/love', name: 'admin-love', component: () => import('@/views/CoupleAdminView.vue') },
    { path: '/love', name: 'love', component: () => import('@/views/CoupleView.vue') },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

// 每个主页实例有自己的标签页标题
router.afterEach((to) => {
  document.title = resolveProfile(to.meta.profile).title
})
