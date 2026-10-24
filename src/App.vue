<script setup lang="ts">
import Backdrop from '@/components/Backdrop.vue'
import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import PageFooter from '@/components/PageFooter.vue'
import SearchPanel from '@/components/SearchPanel.vue'
import SiteList from '@/components/SiteList.vue'
import TimePanel from '@/components/TimePanel.vue'
import { useMinimal } from '@/composables/useMinimal'

const { minimal, toggle } = useMinimal()
</script>

<template>
  <Backdrop />
  <div class="page" :class="{ 'is-minimal': minimal }">
    <main class="container">
      <div class="col-side">
        <HeroCard />
        <DevicePanel v-if="!minimal" />
      </div>
      <div class="col-main">
        <div class="top-row">
          <SearchPanel />
          <TimePanel />
        </div>
        <SiteList v-if="!minimal" />
      </div>
    </main>
    <PageFooter />
    <button class="minimal-toggle glass" type="button" @click="toggle">
      {{ minimal ? '退出极简模式' : '进入极简模式' }}
    </button>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

/* 仪表盘式双栏：左列个人区，右列工具区，铺满视口不滚动 */
.container {
  flex: 1;
  width: min(1440px, 100% - 32px);
  margin: 0 auto;
  padding: 24px 0 12px;
  display: grid;
  grid-template-columns: minmax(300px, 5fr) 8fr;
  gap: 16px;
}

.col-side {
  display: grid;
  gap: 16px;
  grid-template-rows: auto 1fr;
}

.col-main {
  display: grid;
  gap: 16px;
  grid-template-rows: auto 1fr;
  min-height: 0;
}

.top-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.minimal-toggle {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 10;
  padding: 8px 14px;
  font-size: 13px;
  color: var(--text-normal);
  cursor: pointer;
  transition: background 0.2s;
}

.minimal-toggle:hover {
  background: var(--glass-hover);
}

@media (max-width: 1023px) {
  .container {
    grid-template-columns: 1fr;
  }

  .top-row {
    grid-template-columns: 1fr;
  }
}
</style>
