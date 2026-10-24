<script setup lang="ts">
import { siBilibili, siDiscord, siGithub, siQq } from 'simple-icons'

import { siteConfig } from '@/config'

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
      class="social"
      :href="social.url"
      target="_blank"
      rel="noopener"
      :title="social.name"
      :style="{ '--brand': iconMap[social.icon]?.brand ?? '#ffffff' }"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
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
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  color: var(--text-normal);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  transition:
    color 0.2s,
    transform 0.2s,
    border-color 0.2s;
}

.social:hover {
  color: var(--brand);
  border-color: var(--brand);
  transform: translateY(-2px);
}
</style>
