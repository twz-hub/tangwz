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
  return { background: item.color ?? pickColor(item.name, PALETTE) }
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
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px;
}

.site {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 100%;
  padding: 10px 14px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition:
    background 0.2s,
    transform 0.2s,
    border-color 0.2s;
}

.site:not(.is-disabled):hover {
  background: var(--glass-hover);
  border-color: rgba(255, 255, 255, 0.2);
  transform: translateY(-2px);
}

.is-disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.tile {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 10px;
  color: #fff;
  font-weight: 700;
  font-size: 16px;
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
