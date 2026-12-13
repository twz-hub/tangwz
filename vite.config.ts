import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { execFileSync } from 'node:child_process'

let revision = 'local'
try { revision = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim() } catch { /* Source archives have no Git metadata. */ }
const buildId = `${revision}.${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`

export default defineConfig({
  plugins: [vue()],
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  server: {
    // 显式绑 IPv4 回环：默认 'localhost' 会被 Node 解析成只监听 ::1，
    // 浏览器走 127.0.0.1 时连不上，只好用 http://[::1]:5173 打开，
    // 而 Origin 不在 Worker 的 ALLOWED_ORIGINS 里，API 全被 CORS 拦掉
    host: '127.0.0.1',
    port: 5173,
    // 白名单只认 5173；端口被占时宁可报错退出，也别漂到 5174 让 CORS 再次悄悄失效
    strictPort: true,
    proxy: {
      '/feed.xml': 'http://127.0.0.1:8787',
      '/atom.xml': 'http://127.0.0.1:8787',
    },
    // Trace HTML and generated screenshots are QA output, not application inputs.
    watch: { ignored: ['**/output/**', '**/tests/visual/current/**'] },
  },
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      // Resolve the public barrel to the same-version source modules so the bundler
      // can prune unused loaders/materials instead of retaining the prebuilt core.
      // Exact match keeps addons and their own `three` imports on one class graph.
      { find: /^three$/, replacement: fileURLToPath(new URL('./node_modules/three/src/Three.js', import.meta.url)) },
    ],
  },
  build: {
    manifest: true,
    sourcemap: false,
    // dist 曾被某进程的陈旧句柄锁成 delete-pending（110MB 历史 hash 删不掉），
    // 换到全新目录 site-dist 绕开；构建前 scripts/clean-dist.mjs 仍会兜底清空
    outDir: 'site-dist',
    emptyOutDir: true,
    // Three.js 单独成包：小窝代码改动不必让访客重新下载整个引擎，缓存命中率更高
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
})
