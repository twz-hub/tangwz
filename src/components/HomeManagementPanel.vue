<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, useId, watch, type Component } from 'vue'
import HomeGreeting from '@/components/HomeGreeting.vue'
import { fetchPosts, type PostSummary } from '@/lib/api'
import { resolveProfile } from '@/composables/useSiteConfig'
import { encodeHomeAppearance, homeAtmospheres, isHomeAtmosphere, moveHomeShortcut, readHomeAppearance, type HomeAtmosphere } from '@/lib/home-appearance'

// Only mounted by the authenticated management entry, after an explicit open.
// No token is passed to public readers or persisted by this component.
const props = defineProps<{ profileKey: string; active: boolean; viewHash?: string }>()
const profileKey = computed(() => props.profileKey === 'lixq' ? 'lixq' : 'tangwz')
let homeDisposed = false
const homeToolsActive = computed(() => !homeDisposed && props.active)
const viewHash = computed(() => props.viewHash?.startsWith('#wall-') ? props.viewHash : '')
const atmosphere = ref<HomeAtmosphere>('original')
const siteOrder = ref<string[]>([])
const appearanceKey = computed(() => `tangwz:home-appearance:${profileKey.value}`)
const defaultSites = computed(() => resolveProfile(profileKey.value).sites?.map(site => site.name) ?? [])
const appearanceNotice = ref('')
watch([appearanceKey, defaultSites], ([key, names]) => {
  siteOrder.value = [...names]
  atmosphere.value = 'original'
  appearanceNotice.value = ''
  if (typeof window === 'undefined') return
  try {
    const loaded = readHomeAppearance(window.localStorage.getItem(key), names)
    siteOrder.value = loaded.order
    atmosphere.value = loaded.theme
  } catch { appearanceNotice.value = '无法读取本机设置，已使用默认顺序和氛围。' }
}, { immediate: true, flush: 'sync' })
function saveAppearance(order: string[], theme: HomeAtmosphere): void {
  if (!homeToolsActive.value || !isHomeAtmosphere(theme)) return
  const names = [...defaultSites.value]
  const safeOrder = readHomeAppearance(encodeHomeAppearance({ order, theme }, names), names).order
  siteOrder.value = safeOrder
  atmosphere.value = theme
  try {
    window.localStorage.setItem(appearanceKey.value, encodeHomeAppearance({ order: safeOrder, theme }, names))
    appearanceNotice.value = '已保存到此浏览器的当前个人主页；不会发布给其他访客。'
  } catch { appearanceNotice.value = '本机存储不可用，未保存；离开管理面板后修改会丢失，主页保持原设置。' }
}
function moveSite(index: number, offset: -1 | 1): void {
  saveAppearance(moveHomeShortcut(siteOrder.value, index, offset), atmosphere.value)
}
const optionalId = useId()
const optionalOpen = ref(false)
const optionalLoading = ref(false)
const optionalError = ref(false)
const optionalComponent = shallowRef<Component>()
let optionalRevision = 0
async function openOptionalTools(): Promise<void> {
  if (!homeToolsActive.value || optionalLoading.value) return
  optionalOpen.value = true
  if (optionalComponent.value) return
  const revision = ++optionalRevision
  optionalLoading.value = true
  optionalError.value = false
  try {
    const { default: component } = await import('@/components/HomeOptionalTools.vue')
    if (revision === optionalRevision && homeToolsActive.value && optionalOpen.value) optionalComponent.value = component
  } catch {
    if (revision === optionalRevision && !homeDisposed) optionalError.value = true
  } finally {
    if (revision === optionalRevision && !homeDisposed) optionalLoading.value = false
  }
}
function closeOptionalTools(): void {
  optionalRevision += 1
  optionalOpen.value = false
  optionalLoading.value = false
  optionalError.value = false
}
const profiles = [
  { key: 'tangwz', name: resolveProfile('tangwz').name },
  { key: 'lixq', name: resolveProfile('lixq').name },
]
const latestPosts = ref<PostSummary[]>([])
const recommendationSort = ref<'latest' | 'profile'>('latest')
const recommendedPosts = computed(() => {
  if (recommendationSort.value !== 'profile') return latestPosts.value
  // 只在已读取的三条内稳定分组；不推断兴趣、不补取作者文章。
  return [
    ...latestPosts.value.filter(post => post.author === profileKey.value),
    ...latestPosts.value.filter(post => post.author !== profileKey.value),
  ]
})
const latestStatus = ref<'loading' | 'ready' | 'empty' | 'error'>('loading')
// Local response receipt time, not a server validation time or the article's publication date.
const latestReadAt = ref(0)
const latestRetrying = ref(false)
const cardsId = useId()
const latestTitle = ref<HTMLElement>()
const latestRetryButton = ref<HTMLButtonElement>()
function retryLatestPosts(): void {
  if (!homeToolsActive.value || latestController || latestStatus.value !== 'error') return
  latestRetrying.value = true
  void loadLatestPosts()
}
let latestController: AbortController | undefined
let latestRequestRevision = 0
const timelineId = useId()
const timelineTitle = ref<HTMLElement>()
const timelineButton = ref<HTMLButtonElement>()
const timelineComponent = shallowRef<Component>()
const timelineStage = ref<'idle' | 'code' | 'code-error' | 'loading' | 'error' | 'done'>('idle')
const timelineAttempt = ref(0)
let timelineRevision = 0

function resetTimeline(): void {
  timelineRevision += 1
  timelineStage.value = 'idle'
  timelineComponent.value = undefined
  timelineAttempt.value = 0
}

async function loadTimeline(): Promise<void> {
  if (homeDisposed || !homeToolsActive.value || !['idle', 'code-error', 'error'].includes(timelineStage.value)) return
  const revision = ++timelineRevision
  if (!timelineComponent.value) {
    timelineStage.value = 'code'
    try {
      const { default: component } = await import('@/components/HomeTimeline.vue')
      if (revision !== timelineRevision) return
      timelineComponent.value = component
    } catch {
      if (revision === timelineRevision) timelineStage.value = 'code-error'
      return
    }
  }
  timelineStage.value = 'loading'
  timelineAttempt.value += 1
}

function settleTimeline(success: boolean): void {
  if (!homeToolsActive.value || timelineStage.value !== 'loading') return
  if (success && timelineButton.value?.matches(':focus')) {
    // 按钮完成后移除；仅当焦点仍在该按钮时移到区块标题。
    timelineTitle.value?.focus({ preventScroll: true })
  }
  timelineStage.value = success ? 'done' : 'error'
}

// A profile change, close, hidden page or authentication loss invalidates all
// pending child code/results. Reopening never replays an old timeline request.
watch([profileKey, homeToolsActive], () => {
  closeOptionalTools()
  resetTimeline()
  latestRequestRevision += 1
  latestController?.abort()
  latestController = undefined
  latestPosts.value = []
  latestReadAt.value = 0
  latestStatus.value = 'loading'
  latestRetrying.value = false
  if (homeToolsActive.value) void loadLatestPosts()
}, { immediate: true, flush: 'sync' })

async function loadLatestPosts(): Promise<void> {
  if (!homeToolsActive.value) return
  const revision = ++latestRequestRevision
  const requestProfile = profileKey.value
  latestController?.abort()
  const controller = new AbortController()
  latestController = controller
  latestPosts.value = []
  latestReadAt.value = 0
  latestStatus.value = 'loading'
  const isCurrent = (): boolean => !controller.signal.aborted
    && homeToolsActive.value && revision === latestRequestRevision && requestProfile === profileKey.value
  try {
    const page = await fetchPosts(3, 0, controller.signal)
    if (!isCurrent()) return
    const seen = new Set<string>()
    latestPosts.value = page.posts.slice(0, 3).filter(post => {
      const slug = post?.slug
      if (typeof slug !== 'string' || !slug || slug.length > 200 || slug !== slug.trim()
        || slug === '.' || slug === '..' || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(slug) || seen.has(slug)) return false
      seen.add(slug)
      return true
    })
    latestReadAt.value = new Date().getTime()
    if (latestRetryButton.value?.matches(':focus')) latestTitle.value?.focus({ preventScroll: true })
    latestStatus.value = latestPosts.value.length ? 'ready' : 'empty'
  } catch {
    if (isCurrent()) latestStatus.value = 'error'
  } finally {
    if (latestController === controller) {
      latestController = undefined
      latestRetrying.value = false
    }
  }
}

function articleAuthor(author: string): string {
  // 未识别的历史作者不套用当前身份。
  return profiles.find((profile) => profile.key === author)?.name ?? '博客作者'
}

function publicArticleText(value: unknown, fallback = ''): string {
  const text = typeof value === 'string' ? value : ''
  return text.replace(/[\t-\r\u0085​⁠﻿]+/g, ' ').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\p{Bidi_Control}­\ud800-\udfff]/gu, '')
    .replace(/ {2,}/g, ' ').trim() || (fallback ? publicArticleText(fallback) || '未命名文章' : '')
}

function articleDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp < 0) return ''
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return ''
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

onUnmounted(() => {
  homeDisposed = true
  resetTimeline()
  closeOptionalTools()
  latestRequestRevision += 1
  latestController?.abort()
})
</script>

<template>
  <div v-if="homeToolsActive" class="home-management home-page" :data-atmosphere="atmosphere">
    <header class="management-intro">
      <HomeGreeting />
      <h2>主页本机工具</h2>
      <p>原主页附加功能已迁入此处。外观、入口顺序、视图及小组件偏好仅影响当前浏览器，不是网站发布或跨设备设置。</p>
      <p v-if="viewHash" class="timeline-scope" role="status">此链接包含活动墙视图。打开「公开片段」后查看分享的筛选。<a href="#home-management-timeline" @click.prevent="timelineStage === 'idle' ? loadTimeline() : undefined">前往并加载时间线</a></p>
    </header>
      <details class="appearance-menu glass-chip">
        <summary>本机外观与快捷入口顺序</summary>
        <div class="appearance-panel" aria-label="本机主页外观">
          <label>氛围<select class="glass-chip" :value="atmosphere" @change="saveAppearance(siteOrder, ($event.target as HTMLSelectElement).value as HomeAtmosphere)">
            <option v-for="(label, key) in homeAtmospheres" :key="key" :value="key">{{ label }}</option>
          </select></label>
          <p>仅改变本机主页装饰色调，不代表实时季节或天气。</p>
          <div class="appearance-sites"><span>快捷入口顺序</span><ol><li v-for="(name, index) in siteOrder" :key="name"><span class="shortcut-name">{{ name }}</span><button type="button" class="glass-chip" :disabled="index === 0" @click="moveSite(index, -1)">上移</button><button type="button" class="glass-chip" :disabled="index === siteOrder.length - 1" @click="moveSite(index, 1)">下移</button></li></ol></div>
          <button type="button" class="appearance-reset glass-chip" @click="saveAppearance([...defaultSites], 'original')">恢复默认顺序与氛围</button>
          <p role="status">{{ appearanceNotice }}</p>
        </div>
      </details>
          <section v-show="homeToolsActive" id="home-management-latest" class="home-latest glass-chip enter" style="--d: 0.14s" aria-labelledby="home-latest-title">
            <header class="latest-header">
              <div>
                <p class="latest-eyebrow">两人博客</p>
                <h2 id="home-latest-title" ref="latestTitle" tabindex="-1">最近写下</h2>
              </div>
              <RouterLink class="latest-more glass-chip" to="/blog">
                全部文章
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="m12 4-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z" />
                </svg>
              </RouterLink>
            </header>
            <div class="latest-preferences">
              <label class="latest-sort">
                <span>文章排序</span>
                <select v-model="recommendationSort" class="glass-chip" aria-describedby="home-latest-scope">
                  <option value="latest">最新发布</option>
                  <option value="profile">当前主页作者优先</option>
                </select>
              </label>
              <p id="home-latest-scope" class="latest-scope">仅排列本次读取的最新公开文章（最多 3 篇），不筛选或补取。</p>
            </div>
            <div class="latest-content" :aria-busy="latestStatus === 'loading'">
              <p v-if="latestReadAt" class="latest-scope">摘要接收于 <time :datetime="new Date(latestReadAt).toISOString()">{{ new Date(latestReadAt).toLocaleString() }}</time>（本机时间）；非实时快照，停留期间可能已有更新。</p>
              <template v-if="latestStatus === 'loading'">
                <p class="latest-state" role="status">正在读取公开文章…</p>
                <div class="home-skeleton" aria-hidden="true"><span v-for="n in 3" :key="n"></span></div>
              </template>
              <p v-else-if="latestStatus === 'empty'" class="latest-state" role="status">还没有公开文章，写下的新篇章会出现在这里。</p>
              <p v-else-if="latestStatus === 'error'" class="latest-state" role="status">暂时无法读取文章；可重试这一页，或到博客看看。</p>
              <ol v-else class="latest-list" role="list">
                <li v-for="(post, index) in recommendedPosts" :key="post.slug">
                  <RouterLink class="latest-article" :aria-label="publicArticleText(post.title, post.slug)"
                    :aria-describedby="(publicArticleText(post.summary) ? `home-summary-${cardsId}-${index} ` : '') + `home-meta-${cardsId}-${index}`"
                    :to="{ name: 'blog-post', params: { slug: post.slug } }">
                    <span class="article-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
                    <div class="article-copy">
                      <h3>{{ publicArticleText(post.title, post.slug) }}</h3>
                      <p v-if="publicArticleText(post.summary)" :id="`home-summary-${cardsId}-${index}`" class="article-summary">{{ publicArticleText(post.summary) }}</p>
                      <p :id="`home-meta-${cardsId}-${index}`" class="article-meta">
                        <span>{{ articleAuthor(post.author) }}</span>
                        <span v-if="post.author === profileKey" class="article-current-profile">当前主页</span>
                        <time v-if="articleDate(post.created_at)" :datetime="new Date(post.created_at).toISOString()">{{ articleDate(post.created_at) }}</time>
                      </p>
                    </div>
                    <svg class="article-arrow" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                      <path d="m12 4-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z" />
                    </svg>
                  </RouterLink>
                </li>
              </ol>
              <button v-if="latestStatus === 'error' || latestRetrying" ref="latestRetryButton" type="button" class="timeline-load glass-chip" :aria-disabled="latestStatus === 'loading'" @click="retryLatestPosts">{{ latestStatus === 'loading' ? '正在重试…' : '重试读取文章' }}</button>
            </div>
          </section>
          <section v-if="homeToolsActive" id="home-management-timeline" class="home-timeline glass-chip m-timeline" :aria-labelledby="`${timelineId}-title`">
            <header class="latest-header">
              <div>
                <p class="timeline-eyebrow">公开内容 · 有限时间线</p>
                <h2 :id="`${timelineId}-title`" ref="timelineTitle" tabindex="-1">最近的片段</h2>
              </div>
              <button
                v-if="timelineStage !== 'done'"
                ref="timelineButton"
                type="button"
                class="timeline-load glass-chip"
                :aria-disabled="timelineStage === 'code' || timelineStage === 'loading'"
                :aria-describedby="`${timelineId}-scope`"
                @click="loadTimeline"
              >{{ timelineStage === 'code' ? '正在打开…' : timelineStage === 'loading' ? '正在读取…' : timelineStage === 'code-error' ? '重试打开时间线' : timelineStage === 'error' ? '重试公开动态' : '加载公开动态' }}</button>
            </header>
            <p :id="`${timelineId}-scope`" class="timeline-scope">
              点击后按时间合并最多 3 篇已加载文章和 2 条公开动态，不含私密内容，不是完整历史。
              不展示动态照片，但接口仍传输图片数据（每条最多约 1.6 MB）；省流时可跳过。
            </p>
            <component
              :is="timelineComponent"
              v-if="timelineComponent"
              :profile-key="profileKey"
              :view-hash="viewHash"
              :active="homeToolsActive"
              :posts="latestPosts"
              :posts-status="latestStatus"
              :posts-read-at="latestReadAt"
              :attempt="timelineAttempt"
              @settled="settleTimeline"
            />
            <p v-else class="timeline-state" role="status">
              <template v-if="timelineStage === 'code'">正在加载时间线组件，尚未请求公开动态…</template>
              <template v-else-if="timelineStage === 'code-error'">时间线组件暂时无法打开，尚未请求公开动态，可重试。</template>
              <template v-else>公开动态尚未读取，由你决定是否加载。</template>
            </p>
          </section>
          <section v-if="homeToolsActive" id="home-management-tools" class="home-tools glass-chip" aria-label="可选主页工具">
            <header class="latest-header tools-header"><div><p class="latest-eyebrow">按需使用 · 本机体验</p><h2 tabindex="-1">可选工具</h2></div></header>
            <button type="button" class="timeline-load glass-chip" :aria-expanded="optionalOpen" :aria-controls="optionalId" @click="optionalOpen ? closeOptionalTools() : openOptionalTools()">{{ optionalOpen ? '收起可选工具' : '打开可选工具与本机足迹' }}</button>
            <div v-if="optionalOpen" :id="optionalId" :aria-busy="optionalLoading">
              <p v-if="optionalLoading" class="timeline-state" role="status">正在打开工具入口，尚未读取媒体或足迹…</p>
              <div v-else-if="optionalError">
                <p class="timeline-state" role="status">工具入口暂时无法打开，可重试；尚未读取媒体或足迹。</p>
                <button type="button" class="timeline-load glass-chip" @click="openOptionalTools">重试打开工具</button>
              </div>
              <component :is="optionalComponent" v-else-if="optionalComponent" :profile-key="profileKey" :active="homeToolsActive" :management-mode="true" />
            </div>
          </section>
  </div>
</template>

<style scoped>
.home-management { display: grid; gap: var(--home-space-3); min-width: 0; color: var(--home-ink); }
.home-management[data-atmosphere='spring'] { --home-accent-soft: #f8c3dc; --home-mood: #b35281; --home-mood-end: #6f8662; }
.home-management[data-atmosphere='summer'] { --home-accent-soft: #afe9f2; --home-mood: #278baf; --home-mood-end: #397d79; }
.home-management[data-atmosphere='autumn'] { --home-accent-soft: #f7d2a6; --home-mood: #b16a38; --home-mood-end: #97666a; }
.home-management[data-atmosphere='winter'] { --home-accent-soft: #d4e5ff; --home-mood: #627db7; --home-mood-end: #5b9da8; }
.home-management[data-atmosphere='festive'] { --home-accent-soft: #ffe0b0; --home-mood: #ae4860; --home-mood-end: #b78d49; }
.home-management:not([data-atmosphere='original']) { background-image: radial-gradient(ellipse at 10% 15%, color-mix(in srgb, var(--home-mood) 22%, transparent), transparent 65%), radial-gradient(ellipse at 90% 85%, color-mix(in srgb, var(--home-mood-end) 18%, transparent), transparent 60%); }
.home-management:not([data-atmosphere='original']) :deep(.site-tile) { border-top-color: var(--home-accent-soft); }
.management-intro { display: grid; gap: var(--home-space-2); }
.management-intro h2 { color: var(--home-ink-strong); font-size: var(--home-size-title); }
.management-intro p { overflow-wrap: anywhere; }
.appearance-menu { min-width: 0; padding: 0 16px; color: var(--home-ink); }
.appearance-menu[open] { border-color: color-mix(in srgb, var(--home-accent-soft) 30%, var(--home-ink-line)); }
.appearance-menu > summary { display: list-item; min-height: 48px; padding: 10px 0; color: var(--home-ink-strong); font-size: 0.95rem; font-weight: 600; cursor: pointer; }
.appearance-menu > summary::marker { color: var(--home-accent-soft); }
.appearance-panel { display: grid; gap: 12px; max-width: 660px; padding: 2px 0 16px; }
.appearance-panel label { display: grid; gap: 5px; color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.appearance-panel select, .appearance-panel button { min-height: 44px; max-width: 100%; padding: 8px 12px; color: var(--home-ink); font: inherit; font-size: var(--home-size-meta); }
.appearance-panel select { color-scheme: dark; cursor: pointer; }
.appearance-panel select option { background: #151824; color: #fff; }
.appearance-panel button { cursor: pointer; transition: border-color 180ms ease, background-color 180ms ease, color 180ms ease; }
.appearance-panel button:disabled { opacity: .48; cursor: not-allowed; }
.appearance-panel .appearance-reset { width: fit-content; border-color: rgba(196, 181, 253, 0.32); color: var(--home-ink-strong); }
.appearance-sites > span { color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.appearance-sites ol { display: grid; gap: 7px; margin: 8px 0 0; padding-inline-start: 22px; }
.appearance-sites li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 7px; align-items: center; overflow-wrap: anywhere; }
.shortcut-name { min-width: 0; }
.appearance-panel [role='status'] { min-height: 1.6em; color: var(--home-accent-soft); }
.appearance-panel :focus-visible, .appearance-menu > summary:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 3px; }
.appearance-panel p { margin: 0; color: var(--home-ink-muted); overflow-wrap: anywhere; }
.home-latest,
.home-timeline,
.home-tools {
  contain: layout style;
  min-width: 0;
  padding: var(--home-space-4);
  color: var(--home-ink);
  text-shadow: 0 1px 8px var(--home-ink-shadow);
}

.home-page h2[tabindex='-1'] { scroll-margin-block-start: 24px; }
.home-tools h2:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.tools-header { margin-bottom: var(--home-space-3); }

.latest-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--home-space-3);
}

.latest-eyebrow {
  margin-bottom: var(--home-space-2);
  font-size: var(--home-size-meta);
  letter-spacing: var(--home-tracking-label);
  color: var(--home-ink-muted);
}

.latest-header h2 { font-size: var(--home-size-title); font-weight: 500; line-height: var(--home-leading-tight); color: var(--home-ink-strong); }

.timeline-eyebrow { margin-bottom: var(--home-space-2); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.timeline-load {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  max-width: 100%;
  padding: 8px 14px;
  color: var(--home-ink);
  font: inherit;
  font-size: var(--home-size-meta);
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease, color 180ms ease;
}
.timeline-load[aria-disabled='true'] { cursor: default; }
.timeline-load[aria-expanded='true'] { color: var(--home-accent-soft); border-color: color-mix(in srgb, var(--home-accent-soft) 45%, var(--home-ink-line)); }
.timeline-scope,.timeline-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.timeline-scope { margin-top: var(--home-space-3); }
.timeline-state { margin-top: var(--home-space-2); }
.home-timeline :is(p, h2, button) { min-width: 0; overflow-wrap: anywhere; }
.home-timeline :is(h2, button):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.timeline-load:not([aria-disabled='true']):active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  .timeline-load:not([aria-disabled='true']):hover { color: var(--home-accent-soft); border-color: color-mix(in srgb, var(--home-accent-soft) 45%, var(--home-ink-line)); background-color: rgba(196, 181, 253, 0.06); }
}

.latest-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--home-space-2);
  min-height: 44px;
  max-width: 100%;
  padding: 0 12px;
  font-size: var(--home-size-meta);
  color: var(--home-ink);
  overflow-wrap: anywhere;
  transition: border-color 180ms ease, background-color 180ms ease, color 180ms ease;
}

.latest-preferences {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--home-space-2) var(--home-space-4);
  margin-top: var(--home-space-3);
  color: var(--home-ink-muted);
  font-size: var(--home-size-meta);
  line-height: var(--home-leading-body);
}

.latest-sort {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--home-space-2);
  min-width: 0;
}

.latest-sort select {
  max-width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  color: var(--home-ink);
  font: inherit;
  color-scheme: dark;
  cursor: pointer;
}

.latest-sort select option { background: #151824; color: #fff; }
.latest-scope { flex: 1 1 250px; margin: 0; }

.home-skeleton { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--home-space-3); padding: var(--home-space-3) 0; }
.home-skeleton span { height: 72px; border-radius: 4px; background: linear-gradient(transparent 0 8px, var(--home-ink-line) 8px 22px, transparent 22px 36px, var(--home-ink-line) 36px 44px, transparent 44px 54px, var(--home-ink-line) 54px 62px, transparent 62px); }
.home-tools :is(button, p),.latest-scope { min-width: 0; overflow-wrap: anywhere; }
.home-tools button:focus-visible,.home-latest :is(button, h2):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.latest-content { margin-top: var(--home-space-3); }
.home-tools-row { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.home-tool-button { min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink); font: inherit; font-size: var(--home-size-meta); overflow-wrap: anywhere; cursor: pointer; }
.home-tool-button[aria-expanded='true'],.home-tool-button:active { color: var(--home-accent-soft); }
.home-tool-button:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.home-tool-content { margin-top: var(--home-space-3); min-width: 0; }
.home-tool-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.home-tool-state > .home-tool-button { margin-top: var(--home-space-2); }
@media (hover: hover) and (pointer: fine) { .home-tool-button:hover { color: var(--home-accent-soft); } }

.latest-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--home-space-5);
  list-style: none;
}

.latest-article {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) 18px;
  align-items: start;
  gap: var(--home-space-3);
  min-height: 100%;
  padding: var(--home-space-4);
  border: 1px solid var(--home-ink-line);
  border-radius: 8px;
  color: inherit;
  transition: border-color 0.2s;
}

.article-number {
  padding-top: 3px;
  font-family: var(--home-font-mono);
  font-size: var(--home-size-meta);
  color: var(--home-ink-muted);
}

.article-copy {
  min-width: 0;
}

.article-copy h3 {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: var(--home-size-body);
  line-height: 1.5;
  font-weight: 500;
  color: var(--home-ink-strong);
}

.latest-article:focus-visible h3 {
  -webkit-line-clamp: unset;
}

.article-summary {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  margin-top: var(--home-space-2);
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 0.875rem;
  line-height: var(--home-leading-body);
  color: var(--home-ink);
}

.latest-article:focus-visible .article-summary {
  -webkit-line-clamp: unset;
}

.article-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px var(--home-space-3);
  margin-top: var(--home-space-2);
  font-size: var(--home-size-meta);
  line-height: var(--home-leading-body);
  color: var(--home-ink-muted);
}

.article-meta > span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.article-meta .article-current-profile {
  padding: 0 5px;
  border: 1px solid var(--home-ink-line);
  border-radius: 999px;
  color: var(--home-ink);
}

.article-meta time {
  font-family: var(--home-font-mono);
  font-variant-numeric: tabular-nums;
}

.article-arrow {
  margin-top: 3px;
  color: var(--home-ink-muted);
}

.latest-state {
  padding: var(--home-space-4) 0;
  font-size: 13px;
  line-height: var(--home-leading-body);
  color: var(--home-ink-muted);
}

.latest-sort select:focus-visible,
.latest-more:focus-visible,
.latest-article:focus-visible {
  outline: 2px solid var(--home-accent-focus);
  outline-offset: 5px;
}

.latest-more:active,
.latest-article:active h3 { color: var(--home-accent-soft); }
.latest-article:focus-visible { border-color: var(--home-accent-focus); }

@media (hover: hover) and (pointer: fine) {
  .latest-more:hover, .latest-article:hover h3 { color: var(--home-accent-soft); }
  .latest-more:hover { border-color: color-mix(in srgb, var(--home-accent-soft) 45%, var(--home-ink-line)); }
  .latest-article:hover { border-color: color-mix(in srgb, var(--home-accent-soft) 45%, var(--home-ink-line)); }
}
@media (max-width: 1023px) {
  .home-skeleton, .latest-list { grid-template-columns: 1fr; }
  .latest-list { gap: var(--home-space-3); }
}
@media (max-width: 540px) {
  .appearance-sites li { grid-template-columns: minmax(0, 1fr) auto auto; }
  .home-latest,.home-timeline,.home-tools { padding: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .latest-article { transition: none; }
  .timeline-load,.latest-more,.appearance-panel button { transition: none; }
}
</style>
