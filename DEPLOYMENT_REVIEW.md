# 2026-12-12 Production Verification (No Release)

- Live Cloudflare queries supersede the older version record below: canonical/latest production Pages is `70e61fc7-8357-45cf-b2ee-75f06a4a5756`, created 2026-12-08 21:25:28 Asia/Shanghai, source marker `73d7501292a34af9013f0f366a6d7e94423c56bd`, `commitDirty=true`. Worker deployment `374372fa-b54a-4703-a7fd-8d48f2c8eeb2` serves version `634ff59e-3c5a-446f-835b-c5215167fbb0` at 100%.
- GitHub main is `c89c953`; the Pages project has no GitHub source integration (`source=null`, `ad_hoc` trigger). Formal-domain and fixed-deployment HTML module references match, and all 50 discovered JS/CSS hashes match. HTML bytes differ and no matching Dec8 sealed artifact was found, so this does not prove exact source-to-artifact equivalence.
- HTTP checks: 193 passing assertions, six failures corresponding to Worker sitemap HEAD 404 and inconsistent `/api/status` cache policy, one unavailable real published-article case. Bare-domain 301 preserves path/query. Ego targeted production routes, three-size Nest/readers/station/atlas and cleanup passed within the documented scope; mobile memories emitted Report-Only CSP events. GitHub browser CI separately failed with 70 passed/26 failed.
- No release, build, migration, production content write, Cloudflare configuration change, commit or push occurred in this verification. Details and limitations: [`docs/PRODUCTION_VERIFICATION_2026-12-12.md`](docs/PRODUCTION_VERIFICATION_2026-12-12.md); evidence `output/production-verification-20261212/`. Existing rollback and backup entries below remain historical records.

# 2026-12-06 Pages Release: Pink Couple-Space Heart

- Production Pages deployment `d53ee61f-e382-42ae-9f89-385e95903201`, project `tangwz`, branch `main`, source `97d033f`. Previous production rollback target: `7354f400-1033-4e0e-a3ae-3d78cd78e7ce`.
- Restored the common-home couple-space heart to the shared `--accent-pink` token; its SVG uses `currentColor`. The focused regression and full `npm run check` passed: 362/362 tests, API/Functions/frontend types, build, 54 resource references (zero missing/orphans) and performance budgets.
- `npm run test:pages` against the new deployment passed all eight route/metadata/security-header checks, 404/HEAD, and GET/HEAD rejection for manifest/source-map paths. No published article sample was available.
- Ego opened `https://www.tangwz.cn/` and confirmed the visible heart and SVG fill both compute to `rgb(244, 114, 182)`. Screenshot: `.tmp/deploy-heart-20261206/live-home-settled.png`.
- Pages only. No Worker deployment, D1 migration/write, or Cloudflare zone/cache rule change. `/api/status` cache policy remains a separate pending item.

# 2026-12-05 Pages 发布：漏扫修复与主页交互

- Pages production deployment `7354f400-1033-4e0e-a3ae-3d78cd78e7ce`, project `tangwz`, branch `main`. Wrangler records source `66e5a76`; the uploaded artifact also contains the uncommitted working-tree changes in `PageNav`, profile-home tracking, Blog/Nest home links, Tangwz mail entry and `/love` moments heading. No Git commit or push was made. Rollback target: `c29d36f5-8aa6-4e3f-a4a5-774cf95e0fa8`.
- Full `npm run check`: 361/361 tests, Worker/Functions/frontend types, build, 54 resource references (zero missing/orphans) and performance budgets passed. `npm run test:pages` against the deployment URL passed eight routes, 404/HEAD, canonical/security metadata and GET/HEAD rejection for manifest/map paths. Separate SHA-256 checks matched all 51 files in `site-dist/assets` and the four HTML entry resources. No published article sample was available.
- The custom domain returned Cloudflare's managed challenge to direct shell requests during verification, so no claim is made about a direct shell response from `www.tangwz.cn`; the unique production `pages.dev` deployment passed integration checks and Wrangler lists it as the newest Production/main deployment.
- Pages only: no Tangwz API Worker deploy, D1 migration/content write, or Cloudflare zone/cache rule change. The previously observed four-hour `/api/status` edge cache remains a separate review item. The error-shaped untracked `worker/migrations/0005_auth_rate_limit.sql` was neither included in this Pages artifact nor executed.

# 2026-12-05 漏扫报告整改（本地验证记录）

- 用户要求按 `findings-20261205-155502.md` 修复并清理测试产物。Vite 清单已从发布目录移到 `output/build/manifest.json`，保留资源/预算校验；Pages 对构建清单和 map 请求返回 404/no-store，构建时把 `/assets/*` 展开为真实资源的精确排除，防止静态路由绕过拦截。源映射、stats 和内部清单进入公开目录会阻断打包。PWA 清单及真实 JS/CSS 保持正常。
- 当时本地完整 `npm run check` **353/353**、API/Functions/前端类型、构建、54 项资源及预算通过；真实本地 Pages 路由检查及额外 **18 项 GET/HEAD** 验证通过。没有 UI 修改或重型浏览器回归，临时服务已关闭。证据 `.tmp/report-fix-20261205/`。后续发布验证见本文件开头。
- 用户明确授权的生产数据清理已执行：北京时间 16:19 删除 guestbook ID 3–17 共 **15 条**扫描新增探测留言，原留言、文章、情侣资料和设置保持。之前先保存扫描后两库，做恢复/删除演练并以十六进制完整内容及时间戳匹配；异常字节留言另存 hex，未使用整库覆盖。删除后导出和完整性/外键/逐表校验通过；常规生产备份恢复校验亦恢复成功。清理证据 `D:\博客\backups\scan-remediation-20261205-1600`；根交接 `D:\博客\codex\REMEDIATION_2026-12-05.md`。
- **当时尚未发布代码**；后续 Pages 发布记录见本文件开头。清理未迁移数据库或调整 Cloudflare 规则。订阅站 Worker 发布与两账号/两申请清理在根交接单独记录。

# 2026-12-05 Lixq 订阅入口更正

- 用户指出 Lixq 的订阅入口也应删除，并明确 GitHub 等未配置的社交项先不动。源码 `74bfb3d24c86a2f93904d89367f3817327591894` 只删除 `src/config.ts` 中 `lixqConfig.sites` 的一行 `subscriptionSite`，保留 `socials: []`、其余六个链接顺序和 Tangwz 配置。上一批保留第七个链接是本轮更正的遗漏，不再作为当前要求。
- 配置定向断言、前端类型／生产构建、54 个资源引用（缺失／孤儿 0）与性能预算通过。直接上传同一份产物，Pages `main` 当前生产为 `f3dc2c05-0426-4048-b26d-1e9ad10b0d3e`，源 `74bfb3d`，入口 `assets/index-BAi2Sp4f.js`；Wrangler 生产列表和正式域均核实。本次一行配置更正未重跑上批 348 项完整 Node 测试或 Playwright。
- 官网全部 **49/49 JS/CSS 哈希匹配**，`/lixq`、`/tangwz` 返回 200 且引用本轮入口。Ego 在 1440×900 与 320×568 确认 Lixq 六个磁贴、订阅／GitHub／社交链接均为 0，三列无横溢，截图经压缩、解码和目检；Tangwz 原有 GitHub 与订阅社交入口各一个，未改变。TaskSpace 13 已关闭。
- 仅发布 Pages，没有 Worker、D1 或生产内容更改，未跟踪错误迁移仍保留。回滚点为 `3d766cda-8ba0-4d3a-a08c-496df3f799f8`。证据 `.tmp/lixq-subscription-20261205/live-assets.json`、`live-layouts.json` 及截图。

# 2026-12-05 主页磁贴与情侣空间布局发布

- 用户在上一聊天最后明确授权“上线吧”，本轮“继续吧”接续未完成发布。源提交 `a0309a95dcaacb06c7f72ad694c1cc6226a765b3`，构建 `a0309a95dcaa.20261204192840`（标识内时间为 UTC），入口 `assets/index-Bf0WBIAB.js`。Pages `tangwz/main` 当前生产部署为 `3d766cda-8ba0-4d3a-a08c-496df3f799f8`，Wrangler 生产列表和正式域均已核验。
- 共享磁贴取消桌面四列覆盖；Tangwz 两排顺序为“小窝、Blog、情侣空间”和“想做的事、留言板、关于”，Lixq 自定义七个链接和顺序保留。`/love` 左侧为主卡、心愿、出行与回忆入口，右侧为纪念日和动态；窄屏自然单列。动态较多时原 1fr:2fr 轨道把纪念日撑到 3,858px、左侧心愿撑到 10,959px，已改为保持初始约 1:2 分区并独立自然增长，20 条长动态复验为 248px／160px，12 个额外纪念日仍可自然增高。
- 本轮分项执行 `npm run test`（348/348）、`npm run typecheck:api`、`npm run build`、资源检查与性能预算，均通过；54 个引用资源缺失／孤儿为 0。先提交最终源码，再构建、冻结产物并通过 Ego 预览验收，直接上传同一份 `site-dist`，没有在上传前重建。后续本记录等文档提交不属于已发布构建源。
- 本地 Ego 使用合成公开数据，覆盖空动态、20 条长动态／照片、12 个额外纪念日、桌面与 899px／375px／320px／812px 窄屏和横屏；照片筛选 20→10、键盘加载末页 10→11 并定位新增照片、灯箱打开／Escape 回焦、inert 清理和主页三列两排／准确顺序均通过。页面异常、实际 API 写入和横向溢出为 0。浏览器原有缩放使恰好 900px 的媒体查询出现浮点边界，修正了验收视口选择，未因此改应用；中间脚本失败保留，不当作应用回归或已通过结果。
- 正式域全部 **49/49 JS/CSS SHA-256** 与冻结产物一致，`/`、`/tangwz`、`/lixq`、`/love` 的 HTML 模块入口及入口 CSS 匹配（**53/53**，0 失败、0 重试）。线上 `npm run test:pages` 通过六条 200、两条 404、HEAD 空体、canonical、元数据及安全头。没有公开文章样本，未把正文元数据计为线上已测。
- 真实官网 Ego 单页检查 `/tangwz`、`/love`、`/lixq` 在实际 CSS 视口 1440×900、320×568、812×375 共九组布局，横向溢出为 0；公开 API 均返回 200，页面异常与业务写入为 0，未注入合成内容。桌面主页／情侣页、手机纪念日／动态截图经压缩、解码和目检。生产动态为空，照片筛选／分页由本地合成数据支撑；未运行完整 Playwright、实体手机或小窝场景回归。TaskSpace 11 已关闭，本轮 8791 预览已停止，其他现有服务保留。
- 只发布 Pages（含既有 Functions），没有发布 API Worker、执行 D1 迁移、生产内容写入或修改 Cloudflare 规则。Worker 沿用上一批 `634ff59e`。Pages 回滚点为发布前远端确认的 `ef1b2978-8955-4deb-b066-5198b953c565`，保留 D1。未跟踪的错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 没有提交或执行。
- 证据 `.tmp/layout-release-20261205/`：`validated-artifact.json`、`built-layouts.json`、`live-assets.json`、`live-layouts.json` 及原图／查看版；脚本按本轮保存，可复核源提交、哈希和布局指标。

# 2026-12-05 API 安全、小窝布局与状态轮询发布

- 本地源提交 `ff6ec36d4a14e71b4f25f281b0dc7aaf961e5407` 发布 Worker；随后提交 `3e8d17b3059070f3d3aa0e08e3e13edc14eb287a` 加入设备状态轮询的 `cache: no-store` 并发布 Pages。Wrangler 当前生产列表确认 Worker `634ff59e-3c5a-446f-835b-c5215167fbb0`（100%），Pages `ef1b2978-8955-4deb-b066-5198b953c565`（`main`，源 `3e8d17b`）。无 Git remote，均通过 Wrangler 部署。
- Worker 加固认证／遥测限频的原子计数上限和分钟桶，收紧 `/api/status` 公开缓存键并逐请求设置 CORS，匿名留言拒绝非 JSON 请求；仅新增 Miniflare `ws` 覆盖。Pages 包含小窝视角工具布局、主页入口调整和设备状态轮询绕过浏览器 HTTP 缓存。
- 最终 `npm run check` **348/348**，Worker／Pages Functions／前端类型、生产构建、54 项资源检查（缺失／孤儿 0）及性能预算通过。`npm run test:pages` 的八条路由、404、HEAD、元数据和安全头通过；官网四个 HTML 入口 JS/CSS 哈希与最终构建匹配。生产 `POST /api/guestbook` 的 `text/plain` 请求返回 415；手账、行程和足迹三个未认证 GET 均为 401 + no-store。Ego 生产浏览器检查确认主页入口与 `/nest` 三维画布、控件正常；后续 Pages 仅追加状态请求缓存模式。
- `/api/status` 首个生产响应为 `Cache-Control: public, max-age=30`；同 URL 后续响应出现 `CF-Cache-Status: HIT` 与 `max-age=14400`。不同允许来源均得到各自的 `Access-Control-Allow-Origin`。前端设备轮询现用 `cache: no-store` 避免浏览器本地缓存，但没有更改 Cloudflare 缓存规则；有效缓存策略仍需单独核对。
- 没有执行 D1 迁移、数据库写入或 Cloudflare 规则更改。错误表名的未跟踪 `worker/migrations/0005_auth_rate_limit.sql` 未提交、未执行；实际代码沿用已部署的 `rate_limit` 表。回滚点为本轮之前的 Worker `b1a32155-df20-44a5-a1b2-0bc2909b18f1` 和 Pages `9c320802-0ea0-480c-b01e-e37150eb36c5`，回滚时保留 D1。

# 2026-12-04 深度回归修复与 Worker／Pages 上线

- 用户通过关联聊天授权「没问题就上线测试吧」。发布源码 `af04edf7fe2cd9e251f8926e31276a7c936956fa`，构建 `af04edf7fe2c.20261204064236`（标识内时间为 UTC），官网入口 `index-9OC7d0Lf.js`。本批包含此前未发布的 CSP／核心逻辑修复和随后深测修复，不能沿用下方早一批的「仅 Pages」范围。
- Worker `b1a32155-df20-44a5-a1b2-0bc2909b18f1` 于北京时间 2026-12-04 14:45:28 部署，流量 100%；Pages `tangwz/main` 生产部署 `f4b36189-382a-42bf-8203-d4b0d0e8e31f`，源 `af04edf`。Wrangler 远端列表、正式域入口和全部资源哈希均已核实。API 沿用 `srv.tangwz.cn`；Worker 使用 keep-vars，既有四个 secret、D1 与限频绑定保留。
- 修复后台身份探测失败时的管理员草稿隔离、跨会话旧回包、编辑加载互斥、图片压缩／头像乱序、设置保存基线及重复删除；情侣纪念日和心愿输入法组合事件不再误提交，待办锁定重置忙状态，旅行删除／保存期间不能同时分页。Worker 对 JSON 和上传按实际流字节计数，分别以 4,500,000／4,000,000 字节封顶，超限 413；文章 offset 大于 10,000 返回 400／no-store，头像相对路径拒绝协议相对地址与点段。CSP 只为既定 Insights beacon 路径补充 Report-Only 放行，enforced CSP 保持原策略。
- 最终源码提交后 `npm run check` **324/324**，Worker／Functions／前端类型、生产构建、54 项资源引用完整性（缺失／孤儿 0）和性能预算通过。gzip 字节：首屏 JS 67,155、CSS 9,316、小窝 55,676、Three 161,807。`validated-artifact.json` 记录源提交、构建、入口、49 个 JS/CSS 及其他构建资源 SHA-256；之后未重建，上传同一份验收产物与 Functions。
- 补齐原聊天未完成的构建产物验收：两个后台、待办、出行和回忆册在实际 CSS 视口 1440×900、320×568、812×375 共 15 组均无横向溢出、异常或实际 API 写请求。待办上锁后可用另一身份重新解锁；旅行原生确认框的拒绝和接受均实际操作通过，前者保留草稿、后者切换页面且没有写入。截图发现 320px 情侣后台头部按钮挤成竖排，已调整为上下两行布局，最终两个按钮各一行文字、高约 45px，并重新构建和复验全部 15 组。
- 发布前只读导出生产 D1：`D:\博客\backups\tangwz\d1-2026-12-04T06-27-25-060.sql`，89,477 字节，SHA-256 `037e27aa4d8484919b3b478b85932e20b8b42b7a982e906f6dcd8e68161e1b21`；校验和、内存恢复、完整性及外键校验通过。本批不需要迁移，未执行任何 SQL 迁移、生产内容写入或 Cloudflare 安全设置修改。
- 正式域 `www.tangwz.cn` 全部 **49/49 JS/CSS 哈希匹配**，**75/75** 只读检查通过，覆盖新入口／CSP、旧匿名 API、私密接口 401＋no-store、超限分页、Pages／Worker RSS 与 Atom 的 GET／HEAD，以及五条私密页面的 noindex／no-store／HEAD。线上 `test:pages` 八路由／404、HEAD、canonical 与安全头通过。生产无 published 文章样本，未把真实正文验证计为执行；上传和 JSON 超限写入路径由本地隔离测试支撑，没有向生产发写入探针。
- Ego TaskSpace 10 单页检查官网八条路由三尺寸共 24 组布局、锁定页面无私密内容读取，小窝庭院／全景三尺寸共六视图就绪、可见且画布像素非空；查看版压缩、解码并抽验桌面／手机／横屏截图。页面异常、console.error、失败请求、HTTP 错误和业务写入均为空。浏览器使用隔离本机存储，生产未使用登录凭据；本轮没有重跑完整 headless Playwright、重录六机位基线或做实体手机验证。TaskSpace 10 已 finish，临时 8790 Pages 预览已停止，既有其他服务保留。
- 回滚目标为发布前远端核对的 Worker `63909e42-a763-4dfd-a88d-113c1a33b310` 与 Pages `f253336f-a25f-46b1-873a-78b3f24d8faa`。优先回退应用版本，保留 D1 和用户新写入的数据，不用旧备份覆盖生产。已本地提交发布源码，未推送；无关 `docs/OPERATIONS.md`、`scripts/visual-ego-core.mjs`、`worker/migrations/0005_auth_rate_limit.sql` 继续保留。
- 证据 `.tmp/deep-release-20261204/`：`check-final.log`、`validated-artifact.json`、`built-layouts.json`、`built-actions.json`、`header-final.json`、`pages-local-final.log`、`deploy-worker.log`、`deploy-pages.log`、`live-verification.json`（75 项）、`pages-live.log`、`live-pages.json`、`live-nest.json`、`live-nest-pixels.json`、`live-final-events.json` 及截图。原深测开发服证据仍在 `.tmp/deep-regression-20261204/`。早期脚本的视口缩放／CDP 注入丢失、按钮鼠标命中与错误地假定情侣页有 h1 导致的失败保留，修正验收脚本后通过，没有为这些脚本问题改应用或重部署；本批唯一新应用修复为上述窄屏头部布局。

# 2026-12-04 收藏、照片与全站交互修复上线

- 用户在关联会话明确授权「先修复然后再上线吧」，本轮从中断的验收继续。Pages `tangwz/main` 生产部署 `f253336f-a25f-46b1-873a-78b3f24d8faa`，发布源 `38d3fab17978fae1b17c3f7545e20c82ec90e247`，构建 `38d3fab17978.20261203212040`（构建标识时间为 UTC），官网入口 `index-BPhpPg2Y.js`。发布前后 CLI 已实查生产分支和源版本，正式域名 `https://www.tangwz.cn` 已提供本版。回滚点为发布前的 `607e9ecb-7671-465b-bbbf-dd4e99356f12`（源 `76e2883`）。
- 包含此前本地验收的 12 月 1–2 日前端批次：昼夜背景及导航、手机筛选与阅读、留言布局、茶具模型和站位、1–4 张动态照片排版、文章标签分流与本机收藏。无新增依赖、API Worker 修改或 D1 迁移。
- 五项修复：拒写恢复时仅将本标签页尚未落盘的逐篇增删叠加到最新持久化收藏，读失败不覆盖；成功读完公开目录且无搜索／标签过滤后才允许清理失效收藏并回焦；键盘加载照片后定位新增照片／空末页回筛选，尊重用户主动移焦点；背景首次拒播后在有效用户交互重试一次，纯修饰键不提前消耗机会；留言列表准确标注「最近留言／已显示 N 条」。
- 源码提交后最终 `npm run check` 265/265，前端／Worker／Functions 类型、生产构建、54 项资源校验（缺失与孤儿均为 0）及性能预算全部通过。gzip 字节：首屏 JS 67,156、CSS 9,316、小窝 55,679、Three 161,807。`validated-artifact.json` 记录发布源、构建、入口和 49 个 JS/CSS 的本地 SHA-256；检查后未重建，上传同一份 `site-dist`，包含既有 Pages Functions。
- 本机锁版 Chromium、硬件 GPU/D3D11、单 worker 完整 Playwright **88/88 单轮通过**，桌面和手机模拟各 44，无失败、重试、跳过或 flaky。此前专项 14/14 不叠加计入 88；收藏／页面状态 node 定向 9/9、背景定向 8/8。新增两个浏览器 spec 的独立 TypeScript 检查通过。手机模拟不代表实体手机验证，未重录六机位基线。
- 正式域名 `/nest` HTML 引用新入口，全部 **49/49 个 JS/CSS SHA-256** 与验收产物一致；匿名 status/posts 200、journal 401 + no-store；Pages 八条路由／404、HEAD、canonical、noindex/no-store 与安全头检查通过。生产目前没有公开文章样本，未把真实线上正文验证记为已执行。
- Ego TaskSpace 3／单页对官网博客、留言板和情侣空间在 1440×900、320×568、812×375 做九组布局检查，小窝庭院／全景同三尺寸共六视图就绪、可见、无横溢；查看版均经解码和 750,000 字节上限处理，并抽看桌面、手机、横屏截图。博客收藏模式键盘切换／URL／焦点、留言数量文案均通过，最终页面错误与业务写入为 0。官网无动态，照片筛选和最后一页焦点由本地合成数据的双端浏览器回归覆盖。无生产登录或私密内容访问；浏览器隔离站点存储并阻止写请求，CDN RUM beacon 单独记录，不计为业务写入。
- 初次线上脚本把视口下缘之外的按钮当作未命中，并等待空动态页本就不显示的筛选器；另一轮遗漏跨 CLI 调用重装诊断注入。实查当前 DOM、视口与空状态后调整测试脚本，相关布局重跑通过，未为测试问题修改应用或重新部署。失败脚本与检查证据保留。浏览器空间已通过单独的 `finish({keep:[]})` 关闭。
- 没有发布 API Worker、迁移 D1、向生产写入内容或推送 Git。既有无关 `docs/OPERATIONS.md`、`scripts/visual-ego-core.mjs`、`worker/migrations/0005_auth_rate_limit.sql` 保留，未随源码提交。发布后的待办／本记录／AGENTS 文档提交不属于已发布构建源。
- 证据目录 `.tmp/fixes-release-20261204/`：`check-final.log`、`targeted.json`、`suite.json`、`validated-artifact.json`、`deploy.log`、生产前摘要／后完整列表、`live-assets.json`、`pages-check.log`、`live-public-final.json`、`live-love.json`、`live-nest.json` 及截图。历史中断证据仍在 `.tmp/fixes-release-20261203/`。

# 2026-12-01 窗边电台、麦麦手记、双人问答与全站优化上线

- Pages `tangwz/main` 生产部署 `607e9ecb-7671-465b-bbbf-dd4e99356f12`，发布源 `76e2883105fd70deae56cfa489abbe0506ffe376`，构建 `76e2883105fd.20261201133615`，入口 `index-BPTkvue0.js`。上传已验收的同一份 `site-dist`（含既有 Pages Functions）；没有发布 API Worker 或变更 D1。部署前生产列表已核对，回滚点 `0ff8a865-9891-4bd3-ad08-512507bf9071`。代理端口未监听后改用已验证的直连，没有重登或改代理配置。
- 新增 4 个电台频道、12 段短文、依据有效互动回传和访客本地时间变化的猫咪手记，以及只对已解锁日记开放的 6 题问答。新页和每人每题独立保存草稿；取消、双击、容量不足、切换身份、401、503 与清空状态均已检查。公开路由按需加载设置／档案，并优化主页数据刷新、文章目录／重试／作者、情侣页日历与动效、留言快捷键。
- 工程 `npm run check` 最终 251/251，前端／Worker／Functions 类型、构建、52 项资源校验（缺失与孤儿 0）和性能预算通过。首屏 JS gzip 66,616 字节，小窝 55,534 字节。浏览器 spec 独立 TypeScript 检查通过。
- 本地锁版 Chromium 使用 RTX 3060 Laptop GPU/D3D11、单 worker。合并各次结果，76 个不同的桌面／手机模拟用例都有通过记录。首轮 64/68；同两项书架旧断言在两端失败，改为等保存刷新完成、使用实际“接着读”入口后定向 4/4。另有电台手记 2/2，问答最终 6/6；工程测试中的旧空草稿断言也已更新为要求移除键和标记。没有将首轮写成一次全绿或把模拟视口写成实体手机。
- Ego 单页在 1440×900、375×812、320×568、812×375 检验顶栏可点击、弹窗无横溢、频道切换、Escape 回焦和已锁日记。本地 8 个庭院／室内视图像素非空。线上以隔离存储测试，喂食后显示「吃饱了」，无私密日记请求；只读拦截器阻止了遥测请求，业务意外请求与页面错误均为 0。线上验证脚本最初将已阻止的遥测也判失败；后续区分遥测与业务写入，并在尺寸切换后按实际控件命中点交互，最终通过。未登录生产日记或写入生产内容。
- 正式域名 `/nest` 引用新入口，全部 47 个 JS/CSS 的 SHA-256 与发布包一致；匿名 status/posts 与锁定 journal（401 + no-store）、Pages 八条 200／404 路由及 HEAD、元数据、响应头通过。当前没有已发布文章可用于线上正文抽验，重试与中文目录由本地合成文章实测。
- 证据位于 `.tmp/site-polish-20261201/`（`check-final.log`、`local.json`、`live.json`、`live-assets.json`、`pages.log`、生产列表及截图），浏览器套件分项结果位于 `.tmp/site-browser-20261201/`。

# 2026-12-01 四季随笔与小窝物件图鉴上线

- 用户“启动！”确认本批《十二个月的窗》与物件图鉴，沿用此前“测试，没问题再上线”的发布授权。新增第 16 本实体书，原三本私密册及旧书位置保留；13 本原创读物共 48 章／篇，当月封面入口按访客本地月份选择。六件物件图鉴通过实际场景互动记录本机发现，浏览图鉴不算发现，禁用存储仍可在会话内体验。
- 发布源 `fb425a891fc33282baec0634286968694be8d281`，构建 ID `fb425a891fc3.20261201123010`，官网入口 `index-DqIH6YOh.js`。Pages 项目 `tangwz`／生产分支 `main`，部署 `0ff8a865-9891-4bd3-ad08-512507bf9071`。源码提交后运行最终 `npm run check`，上传同一份 `site-dist`；工程检查为 232/232，API／Pages／前端类型、生产构建、52 个资源引用完整性（缺失／孤儿 0）和性能预算全部通过。
- 本地 Ego 单页串行完成 16/16 本实体书点击；1440×900、375×812、320×568、812×375 的封面、正文与图鉴布局、六物件访问、键盘／焦点／滚动／inert 恢复、页头点击和 Axe 0 违规。最后 CSS 后四尺寸封面无需内部滚动，正文 offset 100 保持可见；正常动效阅读渲染计数 48→48、图鉴 58→58，关闭后恢复，属于调度检查。真实挂画点击、禁存储会话发现、离页停场景与清理通过，错误及意外请求为空。
- 原场景本地收尾回归：庭院／室内在 1440×900、320×568、812×375 共六视图无溢出且画布非空，压缩截图已目检。缩放 ratio 0.9、缩小／还原、电视／灯光通过；正常动效阅读渲染计数 59→59、关闭 60→93，CDP 原生双指缩放半径 18.09→13.03 且未误开书。离页 `disposed=true/running=false`、inert／滚动恢复、errors／unexpected 为空。Ego TaskSpace 17 已结束，Vite 已停止。
- 浏览器 spec 独立 TypeScript 检查通过。首次独立命令缺少导入配置，补齐 `allowImportingTsExtensions` 与 `vite/client` 后通过，没有为此修改代码；未将首次命令失败当作应用缺陷。
- 官网 24/24 个 JS/CSS 的 SHA-256 与发布产物一致，3 项匿名 API 检查通过；`test:pages` 的 8 条路由／404、HEAD、元数据和安全头通过。当前没有 published 文章样本，未把文章正文验证记为已执行。
- 官网 Ego 四尺寸封面 overflow 0、正文无裁切；分类 16/6/6/1/3、month-12 直达、offset 242 续读、目录定位和当前随笔分类无候选时禁用随机通过。三本私密册均保持锁定且没有私密 API 请求。图鉴四尺寸浏览不计发现，六件物件逐一到达正确站位并记录至 6/6；故事提示、键盘循环／Escape 回焦、Axe 0 违规、关闭与离页清理通过，errors／blocked 为空，仅访问真实匿名公开 GET。
- 中途菜单定位等待和错误的 `mode='orbit'` 假设导致的脚本失败记录保留；补充菜单可见条件、按实际 `walk/overview` 模式检查后重跑通过，没有据此修复应用或重发构建。
- 回滚目标为发布前核对的 Pages `3db46d10-6511-4249-a183-3f4b390327fd`（源 `0d13abb`）。仅发布 Pages（含原有 Functions），没有改变 Worker／D1 或执行迁移。已有无关修改 `docs/OPERATIONS.md`、`scripts/visual-ego-core.mjs` 和未跟踪 `worker/migrations/0005_auth_rate_limit.sql` 保留，未随发布源提交。
- 验收边界：未运行完整 headless Playwright、未重录六机位基线、未做实体手机检查。证据 `.tmp/nest-seasons-20261201/`：`physical-results.json`、`reading-results.json`、`reading-motion-final.json`、`atlas-layouts.json`、`atlas-final-results.json`、`scene-results.json`、`deployments-before.json`、`deployments-after.json`、`assets-verification.json`、`live-reader-results.json`、`live-atlas-final.json`、`live-cleanup.json` 及截图。

# 2026-11-29 小窝互动优化上线

- 用户授权“增加一些交互内容，然后测试，没问题再上线”。本批次只需 Pages，新增分类／随机选书、当前章节目录定位、三幅挂画轮换和毛线逗猫入口；修复同册阅读重置、Escape 焦点、摇杆第二指接管和离开画布旧拾取。
- 发布源 `0d13abb00ca3eb411a784175a1dd58b77bdcf1cc`，构建 ID `0d13abb00ca3.20261129144852`，官网入口 `index-CvStZPAm.js`。Pages 项目 tangwz／main 的生产部署为 `3db46d10-6511-4249-a183-3f4b390327fd`，正式域 `www.tangwz.cn`；CLI 生产列表及官网资源已核实。源码提交后最终 `npm run check` 221/221、前后端类型、生产构建、50 个资源引用完整性与体积预算全部通过，上传同一份 site-dist。
- 本地 Ego 使用单空间 15／单页串行，合成 API 和内存隔离存储；1440×900、375×812、320×568、812×375 的阅读／菜单、私密本机草稿换书与恢复、三幅挂画循环、专用手机视角通过。普通动效下真实点击画面切图、移出悬停保持贴图、毛线运动采样与鼠标摇杆按下／释放通过。庭院／室内三尺寸非空画布、缩放 0.9／缩小／还原、电视／灯光、双指画布缩放及离页释放通过；阅读暂停 1.2 秒渲染计数 58→58，合书 63→96，仅是调度检查。
- 线上 HTML 和入口／Nest／读物静态依赖共 22 个 JS/CSS 哈希与产物完全一致，公开 status/posts 为 200，匿名 journal 为 401 + no-store；test:pages 的页面／404／HEAD／元数据／响应头通过，当前无公开文章样本。首轮一个博客 CSS 网络 fetch failed，完整复验 22/22 已恢复，原失败报告保留。
- 官网 Ego 使用真实公开 GET 和隔离内存存储，验证桌面及手机挂画、毛线入口、15／6／6／3 分类、随机原创、同册保持、Escape 回焦、第三章目录三尺寸定位、正文、私密锁定和关闭清理，页面异常／拦截写入均为 0，未请求私密内容。生产认证编辑由本地合成验收支撑。
- 验收边界：未运行完整 headless 套件或改六机位基线。新增摇杆第二指守卫有真实组件方法回归；额外 CDP 摇杆触摸尝试未送达 pointer 事件，未计为原生双指摇杆通过，鼠标摇杆与独立原生画布 pinch 已通过。不将桌面浏览器模拟称为实体手机测试。
- 回滚目标为发布前实时核对的 `a9f49b05-fbf2-4e1b-82eb-5387326f1747`（源 `a8006ae`）。仅发布 Pages（含原有 Functions）；Worker／D1 不变，无生产内容写入，无关运维／视觉脚本和迁移文件保留。证据 `.tmp/nest-interactions-20261129/`：`check-final.log`、`reading-results.json`、`private-results.json`、`actions-results.json`、`scene-results.json`、`physical-motion-results.json`、`deploy.log`、`deployments-after.json`、`assets-verification-retry.json`、`pages-check.log`、`live-browser-results.json` 及截图。

# 2026-11-29 书架建模与阅读体验上线

- 用户授权“继续优化一轮，然后上线吧”。发布源 `a8006aecac6e46a7f9060861d420f7090e6d4fd4`，构建 ID `a8006aecac6e.20261129094806`。先提交源码、运行最终检查，再上传同一份 `site-dist`。
- Pages 项目 `tangwz`、生产分支 `main`，部署 `a9f49b05-fbf2-4e1b-82eb-5387326f1747`，北京时间 2026-11-29 17:57 左右完成。正式域 `www.tangwz.cn`，部署域 `a9f49b05.tangwz.pages.dev`；CLI 生产列表与官网当前入口均已确认。
- 发布包含此前本地独立藏书：15 本实体书、12 本原创读物及 36 章／篇；本轮薄边木柜、布面封壳／圆背／纸芯、独立主题版画和当前册定位一并上线。阅读支持字号／行距／纸色、本机 Unicode 锚点书签、封面续读与阅读时暂停背景连续渲染；设置／选书的 Escape 逐层关闭和互斥切换已修复。
- 最终 `npm run check` 200/200 测试、前后端类型、生产构建、资源完整性与性能预算通过，50 个引用资源缺失／孤儿为 0。Ego 本地合成数据验证 15/15 实体点击、1440×900／375×812／320×568／812×375 阅读和当前册定位、私密解锁／编辑焦点／关闭清理。庭院和室内三种尺寸截图及非空画布、缩放比 0.9／缩小／还原、电视／灯光、双指缩放防误触、减少动态效果和离页释放均通过。
- 正常动效下稳定阅读 1.2 秒渲染调用计数 3058→3058，合书后 3062→3093；这是调度检查，不代表 FPS 或功耗测量。没有重录六机位基线或运行完整 headless Playwright。
- 官网 `/nest` HTML 引用当前入口 `index-DEn9hc0Y.js`；入口、小窝、私密／原创书与其静态依赖共 22 个 JS/CSS 的 SHA-256 与发布产物一致。公开 status/posts 为 200，匿名 journal 为 401 + no-store。线上 `test:pages` 的 8 条页面／404、HEAD、canonical 与安全头通过；当前无 published 文章样本，未把文章正文验证计为已执行。
- Ego 使用官网真实公开 GET 和页内隔离存储，验证桌面／375px／320px 原创封面、目录、翻页、设置、续读（offset 88）、15 册独立图案、末册定位、私密锁定和 Escape、焦点／inert／滚动清理；页面异常、被拦截写入均为 0，未请求私密内容。生产认证后编辑由本地合成验收支撑，未写生产内容。
- 仅发布 Pages（含原有 Functions）；Worker、D1 和迁移未执行。已有无关运维／视觉脚本修改及 `0005_auth_rate_limit.sql` 保留在工作区，未随本次提交。
- 回滚目标为发布前实时核实的 Pages `e067ad71-7697-41db-8bfe-771356f9cc25`（源 `c1373eb`），需要时在 Cloudflare Pages 控制台选择该部署。证据在 `.tmp/bookshelf-release-20261129/`：`check-final.log`、`physical-results.json`、`reader-results.json`、`private-results.json`、`scene-results.json`、`deploy.log`、`deployments-after.json`、`assets-verification.json`、`pages-check.log`、`live-browser-results.json` 及截图。查看副本均经图片压缩和解码校验。

# 2026-11-22 独立书架藏书（发布前历史，已随 11-29 批次上线）

- 15 本实体书分别打开对应内容，三本私密记录保留，新增六本原创故事和六本诗笺，共 36 章／篇。`NestReadingBook` 懒加载原创文字，复用纸页分页／翻页，支持独立书签与跨章翻页；换书释放旧弹窗的焦点、滚动与 inert 锁后再打开新书。
- 本地 `npm run check` 178/178、前后端类型、生产构建、资源与预算通过；最终对比度 CSS 后重新构建和验证资源／预算。Ego 真实画布点击 15/15，桌面及手机阅读／跨章／书签／诗行／私密册回归通过；12 本封面在 320px 无裁切，Axe 选择器及阅读页 0 违规。
- 六机位最终差异 0.00%/0.00%/0.00%/0.41%/0.73%/1.58%；新书架导致旧漫游基线 3.61%，分区分析与目检后只更新 room-walk，再次定尺寸实拍通过，容差不变。证据 `.tmp/bookshelf-reading-20261122/`。未启动完整 headless Playwright。
- 本批次只需在用户授权后发布 Pages，无 Worker／D1 变更，不会写入或替换私人书页。发布后核对实体书和选择器对应、首开封面、目录／翻页与原私密册鉴权；当前线上仍为下方出行功能的 `e067ad71`，本地实现不代表已上线。

# 2026-11-22 出行、年度回忆册和博客订阅上线

- 用户授权“没其他的问题的话，就上线”，发布源为 `c1373ebaadd3fef00c99bc8c4b88e4a59888608e`。本轮发布及验收跨北京时间 2026-11-21/22；下方本地验收与待发布记录保留为历史。
- 迁移前备份 `D:\博客\backups\tangwz\d1-2026-11-21T15-35-30-696.sql`，74,685 字节，SHA-256 `0b5e5e010ca39789509f64cd1b6473deb2f6a00e1b77ff7194f949b0e8185d80`。校验和、内存恢复、完整性、外键和受限 ACL 均通过；在这份生产备份上连续执行两次 `0007` 的恢复演练通过，11 张旧表行数不变。
- 生产已显式应用 `0007_couple_travel.sql`。三张新表和三个显式索引齐全，迁移后各表 0 行，远端外键检查无错误。未执行其他迁移、未向生产写入合成内容。
- Worker 生产版本 `63909e42-a763-4dfd-a88d-113c1a33b310`，2026-11-21 23:48:29（Asia/Shanghai）部署，流量 100%。Pages 生产部署 `e067ad71-7697-41db-8bfe-771356f9cc25`，2026-11-21 23:59 左右完成，分支 main、源 `c1373eb`，生产域 `www.tangwz.cn`。
- 本次发布前重新构建、资源完整性与预算通过；此前最终 `npm run check` 为 168/168。发布后 37 项检查全部通过，包括官网与 API 的 RSS/Atom GET/HEAD/405、私密页面 GET/HEAD 的 noindex/no-store、未登录新接口 401、两条新接口登录后只读 GET 200、旧公开接口和路由。14 个入口、新页面及小窝相关 JS/CSS 的线上 SHA-256 与本地产物一致。
- 线上 `test:pages` 的页面、404、HEAD、canonical 和安全响应头通过；目前 API 无 published 文章，未把无样本文章验证称为已执行。Ego 单页实查情侣空间入口、锁定出行页、手机回忆册、博客订阅入口及两份 XML 解析，错误为空；截图已压缩并目检，空间 9 已关闭。没有生产内容写入，认证写入行为仍由本地隔离 D1 验收支撑。
- 管理 API 与本站网络曾出现超时/重置，恢复后完成发布；最终 Node 验收仅在进程内优先当前 DNS 返回的另一个地址，TLS/域名校验保留，未改系统 DNS、Cloudflare 规则或站点设置。失败记录与最终证据位于 `.tmp/features-release-20261121/`。
- 回滚目标：Worker `29b3cc05-b1ba-44ba-9ba5-dada26f3c799`，Pages `a157c9ce-2c14-457f-ae31-c4916df7e298`。回退应用版本时保留新表和之后用户写入的数据，不 DROP、不以旧备份覆盖生产。

# 2026-11-21 出行、年度回忆册和博客订阅（发布前历史）

- 本地已完成 `/trips` 的行程与旅行足迹、`/memories` 的手动回忆册、`/feed.xml` 与 `/atom.xml`，入口位于情侣空间和博客侧栏。发布源包含 Worker 路由与 Pages Functions，不能仅上传前端。
- `0007_couple_travel.sql` 新增 `couple_trips`、`couple_trip_todos`、`couple_places` 及索引，不修改或删除既有用户内容，依赖先前已有的 `nest_journal` 与 `couple_todos`。普通本地库和独立合成 QA 库均已应用；生产尚未应用。本轮没有生产写入或部署，不能把下方历史发布版本当作本功能上线证据。
- 验收：168/168 Node 测试，前后端类型、构建、资源与预算检查；Ego 单页 + 独立真实本地 D1 完成行程、待办、归档、足迹 CRUD/照片、回忆册选择/导出/打印调用与锁定清理；回忆册四视口复验。真实 Pages 验证 RSS/Atom 的 XML、GET/HEAD/405、私密页面 GET/HEAD 的 noindex/no-store 和原页面/404/文章元数据。证据 `.tmp/features-finish-20261121/`。没有启动完整 headless 套件或实体打印。
- 授权后先按 `docs/OPERATIONS.md` 备份并完成恢复校验，再显式应用 `0007`，核查新增表/索引后发布 Worker，最后发布 Pages；复查生产 feed、私密页响应头与旧公开接口。生产认证内容测试需另行确定范围，默认不向生产写合成数据。
- 回滚以 Worker/Pages 版本回退为主，保留新增表和用户后来写入的数据，不 DROP，也不用旧备份覆盖生产。完整接口与使用边界见 `docs/TRAVEL_AND_YEARBOOK.md`。

# 2026-11-21 小窝书架与统一昼夜上线

- Cloudflare 确认 Pages 于北京时间 02:27:57 发布成功，生产部署 ID 为 `721f2ac0-9bfc-45c6-9b98-ea931731bfe0`，`main` 源提交为 `571ca8988ecdd84a3072e3869bd9068a1b8962a9`。本次发布含三册书架、订阅管家入口、移动工具栏修复，以及按访客本地时间 07:00 和 19:00 切换的全站背景、庭院和床头雪山。
- 发布前 `npm run check` 通过。Ego 单页验证桌面 07:00 和手机 19:00 准时切换，正常动效下背景视频淡入，减少动态效果下静止画布按时刷新。六机位视觉回归通过，更新三张夜间庭院基线，室内三张使用原基线。
- 官网 `/`、`/tangwz`、`/lixq`、`/blog`、`/nest` 均返回 `200` 并引用新入口。入口、小窝、书架三个 JS 文件的线上 SHA-256 与本地 `site-dist` 一致。线上 `npm run test:pages` 的页面、404、HEAD、元数据和响应头通过，公开文章正文待有公开样本时验证。Ego 单页用合成数据在官网确认共同主页订阅管家入口、小窝就绪、锁定书架开合与页面解锁，错误和意外请求均为零。报告见 `.tmp/day-night-20261121/`。
- 线上无凭据访问手账仍为 `401` 和 `Cache-Control: no-store`，旧的 `/api/status`、`/api/posts` 均为 `200`。Worker 与 D1 迁移见下方 2026-11-20 记录，Pages 回退目标为 `328c9e3b-3d2e-4f56-aa78-ea5760e8a467`。
- 遗留验收事项为实体中文输入法手工端到端验证和完整 Playwright 套件。

# 2026-11-21 回忆索引上线

- Cloudflare Pages 生产部署：`a157c9ce-2c14-457f-ae31-c4916df7e298`，分支 `main`，源提交 `c39f7fd1fb7e1f0c8c0790c3488b7ccaf1f13b1e`，生产域 `www.tangwz.cn`；预览域 `a157c9ce.tangwz.pages.dev`。
- 发布前 `npm run check` 退出 0：143/143 Node tests、Worker/Pages 类型、前端类型、生产构建、资源完整性与性能预算全部通过。Ego 单页在合成书页上验证按月合并、三册分页、照片夹原页阅读及锁书清理；桌面 `1440×900`、手机 `375×812`、窄屏 `320×568` 均无横向溢出。
- 发布后 `npm run test:pages` 路由/404/HEAD/元数据/安全头全过；线上 `/`、`/tangwz`、`/lixq`、`/blog`、`/nest` 均为 `200`，入口、小窝、书架 JS/CSS 的 SHA-256 与本地产物一致。Ego 官网回归确认 `/nest` 能加载新书架索引并打开合成照片夹原页，控制台错误及未配置请求均为空。无凭据手账 API 为 `401 + no-store`，`/api/status` 与 `/api/posts` 为 `200`。
- 本轮只发布 Pages 前端，未改 Worker、生产 D1 或用户内容。全量 Playwright 浏览器套件没有运行；用 Ego 做了单页合成数据回归。

# 2026-11-20 小窝书架发布批次（历史）

## 已确认
- 发布前 Ego 定向预检通过：手机文章 SPA/404 恢复、手机小窝就绪/窄屏/非空画布、桌面书架照片 Lightbox 双层锁与后退清理；本地 `npm run check` 140/140 通过。
- D1 迁移前备份：`D:\博客\backups\tangwz\d1-2026-11-20T13-39-33-556.sql`，71,633 字节，SHA-256 `1fc095ccd991b738003504df8d539655679cffd6c958220e2e82def638a416b3`，恢复/完整性/外键/ACL 校验通过。
- 远端显式应用 `worker/migrations/0006_nest_journal.sql`；`nest_journal` 12 列、`idx_nest_journal_book_date` 已复核，当前 0 行。
- Worker 版本：`29b3cc05-b1ba-44ba-9ba5-dada26f3c799`（100%）；未授权 `/api/nest/journal` 为 `401 + no-store`，`/api/posts`、`/api/status` 为 `200`。

## 当日 Pages 状态
- 三次 `wrangler pages deploy site-dist` 均在 Cloudflare API 项目预检 GET `.../pages/projects/tangwz` `fetch failed`，当日线上版本为 `328c9e3b`（源 `99c16db`）。次日上传和验收结果见上方。
- 复验时使用以下 PowerShell 命令检查公开路由与响应头。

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
