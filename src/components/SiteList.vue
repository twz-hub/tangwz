<script setup lang="ts">
import { siteConfig, type SiteItem } from '@/config'
import { pickColor } from '@/utils'

const PALETTE = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#ef4444',
  '#3b82f6',
]

function tileStyle(item: SiteItem) {
  const base = item.color ?? pickColor(item.name, PALETTE)
  // 亮部同色提亮、暗部同色压暗，形成有立体感的双色渐变
  return {
    background: `linear-gradient(145deg, color-mix(in srgb, ${base} 78%, #ffffff), ${base} 55%, color-mix(in srgb, ${base} 72%, #000000))`,
  }
}
</script>

<template>
  <section class="sites glass">
    <h2 class="panel-title">网站列表</h2>
    <ul class="site-grid">
      <li v-for="site in siteConfig.sites" :key="site.name">
        <a
          v-if="!site.disabled"
          class="site"
          :href="site.url"
          target="_blank"
          rel="noopener"
        >
          <span class="tile" :style="tileStyle(site)" aria-hidden="true">{{ site.name[0] }}</span>
          <span class="site-info">
            <span class="site-name">{{ site.name }}</span>
            <span v-if="site.desc" class="site-desc">{{ site.desc }}</span>
          </span>
          <span class="arrow" aria-hidden="true">↗</span>
        </a>
        <div v-else class="site is-disabled" title="还未上线">
          <span class="tile" :style="tileStyle(site)" aria-hidden="true">{{ site.name[0] }}</span>
          <span class="site-info">
            <span class="site-name">{{ site.name }}</span>
            <span v-if="site.desc" class="site-desc">{{ site.desc }}</span>
          </span>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.sites {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
}

.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
  margin-bottom: 12px;
}

.site-grid {
  list-style: none;
  flex: 1;
  align-content: space-evenly;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 14px;
}

.site {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 100%;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.06);
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    border-color 0.2s,
    box-shadow 0.25s;
}

.site:not(.is-disabled):hover {
  background: var(--glass-hover);
  border-color: rgba(255, 255, 255, 0.24);
  transform: translateY(-2px);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.14),
    0 10px 24px rgba(2, 6, 23, 0.35);
}

.site:not(.is-disabled):active {
  transform: translateY(0) scale(0.98);
}

.is-disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.tile {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border-radius: 12px;
  color: #fff;
  font-weight: 700;
  font-size: 16px;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.45),
    inset 0 -2px 4px rgba(0, 0, 0, 0.18),
    0 4px 12px rgba(2, 6, 23, 0.35);
}

.site-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.site-name {
  font-size: 14px;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.site-desc {
  font-size: 12px;
  color: var(--text-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.arrow {
  color: var(--text-dim);
  opacity: 0;
  transition: opacity 0.2s;
}

.site:not(.is-disabled):hover .arrow {
  opacity: 1;
}
</style>
