<script setup lang="ts">
import { lixqConfig, tangwzConfig } from '@/config'

const HEART_PATH =
  'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 0.94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z'

const profiles = [
  {
    name: tangwzConfig.name,
    avatar: tangwzConfig.avatar,
    letter: tangwzConfig.name[0] ?? 'T',
    quote: tangwzConfig.quote,
    url: '/tangwz',
  },
  {
    name: lixqConfig.name,
    avatar: lixqConfig.avatar,
    letter: lixqConfig.name[0] ?? 'L',
    quote: lixqConfig.quote,
    url: '/lixq',
  },
]
</script>

<template>
  <div class="hub-page">
    <main class="container">
      <h1 class="signature enter-blur" style="--d: 0.1s">
        {{ tangwzConfig.name }} <span class="amp" aria-hidden="true">&</span>
        {{ lixqConfig.name }}
      </h1>
      <p class="sub enter-blur" style="--d: 0.22s">欢迎来到我们的小小角落</p>
      <p class="hint enter-blur" style="--d: 0.28s">选择一个主页，或从中间的心进入我们的共同空间</p>

      <div class="profiles">
        <!-- 入场动画放包裹层，hover 位移放卡片本体：fill-mode 动画会锁死同元素的 hover transform -->
        <div class="cell enter-blur" style="--d: 0.34s">
          <RouterLink class="profile-card glass spotlight" :to="profiles[0]!.url">
            <div class="avatar">
              <img v-if="profiles[0]!.avatar" :src="profiles[0]!.avatar" alt="" />
              <span v-else>{{ profiles[0]!.letter }}</span>
            </div>
            <p class="profile-name">{{ profiles[0]!.name }}</p>
            <p class="profile-quote">「{{ profiles[0]!.quote }}」</p>
          </RouterLink>
        </div>

        <!-- 两张卡片之间的心：隐藏入口，点了就去情侣空间 -->
        <RouterLink
          class="heart enter-blur"
          style="--d: 0.55s"
          to="/love"
          aria-label="情侣空间"
        >
          <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <path :d="HEART_PATH" />
          </svg>
        </RouterLink>

        <div class="cell enter-blur" style="--d: 0.46s">
          <RouterLink class="profile-card glass spotlight" :to="profiles[1]!.url">
            <div class="avatar">
              <img v-if="profiles[1]!.avatar" :src="profiles[1]!.avatar" alt="" />
              <span v-else>{{ profiles[1]!.letter }}</span>
            </div>
            <p class="profile-name">{{ profiles[1]!.name }}</p>
            <p class="profile-quote">「{{ profiles[1]!.quote }}」</p>
          </RouterLink>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.hub-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
}

.container {
  width: min(880px, 100%);
  display: grid;
  justify-items: center;
  gap: 28px;
}

.signature {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: clamp(38px, 6vw, 54px);
  font-weight: 400;
  line-height: 1.4;
  text-align: center;
  background: linear-gradient(
    115deg,
    #c7d2fe 0%,
    #a5b4fc 18%,
    #818cf8 34%,
    #e879f9 58%,
    #f5f3ff 64%,
    #f472b6 82%,
    #c4b5fd 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 16px rgba(167, 139, 250, 0.4));
  animation: hub-shine 9s ease-in-out infinite alternate;
}

.amp {
  font-size: 0.6em;
  color: rgba(244, 114, 182, 0.9);
}

@keyframes hub-shine {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 100% 50%;
  }
}

.sub {
  margin-top: -14px;
  font-size: 14.5px;
  color: var(--text-dim);
  letter-spacing: 0.14em;
}

.hint {
  margin-top: -14px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.42);
  text-align: center;
}

/* 两张个人主页卡片并列，心在中间 */
.profiles {
  position: relative;
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: stretch;
  gap: 26px;
  margin-top: 6px;
}

/* 入场动画包裹层（见模板注释） */
.cell {
  display: grid;
}

.profile-card {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 10px;
  padding: 34px 26px 28px;
  cursor: pointer;
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s;
}

.profile-card:hover {
  background: var(--glass-hover);
  transform: translateY(-4px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    0 20px 52px rgba(2, 6, 23, 0.5);
}

.avatar {
  position: relative;
  width: 84px;
  height: 84px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 34px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.14),
    0 10px 28px rgba(129, 140, 248, 0.45);
  transition: transform 0.3s var(--ease-spring);
}

.profile-card:hover .avatar {
  transform: scale(1.06);
}

.avatar img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.profile-name {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 25px;
  color: var(--text-strong);
}

.profile-quote {
  max-width: 240px;
  font-size: 13px;
  color: var(--text-dim);
}

/* 中间的心：跳动的粉色，点它去情侣空间 */
.heart {
  align-self: center;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: rgba(244, 114, 182, 0.12);
  border: 1px solid rgba(244, 114, 182, 0.3);
  color: #f472b6;
  filter: drop-shadow(0 0 16px rgba(244, 114, 182, 0.55));
  animation: hub-heart 1.6s ease-in-out infinite;
  transition: background 0.25s;
}

.heart:hover {
  background: rgba(244, 114, 182, 0.22);
  animation-duration: 0.9s;
}

@keyframes hub-heart {
  0%,
  100% {
    transform: var(--heart-rotation, rotate(0deg)) scale(1);
  }
  25% {
    transform: var(--heart-rotation, rotate(0deg)) scale(1.18);
  }
  45% {
    transform: var(--heart-rotation, rotate(0deg)) scale(1.04);
  }
  65% {
    transform: var(--heart-rotation, rotate(0deg)) scale(1.14);
  }
}

@media (max-width: 720px) {
  .profiles {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  /* 竖排时爱心保持直立（旋转 90° 会像歪的），略缩一号 */
  .heart {
    justify-self: center;
    --heart-rotation: rotate(0deg);
    width: 50px;
    height: 50px;
  }

  .heart svg {
    width: 26px;
    height: 26px;
  }
}

@media (max-width: 480px) {
  .hub-page {
    padding: 28px 12px;
  }

  .signature {
    font-size: clamp(34px, 11vw, 46px);
  }

  .hint {
    max-width: 270px;
    line-height: 1.7;
  }
}
</style>
