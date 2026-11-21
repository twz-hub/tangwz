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
    <h3>订阅文章</h3>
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
.feed-links { min-width: 0; padding-top: 18px; border-top: 1px solid #ffffff12; color: #edf2f3; letter-spacing: 0; }
.feed-links h3 { margin: 0 0 6px; font-size: 12px; line-height: 1.6; font-weight: 500; color: #cbd5da; }
.feed-links ul { list-style: none; padding: 0; margin: 0; }
.feed-links li { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; min-width: 0; }
.feed-links a { display: inline-flex; min-width: 0; min-height: 44px; gap: 9px; align-items: center; color: inherit; text-decoration: none; font-size: 12px; }
.feed-links a span { overflow-wrap: anywhere; }
.feed-links svg { width: 16px; height: 16px; flex: 0 0 auto; }
.feed-links button { display: inline-flex; width: 44px; height: 44px; align-items: center; justify-content: center; padding: 0; color: inherit; border: 0; border-radius: 4px; background: transparent; cursor: pointer; }
.feed-links button:hover, .feed-links a:hover { color: #fff; }
.feed-links button:hover { background: #ffffff0d; }
.feed-links a:focus-visible, .feed-links button:focus-visible { outline: 2px solid #cfdae3; outline-offset: 2px; }
.feed-status { min-height: 17px; margin: 1px 0 0; color: #d3e5d5; font-size: 10px; line-height: 1.7; }
</style>
