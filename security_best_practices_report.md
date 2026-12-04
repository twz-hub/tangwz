# 安全审查报告：Nest 布局改动及关联功能

审查日期：2026-12-04（Asia/Shanghai）。

## 发布状态（2026-12-05）

本报告中的 API 修复已随 Worker `634ff59e` 发布；小窝布局及主页变更发布于 Pages `ef1b2978`。最终 `npm run check` 为 348/348。未执行 D1 迁移或生产数据写入。生产核验另发现 `/api/status` 的首个响应为 30 秒缓存，重复请求可得到 Cloudflare HIT 和 4 小时 `Cache-Control`；前端轮询已设置 `cache: no-store`，缓存规则仍需单独核对，详见 `TODO.md` 和 `DEPLOYMENT_REVIEW.md`。

## 本地修复与复验（2026-12-04）

用户授权“先修复，然后把其他的接口的问题也解决一些”后，完成以下修复，并于 2026-12-05 发布。

| 项目 | 修复 | 验证 |
| --- | --- | --- |
| SEC-001：限频资源消耗 | D1 原子计数达到 30/min（认证）或 10/min（遥测）后不再更新；无 RETURNING 行拒绝；迟到请求不能倒退分钟桶；每个 DB 绑定最多缓存 2048 个当前分钟的已拒绝 IP/类别键 | 80 次串行请求为 30 次行更新、31 次 SQL 查询，50 次 429；并发同样不超过 30 次行更新；窗口恢复、跨 DB/IP 隔离、空返回与容量淘汰通过 |
| SEC-002：嵌套旧 ws | 仅增加 `miniflare.ws: $ws` 覆盖，复用已固定的根 `ws@8.23.0`，实际安装并移除嵌套旧包 | 完整与生产依赖审计均为 0；依赖树有效；npm ci dry-run、隔离 Miniflare HTTP/WebSocket 和实际 Pages Functions 编译通过 |
| API-003：状态缓存可按伪造预览 Origin 无限拆分 | `/api/status` 仅缓存公开数据，缓存键不含 Origin/query；命中后复制响应，逐请求生成 CORS | 修改前 3 个预览 Origin 对应 3 次查询/3 个键；修改后 7 类 Origin/query 共用 1 次查询/1 个键；缓存对象无 ACAO/Vary，返回的 CORS 各自正确 |
| API-004：匿名留言接受跨站简单请求 | `POST /api/guestbook` 在读取请求体前要求 application/json，允许 charset 参数，其他类型返回 415 | 修改前外站 text/plain JSON 可写留言；修改后缺失/简单媒体类型均拒绝，正常匿名 JSON 仍成功 |

API-003 属资源消耗问题，API-004 属低风险的借访客 IP 跨站灌水路径，均不是鉴权绕过或数据泄露。外部客户端仍可调用设计为公开的留言接口，JSON 校验不是机器人防护。

额外新增三份 API 安全回归文件，共 23 项，覆盖 38 条受保护路由的匿名/错误令牌矩阵（76 次拒绝）、作者伪造、跨作者写删、草稿隔离、设置字段/镜像、版本冲突，以及公开/设备接口边界。本轮没有发现需要更改既定共读权限的新漏洞。

最终 `npm run check`：**347/347** 测试通过；API、Functions、前端类型和生产构建通过；54 个资源引用缺失/孤儿均为 0；性能预算通过。另在实际本地 Miniflare/workerd 和独立临时 D1 上验证了 80 次请求计数、留言 415/200、四类 Origin 的状态缓存/CORS，以及三组私密 API 的 401/200 与 no-store。证据：`.tmp/security-api-20261204/results.json`。第一次启动验收脚本时使用了旧版 Miniflare 参数、随后又遇到 D1 exec 不接受多行注释脚本，均已调整验收夹具后通过，不属于应用缺陷。

限制：拒绝缓存只是单个运行实例的优化，缓存未命中仍可能查询 D1；未配置跨实例边缘拦截，也不保证抗住分布式资源消耗。既有开发进程可能仍加载旧 ws，需在下次正常重启后使用新依赖。以上“未部署／未运行浏览器回归”仅指 2026-12-04 的本地复验阶段；生产发布及核验状态见本报告开头。明文草稿、长期口令与脚本 CSP 继续作为下方已知边界保留，本次没有重做会话架构或更改用户草稿。

## 初次审查记录（修复前）

下列发现、版本、代码行号和 87 项测试结果保留为首次审查证据；当前修复状态以上方复验为准。

## 结论

本次未确认 `/nest` 布局修改新增鉴权绕过、越权操作、XSS 或未认证私密内容泄露。实际差异集中在按钮位置、条件显示、响应式样式及 Three.js 背景，不涉及 API、口令或授权判断。

关联审查确认两项既有问题：限频拒绝后仍持续更新 D1 计数；开发依赖链仍包含有已知拒绝服务漏洞的旧版 `ws`。另有浏览器明文草稿、长期口令和 CSP 阻断能力方面的已知加固空间。它们均不是这次布局调整引入的问题。

这是本地源码、锁文件、现有构建产物和合成测试的审查结论，不是对当前生产环境的渗透测试或安全保证。没有验证远端 WAF、账户配额、在线部署内容或攻击效果。

## 范围与证据

- 目标仓库：`D:\博客\zcode`；`D:\博客\codex` 是另一个非 Git 工作目录。
- 基准 HEAD：`39d50c578dc41db15f3a5efd90e20af1b2444e2b`。
- 关联聊天：`codex://threads/01a23fdc-4c9f-7bc2-89d7-1113df9de124`，标题“修复界面布局问题”。从本地聊天记录确认其目标文件为 `src/views/NestView.vue` 和 `src/nest/scene.ts`，再核对当前 Git 差异。
- 扩展范围：手账和旅行 API、身份与作者权限、请求限额、图片校验、草稿与锁定、HTML 渲染/导出、遥测、Pages 安全头、依赖与公开构建产物的有限模式检查。
- 没有读取真实口令文件，没有运行生产写入、迁移、部署或破坏性/OOM 验证；应用源码和依赖保持原状。

## 已确认问题

### SEC-001：超限请求仍可持续触发 D1 行更新

- 严重性：Medium；资源消耗风险，生产影响取决于流量、配额和边缘防护。
- 分类：CWE-400，认证前资源消耗。
- 位置：`worker/src/index.ts:368-379`（`rateLimited`）；`:468-490`（认证和遥测的调用点）。
- 本次布局是否引入：否。

证据：

```sql
INSERT INTO rate_limit (key, bucket, count) VALUES (?1, ?2, 1)
ON CONFLICT(key) DO UPDATE SET
  count = CASE WHEN bucket = ?2 THEN count + 1 ELSE 1 END,
  bucket = ?2
RETURNING count
```

代码在数据库更新完成后才比较 `count <= cap`。任何 `/api/` 路径只要带 `Authorization` 请求头，就会先经过这个计数；不要求路径有效或口令有效。遥测 POST 同样在判断拒绝前更新计数。

本地复现：把当前 Worker 导入内存 SQLite 夹具，同一合成 IP 在同一时间桶向 `/api/does-not-exist` 发出 80 次带无效 Bearer 的请求。观测为 30 次 404、50 次 429，同时产生 80 次限频 SQL 写操作，数据库计数为 80。只访问本地合成数据。

影响：限频确实限制后续业务/认证处理次数，但收到 429 的请求仍能消耗数据库更新资源。持续无效请求可继续占用 D1 处理和写额度；是否足以造成线上故障或费用变化，本次未实测。

最小修复方向：

1. 让同一时间桶计数到达上限后不再更新该行，并把“未返回计数行”的情况明确按拒绝处理，避免使用当前 `?? 0` 默认值造成放行。
2. 在数据库之前增加经过验证的边缘限频/已封锁请求拦截。只让 SQL 饱和仍存在查询开销，不能声称完全消除资源消耗。
3. 保留原子计数与并发安全；不要退回仅 isolate 内存计数，也不要直接依赖项目已记录为未有效计数的原生 binding。

临时缓解：针对持续异常来源在边缘拦截，并观察 D1 请求/行写入指标。此建议不代表本次已修改 Cloudflare 配置。

不确定性：Cloudflare 当前 WAF、账户计划与 D1 实际计量未核验；本地 SQL 写次数不等于已取得线上计费数据。此项不构成已证实的认证绕过或线上 DoS。

### SEC-002：Miniflare 嵌套 `ws@8.21.0` 命中已知拒绝服务漏洞

- 严重性：上游 High；本项目按条件性开发环境风险跟踪，尚未证明线上可达。
- 规则：VUE-SUPPLY-001 / JS-SUPPLY-001。
- 位置：`package-lock.json:2333-2355`；`package.json:54-55`。
- 公告：GHSA-37g9-w4hg-h9qr / CVE-2026-140009。
- 本次布局是否引入：否。

证据：

```text
miniflare@5.20261023.1-beta (devDependency)
  -> node_modules/miniflare/node_modules/ws@8.21.0
```

根目录虽然另有 `ws@8.23.0`，但不会自动替换 Miniflare 精确依赖的嵌套版本。

本次 `npm audit --json` 返回 3 项 High，分别显示为 `ws`、`miniflare` 和 `wrangler`，实为同一个漏洞沿依赖链传播，不能计为三个独立漏洞。`npm audit --omit=dev --json` 返回 0 个已知漏洞；这只反映该次依赖公告匹配结果。

已核对维护者公告：`ws` 8.x 的受影响区间为 `>=8.0.0 <8.23.0`，8.23.0 修复。恶意 WebSocket 对端发送 Ping 并停止读取响应，可使自动 Pong 排队积压直至进程内存耗尽。

利用前提：攻击者能连接使用受影响库的开发/调试 WebSocket。Miniflare 工具代码存在 WebSocketServer，但应用 Worker 源码未见 WebSocket 业务路由；该嵌套包标为开发依赖。Vite 配置仅监听 `127.0.0.1`，也不能由此推断所有 Miniflare 调试端口或浏览器到回环地址的攻击路径都已被隔离。未启动调试服务测量暴露面，也未执行 OOM PoC。

最小修复方向：升级兼容的 Wrangler/Miniflare 并更新锁文件，确认嵌套 `ws >=8.23.0`；若采用仅针对 Miniflare 的依赖覆盖，需验证本地 Worker、Pages 和调试兼容性。不要直接执行大范围 `npm audit fix --force`。

临时缓解：开发/调试服务保持回环监听，不向公网、局域网或隧道暴露相关端口。

上游来源：`https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr`（本次已读取维护者原始公告）。

## 已知风险与加固项

以下是项目已有、部分已明确文档化的设计边界，单独列出，不计作本次发现的远程可利用漏洞。

### OBS-001：草稿为本机明文，锁定不会删除

- 级别：Low / 本机隐私边界；JS-STORAGE-001。
- 位置：`src/components/NestJournal.vue:151-168`、`:630-649`。
- 证据：`persistDraft` 把正文和照片等表单数据 JSON 写入 localStorage；`lock` 清理口令与内存数据，有意保留未保存草稿。
- 风险：共用同一浏览器配置文件、具备相应权限的扩展或未来同源 XSS 可能读取草稿。书架锁定不能被理解为本机加密或草稿擦除。
- 建议：继续明确提示持久化边界；可增加“清除本机私密草稿”或不持久化选项。需要加密时另行设计密钥管理，不能只把密钥与密文一起存入 localStorage。

### OBS-002：长期情侣口令可被同源 JavaScript 读取

- 级别：Low / 防御加固；VUE-AUTH-001 / JS-STORAGE-001。
- 位置：`src/components/NestJournal.vue:242-247`。
- 证据：成功解锁后把口令保存在 `tangwz:couple-token`；没有在此处换取短期会话。
- 风险：一旦同源脚本被攻陷，可取走长期凭据。项目使用短数值口令且主要依赖按 IP 限频，这也是已有的安全权衡，并非本次布局变化。
- 建议：长期可改为服务端短期会话、过期/撤销机制及必要的 CSRF 防护。只有迁移到 cookie 认证时才需要相应重评 CSRF；不能把当前 Authorization 认证直接误报为缺少 CSRF token。
- 边界：本次未确认可利用的 XSS、口令泄露或暴力破解成功。

### OBS-003：脚本 CSP 仍仅报告，不阻断

- 级别：Low / 防御加固；JS-CSP-001 / VUE-HEADERS-001。
- 位置：`functions/_middleware.ts:58-60`，`public/_headers:6`。
- 证据：enforced CSP 只有 `base-uri`、`object-src`、`frame-ancestors`；`script-src` 出现在 Report-Only 中。
- 风险：现有脚本策略不能作为会阻止脚本注入的证据；不意味着已经存在 XSS。
- 建议：先核对实际资源与报告，再单独规划脚本策略的强制执行。项目要求保持现有 enforced policy，本次未调整它，也未更改 Cloudflare 安全设置。

## 已核查的保护与排除项

- 手账在路由和数据访问之前验证身份；修改/删除有作者和版本 SQL 条件。旅行同样有服务端权限控制。情侣两人共读是明确产品要求。
- 手账响应与请求使用 no-store；口令通过 Authorization 传递，私密请求省略凭据型 cookie 和 referrer。
- 私密手账标题、正文、照片注释走 Vue 插值或 textContent；未找到它们进入 `v-html`/`innerHTML` 的路径。
- 博客 Markdown 禁用 raw HTML；复制按钮的 innerHTML 来自静态 SVG 常量。合成解析样例未产生可执行 javascript 链接。
- 手账/旧 JSON 请求有实际流字节上限；图片限制位图格式并检查签名。图片上传先鉴权。本次未发现上传脚本执行路径。
- 回忆册导出转义文本、限制内嵌位图，并在导出文档中禁止脚本和外网；打印 iframe 不允许脚本。
- 锁定会作废在途请求并清除私密内存；草稿按作者隔离。未发现旧身份回包恢复其他身份数据的路径。
- 私密手账 API 和私密界面被遥测排除；事件字段采用白名单，不上传正文、完整 URL 或口令。
- Pages 代理目标固定，不转发用户凭据；未发现开放代理或可控目标 SSRF。
- 对当前 `site-dist` 的有限模式检查未发现口令文件、私钥、数据库、SQL、源码 map 或服务器令牌变量名；这不是完整历史秘密扫描，也不代表证明不存在任何秘密。

## 本次验证

主审查批次运行以下 10 个文件，共 87 项测试通过，退出码为 0：

```text
node --test --test-reporter=dot tests/worker-api.test.mjs tests/nest-journal-api.test.mjs tests/nest-journal-index.test.mjs tests/nest-view-input.test.mjs tests/nest-reading-render.test.mjs tests/nest-reading-overlays.test.mjs tests/couple-travel-api.test.mjs tests/pages-policy.test.mjs tests/yearbook.test.mjs tests/yearbook-ui-state.test.mjs
```

其他核对包括当前工作区差异、独立内存 SQLite 资源消耗复现、npm 依赖审计、维护者公告与合成 Markdown 样例。并行审查中的重叠测试不重复累加为新的覆盖项。

没有修改应用源码、依赖、数据库或线上配置。本次没有运行构建、完整浏览器套件、实体设备测试、生产压力测试或远端版本核验；不能把历史布局截图/发布记录当成本次安全验收。
