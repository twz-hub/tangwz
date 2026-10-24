# AGENTS.md

写给后续会话的项目上下文。

## 项目定位

Tangwz 的个人主页（参考 doulor.cn 的版式），单页静态应用，部署目标是 Cloudflare Pages。博客未来作为"网站列表"里的一个入口，可能是独立项目。

## 技术栈与约定

- Vue 3 `<script setup>` + TypeScript，构建 Vite 7。没有路由、状态库、UI 组件库——单页用不上，引入前先想清楚。
- 样式是手写 CSS：全局变量和液态玻璃基类在 `src/style.css` —— **`.glass` 与 `.glass-chip` 均 `background: transparent`（100% 透明、无填充层），只靠 `blur(28px) saturate(1.8) brightness(1.06)`、半透明白描边、顶部弧形高光 ::before 和流动高光斜带 ::after/glass-sheen 成形；不要往玻璃里加回白色/深色填充**。小件（图标钮、磁贴、小按钮）用 `.glass-chip`；输入框用反向内阴影做"内凹"，交互件用 `--ease-spring` 回弹缓动和 `color-mix()` 品牌色光晕。玻璃的透明感依赖 `Backdrop.vue` 的光斑垫在卡片后面（3 个 blob，opacity 0.58）。组件内用 scoped 样式。深色玻璃风格，主色 `#6366f1 → #ec4899` 渐变。
- 布局疏密约定：卡片间距与列内最小间距 32px，卡内 padding 24~28px——用户反馈过"太密集"，调整时保持宽松，别往下调。
- 图标用 `simple-icons`（品牌图标取 `siXxx.path`），自绘图元直接写 path（如 mail）。
- **所有可个性化内容都在 `src/config.ts`**，组件只读配置不发请求改内容；新功能先问"能不能只加一个配置字段"。
- 网络请求统一走 `src/utils.ts` 的 `fetchJson`（带超时），第三方接口失败必须静默降级（天气失败显示"天气查询失败"，一言失败回退固定标语）。
- 布局是双栏（`App.vue` 的 grid）：左列 HeroCard + TimePanel，右列 DevicePanel + SiteList。**两列拉伸到同高、四边严格对齐（顶/底边坐标一致），列内 flex + space-between，高度差全部落进中缝（"中间可空，四边对齐"）**；卡片本身保持内容自然大小，不在卡内拉伸。正常桌面高度无滚动条，窄屏（<1024px）回退单列自然滚动，极简模式收成居中单列。新增卡片时把新卡放进高度较短的那一列，维持两列平衡。
- localStorage key 统一前缀 `tangwz:`（极简模式 `tangwz:minimal`、天气缓存 `tangwz:weather`）；极简状态是模块级共享 ref（`src/composables/useMinimal.ts`），别在组件里另起 localStorage 读写。

## 命令

- `npm run dev` —— 开发服务器（5173）
- `npm run build` —— `vue-tsc --noEmit` 类型检查 + vite 构建；**改完代码必须跑一遍**
- `npm run deploy` —— 构建并 `wrangler pages deploy dist`（需要 `npx wrangler login` 过）

## 已知边界

- 设备状态是静态占位数据（config.devices），真实在线状态需要一个上报心跳的后端（可用 Cloudflare Worker + KV/D1）。
- 天气用 Open-Meteo（免 key），城市级定位，30 分钟 localStorage 缓存。
