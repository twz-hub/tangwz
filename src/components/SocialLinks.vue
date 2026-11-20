<script setup lang="ts">
import { useSiteConfig } from '@/composables/useSiteConfig'
import { brandIcons } from '@/lib/brand-icons'

const siteConfig = useSiteConfig()

/**
 * 图标注册表：社交链接的 icon 字段对应这里的 key。
 * 品牌图标来自 simple-icons；mail 用的是 Material Design 的信封图标。
 * 新增图标时在 iconMap 加一行即可。
 */
const MAIL_PATH =
  'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z'

const iconMap: Record<string, string> = {
  github: brandIcons.github,
  bilibili: brandIcons.bilibili,
  discord: brandIcons.discord,
  qq: brandIcons.qq,
  mail: MAIL_PATH,
  cloudflare: brandIcons.cloudflare,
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
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        <path :d="iconMap[social.icon] ?? ''" />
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
  color: rgba(255, 255, 255, 0.88);
  border-color: rgba(255, 255, 255, 0.1);
  border-top-color: rgba(255, 255, 255, 0.2);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.08),
    0 6px 18px rgba(2, 6, 23, 0.22);
  touch-action: manipulation;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring),
    color 0.2s,
    border-color 0.2s,
    box-shadow 0.25s;
}

.social > svg {
  filter: drop-shadow(0 1px 3px rgba(2, 6, 23, 0.25));
  transition: transform 0.25s var(--ease-spring);
}

.social:focus-visible {
  color: #fff;
  border-radius: var(--radius-chip);
  outline: 2px solid rgba(255, 255, 255, 0.72);
  outline-offset: 4px;
  border-color: rgba(255, 255, 255, 0.3);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    0 0 18px rgba(255, 255, 255, 0.035),
    0 8px 20px rgba(2, 6, 23, 0.28);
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
    background: rgba(255, 255, 255, 0.035);
    border-color: rgba(255, 255, 255, 0.2);
    border-top-color: rgba(255, 255, 255, 0.36);
    transform: translateY(-2px);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.2),
      0 0 18px rgba(255, 255, 255, 0.035),
      0 10px 22px rgba(2, 6, 23, 0.28);
  }

  .social:hover > svg {
    transform: scale(1.05);
  }

  .social:hover .social-tooltip {
    opacity: 1;
    visibility: visible;
    transform: translate(var(--tooltip-x, -50%), 0);
  }
}

.social:active {
  color: #fff;
  background: rgba(255, 255, 255, 0.065);
  transform: scale(0.95);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.2),
    0 3px 10px rgba(2, 6, 23, 0.2);
  transition-duration: 0.12s;
}

@media (max-width: 540px) {
  .socials { gap: 8px; }
  .social { width: 44px; height: 44px; flex-basis: 44px; }
}

@media (max-width: 359px) {
  .socials:has(> :nth-child(6):last-child) {
    display: grid;
    grid-template-columns: repeat(3, 44px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .social:hover,
  .social:active,
  .social:hover > svg {
    transform: none;
  }

  .social-tooltip {
    transition: none;
  }
}
</style>
