<script setup lang="ts">
import { ref } from 'vue'

import Backdrop from '@/components/Backdrop.vue'
import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import PageFooter from '@/components/PageFooter.vue'
import SearchPanel from '@/components/SearchPanel.vue'
import SiteList from '@/components/SiteList.vue'
import SocialLinks from '@/components/SocialLinks.vue'
import TimePanel from '@/components/TimePanel.vue'

const MINIMAL_KEY = 'tangwz:minimal'

function readMinimal(): boolean {
  try {
    return localStorage.getItem(MINIMAL_KEY) === '1'
  } catch {
    return false
  }
}

const minimal = ref(readMinimal())

function toggleMinimal() {
  minimal.value = !minimal.value
  try {
    localStorage.setItem(MINIMAL_KEY, minimal.value ? '1' : '0')
  } catch {
    /* 隐私模式下存不了就算了 */
  }
}
</script>

<template>
  <Backdrop />
  <div class="page" :class="{ 'is-minimal': minimal }">
    <main class="container">
      <HeroCard />
      <SocialLinks v-if="!minimal" />
      <DevicePanel v-if="!minimal" />
      <SearchPanel />
      <TimePanel />
      <SiteList v-if="!minimal" />
    </main>
    <PageFooter />
    <button class="minimal-toggle glass" type="button" @click="toggleMinimal">
      {{ minimal ? '退出极简模式' : '进入极简模式' }}
    </button>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.container {
  width: min(680px, 100% - 32px);
  margin: 0 auto;
  padding-top: 7vh;
  display: grid;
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

@media (max-width: 480px) {
  .container {
    padding-top: 4vh;
  }
}
</style>
