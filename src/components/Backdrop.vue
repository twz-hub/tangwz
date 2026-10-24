<script setup lang="ts">
import { siteConfig } from '@/config'
</script>

<template>
  <div class="backdrop" aria-hidden="true">
    <img
      v-if="siteConfig.bgImage"
      class="bg-image"
      :src="siteConfig.bgImage"
      alt=""
    />
    <div class="blob blob-a"></div>
    <div class="blob blob-b"></div>
    <div class="blob blob-c"></div>
    <div class="noise"></div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: linear-gradient(160deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%);
}

.bg-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.blob {
  position: absolute;
  width: 46vw;
  height: 46vw;
  min-width: 360px;
  min-height: 360px;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.58;
}

.blob-a {
  top: -8%;
  left: 14%;
  background: radial-gradient(circle, #6366f1, transparent 70%);
  animation: drift-a 22s ease-in-out infinite alternate;
}

.blob-b {
  bottom: -12%;
  right: 8%;
  background: radial-gradient(circle, #d946ef, transparent 70%);
  animation: drift-b 26s ease-in-out infinite alternate;
}

.blob-c {
  top: 34%;
  right: 26%;
  background: radial-gradient(circle, #06b6d4, transparent 70%);
  animation: drift-c 30s ease-in-out infinite alternate;
}

.noise {
  position: absolute;
  inset: 0;
  opacity: 0.05;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E");
}

@keyframes drift-a {
  to {
    transform: translate(9vw, 12vh) scale(1.15);
  }
}

@keyframes drift-b {
  to {
    transform: translate(-10vw, -8vh) scale(1.1);
  }
}

@keyframes drift-c {
  to {
    transform: translate(-8vw, 10vh) scale(1.12);
  }
}
</style>
