<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { siteConfig } from '@/config'
import { fetchJson } from '@/utils'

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
  <section class="hero glass">
    <div class="avatar" aria-hidden="true">T</div>
    <h1 class="name">{{ siteConfig.name }}</h1>
    <p class="greeting">{{ siteConfig.greeting }}</p>
    <p class="quote">「{{ quote }}」</p>
  </section>
</template>

<style scoped>
.hero {
  padding: 36px 24px 28px;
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
  background: linear-gradient(135deg, #6366f1, #ec4899);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.12),
    0 0 24px rgba(129, 140, 248, 0.45);
}

.name {
  font-size: 30px;
  font-weight: 700;
  color: var(--text-strong);
  letter-spacing: 0.04em;
}

.greeting {
  margin-top: 8px;
  font-size: 16px;
  color: var(--text-normal);
}

.quote {
  margin-top: 14px;
  font-size: 14px;
  color: var(--text-dim);
}
</style>
