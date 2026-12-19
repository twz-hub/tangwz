<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import {
  ABOUT_SITE_GUIDE_ACCESS,
  ABOUT_SITE_GUIDE_ENTRIES,
  ABOUT_SITE_GUIDE_INTENTS,
  describeAboutSiteGuideAccess,
  filterAboutSiteGuide,
  normalizeAboutSiteGuideQuery,
  type AboutSiteGuideAccessFilter,
  type AboutSiteGuideIntentFilter,
} from '@/lib/aboutSiteGuide'

const emit = defineEmits<{ navigate: [] }>()
const id = `about-site-guide-${useId()}`
const query = ref('')
const intent = ref<AboutSiteGuideIntentFilter>('all')
const access = ref<AboutSiteGuideAccessFilter>('all')
const search = ref<HTMLInputElement | null>(null)
const normalizedQuery = computed(() => normalizeAboutSiteGuideQuery(query.value))
const results = computed(() => filterAboutSiteGuide({
  query: normalizedQuery.value,
  intent: intent.value,
  access: access.value,
}))
const hasFilters = computed(() => Boolean(normalizedQuery.value) || intent.value !== 'all' || access.value !== 'all')
const resultsLabel = computed(() => hasFilters.value
  ? `当前条件找到 ${results.value.length} 个站点入口`
  : `共 ${ABOUT_SITE_GUIDE_ENTRIES.length} 个站点入口`)

function resetFilters(): void {
  query.value = ''
  intent.value = 'all'
  access.value = 'all'
  search.value?.focus({ preventScroll: true })
}

function beforeNavigate(event: MouseEvent): void {
  // Let Vue Router reject modified clicks before the parent closes the disclosure.
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  queueMicrotask(() => emit('navigate'))
}
</script>

<template>
  <section class="about-site-guide" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-intro`">
    <header class="guide-header">
      <h3 :id="`${id}-title`">按目的找入口</h3>
      <p :id="`${id}-intro`" class="guide-intro">只介绍站点页面，不搜索文章、留言或私密记录。页面入口公开，不代表其中所有内容都公开。</p>
    </header>

    <div class="guide-controls">
      <label class="guide-search-label" :for="`${id}-search`">搜索页面、用途或关键词</label>
      <input
        :id="`${id}-search`"
        ref="search"
        v-model="query"
        class="guide-search field"
        type="search"
        maxlength="80"
        autocomplete="off"
        :aria-describedby="`${id}-search-note`"
        placeholder="例如：阅读、留言、旅行、照片…"
      />
      <p :id="`${id}-search-note`" class="guide-search-note">最多 80 个字符，空格分隔的词会一起匹配；搜索仅在本页进行，不保存条件。</p>
      <div class="form-row">
        <label class="guide-filter field" :for="`${id}-intent`">我想
          <select :id="`${id}-intent`" v-model="intent" class="field">
            <option v-for="item in ABOUT_SITE_GUIDE_INTENTS" :key="item.id" :value="item.id">{{ item.label }}</option>
          </select>
        </label>
        <label class="guide-filter field" :for="`${id}-access`">访问方式
          <select :id="`${id}-access`" v-model="access" class="field">
            <option v-for="item in ABOUT_SITE_GUIDE_ACCESS" :key="item.id" :value="item.id">{{ item.label }}</option>
          </select>
        </label>
      </div>
      <button class="guide-reset" type="button" :disabled="!hasFilters" @click="resetFilters">清除条件</button>
    </div>

    <p class="guide-status" role="status" aria-live="polite" aria-atomic="true">{{ resultsLabel }}</p>

    <ul v-if="results.length" class="guide-results" role="list" aria-label="匹配的站点页面">
      <li v-for="entry in results" :key="entry.id" class="guide-result glass-chip">
        <div class="guide-result-title-row">
          <RouterLink
            :to="entry.route"
            class="guide-result-title"
            :aria-describedby="`${id}-${entry.id}-access`"
            @click.capture="beforeNavigate"
          >
            {{ entry.title }}<span aria-hidden="true">→</span>
          </RouterLink>
          <span class="guide-access" :class="`is-${entry.access}`">{{ describeAboutSiteGuideAccess(entry.access) }}</span>
        </div>
        <p class="guide-summary">{{ entry.summary }}</p>
        <p :id="`${id}-${entry.id}-access`" class="guide-access-note">{{ entry.accessNote }}</p>
      </li>
    </ul>

    <div v-else class="guide-empty">
      <p>没有找到符合条件的入口；可以换个词，或清除条件查看全部页面。</p>
      <button class="guide-reset" type="button" @click="resetFilters">显示全部 {{ ABOUT_SITE_GUIDE_ENTRIES.length }} 个入口</button>
    </div>

    <p class="guide-footer">本目录不读取私密内容，也不会替你登录、展开隐藏工具或执行页面操作。展开后可按 Escape 收起。</p>
  </section>
</template>

<style scoped>
.about-site-guide { display: grid; gap: 14px; min-width: 0; color: var(--text-normal); }
.guide-header { display: grid; gap: 6px; }
.guide-header h3 { margin: 0; color: var(--text-strong); font-size: 15px; }
.guide-intro, .guide-summary, .guide-access-note, .guide-footer, .guide-search-note { margin: 0; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.guide-intro { max-width: 58ch; }
.guide-controls { display: grid; gap: 8px; min-width: 0; }
.guide-search-label, .guide-filter { color: var(--text-strong); font-size: 12px; }
.guide-search { width: 100%; min-width: 0; min-height: 44px; }
.guide-filter { display: grid; gap: 8px; align-content: start; }
.guide-filter select.field { width: 100%; min-width: 0; min-height: 44px; }
.guide-reset { min-height: 44px; border: 1px solid rgba(255,255,255,.18); border-radius: 10px; background: transparent; color: var(--text-strong); padding: 8px 12px; font: inherit; cursor: pointer; text-align: center; justify-self: start; }
.guide-reset:disabled { opacity: .55; cursor: default; }
.guide-reset:not(:disabled):hover { border-color: var(--accent-soft); }
.guide-results { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; }
.guide-result { display: grid; gap: 4px; min-width: 0; padding: 12px; border-radius: 12px; }
.guide-result-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.guide-result-title { display: inline-flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; min-width: 0; flex: 1 1 180px; color: var(--text-strong); font-size: 14px; font-weight: 600; text-decoration: none; text-underline-offset: 3px; overflow-wrap: anywhere; }
.guide-result-title:hover { text-decoration: underline; }
.guide-result-title span { flex: none; }
.guide-access { display: inline-flex; align-items: center; min-height: 24px; border: 1px solid rgba(255,255,255,.25); border-radius: 999px; padding: 2px 8px; font-size: 11px; line-height: 1.5; }
.guide-access.is-passphrase { border-style: dashed; }
.guide-summary { color: var(--text-normal); }
.guide-access-note, .guide-search-note { color: var(--text-muted); }
.guide-status { min-height: 1.5em; margin: 0; font-size: 12px; }
.guide-empty { display: grid; gap: 10px; border: 1px dashed rgba(255,255,255,.22); border-radius: 12px; padding: 14px; }
.guide-empty p { margin: 0; font-size: 13px; line-height: 1.65; }
.guide-footer { border-top: 1px solid rgba(255,255,255,.1); padding-top: 10px; color: var(--text-muted); }
:is(.guide-reset, .guide-result-title, .guide-search, .guide-filter select):focus-visible { outline: 2px solid #a5b4fc; outline-offset: 3px; }
@media (max-width: 420px) { .guide-result-title { flex-basis: 100%; } }
@media (forced-colors: active) {
  :is(.guide-reset, .guide-result-title, .guide-search, .guide-filter select):focus-visible { outline-color: Highlight; }
  .guide-access, .guide-result, .guide-empty, .guide-reset { border-color: CanvasText; }
}
</style>
