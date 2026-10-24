<script setup lang="ts">
import { onMounted, ref } from 'vue'

import SocialLinks from '@/components/SocialLinks.vue'
import { siteConfig } from '@/config'
import { useMinimal } from '@/composables/useMinimal'
import { fetchJson } from '@/utils'

const { minimal } = useMinimal()

const quote = ref(siteConfig.quote)

// 一言接口开启时，拉取随机句子替换固定标语；失败就保持兜底文案
onMounted(async () => {
  if (!siteConfig.useHitokoto) return
  try {
    interface HitokotoResponse {
      hitokoto: string
    }
    const data = await fetchJson<HitokotoResponse>(
      'https://v1.hitokoto.cn/?max_length=30',
      3500,
    )
    if (data.hitokoto) {
      quote.value = data.hitokoto
    }
  } catch {
    /* 网络失败时静默回退到固定标语 */
  }
})
</script>

<template>
  <!-- 无卡片外壳：内容直接浮在背景上方，像浮在水面上 -->
  <section class="hero">
    <div class="avatar" aria-hidden="true">T</div>
    <h1 class="name">{{ siteConfig.name }}</h1>
    <p class="greeting">{{ siteConfig.greeting }}</p>
    <p class="quote">「{{ quote }}」</p>
    <SocialLinks v-if="!minimal" class="hero-socials" />
  </section>
</template>

<style scoped>
.hero {
  padding: 12px 8px 0;
  text-align: center;
}

.avatar {
  width: 88px;
  height: 88px;
  margin: 0 auto 18px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  font-size: 40px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow:
    inset 0 2px 5px rgba(255, 255, 255, 0.45),
    inset 0 -5px 10px rgba(0, 0, 0, 0.2),
    0 0 0 4px rgba(255, 255, 255, 0.14),
    0 12px 32px rgba(129, 140, 248, 0.5);
}

.name {
  font-size: 30px;
  font-weight: 700;
  color: var(--text-strong);
  letter-spacing: 0.04em;
  text-shadow: 0 2px 16px rgba(2, 6, 23, 0.5);
}

.greeting {
  margin-top: 8px;
  font-size: 16px;
  color: var(--text-normal);
  text-shadow: 0 1px 10px rgba(2, 6, 23, 0.45);
}

.quote {
  margin-top: 18px;
  font-size: 14px;
  color: var(--text-dim);
  text-shadow: 0 1px 10px rgba(2, 6, 23, 0.45);
}

.hero-socials {
  margin-top: 26px;
}
</style>
