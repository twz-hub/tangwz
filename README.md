# Tangwz の主页 + 博客

个人主页 + 博客（参考 [doulor.cn](https://www.doulor.cn) 的版式）：星空视频背景 + 液态玻璃卡片（100% 透明）+ 手写签名站名 + 入场编排动画。

- **主页**：双栏布局（左列主卡+设备状态，右列时钟天气+网站磁贴），一屏无滚动
- **博客**：文章列表 / Markdown 文章页 / `/admin` 后台（令牌登录、写文章、存草稿）
- **后端**：Cloudflare Worker + D1——设备心跳、设备状态、博客文章 CRUD，零运行时依赖，全在免费额度

技术栈：Vue 3 + Vite + TypeScript + vue-router（前端）；Cloudflare Workers + D1（后端）；markdown-it 渲染；simple-icons + Material path 图标。

## 快速开始

```bash
npm install
npm run db:init    # 初始化本地 D1 表（worker/schema.sql）
npm run dev:api    # 启动本地 API（wrangler dev，端口 8787）
npm run dev        # 启动前端（端口 5173，已配置指向本地 API）
```

本地开发机密：复制 `worker/.dev.vars.example` 为 `worker/.dev.vars`（后台令牌 `dev-admin-token`）。

## 个性化修改

- **Tangwz 与 Lixq 两个主页实例**：配置在 [src/config.ts](src/config.ts) 的 `tangwzConfig` / `lixqConfig`（名字、头像、标语、城市、社交、设备、磁贴、页脚），路由 `/` 与 `/lixq` 复用同一套组件，靠 provide/inject 注入各自实例；`coupleConfig` 是两人共享的情侣空间数据，`backgroundConfig` 是全站背景。**加新实例：复制一份 config + 路由 meta 里写 profile key 即可。**

- **设备状态**：配置 `config.devices` 是 API 不可用时的静态兜底；接了后端后显示真实在线状态/电量/最近在线（60 秒轮询）。设备端心跳见下文。
- **网站磁贴**：每站一个 `icon` 字段（对应 `SiteList.vue` 的 iconMap），新图标先注册；Blog 磁贴指向站内 `/blog` 路由。
- **背景**：`bgVideo` 视频优先于 `bgImage` 图片，都留空用内置渐变。
- **系统设置**：`/admin` 可按登录身份修改自己的头像和天气城市；城市为空时回退到 `src/config.ts`，公告和“此刻”是全站共享值。

## 设备端心跳

设备标识为 `{tangwz|lixq}-{pc|phone}`（两人各有电脑和手机），在 Cloudflare 的 `DEVICE_TOKENS` 里为每台设备配一个令牌，格式 `"tangwz-pc:令牌1,tangwz-phone:令牌2,lixq-pc:令牌3,lixq-phone:令牌4"`。

Windows PC（本项目已带脚本，一次注册永久生效）：

```powershell
powershell -ExecutionPolicy Bypass -File tools/register-heartbeat.ps1 -Token <设备令牌>
# 例如 Tangwz 的电脑：-Token 2066eb196c828675610ef052
# 脚本自动读电量/充电状态，注册每 2 分钟的计划任务（-TaskName 可自定义）
```

Android：Tasker / MacroDroid 定时 HTTP POST 同上，body 可带 `{"battery": 80, "charging": true}`。心跳自动归属到对应人的主页（/tangwz 或 /lixq 的设备状态卡）。

## 部署到 Cloudflare

**后端（Worker + D1）**：

```bash
npx wrangler d1 create tangwz          # 把返回的 database_id 填进 worker/wrangler.jsonc
npx wrangler d1 execute tangwz --remote --file worker/schema.sql          # 新数据库初始化
# 已有站点只执行迁移（已执行过就不要重复执行）
npx wrangler d1 execute tangwz --remote --file worker/migrations/0002_site_city.sql
npx wrangler secret put ADMIN_TOKEN    # 后台令牌
npx wrangler secret put DEVICE_TOKENS  # 格式 "pc:令牌1,phone:令牌2"
npm run deploy:api                     # 部署 Worker，得到 *.workers.dev 域名
```

把 Worker 域名加进 `worker/wrangler.jsonc` 的 `ALLOWED_ORIGINS`，再写进 `.env.production` 的 `VITE_API_BASE`（构建时打进前端）。

**前端（Pages）**：

```bash
npx wrangler login
npm run deploy     # 构建并上传 dist/ 到 Pages 项目 tangwz
```

或 Git 连仓库：构建命令 `npm run build`，输出目录 `dist`。Pages 会自动把未匹配路由回退到 index.html（SPA 模式），/blog 直接可访问。

## 目录结构

```
├── index.html
├── public/                    # favicon、avatar.jpg、wallpaper.mp4
├── src/
│   ├── config.ts              # ★ 实例配置：改名字、链接都在这里
│   ├── App.vue                # 外壳：背景 + RouterView
│   ├── router/index.ts        # / /blog /blog/:slug /admin
│   ├── lib/api.ts             # 后端 API 封装（状态/文章/管理）
│   ├── views/
│   │   ├── HomeView.vue       # 主页（双栏玻璃布局 + 极简模式）
│   │   ├── BlogListView.vue   # 博客列表
│   │   ├── BlogPostView.vue   # 文章详情（Markdown 渲染）
│   │   └── AdminView.vue      # 后台：令牌登录 + 文章编辑器
│   ├── components/            # Backdrop/HeroCard/SocialLinks/DevicePanel/TimePanel/SiteList/PageFooter
│   ├── composables/useMinimal.ts
│   ├── style.css              # 液态玻璃基类 + 入场动画基类
│   └── utils.ts
└── worker/                    # ★ 后端（Cloudflare Worker + D1）
    ├── src/index.ts           # 路由：heartbeat/status/posts/admin
    ├── schema.sql             # D1 表结构（新库）
    ├── migrations/             # 已有 D1 数据库的增量迁移
    ├── wrangler.jsonc         # Worker 配置（D1 绑定、CORS 来源）
    └── .dev.vars.example      # 本地机密模板（.dev.vars 已 gitignore）
```
