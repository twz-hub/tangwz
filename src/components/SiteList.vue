<script setup lang="ts">
import {
  siCloudflare,
  siGithub,
  siNeteasecloudmusic,
  siRss,
  siVercel,
} from 'simple-icons'

import { useSiteConfig } from '@/composables/useSiteConfig'

const siteConfig = useSiteConfig()

/**
 * 图标注册表：站点配置的 icon 字段对应这里的 key。
 * 全部用白色单色品牌图标，样式仿壁纸引擎磁贴：图标在上、名称在下。
 * 新增站点时在 iconMap 加一行、config.sites 加一条即可。
 */
const iconMap: Record<string, string> = {
  rss: siRss.path,
  love: 'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  todo: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  chat: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z',
  info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  github: siGithub.path,
  cloudflare: siCloudflare.path,
  vercel: siVercel.path,
  netease: siNeteasecloudmusic.path,
}
</script>

<template>
  <!-- 无卡片外壳：独立小磁贴直接浮在背景上；磁贴逐个错峰弹入（动画在包裹层，不占用磁贴的 hover transform） -->
  <nav class="sites" aria-label="网站列表">
    <div
      v-for="(site, index) in siteConfig.sites"
      :key="site.name"
      class="cell enter"
      :style="{ '--d': `${Math.min(0.48, 0.24 + index * 0.035)}s` }"
    >
      <!-- 站内路由（以 / 开头）用 RouterLink 同页跳转 -->
      <RouterLink
        v-if="!site.disabled && site.url.startsWith('/')"
        v-tilt
        class="site-tile spotlight"
        :to="site.url"
        :aria-label="site.name"
      >
        <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
          <path :d="iconMap[site.icon] ?? ''" />
        </svg>
        <span class="site-name">{{ site.name }}</span>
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
        <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
          <path :d="iconMap[site.icon] ?? ''" />
        </svg>
        <span class="site-name">{{ site.name }}</span>
      </a>
      <div
        v-else
        class="site-tile is-disabled"
        role="link"
        aria-disabled="true"
        :aria-label="`${site.name}（还未上线）`"
        title="还未上线"
      >
        <svg class="tile-icon" viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
          <path :d="iconMap[site.icon] ?? ''" />
        </svg>
        <span class="site-name">{{ site.name }}</span>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.sites {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
  min-width: 0;
}

.cell {
  min-width: 0;
}

/* 磨砂小磁贴：白色图标 + 下方站名，整块可点 */
.site-tile {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  aspect-ratio: 1;
  min-width: 0;
  padding: 12px 8px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(20px) saturate(1.5);
  -webkit-backdrop-filter: blur(20px) saturate(1.5);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.25),
    inset 0 -1px 1px rgba(255, 255, 255, 0.05),
    0 10px 28px rgba(2, 6, 23, 0.3);
  color: rgba(255, 255, 255, 0.92);
  touch-action: manipulation;
  transform: perspective(680px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition:
    background 0.25s var(--ease-spring),
    border-color 0.2s,
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

/* 图标随磁贴悬停轻轻弹大 */
.tile-icon {
  position: relative;
  z-index: 2;
  flex: 0 0 auto;
  transition: transform 0.35s var(--ease-spring);
}

.site-tile:not(.is-disabled):focus-visible {
  background: rgba(255, 255, 255, 0.22);
  border-color: rgba(255, 255, 255, 0.42);
  outline: 2px solid var(--accent-soft);
  outline-offset: 4px;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.3),
    0 16px 36px rgba(2, 6, 23, 0.4);
}

@media (hover: hover) and (pointer: fine) {
  .site-tile:not(.is-disabled):hover .tile-icon {
    transform: scale(1.1) translateY(-1px);
  }

  .site-tile:not(.is-disabled):hover {
    background: rgba(255, 255, 255, 0.2);
    border-color: rgba(255, 255, 255, 0.3);
    transform: perspective(680px) translateY(-3px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
    box-shadow:
      inset 0 1px 1px rgba(255, 255, 255, 0.3),
      0 16px 36px rgba(2, 6, 23, 0.4);
  }
}

.site-tile:not(.is-disabled):active {
  background: rgba(255, 255, 255, 0.23);
  transform: perspective(680px) scale(0.97);
  transition-duration: 0.12s;
}

.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.site-name {
  position: relative;
  z-index: 2;
  max-width: 100%;
  font-size: 14px;
  line-height: 1.4;
  letter-spacing: 0;
  text-align: center;
  overflow-wrap: anywhere;
}

@media (max-width: 540px) {
  .sites {
    gap: 12px;
  }

  .site-tile {
    border-radius: 16px;
    gap: 10px;
  }

  .tile-icon {
    width: 26px;
    height: 26px;
  }
}

@media (max-width: 359px) {
  .sites {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (hover: none), (pointer: coarse) {
  .site-tile.spotlight::before {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .site-tile,
  .site-tile:not(.is-disabled):hover,
  .site-tile:not(.is-disabled):active,
  .site-tile:not(.is-disabled):hover .tile-icon {
    transform: none;
  }
}
</style>
