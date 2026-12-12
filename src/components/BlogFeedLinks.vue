<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

const feeds = [
  { name: 'RSS', path: '/feed.xml', type: 'application/rss+xml' },
  { name: 'Atom', path: '/atom.xml', type: 'application/atom+xml' },
]
const notice = ref('')
let resetTimer: ReturnType<typeof setTimeout> | undefined
let alive = true

async function copyFeed(name: string, path: string): Promise<void> {
  const address = `https://www.tangwz.cn${path}`
  let copied = false
  try {
    await navigator.clipboard.writeText(address)
    copied = true
  } catch {
    if (!alive) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const field = document.createElement('textarea')
    field.value = address
    field.readOnly = true
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.append(field)
    try {
      field.select()
      copied = document.execCommand('copy')
    } catch {
      copied = false
    } finally {
      const restoreFocus = document.activeElement === field
      field.remove()
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }
  if (!alive) return
  notice.value = copied ? `${name} 地址已复制` : '复制未成功'
  clearTimeout(resetTimer)
  resetTimer = setTimeout(() => { notice.value = '' }, 3000)
}

onBeforeUnmount(() => { alive = false; clearTimeout(resetTimer) })
</script>

<template>
  <section class="feed-links" aria-label="博客订阅">
    <h2>订阅文章</h2>
    <ul>
      <li v-for="feed in feeds" :key="feed.path">
        <a :href="feed.path" :type="feed.type" :aria-label="`${feed.name} 文章订阅`">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 3a16 16 0 0 1 16 16h-3A13 13 0 0 0 5 6V3zm0 6a10 10 0 0 1 10 10h-3a7 7 0 0 0-7-7V9zm2 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" /></svg>
          <span>{{ feed.name }}</span>
        </a>
        <button type="button" :aria-label="`复制 ${feed.name} 订阅地址`" :title="`复制 ${feed.name} 订阅地址`" @click="copyFeed(feed.name, feed.path)">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm4 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h12v14z" /></svg>
        </button>
      </li>
    </ul>
    <p class="feed-status" role="status" aria-live="polite">{{ notice }}</p>
  </section>
</template>

<style scoped>
.feed-links { min-width: 0; padding-top: var(--blog-space-4); border-top: 1px solid var(--blog-line); color: var(--blog-ink); letter-spacing: 0; }
.feed-links h2 { margin: 0 0 var(--blog-space-2); font-size: 12px; line-height: 1.6; font-weight: 500; color: var(--blog-ink-muted); }
.feed-links ul { list-style: none; padding: 0; margin: 0; }
.feed-links li { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; min-width: 0; }
.feed-links a { display: inline-flex; min-width: 0; min-height: 44px; gap: var(--blog-space-2); align-items: center; color: inherit; text-decoration: none; font: 12px/1.6 var(--blog-font-mono); border-radius: 4px; }
.feed-links a span { overflow-wrap: anywhere; }
.feed-links svg { width: 16px; height: 16px; flex: 0 0 auto; }
.feed-links button { display: inline-flex; width: 44px; height: 44px; align-items: center; justify-content: center; padding: 0; color: inherit; border: 0; border-radius: 4px; background: transparent; cursor: pointer; }
.feed-links a, .feed-links button { touch-action: manipulation; }
.feed-links :is(a, button):active { color: var(--blog-ink-strong); }
@media (hover: hover) {
  .feed-links :is(a, button):hover { color: var(--blog-ink-strong); background: var(--glass-hover); }
}
.feed-links :is(a, button):focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 2px; }
.feed-status { min-height: 20px; margin: var(--blog-space-1) 0 0; color: var(--blog-ink-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
</style>
