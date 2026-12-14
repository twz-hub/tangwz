<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, useId, type Component } from 'vue'

// Use the actual page origin, not a canonical host, <base>, query or caller-supplied URL.
let origin = ''
try {
  const page = new URL(window.location.href)
  if (page.protocol === 'https:' || page.protocol === 'http:') origin = page.origin
} catch { /* No usable web origin: leave manual addresses unavailable. */ }
const feeds = [
  { name: 'RSS', path: '/feed.xml', type: 'application/rss+xml' },
  { name: 'Atom', path: '/atom.xml', type: 'application/atom+xml' },
].map(feed => ({ ...feed, address: origin ? new URL(feed.path, origin).href : '' }))
const id = useId()
const notice = ref('')
const copying = ref(false)
const helpOpen = ref(false)
let alive = true

async function copyFeed(feed: typeof feeds[number]): Promise<void> {
  // Serialize writes: a slow earlier clipboard write cannot overtake a newer one.
  if (!alive || copying.value || !feed.address) return
  copying.value = true
  notice.value = `正在复制 ${feed.name} 地址…`
  try {
    await navigator.clipboard.writeText(feed.address)
    if (alive) notice.value = `${feed.name} 地址已复制，请粘贴到阅读器中添加订阅。`
  } catch {
    if (!alive) return
    helpOpen.value = true
    notice.value = '自动复制未成功，请在下方选择地址后手动复制。'
    // Never steal focus/selection after an asynchronous permission prompt or rejection.
  } finally {
    if (alive) copying.value = false
  }
}

function selectAddress(event: Event): void {
  if (!alive) return
  const field = event.currentTarget
  if (field instanceof HTMLInputElement) {
    field.focus({ preventScroll: true })
    field.select()
  }
}

function syncHelp(event: Event): void {
  if (alive && event.currentTarget instanceof HTMLDetailsElement) helpOpen.value = event.currentTarget.open
}

const subscriptionDetails = ref<HTMLDetailsElement>()
const subscriptionOpen = ref(false)
const subscriptionPanel = shallowRef<Component>()
const subscriptionLoading = ref(false)
const subscriptionError = ref(false)
const subscriptionRetry = ref<HTMLButtonElement>()
let subscriptionRevision = 0

async function syncSubscription(): Promise<void> {
  subscriptionOpen.value = subscriptionDetails.value?.open === true
  if (!subscriptionOpen.value) {
    subscriptionRevision++
    subscriptionLoading.value = false
    return
  }
  if (subscriptionPanel.value || subscriptionLoading.value) return
  const revision = ++subscriptionRevision
  subscriptionLoading.value = true
  subscriptionError.value = false
  try {
    const panel = (await import('@/components/BlogSubscriptionPanel.vue')).default
    if (alive && subscriptionOpen.value && revision === subscriptionRevision) subscriptionPanel.value = panel
  } catch {
    if (alive && subscriptionOpen.value && revision === subscriptionRevision) {
      subscriptionError.value = true
      subscriptionLoading.value = false
      await nextTick()
      if (alive && subscriptionOpen.value && revision === subscriptionRevision &&
          document.activeElement === subscriptionDetails.value?.querySelector('summary')) {
        subscriptionRetry.value?.focus({ preventScroll: true })
      }
    }
  } finally {
    if (alive && revision === subscriptionRevision) subscriptionLoading.value = false
  }
}

function closeSubscription(): void {
  const details = subscriptionDetails.value
  if (!details) return
  details.open = subscriptionOpen.value = false
  details.querySelector('summary')?.focus({ preventScroll: true })
}

onBeforeUnmount(() => { alive = false; subscriptionRevision++ })
</script>

<template>
  <section class="feed-links" aria-label="博客订阅">
    <h2>订阅文章</h2>
    <p class="feed-description">最近 40 篇公开文章摘要，不含全文或全部历史。订阅文件由阅读器按需读取；本页不会请求订阅源，也不会判断最后更新时间。</p>
    <ul>
      <li v-for="feed in feeds" :key="feed.path">
        <a :href="feed.address || feed.path" :type="feed.type" :aria-label="`${feed.name} 文章订阅`">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 3a16 16 0 0 1 16 16h-3A13 13 0 0 0 5 6V3zm0 6a10 10 0 0 1 10 10h-3a7 7 0 0 0-7-7V9zm2 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" /></svg>
          <span>{{ feed.name }}</span>
        </a>
        <button type="button" :disabled="copying || !feed.address" :aria-label="`复制 ${feed.name} 订阅地址`" :title="`复制 ${feed.name} 订阅地址`" @click="copyFeed(feed)">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm4 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h12v14z" /></svg>
        </button>
      </li>
    </ul>
    <details ref="subscriptionDetails" @toggle="syncSubscription">
      <summary>订阅选项与 OPML 导出</summary>
      <component :is="subscriptionPanel" v-if="subscriptionOpen && subscriptionPanel" :open="subscriptionOpen" @close="closeSubscription" />
      <div v-else-if="subscriptionOpen && subscriptionLoading" class="subscription-skeleton" role="status" aria-live="polite" aria-busy="true">
        <span class="sr-only">正在加载订阅选项…</span>
        <span aria-hidden="true"></span>
        <span aria-hidden="true"></span>
        <span aria-hidden="true"></span>
      </div>
      <div v-else-if="subscriptionOpen && subscriptionError" class="subscription-error" role="alert">
        <p class="feed-description">订阅选项暂时没有加载成功。RSS / Atom 链接仍可直接使用。</p>
        <button ref="subscriptionRetry" class="subscription-retry" type="button" @click="syncSubscription">重新加载订阅选项</button>
      </div>
    </details>
    <details :open="helpOpen" @toggle="syncHelp">
      <summary>如何订阅 / 手动复制</summary>
      <ol class="feed-help">
        <li>阅读器支持 RSS 就选 RSS；也可选 Atom，两者是同一批文章，选一种即可。</li>
        <li>复制地址，在你使用的阅读器中选择“添加订阅”，粘贴地址后按阅读器提示完成。</li>
        <li>直接打开链接可能显示 XML，这是正常的订阅文件，不是文章页面。</li>
      </ol>
      <p class="feed-description">复制失败时，点击下方地址全选，再用 Ctrl/Cmd+C 或手机的复制菜单。</p>
      <label v-for="feed in feeds" :key="feed.path" class="feed-manual" :for="`${id}-${feed.name}`">
        {{ feed.name }} 订阅地址
        <input :id="`${id}-${feed.name}`" type="text" :value="feed.address" readonly spellcheck="false" autocomplete="off" @click="selectAddress" />
      </label>
      <p v-if="!origin" class="feed-description">当前页面没有可用的 HTTP(S) 地址，请在网站页面中打开订阅入口。</p>
      <p class="feed-description">仅提供已发布文章的摘要，不含草稿或私密内容。本站不代办订阅，也无法确认阅读器是否添加成功，请在阅读器中查看。</p>
    </details>
    <p class="feed-status" role="status" aria-live="polite">{{ notice }}</p>
  </section>
</template>

<style scoped>
.feed-links { min-width: 0; padding-top: var(--blog-space-4); border-top: 1px solid var(--blog-line); color: var(--blog-ink); letter-spacing: 0; }
.feed-links h2 { margin: 0 0 var(--blog-space-2); font-size: 12px; line-height: 1.6; font-weight: 500; color: var(--blog-ink-muted); }
.feed-links ul { list-style: none; padding: 0; margin: 0; }
.feed-links ul > li { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; min-width: 0; }
.feed-links a { display: inline-flex; min-width: 0; min-height: 44px; gap: var(--blog-space-2); align-items: center; color: inherit; text-decoration: none; font: 12px/1.6 var(--blog-font-mono); border-radius: 4px; }
.feed-links a span { overflow-wrap: anywhere; }
.feed-links svg { width: 16px; height: 16px; flex: 0 0 auto; }
.feed-links button { display: inline-flex; width: 44px; height: 44px; align-items: center; justify-content: center; padding: 0; color: inherit; border: 0; border-radius: 4px; background: transparent; cursor: pointer; }
.feed-links button:disabled { opacity: 0.5; cursor: default; }
.feed-links a, .feed-links button, .feed-links summary { touch-action: manipulation; }
.feed-links :is(a, button):active { color: var(--blog-ink-strong); }
@media (hover: hover) {
  .feed-links :is(a, button:not(:disabled), summary):hover { color: var(--blog-ink-strong); background: var(--glass-hover); }
}
.feed-links :is(a, button):focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 2px; }
.feed-links :is(summary, input):focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 2px; }
.feed-links summary { min-height: 44px; padding-block: 10px; box-sizing: border-box; cursor: pointer; font-size: 12px; line-height: 24px; }
.feed-description, .feed-help, .feed-manual { margin: 0 0 var(--blog-space-2); font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
.feed-description { color: var(--blog-ink-muted); }
.feed-help { padding-left: 1.4em; }
.feed-help li + li { margin-top: var(--blog-space-2); }
.feed-manual { display: block; }
.feed-manual input { display: block; box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; padding: 8px; color: var(--blog-ink); background: transparent; border: 1px solid var(--blog-line); border-radius: 4px; font: 12px/1.6 var(--blog-font-mono); }
.feed-status { min-height: 20px; margin: var(--blog-space-1) 0 0; color: var(--blog-ink-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.subscription-skeleton { display: grid; gap: 8px; min-width: 0; padding-block: 10px; }
.subscription-skeleton > span:not(.sr-only) { display: block; height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--blog-line) 72%, transparent); animation: subscription-pulse 1.2s ease-in-out infinite alternate; }
.subscription-skeleton > span:nth-of-type(2) { width: 78%; }
.subscription-skeleton > span:nth-of-type(3) { width: 56%; }
.subscription-error { min-width: 0; }
.subscription-retry { min-width: 44px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; }
.subscription-retry:focus-visible { outline: 2px solid var(--blog-accent-soft); outline-offset: 3px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@keyframes subscription-pulse { from { opacity: .45; } to { opacity: 1; } }
@media (max-width: 360px) { .feed-links ul > li { grid-template-columns: minmax(0, 1fr) 44px; } .feed-links a { font-size: 13px; } }
@media (prefers-reduced-motion: reduce) { .subscription-skeleton > span:not(.sr-only) { animation: none; opacity: .7; } }
</style>
