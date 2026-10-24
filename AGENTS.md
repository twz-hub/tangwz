# AGENTS.md

写给后续会话的项目上下文。

## 项目定位

Tangwz 的个人主页（参考 doulor.cn 的版式），单页静态应用，部署目标是 Cloudflare Pages。博客未来作为"网站列表"里的一个入口，可能是独立项目。

## 技术栈与约定

- Vue 3 `<script setup>` + TypeScript，构建 Vite 7。没有路由、状态库、UI 组件库——单页用不上，引入前先想清楚。
- 样式是手写 CSS：全局变量和液态玻璃基类在 `src/style.css` —— **`.glass` 与 `.glass-chip` 均 `background: transparent`（100% 透明、无填充层），边界是极淡描边（0.07/0.1）+ 顶部沿光，刻意向背景里"融"，不要加回实线边框或填充**；成形靠 `blur(28px) saturate(1.8) brightness(1.06)`、::before 顶部弧形高光和 ::after 流动高光斜带（glass-sheen）。输入框用反向内阴影做"内凹"，交互件用 `--ease-spring` 回弹缓动和 `color-mix()` 品牌色光晕。玻璃的透明感依赖 `Backdrop.vue` 的光斑垫在卡片后面（3 个 blob，opacity 0.58；有壁纸时降到 0.16 别盖住壁纸）。组件内用 scoped 样式。深色玻璃风格，主色 `#6366f1 → #ec4899` 渐变。
- **Backdrop 不用负 z-index**：`.backdrop` 是 `fixed; z-index: 0`，`.page` 是 `relative; z-index: 1`——负 z-index 层里的合成视频在 Chromium 下会整层不上屏（星空视频踩过）。背景视频走 `config.bgVideo`，自动播放兜底（显式设 muted 属性再 play）在 Backdrop 的 onMounted 里；偏暗的星空素材靠 `.bg-video` 的 brightness 滤镜提亮。
- **HeroCard 没有卡片外壳**：内容（头像/签名站名/标语/社交图标）直接浮在背景上，文字靠 text-shadow 保可读——用户明确要这个"浮在水上"的效果，别给它套回 `.glass`。问候语（Hello World）已按用户要求删除，别加回来。
- 布局疏密约定：**两列等宽（各 minmax(340px, 460px)）+ justify-content: center 整体居中**（用户明确要求右列不要吃满剩余宽度），列间缝 96px、卡间最小 32px、卡内 padding 28~32px——用户先后反馈过"太密集"、"四周空旷"、"右边太宽"，调布局时这几个方向都别回退。
- 图标用 `simple-icons`（品牌图标取 `siXxx.path`），自绘图元直接写 path（如 mail）。
- **所有可个性化内容都在 `src/config.ts`**，组件只读配置不发请求改内容；新功能先问"能不能只加一个配置字段"。
- 网络请求统一走 `src/utils.ts` 的 `fetchJson`（带超时），第三方接口失败必须静默降级（天气失败显示"天气查询失败"，一言失败回退固定标语）。
- 布局是双栏（`App.vue` 的 grid）：左列 HeroCard + DevicePanel，右列 TimePanel + SiteList。**两列拉伸到同高、四边严格对齐（顶/底边坐标一致），列内 flex + space-between，高度差全部落进中缝（"中间可空，四边对齐"）**；卡片本身保持内容自然大小，不在卡内拉伸。正常桌面高度无滚动条，窄屏（<1024px）回退单列自然滚动，极简模式收成居中单列。新增卡片时把新卡放进高度较短的那一列，维持两列平衡。
- 图标体系：全站一律**白色单色 SVG 图标**（品牌类用 simple-icons、通用类用 Material Design path），每个组件有自己的 iconMap 注册表（SocialLinks / SiteList / DevicePanel），配置里的 icon 字段只是 key——**别用 emoji 当图标**。
- 站名用手写连笔字体 **Pacifico**，经 `@fontsource/pacifico` npm 包自托管（main.ts 引入 index.css）——**不走 Google Fonts CDN**（国内不通），换字体也走 fontsource 自托管路线。script 字体 letter-spacing 必须为 0（连笔），倾斜用独立 `rotate` 属性（不占用动画/过渡的 transform）。站名下方有一道 SVG 签名飘线（pathLength=100 + dashoffset 描画动画，1.2s 时跟笔），改站名长度时留意飘线宽度是否匹配。
- 入场动画体系（style.css 的 `.enter` / `.enter-blur` + `--d` 变量控制错峰）：rise-in 用于卡片/容器（不带 blur，避免和 backdrop-filter 叠加出渲染问题），rise-in-blur 用于文字（模糊消散）。**有 hover transform 的元素（磁贴、社交钮）必须动画包裹层（.cell），不能动画本体**，否则 fill-mode 会锁死 hover 位移；多动画元素（站名）要在一条 animation 声明里合并。时序：视频 0.1s 淡入 → 头像 0.15 → 站名 0.28 → 标语 0.34 → 社交 0.54 → 两卡 0.62 → 磁贴 0.72 起每 0.06s 一个 → 页脚 0.85 → 极简按钮 0.95。
- **SiteList 是无外壳的独立磁贴**：仿壁纸引擎样式——磨砂白玻璃方块、白色单色品牌图标在上、站名在下，`aspect-ratio: 1`；没有"网站列表"标题也没有卡片边框。别把它包回卡片、别用彩色字母块。
- localStorage key 统一前缀 `tangwz:`（极简模式 `tangwz:minimal`、天气缓存 `tangwz:weather`）；极简状态是模块级共享 ref（`src/composables/useMinimal.ts`），别在组件里另起 localStorage 读写。

## 命令

- `npm run dev` —— 开发服务器（5173）
- `npm run build` —— `vue-tsc --noEmit` 类型检查 + vite 构建；**改完代码必须跑一遍**
- `npm run deploy` —— 构建并 `wrangler pages deploy dist`（需要 `npx wrangler login` 过）

## 已知边界

- 设备状态是静态占位数据（config.devices），真实在线状态需要一个上报心跳的后端（可用 Cloudflare Worker + KV/D1）。
- 天气用 Open-Meteo（免 key），城市级定位，30 分钟 localStorage 缓存。
