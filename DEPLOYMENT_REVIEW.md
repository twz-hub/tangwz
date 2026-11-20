# 2026-11-20 小窝书架发布批次（部分完成）

## 已确认
- 发布前 Ego 定向预检通过：手机文章 SPA/404 恢复、手机小窝就绪/窄屏/非空画布、桌面书架照片 Lightbox 双层锁与后退清理；本地 `npm run check` 140/140 通过。
- D1 迁移前备份：`D:\博客\backups\tangwz\d1-2026-11-20T13-39-33-556.sql`，71,633 字节，SHA-256 `1fc095ccd991b738003504df8d539655679cffd6c958220e2e82def638a416b3`，恢复/完整性/外键/ACL 校验通过。
- 远端显式应用 `worker/migrations/0006_nest_journal.sql`；`nest_journal` 12 列、`idx_nest_journal_book_date` 已复核，当前 0 行。
- Worker 版本：`29b3cc05-b1ba-44ba-9ba5-dada26f3c799`（100%）；未授权 `/api/nest/journal` 为 `401 + no-store`，`/api/posts`、`/api/status` 为 `200`。

## 未完成
- Pages 发布未完成：三次 `wrangler pages deploy site-dist` 均在 Cloudflare API 项目预检 GET `.../pages/projects/tangwz` `fetch failed`；未上传资产。当前线上仍为 Pages `328c9e3b`（源 `99c16db`）。
- 待网络恢复后直接重试已校验的 `site-dist`，再执行以下 PowerShell 线上检查和 Ego 公开烟测。不得将旧线上通过结果当作本轮前端发布证明。

```powershell
$env:PAGES_BASE = 'https://www.tangwz.cn'
$env:PAGES_API = 'https://srv.tangwz.cn'
npm run test:pages
```

## 回滚
- Worker/Pages 优先按版本回退；保留 `nest_journal` 新表和索引，不 DROP、不用旧备份覆盖生产。数据恢复需另行授权并先恢复到临时 D1 检查。

# 2026-11-15 上线核查

本记录使用上海时间。部署对象：`4d1c568`（全站可靠性批次：遥测/SEO 中间件/床头雪山与庭院新物件/CI+备份）+ `93774f5`（视觉回归 ego 化）。

## 已确认
- Worker 生产版本：`457a89f0-d39c-478c-91e7-524bf3445f98`（100%，含 `/api/telemetry` 与 `TELEMETRY_LIMITER` 10 req/60s 绑定）。
- Pages 生产部署：`94600704.tangwz.pages.dev`（Functions bundle + `_routes.json` 已上传，SEO 中间件生效）。
- 线上验证（`PAGES_BASE=https://www.tangwz.cn node scripts/check-pages.mjs`）：`/`、`/tangwz`、`/blog` 200 + canonical + CSP；`/admin` 与 404 页 noindex + no-store ✓。
- `/api/telemetry` 线上分支实测：无 Origin 403 / 伪造 Origin 403 / 非 JSON 415 / 合法事件 204 ✓（限频绑定生效）。
- `api/status` 200；`srv.tangwz.cn/sitemap.xml` 200（robots.txt 的 Sitemap 行指向 srv，www 上无 sitemap 属既有设计）。
- ego 线上抽查：`/`、`/blog`、`/nest` 真实渲染正常，标题/canonical/robots 正确，新庭院物件（鸟浴盆/门廊花盆/檐口）与夜景光照在目。

## 本次上线内容
- 遥测：前端未捕获错误/API 失败/CSP 违规 → `POST /api/telemetry`（白名单重建、DNT/GPC 遵守、不落 D1），补齐 TODO P2 错误监控项。
- SEO：Pages Functions 中间件按路由注入 title/OG/canonical/robots；私密页与 404 noindex。
- 小窝：床头雪山昼夜窗景、鸟浴盆与室内绿植交互、屋檐/檐沟/门廊细部、门廊花盆漫游碰撞。
- 工程：CI workflow、Playwright 浏览器套件、D1 备份常态化（月度自动+恢复演练）、凭据审计/轮换工具、性能预算进 check。
- 视觉回归管线 ego 化（`93774f5`，Edge 自动更新致基线漂移的根因修复）。

## 仍需处理
- ~~裸域 301 跳转~~ 已于 2026-11-16 由用户在 CF 面板配置通配符重定向规则并验证（curl 矩阵 + ego 真实浏览器全过，见 TODO.md）。
- 视觉回归已迁至 ego（本机），CI 不再执行 test:visual；Playwright 套件（test:browser）本地已装锁定版 Chromium（28/28 全过）。
- ~~未跟踪探针脚本~~ 已清理：14 个一次性调试片段删除，`rotate-exposed-credentials.mjs` 入库。

---

# 2026-11-11 上线核查

本记录使用上海时间。部署对象：`d4cca75`（收口全站优化与小窝性能改动）+ 移动端构图等前序提交（f2979cc 等）。

## 已确认
- Pages 生产部署：`4142e97d-495f-408f-84fc-8c71d22e157d`（Source main `d4cca75`），构建含三档猫外壳 .bin、PWA 图标、_headers。
- Worker 生产版本：`5d34a0ce-6f75-482b-9a09-7673e8d7af70`（100%，2026-11-10T06:34Z，晚于 d4cca75 提交——由收口会话部署，代码即 d4cca75 的 worker 内容）。
- D1 迁移状态：0002（城市列）、0003（查询索引）、0004（`idx_posts_author_updated`）**全部已在生产**——远端 sqlite_master 只读查询确认 6 个 idx_* 索引齐备。
- 备份演练：`wrangler d1 export --remote` 导出 `.tmp/db-backup/d1-backup-20261110.sql`（63.7KB，13 条 INSERT），内存库重建后行数与生产逐表一致（posts 1 / couple_moments 0 / guestbook 1 / couple_dates 2 / devices 1）。
- 生产冒烟：`SMOKE_BASE=https://www.tangwz.cn node scripts/smoke-routes.mjs` 十条路由（含 /nest 懒加载 chunk 与 three 分包）全过、零控制台错误。
- 探针：主页 200、/api/geo 200、/api/status 200、icon-512.webp 与 /nest/cat-coat-high.bin 200。

## 本次上线内容
- 夜间值守批次（7188dfd..1db3b4c）：Codex 烘焙管线与户外障碍物系统审查入库、视觉基线重录、烘焙保险测试、部署预演扫描器、全路由冒烟工具、看护脚本。
- 收口批次（d4cca75）：Worker 加固（chunked 411/头像白名单/D1 batch 镜像/缓存键去 query/offset 封顶/删除 404）、PWA 完整化、reveal 批决策、移动端竖屏构图、博客时间戳防护。

## 仍需处理
- 裸域 `https://tangwz.cn/` → `https://www.tangwz.cn/` 的 301 跳转仍需 CF 面板手动配置（保留路径与查询参数）。
- 错误监控：observability 已开（500 可见堆栈），前端未捕获错误的上报方案待后续评估。

---

# 2026-11-01 上线核查（历史）

本记录使用上海时间。仅检查部署记录、公开 GET/OPTIONS 和 D1 元数据；未登录生产后台、发布内容或修改生产数据。

## 已确认

- 核查基线提交：`02ba94d`。
- Pages 生产部署：`402b7aed-9ea0-4036-9ba9-ef507d7f0984`。
- 线上 `index-DpLpgOZY.js`、`index-PtXRdUYj.css` 和公共 Vue chunk 的 SHA-256 与核查时本地构建一致。脚本使用 `https://srv.tangwz.cn`，没有本地 API 地址。
- Pages Source 显示较早的 `6b1b7db`，资产哈希证明实际发布包含后一提交内容；推断为提交前从工作区部署，属于追踪元数据滞后。
- Worker 最新部署时间：2026-11-01 12:19:17；版本 `497eab4d-1c13-4e34-ae44-908da29283f0`，流量 100%。
- 生产 D1 已有 `0003_query_indexes.sql` 的四个索引及 `0002_site_city.sql` 的两个人城市列。只读查询记录 `rows_written=0`。
- 检查的五个前端深层入口、六个公开 API 均正常；PUT 预检支持 PUT/Authorization；非白名单 Origin 未被反射；未认证后台文章接口返回 401。
- robots 指向 `srv` 的 sitemap，sitemap 返回 XML 并包含共同主页和两个人主页。

## 仍需处理

裸域 `https://tangwz.cn/` 返回 HTTP 200，标题为“网站暂未开启 HTTPS 安全访问”，不是当前站点，也没有重定向到 `https://www.tangwz.cn/`。

需核对 Cloudflare 中裸域 DNS、HTTPS 与重定向配置，将裸域请求保留路径和查询参数转向 `www`。这是域名配置遗留，本轮未修改。

## 本轮前端交付

深层交互优化在核查基线之后完成，尚未部署。包含主页身份切换、手机内容顺序、视频静帧与省流、博客阅读返回、目录与图片操作、统一显现和导航可访问性。

本轮没有修改 Worker 或数据库结构，无新增 SQL 迁移。上一轮索引迁移已核实完成，无需因本轮前端改动重复执行。

发布前运行 `npm run check`，使用生产环境构建并部署 Pages。提交后再部署可使 Pages Source 对应实际版本；发布后核对新 HTML/资源哈希和 `/`、`/tangwz`、`/lixq`、`/blog` 的桌面及手机行为。

## 本地验收

- `npm run check`：31 项测试、Worker 类型检查、Vue 类型检查与生产构建通过。
- 浏览器：25 项深层交互、8 项触屏/省流、3 项导航时序、2 项天气过期检查通过。
- 原有主页 6 种尺寸、11 路由布局/业务检查、8 项管理页回归通过；测试中未捕获页面未处理错误。
- 覆盖慢文章请求 2.3 秒后返回恢复位置、搜索防抖完成前离页、重复标题深链接、重复图片位置、失败图片重试及真正触屏横滑。
- 浏览器脚本与截图在忽略目录 `output/playwright/`。业务写入测试使用浏览器模拟接口，未向生产写入。

生产认证后的发布、编辑、上传等业务流程不在此次只读上线核查范围，不能由上述结果推断已完成生产端到端测试。
