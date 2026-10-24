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
    <div class="avatar enter-blur" style="--d: 0.15s" aria-hidden="true">T</div>
    <h1 class="name">{{ siteConfig.name }}</h1>
    <p class="greeting enter-blur" style="--d: 0.34s">{{ siteConfig.greeting }}</p>
    <p class="quote enter-blur" style="--d: 0.44s">「{{ quote }}」</p>
    <SocialLinks v-if="!minimal" class="hero-socials enter" style="--d: 0.54s" />
  </section>
</template>

<style scoped>
.hero {
  padding: 16px 8px 4px;
  text-align: center;
}

.avatar {
  width: 96px;
  height: 96px;
  margin: 0 auto 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  font-size: 44px;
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

/* 艺术字：手写连笔字体（Pacifico）+ 渐变填充 + 流动光泽 + 柔光晕 */
.name {
  margin-top: 10px;
  font-family: 'Pacifico', 'Segoe Script', 'Comic Sans MS', cursive;
  font-size: 44px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0;
  /* 独立 rotate 属性，不占用动画/过渡的 transform；微微倾斜更奔放 */
  rotate: -2deg;
  background: linear-gradient(
    120deg,
    #a5b4fc 0%,
    #818cf8 22%,
    #c084fc 45%,
    #e879f9 65%,
    #f472b6 82%,
    #c4b5fd 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.45));
  /* 入场先模糊浮起（0.28s 进场），站定后渐变才开始流动 */
  animation:
    rise-in-blur 0.9s var(--ease-soft) 0.28s both,
    name-shine 9s ease-in-out 1.4s infinite alternate;
  transition: rotate 0.45s var(--ease-spring);
}

.name:hover {
  rotate: 0deg;
}

@keyframes name-shine {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 100% 50%;
  }
}

.greeting {
  margin-top: 10px;
  font-size: 17px;
  color: var(--text-normal);
  text-shadow: 0 1px 10px rgba(2, 6, 23, 0.45);
}

.quote {
  margin-top: 20px;
  font-size: 15px;
  color: var(--text-dim);
  text-shadow: 0 1px 10px rgba(2, 6, 23, 0.45);
}

.hero-socials {
  margin-top: 28px;
}
</style>
