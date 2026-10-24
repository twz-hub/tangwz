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
  github: { path: siGithub.path, brand: siGithub.hex },
  bilibili: { path: siBilibili.path, brand: siBilibili.hex },
  discord: { path: siDiscord.path, brand: siDiscord.hex },
  qq: { path: siQq.path, brand: siQq.hex },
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
      target="_blank"
      rel="noopener"
      :title="social.name"
      :style="{ '--brand': iconMap[social.icon]?.brand ?? '#ffffff' }"
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        <path :d="iconMap[social.icon]?.path ?? ''" />
      </svg>
    </a>
  </nav>
</template>

<style scoped>
.socials {
  display: flex;
  justify-content: center;
  gap: 14px;
  flex-wrap: wrap;
}

.social {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  color: rgba(255, 255, 255, 0.85);
  transition:
    transform 0.25s var(--ease-spring),
    color 0.2s,
    border-color 0.2s,
    box-shadow 0.25s;
}

.social:hover {
  color: var(--brand);
  border-color: color-mix(in srgb, var(--brand) 55%, transparent);
  transform: translateY(-3px);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.32),
    inset 0 -1px 1px rgba(255, 255, 255, 0.07),
    0 10px 26px color-mix(in srgb, var(--brand) 38%, rgba(2, 6, 23, 0.4));
}

.social:active {
  transform: translateY(-1px) scale(0.97);
}
</style>
