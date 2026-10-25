<script setup lang="ts">
import { tangwzConfig, lixqConfig } from '@/config'

const entrances = [
  { name: '主页', url: '/' },
  { name: `${tangwzConfig.name} 的主页`, url: '/tangwz' },
  { name: `${lixqConfig.name} 的主页`, url: '/lixq' },
  { name: 'Blog', url: '/blog' },
]
</script>

<template>
  <div class="notfound-page">
    <main class="card glass enter">
      <p class="code enter-blur" style="--d: 0.1s">404</p>
      <p class="line enter-blur" style="--d: 0.22s">这一页飘去了别的星空</p>
      <p class="sub enter-blur" style="--d: 0.3s">地址可能敲错了，或者页面还在路上</p>
      <div class="links enter" style="--d: 0.4s">
        <RouterLink v-for="item in entrances" :key="item.url" class="link" :to="item.url">
          {{ item.name }}
        </RouterLink>
      </div>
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
  width: min(480px, 100%);
  padding: 48px 36px 40px;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}

.code {
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 84px;
  line-height: 1.1;
  background: linear-gradient(115deg, #c7d2fe, #818cf8 40%, #e879f9 75%, #f5f3ff);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 18px rgba(167, 139, 250, 0.4));
}

.line {
  margin-top: 10px;
  font-size: 17px;
  color: var(--text-strong);
}

.sub {
  font-size: 13.5px;
  color: var(--text-dim);
}

.links {
  margin-top: 22px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.link {
  padding: 9px 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  font-size: 13.5px;
  color: var(--text-normal);
  transition:
    background 0.25s var(--ease-spring),
    transform 0.25s var(--ease-spring),
    color 0.2s;
}

.link:hover {
  background: var(--glass-hover);
  color: var(--text-strong);
  transform: translateY(-2px);
}
</style>
