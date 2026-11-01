<script setup lang="ts">
import { siBilibili, siDiscord, siGithub, siQq } from 'simple-icons'

import { useSiteConfig } from '@/composables/useSiteConfig'

const siteConfig = useSiteConfig()

/**
 * 图标注册表：社交链接的 icon 字段对应这里的 key。
 * 品牌图标来自 simple-icons；mail 用的是 Material Design 的信封图标。
 * 新增图标时在 iconMap 加一行即可。
 */
interface IconGlyph {
  path: string
  brand: string
}

const MAIL_PATH =
  'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z'

const iconMap: Record<string, IconGlyph> = {
  github: { path: siGithub.path, brand: `#${siGithub.hex}` },
  bilibili: { path: siBilibili.path, brand: `#${siBilibili.hex}` },
  discord: { path: siDiscord.path, brand: `#${siDiscord.hex}` },
  qq: { path: siQq.path, brand: `#${siQq.hex}` },
  mail: { path: MAIL_PATH, brand: '#818cf8' },
}
</script>

<template>
  <nav class="socials" aria-label="社交链接">
    <a
      v-for="social in siteConfig.socials"
      :key="social.name"
      class="social glass-chip"
      :href="social.url"
      :target="social.url.startsWith('mailto:') ? undefined : '_blank'"
      rel="noopener"
      :aria-label="social.name"
      :style="{ '--brand': iconMap[social.icon]?.brand ?? '#ffffff' }"
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        <path :d="iconMap[social.icon]?.path ?? ''" />
      </svg>
      <span class="social-tooltip" aria-hidden="true">{{ social.name }}</span>
    </a>
  </nav>
</template>

<style scoped>
.socials {
  display: flex;
  justify-content: center;
  gap: 14px;
  flex-wrap: wrap;
  min-width: 0;
}

.social {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  flex: 0 0 48px;
  color: rgba(255, 255, 255, 0.92);
  touch-action: manipulation;
  transition:
    transform 0.25s var(--ease-spring),
    color 0.2s,
    border-color 0.2s,
    box-shadow 0.25s;
}

.social:focus-visible {
  color: #fff;
  border-radius: var(--radius-chip);
  outline: 2px solid var(--accent-soft);
  outline-offset: 4px;
  border-color: rgba(255, 255, 255, 0.3);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.32),
    inset 0 -1px 1px rgba(255, 255, 255, 0.07),
    0 10px 26px color-mix(in srgb, var(--brand) 38%, rgba(2, 6, 23, 0.4));
}

.social-tooltip {
  position: absolute;
  z-index: 20;
  bottom: calc(100% + 9px);
  left: 50%;
  width: max-content;
  max-width: 140px;
  padding: 4px 9px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 6px;
  background: rgba(8, 11, 24, 0.94);
  color: #fff;
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0;
  text-align: center;
  overflow-wrap: anywhere;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transform: translate(var(--tooltip-x, -50%), 3px);
  transition: opacity 0.16s, transform 0.16s, visibility 0.16s;
}

.social:focus-visible .social-tooltip {
  opacity: 1;
  visibility: visible;
  transform: translate(var(--tooltip-x, -50%), 0);
}

.social:first-child .social-tooltip {
  left: 0;
  --tooltip-x: 0;
}

.social:last-child .social-tooltip {
  right: 0;
  left: auto;
  --tooltip-x: 0;
}

@media (hover: hover) and (pointer: fine) {
  .social:hover {
    color: #fff;
    border-color: rgba(255, 255, 255, 0.3);
    transform: translateY(-3px);
    box-shadow:
      inset 0 1px 1px rgba(255, 255, 255, 0.32),
      inset 0 -1px 1px rgba(255, 255, 255, 0.07),
      0 10px 26px color-mix(in srgb, var(--brand) 38%, rgba(2, 6, 23, 0.4));
  }

  .social:hover .social-tooltip {
    opacity: 1;
    visibility: visible;
    transform: translate(var(--tooltip-x, -50%), 0);
  }
}

.social:active {
  transform: scale(0.95);
  transition-duration: 0.12s;
}

@media (prefers-reduced-motion: reduce) {
  .social:hover,
  .social:active {
    transform: none;
  }

  .social-tooltip {
    transition: none;
  }
}
</style>
