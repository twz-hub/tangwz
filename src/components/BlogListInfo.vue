<script setup lang="ts">
import { computed, ref } from 'vue'
import { blogConfig } from '@/config'
import { usePausableInterval } from '@/composables/usePausableInterval'
import type { PostSummary } from '@/lib/api'

const props = defineProps<{ posts: PostSummary[]; hasMore: boolean; tagCount: number; formatDate: (time: number) => string }>()
const now = ref(new Date())
usePausableInterval(() => {
  now.value = new Date()
}, 60_000)

const runDays = computed(() => {
  const [y = 2026, m = 1, d = 1] = blogConfig.since.split('-').map(Number)
  const today = Date.UTC(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  return Math.max(1, Math.floor((today - Date.UTC(y, m - 1, d)) / 86_400_000) + 1)
})

const latestUpdate = computed(() => {
  if (props.posts.length === 0) return '—'
  const latest = Math.max(...props.posts.map((p) => p.updated_at || p.created_at || 0))
  return props.formatDate(latest) || '—'
})
</script>

<template>
  <!-- 统计 -->
  <section class="stats glass enter" style="--d: 0.28s">
    <div class="stats-grid">
      <div class="stat-cell">
        <span class="stat-num">{{ posts.length }}{{ hasMore ? '+' : '' }}</span>
        <span class="stat-label">文章</span>
      </div>
      <div class="stat-cell">
        <span class="stat-num">{{ tagCount }}{{ hasMore ? '+' : '' }}</span>
        <span class="stat-label">标签</span>
      </div>
      <div class="stat-cell">
        <span class="stat-num">{{ runDays }}</span>
        <span class="stat-label">运行天数</span>
      </div>
    </div>
  </section>

  <!-- 站点信息 -->
  <section class="info glass enter" style="--d: 0.34s">
    <div class="info-grid">
      <div class="info-cell">
        <span class="info-label">建站日期</span>
        <span class="info-value">{{ blogConfig.since }}</span>
      </div>
      <div class="info-cell">
        <span class="info-label">最近更新</span>
        <span class="info-value">{{ latestUpdate }}</span>
      </div>
      <div class="info-cell">
        <span class="info-label">运行时间</span>
        <span class="info-value">{{ runDays }} 天</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.info { padding: 22px 26px; }
.stat-label {
  font-size: 12.5px;
  color: var(--text-dim);
}
/* ---------- 统计 ---------- */
.stats,
.info {
  display: grid;
  gap: 14px;
}
.stats { padding: 20px 22px; }

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.stat-cell,
.info-cell {
  display: grid;
  gap: 4px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.stat-cell { justify-items: center; padding: 18px 14px; }
.info-cell { padding: 14px 18px; }

.stat-num {
  font-size: 28px;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

/* ---------- 站点信息 / 历程 ---------- */
.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.info-label {
  font-size: 12px;
  color: var(--text-dim);
}

.info-value {
  font-size: 15px;
  font-weight: 600;
  color: var(--blog-ink-strong);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 900px) {
  .stats-grid { gap: 10px; }
}
@media (max-width: 520px) {
  .stats, .info { padding-inline: 18px; }
  .stats-grid {
    gap: 7px;
  }

  .stat-cell {
    padding: 13px 6px;
  }

  .stat-num {
    font-size: 23px;
  }

  .info-grid {
    grid-template-columns: 1fr;
  }
}
</style>
