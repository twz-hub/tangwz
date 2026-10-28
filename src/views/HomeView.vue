<script setup lang="ts">
import { provide } from 'vue'
import { useRoute } from 'vue-router'

import DevicePanel from '@/components/DevicePanel.vue'
import HeroCard from '@/components/HeroCard.vue'
import PageFooter from '@/components/PageFooter.vue'
import SiteList from '@/components/SiteList.vue'
import TimePanel from '@/components/TimePanel.vue'
import { PROFILE_KEY, SITE_CONFIG_KEY, resolveProfile } from '@/composables/useSiteConfig'
import { useMinimal } from '@/composables/useMinimal'

const route = useRoute()
// 同一个 HomeView 服务两个主页实例（/tangwz = Tangwz，/lixq = Lixq），向子组件注入对应配置
const profileKey = String(route.meta.profile ?? 'tangwz')
provide(SITE_CONFIG_KEY, resolveProfile(profileKey))
provide(PROFILE_KEY, profileKey)

const { minimal, toggle } = useMinimal()
</script>

<template>
  <div class="page" :class="{ 'is-minimal': minimal }">
    <main class="container">
      <div class="col-side">
        <HeroCard class="m-hero" />
        <DevicePanel v-if="!minimal" class="enter m-device" style="--d: 0.62s" />
      </div>
      <div class="col-main">
        <TimePanel class="enter m-time" style="--d: 0.62s" />
        <SiteList v-if="!minimal" class="m-sites" />
      </div>
    </main>
    <PageFooter class="enter" style="--d: 0.85s" />
    <button class="minimal-toggle glass enter" style="--d: 0.95s" type="button" @click="toggle">
      {{ minimal ? '退出极简模式' : '进入极简模式' }}
    </button>
  </div>
</template>

<style scoped>
/*
 * 卡片按内容自然大小分配；两列拉伸到同高（四边对齐），
 * 列内用 space-between，高度差全部落进两卡之间的中缝——"中间可空，四边对齐"。
 */
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  /* 抬到背景层之上（Backdrop 是 fixed z-index:0） */
  position: relative;
  z-index: 1;
}

.container {
  flex: 1;
  width: min(1520px, 100% - 64px);
  margin: 0 auto;
  padding: clamp(28px, 7vh, 78px) 0 30px;
  display: grid;
  /* 两列等宽（约 460px）并整体居中：右列不再吃满剩余宽度，自然靠向中间 */
  grid-template-columns: minmax(340px, 460px) minmax(340px, 460px);
  gap: clamp(48px, 7vw, 96px);
  justify-content: center;
  align-content: center;
}

.col-side,
.col-main {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 32px;
}

/* 极简模式下右列整列隐藏，收成居中单列 */
.is-minimal .container {
  grid-template-columns: minmax(340px, 440px);
  justify-content: center;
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
    width: min(620px, 100% - 32px);
    align-content: start;
    padding-top: 34px;
    /* 手机上改成"身份 → 时间 → 设备 → 磁贴"的自然浏览顺序 */
    display: flex;
    flex-direction: column;
    row-gap: 28px;
  }

  /* 列容器退场，让四张卡直接参与 container 的排序 */
  .col-side,
  .col-main {
    display: contents;
  }

  .m-time {
    order: 2;
  }

  .m-device {
    order: 3;
  }

  .m-sites {
    order: 4;
  }
}

@media (max-width: 540px) {
  .container {
    width: min(100% - 24px, 440px);
    padding-top: 22px;
    row-gap: 24px;
  }

  .minimal-toggle {
    right: 12px;
    bottom: 18px;
    padding: 7px 10px;
    font-size: 12px;
  }
}
</style>
