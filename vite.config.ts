import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // dist 曾被某进程的陈旧句柄锁成 delete-pending（110MB 历史 hash 删不掉），
    // 换到全新目录 site-dist 绕开；构建前 scripts/clean-dist.mjs 仍会兜底清空
    outDir: 'site-dist',
    emptyOutDir: true,
    // Three.js 单独成包：小窝代码改动不必让访客重新下载整个引擎，缓存命中率更高
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
})
