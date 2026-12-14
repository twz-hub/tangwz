<script setup lang="ts">
import { computed } from 'vue'
import { useSiteConfig } from '@/composables/useSiteConfig'
import { brandIcons } from '@/lib/brand-icons'

const props = defineProps<{ order?: string[] }>()
const configured = useSiteConfig()
// Reorder actual nodes so keyboard focus follows the displayed order. Only the
// injected profile can supply a tile's URL, icon, disabled state and label.
const siteConfig = computed(() => {
  if (!props.order?.length) return configured
  const remaining = new Map(configured.sites.map(site => [site.name, site]))
  const sites = []
  for (const name of props.order) {
    const site = remaining.get(name)
    if (site) { sites.push(site); remaining.delete(name) }
  }
  return { ...configured, sites: [...sites, ...remaining.values()] }
})

const ARROW_PATH = 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z'
const EXTERNAL_PATH = 'M14 3h7v7h-2V6.41l-9.3 9.3-1.41-1.42 9.3-9.29H14V3zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'

/**
 * 图标注册表：站点配置的 icon 字段对应这里的 key。
 * 全部用白色单色品牌图标，样式仿壁纸引擎磁贴：图标在上、名称在下。
 * 新增站点时在 iconMap 加一行、config.sites 加一条即可。
 */
const iconMap: Record<string, string> = {
  rss: brandIcons.rss,
  love: 'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  todo: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  chat: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z',
  info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  github: brandIcons.github,
  cloudflare: brandIcons.cloudflare,
  vercel: brandIcons.vercel,
  netease: brandIcons.netease,
}
</script>

<template>
  <!-- 无卡片外壳：独立小磁贴直接浮在背景上；磁贴逐个错峰弹入（动画在包裹层，不占用磁贴的 hover transform） -->
  <nav class="sites" aria-label="网站列表">
    <div
      v-for="(site, index) in siteConfig.sites"
      :key="site.name"
      class="cell enter"
      :style="{ '--d': `${Math.min(0.24, 0.08 + index * 0.025)}s` }"
    >
      <!-- 站内路由（以 / 开头）用 RouterLink 同页跳转 -->
      <RouterLink
        v-if="!site.disabled && site.url.startsWith('/')"
        v-tilt
        class="site-tile spotlight"
        :to="site.url"
        :aria-label="site.name"
      >
        <span class="tile-icon-frame" aria-hidden="true">
          <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <use v-if="brandIcons[site.icon]" :href="brandIcons[site.icon]" />
            <path v-else :d="iconMap[site.icon] ?? ''" />
          </svg>
        </span>
        <span class="site-name">{{ site.name }}</span>
        <svg class="tile-arrow" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path :d="ARROW_PATH" />
        </svg>
      </RouterLink>
      <a
        v-else-if="!site.disabled"
        v-tilt
        class="site-tile spotlight"
        :href="site.url"
        target="_blank"
        rel="noopener"
        :aria-label="`${site.name}（在新标签页打开）`"
        :title="`${site.name}（在新标签页打开）`"
      >
        <span class="tile-icon-frame" aria-hidden="true">
          <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <use v-if="brandIcons[site.icon]" :href="brandIcons[site.icon]" />
            <path v-else :d="iconMap[site.icon] ?? ''" />
          </svg>
        </span>
        <span class="site-name">{{ site.name }}</span>
        <svg class="tile-arrow" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path :d="EXTERNAL_PATH" />
        </svg>
      </a>
      <div
        v-else
        class="site-tile is-disabled"
        role="link"
        aria-disabled="true"
        :aria-label="`${site.name}（还未上线）`"
        title="还未上线"
      >
        <span class="tile-icon-frame" aria-hidden="true">
          <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <use v-if="brandIcons[site.icon]" :href="brandIcons[site.icon]" />
            <path v-else :d="iconMap[site.icon] ?? ''" />
          </svg>
        </span>
        <span class="site-name">{{ site.name }}</span>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.sites { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(12px, 1.4vw, 18px); min-width: 0; }
.cell { min-width: 0; }
/* Independent square tiles; animation remains on the outer cell. */
.site-tile {
  position: relative; isolation: isolate; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: clamp(9px, 1.2vw, 13px);
  width: 100%; aspect-ratio: 1; min-width: 0; min-height: 84px;
  padding: clamp(10px, 1.5vw, 16px); overflow: hidden;
  border: 1px solid rgba(255,255,255,.13); border-top-color: rgba(255,255,255,.25);
  border-radius: 20px; background: rgba(255,255,255,.075);
  backdrop-filter: blur(22px) saturate(1.55) brightness(1.04);
  -webkit-backdrop-filter: blur(22px) saturate(1.55) brightness(1.04);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.1), 0 9px 26px rgba(2,6,23,.2);
  color: var(--home-ink-strong); touch-action: manipulation;
  transform: perspective(680px) rotateX(var(--tilt-x,0deg)) rotateY(var(--tilt-y,0deg));
  transition: background .2s, border-color .2s, transform .28s var(--ease-spring);
}
.tile-icon-frame { display: grid; place-items: center; width: clamp(38px,35%,50px); aspect-ratio: 1; flex: none; }
.tile-icon { display: block; width: clamp(22px,56%,30px); height: auto; }
.site-name { max-width: 100%; font-size: clamp(.76rem,1.15vw,.88rem); font-weight: 560; line-height: 1.3; text-align: center; text-shadow: 0 1px 5px #020617; overflow-wrap: anywhere; }
.tile-arrow { position: absolute; top: 11px; right: 11px; width: 14px; height: 14px; opacity: 0; pointer-events: none; }
.site-tile[target='_blank'] .tile-arrow { opacity: .62; }
.site-tile:not(.is-disabled):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 5px; }
.site-tile:focus-visible .tile-arrow { opacity: 1; }
@media (hover: hover) and (pointer: fine) {
  .site-tile:not(.is-disabled):hover { background: rgba(255,255,255,.11); border-color: rgba(255,255,255,.3); transform: perspective(680px) translateY(-3px) rotateX(var(--tilt-x,0deg)) rotateY(var(--tilt-y,0deg)); }
  .site-tile:hover .tile-arrow { opacity: .72; }
}
.site-tile:not(.is-disabled):active { background: rgba(255,255,255,.14); transform: scale(.975); }
.is-disabled { opacity: .46; cursor: not-allowed; }
@media (hover: none), (pointer: coarse) {
  .site-tile.spotlight:not(:focus-visible)::before { opacity: 0; }
  .site-tile:not(.is-disabled) .tile-arrow { opacity: .38; }
}
@media (max-width: 540px) {
  .sites { gap: 10px; }
  .site-tile { border-radius: 16px; padding: 9px 6px; }
}
@media (max-width: 359px) {
  .sites { gap: 8px; }
  .site-tile { padding: 8px 4px; gap: 7px; }
  .tile-icon-frame { width: 36px; }
  .tile-icon { width: 21px; }
  .site-name { font-size: .75rem; }
  .tile-arrow { top: 7px; right: 7px; width: 12px; height: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .cell { animation: none; opacity: 1; transform: none; }
  .site-tile.spotlight::before { transition: none; }
  .site-tile,
  .site-tile:not(.is-disabled):hover,
  .site-tile:not(.is-disabled):active { transform: none; transition: none; }
}
</style>
