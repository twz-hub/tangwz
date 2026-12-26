# AGENTS.md

写给后续会话的项目上下文。

**线上状态（2026-12-12 只读核实）**：Pages 当前生产为 `70e61fc7-8357-45cf-b2ee-75f06a4a5756`（北京时间 12 月 8 日 21:25:28，`main`，源标记 `73d7501`、`commitDirty=true`）；Worker 为 `634ff59e-3c5a-446f-835b-c5215167fbb0`，100% 流量。GitHub 私有仓库 main 已是 `c89c953`，Pages 无 GitHub 自动部署关联，不能把上传当上线。正式域与固定生产部署的 50 个 JS/CSS 哈希一致，不代表与源码或历史封存构建一致。HTTP 193 条断言通过、6 条失败对应 Worker sitemap HEAD 404 与 `/api/status` 部分响应四小时缓存；裸域跳转已正确。Ego 单页验 15 类路由、桌面／窄屏与小窝横屏、阅读／电台／图鉴／动效清理，未见页面异常或 Axe 违规；手机回忆册有 Report-Only CSP 事件。GitHub 浏览器 CI 为 70 通过／26 失败，未修复或重跑。本轮没有部署、迁移、生产内容写入或 Cloudflare 配置修改，证据 `output/production-verification-20261212/`，范围见 [`docs/PRODUCTION_VERIFICATION_2026-12-12.md`](docs/PRODUCTION_VERIFICATION_2026-12-12.md)。错误表名的未跟踪 `worker/migrations/0005_auth_rate_limit.sql` 不得执行；旧发布／备份记录保留在 `DEPLOYMENT_REVIEW.md`。

**本地优化批次（2026-12-07 至 08，未发布）**：行程列表关联待办改为批量查询、Sitemap 代理在响应体中断/超限时可重试（完整读取上限 1 MB）、Nest 猫毛构建减少分配，并为 12 个懒加载路由增加 JS/CSS gzip 依赖闭包预算。新插入的 Markdown 图片保存实际编码尺寸并预留版面；旧图片和远程内容不重写。Ego 测得带尺寸新图加载后标题位移 0px，未带尺寸的旧图仍可能移动（合成案例 322.67px）。Ego 锁定/解锁无障碍与 320px 窄屏结果、完整范围见 `TODO.md` 和 `.tmp/ego-deep-optimization-20261207/round-10-results.json`。最终 `npm run check` 375/375、Worker/Functions/前端类型、构建、55 项资源完整性和性能预算均通过；另有单项慢图浏览器回归通过，完整 Playwright 套件未运行。本批仅改本地源文件：未提交、部署、执行 D1 迁移/写入或修改 Cloudflare 规则；未跟踪的 `worker/migrations/0005_auth_rate_limit.sql` 保持原样且不得执行。

**上传前验证（2026-12-11）**：当前工作区完整 `npm run check` 385/385；API/Functions 与前端类型、生产构建、57 项资源引用和性能预算均通过。Ego 桌面及 390×844 手机视口检查 `/nest`，三维场景与控件可见、截图画布像素非空；截图保存在忽略目录 `output/playwright/`。这是本地验证，不代表生产部署或线上验收。

**GitHub 源码同步准备（2026-12-12）**：用户授权先检查再上传，本次提交收录下面两轮修复、回归测试及文档。上传前重新运行完整 `npm run check` 402/402、API/Functions/前端类型、生产构建、57 项资源与性能预算，均通过；回忆册浏览器 spec 独立类型检查通过，`npm audit` 为 0 已知漏洞。GitHub API 已确认目标 `twz-hub/tangwz` 为私有、默认分支 `main` 且有推送权限。已移除 `TODO.md` 中与本地配置一致的两处口令字面值；历史提交仍含明文，未改写历史、轮换生产口令或验证其线上有效性，仓库须保持私有。58 张既存未跟踪截图和错误迁移草稿继续留在本地。证据位于 `output/github-upload-20261212/`；源码上传与生产发布分别核实，本次未部署或操作生产数据、Cloudflare 配置。

**本地问题修复（2026-12-12）**：日期控件用 Vue `useId` 保证同页实例 ID 独立，仍保留显式 `id`；删除带未保存旅行归档的行程前确认放弃，取消或失败保留草稿，仅成功删除后清空再选下一行程；Nest 在减少动态效果下同步从室内跳到庭院后立即执行原户外动作，正常动画仍等落地且只执行一次；Worker `/sitemap.xml` 同时支持 GET/HEAD，共享完整 GET 缓存、HEAD 返回空正文，修复 Pages 转发 HEAD 时的 502。新增 8 项回归，验证记录见 `TODO.md`、`output/review-20261212/`。本地验收后纳入上方 GitHub 同步范围，尚未部署，生产 D1 与 Cloudflare 配置未改。

**第二轮问题修复（2026-12-12，本地）**：旅行准备事项并发重复导入命中已关联分支时重新读取行程，避免返回新 `todo_id` 与旧版本号；书页实测放不下元信息或一个标题／正文／照片说明字时显示空间不足，尺寸恢复后继续排版且保留阅读锚点，不再强塞字符裁切；年度回忆册预览与离线稿调深日期、署名和数量小字。新增 9 项 Node 回归，完整 `npm run check` 402/402、类型／构建／57 项资源与性能预算通过；Ego 三尺寸回忆册、阅读器测量失败恢复、阅读停帧与恢复、翻页及场景控制／释放通过，详细边界和证据见 `TODO.md`、`output/review-round2-20261212/`。本地验收后纳入上方 GitHub 同步范围，尚未部署，未操作生产数据库或 Cloudflare 配置。

**漏扫前恢复点（2026-12-05）**：用户要求记录现在线上状态，随后自行漏扫，之后可能要求恢复。备份位于 `D:\博客\backups\tangwz\pre-scan-20261205-045103`，入口为 `CHECKPOINT.md`；当前聊天工作区另有 `D:\博客\codex\ONLINE_STATE_2026-12-05.md`。Pages `f3dc2c05`、Worker `634ff59e` 已远端核对，D1 于北京时间 04:52 导出并恢复校验。已保存 Git bundle、前端产物、生产 Worker 代码、运行配置及页面/HTTP 基线；根目录 `verify.mjs` 可离线复验封存文件。DNS/WAF/缓存等 zone 配置读取返回 403，未备份，线上 secret 仅留名称。恢复时先备份扫描后的现状，按受影响范围恢复并保留正常新增数据；本次没有部署、迁移或生产恢复。

**漏扫报告整改（2026-12-05，Pages 已发布）**：Vite manifest 外露修复已随 `66e5a76` 进入 Pages 部署；构建后清单留在 `output/build/manifest.json`，部署目录拒绝内部元数据/source map，Pages 对清单/map 返回 404/no-store。随后 Pages `7354f400` 还发布了工作区的个人主页返回、邮箱入口和情侣空间标题布局修复。用户另授权清理漏扫产物：已在两库备份及演练后删除博客 guestbook ID 3–17 共 15 条，保留原留言；订阅站两条确证测试账号及两条关联申请亦已清理，未恢复整库。根记录 `D:\博客\codex\REMEDIATION_2026-12-05.md`，清理证据与备份 `D:\博客\backups\scan-remediation-20261205-1600`。含 NUL/非法字节的测试留言补存了 hex 原始值，清理后常规备份恢复校验再次通过。未跟踪错误迁移仍不得执行。

## 第六十五块 Nest（2026-12-14，本地验证中）

成长三阶段以原主体加门廊/毛线轨迹/休息角双层单色插画，卡片层次和状态标签不改变 canonical 阶段。秋叶在原 64 顶点里分深度差速、8 字 flutter、翻滚与短轴收缩，云和粒子共享绝对 gust；回卷边缘缩小，手动雨雪优先、2 绘制对象/768 字节上传及静态/reduced-motion 不变。布局并排图只遍历当前/候选 canonical plan 的已摆放集合，图上没有操作，不补画未解锁或收起项，仍需原二次可信采用。最终聚焦120/120、相邻127/127、强化布局30/30通过；完整 `npm run check` 退出0：Node1159/1159，无失败/取消/跳过/todo；Worker/Functions/Vue类型、构建、92项资源/50文件缺失孤儿0、12路由与原预算全过。预算 `output/nest-sixtyfifth-performance/performance-budget-final.json`：首包 gzip JS/CSS 67,226/9,032 B、Nest/Three chunk53,870/159,441 B、Nest静态闭包284,182/17,291 B，现有预算未放宽。严格两个实现子代理，无额外或嵌套代理；Ego不可用，视觉/设备待验，未生产操作。详见 `TODO.md`、`output/nest-sixtyfifth-performance/`。

## 第六十四块 Nest（2026-12-14，本地验证中）

互动卡的三种一次性 SVG 动效仅表示选卡；独立请求箭头只表示可信请求发出，不由旧回执触发、更不记录完成。反馈随选择/隐藏/停用/会话或场景变化清理，reduced-motion 静态，无计时器。节日三花枝/六角切面仍每主题单合批单材质、原占位/默认隐藏和资源释放不变。成就双环缎带勋章只读原 v1 条件，实线已获/虚线自选建议不产生奖励。三线合并169/169；完整 `npm run check` 1154/1154及类型/构建/资源/预算通过。仅两个实现代理，无额外代理；Ego不可用，视觉/设备待验，见 `TODO.md`、`output/nest-sixtyfourth-performance/`。独立重复构建后台任务曾达到时限停止，不作为成功；完整统一检查正常退出0。

## 第六十一块 Nest（2026-12-14）

猫的确定性绝对采样在摸猫时加入停留蹭头和错相位肢体跟随，眨眼改为快闭、短停、慢开；无新增状态或持续运动。互动选择器按访客偏好筛选安静/玩耍并循环给出本地建议，建议不发请求、不记进度。Vite 精确 alias `three` 到 `three/src/Three.js`，addons 仍由同版本共享类图；几何回归验证实例归属。基线重建下 Nest 静态闭包 gzip JS/CSS 减少 47,533 B，现有预算未放宽；全 manifest 总量不是下降。回归 69/69、完整检查 Node 1134/1134 通过。真实浏览器动效、GPU 与实体设备待验，见 `TODO.md` 和 `output/nest-sixtyfirst-performance/`。

## 第六十三块 Nest（2026-12-14，本地工程验收通过）

成长阶段新增三幅单色 SVG 及完成/下一/后续视觉层次；天气复用原 64 顶点做远近斜雨与阵风、错相位雪花转动，手动雨雪不被秋叶遮盖；布局候选由原白名单坐标生成左墙缩略图，显示摆放与未摆放位置，仍需可信预演与二次采用。合并聚焦 115/115；独立 Node 全套 1146/1146 后串行类型、构建、92 项资源/50 文件与现有预算均退出 0。首轮统一检查被主动中止、38 文件取消，不计通过，最终为等同阶段分段验证。Ego 不可用，场景与窄屏/横屏视觉及设备待验。两个实现代理，另误启动一个只读协调代理后立即停止、不采用结果（超出最多 2 的限制，已披露）。未部署或操作生产。证据及预算边界见 `TODO.md`、`output/nest-sixtythird-performance/`。

## 第六十二块 Nest（2026-12-14）

节日场景春季主题用六瓣花枝、冬季用六向分枝雪花；保持每主题单合批、无贴图/灯/拾取、默认隐藏和已有资源释放。成就建议可按所需剩余条件排序，同数保持图鉴序，六种徽章图案在已获与建议视图保持一致且可见。Pacifico 保留 OFL WOFF2 和首屏预载，移除未使用的 WOFF fallback；精确 `45d671b` 基线和当前 manifest gzip 总量 668,041→641,267 B（减 26,774 B），其中 WOFF 原始资源 27,100 B。首包 JS/CSS gzip 约少 14 B，而非访客普遍实际少 26 KB；现代支持 WOFF2 浏览器原先也只加载 WOFF2。旧环境回退系统 cursive。最终 `npm run check` 1139/1139 通过；首次全量轮取消 6 个文件并超时，单独重跑与随后最终统一轮均成功。见 `TODO.md` 和 `output/nest-sixtysecond-performance/`。

## 第六十块 Nest（2026-12-13）

互动选择按钮通过 `aria-describedby` 引用本卡的目录介绍。节日目录对照列表依次引用展开行为和类别计数说明。成就建议的尚需条件引用徽章标题和 `remainingSummary`，探索可选物件数与仍需完成的种数分开。聚焦 110/110、完整检查 1127/1127 通过。折叠目录内说明的实际读屏效果待验，见 `TODO.md` 和 `output/nest-sixtieth-performance/`。

## 第五十九块 Nest（2026-12-13）

成长待补清单以当前下一阶段命名，全部体验后移除。天气目录按插画名区分待满足条件和影响范围。墙饰影响列表以预演布局命名，通过 `aria-describedby` 引用同实例的移动件数摘要，预演失效时同步移除。回归覆盖零移动和实际移动。聚焦 118/118，完整检查 1127/1127 通过，见 `TODO.md` 和 `output/nest-fiftyninth-performance/`。

## 第五十八块 Nest（2026-12-13）

互动步骤和节日目录条件列表通过 `aria-labelledby` 引用各自的动态摘要。成就完整条件列表保留徽章标题作为名称，用 `aria-describedby` 引用本项达成规则。回归核对目标唯一性和归属，覆盖输入法状态、主题禁用与恢复、已获得和待完成视图。聚焦 110/110，完整检查 1127/1127 通过，证据见 `TODO.md` 和 `output/nest-fiftyeighth-performance/`。

## 第五十七块 Nest（2026-12-13）

成长阶段折叠条目用当前阶段摘要命名。天气应用条件和影响清单各关联自己的小标题。装饰目录、逐件影响与采用条件各关联对应的动态摘要。回归检查引用目标唯一且属于当前阶段或候选。组件 script/CSS、业务模型、可信操作及完成守卫保持不变。重跑聚焦 118/118，完整 `npm run check` 1127/1127 通过。验收范围与重跑日志见 `TODO.md` 和 `output/nest-fiftyseventh-performance/`。

## 第五十六块 Nest（2026-12-13）

只读互动目录关联原请求/回执边界；主题应用条件列表以当前显示主题命名并关联确认摘要；成就条件明细关联本项唯一标题，尚需条件保留原名称并补充归属。保持 script/CSS、规范模型、可信操作及完成规则不变。聚焦 110/110，完整 `npm run check` 1127/1127 通过；实测预算与 DOM/Node 验收边界见 `TODO.md`、`output/nest-fiftysixth-performance/`。

## 第五十五块 Nest（2026-12-13）

成长阶段条件列表关联本阶段当前满足/待补摘要；天气目录计数用 polite/atomic status；装饰布局按钮组关联仅预演与另需可信采用的说明。全量回归 1127/1127、聚焦 118/118 通过；预算与边界见 `TODO.md`、`output/nest-fiftyfifth-performance/`。模板-only 修改保持三组件 script/CSS 不变。

## 第五十四块 Nest（2026-12-13）

互动选择列表关联当前请求边界说明；节日主题选择关联手动离线与预览/独立确认说明；成就两级筛选组关联动态只读边界。回归须检查动态说明 ID 唯一、各状态关联有效，且不改变可信请求/应用或进度。完整 `npm run check` 1127/1127、聚焦 110/110 通过；预算、警告和 DOM/Node 验收边界见 `TODO.md` 与 `output/nest-fiftyfourth-performance/`。从第五十三块归档 JSON 核实静态闭包应为 325,716/19,820 B，已在文档更正此前误抄的 325,643 B。

## 第五十三块 Nest（2026-12-13）

体验列表的名称复用本次体验标题与去重计数；天气选择组关联文字预演和独立确认边界；布局采用条件列表以当前预演布局命名，清理时同步移除。保持原模型、父级 setter、可信操作与真实完成规则，script/CSS 不改。聚焦 118/118；完整 `npm run check` 退出 0，Node 1124/1124；最终串行 Nest 静态闭包 gzip JS/CSS 325,716/19,820 B（第五十四块按原归档更正误抄值）。DOM/Node 不代表真实辅助技术验收。证据见 `TODO.md` 和 `output/nest-fiftythird-performance/`。

## 第五十二块 Nest（2026-12-13）

互动入口和目录说明使用与实际按钮一致的“请求”动作，不将请求表述为开始或完成；节日应用按钮关联同实例的当前确认摘要；成就空态与非空列表都关联本分类实际显示数。保持原模型、可信操作与真实完成规则。完整 `npm run check` 退出 0，Node 1123/1123；最终串行重跑 Nest 静态闭包 gzip JS/CSS 325,643/19,820 B。DOM/Node 断言不代表真实辅助技术验收。证据见 `TODO.md` 和 `output/nest-fiftysecond-performance/`。

## 第五十一块 Nest（2026-12-13）

成长暂停提示仅保留在陪伴状态 live region，避免同一句重复播报；天气确认按钮与当前有效预演条件通过动态唯一 `aria-describedby` 关联；装饰采用按钮只关联当前有效预演说明，清理预演后关联消失。原规范模型、父级 setter、可信操作和真实完成规则不变。完整 `npm run check` 退出 0，Node 1123/1123；静态 Nest gzip JS/CSS 325,638/19,823 B，DOM/Node 回归不代表真实屏幕阅读器验收。完整证据见 `TODO.md` 和 `output/nest-fiftyfirst-performance/`。

## 第五十块 Nest（2026-12-13）

互动取消选择控件显示对应互动名，请求摘要与实际请求按钮统一动作措辞；节日取消预览显示当前候选主题且清理后消失；成就实际列表通过唯一 ID 关联现有分类和数量摘要。请求/应用仍走原可信操作，成就只读模型不变。DOM 回归不代表真实屏幕阅读器验收；工程验证及失败重跑证据见 `TODO.md` 与外部 STATUS。

## 第四十九块 Nest（2026-12-13）

成长阶段原生列表用 `aria-label` 描述本次阶段，并通过 `aria-describedby` 指向唯一阶段概览，不更改 canonical 阶段内容。插画和布局取消按钮从当前有效预演直接显示目标名称；预演清除后不留旧目标。DOM/Node 断言不代表屏幕阅读器或浏览器实测。见 `TODO.md` 与外部 STATUS。

## 第四十八块 Nest（2026-12-13）

互动选卡说明变化可用 polite/atomic status 汇报；节日当前/预览短标签独立播报，避免 live region 包含冗长主题描述；徽章总数用完整 polite/atomic status。DOM 属性和值回归不代表真实屏幕阅读器验收。验收证据见 `TODO.md` 与外部 STATUS。

## 第四十七块 Nest（2026-12-13）

成长的暂停状态与已体验信息在同一 polite/atomic 陪伴状态中展示；当前天气插画的状态只跟随父级已应用值，不把预演或请求播报为应用。墙饰按钮的可见标签需包含物件名，无障碍名称完整保留该标签，原解锁和可信操作不变。DOM 回归检查状态属性与更新文本，不代表真实屏幕阅读器播报已验。验收记录见 `TODO.md`，交付核验见外部 STATUS。

## 第四十六块 Nest（2026-12-13）

互动的动作按钮必须表明只发起请求，避免把请求描述成场景接受或完成；节日确认按钮应写明具体候选主题；成就视图按钮的数量范围要在可见文本中标明，并与实际筛选一致。验收记录见 `TODO.md`，交付核验见外部 STATUS。

## 第四十五块 Nest（2026-12-13）

成长阶段的名称、体验状态和条件数放在同一个原生 `summary` 中，避免只读折叠标题时无法区分阶段。天气的确认提示和按钮共用 `applyLabel`。墙饰采用按钮根据预演布局与当前布局的身份显示目标，不能用墙饰移动数判断是否需要切换。验收记录见 `TODO.md`，交付核验见外部 STATUS。

## 第四十四块 Nest（2026-12-13，本地工程验收完成，交付核验见外部 STATUS）

互动卡的已选文字与 `aria-pressed` 只反映当前面板选择，父级场景回执不替代请求或完成；节日按钮从父级 `selected` 区分“当前”和临时“预览中”，成就视图按钮从 `visitorAchievementCategorySummary` 显示全部分类数量。可信点击、隐藏/IME 清理、session/generation/revision、六选四探索、真实完成规则、CSS、规范模型、父级 setter、进度、存储、网络、场景资源和路由均不变。聚焦与相邻回归 164/164；完整 `npm run check` 退出 0，Node 1121/1121、资源 92/49/缺失与孤儿 0、12 路由及预算通过，证据 `output/nest-fortyfourth-performance/`。本块未使用子代理；Ego 不可用，浏览器/设备待验，未部署或操作生产。其他工作树的检查按 cwd 区分，未停止或干预。

## 第四十三块 Nest（2026-12-13，本地工程验收完成，交付核验见外部 STATUS）

陪伴状态的已体验名称与计数复用 `catGrowthVisitSummary` 去重条件，不按互动途径累计，也不以阶段解锁数代替。天气按钮“当前”只由父级 `selected` 决定，“预演中”不冒充已应用；布局按钮影响从 `decorationLayoutCatalog` 派生，零移动不等于采用。CSS、规范模型、父级 setter、可信确认与真实完成规则不变；聚焦与相邻回归 212/212。完整检查首轮退出 143 不计通过，重跑退出 0，Node 1118/1118、资源 92/49/缺失与孤儿 0、12 路由及性能预算通过，证据 `output/nest-fortythird-performance/`。本块未用子代理；Ego 不可用，浏览器/设备待验，未部署或操作生产。并发排查曾误停止 `tangwz-c` 测试 PID 169601；后续只凭进程名不能判断归属，须核对 cwd、命令、父进程及日志 fd，其他工作树进程不应擅自停止。

## 第四十二块 Nest（2026-12-13，本地工程验收完成，交付核验见外部 STATUS）

互动目录的可请求数和阻塞原因必须从三张固定卡片各自的 `getCatInteractionRequestGuide` 汇总，去重后展示；固定场景回执仍是独立信息，不证明下一次请求完成。节日应用清单的原生 `summary` 可说明停用、输入法组合和页面隐藏导致的不可确认状态；隐藏时清理预览，恢复不重放，可信应用操作继续直接检查 `document.hidden`。成就分类按钮复用同一批 `visitorAchievementCategorySummary`：已获得视图显示已获得/总数，建议视图显示 pending 数，并在可见文本和 `aria-label` 中带计数。互动和节日 CSS 未改，成就新增一条计数样式；规范模型、父级 setter、可信操作、真实完成规则、进度、存储、网络、场景资源和路由均不变。三线及相邻回归 204/204，完整检查 Node 1116/1116、资源 92/49、缺失/孤儿 0、预算全通过；本块未使用子代理，Ego 不可用，浏览器/设备待验，未部署或操作生产。

## 第四十一块 Nest（2026-12-13，本地工程验收通过）

折叠标题直接读取对应面板的状态。成长只列 `catGrowthNextStageGuide` 返回的 `missingConditions`，避免提示访客重复已体验的项目。天气目录的资格计数和禁用原因共用同一份面板条件，实际确认仍要在点击时重新检查。布局概览只在目录的原生 `summary` 显示一次，展开目录不触发预演。验证记录见 `TODO.md`，交付核验见外部 STATUS。

## 第四十块 Nest（2026-12-13，本地工程验收完成，交付核验见外部 STATUS）

互动目录收起时的可请求数直接复用 `getCatInteractionRequestGuide(...).canRequest`，固定场景回执独立显示且不证明本次请求完成；节日目录从 `roomFestivalCatalogComparison` 取当前之外的主题标签，目录仍只读；成就可见列表计数带分类名并保持与真实筛选列表一致。三线及相邻回归132/132，最终文档树完整 `npm run check` 退出0（Node1112/1112、Worker/Functions/Vue类型、构建、92项资源/49文件、12条路由及首包预算通过），最终预算JSON为 `2026-12-13T06:33:06.747Z`，Nest闭包gzip JS/CSS为324,956/19,786 B（限额375,000/20,000 B）。本块协调者直接实现、未启动代理；Ego不可用，浏览器/设备待验，未部署或操作生产。

## 第三十九块 Nest（2026-12-13，本地工程验收完成，交付核验见外部 STATUS）

成长阶段数只统计 `milestones` 中的 `unlocked`，与去重体验数分开。例如先喂食和玩耍但还未摸猫时，已体验两项，阶段仍为零。天气先按 `changed` 排除当前模式，再按 `panelEligible` 统计可预演项。墙饰按 `!current` 选候选，用 `commitId` 判断清单条件，不能用墙饰移动数推断。三处概览只读，CSS、规范模型、父级操作和原预算保持不变。恢复后聚焦 161/161，完整 `npm run check` 通过，Node 1112/1112，证据见 `output/nest-thirtyninth-performance/`。本块共 2 个实现代理。Ego 不可用，浏览器和设备待验，未部署。

## 第三十八块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

互动十七期在既有目录内复用canonical canRequest显示可请求种类数及固定场景回执，不表示本次请求完成；节日十五期在原应用清单summary显示canonical收起/展示/保持类别数，不当成Mesh或物件数；成就十五期复用原过滤结果显示实际可见列表数量。成就21/21、节日/成就合并67/67及父级相邻28/28通过；最终三线与相邻合并132/132、0失败/取消/跳过，日志 `output/nest-thirtyeighth-performance/focused-final.log`。唯一一轮主工作树 `npm run check` 退出0：Node1110/1110、0失败/取消/跳过，Worker/Functions与Vue类型、生产构建、92项资源完整性（49文件，缺失/孤儿0）及既有性能预算通过，仅本机 `%VITE_API_BASE%` 未设置提示；日志 `output/nest-thirtyeighth-performance/check-final.log`。Nest闭包gzip JS/CSS324,581/19,788 B，预算375,000/20,000 B；本地gzip非线上/GPU/FPS，未重建精确parent产物不作差值归因。严格2个实现子代理（互动、节日），成就协调者直接完成，无嵌套或额外审查。CSS、规范模型、父级setter/真实完成规则及预算不改，无新进度/schema/存储/网络/scene资源/路由。Ego不可用，浏览器/设备待验，未部署或操作生产，保护TODO等红线保持。

## 第三十七块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

成长十六期在本次体验标题显示canonical去重条件的已体验/总数，三种玩耍途径合算一项；天气十四期在原目录summary显示父级当前插画与可否预演，展开仅阅读、请求不冒充已应用；装饰十四期在真实预演提示区分当前布局无需采用与零移动候选仍未切换。三组件CSS、规范模型、父级setter/真实完成规则及既有预算不改，无新进度/schema/存储/网络/scene资源/路由。三线与相邻聚焦159/159通过，装饰加强断言补跑14/14通过；最终主工作树 `npm run check` 退出0：Node1109/1109、0失败/取消/跳过，Worker/Functions与Vue类型、生产构建、92项资源完整性（49文件，缺失/孤儿0）及既有性能预算通过，仅本机 `%VITE_API_BASE%` 未设置提示。Nest闭包gzip JS/CSS 324,409/19,789 B，预算375,000/20,000 B；本地gzip非线上传输/GPU/FPS，未重建精确parent产物不作差值归因。日志 `output/nest-thirtyseventh-performance/check-final.log`。严格2个实现子代理（成长、天气），装饰协调者直接实现，无嵌套或额外审查。天气代理首次构建超时不计通过，随后其工作树构建退出0。本机Ego不可用，浏览器/设备待验；未部署或操作生产，保护TODO等红线不变。

## 第三十六块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

互动十六期在所选互动原details标题说明展开仅阅读、不请求互动，原可信请求与场景真实revision确认守卫不变；节日十四期在原应用清单summary区分真实可确认预演与不可确认状态，仍需独立可信二次确认；成就十四期在视图筛选旁说明已获得仅供查看、不代表本次探访，待完成建议非强制且不自动记账。仅三组件模板和对应回归变动，规范模型、父级setter/真实完成规则、CSS、存储/网络/scene资源/路由不改。聚焦与父级集成合并131/131通过。最终 `npm run check` 退出0：Node 1106/1106、0失败/取消/跳过；Worker/Functions与Vue类型、生产构建、92项资源完整性（49文件，缺失/孤儿0）及既有性能预算通过；本机 `%VITE_API_BASE%` 未设置提示。Nest闭包gzip JS/CSS 324,275/19,788 B，预算375,000/20,000 B；本地gzip非线上/GPU/FPS指标。日志 `output/nest-thirtysixth-performance/check-final.log`。最多2子代理（互动、节日），成就由协调者直接实现；未委托审查。未部署或操作生产；Ego/浏览器/设备待验。

## 第三十五块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

成长十五期在既有本次陪伴摘要的玩耍details标题复用canonical play条件，显示已体验后无需补玩或未体验时任选一种且不要求赢游戏；天气十三期在真实文字预演的既有application区域增加确认前条件/可信二次点击摘要，失效或同模式预演明确不可确认；装饰十三期在既有当前墙饰摘要补明安全布局及仅比较已摆放墙饰，已收起/未解锁不自动摆放。三个组件script/CSS、规范模型、父级setter/完成规则不改，无新进度/schema/存储/网络/scene资源/路由。聚焦成长43/43、天气46/46、装饰14/14、父级集成28/28及合并131/131均通过。最终 `npm run check` 退出0：Node 1103/1103、0失败/取消/跳过，Worker/Functions 类型检查、Vue 类型检查、生产构建、92项资源完整性（49个文件，缺失/孤儿0）及既有性能预算全部通过；本机构建仅有 `%VITE_API_BASE%` 未设置提示。Nest静态闭包gzip JS/CSS 324,128/19,789 B，预算375,000/20,000 B；gzip不是线上传输、GPU或FPS指标。最终日志 `output/nest-thirtyfifth-performance/check-final.log`；首次全量检查被重启中断，不计通过。流程偏差：用户限最多2个代理，实际启动2个实现代理及1个只读审查，超过上限；审查中断且不计通过，不再追加。Ego/浏览器/设备待验；未部署或操作生产。

## 第三十四块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

互动十五期在所选卡片已有摘要中补明请求条件、选卡后可信点击发起请求，以及仅当前有效场景的新真实interaction revision才是确认；不混淆面板资格、请求、场景接受与完成。节日十三期从既有application checklist摘要中将前置条件满足数与另需可信确认分开，仍不表示已应用。成就十三期由canonical分类摘要只读展示物件互动、游戏与拍照两类徽章已获数；不把分类完成解释为全徽章完成，保留六选四与六景独立规则。三个组件script/CSS、规范模型、父级setter/完成规则不变；无新进度/schema/存储/网络/scene资源/路由。四套聚焦回归100/100，`git diff --check`通过。最终完整`npm run check`退出0：Node1102/1102、0失败/取消/跳过；Worker/Functions与Vue类型、生产构建、57项资源完整性、现有性能预算通过，仅本机`%VITE_API_BASE%`未设置提示。Nest闭包gzip JS/CSS 323,977/19,788 B（预算375,000/20,000 B）；Node gzip非线上/GPU/FPS指标。因其他工作树并发验证，首轮检查受干扰并停止，未计通过；等待环境释放后的独占最终轮为上述退出0。流程偏差：本块最多3子代理限制未守住，实际启动5次代理执行（互动实现、节日首次未交付及替代实现、成就实现、独立审查）；不再新增代理。Ego/浏览器/设备待验，生产及保护TODO红线不变；本地全绿后单一提交、origin/alt各推一次，推后仅外部STATUS记录SHA并停止等评审。

## 第三十三块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

互动十四期在所选卡片原readiness旁增加请求条件/回执关系紧凑摘要，直接复用原request guide与receipt relation；面板资格仍不代表场景接受或完成，可信二步、session/generation/真实interaction revision规则不变。节日十二期在原应用效果与条件summary复用既有current/candidate/checklist，显示当前→候选、是否仅调整既有主题显隐、满足条件数及仍需明确确认；不按日历自动选择，也不代表已应用。成就十二期把同一canonical remaining summary合并到原条件summary；未获项显示余下条件，已获项改为“徽章已获得”，避免重复“没有尚需完成的必需条件”，六选四/六景/分类/空态及v1白名单语义不变。三个组件script/CSS、规范模型、父级setter/完成规则不改，无新进度/schema/存储/网络/scene资源/路由。最新四套聚焦回归99/99通过，`git diff --check`通过；最终完整`npm run check`在当前树退出0：Node1101/1101、0失败/取消/跳过，Worker/Functions/Vue类型、生产构建、资源引用与现有性能预算通过。当前构建Nest静态闭包gzip JS/CSS为323,775/19,792 B，均在375,000/20,000 B预算内；gzip非线上传输/GPU/FPS指标。Ego/浏览器/实体设备仍待验，生产与保护TODO红线不变。流程偏差：本块用户要求最多3子代理，实际显式启动5次（互动实现、节日实现、独立审查、成就协助、额外成就复审；最后一次未形成有效审查），未嵌套委派/fork skill；此偏差如实保留，不再追加代理。多次并行/重复全量检查退出143/144或被中止均不计通过，仅最终退出0轮作为本块全量验收。仓库文档推前完成，本地全绿后单一提交并向origin/alt各推一次，推后仅外部STATUS记录最终SHA并停止等评审。

## 第三十二块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）

成长十一期把原下一阶段summary改为复用同一canonical阶段条件显示已满足/总数，保留inactive恢复提示、全部完成空态与玩耍任选一项语义；天气十一期仅在真实文字预演的原application summary里复用原effects显示5项影响，其中插画1项、其余4项保持不变，同时保留原conditions满足数与“摘要不代表场景接受/已应用”；装饰十一期在每个安全布局原采用条件summary复用原conditions显示满足/总数，当前/可采用/不可采用语义及二次可信应用不变。三个组件script/CSS、规范模型与父级setter/完成规则不改，无新进度/schema/存储/网络/scene资源/路由。聚焦成长42/42、天气37/37、装饰14/14，相邻16/16通过；证据`output/nest-thirtysecond-performance/`。独立只读审查无已验证阻塞、独立三聚焦93/93通过；排除并行工作树后独占串行完整`npm run check`退出0：Node1101/1101、Worker/Functions/Vue类型、生产构建、57项资源及原预算均通过，日志`check-final.log`。本地构建预算Pages97/100、首包gzip JS/CSS67,199/9,041 B、Nest闭包323,655/19,793 B、Nest chunk49,121 B、Three155,078 B；gzip非线上/GPU/FPS指标。首次并行导致的失败日志保留且不计通过。Ego/浏览器/实体设备仍待验，生产与保护TODO红线不变；本块严格最多3代理且无嵌套委派/fork skill，文档推前完成、本地全绿后已单一提交并向origin/alt各推一次，推后仅外部STATUS记录最终SHA并停止等评审。

## 第三十一块 Nest（2026-12-13，本地工程验收完成）

互动十三期只在所选卡片原summary复用canRequest展示面板资格，不表示场景接受/完成；节日十一期原应用效果清单改默认关闭details，从原conditions显示满足/总数，不表示已应用；成就十一期将同源条件摘要迁入原summary，关闭时仍可读且无重复行。三组件script/CSS、规范模型及父级操作未改；无新进度/schema/存储/网络/scene资源/路由或预算放宽。分项113/113、相邻57/57、独立审查113/113无已验证阻塞；最终串行`npm run check`退出0：Node1100/1100、Worker/Functions/Vue类型、生产构建、92资源完整性与原预算通过。证据`output/nest-thirtyfirst-performance/`。Ego/浏览器/实体设备待验，生产与保护TODO红线不变；严格3代理且无嵌套委派/fork skill。首轮check被重启中断不计通过，随后串行重跑通过；文档推前完成，全绿后单一提交与origin/alt各推一次，推后仅外部STATUS记录最终SHA并停止等评审。

## 共享待办

开始新一轮全站工作前先查看 [`TODO.md`](TODO.md)，完成事项后同步勾选并补充验证证据。生产迁移、数据写入、部署与 Cloudflare DNS/规则操作仍须取得明确授权。

## 项目定位

Tangwz 与 Lixq 的共同主页（`/`）、个人主页（`/tangwz` 和 `/lixq`）+ 博客。前端 Vue 3 SPA，后端 Cloudflare Worker + D1（设备状态 + 文章 CRUD + 情侣动态），部署目标是 Pages（前端）+ Worker（API）。

## 架构与约定

- **三层页面结构**：`/` 是共同主页（HubView，两人卡片门户）；`/tangwz`、`/lixq` 是并列的个人主页（同一 HomeView 按 meta.profile 注入实例）。路由 meta.title 可覆盖 afterEach 的标题逻辑。
- **内容页返回主页（2026-12-05 本地修复，未部署）**：`useProfileHome` / `trackProfileHome` 记录本标签页最近成功访问的个人主页，`PageNav` 的根路径返回按钮、Blog 顶栏和 Nest 返回按钮均使用它。`sessionStorage` 的 `tangwz:home-profile` 只接受 `tangwz` / `lixq`，刷新恢复，存储受限时保留内存来源；没有来源时才回共同门户。明确的共同主页入口、返回 Blog 和返回情侣空间不被改写。新返回入口请复用该组合函数，不要再固定写 `/`。验证 361/361 工程检查及 35 项本地 Ego 导航案例，见 `TODO.md`。
- **双主页实例**：配置在 `src/config.ts` 的 `tangwzConfig` / `lixqConfig`（同构 SiteConfig），`coupleConfig`（情侣共享）与 `backgroundConfig`（全站背景）是独立导出。路由 meta 写 `profile: 'tangwz' | 'lixq'`，HomeView 按 meta provide，组件统一用 `useSiteConfig()` 注入获取——**新组件别直接 import siteConfig 别名**；`document.title` 由 router.afterEach 按实例设置。

- 前端路由在 `src/router`，页面在 `src/views`（HubView/HomeView/BlogListView/BlogPostView/CoupleView/CoupleAdminView/AdminView/TodosView/GuestbookView/AboutView/NestView/NotFoundView），App.vue 只负责 Backdrop + RouterView（带 `<Transition name="page">` 切页过渡）+ 全局系统设置/情侣档案加载；API 封装统一在 `src/lib/api.ts`，地址来自 `VITE_API_BASE`（开发指向 localhost:8787）。**/blog 与 /love 也走懒加载 + 悬停预取**（preloaded 表，导航零等待；首包只带 Hub 和个人主页）；文章页（markdown-it ~100KB）、three.js（独立分包）与两个后台、todos/guestbook/about/nest/404 同为懒加载。public/ 有 manifest.webmanifest（可安装到主屏）、robots.txt（放行全站、屏蔽两个后台路径）、_headers（Pages 缓存规则：/assets/* 一年 immutable、/nest/* 一天、/wallpaper* 七天）；旧 nest/ 猫外壳预烘焙资源已在卡通化分支中退役。
- 情侣空间（/love）页面数据在 `config.couple`（兜底默认值）+ `couple_profile` 单行表（管理台保存后以后端为准，**逐字段兜底**——后端存空值时回落 config 默认，别整行覆盖）。`couple_profile` 的名字/头像按槽位归属（槽 1=Tangwz、槽 2=Lixq）：**各自口令只能写自己的名字和头像**，纪念日/情话两人共同维护；PUT 是部分更新（未提交/越权字段保留库中现值）。/admin/love 空间设置卡按登录身份只渲染自己的名字/头像输入框。**动态读公开、写需口令**：`GET /api/couple/moments` 任何访客可看（用户明确要求），`POST/PUT/DELETE` 与口令校验端点 `/api/couple/check` 接受**双人各自口令**（TANGWZ_TOKEN / LIXQ_TOKEN，写入归属口令身份，存 localStorage `tangwz:couple-token`）；**管理入口藏在 /love 两颗头像中间的爱心上**（点击进 /admin/love），页面不放任何可见管理链接或口令框。头像图片由浏览器 canvas 压成 256px data URL 直接存 D1（免对象存储）。
- **CORS 允许方法必须包含 PUT**——之前漏了导致浏览器 PUT 预检失败、表现为 "Failed to fetch"（curl 不走 CORS 测不出来）。给 Worker 加新写入方法时先检查 corsHeaders。
- 后端 `worker/` 是**零运行时依赖**的纯 fetch Worker，配置在 worker/wrangler.jsonc（D1 绑定 DB、ALLOWED_ORIGINS 跨域白名单）；机密 `ADMIN_TOKEN`、`TANGWZ_TOKEN`（Tangwz 口令）、`LIXQ_TOKEN`（Lixq 口令）、`DEVICE_TOKENS`（格式 "设备id:令牌"，设备 id 为 `{tangwz|lixq}-{pc|phone}`）用 `wrangler secret put` 设置，本地写在 worker/.dev.vars（gitignore）。
- 本地联调流程：`npm run db:init`（建本地 D1 表）→ `npm run dev:api`（8787）→ `npm run dev`（5173）。改 Worker 路由/鉴权时同步更新本文件和 README 的接口说明。
- Worker 细节：在线阈值 PC 3 分钟/手机 10 分钟；/api/status 边缘缓存 30s（改了逻辑记得考虑缓存）；令牌比较用 SHA-256 + timingSafeEqual；CORS 只放行白名单来源。**带 Authorization 的 /api 请求与遥测上报走 D1 原子计数限频**（`rate_limit` 表，分钟桶：auth 30/min/IP、tel 10/min/IP，2026-11-16 上线）——wrangler `ratelimits` 绑定在本环境实测不计数（telemetry 绑定 14 连发零 429），别依赖它做硬防线；情侣口令为用户自选短数值（好记优先），限频是必要补偿。
- 心愿／待办状态在数据库内原子翻转；新后台可在 `PUT` 携带 `expected_done` 让旧状态比较与翻转合为一条 CAS，冲突返回 `409`，陈旧标签不得误报成功；无请求体或空对象请求继续沿用旧盲翻转兼容语义。
- **/blog 是仪表盘布局**（参考 Suyu 风格自绘）：顶栏（品牌=隐藏管理入口 + 搜索 + 图标按钮）、左侧栏（导航/分类/标签/此刻）、主区（个人卡/统计/站点信息/文章列表）。普通浏览每页 50 篇，搜索/标签激活时串行补齐后续摘要页再前端过滤；失败保留已加载结果并允许重试，离页取消请求，offset 按服务端返回条数累计。
- **情侣空间动态**：`/api/couple/moments` 读公开、写需双人各自口令（发布归属口令身份），/love 只读展示，写入在 /admin/love。动态可带图：`images` 列存 data URL 的 JSON 数组（≤4 张、每张≤400KB，前端 `fileToPhotoDataUrl` 等比压缩到≤350KB），支持选图/直接粘贴截图/拖拽；纯图无文字也能发。`DELETE /api/couple/moments/:id` 仅作者本人（此前一直缺失，后台删除按钮 404 静默失败，已补）。
- **留言板**：`/api/guestbook` 读公开、写公开但 60s/IP 原子频控，删除需管理令牌；昵称留空默认"匿名"，昵称超过 20 或正文超过 500 字符返回 400，不截断。旧库缺 `parent_id` 时普通留言可读写，回复返回 503，不落成主楼；仅在确认缺列并获授权后执行一次 0008。
- **系统设置（/api/site/settings）**：单行表存全站覆盖值（Tangwz/Lixq 主页头像、天气城市、博客公告、此刻）。读公开、写需管理权限（三令牌皆可），但**字段级归属**：头像和城市各自只能写自己的（Lixq 口令写 tangwz_avatar/tangwz_city 会被忽略，反之亦然），公告/此刻全站共用都可写；PUT 是**部分更新**——没提交的字段保留库中现值，前端按登录身份只提交可写字段（/admin 系统设置卡也只显示自己的头像和城市输入框，管理令牌显示两个）。前端共享副本在 `useSiteSettings`（App 挂载时加载一次，/admin 保存后 apply 即时生效），组件读它**覆盖 config 默认值**；头像上传走 `utils.fileToSquircleDataUrl`（256px data URL 直接存库，>400KB 拒绝）。数据库新增字段不能只改 `CREATE TABLE IF NOT EXISTS`（已有表不会自动补列），同步在 `worker/migrations/` 放可执行迁移。
- **想做的事（/todos）**：couple_todos 表，全部接口需口令（页面有口令门，双人各自口令，条目归属作者、只能管理自己的）。新增内容去首尾空白后超过 100 字符返回 400；排期和重复周期以 POST 返回的 `id` 为准，不按同名匹配。待完成/已完成两组展示，圆点点击翻转 done（PUT toggle），已完成划线置灰。磁贴名"想做的事"，加进两边主页配置。
- **纪念日与心愿清单**：`/api/couple/dates` 和 `/api/couple/wishes`（读公开，写/切换需口令，条目归属作者）。纪念日 repeat=1 表示每年重复（倒计时取今年/明年的月日）；心愿 toggle 接口翻转 done。/love 纪念日列表**第一项恒为"恋爱纪念日"**——由 couple_profile.anniversary 自动推导（和"在一起天数"同源同步，改空间设置里的日期两边一起变），用户手动添加的生日/节日排在后面按临近排序；管理在 /admin/love 的两个区块（各自只管理自己的）。
- 前端 API 调用失败必须静默降级：DevicePanel 失败回退 config.devices 静态数据，博客页显示友好错误文案。

## 样式与交互约定

- Vue 3 `<script setup>` + TypeScript，构建 Vite，已有 vue-router。没有额外状态库或 UI 组件库，优先使用项目已有组件和模式。
- 样式是手写 CSS：全局变量和液态玻璃基类在 `src/style.css` —— **`.glass` 与 `.glass-chip` 均 `background: transparent`（100% 透明、无填充层），边界是极淡描边（0.07/0.1）+ 顶部沿光，刻意向背景里"融"，不要加回实线边框或填充**；成形靠 `blur(28px) saturate(1.8) brightness(1.06)`、::before 顶部弧形高光和 ::after 流动高光斜带（glass-sheen）。输入框用反向内阴影做"内凹"，交互件用 `--ease-spring` 回弹缓动和 `color-mix()` 品牌色光晕。玻璃的透明感依赖 `Backdrop.vue` 的光斑垫在卡片后面（3 个 blob，opacity 0.58；有壁纸时降到 0.16 别盖住壁纸）。组件内用 scoped 样式。深色玻璃风格，主色 `#6366f1 → #ec4899` 渐变。
- **Backdrop 不用负 z-index**：`.backdrop` 是 `fixed; z-index: 0`，`.page` 是 `relative; z-index: 1`——负 z-index 层里的合成视频在 Chromium 下会整层不上屏（星空视频踩过）。背景视频按时段切换：白天 7:00–19:00 用 `backgroundConfig.bgVideoDay`（蓝天白云），夜间 19:00–次日 7:00 用 `bgVideo`（星空），Backdrop 每分钟对时、visibilitychange 也会重估时段；跨边界走**双层视频交叉淡入**（1.4s）——新源装入隐藏层淡入盖住旧层，完成后互换身份并清掉旧层源释放内存，`playSlot` 必须先 `await nextTick()` 再 `play()`（同步调用时 src 还没补到 DOM，`play()` 会静默拒绝，表现为新层永远停在 poster）。双层之上还要给光斑/噪点/vignette 显式 `z-index: 3`（淡入层是 z2），`.bg-video` 的 video-in 动画 fill-mode 用 backwards 且副层 `animation: none`（both 会锁死 opacity 盖过切换类）；白天滤镜只轻调（brightness 1.02），夜间靠 brightness(1.9) 提亮星星，别混用。自动播放兜底（显式设 muted 属性再 play）在 Backdrop 的 onMounted 里。
- **HeroCard 没有卡片外壳**：内容（头像/签名站名/标语/社交图标）直接浮在背景上，文字靠 text-shadow 保可读——用户明确要这个"浮在水上"的效果，别给它套回 `.glass`。问候语（Hello World）已按用户要求删除，别加回来。
- 布局疏密约定：**两列等宽（各 minmax(340px, 460px)）+ justify-content: center 整体居中**（用户明确要求右列不要吃满剩余宽度），列间缝 96px、卡间最小 32px、卡内 padding 28~32px——用户先后反馈过"太密集"、"四周空旷"、"右边太宽"，调布局时这几个方向都别回退。
- 图标用 `simple-icons`（品牌图标取 `siXxx.path`），自绘图元直接写 path（如 mail）。
- **所有可个性化内容都在 `src/config.ts`**，组件只读配置不发请求改内容；新功能先问"能不能只加一个配置字段"。
- 网络请求统一走 `src/utils.ts` 的 `fetchJson`（带超时），第三方接口失败必须静默降级（天气失败显示"天气查询失败"，一言失败回退固定标语）。
- 布局是双栏（`App.vue` 的 grid）：左列 HeroCard + DevicePanel，右列 TimePanel + SiteList。**两列拉伸到同高、四边严格对齐（顶/底边坐标一致），列内 flex + space-between，高度差全部落进中缝（"中间可空，四边对齐"）**；卡片本身保持内容自然大小，不在卡内拉伸。正常桌面高度无滚动条，窄屏（<1024px）回退单列自然滚动，极简模式收成居中单列。新增卡片时把新卡放进高度较短的那一列，维持两列平衡。
- 图标体系：全站一律**白色单色 SVG 图标**（品牌类用 simple-icons、通用类用 Material Design path），每个组件有自己的 iconMap 注册表（SocialLinks / SiteList / DevicePanel），配置里的 icon 字段只是 key——**别用 emoji 当图标**。
- 站名用手写连笔字体 **Pacifico**，经 `@fontsource/pacifico` npm 包自托管（`style.css` 显式声明 Latin WOFF2，保留原始 OFL 字节及 `swap`；不再引入同时携带 WOFF fallback 的 `latin.css`）。`index.html` 显式预载同一 WOFF2。WOFF2-only 不支持的旧浏览器使用系统 cursive 回退；移除 WOFF 是产物瘦身，不意味着支持 WOFF2 的浏览器原先会下载 WOFF。——**不走 Google Fonts CDN**（国内不通），换字体也走 fontsource 自托管路线。script 字体 letter-spacing 必须为 0（连笔），倾斜用独立 `rotate` 属性。保留站名下方 SVG 签名飘线，改站名长度时注意宽度。
- 入场动画体系（style.css 的 `.enter` / `.enter-blur` + `--d` 变量控制错峰）：rise-in 用于卡片/容器（不带 blur，避免和 backdrop-filter 叠加出渲染问题），rise-in-blur 用于文字（模糊消散）。**有 hover transform 的元素（磁贴、社交钮）必须动画包裹层（.cell），不能动画本体**，否则 fill-mode 会锁死 hover 位移；多动画元素（站名）要在一条 animation 声明里合并。时序：视频 0.1s 淡入 → 头像 0.15 → 站名 0.28 → 标语 0.34 → 社交 0.54 → 两卡 0.62 → 磁贴 0.72 起每 0.06s 一个 → 页脚 0.85 → 极简按钮 0.95。
- **SiteList 是无外壳的独立磁贴**：仿壁纸引擎样式——磨砂白玻璃方块、白色单色品牌图标在上、站名在下，`aspect-ratio: 1`；没有"网站列表"标题也没有卡片边框。别把它包回卡片、别用彩色字母块。
- **表单行全站统一用 `.form-row`（style.css 全局基类）**：一行内排输入框/开关/按钮，子项自动等高对齐——`.field` 自动 flex:1、`.field.is-compact` 定宽（日期）、`.check-chip` 是勾选开关（隐藏原生框，`:class="{ on: model }"` 点亮品牌色圆点）、`.form-row.end` 右对齐。别再在组件里自写 row-form 之类的行布局。
- **日期输入统一用 `components/DatePicker.vue`**：原生 `input[type=date]` 的显示格式跟浏览器区域走（2026/10/26），改不了文字——DatePicker 把它藏在底下，表面渲染"2026 年 10 月 26 日"，点击 `showPicker()` 唤起原生日历；从父组件传 `class="field"`/`"field is-compact"` 接管样式（组件根会继承父作用域 id）。
- **图片入库路线**：照片/截图一律 `utils.fileToPhotoDataUrl` 等比压成 JPEG data URL（≤350KB）直接嵌进 D1（动态 images 列 / 博客正文 Markdown `![](data:...)`），发布端支持选图、粘贴截图（ClipboardEvent clipboardData.files）、拖拽（DragEvent dataTransfer.files）三种入口；博客正文服务端兜底 ≤1.5MB（D1 单行 2MB 上限）。头像仍走 `fileToSquircleDataUrl` 居中裁剪。
- **图片查看器统一用 `components/Lightbox.vue`**（暗色蒙层、ESC/点蒙层关、左右键与箭头切换、图片间滑动过渡、锁定背景滚动）：/love 动态图和博客文内图都已接入；博客正文图片经 markdown-it renderer 加 `loading="lazy"` 且 cursor: zoom-in。回到顶部用 `components/BackTop.vue`（IntersectionObserver 顶部哨兵，页面根需 position: relative）。
- **动效体系（动效都走这些全局设施，别在组件里另起炉灶）**：滚动显现用 `v-reveal` 指令（main.ts 注册，IntersectionObserver + 首屏 rect 快路径 + 6s 兜底三层保险，列表错峰传 `--rd`）；指针光泽给元素加 `.spotlight`（App.vue 全局 pointermove 写 `--mx/--my`，hover 时 ::before 径向高光跟随）；新发布内容一次性高亮加 `.is-fresh`（fresh-pulse 动画）。卡片本身的入场仍是 `.enter`/`.enter-blur` + `--d`，hover transform 元素必须动画包裹层。/love 天数有 count-up（rAF + 定时器双保险防挂起环境卡 0）。文章页顶部有阅读进度条（.read-progress，scroll 监听）。
- **设备心跳（Windows）**：`tools/register-heartbeat.ps1 -Token <设备令牌>` 一键注册每 2 分钟计划任务；任务经 wscript + `heartbeat-hidden.vbs` 包装**完全无窗口**（直接跑 powershell.exe 会闪 cmd 框——VBS 由注册脚本按安装路径动态生成，UTF-16 编码防中文路径乱码）。
- 未知路径走 catch-all 404（NotFoundView，meta.title '404'）；新增路由记得配 meta.title，否则标题回落到实例主页标题。
- localStorage key 统一前缀 `tangwz:`（极简模式 `tangwz:minimal`、天气缓存 `tangwz:weather`）；极简状态是模块级共享 ref（`src/composables/useMinimal.ts`），别在组件里另起 localStorage 读写。

## 部署（2026-10-25 已上线）

- **线上地址**：https://www.tangwz.cn（Pages 项目 `tangwz`）；API 走 https://srv.tangwz.cn（Worker `tangwz-api` 的自定义域，`api` 子域被用户既有服务占用故用 srv；workers.dev 在国内被 DNS 污染不可用）。D1 database_id 已填在 wrangler.jsonc。
- **构建产物 API 地址**：`.env.production`（gitignore 内）写 `VITE_API_BASE=https://srv.tangwz.cn`，改动后要重建部署 Pages。
- **线上机密**：ADMIN_TOKEN、TANGWZ_TOKEN、LIXQ_TOKEN（情侣口令为用户自定固定值，本地真实值见 `worker/.dev.vars`，**不写入本文件**）、DEVICE_TOKENS（四个随机设备令牌，格式 `tangwz-pc:xxx,...`，已告知用户）——都在 Cloudflare secrets 里，本地看不到。
- **部署命令**：改 Worker → `npm run deploy:api`；改前端 → `npm run deploy`（内部 build + pages deploy，需 `.env.production` 存在）。
- **裸域跳转（2026-12-12 再次核实）**：根路径与带查询参数的 `/blog` 均为 301 到 www，保留路径和查询串。本轮只读验证，未改 Cloudflare 规则；历史配置证据见 TODO 的 2026-11-16 条目。

## 命令

- `npm run dev` —— 前端开发服务器（5173）
- `npm run dev:api` —— 本地 Worker（8787，D1 为本地模拟）
- `npm run db:init` —— 初始化本地 D1 表
- `npm run build` —— `vue-tsc --noEmit` 类型检查 + vite 构建；**改完代码必须跑一遍**
- `npm run deploy` / `npm run deploy:api` —— 分别部署前端 Pages 和后端 Worker（需 wrangler 登录）
- `npm run test` —— Node.js 24 内置测试，使用内存 SQLite，不访问真实站点/数据库
- `npm run typecheck:api` —— Worker TypeScript 检查
- `npm run check` —— 测试 + Worker 类型检查 + 前端构建
- `npm run db:migrate:indexes:local` —— 旧本地数据库增加查询索引，迁移可重复执行
- `npm run db:migrate:nest-journal:local` —— 为已有本地 D1 增加小窝手账表与索引（`0006_nest_journal.sql`，可重复执行）

## 2026-11-01 优化约定

- 主页交互保持原视觉：Hub 双人入口和磁贴可用 `v-tilt`（`src/directives/tilt.ts`），只对精细鼠标且未开启 reduced-motion 时逐帧更新 `--tilt-x/--tilt-y`，最大 3 度；离开/隐藏/卸载清理。入场放外层 `.enter`，不要在玻璃卡片祖先用 blur 动画。
- 个人主页顶部放共同主页入口、双人分段导航、带提示和 `aria-pressed` 的极简图标开关；头像通过统一 Lightbox 查看。Hub 头像读取系统设置。交互需兼顾 hover、focus-visible、active 和触屏，图标保持白色。
- App 的个人主页外层共用 key 以保留导航和键盘焦点，内层 `ProfileScope` 按 profile 重建并注入，避免 `/tangwz` 与 `/lixq` 串用身份。视频随可见性和实时 reduced-motion 暂停；天气长期打开自动刷新、卸载取消请求，定时器禁止异步重叠。
- `fetchJson(url, timeoutMs, options)` 是统一请求入口，支持 AbortSignal，HttpError 保留 HTTP status；`coupleCheckAuth` 只有 401 返回 null，网络故障抛错，不能清除有效保存口令。
- 博客 Markdown 使用 computed，滚动进度更新不能重新解析正文。文章卸载作废回包，宽表格/代码内部滚动，图片键盘可打开查看器。
- 管理页新稿暂存按身份分键，显式区分新稿与已有文章，自定义 slug 不代表已经保存。`Ctrl+S` 保持草稿状态；操作成功与列表刷新失败分开反馈，提交中新输入不能被回包清空。
- 后台文章列表和草稿正文按作者隔离，管理员可查看全部；原有文章删除权限保持。正文按 UTF-8 字节限制 1,500,000，输入类型/真实日期检查失败返回 400，创建时 slug 冲突返回 409。
- 设置 PUT 在 SQL 内原子部分更新，遗漏/越权字段保留；合法空串清空，null 拒绝。清单翻转与留言 60s/IP 频控使用原子 SQL。`0003_query_indexes.sql` 为旧库增加索引，生产部署需另行执行。
- 动态图片允许受限位图 data URL 或 `PUBLIC_IMG_BASE` 下 `/img/` URL；拒绝非法图片而非静默丢失。图床上传缺 IMAGES/有效 HTTPS 域名返回 503，前端仅此时降级 data URL。

## 2026-11-01 深层前端优化

- 部署核查见 `DEPLOYMENT_REVIEW.md`：上一轮前端、Worker、D1 迁移均已确认上线，裸域 HTTPS/到 www 的跳转仍遗留。本轮仅改前端，未部署，无新增数据库迁移。
- HomeView 保留导航，ProfileScope 按身份重建；内部身份过渡期间 `data-page-loading=true`，路由恢复滚动需等内部过渡结束。手机将常用磁贴放身份之后，再时钟、设备；桌面保留等宽双列和 96px 间距。
- 背景 `bgPoster`/`bgPosterDay` 是各自视频导出的 WebP，减少动态/省流初始不设置视频 src；普通模式首屏呈现后才加载视频。白天背景素材来自 Pixabay（免费商用许可），self-host 于 public/ 不走外链；用 ffmpeg 把尾部 3 秒交叉溶解进片头（xfade，第二路只给短片不加 tpad——补帧会被 xfade 当黑帧）做成无缝循环，并烤入 `eq=gamma=1.7:brightness=0.1:saturation=1.32`（用户两轮反馈"偏暗/偏灰"后的取值，再暗优先动这三个参数重压，源片缓存在 .tmp/daybg）。白天模式把品红光斑 blob-b 换成天蓝色（#38bdf8）且光斑降到 0.1、vignette 收轻——粉紫叠在蓝天上会显出一块粉。Lixq 设备失败/空结果回退自己的 config.devices，不再被历史硬编码屏蔽。
- 博客 `q/tag` 与 URL 同步，`blogBrowseCache` 仅在文章阅读链中保存两分钟列表快照，经过后台等其他路由清除；移动筛选面板可展开。根 `data-page-loading` 用于导航等待，不能省略。
- router 在 DOM/数据及过渡完成后恢复滚动，同路径 query 同步不能取消正在等待的位置恢复。文章 hash 在首次加载时优先于旧刷新位置，普通前后退优先 savedPosition；文章等待锚点前图片，标题 id 重复加数字后缀。
- Lightbox 支持触屏横滑，纵滑不切图，滑动后的合成 click 不关闭；背景 #app 临时 inert，关闭还原焦点/滚动。图片失败可重试，旧图片回包不更新新图状态。
- `v-reveal` 在 `src/directives/reveal.ts` 中共用 IO、双帧队列和单个兜底 timer，focus 与 reduced-motion 立即显现，卸载清理。公开懒加载页面仅按链接意图预取代码，省流/慢速网络跳过；后台和数据不预取。
- `index.html` 预载自托管 Latin WOFF2，由 Vite 重写为构建资源 URL；替换字体时保持与 `style.css` 的 `@font-face` 源一致。

## 2026-11-01 视觉精修

- `.enter` / `.enter-blur` 使用 `animation-fill-mode: backwards`，保留延迟期间的初始帧，但入场后释放 opacity/filter 合成状态。不要改回 `both`/`forwards`：Chromium 中祖先残留的动画层会使子磁贴、双人入口和社交按钮无法模糊星空；浏览器截图已对比验证。
- 共同主页与个人页统一浅色签名、细飘线和透明头像边缘；无照片时用 Pacifico 首字母。个人 Hero 仍无卡片，磁贴仍为独立方形，桌面等宽双栏与 96px 间距保留。
- 时钟主显示时分、较小秒数，等宽数字和固定高度避免跳位，`.clock` 文本仍是完整 `HH:MM:SS`。设备列表使用同一玻璃面板内的分隔行，不添加内嵌卡片。
- `prefers-reduced-motion` 需覆盖 `:hover` / `:focus-visible` / `:active` 的相同优先级选择器，包括子头像与箭头。个人导航采用最小高度，长姓名可换行撑高，不遮挡下方内容。

## 小窝模块

- **2026-12-01 原场景收尾回归**：Ego 本地庭院／室内在 1440×900、320×568、812×375 共六视图无溢出且画布非空，截图经压缩后目检；缩放比例 0.9、缩小／还原、电视／灯光、正常动效阅读停帧与合书恢复、CDP 原生双指缩放且未误开书均通过，离页 `disposed=true/running=false`、错误与意外请求为空。证据 `.tmp/nest-seasons-20261201/scene-results.json`；TaskSpace 17 已结束，Vite 已停止。此项为本地定向回归，不是完整 headless 或实体手机验收。
- **四季随笔与物件图鉴（2026-12-01，Pages 已发布）**：`twelve-windows` 使用书架第三层原空槽，保留旧 15 册的位置与私密锚点；`src/content/nest-months.ts` 提供 `month-01` 至 `month-12` 十二篇原创随笔。封面按访客本地月份直达当月篇章，同时保留独立书签、目录与共享阅读设置。图鉴收录茶杯／窗帘／壁炉／挂画／麦麦／毛线球（`tea/curtain/fire/art/cat/yarn`），从更多互动或互动后的小故事提示打开；查看条目不标记发现，各物件的操作按钮会前往对应站位并执行互动，只有场景实际完成互动、回传新的 `interaction.revision` 才记录发现。发现进度在本机 `tangwz:nest-object-discoveries` 保存，损坏或禁用存储时仍可浏览并保留本次会话体验。图鉴打开暂停场景，关闭恢复；首次懒加载失败保留房间操作。不要让弹层键盘事件驱动漫游，关闭须恢复焦点、滚动和 inert。本地 Ego 已验证 16/16 实体书点击，图鉴四尺寸、六件物件访问、键盘与关闭清理、页头可点击及 Axe 0 违规；最后 CSS 后四尺寸封面无需内部滚动、正文 offset 100 保持可见，正常动效阅读／图鉴停帧与关闭恢复、禁存储会话发现及离页清理通过。232/232 工程检查、线上 24 个 JS/CSS 哈希和官网四尺寸阅读／图鉴通过；month-12 直达、offset 242 续读、分类 16/6/6/1/3、六物件 6/6 发现及关闭／离页清理已实测，三私密册保持锁定且未请求私密内容。证据 `.tmp/nest-seasons-20261201/`。仅发布 Pages，Worker／D1 不变；未运行完整 headless、未重录基线，桌面模拟不等于实体手机验证。
- `/nest` 保持独立懒加载，Three.js 场景在 `src/nest/`，界面在 `NestView.vue`。保留全站星空，微缩庭院与两面墙剖面室内不套卡片；配色以灰绿、陶红、浅木、低饱和床品互相平衡。
- **第十块 Nest 访客功能（2026-12-12，本地待评审）**：陪伴养成、图鉴、留言均仅访问内存；留言关闭/后台/离页清空，不能触发站主通知或猫反应。天气窗光仅离线季节插画辅助、只改自动室内窗光；合成昼夜音乐必须可信点击启动且暂停后需再点击恢复。完成事件进度只用当前有效场景 generation 与真实 interaction revision，菜单点击和旧场景异步回调不得记账。Node/构建验收不等于 Ego、浏览器或实体设备验收。
- **统一昼夜时段（2026-11-21）**：全站背景、庭院和床头雪山共用 `src/nest/garden-time.ts`，按访客浏览器本地时间从 07:00 进入白天、19:00 进入夜间。庭院晨昏渐变在白天内，室内主光保持固定暖色。背景整分钟对时，减少动态效果时庭院和室内静止画布每分钟也会渲染一次，页面恢复可见时立即刷新。
- 旋转和双指缩放统一使用 `OrbitControls`，不要重复手写轨道控制。镜头按画布宽高比拟合几何，重置前先清除惯性；第二个触点取消点击候选，拖动不能误触家具。
- 室内全景使用近景取景，桌面工具横排以增加场景面积；全景模式窄屏保留完整房间。画布优先 2~2.5 倍采样，受 800 万像素和 GPU 纹理尺寸上限约束；方向光阴影桌面 4096、触屏 2048，材质过滤不超过设备支持值。
- `进屋` 进入全屏人物视线高度的漫游，`全景` 保留剖面模型；`walkthrough.ts` 复用 OrbitControls 环顾并固定眼位置，WASD/触摸方向控件移动时用家具 Box3 转二维边界做碰撞检测。漫游显示补齐的前墙、右墙和天花，沙发正对电视，猫独立使用 `cat` 交互；`sofa` 表示入座，起身先移入前方通道。
- `spot=null` 表示自由走动，地点菜单仍可重新前往上一站。视角过渡、浏览器失焦/隐藏和卸载均须清除移动状态；漫游缩放调 FOV，窗口缩放不重置行走位置。`tests/nest-walkthrough.test.mjs` 覆盖边界、穿透、旋转卡住和起身回归。
- 起步/换向按时间积分，松开输入立即停止水平位移；起身只平滑改变高度。眼位 OrbitControls 距离约束需保留浮点容差，避免固定最小/最大距离导致静止时不断触发 `change`。同一地点重复互动不重播镜头过渡。
- **漫游画布单触点环顾守卫**：scene 构造时在 OrbitControls 之前给 canvas 注册 pointerdown/move 捕获监听——漫游里第一个画布触点独占环顾，其余触点的 down/move 一律 `stopImmediatePropagation`。原因有二：第二触点会把 OrbitControls 切进双指 DOLLY_ROTATE（旋转轴=两指中点），且它的 pointermove 监听挂在整个画布上**不按 pointerId 过滤**、未跟踪触点的 move 也会驱动旋转——手机上摇杆+转向一起用画面乱甩的根源。庭院全景不受影响（双指缩放保留）；applyView 重置触点所有权，dispose 移除监听。
- 茶杯、手账、窗帘、挂画和毛线球可点击模型或使用独立的更多互动菜单；菜单须支持焦点、Escape 和窄横屏。挂画三张缓存贴图按次轮换，画面与木框独立拾取，所有闲置纹理参与去重释放；换图同步 hover 源材质。专用 art／yarn 站位保证手机目标可见，勿复用 sofa／cat 朝向。手账与窗帘状态由场景回调同步，动画子树统一标记 `userData.dynamic`，不得混入静态合批。
- **选书与互动（2026-11-29 Pages 已上线）**：选择器可按全部／故事／诗笺／记录筛选；随手抽一本仅选当前分类的原创册，排除当前册，记录分类禁用。书本选择器钩子为 `[data-shelf-book]`，分类按钮也有 aria-pressed，别再统计全部 button 或泛选 aria-pressed。私密切书仍经过 persistDraft；原创同册选择只收面板并回焦，不重建阅读器。目录以章节索引作重排锚点并标记正在读／上次读到。摇杆已有 pointerId 时不得让第二指接管；pointerCancel 必须取消排队的 hover rAF 并清空坐标。当前源 `0d13abb`／Pages `3db46d10`，221/221 工程检查、四尺寸本地和官网 Ego 定向通过；22/22 资源哈希一致。证据与验收边界 `.tmp/nest-interactions-20261129/` 和 `DEPLOYMENT_REVIEW.md`。
- **小窝书架（2026-11-19；2026-11-21 Pages 已上线）**：`NestJournal.vue` 在打开书本时独立懒加载，不能静态导入到首页或小窝初始化路径。书架三本重点册子对应 `diary/daily/album`，书本和书脊均带 `kind: 'book'`，重点册子的 `journalSection` 与 Mesh 身份须在静态合批后保留；层板不可点击。场景 `bookOpen/journalSection` 同步弹窗，打开时停止移动，弹窗内输入不得驱动 WASD 或镜头。
- **独立藏书（2026-11-29 Pages 已上线）**：`bookshelf-catalog.ts` 为 15 本物理书的唯一 `shelfBookId` 与槽位来源；三本私密册位置及 `journalBooks` 锚点保留，余下 12 本为六本原创故事／六本诗笺。每本 mesh 与书脊均独立保留身份，不能被静态合批合成同一个 book。原 `journalSection` 仅保留三个 API 分区，不能传入原创书 id；`NestState.shelfBookId` 和 `selectShelfBook` 同步物理点击、换书与再次打开。
- **原创藏书阅读**：`NestReadingBook.vue` 与内容数据只在弹窗打开时懒加载，复用 `NestBookReader.vue` 的测量分页、单双页、手势和翻页，原创书启用 continuous 跨章，私密记录默认不跨记录。章末有纸页过渡，减少动态效果直接切章；书签按 `tangwz:nest-reading:<id>` 保存章节、纸页和 Unicode 正文 offset，兼容旧页码；重排保持原锚点而非不断回退到新页首，封面可直接续读。损坏／禁用存储不能阻止阅读。静态故事不调用私密 API、不写数据库、不显示编辑控件，均为原创虚构作品。`NestShelfPicker.vue` 统一 15 本入口，换书先卸载旧弹窗再挂载新弹窗；私密编辑换书仍须 persistDraft 成功。详情和本地验收见 `docs/NEST_JOURNAL.md`。
- **阅读体验（2026-11-29 Pages 已上线）**：字号、行距、纸色通过 `useNestReadingPreferences` 共享，键为 `tangwz:nest-reading-preferences`；测量与可见纸页用相同 CSS 变量。设置/换书/翻页期间正文控件统一守卫，打开设置取消未完成跨章；ResizeObserver 必须跟随带 key 纸页替换重新绑定。实体封面与镜头停稳后暂停 3D 连续帧，合书恢复，按需单次重绘仍保留。换书后合书在原触发器失效时恢复到书架入口。关闭设置后的 Escape 必须继续冒泡；私密册先关闭选书再合书，互斥 watcher 仅在选书打开时关闭设置。最新 200/200 工程检查与本地／官网 Ego 定向验收见 `.tmp/bookshelf-release-20261129/`，不代表完整全站浏览器套件。
- **书架外观（2026-11-29 Pages 已上线）**：薄边木柜和独立封壳/圆背/纸芯建模；书脊 atlas 按封壳亮度切换深浅字。所有可拾取子 Mesh 继续传递书本身份；圆背避免与封壳共面、柜脚接地。`NestBookCoverArt` 为 12 本原创书提供独立主题版画，手机选择器两列，只滚动面板显示当前册、不抢焦点；阅读导航采用纸色和 `--reader-ink` 悬停色。源 `a8006ae`、生产 Pages `a9f49b05`，官网 22 个 JS/CSS 哈希和桌面／手机阅读通过；本轮未改 Worker／D1、未重录视觉基线，回滚目标和确切部署信息见 `DEPLOYMENT_REVIEW.md`。
- **回忆索引（2026-11-21，Pages 已上线）**：只有解锁并翻开书架后才可打开；首次点击时并行加载三册各 20 条有鉴权的摘要，按访客日期的年月合排，摘要不含正文或照片字节。只称近期记录，不得标作全量搜索；更早条目按册使用 offset 分页，点击条目恢复原册及其相邻页列表。索引请求与手账状态一起按 session 代际隔离，锁定、口令失效、书架卸载时取消请求并清空索引；新增、编辑、删除后失效重载。不增加首页依赖、公开 API、持久缓存或数据库结构。
- **书本阅读改造（2026-11-19）**：用户要求像正常读书，打开后先呈现封面，“翻开书本”进入扉页目录，正文不保留固定目录侧栏；“换一本”收起为三册封面的选择。`NestJournal.vue` 管理封面/目录/纸上编辑与原有鉴权、草稿和保存，`NestBookReader.vue` 独立负责只读测量分页、单双页、照片与翻页，`NestJournal.css` 是父组件 scoped 外观样式。正文按实际版心和字体测量分页，桌面足够空间时左右对页，手机和矮横屏为单页；一条记录可以排成多张阅读纸页，不改变整条记录的容量限制。阅读照片按自然比例完整排入纸页，长注释续页；编辑仍在纸上，保留照片管理和统一 Lightbox。翻页支持箭头、左右键/Page Up/Page Down与触摸滑动，纸页绕书脊翻转 180°；reduced-motion 下直接切页并禁用开书动画。目录按实际可用纸高分张，API 每批 20 条不必整除纸页条数，翻页须先补齐下一纸页以免漏项；保存后目录回到第一页。
- **手账私密与草稿**：`/api/nest/journal` 所有读写需鉴权，情侣两人共读、按服务端解析出的作者身份新增和管理；只能改删自己的书页，沿用现有管理令牌映射 Tangwz 的规则。目录每页 20 条摘要、不返回照片正文，详情才读照片；保存后刷新第一页再继续翻页，避免本地插入改变 offset 漏页。保存到 D1 后跨设备可见；未保存草稿仅在当前浏览器按作者/册子/书页隔离，以明文 `localStorage` 暂存（不是加密存储或跨设备备份），锁上书架不会自动清除草稿。重复写新页须复用/恢复原新稿，冲突旧稿转新页前不得覆盖另一份新稿。配额失败不得无提示覆盖或丢弃；认证失效后同身份重新解锁应保留内存编辑内容，WebGL context lost 后仍须允许合书和恢复草稿。
- **手账编辑与照片**：一页最多 4 张，选图/粘贴/拖入复用 `fileToPhotoDataUrl` 压成 JPEG，目标 350,000 个 data URL 字符、硬上限 400,000；照片可注释、排序、移除和用统一 `Lightbox` 放大。正文最多 12,000 字符，标题 120、照片注释 240。更新/删除带 `version` 做乐观锁，409 不覆盖云端；过期草稿恢复为新页。书架与嵌套 Lightbox 卸载后必须恢复滚动、焦点及 `#app.inert`；书架打开时与手账接口错误均不发 telemetry。
- **手账迁移与发布状态**：`worker/schema.sql` 已包含新表，`0006_nest_journal.sql` 只用 `CREATE TABLE/INDEX IF NOT EXISTS`，已有库须显式应用；`db:init` 的本地建表不等于生产迁移。生产 `0006` 已应用，Worker 已发布为 `29b3cc05-b1ba-44ba-9ba5-dada26f3c799`。Pages 的实际发布版本、备份及回滚证据见 `DEPLOYMENT_REVIEW.md` 和 `docs/NEST_JOURNAL.md`。
- **阅读改造验收边界**：初版 `44 passed` 与既有截图是阅读改造前历史，不能冒充新版本次验收。本次最终 `npm run check` 140/140 项通过，Ego 四视口目检、翻页中间帧、控制台与关闭清理已完成。书架/全站合并轮为 18/24；随后仅调整测试，将草稿长流程和真实翻页拆为独立场景，并在 600ms 翻页层插入时原子采样，未改实现或增加超时。受影响双端补测 8/8 通过；拆分后书架共 24 项，其余未改动的 16 项在合并轮通过，不得说成拆分后 24 项单批重跑通过。全站仍有场景初始化/导航/截图 3 项超时，未确认根因；本轮因此未提交 Git，生产迁移与部署未执行。确数见 `docs/NEST_JOURNAL.md`，不能把定向复核当作完整全站通过。
- **2026-11-20 验收续轮暂停**：品牌图标按需 SVG、QA 目录监听排除及测试就绪等待已落实；Nest 动态与静态场景拆分，独立 `nest-motion.spec.ts` 关闭连续截图 trace，动作/DOM/网络与全部运动断言保留，双端定向 2/2 通过。完整 54 项轮次停止前日志为 21/22 完成项通过，另 1 项嵌套照片弹窗超时，其余未完成，JSON reporter 未写新报告。用户明确反馈 headless 浏览器造成卡顿，已停止测试和全部浏览器子进程，确认无残留；不得自动重启重型浏览器回归。最新图标改动后的工程检查、完整视觉验收和 Git 仍未完成；旧 140/140 只对应此前阅读实现，不可冒充本轮最终结果。详情及证据见 `TODO.md`、`docs/NEST_JOURNAL.md`。
- **2026-11-20 Ego 续验结果**：用户已恢复测试并指定 Ego，继续使用单页串行、合成数据。书架 8/8、入口 15/15、底栏四视口三状态 12/12 通过；桌面/手机旧功能六场景断言完成，覆盖元数据/404 恢复、还原/帧推进/离页停止、非空画布、Axe 与窄屏布局。当时桌面缩放前后记录相同，不能把等待瞬态变化返回当作最终证据；该证据缺口已由下方定时首轮补验关闭，旧记录原因仍未确认。手机缩放记录有变化。本轮六机位差异为 0.00%/0.00%/0.00%/0.18%/0.49%/2.30%，基线与容差未改。最新 `npm run check` 140/140、类型、构建和预算全过；证据 `.tmp/timeout-followup-20261120/`。书架锁定时必须在 `session++` 后清除 `authenticating`，旧登录回包仍用代际守卫作废。历史完整 Playwright 轮次未续跑，不得称全部 54 项通过；前述暂停与未提交状态属于历史记录，生产迁移与部署未执行。
- **订阅管家入口与底栏**：`src/config.ts` 的共享 `subscriptionSite` 是公开入口来源，双方磁贴、Tangwz/博客社交图标和 Hub 常用入口均保留该链接。移动小窝互动工具为同一语义 group，窄屏与矮横屏换成两行，调整工具数量时须同时检查画布、摇杆和更多互动的间距。
- **本会话定时维护**：原生任务 `nest-site-continue-15m` 每 15 分钟运行，绑定当前小窝会话；不要修改其他会话的 `d-subhub-worker-git`。任务读取 `TODO.md`，按影响面用 Ego 回归后再本地提交，站内事项完成后每轮继续一项小功能或优化。忙时调度器会延后重试，配置启用不代表已完成首次执行；生产授权边界按本文件开头执行。
- **2026-11-20 定时首轮补验**：桌面缩放的证据缺口已关闭。Ego 单页、合成 API、1440×900，稳定 8 次采样约 780ms 后半径 15.210040015456538→13.689036013910885，比例 0.9；缩小、重置、帧推进、离页停止共 5/5，控制台/意外请求为空。最终报告 `.tmp/heartbeat-zoom-20261120-105954/results-isolated-1440.json`，两张查看图压缩验证并目检，空间已关闭。`nest-motion.spec.ts` 改为稳定至少 200ms/4 帧再断言最终半径，不再依赖瞬态变化；独立 TS 与 diff 检查通过，未跑 Playwright、未改应用或基线。首轮已实际执行，旧坐标相同的具体原因仍未确认；后续维护按 TODO 继续，不重复该首轮任务。
- **2026-11-20 发布前补验与部分上线**：当轮 `npm run check` 140/140 全过；Ego 单页与合成数据复验手机文章 SPA/404、手机小窝就绪/窄屏/非空画布、桌面小窝初始化及书架照片 Lightbox 两层锁通过，错误/意外请求为空，截图已按 750,000 字节流程核验。生产 D1 已备份并通过恢复校验，显式应用 `0006`，远端结构完整且手账行为验收未写入生产；Worker `29b3cc05` 已发布，鉴权/no-store 与原公开 API smoke 通过。Pages 当日三次上传前的 API 预检 GET 网络失败，仍停在 `328c9e3b`。完整 Playwright 套件、历史超时共同根因和实体 IME 手工 E2E 为遗留验收事项。
- `batch-static.ts` 仅合并同材质、同交互和同阴影标记的静态不透明叶子 Mesh；保留隐藏分组、动态分组、实例化模型和自定义阴影。共享几何最后一个引用释放后才可 dispose，批处理回归见 `tests/nest-batch-static.test.mjs`。
- 进出屋由场景 `onState` 回调同步 `phase`，禁止用 UI 固定定时器猜测动画完成。控件提供键盘焦点、提示、灯光状态和触屏入口，短横屏将工具移至右侧。
- 实时响应 reduced-motion，隐藏页面暂停帧循环，卸载释放 controls、监听器、几何、材质、纹理和阴影资源；WebGL 初始化失败或 context lost 提供新画布重试。阴影使用当前 Three.js 的 `PCFShadowMap`。
- 阴影按实际物件变换失效并限频刷新，固定陈设复用缓存，reduced-motion 下静止物件不反复重绘阴影。卸载另须 dispose `InstancedMesh` 及去重后的全部 `decor.tvMaps`，包括未曾显示的频道贴图。
- `enhanced-scene.ts` 是叠加表现层：主循环先用 `cat-motion.ts` 绝对重写 root scale XYZ、head Y/rotation XYZ、tail rotation XYZ、eye scale Y、paw X/Z、ear X/Z。增强层对伸展/睡眠/玩耍只叠加或乘法；head X/Y 与 ear X 在基础采样为零，增强层直接赋值且切行为须清零。不得脱离基础采样逐帧累积；睡眠不能撑开基础眨眼。关闭增强动画/减少动态效果时仍消费情绪、清状态，不回放旧动作。
- 交互提示标记按 `userData.kind` 去重，每个种类只保留一个锚点，避免猫身上十几块部件各挂一个光点；锚点需沿父链判断可见性，远景时室内组整体隐藏会连带隐藏标记。火焰标记要挂在带 `kind: 'fire'` 的 `decor.fireHit` 上，`fireGroup` 本身没有交互标记。
- **2026-12-12 分支作息/季节/CI约定**：猫作息用场景同帧 `getFrameDate()`，sleep/feed 只能在现有路线安全静止处持有，不在跳跃中切姿态；进食只是低头姿态。基础动作→冻结样本也重应用的肢体→作息→互动依次执行，家具队列一次消费、摸猫优先。天气窗景是本地月份离线插画，不能标为实时天气。性能监测读 `getFrameInterval()` 原始间隔，不能读已封顶50ms的动画dt；静态/恢复帧清监测。增强层阴影失效只标脏，主帧在回调后刷新，不另排帧。CI稳定性采样不能依赖固定数量软件WebGL帧，真实帧推进另测；保留96用例及总时限。远端1h26失败无Actions日志，不能称根因已完全证实。
- **2026-12-12 分支表情/访客/光景约定**：`applyCatExpression` 最后采样，只写专用眼睛/眼线/嘴部通道和耳朵X/Z，不改父眼睛闭合、头部或导航。访客纸条文字仅组件内存预览，场景只接收固定情绪，不冒充留言送达或物件发现；关闭/隐藏/离页清空。手动昼夜仅给室内光照采样器传Date副本，不改真实帧时间、猫作息或庭院。场景构造同步onState会回传auto，重建前先捕获UI选择再恢复。合批直接写最终属性缓冲时须与Three参考变换逐元素一致；重扫已跟踪材质的贴图槽，不能因材质Set命中而漏掉后换贴图。离线CPU合批收益不代表GPU首帧或设备FPS。
- **2026-12-12 分支叙事/拍照/留言墙约定**：小日记是访客本地时间和离线月份天气选出的预写虚构片段，不是实时天气、AI或私密手账；打开时替换Date以刷新。拍照只同步重绘当前Three场景并在同任务复制到受限2D画布，再异步编码，不能在首次await之后读WebGL缓冲或开启preserveDrawingBuffer；不捕获DOM/私密弹层，图片上限2048边/200万像素，关闭释放URL。留言墙仅弹窗内存6条/每条120 Unicode字符，关闭/隐藏清空，scene只收固定mood且与纸条共享冷却。菜单方向键不能截走input/select/summary的原生操作。低/中/高档画布预算2M/4M/8M，高档保留2x清晰度下限；面积×DPR²对比不代表GPU内存或FPS。
- **2026-12-12 分支小游戏/访客徽章/窗景量化约定**：记忆游戏固定4对，显式启动且错牌手动盖回，不用倒计时/持久化；关闭、隐藏、离页清空局内牌态，只在真实赢局触发完成事件。成就状态仅保存白名单互动类型、记忆赢局布尔值和实际非空照片生成布尔值，v1 UTF-8 JSON≤2048字节；不能保存文字、照片内容、日期、用户身份、revision，写存储失败继续本页内存体验，清空需二次确认。窗景天气是访客本地时钟驱动的连续离线插画，不是预报；手动室内昼夜参数只控制照明，禁止改猫作息/庭院实际时间。缓慢光照变化只改材质时不上传粒子缓冲；几何维持2绘制对象/64顶点/0贴图并用解析包围球。`measure-nest-weather.mjs` 版本/字节计数不代表GPU执行、显存或FPS。`measure-nest-bundle.mjs` 报告静态闭包及递归可选chunk，gzip使用Node zlib并不代表线上Content-Encoding；修改性能配置前先验证真实bundle的虚拟模块是否被配置钩子捕获，不能留无效runtime grouping。
- **2026-12-12 分支装扮/节日/本页玩法约定**：猫装扮挂在torso，保留逐Mesh cat/dynamic身份，切换只改可见性并标脏阴影；节日无贴图/灯光/碰撞，隐藏主题也由NestScene统一遍历释放，不在增强层重复接管。家具布局仅移动三件已解锁墙面装饰的白名单预设，不改地面家具、碰撞或书架身份。装扮/节日/布局只在本次页面内保留；合影墙最多4张/合计24MB，关闭/隐藏/失效释放URL和照片，拍照仍须同步复制WebGL后再await。猫语是固定创作字幕、最多3句且手动翻看，不是识别或实际语音；排行榜仅本页最近5场真实记忆赢局的匿名尝试次数，刷新/离页清空，不保存身份或跨访客共享。低/中/高阴影边长1024/2048/4096、各向异性1/4/16，额外受实际renderer能力约束，未活动的四相位窗景纹理也须一起限制；节日三种颜色用顶点色合为每主题1网格，保留原绘制对象预算。2M/4M/8M画布预算不变，策略texel量化不代表GPU内存/FPS。
- `device-detection.ts` 按设备能力选 low/medium/high 档位，`AdaptivePerformanceGovernor` 连续多帧低于阈值才逐级降级且不自动升级。`resource-manager.ts` 的 `TrackedResources` 按引用去重并一次性释放全部几何、材质与纹理，见 `tests/nest-resource-manager.test.mjs`。
- **第十一块 Nest（2026-12-12）**：季节小动作只用场景同帧本地日期，在真实静坐且无睡眠/进食/互动时叠加；原地转向虽用 `sit` 动作，不算静坐。不可计入的已见互动 revision 也须消费，避免回前台时补记。固定问候卡只经可信点击和共享反应冷却发送白名单情绪，不处理留言文字。室内光影只改现有材质及窗光贡献；开关不跨页面保存。Pages `_routes.json` 展开资产白名单后受 100 条上限约束，小型伴随面板优先并入已有懒加载路由，不放宽白名单或预算。
- **第十二块前端玩法约定（2026-12-12）**：`sequence` 顺序游戏不映射到 `memory` 胜局、陪伴memory标记或匿名记忆排行榜；真实完成回调必须绑定当前弹窗会话，关闭/隐藏/重建后旧回调无效。装饰商店只读现有目录并经原解锁规则切换，不能通过预览增加解锁、货币或交易状态。访客成就墙只读本机白名单成就，不是共享墙。猫状态只显示固定创作状态，缺少作息getter时显示未知，禁止推断健康/饥饿或增设轮询。
- **第十三块 Nest 约定（2026-12-12）**：成长小笺仅是按访客本地日期挑选的预写虚构章节；窗景手动天气只覆盖现有插画，真实天气样本仍驱动明确启用的窗光联动。访问足迹只在有效真实完成回调后写固定类别，关闭/隐藏/离页清理，绝不接收留言文字或触发猫反应。墙饰预演仅提交现有家具布局/解锁装饰入口，预演本身无副作用；隐藏、关闭与状态变化清空预览。四项均不加路由、场景对象、资源、存储或网络，预算继续沿用既有 Nest/PAGES 上限。
- **第十四块 Nest 约定（2026-12-12）**：猫互动卡是固定预写说明，选择卡片不算完成；二次可信请求只调用现有 pet/wand/yarn 动作，进度仍由当前 scene generation 的真实 interaction revision 记录。节日主题只在纯文字预览后显式确认，日历无自动选择。成就建议只从既有 v1 allowlist 派生，不加进度字段/奖励/事件；装饰比较只显示家具预设已有解锁墙饰的位置差异，绝不应用坐标或绕过父级 setter/解锁守卫。面板切换 token、scene 引用及 generation 共同防止旧子组件回调；隐藏/关闭/状态变化清理预演。无新增路由、场景资源、网络或本地存储 schema，Node/构建不代表浏览器/实体设备验收。
- **第十五块 Nest（2026-12-12，已双推并停止等评审）**：猫互动五期仅在有效当前场景收到符合条件的新真实 interaction revision 后显示固定标签；请求/卡片选择不构成成功，feed/其他互动不变成猫互动回执。回执用固定枚举映射且随隐藏、不适用状态、场景重建/失效和卸载清除；不新增进度事件、存储或网络。节日三期只对既有主题提供当前→拟议图案的纯文字对照，只有可信显式确认提交，不增加场景资源、存储、网络或日历判断；成就三期只读展示由 v1 六项物件标记、记忆胜局和真实照片状态派生的条件清单，明确“四种任选”规则，不增加 schema、奖励或写入。三条聚焦回归14/14、14/14、11/11，合并39/39，0失败/跳过/取消。最终串行 `npm run check` 退出码0：949/949 Node、Worker/Functions 与 Vue 类型、生产构建、92项资源引用缺失/孤儿0、既有性能预算均通过，日志 `output/nest-fifteenth-performance/check-final.log`；仅本地 `%VITE_API_BASE%` 未设置警告。新构建估算首包 gzip JS/CSS 67,200/9,041 B，Nest静态闭包316,164/19,460 B，Nest chunk41,630 B，Three155,078 B，Pages routes97/100；旧 artifact 不能证明精确第十四块 HEAD 基线，故不作增减归因。gzip不代表实际传输/GPU/FPS；未运行Ego/浏览器/实体设备验收。未部署、操作 Worker/D1/生产数据/Cloudflare，未触碰B lane/subhub-worker/错误0005迁移/两条受保护TODO，未合并main。提交 `6a3572a4cf6d23e7c06bd1b772ecac28df372287` 在全绿后创建并向 origin/alt 各推一次；两端远端SHA核实一致且工作区干净，STATUS已更新。本块停止等评审。
- **第十六块 Nest（三期，2026-12-13，已双推并停止等评审）**：猫成长三期从既有本次访问 care 与 memory-win 快照派生固定阶段条件/余下指引；离线天气三期展示固定语义和当前→拟议插画预览，可信二次确认才走现有父级 setter；装饰三期列明现有安全布局采用条件及全部已解锁/收起/未解锁墙饰影响，沿用原 setter 与解锁规则。均无新增进度/存储/网络/场景资源或Pages路由。聚焦55/55通过；初次全量检查暴露5个NestView测试fixture漏登记新静态组件的49个失败，保留日志且未删/跳测试，补fixture后相关集成100/100。最终串行 `npm run check` 968/968、Worker/Functions/Vue类型、构建、92资源引用缺失/孤儿0和现有性能预算通过，证据 `output/nest-sixteenth-performance/`；仅本地 `%VITE_API_BASE%` 警告。Pages routes97/100，首包gzip JS/CSS 67,200/9,041 B，Nest闭包318,080/19,628 B，Nest chunk43,544 B，Three155,078 B；无精确第十五块HEAD重建基线，不作性能差值归因。gzip不代表线上传输/GPU/FPS。未做Ego/浏览器/实体设备验收。未部署、操作Worker/D1/生产数据/Cloudflare，未触碰B lane/subhub-worker/错误0005迁移/两条受保护TODO或合并main。提交 `e3b394e76b12ef1353f5b05378100a9c503e8958` 已推origin/alt各一次并核实双端SHA、工作区干净，STATUS已更新。停止等评审。
- **第十七块 Nest（2026-12-13，已双推并经评审通过）**：猫互动六期仅增加固定请求/回执关系说明与可信取消，不改变动作或真实场景回执语义；节日四期只读列出现有none/spring/winter主题的装饰显隐效果、保持不变项目及显式应用条件；访客成就四期复用v1白名单为已获徽章展示只读完成条件，明确本机记录不代表时间、身份或当前探访。无新进度事件、奖励、schema、网络、scene资源或Pages路由。聚焦与相邻 Nest 集成64/64通过，独立只读审查未发现阻塞。最终串行 `npm run check` 976/976、Worker/Functions/Vue类型、构建、92资源引用缺失/孤儿0及既有性能预算全通过；报告 `output/nest-seventeenth-performance/summary-final.json`：Pages routes97/100，首包gzip JS/CSS 67,199/9,041 B，Nest闭包318,593/19,666 B、Nest chunk44,061 B、Three155,078 B。gzip非线上传输/GPU/FPS；无精确第十六块HEAD artifact基线，不归因性能变化。未做Ego/浏览器/实体设备验收；未部署/生产操作，B lane/subhub-worker/错误0005迁移/受保护TODO不触碰。提交 `7e3ab95ac497c49fa4483bcc66f90721c9125be4` 已向origin/alt各推一次，核实SHA一致与工作区干净，STATUS已更新。停止等评审。
- **第十八块 Nest（2026-12-13，已双推且评审通过）**：猫成长四期展示既有本次访问状态的去重体验摘要和玩耍任选条件；天气四期说明现有离线插画切换条件与影响，可信二次确认前不应用；装饰四期汇总已有白名单墙饰状态和条件。不新增进度/schema/网络/scene资源，不改变场景时钟、猫作息、庭院或原父级setter。聚焦与相邻天气集成51/51，全量串行 `npm run check` 980/980、Worker/Functions/Vue类型、生产构建、92资源引用缺失/孤儿0及既有预算均通过。报告 `output/nest-eighteenth-performance/summary-final.json`；Pages routes97/100，首包gzip JS/CSS 67,201/9,041 B、Nest闭包319,651/19,724 B、Nest chunk45,115 B、Three155,078 B。精确重建第十七块parent `7e3ab95` 后比较增量+2/+0、+1,062/+58、+1,059/0 B；估算不代表线上传输/GPU/FPS。未做Ego/浏览器/实体设备验收。独立只读复审未发现阻塞；补跑串行全量检查980/980、Worker/Functions与Vue类型、构建、92资源引用和既有性能预算通过。提交 `7bb285e2f2ec0244c830f35281a8dc59c248f4bb` 已向origin/alt各推一次，双端SHA核实一致、工作区干净、STATUS已更新。用户已评审通过。
- **第十九块 Nest（2026-12-13，已交付且评审通过）**：互动七期派生现有三卡的请求条件与步骤，旧回执不证明下一请求完成，动作仍走trusted click及原session/generation守卫；节日五期增加选择前可读的none/spring/winter固定目录，展开不预演/应用、不按日历选择；成就五期从同一v1白名单条件快照显示已记录/门槛/余下数，探索仍为六种任选四种。无新进度/schema/存储/网络/scene资源/路由，不放宽预算。聚焦50/50、相邻42/42和独立审查无阻塞；串行 `npm run check` 994/994全通过，类型/生产构建、92资源完整性及既有预算通过，唯本机 `%VITE_API_BASE%` 警告，报告 `output/nest-nineteenth-performance/summary-final.json`：Pages97/100、首包67,199/9,041 B、Nest闭包320,151/19,788 B、Nest chunk45,617 B、Three155,078 B。无精确第十八块HEAD重建基线，不作差值归因；gzip非真实网络/GPU/FPS。Ego/浏览器/实体设备验收仍待办；生产及受保护文件红线不变。功能提交 `cc85c02` 后交付文档提交 `69d0db5ec752d6acb7d89b0d72c1ce9a05b20498` 为双端最终SHA，工作区干净且用户已评审通过。实际每端推送两次，偏离单次要求；后续先完成所有仓库文档再提交并每端仅推一次，最终SHA/推送核验仅更新外部STATUS，不为回填SHA追加提交推送。
- **第二十块 Nest（2026-12-13，已双推且评审通过5b8bb48）**：成长五期复用既有阶段派生下个未满足阶段/缺少条件，玩耍仍任选；天气五期只读四种离线插画目录；装饰五期复用安全布局比较统计已摆放墙饰移动数。查看不预演/应用，不新增进度/schema/网络/存储/scene资源/路由/CSS，父级setter与真实完成规则不变。聚焦64/64、相邻19/19、独立审查无阻塞；串行 `npm run check` 退出0：Node1007/1007、API/Functions/Vue类型、生产构建、92资源完整性及预算通过，唯本机 `%VITE_API_BASE%` 未设置提示。报告 `output/nest-twentieth-performance/summary-final.json`：Pages97/100、首包67,201/9,041 B、Nest闭包320,644/19,786 B、Nest chunk46,109 B、Three155,078 B。无精确第十九块基线，不归因gzip变化；数据不代表线上/GPU/FPS。仓库文档在单次双端推送前一次性完成，推后仅更新外部STATUS。Ego/浏览器/真机仍待验，生产及受保护TODO红线不变。
- **第二十一块 Nest（2026-12-13，已双推且评审通过250fefa）**：互动八期在选卡前只读比较三卡固定说明及当前回执关系；节日六期从原应用清单派生当前→各候选的收起/展示效果；成就六期由同一v1条件快照派生尚缺条件，探索达四种后余下物件仅可选，不要求全六种。展开不选卡/预演/应用，不新增进度/schema/网络/存储/scene资源/路由/CSS，不改变可信操作与真实完成守卫。聚焦67/67、相邻59/59通过；独立只读审查无新增阻塞且另聚焦60/60通过。串行全量 `npm run check` 退出0：Node1017/1017、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0和既有预算通过，仅本机 `%VITE_API_BASE%` 警告。报告 `output/nest-twentyfirst-performance/summary-final.json`：Pages97/100、首包gzip JS/CSS67,203/9,041 B、Nest闭包321,119/19,789 B、Nest chunk46,582 B、Three155,078 B。无精确第二十块HEAD重建基线，不归因变化；gzip非线上/GPU/FPS，自定义renderer事件非浏览器验收。Ego/浏览器/真机仍待验，生产及受保护TODO红线不变。仓库文档推前完成，推后SHA仅写外部STATUS。
- **第二十二块 Nest（2026-12-13，已双推且评审通过8b9f73d）**：成长六期只从既有阶段去重条件派生阶段摘要/余下条件，玩耍任选且无强制游戏；天气六期目录复用原比较/应用模型说明当前到候选的变化及确认边界；装饰六期目录只读展开各墙饰位置影响，未解锁/收起仍不受影响。查看无选择/预演/应用/记账，不增加CSS/路由/scene资源/网络/存储schema/进度。合并聚焦70/70（成长32、天气28、装饰10），相邻19/19通过；三组件CSS及两条受保护TODO不变。独立只读审查无新增阻塞、独立聚焦70/70通过；串行完整 `npm run check` 退出0：Node1023/1023、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0及既有预算通过，仅本机 `%VITE_API_BASE%` 警告。报告 `output/nest-twentysecond-performance/summary-final.json`：Pages97/100、首包gzip JS/CSS67,195/9,041 B、Nest闭包321,516/19,789 B、Nest chunk46,987 B、Three155,078 B；无精确第二十一块HEAD重建基线，不归因变化，gzip非线上/GPU/FPS。Ego/浏览器/实体设备待验；生产与受保护TODO红线不变。仓库文档推前完成，推后仅外部STATUS记录最终SHA。
- **第二十三块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：互动九期只读说明所选卡片的面板资格/不可请求原因，不预测场景接受或完成；节日七期目录复用原清单对照候选应用条件；成就七期下一建议和空态遵循已有分类，分类内完成不等于全部完成，探索仍六选四。查看不请求/预演/应用/记账，不新增CSS/路由/scene资源/网络/存储schema/进度。合并聚焦82/82（互动25、节日30、成就27）、相邻59/59通过；独立只读审查无新增阻塞、冻结后独立聚焦75/75通过。三组件CSS及受保护TODO不变。串行全量 `npm run check` 退出0：Node1038/1038、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0和既有预算通过，仅本机 `%VITE_API_BASE%` 警告。报告 `output/nest-twentythird-performance/summary-final.json`：Pages97/100、首包gzip JS/CSS67,197/9,041 B、Nest闭包321,791/19,789 B、Nest chunk47,265 B、Three155,078 B。无精确第二十二块HEAD重建基线，不作变化归因；gzip非线上/GPU/FPS。Ego/浏览器/实体设备待验；未部署或操作生产，生产与受保护TODO红线不变。仓库文档推前完成，推后仅外部STATUS记录最终SHA。
- **第二十四块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：成长七期显示下一阶段已满足/余下去重条件，玩耍任选且体验顺序不限；天气七期只读候选面板资格与确认条件，隐藏/IME清预演、恢复不重放；装饰七期目录复用原采用清单，零移动不等于已采用，IME开始立即清旧预演、结束后须重新可信选择。无新增CSS/路由/scene资源/网络/存储schema/进度，原父级setter和真实完成语义不变。聚焦76/76（成长35、天气28、装饰13）、相邻19/19，独立审查无新增阻塞且独立聚焦76/76；首轮73/76天气旧断言/事件失败记录保留，修正后全过。最终串行 `npm run check` 退出0：Node1044/1044、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0及原预算通过，仅本机 `%VITE_API_BASE%` 警告；早先中断退出143不计通过。源哈希、三组件CSS及受保护TODO复核不变。最终构建后测量 `output/nest-twentyfourth-performance/summary-final.json`：Pages97/100、首包gzip JS/CSS67,190/9,041 B、Nest闭包322,449/19,788 B、Nest chunk47,929 B、Three155,078 B。无精确第二十三块HEAD重建基线，不归因变化；gzip非线上/GPU/FPS。Ego/浏览器/实体设备待验，未部署/生产操作；其余红线不变。仓库文档推前完成，推后仅外部STATUS记录SHA并停止等评审。
- **第二十五块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：互动十期从同一资格模型派生三卡目录状态，面板资格不等于场景接受/完成，旧回执不证明下一请求；节日八期从原effect清单汇总收起/展示/不变类别，计数不当成Mesh或物件数；成就八期从同一v1条件和分类派生总数/已获/待完成，探索仍六选四，分类完成不等于全部完成。聚焦97/97（互动30、节日35、成就32）、相邻59/59通过；独立审查无新增阻塞且独立聚焦97/97通过。首轮出现Node worker promise pending，当时有其它工作树测试并发但根因未证实；首轮不计通过，原路径被成功重跑覆盖，独立失败日志未留存；最终串行 `npm run check` 退出0：Node1059/1059、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0及原预算通过，仅本机 `%VITE_API_BASE%` 警告。最终构建报告 `output/nest-twentyfifth-performance/summary-final.json`：Pages97/100、首包gzip JS/CSS67,199/9,041 B、Nest闭包322,984/19,789 B、Nest chunk48,452 B、Three155,078 B。无精确第二十四块HEAD重建基线，不归因变化；gzip非线上/GPU/FPS。不新增CSS/路由/scene资源/网络/存储schema/进度，原父级setter与真实完成规则不变；Ego/浏览器/实体设备未验，生产与受保护TODO红线不变。仓库文档推前完成，单次双端推送后仅外部STATUS记录SHA并停止等评审。
- **第二十六块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：成长八期以默认收起的原生details对照既有阶段条件，天气八期由原应用条件派生目录未满足项，装饰八期由同一checklist.items汇总四类墙饰影响；查看不请求/预演/采用/记账，玩耍任选且顺序不限，原setter和真实完成语义不变。聚焦83/83（成长38、天气31、装饰14）、相邻18/18通过；原第四个独立审查无新增阻塞且独立聚焦83/83通过。串行 `npm run check` 退出0：Node1066/1066、Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0及既有预算通过，最终测量 `output/nest-twentysixth-performance/summary-final.json`；Ego/浏览器/设备待验。流程偏差：误启动第五个重复审查代理后立即停止，未改文件且结果不采用，显式启动5个且审查skill另触发一次fork，实际至少6次代理执行，超出最多4要求，已向用户披露；不再新增。无新增CSS/路由/scene资源/网络/存储schema/进度，Ego/浏览器/实体设备待验；生产及受保护TODO红线不变。仓库文档推前完成，单次双端推送后仅外部STATUS记录SHA并停止等评审。
- **第二十七块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：互动十一期折叠候选资格/请求/回执细节，紧凑标签派生原面板资格；节日九期折叠详细效果与条件，保留原清单类别摘要，并在IME开始立即清预演；成就九期逐项标注已获探访徽章的未记录物件为可选，全六徽章规则不变。聚焦互动32/32、节日37/37、成就33/33，独立102/102，相邻21/21通过。串行 `npm run check` 退出0：Node1071/1071，Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0及原预算通过；报告 `output/nest-twentyseventh-performance/summary-final.json`。流程严格3个代理、无嵌套委派/fork skill；协调者直接实现成就。无新增CSS/路由/场景资源/网络/存储schema/进度，生产红线不变；Ego/浏览器/实体设备待验。仓库文档推前完成，推后仅外部STATUS记录SHA并停止等评审。
- **第二十八块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：成长九期从原去重条件展示紧凑已满足/总数并折叠阶段说明；天气九期按原资格/变化/未满足项折叠候选说明；装饰九期从原current/commitId区分当前/条件满足/未满足，不预测有效预演或场景接受。分项89/89（成长39、天气36、装饰14）、相邻25/25通过；独立审查无新增阻塞且独立89/89通过；前两次全量check中断，随后独立Node全套1077/1077通过且未复现yearbook worker pending；最终串行 `npm run check` 退出0，Node1077/1077、Worker/Functions/Vue类型、构建、92资源缺失/孤儿0与原预算均通过，仅本机`%VITE_API_BASE%`警告。报告`output/nest-twentyeighth-performance/summary-final.json`（Pages97/100、首包67,196/9,041 B、Nest闭包323,475/19,791 B、chunk48,946 B、Three155,078 B；gzip非线上/GPU/FPS，无parent重建基线不归因）。严格3个子代理含重启恢复、无嵌套委派/fork skill，协调者直接完成装饰。三组件CSS、原模型/父级setter/真实完成规则、预算/路由/资源/网络/存储/进度保持原样；Ego/浏览器/设备待验，生产及受保护TODO红线不变。仓库文档推前完成，单次双端推后仅外部STATUS记录SHA并停止等评审。
- **第二十九块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：互动十二期把只读目录长说明移入原details，摘要沿用卡名/readinessLabel；节日十期收起长图案说明，候选标签复用原current/enabled；成就十期把长描述/指引放入原details，保留同一v1条件摘要及分类/下一建议。分项107/107（互动33、节日40、成就34）、相邻57/57通过；第三个独立只读审查无已验证阻塞且独立107/107通过，三个script/CSS与规范模型不变；最终串行 `npm run check` 退出0：Node1082/1082、无失败/取消/跳过，Worker/Functions/Vue类型、生产构建、92资源缺失/孤儿0与原预算通过，仅本机`%VITE_API_BASE%`警告；报告`output/nest-twentyninth-performance/summary-final.json`（Pages97/100、首包67,198/9,041 B、Nest闭包323,480/19,789 B、chunk48,947 B、Three155,078 B；gzip非线上/GPU/FPS，无parent基线不归因）。严格3子代理，无嵌套委派/fork skill，协调者直接完成成就。无新CSS/模型/父级setter/真实完成规则/预算/路由/场景资源/网络/存储/进度，生产及受保护TODO红线不变；Ego/浏览器/实体设备待验。仓库文档推前完成，本地全绿后单一提交与每端各推一次，推后只更新外部STATUS并停止等评审。
- **第三十块 Nest（2026-12-13，本地工程验收完成，交付核验见外部STATUS）**：成长十期在原下一阶段summary显示余下条件数与inactive恢复提示；天气十期在实际预演应用清单summary复用原conditions显示满足/总数，不表示已接受或应用；装饰十期把原effectCounts移入位置影响summary，保留独立采用条件，无重复计数行。分项101/101（成长41、天气46、装饰14）、相邻25/25通过；独立只读审查无已验证阻塞且独立101/101通过。全部代理退出后最终串行`npm run check`退出0：Node1094/1094、无失败/取消/跳过，Worker/Functions/Vue类型、构建、92资源缺失/孤儿0与原预算通过，仅本机`%VITE_API_BASE%`警告。测量`output/nest-thirtieth-performance/summary-final.json`：Pages97/100、首包67,196/9,041 B、Nest闭包323,536/19,788 B、chunk49,008 B、Three155,078 B；Node gzip非线上/GPU/FPS，无parent基线不归因。严格3子代理、无嵌套/fork skill，协调者直接完成装饰；script/CSS、规范模型、父级setter/完成规则、预算/路由/资源/网络/存储/进度及保护TODO不变。Ego/浏览器/设备待验，生产红线不变；文档推前完成，本地全绿后单一提交且每端各推一次，推后仅外部STATUS更新SHA并停止等评审。
- `src/nest/` 内部相对导入一律带 `.ts` 扩展名（`tsconfig` 已开 `allowImportingTsExtensions`），否则 Node 的 ESM 解析器无法直接加载模块做测试。Node 的类型剥离不支持构造函数参数属性，字段须显式声明并赋值。
- **第十块 Nest 访客功能**：陪伴养成、图鉴、留言均仅访问内存；留言关闭/后台/离页清空，不能触发站主通知或猫反应。天气窗光仅离线季节插画辅助、只改自动室内窗光；合成昼夜音乐必须可信点击启动且暂停后需再点击恢复。完成事件进度只用当前有效场景 generation 与真实 interaction revision，菜单点击和旧场景异步回调不得记账。Node/构建验收不等于 Ego、浏览器或实体设备验收。
- 修改后除了构建，需检查庭院和屋内的桌面、窄屏、横屏截图及非空画布像素，并验证缩放方向、还原、电视、灯光、双指防误触、减少动态效果和离页清理。
- 将本地截图或图片交给图像模型/视觉工具前，先运行 `npm run image:prepare -- <图片路径>`，只传递生成的 JPEG；脚本会验证可解码且不超过 750,000 字节。`nest-shot.mjs` 与 `nest-visual.mjs` 自动生成该查看版；视觉回归像素比对仍使用原始 PNG。
- 户外漫游站点（garden/swing/bench）由 `isGardenSpot` 走 `far` 视图 walk 模式，碰撞用圆形距离（岛半径 3.85、房子盒、长椅旋转盒、秋千立柱/座位、**build-garden 产出的障碍物表**：花坛/栅栏/花盆/灯笼）；门廊台阶是有意可行走的低平台，`tests/nest-room-garden.test.mjs` 锁定了这条门前路。花园站点的过渡请求与室内一致并队、同站点不重播（缺一不可，两类行为都有测试）。
- 室内点户外物件（树/秋千/庭院灯/风铃/长椅）先 `visit('garden')` 走出房间再 `pendingInteraction = kind` 落地执行原交互；visit 内部会清 pendingInteraction，必须在其后赋值。
- **卡通麦麦（2026-12-12 分支改造，未部署）**：`build-cat.ts` 采用暖白/浅灰斑、梨形坐姿、大三角耳和 Toon 材质，取代写实 SDF/毛发丝/预烘焙；旧 `cat-surface/fur/bake/features` 与 `bake:cat` 流程已退役。模型几何使用房间单位，root scale 专供动画，不能用固定 root 缩放适配。head/tail 是 Group，眼睛独立 Group，耳朵保留 `baseRotationZ`、头部保留 `baseY`。尾巴绕 y 轴横摆而非 z 轴穿过坐垫；所有可拾取部件保留 cat 身份与 dynamic 标记。渐变纹理按实例创建并随材质资源回收，不能全局复用被释放的纹理。历史照片与写实模型性能证据仅为历史，不适用于新版；Ego 不可用时须明确标记浏览器与六机位基线待验，不能放宽容差或伪造重录。
- 树冠 `kind: 'tree'` 且 `dynamic: true`（摇树动画要单独转树冠，不能入静态批），`clickThroughFor: ['swing']` 保留秋千拾取穿透；`activity.tree` 驱动带相位差的轻摆并标脏阴影。户外交互的 hover 文案同步 `NestView` 的 `labels` 表。
- 猫待机呼吸/摆尾的影子按累计形变阈值标脏（scale 0.006 / tail 0.05 / attention 0.06），不要改成常驻 24Hz 重绘。Sprite 的 geometry 是 three 模块级共享单例，track/dispose 都要跳过。

## 2026-11-10 全盘审查

- Worker：`/api/couple/moments` 列表默认 50 条/页（上限 100），后台全量遍历走 `coupleListAllMoments` 小页翻页（images 列是 data URL，单次大响应会打爆内存）；`/api/posts` offset 封顶 10000；`/api/status` 边缘缓存 key 只由 origin+path 构造（query 留在 key 里会被 `?i=$random` 逐请求击穿）；DELETE 文章/留言对不存在的资源返回 404；管理令牌可编辑任意作者的文章（与 DELETE 同权，归属保持原作者）；头像字段（couple_profile.avatar1/2 与 site_settings 镜像列）复用动态图片白名单校验（`avatarImage` helper），**只校验有权限写入的字段**——越权字段保持"忽略不拒"，别把整个请求 400 掉。
- 新迁移 `0004_post_author_index.sql`（posts.author 过滤索引，0003 的遗漏），线上需手动执行；本地用 `npm run db:migrate:author-index:local`。
- 前端：`useCoupleProfile` 有 revision 守卫（与 useSiteSettings 同款），apply/refresh 递增 revision 使在途 GET 作废，回包不得无条件覆盖——否则后台保存后整会话显示旧档案。`fetchJson` 对 204 按无效数据抛错（所有调用方都假定有 JSON body）。`v-reveal` 挂载只入队，下一帧统一读几何再分流首屏/观察器（v-for 逐项"写类名→读 rect"是 N 次强制布局）。
- 两个后台登录不再一损俱损：/admin/love 鉴权通过即置 loggedIn，三份数据 `Promise.allSettled` 并行拉、失败按区块提示；/admin 的身份探测（coupleCheckAuth）失败重试一次后按管理员视图降级，服务端写入仍按真实令牌过滤。
- 拖图片容器的 `@drop` **不能带 `.prevent` 修饰符**（会挡掉文本拖放进 textarea），handler 内部确认是图片文件才 preventDefault；头像 input 读完必须重置 `value=''`（失败后重选同一张图才触发 change）。AdminView 系统设置表单对 coupleProfile 晚到同样重预填（守卫：baseline 未被用户改动才重填）。编辑器加载中（editorLoading）禁用输入与列表按钮。
- /nest：悬停拾取每帧最多一次（pointermove 只记最新坐标，rAF 里做 pick），猫毛 SkinnedMesh `raycast = () => {}`（拾取走外壳，几万根毛不参与射线测试）；秋千相位独立累加（swingPhase += dt*2.4），不能从剩余时间反推（续期会瞬跳回竖直）；尘埃可见性同时受 postEffects 门控（降级后别冻在半空）；壁炉 hover 兜底指到 firePatch；帧循环共用一个 clockDate（同帧 gardenTime 与时钟各取一次）、时钟按分钟粒度更新——**场景里的"当前时间"必须走 `new Date()` 构造器，禁止改用 `Date.now()`**：nest-visual 的冻结时间正是靠覆写 Date 构造器实现，绕过它会把白天光照烤进对比图（全部机位 20%~50% 假差异）；WebGL 探测 memoize；猫壳预取 3s 超时回退现场烘焙。
- 构建资源：UI 头像用 `public/avatar-240.webp`（5.7KB，显示尺寸只有 96px），avatar.jpg 只留给 og:image 分享卡；index.html 有 `%VITE_API_BASE%` preconnect（.env.* 注入）与 apple-touch-icon；manifest 补了 192/512 位图图标；_headers 补了 favicon/头像/图标/manifest 缓存；clean-dist 在 rmSync 后补 PowerShell Remove-Item 兜底（实测 ZCode 沙箱里 node 的 rmSync 会报成功但文件原封不动；句柄锁则靠间隔重试），清不掉仍报错拦构建（残留陈旧 chunk 曾把部署包堆到 9.4MB）；check-site-dist 反查孤儿产物 + public 关键资源点名存在性 + 引用数下限断言。
- 服务器遗留：`vite preview` 之类手动起的预览进程会锁 site-dist；night-watch（30 分钟一轮 check）与其他手跑 check 并发时双方会在 clean-dist 撞车、看护按设计"失败即醒"退出——手跑 check 前先确认它在不在跑。

### 第二轮复查追加（同日）

- **avatarImage 必须放行站内相对路径**（`/avatar-240.webp` 这类 config 兜底头像要能提交）；两个后台只提交**用户改动过的**头像字段（对比预填基线），预填兜底值原样提交会被白名单拒掉或顶掉镜像——表单基线用 `settingsBaselineFields`/`profileBaselineFields`，保存成功后同步刷新。
- **useCoupleProfile 的 pending 必须带 revision 代际**：refresh 递增 revision 后，旧代际在途 GET 不能复用（回包会被守卫丢、refresh 变静默 no-op 无重试），要作废另起；finally 清理用 `{revision}` tag 判身份，别让 promise 在自身初始化器闭包里自引用（vue-tsc TS2454）。useSiteSettings 无 refresh 路径所以没这个问题。
- 动态发/删走**本地插入/过滤**（coupleCreateMoment 返回 id），不再全量重拉——逐页翻全量会把 composer 锁死数秒。
- moments limit 上限 20：images 单条最坏 1.6MB，条数×字节要给 D1 单查询 50MB / isolate 128MB 留余量。**体积预检只拦 `transfer-encoding: chunked`**——Node undici 的 Request 不带 content-length 头（Fetch 规范禁止头），按"缺 content-length 就 411"会误伤测试与合法无身体 PUT。
- couple_profile ↔ site_settings 镜像双写走 `DB.batch`（隐式事务+省一次往返），测试夹具的 DB mock 已补 batch。
- 批交互标记必须**逐 mesh 写**：batch-static 只认 mesh 自身 userData，只标 Group 的子件会被并进无交互批、原 mesh 又被移出场景，长椅的点击/悬停曾因此全失效（门的标记就是逐 mesh 写的，别再犯）。
- 窗帘明暗联动在帧循环里 approach（applyView 只在切视图时算一次）；性能降级链里尘埃步骤必须排在 postEffects 之前（否则是空转一级）；增强层被关闭时也要消费猫互动情绪（否则重开后陈旧情绪一次性回放）；漫游 x 向边界留身体半径（墙内表面 ±3.99，near=0.04 贴墙会裁穿）。
- TodosView 回车提交判 `isComposing || keyCode === 229`（中文输入法上屏会触发 keyup/keydown.enter），全站统一 keydown + 守卫；删除按钮同 toggle 加防连点集合。
- router：hash 锚点彻底找不到时回顶（`return false` 会继承上一页滚动位置）；savedPosition 恢复前先等 `.markdown img` eager+decode（2.5s 上限）——懒加载图片无尺寸占位，文档没撑高时坐标被钳制、恢复必漂移。
- drop 防导航：非图片拖放且目标不是 textarea 时才 preventDefault（容器空白处拖入链接会带走页面）。
- wrangler.jsonc：`observability.enabled` + `workers_dev: false`（workers.dev 国内不可达）；DEVICE_TOKENS 注释格式已修正为 `{tangwz}-{pc|phone}:令牌`。公开 GET 缓存调优（给 profile/settings/dates/wishes 加 max-age）评估后**有意不做**：写后立刻读的管理流会命中浏览器缓存显示旧数据，D1 读额度又不值钱。

## 浏览器自动化约定（2026-11-15）

- **浏览器自动化一律用 ego（ego-browser skill / ego lite），不用系统 Edge**：Edge 自动更新（2026-11-15 .46→.60）让光栅化整体微移，六机位视觉基线一次性漂移 19%~32%（可复现、与机器负载无关）。
- **test:visual 已 ego 化**：`ego-browser nodejs` 捕获（`scripts/visual-ego-core.mjs`：page.cdp 注入冻结时间/固定视口 750×485/粒子冻结/act/强制渲染/截图）+ `scripts/visual-compare.mjs`（普通 Node + sharp）做像素比对与模型查看版压缩，两阶段独立进程。
- **ego 的 Node 运行时加载原生模块会直接崩溃**（sharp/libvips → "NodeRuntime disconnected"，实测无栈）：ego 脚本里禁止引入任何原生依赖，图像处理必须在普通 Node 进程做。
- ego stdin 脚本以 **ego 安装目录为模块根**：相对导入/裸导入全部失效，也不继承 shell 环境变量——入口（`scripts/visual-ego.mjs`）用 `pathToFileURL` 绝对导入仓库模块，`REPO` 常量在仓库移动时需同步改。
- **test:visual 只在本机跑**（CI 无 ego，workflow 已移除该步）；test:browser（Playwright，需要 route 拦截与 axe，ego 无法替代）用 Playwright 锁定版 Chromium（版本随 package.json，不自动更新），CI 已加 `npx playwright install chromium`。
- ego lite 应用更新后若全部机位出现**均匀小差异**（几何不动、整体几个灰阶），属渲染器版本微移：`npm run test:visual:update` 重录基线即可。

## 出行、回忆册与订阅（2026-11-22，已上线）

- `/trips` 与 `/memories` 均独立懒加载，入口在 `/love`，Pages 元数据为 `noindex + no-store`、robots 排除且不进 sitemap；前端诊断排除两路由及 trips/places 私密请求。页面根保持 `position: relative; z-index: 1`，避免被固定背景层盖住，DOM 可操作不代表截图可见。
- `worker/src/couple-travel.ts` 承接 `/api/couple/trips` 与 `/api/couple/places`，全部读写鉴权，响应一律私密。行程两人共读共改、创建者可删，足迹两人共读、创建者可改删；更新和删除带 `version`，陈旧版本返回 409。仅允许一个 planning 行程；每项准备事项仅导入一次，归首次操作人，清单导入与已完成行程归档均原子且幂等。照片每条最多 4 张，沿用 400,000 字符限制。
- 旅行目录 offset 按服务端条数推进，不能用去重后的本地长度；锁定取消加载也必须清除 authenticating。401 保留本页内存草稿，含旅行归档正文和照片，只允许原身份续编，并保留原行程关联。普通锁定、换行程、换标签或离页先检查未保存输入。
- `0007_couple_travel.sql` 只添加表和索引，依赖既有 `nest_journal`、`couple_todos`；普通本地库、独立合成 QA 库和生产均已应用。生产迁移前已备份并在恢复库连续两次执行迁移，旧表行数不变；迁移后新表/索引与外键检查通过。现存未跟踪 `0005_auth_rate_limit.sql` 是其他批次文件，本轮未执行。
- 年度回忆册由用户点击读取三册摘要及动态，每次每来源 20 条；只筛选已读取范围内的年份，最多手选 20 条。生成预览才读取所选书页详情，读取来源时禁用勾选；锁定、401、卸载取消并清空私密数据。导出自包含 HTML 仅含有效内嵌位图，外链照片不请求且提示遗漏，正文转义，导出 CSP 禁止脚本和网络。打印使用隔离 iframe，测试验证调用和文档准备，不冒充实体打印。
- RSS/Atom 固定取 40 篇 published 摘要，禁止带正文或草稿；Worker 与 Pages 支持 GET/HEAD，写请求 405。Pages 固定代理可信 API，不转发用户凭据；Vite 开发代理本地 8787。资源检查仅将两条动态 feed 路径排除静态文件清单，其实际响应由 Pages 集成验证。
- 本地验收证据 `.tmp/features-finish-20261121/`；Node 测试 168/168、工程检查、独立真实本地 Worker/D1 与 Ego 单页流程、回忆册四视口和 Pages 集成。用户授权后 Worker `63909e42`（100%）、Pages `e067ad71`（源 `c1373eb`）已发布，37 项线上检查、14 个资源哈希、真实官网 Ego 单页/手机验收通过，证据 `.tmp/features-release-20261121/`；未做生产内容写入或完整 headless 套件。使用与接口文档见 `docs/TRAVEL_AND_YEARBOOK.md`，精确版本/备份/回滚见 `DEPLOYMENT_REVIEW.md`。

## 已知运行边界

- 设备状态读 Worker `/api/status`，需要设备端定期上报心跳；API 失败或当前身份无返回条目时回退 `config.devices`，不能把兜底当作已验证在线状态。
- 天气用 Open-Meteo（免 key）。城市解析顺序：系统设置里显式保存的城市 > IP 自动定位 > `config.city` 兜底。IP 定位走 Worker `GET /api/geo`（Cloudflare 边缘 `request.cf`，无授权弹窗、免 key），cf.city 英文名经 Open-Meteo geocoding 换中文显示，IP 记录缓存 localStorage `tangwz:geo-ip` 6 小时；IP 模式直接用边缘坐标查预报跳过 geocoding。天气缓存 key 按城市隔离，30 分钟。

## 2026-12-04 CSP and Core Logic Review (Released with af04edf)

- `functions/_middleware.ts` keeps enforced CSP unchanged. Report-Only script-src permits the exact Cloudflare Insights beacon path and its version subpaths; `connect-src 'self'` already permits same-origin RUM. A sampled `/tangwz` browser response carried an additional Cloudflare Report-Only policy; its notices are separate from the repository policy. Do not change Cloudflare security settings as part of an application-only fix.
- Couple admin moments are revision-guarded against both stale initial lists and duplicate insertions. Profile saving waits for successful load; failed loads can retry without losing edits. Login/auth loading is session-scoped and reset promptly on logout.
- Legacy Worker JSON bodies are capped at 4,500,000 actual bytes even when Content-Length is absent or understated. Published post listing offsets above 10,000 return 400/no-store; a capped page can still truthfully report `hasMore`.
- The initial local verification was 279/279. The subsequent deep-regression batch passed 324/324 and was released with explicit user authorization; final production evidence is in `DEPLOYMENT_REVIEW.md`.

## 2026-12-04 Deep Regression and Release

- The user authorized release from the linked deep-regression chat. The target is this repository, `D:\博客\zcode`; `D:\博客\codex` is a separate non-Git working directory.
- Admin identity-probe failures use an unknown identity and cannot restore, overwrite or erase administrator drafts. Editor loads, image conversion, avatars, saves and deletes are scoped to their originating session; duplicate deletes are suppressed.
- Couple admin dates and wishes preserve IME composition, avatar selection is revision-guarded, and pending actions are reset on logout. Todos lock/reset and travel paging/deletion have matching session or busy-state guards. Relative avatars reject network paths and dot segments; binary uploads enforce actual streamed bytes.
- The final committed source and CSS passed 324/324 plus types, build, 54 resource checks and performance budgets. Built Pages passed five authenticated synthetic routes at 1440x900, 320x568 and 812x375. Native travel discard acceptance/rejection and todo lock/re-unlock as the other author passed without business writes. The 320px couple-admin action labels each occupy one line; final build and release evidence is in `DEPLOYMENT_REVIEW.md`.
- Worker `b1a32155-df20-44a5-a1b2-0bc2909b18f1` and Pages `f4b36189-382a-42bf-8203-d4b0d0e8e31f` are live. No database migration, Cloudflare security setting change or synthetic production content write was performed. Preserve the unrelated `docs/OPERATIONS.md`, `scripts/visual-ego-core.mjs` and `worker/migrations/0005_auth_rate_limit.sql` changes.

## 2026-12-04 API Security Fixes (Released 2026-12-05)

- The user authorized repairing the security findings and selected additional API issues. `worker/src/index.ts` now saturates the atomic D1 rate counter at its cap, fails closed without a returned row, and prevents old requests from rolling a newer minute backwards. A DB-scoped WeakMap holds at most 2048 known rejected IP/category keys for the current minute; successful requests still consult D1. Cache eviction or another isolate cannot bypass the SQL cap.
- `/api/status` caches public data once per host/path without query or Origin. Cached responses have no CORS headers; a response copy receives the current request's CORS headers, including on cache hits. Do not restore per-preview-Origin cache keys, because preview origins are unbounded.
- Anonymous `POST /api/guestbook` now requires application/json (charset allowed), returning 415 before reading other media types. This prevents browser-simple cross-site submissions; it does not turn the intentionally public message endpoint into an authenticated API.
- `package.json` only overrides Miniflare's ws with the existing pinned root ws 8.23.0. The old nested 8.21.0 package was removed by npm install; Wrangler/Miniflare versions were not changed. Full and production-only npm audit results are zero known vulnerabilities. Miniflare HTTP/WebSocket and actual Pages Functions compilation passed; already-running development processes need a normal restart to load the new dependency.
- Three new API security test files add 23 cases, including 38 protected routes tested anonymously and with invalid credentials, ownership/version boundaries, saturated/concurrent counters, minute rollover and bounded rejection eviction. The security batch's `npm run check` passed 347/347 and isolated Miniflare/workerd + ephemeral D1 requests passed; final release check after the device cache fix passed 348/348. Results are `.tmp/security-api-20261204/results.json`. Worker `634ff59e` and Pages `ef1b2978` are live. No migration or production data write ran. Original findings and remediation are in `security_best_practices_report.md`; browser plaintext drafts/tokens and Report-Only script CSP remain documented hardening boundaries. Production status responses also showed a 4-hour cache HIT; the frontend now bypasses browser caching, while Cloudflare's configured cache policy remains unmodified for separate review.
