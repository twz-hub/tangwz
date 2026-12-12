<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  fetchCoupleWishes,
  fetchDeviceStatus,
  fetchGuestbook,
  fetchPosts,
} from '@/lib/api'
import { blogConfig, coupleConfig } from '@/config'
import { buildHubDataSummary, type HubDataSnapshotInput } from '@/lib/hubDataCards'

const router = useRouter()
const loading = ref(true)
const rawData = ref<HubDataSnapshotInput>({
  anniversary: coupleConfig.anniversary,
  blogSince: blogConfig.since,
})

async function loadSnapshot() {
  loading.value = true
  const [postsRes, gbRes, wishesRes, statusRes] = await Promise.allSettled([
    fetchPosts(50, 0),
    fetchGuestbook(),
    fetchCoupleWishes(),
    fetchDeviceStatus(),
  ])

  rawData.value = {
    anniversary: coupleConfig.anniversary,
    blogSince: blogConfig.since,
    posts: postsRes.status === 'fulfilled' ? postsRes.value.posts : [],
    guestbook: gbRes.status === 'fulfilled' ? gbRes.value : [],
    wishes: wishesRes.status === 'fulfilled' ? wishesRes.value : [],
    devices: statusRes.status === 'fulfilled' ? statusRes.value : undefined,
  }
  loading.value = false
}

onMounted(() => {
  void loadSnapshot()
})

const report = computed(() => buildHubDataSummary(rawData.value))
</script>

<template>
  <section class="hub-data-section" aria-label="全站数据脉冲">
    <div class="hub-data-head">
      <div class="hub-data-title-wrap">
        <span class="hub-data-dot" :class="{ loading }" />
        <span class="hub-data-title">全站实时脉冲</span>
        <span class="hub-data-pulse">相伴 {{ report.daysTogether }} 天 · 运行 {{ report.runningDays }} 天</span>
      </div>
      <div class="hub-data-meta">
        <button
          type="button"
          class="glass-chip hub-refresh-btn"
          :disabled="loading"
          @click="loadSnapshot"
        >
          {{ loading ? '同步中…' : '刷新数据' }}
        </button>
      </div>
    </div>

    <div class="hub-data-grid">
      <button
        v-for="card in report.cards"
        :key="card.id"
        type="button"
        class="glass hub-metric-card spotlight"
        :data-tone="card.tone"
        @click="router.push(card.to)"
      >
        <div class="metric-top">
          <span class="metric-title">{{ card.label }}</span>
          <span v-if="card.badge" class="metric-badge">{{ card.badge }}</span>
        </div>
        <div class="metric-value-row">
          <span class="metric-value">{{ card.value }}</span>
        </div>
        <div class="metric-sub">{{ card.subtext }}</div>
      </button>
    </div>
  </section>
</template>

<style scoped>
.hub-data-section {
  width: 100%;
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hub-data-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 0 4px;
}

.hub-data-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hub-data-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 10px #10b981;
}

.hub-data-dot.loading {
  background: #f59e0b;
  box-shadow: 0 0 10px #f59e0b;
}

.hub-data-title {
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.88);
}

.hub-data-pulse {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.hub-data-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hub-refresh-btn {
  padding: 4px 10px;
  font-size: 0.73rem;
  color: var(--text-muted);
  cursor: pointer;
}

.hub-data-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.hub-metric-card {
  padding: 13px 15px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 5px;
  color: var(--text);
  transition: transform 0.28s var(--ease-spring);
}

.hub-metric-card:hover {
  transform: translateY(-3px);
}

.metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.metric-title {
  font-size: 0.75rem;
  color: var(--text-muted);
  font-weight: 600;
}

.metric-badge {
  font-size: 0.68rem;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.82);
}

.metric-value-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 2px;
}

.metric-value {
  font-size: 1.32rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.metric-sub {
  font-size: 0.72rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
