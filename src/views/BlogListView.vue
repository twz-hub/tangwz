<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { fetchPosts, type PostSummary } from '@/lib/api'

const router = useRouter()
const posts = ref<PostSummary[]>([])
const loading = ref(true)
const errorText = ref('')

onMounted(async () => {
  try {
    posts.value = (await fetchPosts()).posts
  } catch {
    errorText.value = '文章服务暂时不可用，稍后再来看看。'
  } finally {
    loading.value = false
  }
})

function formatDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

function formatTags(tags: string): string {
  return tags.split(',').map((t) => t.trim()).filter(Boolean).join(' / ')
}
</script>

<template>
  <div class="blog-page">
    <main class="container">
      <RouterLink class="back enter" to="/">← 返回主页</RouterLink>
      <!-- 标题即隐藏管理入口：点 Blog 进后台 -->
      <RouterLink class="blog-title enter-blur" style="--d: 0.1s" to="/admin" aria-label="管理">
        Blog
      </RouterLink>
      <p class="blog-sub enter-blur" style="--d: 0.18s">记录、笔记与随想</p>

      <p v-if="loading" class="state glass enter" style="--d: 0.2s">加载中…</p>
      <p v-else-if="errorText" class="state glass enter" style="--d: 0.2s">{{ errorText }}</p>
      <p v-else-if="posts.length === 0" class="state glass enter" style="--d: 0.2s">还没有文章。</p>
      <ul v-else class="post-list">
        <li
          v-for="(post, index) in posts"
          :key="post.slug"
          class="enter"
          :style="{ '--d': `${0.2 + index * 0.06}s` }"
        >
          <article class="post-card glass" @click="router.push(`/blog/${post.slug}`)">
            <h2 class="post-title">{{ post.title }}</h2>
            <p v-if="post.summary" class="post-summary">{{ post.summary }}</p>
            <p class="post-meta">
              <span>{{ formatDate(post.created_at) }}</span>
              <template v-if="formatTags(post.tags)">
                <span class="meta-dot" aria-hidden="true">·</span>
                <span>{{ formatTags(post.tags) }}</span>
              </template>
            </p>
          </article>
        </li>
      </ul>
    </main>
  </div>
</template>

<style scoped>
.blog-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 6vh 16px 4vh;
}

.container {
  width: min(760px, 100%);
  margin: 0 auto;
  display: grid;
  gap: 20px;
}

.back {
  justify-self: start;
  font-size: 13.5px;
  color: var(--text-dim);
  transition: color 0.2s;
}

.back:hover {
  color: var(--text-strong);
}

/* 标题与站名同款手写体，渐变填充保持一致；整块是隐藏的管理入口 */
.blog-title {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 34px;
  font-weight: 400;
  letter-spacing: 0;
  background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  transition: filter 0.3s;
}

.blog-title:hover {
  filter: brightness(1.25) drop-shadow(0 0 12px rgba(232, 121, 249, 0.4));
}

.blog-sub {
  margin-top: 4px;
  font-size: 14px;
  color: var(--text-dim);
}

.state {
  padding: 26px;
  text-align: center;
  color: var(--text-dim);
}

.inline-link {
  color: var(--accent);
}

.post-list {
  list-style: none;
  display: grid;
  gap: 16px;
}

.post-card {
  padding: 22px 26px;
  cursor: pointer;
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.post-card:hover {
  background: var(--glass-hover);
  transform: translateY(-3px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    0 16px 44px rgba(2, 6, 23, 0.45);
}

.post-title {
  font-size: 19px;
  font-weight: 700;
  color: var(--text-strong);
}

.post-summary {
  margin-top: 8px;
  font-size: 14px;
  color: var(--text-normal);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.post-meta {
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-dot {
  color: var(--text-dim);
}
</style>
