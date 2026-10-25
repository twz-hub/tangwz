<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import MarkdownIt from 'markdown-it'

import { fetchPost, type PostFull } from '@/lib/api'

const route = useRoute()
const post = ref<PostFull | null>(null)
const loading = ref(true)
const errorText = ref('')

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

onMounted(async () => {
  try {
    post.value = await fetchPost(String(route.params.slug))
    document.title = `${post.value.title} · Blog`
  } catch {
    errorText.value = '文章不存在或服务暂时不可用。'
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
  <div class="post-page">
    <main class="container">
      <RouterLink class="back enter" to="/blog">← 返回 Blog</RouterLink>

      <p v-if="loading" class="state glass enter" style="--d: 0.1s">加载中…</p>
      <p v-else-if="errorText" class="state glass enter" style="--d: 0.1s">{{ errorText }}</p>

      <article v-else-if="post" class="post glass enter" style="--d: 0.1s">
        <header class="post-header">
          <h1 class="post-title">{{ post.title }}</h1>
          <p class="post-meta">
            <span>{{ formatDate(post.created_at) }}</span>
            <template v-if="formatTags(post.tags)">
              <span class="meta-dot" aria-hidden="true">·</span>
              <span>{{ formatTags(post.tags) }}</span>
            </template>
          </p>
        </header>
        <!-- markdown-it 已关闭 raw HTML，内容来自自己后台，v-html 安全 -->
        <div class="markdown" v-html="md.render(post.content_md)"></div>
      </article>
    </main>
  </div>
</template>

<style scoped>
.post-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  padding: 6vh 16px 5vh;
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

.state {
  padding: 26px;
  text-align: center;
  color: var(--text-dim);
}

.post {
  padding: 32px 36px 38px;
}

.post-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-strong);
  line-height: 1.4;
}

.post-meta {
  margin-top: 10px;
  padding-bottom: 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12.5px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-dot {
  color: var(--text-dim);
}

/* ---------- 阅读排版 ---------- */
.markdown {
  margin-top: 22px;
  font-size: 15px;
  color: var(--text-normal);
}

.markdown :deep(h1),
.markdown :deep(h2),
.markdown :deep(h3),
.markdown :deep(h4) {
  margin: 28px 0 12px;
  color: var(--text-strong);
  line-height: 1.4;
}

.markdown :deep(h1) {
  font-size: 23px;
}

.markdown :deep(h2) {
  font-size: 20px;
}

.markdown :deep(h3) {
  font-size: 17px;
}

.markdown :deep(p) {
  margin: 12px 0;
  line-height: 1.85;
}

.markdown :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.markdown :deep(ul),
.markdown :deep(ol) {
  margin: 12px 0;
  padding-left: 24px;
  line-height: 1.85;
}

.markdown :deep(blockquote) {
  margin: 16px 0;
  padding: 10px 18px;
  border-left: 3px solid var(--accent);
  border-radius: 0 12px 12px 0;
  background: rgba(129, 140, 248, 0.08);
  color: var(--text-normal);
}

.markdown :deep(code) {
  font-family: Consolas, 'Courier New', monospace;
  font-size: 0.9em;
  background: rgba(2, 6, 23, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 6px;
  padding: 2px 6px;
}

.markdown :deep(pre) {
  margin: 16px 0;
  padding: 16px 18px;
  background: rgba(2, 6, 23, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  overflow-x: auto;
  line-height: 1.7;
}

.markdown :deep(pre code) {
  background: none;
  border: none;
  padding: 0;
}

.markdown :deep(img) {
  max-width: 100%;
  border-radius: 12px;
}

.markdown :deep(hr) {
  margin: 24px 0;
  border: none;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

@media (max-width: 560px) {
  .post {
    padding: 24px 20px 30px;
  }
}
</style>
