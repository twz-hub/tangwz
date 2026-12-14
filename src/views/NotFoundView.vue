<script setup lang="ts">
import { lixqName, tangwzName } from '@/config/site-names'

const entrances = [
  { name: 'Home 主页', url: '/' },
  { name: 'Blog 博客', url: '/blog' },
  { name: 'Hub 关于', url: '/about' },
  { name: 'Guestbook 留言板', url: '/guestbook' },
  { name: `${tangwzName} 的主页`, url: '/tangwz' },
  { name: `${lixqName} 的主页`, url: '/lixq' },
  { name: '情侣空间', url: '/love' },
  { name: '我们的小窝', url: '/nest' },
]

function goBack(): void {
  // 不引 vue-router：404 页预算小，直接用浏览器历史（SPA 内返回同样生效）
  if (window.history.length > 1) window.history.back()
  else window.location.assign('/')
}

function goHome(): void {
  window.location.assign('/')
}
</script>

<template>
  <div class="notfound-page">
    <main class="card glass liquid-glass enter">
      <div class="code-wrap enter-blur" style="--d: 0.1s">
        <svg class="orbit" viewBox="0 0 240 120" fill="none" aria-hidden="true">
          <ellipse cx="120" cy="60" rx="108" ry="34" transform="rotate(-11 120 60)" stroke="rgba(165,180,252,0.28)" stroke-width="1.2" stroke-dasharray="4 5" />
          <ellipse cx="120" cy="60" rx="82" ry="24" transform="rotate(9 120 60)" stroke="rgba(244,114,182,0.24)" stroke-width="1" />
          <circle cx="28" cy="48" r="2.5" fill="#c7d2fe" opacity="0.85" />
          <circle cx="206" cy="44" r="2" fill="#f472b6" opacity="0.85" />
          <circle cx="182" cy="86" r="1.5" fill="#e9d5ff" opacity="0.7" />
        </svg>
        <h1 class="code">404</h1>
      </div>
      <p class="line enter-blur" style="--d: 0.22s">这一页飘去了别的星空</p>
      <p class="sub enter-blur" style="--d: 0.3s">地址可能敲错了，或者页面还在路上</p>
      <div class="recovery-actions enter" style="--d: 0.36s" aria-label="恢复建议">
        <button class="link back-btn" type="button" aria-label="返回上一页" @click="goBack">
          <span aria-hidden="true">←</span> 返回上一页
        </button>
        <button class="link home-btn" type="button" aria-label="回到首页" @click="goHome">
          回到首页
        </button>
      </div>
      <nav class="links enter" style="--d: 0.4s" aria-label="快捷导航">
        <RouterLink v-for="item in entrances" :key="item.url" class="link" :to="item.url">
          {{ item.name }}
        </RouterLink>
      </nav>
    </main>
  </div>
</template>

<style scoped>
.notfound-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  padding: 40px 16px;
}

.card {
  width: min(500px, 100%);
  padding: 44px 32px 38px;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}

.liquid-glass {
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(18, 22, 36, 0.54);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.28);
}

.recovery-actions {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.code-wrap {
  position: relative;
  display: grid;
  place-items: center;
  padding: 6px 22px;
}

.orbit {
  position: absolute;
  inset: -6px -14px;
  width: calc(100% + 28px);
  height: calc(100% + 12px);
  pointer-events: none;
}

.code {
  position: relative;
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 84px;
  font-weight: 400;
  line-height: 1.1;
  background: linear-gradient(115deg, #c7d2fe, #818cf8 40%, #e879f9 75%, #f5f3ff);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 18px rgba(167, 139, 250, 0.4));
}

.line {
  margin-top: 8px;
  font-size: 17px;
  color: var(--text-strong);
}

.sub {
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.68);
}

.links {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  font-size: 13.5px;
  color: var(--text-strong);
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background 0.25s var(--ease-spring),
    border-color 0.25s,
    transform 0.25s var(--ease-spring);
}

.link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (max-width: 480px) {
  .card {
    padding: 32px 20px 28px;
  }

  .code {
    font-size: 68px;
  }
}

.back-btn {
  border-color: rgba(165, 180, 252, 0.38);
  background: rgba(129, 140, 248, 0.16);
}

.link:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.28);
  transform: translateY(-2px);
}

.link:focus-visible {
  outline: 2px solid rgba(199, 210, 254, 0.9);
  outline-offset: 2px;
}

@media (max-width: 420px) {
  .card { padding: 34px 18px 30px; }
  .code { font-size: 70px; }
  .links { gap: 8px; }
  .link { padding: 0 14px; font-size: 13px; }
}

@media (prefers-reduced-motion: reduce) {
  .link, .link:hover { transform: none; transition: none; }
}
</style>
