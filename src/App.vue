<script setup lang="ts">
import Backdrop from '@/components/Backdrop.vue'
import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import PageFooter from '@/components/PageFooter.vue'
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
        <TimePanel />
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

/*
 * 卡片按内容自然大小分配，不拉伸；整组在视口内水平垂直居中，
 * 放不下的剩余空间就留空。正常桌面高度下不会出现滚动条。
 */
.container {
  flex: 1;
  width: min(1240px, 100% - 32px);
  margin: 0 auto;
  padding: 16px 0;
  display: grid;
  grid-template-columns: minmax(340px, 440px) minmax(420px, 1fr);
  gap: 20px;
  align-content: center;
  align-items: start;
}

.col-side,
.col-main {
  display: grid;
  gap: 20px;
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
}
</style>
