<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, useId, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'

import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import HomeGreeting from '@/components/HomeGreeting.vue'
import PageFooter from '@/components/PageFooter.vue'
import ProfileScope from '@/components/ProfileScope.vue'
import SiteList from '@/components/SiteList.vue'
import TimePanel from '@/components/TimePanel.vue'
import { fetchPosts, type PostSummary } from '@/lib/api'
import { resolveProfile } from '@/composables/useSiteConfig'
import { encodeHomeAppearance, homeAtmospheres, isHomeAtmosphere, moveHomeShortcut, readHomeAppearance, type HomeAtmosphere } from '@/lib/home-appearance'
import { useMinimal } from '@/composables/useMinimal'

const route = useRoute()
const profileKey = computed(() => String(route.meta.profile ?? 'tangwz'))

const { minimal, toggle } = useMinimal()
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
  if (!isHomeAtmosphere(theme)) return
  const names = [...defaultSites.value]
  const safeOrder = readHomeAppearance(encodeHomeAppearance({ order, theme }, names), names).order
  siteOrder.value = safeOrder
  atmosphere.value = theme
  try {
    window.localStorage.setItem(appearanceKey.value, encodeHomeAppearance({ order: safeOrder, theme }, names))
    appearanceNotice.value = '已保存到本机当前主页。'
  } catch { appearanceNotice.value = '本机存储不可用，修改仅在本次主页停留期间有效。' }
}
function moveSite(index: number, offset: -1 | 1): void {
  saveAppearance(moveHomeShortcut(siteOrder.value, index, offset), atmosphere.value)
}
const optionalId = useId()
const optionalOpen = ref(false)
const optionalLoading = ref(false)
const optionalError = ref(false)
const optionalComponent = shallowRef<Component>()
let homeDisposed = false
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
    if (revision === optionalRevision && !homeDisposed) optionalComponent.value = component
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
const identity = ref<HTMLElement>()
const clock = ref<HTMLElement>()
const devices = ref<HTMLElement>()
const sites = ref<HTMLElement>()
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
  if (homeDisposed || minimal.value || latestController || latestStatus.value !== 'error') return
  latestRetrying.value = true
  void loadLatestPosts()
}
let latestController: AbortController | undefined
let latestRequestRevision = 0
let layoutRevision = 0
let layoutAnimations: Animation[] = []
const profileDirection = ref('profile-next')
const changingProfile = ref(false)

const homeToolsActive = computed(() => !homeDisposed && !minimal.value && !changingProfile.value)

const viewHash = computed(() => route.hash?.startsWith('#wall-') ? route.hash : '')
const timelineId = useId()
const timelineTitle = ref<HTMLElement>()
const timelineButton = ref<HTMLButtonElement>()
const journeysTitle = ref<HTMLElement>()
const toolsTitle = ref<HTMLElement>()
const sectionId = useId()
const sections = [
  { key: 'latest', title: '最近写下', detail: '两人博客 · 最多 3 篇摘要', access: '随页面读取' },
  { key: 'timeline', title: '公开片段', detail: '文章与动态 · 按月筛选', access: '点击区内按钮加载' },
  { key: 'tools', title: '可选工具', detail: '媒体入口 · 本机足迹', access: '手动打开' },
  { key: 'journeys', title: '两人空间', detail: '旅行计划 · 年度回忆册', access: '进入后解锁' },
] as const
function navigateSection(event: MouseEvent, key: typeof sections[number]['key']): void {
  // 保留链接的新标签页等原生操作；普通页内导航不改路由、不打开工具或请求数据。
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const target = { latest: latestTitle, timeline: timelineTitle, journeys: journeysTitle, tools: toolsTitle }[key].value
  if (!homeToolsActive.value || !target) return
  event.preventDefault()
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start', behavior: 'auto' })
}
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

// import() 无法中止下载；以代际作废回包，恢复视图后不自动挂载旧工具。
watch([profileKey, minimal, changingProfile], ([profile, isMinimal, changing], [previousProfile]) => {
  if (profile === previousProfile && !isMinimal && !changing) return
  closeOptionalTools()
  resetTimeline()
}, { flush: 'sync' })

watch(profileKey, (next) => {
  changingProfile.value = true
  profileDirection.value = next === 'lixq' ? 'profile-next' : 'profile-previous'
  layoutRevision += 1
  clearLayoutAnimations()
})

// 公开目录不支持作者筛选：明确展示两人的博客，不把另一人的文章归到当前主页。
// 只读三条摘要，不补页、不取正文，也不增加 Markdown 的首屏依赖。
watch([profileKey, minimal], () => {
  if (!minimal.value) {
    void loadLatestPosts()
    return
  }
  latestRequestRevision += 1
  latestController?.abort()
  latestController = undefined
  latestPosts.value = []
  latestStatus.value = 'loading'
  latestReadAt.value = 0
  latestRetrying.value = false
}, { immediate: true, flush: 'sync' })

async function loadLatestPosts(): Promise<void> {
  if (homeDisposed || minimal.value) return
  const revision = ++latestRequestRevision
  const requestProfile = profileKey.value
  latestController?.abort()
  const controller = new AbortController()
  latestController = controller
  latestPosts.value = []
  latestReadAt.value = 0
  latestStatus.value = 'loading'
  const isCurrent = (): boolean => !controller.signal.aborted
    && revision === latestRequestRevision && requestProfile === profileKey.value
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

function clearLayoutAnimations(): void {
  for (const animation of layoutAnimations) animation.cancel()
  layoutAnimations = []
}

async function toggleLayout(): Promise<void> {
  const revision = ++layoutRevision
  const elements = [identity.value, clock.value].filter((el): el is HTMLElement => Boolean(el))
  const positions = elements.map((el) => el.getBoundingClientRect())
  clearLayoutAnimations()
  toggle()
  await nextTick()
  if (revision !== layoutRevision || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  // 只移动外层，保留头像和卡片自己的 hover 动画及已加载数据。
  elements.forEach((el, index) => {
    if (!el.isConnected) return
    const before = positions[index]!
    const after = el.getBoundingClientRect()
    layoutAnimations.push(el.animate(
      [
        { transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    ))
  })
  if (!minimal.value) {
    for (const el of [devices.value, sites.value]) {
      if (!el) continue
      layoutAnimations.push(el.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 280, easing: 'ease-out' },
      ))
    }
  }
}

onUnmounted(() => {
  homeDisposed = true
  resetTimeline()
  closeOptionalTools()
  latestRequestRevision += 1
  latestController?.abort()
  layoutRevision += 1
  clearLayoutAnimations()
})
</script>

<template>
  <div class="page home-page" :class="{ 'is-minimal': minimal }" :data-atmosphere="atmosphere" :data-page-loading="changingProfile">
    <header class="home-toolbar">
      <RouterLink class="toolbar-button glass-chip" to="/" aria-label="回到共同主页">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
        </svg>
        <span class="control-tooltip" aria-hidden="true">共同主页</span>
      </RouterLink>
      <nav class="profile-switch glass-chip" aria-label="个人主页">
        <span class="switch-indicator" :class="{ 'is-second': profileKey === 'lixq' }" aria-hidden="true"></span>
        <RouterLink
          v-for="profile in profiles"
          :key="profile.key"
          class="profile-option"
          :class="{ 'is-current': profileKey === profile.key }"
          :to="`/${profile.key}`"
          :aria-current="profileKey === profile.key ? 'page' : undefined"
        >
          {{ profile.name }}
        </RouterLink>
      </nav>
      <details class="appearance-menu glass-chip">
        <summary>本机外观</summary>
        <div class="appearance-panel" aria-label="本机主页外观">
          <label>氛围<select :value="atmosphere" @change="saveAppearance(siteOrder, ($event.target as HTMLSelectElement).value as HomeAtmosphere)">
            <option v-for="(label, key) in homeAtmospheres" :key="key" :value="key">{{ label }}</option>
          </select></label>
          <p>仅改变本机主页装饰色调，不代表实时季节或天气。</p>
          <div class="appearance-sites"><span>快捷入口顺序</span><ol><li v-for="(name, index) in siteOrder" :key="name">{{ name }}<button type="button" :disabled="index === 0" @click="moveSite(index, -1)">上移</button><button type="button" :disabled="index === siteOrder.length - 1" @click="moveSite(index, 1)">下移</button></li></ol></div>
          <button type="button" @click="saveAppearance([...defaultSites], 'original')">恢复默认顺序与氛围</button>
          <p role="status">{{ appearanceNotice }}</p>
        </div>
      </details>
      <button
        class="toolbar-button minimal-toggle glass-chip"
        type="button"
        aria-label="极简模式"
        :aria-pressed="minimal"
        @click="toggleLayout"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path
            v-if="minimal"
            d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z"
          />
          <path
            v-else
            d="M3 7V3h4v2H5v2H3zm14-4h4v4h-2V5h-2V3zM3 17h2v2h2v2H3v-4zm16 0h2v4h-4v-2h2v-2zM9 9h6v6H9V9z"
          />
        </svg>
        <span class="control-tooltip" aria-hidden="true">{{ minimal ? '完整视图' : '极简视图' }}</span>
      </button>
    </header>
    <Transition :name="profileDirection" mode="out-in" @after-enter="changingProfile = false">
      <ProfileScope :key="profileKey" :profile="profileKey">
        <main class="container">
          <div class="col-side">
            <p v-if="viewHash" class="timeline-scope" role="status">
              此链接包含活动墙视图。{{ minimal ? '请先退出极简模式。' : '' }}
              <button v-if="!minimal" type="button" class="timeline-load" @click="navigateSection($event, 'timeline')">前往最近的片段</button>
              {{ !minimal && timelineStage === 'idle' ? '点击「加载公开动态」后查看分享的筛选。' : '' }}
            </p>
            <div ref="identity" class="m-hero">
              <HomeGreeting />
              <HeroCard />
            </div>
            <div v-show="!minimal" ref="devices" class="m-device">
              <DevicePanel class="enter" style="--d: 0.08s" />
            </div>
          </div>
          <div class="col-main">
            <div ref="clock" class="m-time">
              <TimePanel class="enter" style="--d: 0.06s" />
            </div>
            <div v-show="!minimal" ref="sites" class="m-sites">
              <SiteList :order="siteOrder" />
            </div>
          </div>
          <nav v-if="!minimal" class="home-directory" aria-label="本页内容导航">
            <div class="directory-heading">
              <p class="latest-eyebrow">从这里开始</p>
              <h2>这页有什么</h2>
              <p>先选一个方向；跳转只定位，不会加载动态或打开工具。</p>
            </div>
            <a v-for="(section, index) in sections" :key="section.key" class="directory-link"
              :href="`#${sectionId}-${section.key}`" @click="navigateSection($event, section.key)">
              <span class="directory-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
              <span><strong>{{ section.title }}</strong><small>{{ section.detail }}</small><small class="directory-access">{{ section.access }}</small></span>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="m12 20 8-8-1.41-1.41L13 16.17V4h-2v12.17l-5.59-5.58L4 12z" /></svg>
            </a>
          </nav>
          <section v-show="!minimal" :id="`${sectionId}-latest`" class="home-latest enter" style="--d: 0.14s" aria-labelledby="home-latest-title">
            <header class="latest-header">
              <div>
                <p class="latest-eyebrow">两人博客</p>
                <h2 id="home-latest-title" ref="latestTitle" tabindex="-1">最近写下</h2>
              </div>
              <RouterLink class="latest-more" to="/blog">
                全部文章
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="m12 4-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z" />
                </svg>
              </RouterLink>
            </header>
            <div class="latest-preferences">
              <label class="latest-sort">
                <span>文章排序</span>
                <select v-model="recommendationSort" aria-describedby="home-latest-scope">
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
              <button v-if="latestStatus === 'error' || latestRetrying" ref="latestRetryButton" type="button" class="timeline-load" :aria-disabled="latestStatus === 'loading'" @click="retryLatestPosts">{{ latestStatus === 'loading' ? '正在重试…' : '重试读取文章' }}</button>
            </div>
          </section>
          <section v-if="!minimal" :id="`${sectionId}-timeline`" class="home-timeline m-timeline" :aria-labelledby="`${timelineId}-title`">
            <header class="latest-header">
              <div>
                <p class="timeline-eyebrow">公开内容 · 有限时间线</p>
                <h2 :id="`${timelineId}-title`" ref="timelineTitle" tabindex="-1">最近的片段</h2>
              </div>
              <button
                v-if="timelineStage !== 'done'"
                ref="timelineButton"
                type="button"
                class="timeline-load"
                :aria-disabled="changingProfile || timelineStage === 'code' || timelineStage === 'loading'"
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
          <section v-if="!minimal && !changingProfile" :id="`${sectionId}-tools`" class="home-tools" aria-label="可选主页工具">
            <header class="latest-header tools-header"><div><p class="latest-eyebrow">按需使用 · 本机体验</p><h2 ref="toolsTitle" tabindex="-1">可选工具</h2></div></header>
            <button type="button" class="timeline-load" :aria-expanded="optionalOpen" :aria-controls="optionalId" @click="optionalOpen ? closeOptionalTools() : openOptionalTools()">{{ optionalOpen ? '收起可选工具' : '打开可选工具与本机足迹' }}</button>
            <div v-if="optionalOpen" :id="optionalId" :aria-busy="optionalLoading">
              <p v-if="optionalLoading" class="timeline-state" role="status">正在打开工具入口，尚未读取媒体或足迹…</p>
              <div v-else-if="optionalError">
                <p class="timeline-state" role="status">工具入口暂时无法打开，可重试；尚未读取媒体或足迹。</p>
                <button type="button" class="timeline-load" @click="openOptionalTools">重试打开工具</button>
              </div>
              <component :is="optionalComponent" v-else-if="optionalComponent" :profile-key="profileKey" :active="homeToolsActive" />
            </div>
          </section>
          <section v-show="!minimal" :id="`${sectionId}-journeys`" class="home-journeys enter" style="--d: 0.18s" aria-labelledby="home-journeys-title">
            <header class="journeys-header">
              <p class="latest-eyebrow">留给两个人的空间</p>
              <h2 id="home-journeys-title" ref="journeysTitle" tabindex="-1">继续我们的故事</h2>
            </header>
            <nav class="journey-links" aria-label="旅行与回忆">
              <RouterLink class="journey-link spotlight" to="/trips">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                  <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" />
                </svg>
                <span><strong>一起出发</strong><small>旅行计划与沿途足迹</small></span>
                <span class="journey-access">进入后解锁</span>
              </RouterLink>
              <RouterLink class="journey-link spotlight" to="/memories">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                  <path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-1 14H6l3.5-4.5 2.5 3.01L15.5 11zM8 10a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" />
                </svg>
                <span><strong>年度回忆册</strong><small>挑选片段，留住这一年</small></span>
                <span class="journey-access">进入后解锁</span>
              </RouterLink>
            </nav>
          </section>
        </main>
        <PageFooter class="enter" style="--d: 0.2s" />
      </ProfileScope>
    </Transition>
  </div>
</template>

<style scoped>
/* Manual, static atmosphere: no calendar, animation, request or Backdrop mutation. */
.home-page[data-atmosphere='spring'] { --home-accent-soft: #f8c3dc; --home-mood: #b35281; --home-mood-end: #6f8662; }
.home-page[data-atmosphere='summer'] { --home-accent-soft: #afe9f2; --home-mood: #278baf; --home-mood-end: #397d79; }
.home-page[data-atmosphere='autumn'] { --home-accent-soft: #f7d2a6; --home-mood: #b16a38; --home-mood-end: #97666a; }
.home-page[data-atmosphere='winter'] { --home-accent-soft: #d4e5ff; --home-mood: #627db7; --home-mood-end: #5b9da8; }
.home-page[data-atmosphere='festive'] { --home-accent-soft: #ffe0b0; --home-mood: #ae4860; --home-mood-end: #b78d49; }
.home-page:not([data-atmosphere='original']) {
  background-image: radial-gradient(ellipse at 10% 15%, color-mix(in srgb, var(--home-mood) 22%, transparent), transparent 65%), radial-gradient(ellipse at 90% 85%, color-mix(in srgb, var(--home-mood-end) 18%, transparent), transparent 60%);
  background-attachment: fixed;
}
.home-page:not([data-atmosphere='original']) :deep(.site-tile) { border-top-color: var(--home-accent-soft); }
.home-toolbar .appearance-menu { position: static; min-width: 0; color: var(--home-ink); }
.appearance-menu > summary { min-height: 44px; padding: 10px 12px; cursor: pointer; }
.appearance-panel { position: absolute; right: 0; top: calc(100% + 8px); display: grid; gap: 10px; width: min(320px, calc(100vw - 32px)); max-height: min(560px, 70dvh); overflow: auto; padding: 14px; border: 1px solid var(--home-ink-line); border-radius: 12px; background: #101827; box-shadow: 0 12px 32px #0006; }
.appearance-panel label { display: grid; gap: 5px; }
.appearance-panel select, .appearance-panel button { min-height: 44px; padding: 8px; border: 1px solid var(--home-ink-line); border-radius: 8px; background: #182339; color: inherit; font: inherit; }
.appearance-panel button:disabled { opacity: .5; }
.appearance-sites ol { display: grid; gap: 6px; margin: 6px 0 0; padding-inline-start: 22px; }
.appearance-sites li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 5px; align-items: center; overflow-wrap: anywhere; }
.appearance-panel :focus-visible, .appearance-menu > summary:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 3px; }
.appearance-panel p { margin: 0; color: var(--home-ink-muted); overflow-wrap: anywhere; }

/* 身份与内容入口并列成版；信息按自然高度排布，不把文字拉进玻璃大壳。 */
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  /* 抬到背景层之上（Backdrop 是 fixed z-index:0） */
  position: relative;
  z-index: 1;
  font-family: var(--home-font-body);
}

.container {
  flex: 1;
  width: min(1016px, 100% - 64px);
  margin: 0 auto;
  padding: clamp(28px, 4vh, 48px) 0 var(--home-space-6);
  display: grid;
  /* 两列等宽（约 460px）并整体居中：右列不再吃满剩余宽度，自然靠向中间 */
  grid-template-columns: minmax(340px, 460px) minmax(340px, 460px);
  column-gap: 96px;
  row-gap: var(--home-space-7);
  justify-content: center;
  align-content: center;
}

.profile-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.profile-next-enter-active,
.profile-previous-enter-active {
  transition: opacity 0.2s ease, transform 0.2s var(--ease-soft);
}

.profile-next-leave-active,
.profile-previous-leave-active {
  transition: opacity 0.1s ease, transform 0.1s ease;
}

.profile-next-enter-from,
.profile-previous-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

.profile-next-leave-to,
.profile-previous-enter-from {
  opacity: 0;
  transform: translateX(-12px);
}

.col-side,
.col-main {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--home-space-6);
  min-width: 0;
}

.m-hero,
.m-device,
.m-time,
.m-sites {
  min-width: 0;
}

.home-latest,
.home-timeline,
.home-tools,
.home-footprints-host,
.home-journeys {
  grid-column: 1 / -1;
  contain: layout style;
  min-width: 0;
  padding-top: var(--home-space-5);
  border-top: 1px solid var(--home-ink-line);
  color: var(--home-ink);
  text-shadow: 0 2px 12px var(--home-ink-shadow);
}

.home-directory { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--home-space-3) var(--home-space-5); min-width: 0; color: var(--home-ink); text-shadow: 0 2px 12px var(--home-ink-shadow); }
.directory-heading { grid-column: 1 / -1; }
.directory-heading h2 { color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; }
.directory-heading > p:last-child { margin-top: var(--home-space-2); color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.directory-link { display: grid; grid-template-columns: 24px minmax(0, 1fr) 18px; align-items: start; gap: var(--home-space-3); min-width: 0; min-height: 44px; padding: var(--home-space-4); border-top: 1px solid var(--home-ink-line); border-radius: 6px; color: inherit; overflow-wrap: anywhere; }
.directory-link > span:nth-child(2) { display: grid; gap: var(--home-space-1); }
.directory-link strong { color: var(--home-ink-strong); font-weight: 500; }
.directory-link small,.directory-number { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.directory-number { font-family: var(--home-font-mono); }
.directory-access { text-decoration: underline; text-decoration-color: var(--home-ink-line); text-underline-offset: 4px; }
.directory-link:focus-visible,.home-journeys h2:focus-visible,.home-tools h2:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.directory-link:active strong { color: var(--home-accent-soft); }
.home-page h2[tabindex='-1'] { scroll-margin-block-start: 24px; }
.tools-header { margin-bottom: var(--home-space-3); }
@media (hover: hover) and (pointer: fine) { .directory-link:hover strong { color: var(--home-accent-soft); } }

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

.latest-header h2,
.journeys-header h2 { font-size: var(--home-size-title); font-weight: 500; line-height: var(--home-leading-tight); color: var(--home-ink-strong); }

.timeline-eyebrow { margin-bottom: var(--home-space-2); color: var(--home-ink-muted); font-size: var(--home-size-meta); }
.timeline-load {
  min-height: 44px;
  max-width: 100%;
  padding: 8px 14px;
  border: 1px solid var(--home-ink-line);
  border-radius: 6px;
  background: transparent;
  color: var(--home-ink);
  font: inherit;
  cursor: pointer;
}
.timeline-load[aria-disabled='true'] { cursor: default; }
.timeline-scope,.timeline-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.timeline-scope { margin-top: var(--home-space-3); }
.timeline-state { margin-top: var(--home-space-2); }
.home-timeline :is(p, h2, button) { min-width: 0; overflow-wrap: anywhere; }
.home-timeline :is(h2, button):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.timeline-load:not([aria-disabled='true']):active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) {
  .timeline-load:not([aria-disabled='true']):hover { color: var(--home-accent-soft); }
}

.latest-more {
  display: inline-flex;
  align-items: center;
  gap: var(--home-space-2);
  min-height: 44px;
  font-size: var(--home-size-meta);
  color: var(--home-ink);
  border-radius: 4px;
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
  border: 1px solid var(--home-ink-line);
  border-radius: 6px;
  background: transparent;
  color: var(--home-ink);
  font: inherit;
  color-scheme: dark;
  cursor: pointer;
}

.latest-sort select option { background: #151824; color: #fff; }
.latest-scope { flex: 1 1 250px; margin: 0; }

.home-skeleton { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--home-space-4); padding: var(--home-space-4) 0; }
.home-skeleton span { height: 72px; border-radius: 4px; background: linear-gradient(transparent 0 8px, var(--home-ink-line) 8px 22px, transparent 22px 36px, var(--home-ink-line) 36px 44px, transparent 44px 54px, var(--home-ink-line) 54px 62px, transparent 62px); }
.home-tools :is(button, p),.latest-scope { min-width: 0; overflow-wrap: anywhere; }
.home-tools button:focus-visible,.home-latest :is(button, h2):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.latest-content,.journey-links { margin-top: var(--home-space-3); }
.journey-links { margin-top: var(--home-space-3); }
.home-tools-row { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.home-tool-button { min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink); font: inherit; font-size: var(--home-size-meta); overflow-wrap: anywhere; cursor: pointer; }
.home-tool-button[aria-expanded='true'],.home-tool-button:active { color: var(--home-accent-soft); }
.home-tool-button:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.home-tool-content { margin-top: var(--home-space-3); min-width: 0; }
.home-tool-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.home-tool-state > .home-tool-button { margin-top: var(--home-space-2); }
@media (hover: hover) and (pointer: fine) { .home-tool-button:hover { color: var(--home-accent-soft); } }
.footprints-open { min-height: 44px; padding: 8px 14px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink-muted); font: inherit; font-size: var(--home-size-meta); cursor: pointer; }
.footprints-open:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.footprints-open:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) { .footprints-open:hover { color: var(--home-accent-soft); } }
.journey-links { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--home-space-5); }
.journey-link { position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: center; gap: var(--home-space-3); min-width: 0; min-height: 76px; padding: var(--home-space-3) var(--home-space-4); border: 1px solid var(--home-ink-line); border-radius: 12px; color: var(--home-ink); transition: border-color 0.2s, transform 0.25s var(--ease-spring); }
.journey-link > svg { flex: 0 0 auto; color: var(--home-ink-strong); }
.journey-link > span:nth-child(2) { display: grid; gap: 4px; min-width: 0; }
.journey-link strong { color: var(--home-ink-strong); font-size: var(--home-size-body); font-weight: 500; }
.journey-link small,.journey-access { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.journey-access { margin-left: auto; text-align: right; white-space: nowrap; }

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
.latest-article:focus-visible,
.journey-link:focus-visible {
  outline: 2px solid var(--home-accent-focus);
  outline-offset: 5px;
}

.latest-more:active,
.latest-article:active h3,
.journey-link:active strong { color: var(--home-accent-soft); }
.latest-article:focus-visible { border-color: var(--home-accent-focus); }

.is-minimal .container {
  grid-template-columns: minmax(0, 440px);
  gap: 24px;
  justify-content: center;
}

.home-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 12px;
  width: max-content;
  max-width: calc(100% - 24px);
  flex-wrap: wrap;
  margin: max(20px, env(safe-area-inset-top, 0px)) auto 0;
  position: relative;
  z-index: 10;
}

.toolbar-button {
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--text-normal);
  cursor: pointer;
  touch-action: manipulation;
  transition: color 0.2s, background 0.2s, transform 0.25s var(--ease-spring);
}

.toolbar-button[aria-pressed='true'] {
  color: #fff;
  outline: 1px solid rgba(255, 255, 255, 0.3);
}

.toolbar-button:active {
  transform: scale(0.92);
}

.profile-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 212px;
  min-height: 44px;
  padding: 0;
  border-radius: 999px;
}

.switch-indicator {
  position: absolute;
  inset: 4px auto 4px 4px;
  width: calc((100% - 8px) / 2);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  pointer-events: none;
  transition: transform 0.3s var(--ease-spring);
}

.switch-indicator.is-second {
  transform: translateX(100%);
}

.profile-option {
  position: relative;
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 44px;
  padding: 6px 8px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: 0;
  border-radius: 999px;
  overflow-wrap: anywhere;
  color: var(--text-dim);
  transition: color 0.2s, transform 0.2s;
}

.profile-option.is-current {
  color: #fff;
}

.profile-option:active {
  transform: scale(0.95);
}

.control-tooltip {
  position: absolute;
  top: calc(100% + 10px);
  left: 50%;
  transform: translate(var(--tooltip-x, -50%), -4px);
  opacity: 0;
  pointer-events: none;
  white-space: nowrap;
  padding: 5px 9px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(8, 11, 24, 0.94);
  font-size: 11px;
  color: var(--text-strong);
  transition: opacity 0.18s, transform 0.18s;
}

.toolbar-button:focus-visible .control-tooltip {
  opacity: 1;
  transform: translate(var(--tooltip-x, -50%), 0);
}

@media (hover: hover) and (pointer: fine) {
  .latest-more:hover,
  .latest-article:hover h3,
  .journey-link:hover strong {
    color: var(--home-accent-soft);
  }

  .latest-article:hover { border-color: color-mix(in srgb, var(--home-accent-soft) 45%, var(--home-ink-line)); }
  .journey-link:hover { border-color: rgba(255, 255, 255, 0.3); transform: translateY(-2px); }

  .latest-more:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }

  .toolbar-button:hover {
    color: #fff;
    background: var(--glass-hover);
    transform: translateY(-2px);
  }

  .toolbar-button:hover .control-tooltip {
    opacity: 1;
    transform: translate(var(--tooltip-x, -50%), 0);
  }

  .profile-option:hover {
    color: #fff;
  }
}

@media (min-width: 1024px) and (max-height: 850px) {
  .home-toolbar {
    margin-top: 14px;
  }

  .container {
    padding-top: 16px;
    padding-bottom: 16px;
  }

  .m-device :deep(.devices) {
    padding: 20px 24px;
  }

  .m-device :deep(.device) {
    padding: 10px 0;
  }
}

@media (max-width: 1023px) {
  .container {
    grid-template-columns: 1fr;
    width: min(620px, 100% - 32px);
    align-content: start;
    padding-top: 26px;
    /* 常用入口紧随身份，减少手机访客到达内容所需的滚动。 */
    display: flex;
    flex-direction: column;
    row-gap: 28px;
  }

  /* 手机先身份、再入口和文章；时间与设备不抢占内容的首屏位置。 */
  .col-side,
  .col-main {
    display: contents;
  }

  .home-skeleton { grid-template-columns: 1fr; }

  .latest-list {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .journey-links { grid-template-columns: 1fr; gap: var(--home-space-3); }

  .latest-list li + li {
    border-top: 1px solid var(--home-ink-line);
  }

  .m-hero {
    order: 1;
  }

  .home-directory { order: 3; }
  .home-latest { order: 3; }
  .m-timeline { order: 4; }
  .home-tools { order: 5; }
  .home-journeys { order: 5; }
  .m-time { order: 6; }
  .m-device { order: 7; }

  .m-sites {
    order: 2;
  }

  .is-minimal .container {
    justify-content: center;
  }
}

@media (max-width: 540px) {
  .home-directory { grid-template-columns: minmax(0, 1fr); }
  .container {
    width: min(100% - 24px, 440px);
    padding-top: 22px;
    row-gap: 24px;
  }

  .home-toolbar {
    gap: 10px;
  }

  .profile-switch {
    width: 190px;
  }
}

@media (max-width: 360px) {
  .home-toolbar {
    gap: 6px;
  }

  .toolbar-button:first-child .control-tooltip { left: 0; --tooltip-x: 0%; }
  .toolbar-button:last-child .control-tooltip { right: 0; left: auto; --tooltip-x: 0%; }

  .journey-link { flex-wrap: wrap; }
  .journey-access { white-space: normal; }

  .profile-option {
    padding: 5px 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .profile-next-enter-active,.profile-next-leave-active,.profile-previous-enter-active,.profile-previous-leave-active,.toolbar-button,.profile-option,.switch-indicator,.control-tooltip,.latest-article { transition: none; }
  .journey-link,.journey-link:hover { transform: none; transition: none; }
  .journey-link.spotlight::before { transition: none; }
  .profile-next-enter-from,
  .profile-previous-leave-to,
  .profile-next-leave-to,
  .profile-previous-enter-from,
  .toolbar-button:hover,
  .toolbar-button:active,
  .profile-option:active {
    transform: none;
  }
}
</style>
