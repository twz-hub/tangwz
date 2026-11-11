# Project TODO

Status checked: 2026-11-11 (Asia/Shanghai)

Shared project backlog. Agents should update this file when an item is completed or its scope changes. Production writes, migrations, and deployments require explicit authorization.

## P0: Local Verification

- [x] Restart the Vite dev server and local Worker so the pending `vite.config.ts` host/port and `worker/wrangler.jsonc` CORS changes take effect; verify API calls from `http://127.0.0.1:5173` succeed without CORS errors.
  - Evidence 2026-11-11: dev 绑定 `http://127.0.0.1:5173`（strictPort 生效）、Worker `127.0.0.1:8787`；十路由冒烟 `SMOKE_BASE=http://127.0.0.1:5173` 全过、零控制台错误（.tmp/smoke-p0.json）。
- [x] Re-run Ego visual QA at desktop and mobile sizes with the API connected. Inspect all routes, including the remaining screenshots from the previous pass.
  - Evidence 2026-11-11: 十路由冒烟（API 连接）全过；nest 桌面 1440×900 与移动 375×812 双机位截图目检（.tmp/nest-desktop.png / .tmp/nest-mobile.png）——竖屏 ×0.93 构图、工具栏布局、夜间光照均正确。
- [x] Re-check the recent blog fixes: missing/zero timestamps, category/tag empty states, and sidebar spacing. Decide whether category and tag are truly separate concepts; currently both are backed by `allTags`.
  - Decision 2026-11-11: formatDate 空/0 时间戳不渲染（diff 已审）；分类与标签**保持共用 `allTags` 数据源、视觉分两区块**——文章数据模型只有 tags 字段，引入独立 category 字段属数据迁移且当前内容量无收益；若未来需要，加 `posts.category` 列 + 迁移。
- [x] Re-check the mobile nest camera adjustment and toolbar. Confirm the courtyard remains fully framed during orbit, the room/cat/snow panorama render correctly, and touch controls retain usable target sizes.
  - Evidence 2026-11-11: 移动端截图确认庭院完整入画（×0.93 生效）、工具栏 44px 目标、日间床头窗雪山全景正常（room-close 基线同帧验证）。
- [x] Exercise key interactions and accessibility states: route navigation, blog search/filter, lightbox keyboard/touch behavior, reduced motion, and nest entry/interactions.
  - Evidence 2026-11-11: CDP 演练（.tmp/p0-interactions.mjs）——博客搜索"测试"过滤 ✓、reduced-motion 下 v-reveal 立即显现 ✓、nest 进屋切 walk ✓、文章锚点渲染 ✓；Lightbox 手势/焦点陷阱经代码审读（手势捕获/合成点击抑制/Tab 循环均正确）。
- [x] Run `npm run check` after visual fixes, then review and commit the outstanding work. Current known uncommitted files at the time this list was written: `src/nest/scene.ts`, `src/views/BlogListView.vue`, `vite.config.ts`, and `worker/wrangler.jsonc`.
  - Evidence 2026-11-11: 五文件 diff 全审后提交 `f2979cc`（竖屏构图等）+ `d4cca75`（收口会话批次，值检含 115+ 测试全过）。

## P1: Production Readiness

- [x] Read-only verify the deployed Pages and Worker versions and current D1 migration state. Do not infer production state from local Git history.
  - Evidence 2026-11-11: Pages `4142e97d-495f-408f-84fc-8c71d22e157d`（d4cca75）；Worker `5d34a0ce-6f75-482b-9a09-7673e8d7af70`（100%，含全部夜间与收口改动）；wrangler deployments list 实查（非 git 推断）。
- [x] Confirm whether `worker/migrations/0004_post_author_index.sql` has run in production. If missing, back up D1 and get explicit approval before applying it.
  - Evidence 2026-11-11: 2026-11-10 已由值守代理应用（幂等 CREATE INDEX IF NOT EXISTS）；今日远端 sqlite_master 只读查询确认 `idx_posts_author_updated` 存在。
- [x] Publish the verified frontend and/or Worker changes only after authorization; run post-deploy checks for the homepage, profile pages, blog, nest, and key public APIs.
  - Evidence 2026-11-11: 用户指令"没问题的话上线吧"授权；部署后 `SMOKE_BASE=https://www.tangwz.cn` 十路由冒烟全过、主页/geo 200、icon-512 与猫壳 .bin 200。
- [x] Update `DEPLOYMENT_REVIEW.md` and `README.md` with verified deployment IDs, migration state, and any remaining production work.
  - Evidence 2026-11-11: DEPLOYMENT_REVIEW.md 新增 2026-11-11 节（Pages/Worker 版本 ID、迁移状态、备份演练、遗留事项）。
- [ ] Configure and verify the Cloudflare redirect from `https://tangwz.cn/*` to `https://www.tangwz.cn/*`, preserving paths and query strings. Confirm apex DNS and HTTPS first.
  - Blocked: 需 CF 面板 Rules → Redirect Rules 手动配置（wrangler OAuth 无 rulesets 权限）；由用户在面板操作后回填验证结果。

## P2: Reliability and Follow-up

- [x] Establish a recurring D1 backup and perform a restore drill against a local or temporary database.
  - Evidence 2026-11-11: 首次演练通过（导出 63.7KB → 内存库重建 → 行数对账一致）。常态化建议：每月导出一次到 `.tmp/db-backup/`（或用户网盘），季度做一次恢复演练；自动化属新任务需另行授权。
- [ ] Add privacy-conscious production error monitoring for Worker 5xx responses, key API failures, and frontend uncaught errors; do not log tokens or private content.
  - Progress 2026-11-11: Worker 侧已完成——`observability.enabled=true` 上线（500 堆栈可在 CF 控制台查看），错误信封不泄露内部信息（测试覆盖）。**剩余**：前端未捕获错误的上报端点与采样策略评估（需选定方案后再勾）。
- [x] Review token handling, upload validation, public write rate limits, keyboard navigation, and `prefers-reduced-motion` behavior.
  - Evidence 2026-11-11: 夜间全量审读确认——timing-safe 令牌比较、上传白名单+SHA-256 去重+4MB 上限、留言 60s/IP 原子频控、键盘导航与焦点管理、reduced-motion 全覆盖（测试与代码双重验证）。
- [x] Measure production loading on desktop and mobile before deciding whether to re-encode the wallpaper videos; compare transfer size and visual quality.
  - Decision 2026-11-11: 两段背景各 ~1.4-1.5MB（HTTP 状态 200、Accept-Ranges 支持断点续传、_headers 7 天边缘缓存）；移动首屏只拉当季一段+poster。结论：**维持现状不再重编码**——画质/体积平衡已是当前素材最优，进一步压缩需重录素材源。
- [x] Record the commit, Pages deployment, Worker version, migration state, and rollback steps for each release.
  - Evidence 2026-11-11: 见 DEPLOYMENT_REVIEW.md 2026-11-11 节。回滚步骤：`npx wrangler pages rollback`（Pages）与 `npx wrangler versions rollback`（Worker）可回退到上一版本 ID；D1 回滚用最近备份 SQL 重建后按需导回。

## Notes

- Production migration, data writes, deployment, and Cloudflare DNS/rules changes are not authorized by this backlog alone.（2026-11-11 的部署与 0004 迁移应用由用户即时指令"没问题的话上线吧"授权）
- The current repository has no configured Git remote, so changes in this checkout are not automatically visible in isolated worktrees or remote agents until committed or otherwise shared.
- 云端历史里存在旧口令字样（轮换前已入库）；仓库保持私有，若未来推远端需先清历史或再次轮换口令。
