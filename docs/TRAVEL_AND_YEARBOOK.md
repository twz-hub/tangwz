# 出行、年度回忆册与博客订阅

2026-11-22：本地实现、生产迁移和发布验收完成。情侣空间提供“一起出发”和“年度回忆册”，博客侧栏提供 RSS/Atom。三者均沿用已有页面结构，无新增首页初始化依赖。生产发布源为 `c1373eb`，确切部署版本、备份与回滚见 `DEPLOYMENT_REVIEW.md`。

## 出行计划与足迹

`/trips` 使用现有情侣口令。两人共读共改行程，只能删除自己创建的行程；足迹两人共读，只能改删自己的记录。管理令牌沿用书架映射为 Tangwz 的既有规则。服务端解析作者，更新和删除要求当前 `version`，冲突返回 409，不覆盖输入。最多一个计划中行程，唯一索引处理并发。

行程包含名称、目的地、起止日期、每日安排和准备清单。每项准备事项仅导入一次，进入首次操作人的“想做的事”，另一人重复操作也返回首次关联；已完成行程可一次性归档到日记或照片夹，带文字和最多 4 张照片。两类操作均在事务中建立关联，重复提交返回已有 id；删除行程保留已导入待办和书架记录。

足迹手动填写城市、地点、到访日期、短记和照片，不调用精确定位。每条最多 4 张照片，经浏览器压缩为 JPEG data URL，每张最多 400,000 字符；详情才加载照片，摘要提供数量，查看使用全站 Lightbox。日期须为 1900 至 2199 年的真实日期。

未保存旅行输入仅保留在当前页内存，不是跨设备草稿。401 后隐藏私密界面，原身份可继续；归档正文和照片始终跟随原行程。换行程、换标签、锁定、离页和刷新会检查未保存输入。目录每批 20 条，offset 按服务端条数累计，不能由本地去重后数量计算。

| 接口 | 行为 |
| --- | --- |
| `GET/POST /api/couple/trips` | 分页读取行程列表/新建行程 |
| `GET/PUT/DELETE /api/couple/trips/:id` | 读取/更新/删除行程 |
| `POST /api/couple/trips/:id/todos` | 传 `item_id, version`，原子导入待办 |
| `POST /api/couple/trips/:id/journal` | 传 `version, book, content, photos`，归档已完成行程 |
| `GET/POST /api/couple/places` | 读取不含照片字节的列表/新增足迹 |
| `GET/PUT/DELETE /api/couple/places/:id` | 详情/更新/删除足迹 |

所有接口需要 Bearer 鉴权，响应为 `no-store`、`noindex`，不记录私密内容。JSON 写入使用体积和字段限制；异常仅返回脱敏错误。

## 年度回忆册

`/memories` 解锁只验证身份。用户点击后才分别读取三册摘要和公开动态，每源每次 20 条；年份筛选仅覆盖已读取记录，支持逐源找更早内容。最多手选 20 条，生成时逐条读取所选手账详情，未选正文和照片不会被收集。

下载为自包含 HTML，可离线打开和打印。仅嵌入格式、签名、大小符合要求的位图 data URL；远程照片不发请求，也不会写入导出文件，会显示遗漏数量。所有文字转义，导出不含脚本、认证令牌或外部资源，CSP 禁止网络。下载文件本身是明文私密内容。打印生成独立 iframe，复用同一 HTML。锁定、401、离页会取消请求、清空候选/预览和打印文档、回收 Blob URL；来源读取期间禁用选择。

私密页面经 Pages 返回 `noindex, nofollow` 和 `no-store`，不进入 sitemap，并在 robots 中排除。前端遥测排除两页面及旅行私密 API。访问路径公开并不代表内容公开，读写权限由 API 鉴权保证。

## RSS 与 Atom

`GET/HEAD /feed.xml` 和 `/atom.xml` 无需鉴权，固定返回最近 40 篇 published 文章的标题、链接、摘要、标签和时间，不包含正文、草稿或书架内容。顺序为创建时间和 id 倒序；内容经过 XML 转义，RSS 摘要保留纯文字语义。缓存 300 秒，HEAD 空正文，其他写请求 405，存储故障 503 且不缓存。

Pages Functions 代理固定 API 源，不转发访客口令、Cookie 或筛选参数，失败返回 502。开发服务器将两路径代理到本地 8787。HTML 声明 alternate，博客侧栏支持复制生产订阅地址；组件卸载后不再执行复制回退。

## 本地与发布

新库运行 `npm run db:init`。已有本地库先确认书架表已存在，再执行：

```powershell
npm run db:migrate:travel:local
npm run check
```

本轮已应用普通本地库的 `0007`；Ego 使用另一个独立 QA 库，合成测试内容未写入普通本地库或生产。现有 Vite 与 Worker 可从 `http://127.0.0.1:5173/trips` 和 `/memories` 预览，用原有本地口令。

生产已在用户授权后依次完成备份与恢复校验、应用 `worker/migrations/0007_couple_travel.sql`、Worker 发布、Pages 发布。后续不能因 schema 已添加新表就假定其他 D1 已迁移。迁移只加结构，不 DROP；回滚保留新表和发布后数据，按 Worker/Pages 版本回退。具体核对步骤见 `DEPLOYMENT_REVIEW.md`。

## 验收证据

- `npm run check`：168/168 Node 测试，Worker/Pages 与 Vue 类型、生产构建、资源完整性、gzip 预算。
- `.tmp/features-finish-20261121/e2e-results.json`：独立真实本地 Worker/D1，Ego 单页完成行程创建/修改、准备清单与待办、照片归档、足迹 CRUD/Lightbox、回忆册按需读取/手选/下载/打印调用和锁定；无意外外部请求。打印使用 spy，只证明文档准备及调用，未打印纸张。
- `yearbook-visual-result.json` 及 `yearbook-*-fixed.png`：1440×900、375×812、320×568、812×375 无横向溢出，修正背景遮挡后查看版 JPEG 已目检。修复前图片和自动化失败记录保留，不能作通过证据。
- `pages-result.json`：真实本地 Pages 的 RSS/Atom GET/HEAD/405、私密页面 GET/HEAD 的 noindex/no-store；两份 XML 另经 .NET XML 解析。`npm run test:pages` 包含原路由/文章/404/安全头。
- `travel-links-result.json`：足迹直达后键盘切回行程、加载中锁定再解锁、手机博客订阅入口/复制与情侣空间入口均通过。`production-privacy-result.json`：实际生产构建在本地 Pages 上验证两条私密路由不上报合成错误，公开博客对照上报一次；测试上报全部拦截在浏览器内存。
- 旅行 API 10 项、旅行状态 4 项、feed 6 项、回忆册 helper 5 项均在工程检查内。新增 Playwright 场景已做独立 TypeScript 检查，完整 headless 套件未重跑。小窝场景未改，不重复重型视觉回归。
- `.tmp/features-release-20261121/production-results.json`：37 项线上检查，含 14 个关键资源哈希、两条新接口认证只读查询、RSS/Atom GET/HEAD/405、私密响应头及旧路由/API；`pages-check-final.log` 为通过的官网 Pages 回归。`browser-live-result.json` 为真实官网 Ego 入口、手机私密页面与订阅 XML 解析，错误为空，未做生产内容写入。该轮线上没有 published 文章样本，未验证具体文章 HTML。
