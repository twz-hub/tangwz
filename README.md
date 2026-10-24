# Tangwz の主页

个人主页（参考 [doulor.cn](https://www.doulor.cn) 的版式）：液态玻璃卡片（100% 透明，无填充层，只靠背景模糊、描边与高光成形）+ 星空视频背景。双栏布局：左列个人主卡与设备状态，右列时钟天气与网站磁贴；卡片按内容自然大小分配，两列拉伸等高、四边对齐，高度差落进中缝；桌面端一屏内无需滚动。包含手写签名站名、标语、社交链接、设备状态、实时时钟与天气、网站磁贴、极简模式、入场编排动画。静态单页应用，构建产物可直接部署到 Cloudflare Pages。

技术栈：Vue 3 + Vite + TypeScript，无 UI 框架、无路由（单页），图标用 simple-icons。

## 快速开始

```bash
npm install
npm run dev        # 开发服务器，默认 http://localhost:5173
npm run build      # 类型检查 + 产物构建到 dist/
npm run preview    # 本地预览构建产物
```

## 个性化修改

所有内容都集中在 [src/config.ts](src/config.ts)：站名、头像（`avatar`，留空显示首字母渐变圆）、标语、天气城市、社交链接、设备状态、网站列表、页脚。改完保存即可，开发服务器会热更新。

常用项：

- **网站列表**：博客目前是占位项（`disabled: true`），上线后填上 `url` 并删掉 `disabled` 字段。每个站点配 `icon` 字段（对应 `SiteList.vue` 的 iconMap），要加新图标先在 iconMap 里注册。
- **设备状态**：目前是静态数据，之后可以接一个 Cloudflare Worker 上报心跳改成真实状态。
- **背景**：`bgVideo` 填视频 URL（自动播放/循环/静音，视频优先于图片），`bgImage` 填图片 URL，都留空则用内置渐变；偏暗的星空类素材由 `.bg-video` 的 brightness 滤镜负责提亮。
- **标语**：`useHitokoto: true` 会从一言接口随机换句子，默认关闭用固定标语。

## 部署到 Cloudflare

方式一：命令行（需要 Cloudflare 账号）

```bash
npx wrangler login
npm run deploy     # 构建并上传 dist/ 到 Pages 项目 tangwz-home
```

方式二：Git 自动部署 —— 把仓库推到 GitHub 后，在 Cloudflare Dashboard → Workers & Pages → 创建 Pages 项目 → 连接仓库，构建命令 `npm run build`，输出目录 `dist`。

## 目录结构

```
├── index.html                 # 入口 HTML（标题、meta）
├── public/favicon.svg         # 站点图标
├── src/
│   ├── config.ts              # ★ 实例配置：改名字、链接都在这里
│   ├── App.vue                # 双栏布局 + 极简模式开关
│   ├── style.css              # 全局样式与液态玻璃 .glass / .glass-chip 基类
│   ├── utils.ts               # fetchJson 超时请求 / 取色工具
│   ├── composables/
│   │   └── useMinimal.ts      # 极简模式共享状态（App 与主卡都用）
│   └── components/
│       ├── Backdrop.vue       # 渐变背景 + 三个光斑 + 噪点
│       ├── HeroCard.vue       # 头像、手写签名站名（含飘线）、标语、社交图标（无外壳，浮在背景上）
│       ├── SocialLinks.vue    # 社交图标行（主卡内使用）
│       ├── DevicePanel.vue    # 设备状态卡
│       ├── TimePanel.vue      # 日期、时钟、天气（Open-Meteo）
│       ├── SiteList.vue       # 网站磁贴（独立小方块：白色图标 + 站名，无卡片外壳）
│       └── PageFooter.vue     # 页脚版权
└── wrangler.toml              # Cloudflare Pages 部署配置
```
