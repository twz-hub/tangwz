# Tangwz の主页 + 博客

个人主页 + 博客（参考 [doulor.cn](https://www.doulor.cn) 的版式）：星空视频背景 + 液态玻璃卡片（100% 透明）+ 手写签名站名 + 入场编排动画。

- **主页**：双栏布局（左列主卡+设备状态，右列时钟天气+网站磁贴），一屏无滚动
- **博客**：文章列表 / Markdown 文章页 / `/admin` 后台（令牌登录、写文章、存草稿）
- **一起出发**（`/trips`）：情侣口令解锁共享行程、每日安排和准备清单，清单可导入想做的事，完成的旅行可归档到书架；去过的地方按城市、日期记录短记和照片。
- **年度回忆册**（`/memories`）：手动读取并选择某一年的日记、动态和照片，生成预览、离线 HTML 或打印稿；不会自动汇集全部私密记录。
- **博客订阅**：`/feed.xml`（RSS）与 `/atom.xml`（Atom）提供最近 40 篇已发布文章的摘要，博客侧栏可复制订阅地址。
- **小窝**（`/nest`）支持庭院、室内全景和人物视线高度的室内漫游。可走动、入座、摸猫、喝茶、翻手账、拉窗帘，以及切换电视和灯光。书架有我们的日记、日常碎片和照片夹，可解锁后阅读、编辑自己的书页与照片。猫咪会眨眼、抬爪回应。走动、起身和缩放采用平滑过渡，支持键盘、触屏和减少动态效果。全站背景、庭院和床头雪山按访客本地时间 07:00 进入白天、19:00 进入夜间。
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

- **Tangwz 与 Lixq 两个主页实例**：配置在 [src/config.ts](src/config.ts) 的 `tangwzConfig` / `lixqConfig`（名字、头像、标语、城市、社交、设备、磁贴、页脚）。`/` 是共同门户，`/tangwz` 与 `/lixq` 复用个人主页，通过 provide/inject 注入各自配置；路由实例按 profile 隔离，顶部导航可直接切换。`coupleConfig` 是共享情侣空间数据，`backgroundConfig` 是全站背景。

- **设备状态**：配置 `config.devices` 是 API 不可用时的静态兜底；接了后端后显示真实在线状态/电量/最近在线（60 秒轮询）。设备端心跳见下文。
- **网站磁贴**：每站一个 `icon` 字段（对应 `SiteList.vue` 的 iconMap），新图标先注册；Blog 磁贴指向站内 `/blog` 路由。
- **背景**：`bgVideo` 视频优先于 `bgImage` 图片，都留空用内置渐变。
- **系统设置**：`/admin` 可按登录身份修改自己的头像和天气城市；城市为空时回退到 `src/config.ts`，公告和“此刻”是全站共享值。

## 开发检查

使用 Node.js 24 运行内置 SQLite 回归测试，无需额外测试依赖：

```bash
npm run test          # HTTP 请求与 Worker/SQLite 回归测试
npm run typecheck:api # Worker 类型检查
npm run build         # 前端类型检查及生产构建
npm run check         # 以上全部检查
```

`worker/migrations/0003_query_indexes.sql` 为文章分页和留言频控增加索引，`0004_post_author_index.sql` 为后台按作者过滤文章列表补充索引；两者均可重复执行，不修改业务数据。新建库已包含索引；已有本地库使用 `npm run db:migrate:indexes:local` / `npm run db:migrate:author-index:local`，线上发布前单独执行：

```bash
npx wrangler d1 execute tangwz --remote --config worker/wrangler.jsonc --file worker/migrations/0003_query_indexes.sql
npx wrangler d1 execute tangwz --remote --config worker/wrangler.jsonc --file worker/migrations/0004_post_author_index.sql
```

## 交互与数据约定

- 主页保留星空与透明玻璃。入口卡片、头像、磁贴的倾斜仅对鼠标启用，触屏提供按压反馈，键盘提供焦点和提示。系统开启“减少动态效果”时取消倾斜、入场等待和视频播放。
- 个人主页顶部可切换两人主页及极简模式；头像可打开统一图片查看器。共同主页与个人主页读取相同的系统头像覆盖值。
- 博客普通浏览每页 50 篇；搜索或选择标签时自动顺序补齐剩余摘要页。文章 Markdown 按正文缓存渲染，离页取消请求，表格与代码允许内部横向滚动。公开目录 `offset` 上限为 10,000；超出时明确返回 400 `no-store`，不要把超限当成空页或已读完。
- 管理员可查看、编辑、删除所有文章（与删除同权，编辑保留原作者归属）；情侣口令的后台列表和草稿正文按作者隔离，仅能管理自己的文章。删除不存在的资源（文章/留言）返回 404。
- 新稿按登录身份自动暂存，存储被禁用时不阻断编辑。`Ctrl+S` 保存新稿或草稿时保持草稿状态，只有明确点击“发布”才首次发布。保存期间阻止重复提交，图片处理中禁止发布。
- `POST /api/admin/posts`：后台对新稿或改用新地址的文章发送 `intent: "create"`，地址已占用返回 409，不覆盖原文；编辑原地址发送 `intent: "update"`。省略 `intent` 但带版本字段时只尝试更新，不重建已删文章。省略 `status` 时新稿默认私有，编辑保留原状态。
- 更新文章和 `DELETE /api/admin/posts/:slug` 均需将后台列表、详情或保存回执的 `id`、`updated_at` 分别作为 `expected_post_id`、`expected_updated_at` 传回。缺失或格式无效返回 400；文章不存在或无权操作返回 404；文章已被替换或修改返回 409。使用既有自增 ID，不需要迁移。上线需先更新 Worker，再更新后台页面；旧页面缺少 ID 时需保留本地修改，更新后重新打开文章。
- JSON 写入校验对象和字段类型，日期必须真实有效。正文上限为 1,500,000 个 UTF-8 字节；非法输入返回 400，新增文章地址并发冲突返回 409。
- `PUT /api/site/settings`、`PUT /api/couple/profile` 为带字段版本的原子部分更新：提交字段必须在 `expected` 对象中携带读取到的旧值；旧值不一致返回 409 且整包不写。缺省或越权字段保留，空字符串清空，`null` 不接受。部署时需先更新 Worker 再更新后台页面；旧后台缺少 `expected` 会被拒绝。设置未成功加载前禁止保存，避免默认值覆盖已有内容。头像字段（含镜像列）必须是位图 data URL 或本站图床 URL，越权字段的格式问题不拦整个请求。
- 动态最多 4 张图片，接受位图 data URL（每张不超过 400,000 字符）或配置的 `PUBLIC_IMG_BASE` 下 `/img/` 地址；列表默认 50 条/页（上限 100），后台全量遍历用小页翻页取完。`POST /api/upload` 需要 `IMAGES` 和有效 HTTPS 图床地址；未配置时返回 503，前端才降级为内嵌图片。Worker JSON 请求体上限为实际 UTF-8 字节 4,500,000；即使 `Content-Length` 缺失或偏小也会计数，超限返回 413。
- 心愿、待办状态在数据库内原子翻转；`PUT /api/couple/wishes/:id`、`PUT /api/couple/todos/:id` 必须携带布尔字段 `expected_done`，缺失或类型错误返回 400。仅当前状态与读取到的旧值一致时翻转，否则返回 409 且不修改状态。前端遇到冲突保留原显示并提示刷新，不误报成功。`POST /api/couple/todos` 对去除首尾空白后超过 100 字符的内容返回 400，不截断。成功返回的新条目 `id` 用于绑定本机排期和重复周期。留言 60 秒/IP 限制原子执行，超限返回 429 和 `Retry-After: 60`。发布成功后的列表刷新失败单独提示，不误报发布失败。
- `POST /api/guestbook` 仅接受 `Content-Type: application/json`（可带 `charset`），其他媒体类型返回 415，避免外站用浏览器简单请求借访客 IP 静默发留言；正常匿名 JSON 留言保持开放。
- 留言回复使用直接上级的 `parent_id`，目标不存在时返回 404。列表仍限最近 200 条，父留言已删除或不在窗口内时，回复独立显示。旧库缺列时仍可查看和发布普通留言，回复返回 503 并保留草稿，不转发为普通留言。启用回复时仅对尚无 `parent_id` 的本地库执行一次 `npm run db:migrate:guestbook-replies:local`。新库 `db:init` 已含此列，不重复迁移。生产迁移和发布需单独授权。
- 带 Authorization 的 API 请求按 IP 每分钟最多 30 次，遥测独立为 10 次；D1 原子计数到上限后不再更新，同一运行实例对已拒绝 IP 在当前分钟内做最多 2048 条的有界短路缓存。缓存仅减少重复查询，跨实例安全仍由 D1 保证，不能替代边缘防护。
- `GET /api/status` 的公开数据共用 30 秒缓存，不按 Origin 或查询参数拆分条目；每次响应独立计算 CORS，不把其他来源的允许头带给当前来源。
- `GET /sitemap.xml` 与 `HEAD /sitemap.xml` 提供公开页面和已发布文章的站点地图，共用 5 分钟缓存且忽略查询参数。HEAD 保留 GET 的状态与响应头、不返回正文；首次 HEAD 仍缓存完整 XML，后续 GET 不会命中空正文。
- 天气缓存 30 分钟并自动刷新；隐藏标签页暂停视频与定时轮询。系统设置请求合并并发加载，旧请求不会覆盖刚保存的值。所有请求统一通过 `fetchJson` 处理超时、取消与 HTTP 错误。

## 小窝书架

2026-11-22 本地新增独立藏书：书架上 15 本实体书各自对应内容，其中三本为原有私密记录，另有六本原创睡前故事和六本四季诗笺，共 36 章／篇。每本有独立封面、扉页和目录，正文复用纸页阅读器，支持跨章翻页与按书保存的本机书签。本批次尚未发布；详情见 [docs/NEST_JOURNAL.md](docs/NEST_JOURNAL.md)。

`/nest` 顶部的“打开书架”和室内重点书本可打开我们的日记、日常碎片或照片夹。三册均支持日期、心情、正文与照片，照片可加注释和调整顺序。书架中还可以按月份浏览三册近期回忆；每册先加载最近 20 页，可逐册翻找更早记录。沿用情侣空间各自口令：两人共读，只能改删自己写的书页；版本冲突不会覆盖另一处的新修改。

打开册子先看到封面，翻开后是扉页与目录。正文按实际纸页大小自动分页，桌面左右对页、手机单页，可用箭头、键盘或滑动翻页；照片以完整比例夹在纸页内，编辑也在纸面上完成。开启“减少动态效果”时直接切页。

如果实测纸面连元信息或一个标题、正文、照片说明字都放不下，阅读器会显示空间不足，保留书签；恢复足够空间后继续排版。

保存成功后内容存入 D1，可跨设备阅读。未保存草稿仅在当前浏览器用明文 `localStorage` 暂存，锁上书架不会自动删除，不能作为加密存储或备份。每页最多 4 张照片，浏览器压成 JPEG，单张上限为 400,000 个 data URL 字符。

已有本地库先运行 `npm run db:migrate:nest-journal:local`。生产 D1 迁移、Worker 和 Pages 均已上线。书架的使用、容量和接口见 [docs/NEST_JOURNAL.md](docs/NEST_JOURNAL.md)。生产版本、验证结果和回滚步骤见 [DEPLOYMENT_REVIEW.md](DEPLOYMENT_REVIEW.md)。

## 出行与年度回忆册

情侣空间新增两个入口，使用现有情侣口令。行程由两人共同编辑，只能由创建者删除；足迹双方共读、各自维护。保存带版本号，冲突时保留当前输入。照片沿用本地压缩和统一图片查看器，不采集精确位置。

准备事项重复导入仍只创建一条待办；并发请求命中已导入结果时会重新读取行程版本，避免新待办关联与旧版本号混合返回。回忆册预览和离线稿的日期、署名与记录数量使用可读的文字对比度。

已有本地库运行 `npm run db:migrate:travel:local`，新库的 `db:init` 已包含结构。生产 `0007_couple_travel.sql`、Worker 和 Pages 已于北京时间 2026-11-21/22 发布并验收。接口与数据边界见 [docs/TRAVEL_AND_YEARBOOK.md](docs/TRAVEL_AND_YEARBOOK.md)，版本、备份及回滚目标见 [DEPLOYMENT_REVIEW.md](DEPLOYMENT_REVIEW.md)。

## 深层交互优化

- 两人主页切换保留顶部导航及键盘焦点，个人内容通过 `ProfileScope` 按身份重新注入；快速切换不会串用头像、设备或页脚。手机顺序为身份、常用入口、时钟、设备。
- 背景视频先呈现约 35KB 的 `wallpaper-poster.webp`；减少动态效果或浏览器省流开启时不请求 MP4。静帧来自同一视频，替换视频时应同步替换静帧。
- 公开懒加载页面在链接悬停、聚焦或触摸时预取代码；省流和慢速网络下跳过预取，不预取后台或接口数据。自托管签名字体通过 preload 提前发现。
- 博客文章优先显示，手机筛选面板默认收起。搜索/标签写入 `q`/`tag` 查询参数，文章阅读返回可恢复两分钟内的已加载列表；经过后台等其他页面立即清除列表快照。
- 导航滚动等待页面过渡和数据加载，保留浏览器历史位置。长文自动生成稳定目录锚点，刷新深链接时等待锚点前图片加载；同文目录跳转不会重置文章标题。
- 图片查看器支持触屏横滑、失败重试、焦点循环与背景不可交互；关闭时恢复滚动和焦点。代码复制、回到顶部、键盘跳至主要内容均有可访问状态。
- 滚动显现共用一个观察器和兜底定时器，键盘聚焦立即显现。测试包含阅读快照生命周期和管理页返回失效，运行 `npm run check`。
- 共同主页和个人页统一签名、头像与细反光；时钟突出时分、弱化秒数，设备以清晰分隔行展示。磁贴补充键盘/触屏入口反馈，长姓名导航可以自然换行。
- 入场结束后释放动画合成状态，修复磁贴与双人卡片的磨砂背景失效；保留星空视频、透明玻璃与独立方形磁贴。

上线核查证据见 [DEPLOYMENT_REVIEW.md](DEPLOYMENT_REVIEW.md)，错误监控、备份、凭据检查和回归流程见 [docs/OPERATIONS.md](docs/OPERATIONS.md)。

## 设备端心跳

设备标识为 `{tangwz|lixq}-{pc|phone}`（两人各有电脑和手机），在 Cloudflare 的 `DEVICE_TOKENS` 里为每台设备配一个令牌，格式 `"tangwz-pc:令牌1,tangwz-phone:令牌2,lixq-pc:令牌3,lixq-phone:令牌4"`。

Windows PC（本项目已带脚本，一次注册永久生效）：

```powershell
powershell -ExecutionPolicy Bypass -File tools/register-heartbeat.ps1 -Token <设备令牌>
# 例如 Tangwz 的电脑：-Token <设备令牌>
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
npx wrangler secret put DEVICE_TOKENS  # 格式 "tangwz-pc:令牌1,tangwz-phone:令牌2,lixq-pc:令牌3,lixq-phone:令牌4"
npm run deploy:api                     # 部署 Worker，得到 *.workers.dev 域名
```

把 Worker 域名加进 `worker/wrangler.jsonc` 的 `ALLOWED_ORIGINS`，再写进 `.env.production` 的 `VITE_API_BASE`（构建时打进前端）。

**前端（Pages）**：

```bash
npx wrangler login
npm run deploy     # 构建并上传 site-dist/ 到 Pages 项目 tangwz
```

或 Git 连仓库：构建命令 `npm run build`，输出目录 `site-dist`。Pages Functions 为公开路由生成分享标签，未知地址返回真正的 404；有效深层路由仍加载 SPA。`POST /api/telemetry` 接收限量脱敏诊断数据，事件本身不入库，限频计数使用 D1。

## 小窝卡通化分支

麦麦已改为大头梨形坐姿、暖白灰斑的卡通模型，使用 Toon 材质，不再生成毛发或加载猫壳烘焙资源；`bake:cat` 已退役。头、爪、耳朵与尾巴仍参与现有互动。实现取舍和**尚待 Ego 浏览器验收／视觉基线重录**的范围见 [卡通化改造说明](docs/NEST_CARTOON_REDESIGN.md)。分支代码不代表生产已发布。

## 目录结构

```
├── index.html
├── public/                    # favicon、avatar-240.webp（UI）/avatar.jpg（分享卡）、壁纸视频、PWA 图标
├── scripts/                   # 构建/验证辅助脚本（maimai Python/Blender 文件为旧模型研究，不是当前管线）
├── src/
│   ├── config.ts              # ★ 实例配置：改名字、链接都在这里
│   ├── App.vue                # 外壳：背景 + RouterView
│   ├── router/index.ts        # / /tangwz /lixq /blog /love /nest /todos /guestbook /about /admin
│   ├── lib/api.ts             # 后端 API 封装（状态/文章/情侣/留言/设置）
│   ├── lib/nest-journal.ts    # 小窝私密手账 API 客户端
│   ├── nest/                  # ★ 小窝三维场景（Three.js：猫/花园/漫游/合批/性能治理）
│   ├── views/
│   │   ├── HubView.vue        # 共同主页（双人入口）
│   │   ├── HomeView.vue       # 个人主页（双栏玻璃布局 + 极简模式）
│   │   ├── BlogListView.vue   # 博客列表
│   │   ├── BlogPostView.vue   # 文章详情（Markdown 渲染）
│   │   ├── CoupleView.vue     # 情侣空间
│   │   ├── CoupleAdminView.vue# 情侣空间后台
│   │   ├── TodosView.vue      # 想做的事
│   │   ├── GuestbookView.vue  # 留言板
│   │   ├── NestView.vue       # 小窝界面（画布 + 控件）
│   │   ├── AboutView.vue      # 关于
│   │   ├── AdminView.vue      # 后台：令牌登录 + 文章编辑器
│   │   └── NotFoundView.vue   # 404
│   ├── components/            # Backdrop/HeroCard/NestJournal/Lightbox/DatePicker 等
│   ├── composables/           # useSiteConfig/useSiteSettings/useMinimal/usePausableInterval
│   ├── directives/            # v-reveal / v-tilt
│   ├── style.css              # 液态玻璃基类 + 入场动画基类
│   └── utils.ts
├── tests/                     # Node 内置测试（内存 SQLite + Three.js 逻辑）
└── worker/                    # ★ 后端（Cloudflare Worker + D1）
    ├── src/index.ts           # 路由：heartbeat/status/geo/posts/admin/couple/guestbook/settings
    ├── src/nest-journal.ts    # 小窝手账鉴权后 CRUD 与版本校验
    ├── schema.sql             # D1 表结构（新库）
    ├── migrations/             # 已有 D1 数据库的增量迁移
    ├── wrangler.jsonc         # Worker 配置（D1 绑定、CORS 来源）
    └── .dev.vars.example      # 本地机密模板（.dev.vars 已 gitignore）
```
