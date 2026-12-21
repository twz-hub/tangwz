# 主页与博客视觉升级（B lane）

## 范围与节奏

- 工作区：`tangwz-b`；分支：`wz/claude-tangwz-b-20261212`；起点：`de52222`。
- 第 1 块个人主页升级 `c6ba961` 与第 2 块博客发现／阅读 `64ee5d3` 均已完成、推送并通过用户评审。第三块继续文章目录／图片交互、搜索历史与发现引导、CSS 预算瘦身及主页一致性；不包含其他公开页或 Nest。
- 第一块四个并行子任务分别独占 HomeView、HeroCard、SiteList、style.css。第二块四个子任务分别独占 BlogListView、BlogPostView、博客共享组件／style.css、新增行为测试；主会话负责文档、整合、全量检查与提交推送。
- 常规边界不改 Nest、Worker、Functions、依赖或配置；早期块不涉及管理页。Block93 按最新用户授权仅在既有 `AdminView` 登录后增加主页工具入口，文章编辑、登录与系统设置流程保持原样。不把 B 合入 main、不部署、不迁移或写入生产数据、不改 Cloudflare 规则。

## 设计决策

### 保留身份感，而非重做成后台面板

保留昼夜背景、Pacifico 签名和飘线、无卡片外壳的个人介绍、单色 SVG 站点入口。头像、名字、标语与社交链接仍以现有配置及设置兜底链为准，不生成虚构个人简介，也不新增配置字段。

**Block93 访客主页基线更正：** `/tangwz` 与 `/lixq` 只呈现原主页结构：顶部共同主页／个人切换／极简工具栏、人物信息与已配置社交、设备、时间天气、各自配置的六个站点入口及一行页脚。Lixq 当前没有已配置社交链接，不代填。访客页不再提供最新文章、时间线、外观或排序设置、可选工具、足迹及额外目录。

后续增加的主页发现和本机体验并未删除：由人物名字本身链接到既有 `/admin` 鉴权后出现的主页工具入口，入口点击后才动态加载管理面板。该区保留三条公开文章摘要与本地排序、显式加载的有限公开动态、外观／快捷入口偏好、可选媒体工具与本机足迹；作者口令只对应本人的配置，管理令牌可选择本机个人上下文。路由中的 profile/view 值只是本地偏好提示，不授予权限。旅行与年度回忆仍由既有 Hub 命令面板及情侣空间入口访问，而非移动到站主管理功能。

### 作用域隔离

`src/style.css` 只添加 `.home-page` 内的 `--home-*` 变量，不覆盖 `:root`、共享玻璃基类或 Nest 的规则。不加入新字体、外部资源、UI 库和常驻动画。桌面仍为两列等宽与 96px 列距；窄屏自然堆叠，极简模式继续复用原状态，不另起存储。

### 文章发现的数据边界

使用现有 `fetchPosts` 公共摘要接口，一次只取首批少量摘要，不加载 Markdown 正文、不遍历后续分页。该接口不提供作者筛选，因此清楚标为共享博客，展示实际作者，不能把它说成当前个人的最新文章。

加载、空目录和暂时不可用分别显示真实且友好的状态；失败不影响主页导航。该有限发现现由 `/admin` 内明确打开的本机工具面板提供：仅当面板处于有效身份且可见时请求，重试也明确触发；切换身份、收起／失去权限、隐藏页面或卸载均取消请求并丢弃迟到回包。访客个人主页冷访问不请求文章或动态。

原桌面双列／96px 间距、自然高度与手机配置入口保留在简化主页；管理区是单独面板，不再占据访客版布局。任何新的页面高度、响应式或可访问性验收仍须实测，不能从 CSS 算式推断通过。

### 动效与可访问性

保留原有入场设施、鼠标倾斜与明确的键盘焦点；动效用于一次性引导或交互反馈，不使用签名常驻流光。头像继续使用统一 Lightbox。保留减弱动态效果、触屏、长文本换行和外链提示。

## Block115：文章分享卡换行不再浪费分隔空格（2026-12-21，最后一块，本地验证中）

- 仅深化现有显式打开的文章分享卡。原码点折行把满行后的规范化分隔空格放在新行开头，导致 `ABCD EFGH` 在宽4／2行时错误生成 `ABCD／ EF…`。helper现在只在空的新行跳过该空格；保留行内空格、原空白规范化、码点完整性、真实 `measureText` 宽度、行数和省略号规则。公开metadata与卡片外完整文字不改，不新增访客面板、站主入口、请求、存储、依赖或路由。
- 新增5项回归覆盖7种空白、行内空格／空值、2／3行精确容量、真实超长、省略号、非BMP码点、比例宽度和32组容量组合；实际 `drawBlogShareCard` 的1200×630画布、标题／摘要 `fillText` 和PNG编码亦检查。未改helper时新增5项全部预期失败；修复后SEO＋文章预算源测试 **22总／21通过／1既有fresh-build gate skip／0失败／0取消／0todo**。实际canvas是确定性测量桩，不是系统字体／浏览器像素或真实下载验收。
- Stage10源及fresh-build manifest门禁增加分享卡必须是文章显式动态入口、JS／CSS不进任一冷路由的断言；不把helper移进BlogList冷路径，不提高74,500 B cap，也不改Nest shell＋deferred experience的54,000 B限制。唯一计入fresh串行 `npm run check`退出0：Node **3,268／3,260通过／8既有build-gated skip／0失败／0取消／0todo**，Worker／Functions类型、heap1536 MiB vue-tsc、构建、资源和原预算通过；Node并发1／heap768 MiB。同一fresh build六门禁 **113/113**（7／24／71／4／4／3），各0失败／取消／跳过／todo；**732源／231产物**指纹匹配。BlogList冷gzip JS／CSS **74,192／7,101 B**（cap余308 B），Nest shell＋deferred experience **1,687＋48,546＝50,233／54,000 B**，Article冷JS／CSS **76,051／7,092 B**。保留318条Vue fixture warnings与本机API变量提示，不称零warning。
- 过程偏差：显式2次只读workflow代理（勘察／独立源码复审）；第二个复审代理自行调用 `code-review` skill，skill forked execution再启动1个代理，实际3次执行，超出用户≤2严格上限1次。复审结果无本块变更的已确认缺陷；嵌套skill的低级别单pass报告指出keycap／ZWJ emoji按码点跨行是helper原有局限，不是本块引入，未扩展范围修复。不再启动／恢复任何代理。测试串行、Node heap768 MiB、vue-tsc heap1536 MiB，不等释放通知或连续静默，不干预其他工作树。Ego不可用；本块未运行真实浏览器／视觉／Axe／读屏／实体设备验收。范围严格5路径，775个baseline tracked中770范围外文件和此前文档历史、两条受保护生产TODO未改；禁用迁移不存在／未执行，有限凭证模式扫描新增命中0（非完整secret audit），`git diff --check`通过。仅本地全绿后单一署名提交、origin／alt各仅push一次，专用SSH key＋固定known-hosts认证ls-remote并更新外部STATUS后直接退出，不再开新块；不合并B→main，不部署或操作Worker／D1／生产数据／Cloudflare／Nest／其他lane／subhub-worker，两条受保护生产TODO和错误迁移不变。

## Block114：朗读声音身份与显式失效恢复（2026-12-21，本地工程验收完成，交付核验见外部 STATUS）

- 既有 `BlogReadAloud` 只在明确打开文章朗读时加载。本块不改访客BlogList／Home布局或隐藏站主入口；只修声音列表重排后数字下标指向另一声音的问题。选择保存 `voiceURI／name／lang／localService` 元组，`default` 标记变化不改变身份；同一身份的新平台对象可供后续段落使用，一次run固定语速，选择控件在run期间保持禁用并有handler保护。
- 每次开始、下一段、暂停／继续与有效跳段前重验当前最多100项平台列表。明确选择的声音缺失、元数据或服务标记变化、重复身份无法区分或枚举异常时停止自有speech并使旧回调失效；原控件给不可用占位、禁用开始与一个polite状态提示。声音再次出现不自动清除失效，必须明确选择；系统默认仍可显式选用并保留可能使用在线服务的说明。本机标记来自浏览器，不声称验证语音引擎完全离线。无新增存储、请求、轮询、依赖、路由、主页面板或场景资源。
- 新21项回归编译实际SFC与inline template，用原生selector的真实change handler及按钮／range事件，覆盖目录重排／voice object替换、run绑定与暂停／跳段、idle／playing／paused丢失、身份四字段变化、重复与枚举失败、没有voiceschanged时的交互重验、引擎voice-unavailable要求重选与普通错误重试、默认显式恢复、100项窗口与卸载迟到回调。与既有Stage8朗读和Stage10文章门禁源测试合计 **33总／32通过／1既有fresh-build gate skip／0失败／0取消／0todo**；隔离Block113基线的两个重排回归均预期失败，未替换跟踪源码。产物门禁补充朗读JS／CSS是明确动态入口且不进入任何冷路由。SpeechSynthesis／DOM指令为确定性桩，不是实际浏览器语音、读屏或实体设备验收；Ego不可用且未运行这些验收。
- 独立只读源码复审指出引擎报告 `voice-unavailable` 后仍允许普通重试、未要求重选的遗漏；协调者已直接修正并加回归，默认模式及其他引擎错误继续原普通重试。修正后完整 `npm run check` 唯一合格attempt3正常退出0：Node **3,263／3,255通过／8既有build-gated skip／0失败／0取消／0todo**，Worker／Functions类型、显式heap **1,536 MiB**的vue-tsc、构建、资源及原预算通过；Node并发1／heap768 MiB，保留 **318条Vue fixture warnings**和本机API变量提示，不称零warning。同一构建六门禁 **113/113**（7／24／71／4／4／3）、均零失败／取消／跳过／todo；**732源／231产物**指纹完整匹配。BlogList冷JS／CSS **74,194／7,101 B**（JS在74,500 B上限下余306 B）；Nest主壳＋deferred experience **1,688＋48,546＝50,234／54,000 B**。文章冷JS **76,048 B**，朗读模块经明确动态导入、不进入任何冷路由；预算未放宽。Attempt1为纳入review修复主动停止且不计通过；attempt2超过旧600秒包装器限时，期间观察到另一工作树检查并行、未干预对方；attempt3增加子进程超时后完成且各门禁正常。同fresh build六门禁中相关Gate Post **4/4**通过；全量里既有的build-only Node skip保留，不视为全量未通过。全量保留 **318条Vue fixture lifecycle warnings**及本机API变量未设提示，不称零warning。
- 最终聚焦 **33／32 pass／1既有fresh-build gate skip／0 fail／0 cancelled／0 todo**，21项新增回归；复审缺口有直接修复和回归，但没有第三次独立审查。严格两次只读workflow执行、无嵌套；权限限额已用尽。6路径范围审计通过：774个baseline tracked中769范围外不变，既有文档历史与两条受保护生产TODO原文不变，错误迁移不存在／未执行；新增有限凭证模式扫描命中0（非完整secret audit），`git diff --check`通过。SpeechSynthesis／Vue内存renderer非真实浏览器或实际语音服务／读屏／实体设备验收，Ego不可用。
- 串行fresh验收Node并发1／heap768 MiB、vue-tsc heap1536 MiB；不等其他lane通知或连续静默、不干预进程。访客主页简约／隐藏写博客入口，不改BlogList功能／Home结构／Worker／Functions／Nest／其他lane／subhub-worker；不合并B→main、不部署或操作生产／Cloudflare。最终署名提交、双端各仅push一次、per-remote key＋固定known-hosts认证 `ls-remote` 与干净树核验后，只更新外部STATUS并停等评审。证据 `output/block114-final/`。

## Block112：冷 JS 减重与空态建议键盘恢复（2026-12-21，本地工程验收完成，交付核验见外部 STATUS）

- 先重建精确Block111 HEAD的冷闭包基线 **74,499／7,119 B JS／CSS**，将未命中时的已加载标签／专栏／系列建议计算和列表迁入原已懒加载的 `BlogListEmpty`。纯提取后实测 **74,084／7,058 B**（JS减415 B）才深化交互；源码冻结的最终fresh build为 **74,106／7,100 B**（JS减393 B）。**74,500 B**硬预算未改，本块至少减300 B的目标≤**74,199 B**；口径为入口与BlogList静态依赖并集逐文件gzip，不含动态后代，非线上网络或设备性能。
- 子组件直接复用canonical `suggestLoadedBlogFilters`，不新增另一套排名；仍只用已加载摘要，最多五项，收藏模式只传已加载收藏facet，读取不可用时隐藏未核实建议。保留80字符／Unicode边界、原标签／合集筛选选择和父级归档清理。列表仍为原 `.state` 内空态说明的兄弟，不包进窄容器；父侧栏计数样式已按复审恢复，子组件48px目标与focus-visible独立保留。
- 原生建议按钮新增有限上下键与Home／End首尾导航，Escape通过原edit事件返回搜索框；只移动焦点、不环绕／选用，IME、修饰键及已处理事件不接管，Enter／空格／Tab保持原生。实际选择仍发给既有父handler，桌面返回搜索框、手机收起筛选并回持久筛选按钮，不写搜索历史／存储或请求额外数据，不增加主页显眼面板或露出写博客入口。
- `BlogListEmpty` loader失败复用本实例可选工具错误标记路径，仅提供局部恢复文字；原搜索和清除全部筛选仍可使用，显式重挂载可重试，不自动循环。真实运行时错误仍由实际ErrorBoundary处理；卸载后的迟到导入不恢复界面／焦点。既有其他工具行为不变。
- 聚焦 **105/105**，0失败／取消／跳过／todo。新增实际编译父／子模板、可控异步loader与真实ErrorBoundary的Vue内存renderer集成，覆盖延迟加载、动态收藏facet、读取不可用、兄弟结构、键盘边界／IME、双端焦点、失败后重挂载与卸载竞态、运行时错误区别及Unicode边界；手工prop helper不再是唯一集成证据。新增Stage10产物断言检查原动态import边和建议代码／CSS不进入冷闭包。未运行真实浏览器／视觉／Axe／读屏／实体设备，Ego不可用；DOM指令、服务和布局仍用测试桩，不能冒充浏览器端到端。
- attempt1完整check退出0（Node **3,234总／3,226通过／8既有skip**），但非必要helper变更触发源码指纹保护，未执行门禁，不计整批；改动已撤回，attempt2全量源码冻结。唯一计入的attempt2 `npm run check`退出0：上述Node结果，Worker／Functions类型、vue-tsc heap1536 MiB、构建、资源完整性**218引用／123文件／缺失孤儿0**和既有预算均通过。同一fresh build Stage4／5／6／BlogList／Post／Home六门禁 **113/113**（**7／24／71／4／4／3**），所有门禁0失败／取消／跳过／todo；**731源／231产物**指纹贯穿并匹配磁盘。Nest壳＋deferred experience gzip **1,685＋48,538＝50,223／54,000 B**，不含共享依赖／可选后代。全量保留**318条Vue fixture warnings**、Stage6门禁35条与本机API变量／Nest构建提示，不称零warning。CPU0、Node并发1／heap768 MiB、显式vue-tsc heap1536 MiB；未等其他lane释放或连续静默，不干预其他进程，不称机器独占。
- 严格两次只读workflow代理执行（依赖勘察、源码复审）、无嵌套委派；一次脚本解析失败发生于代理启动前，未产生执行。复审发现的父侧栏CSS误删与手工helper覆盖缺口由协调者直接修复，不追加或恢复代理。10路径范围审计通过，772个baseline tracked文件中764个范围外未变，两条受保护生产TODO原文不变；错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在／未执行，有限凭证模式扫描新增命中0（非完整secret audit），历史Block111及更早文档保持原样。`git diff --check`通过。访客简约／隐藏写博客入口；不改Worker／Functions／Nest／API／路由／存储schema／依赖／其他lane／subhub-worker，不部署、迁移、写生产数据或改Cloudflare，不合并B→main。完整日志与指纹在 `output/block112-final/`。

## Block113：组合筛选的逐条件恢复（2026-12-21，本地工程验收完成，交付核验见外部 STATUS）

- 在原懒加载 `BlogListEmpty` 中，利用BlogList已经计算的同一个筛选谓词，逐一暂时省略最多8条附加包含／排除条件，再统计仍有效的当前已加载结果。只展示能实际恢复非空结果的前3条，保持原始条件顺序；显示恢复后的真实已加载数量。没有关键词的纯附加条件也被视为有效筛选。未另造匹配器，不改变原词句／全部词／任一词／高级搜索、字段范围、NFKC／小写／sigma归一化、作者归属或标签规则。
- 每次显式激活仅删除对应的一条附加条件；保留关键词、search mode／scope、精确标签、专栏／系列、收藏状态、本机年月归档、排序、其它条件与route hash和查询参数。点击后焦点回到持续存在的搜索框且 `preventScroll`。恢复建议只检查当前已加载摘要、不额外请求正文或摘要、不写历史／本机方案；按钮因筛选变化或收藏状态不可核实而失效／消失，卸载后不能操作。最多读取8条条件、最多显示3条，不把额外循环抬进路由。
- 新增真实编译父视图／懒加载子组件／ErrorBoundary内存renderer用例，覆盖无关键词、每一种词模式与字段、词序/Unicode、排除条件、saved-only与不可读收藏抑制、精确系列＋tag、当前年月归档及完整query/hash保留、桌面／移动 focus、stale／unmount控制与无额外请求／写入。原有空态helper也引用父级canonical `filterPosts`。测试为DOM／内存renderer，不等于真实浏览器、读屏或实体设备验收。
- 独立源码复审后补充收藏跨标签页／失去读取确定性时的键盘焦点返回，并让被捕获的旧事件回调按当前条件身份重验；修复后定向集成 **16/16**。唯一计入的全量attempt2串行 `npm run check` 退出0：Node **3,242／3,234 pass／8 existing build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions类型、vue-tsc heap **1,536 MiB**、构建与218资源引用／123文件／缺失孤儿0通过；CPU0、Node concurrency1／heap768 MiB。同一fresh build Stage4／5／6／BlogList／Post／Home门禁 **113/113**（7／24／71／4／4／3），全门禁0失败／取消／跳过／todo。唯一合格 attempt1 在Node期间运行时退出137，不计通过；全量保留 **318条Vue fixture warnings**与本机API变量未设提示，不称零warning。BlogList冷gzip JS／CSS **74,182／7,101 B**（未变74,500 B cap余318 B）；Nest shell＋deferred experience **1,685＋48,556＝50,241／54,000 B**。**7源／231产物**指纹通过验收且匹配磁盘。

## Block111：本机收藏空态与读取恢复（2026-12-21，本地工程验收完成，交付核验见外部 STATUS）

- 在原BlogList的“只看收藏”路径区分当前确认无收藏、当前无法核实和已知收藏暂无公开内容。沿用 `tangwz:blog-bookmarks` 的字符串数组及共享ref／pending模型；拒绝读取、损坏JSON、错误结构和部分无效条目视为不可读，不丢弃本页已知状态、不覆盖损坏原文。恢复后以当前可读快照为底合并本标签页pending增删；缺key和有效 `[]` 仍确认空，quota／写入失败继续是会话内状态，不误当读取失败。localStorage没有CAS，仍不作真正并发read/set原子保证。
- 原列表状态区只在不可读时增加原生44px“重试读取本机收藏”；继续失败保留当前按钮与焦点，成功同步聚焦持续存在的收藏筛选按钮并 `preventScroll`。不请求公共摘要或正文、不修改搜索history／预设、URL/hash或任何筛选、不自动清空收藏条件。没有pending时恢复不写存储；有pending时允许原refresh在可读底稿上保存这些已明确选择的变动，不能称为一律只读。复审发现并修复不可读重试曾触发saved-only缺页分页、以及另标签页恢复时卸载聚焦重试按钮会丢焦两处缺陷。
- 懒加载 `BlogListEmpty` 为未核实状态提供独立空态说明，隐藏会误引导成普通未命中的搜索建议；正常确认空态保留“先浏览文章”指引。访客主页维持简约、写博客入口隐藏，不添加显眼面板、新API／路由／存储schema／依赖／轮询，不改Worker／Functions／Nest或其他lane。
- 最终受影响定向 **123/123**（收藏／搜索／Stage12 36项及五个相邻BlogList fixture），0失败／取消／跳过／todo；编译真实重试模板handler并覆盖无效存储恢复、pending合并、不自动分页、URL／筛选保留和焦点返回。Ego不可用；Node／Vue内存renderer与测试stub不是实际浏览器焦点、视觉、Axe、读屏或实体设备验收。
- 最终fresh attempt5 串行 `npm run check` 退出 **0**：Node **3,225总／3,218通过／7既有build-gated skip／0失败／0取消／0todo**，Worker／Functions类型、vue-tsc heap **1,536 MiB**、生产构建、资源检查和既有性能预算通过；CPU0、Node并发1／heap **768 MiB**。同一fresh产物 Stage4／5／6／BlogList／Post／Home六门禁 **112/112**（**7／24／71／3／4／3**），0失败／取消／跳过／todo；**729源／231产物**指纹贯穿验证并匹配磁盘。冷gzip JS／CSS：入口 **54,267／3,826 B**、Home **69,898／8,845 B**、BlogList **74,499／7,119 B**、Post **76,031／7,092 B**。BlogList JS 在不变 **74,500 B**限额内仅余 **1 B**，接近边界，未增预算；Nest shell＋deferred experience **1,685＋48,518＝50,203／54,000 B**，不含共享依赖／可选后代。gzip是本机度量，不代表线上或设备传输性能。
- 早期attempt1仅范围前置失败；attempt2遇旧Stage12断言后被重启中断；attempt3在Node全量期间为纳入复审缺陷主动停止；attempt4因旧BlogList测试stub未提供新read-state／refresh而Node全量 **3,225总／3,210通过／8失败／7 skip**，未到类型／构建／门禁，均不计最终结果。补兼容默认和相邻回归后attempt5成功。全量保留 **318条Vue fixture warnings**、Stage6门禁35条及本机API变量／Nest构建提示，不声称零warning。CPU0、heap及每阶段立即启动均有证据；没有等其他lane释放通知或静默门槛，不声称整机独占。
- 范围严格8路径：`TODO.md`、本文件、3份收藏实现／空态文件和3份回归；772个baseline tracked文件中 **764个范围外**未变。两条受保护生产TODO原文不变；错误迁移 `worker/migrations/0005_auth_rate_limit.sql`不存在／未执行；新增凭证模式命中0（有限模式扫描并非完整secret audit）；`git diff --check`通过。05:30重拉至06:12重启前0代理；之后1次只读workflow审查、无嵌套委派。提交／双推后外部STATUS记录最终SHA和核验；不合并B→main、不部署或操作生产／Cloudflare／其他lane／subhub-worker。完整证据位于忽略目录 `output/block111-final/`。

## Block110：阅读位置空态与存储恢复（2026-12-21，本地工程验收通过，交付核验见外部 STATUS）

- 在既有懒加载文章页的紧凑“本机阅读进度”摘要内区分已确认无记录与当前无法读取；不可读时不展示缓存旧位置为可续读目标，而显示低调说明与原生“重试读取本机位置”按钮。重试只重读当前浏览器状态，不写入、不自动滚动；恢复后准确呈现当前记录或确认空态，原锚点优先和显式续读守卫不变。
- 第一次用户滚动产生的节流样本成功落为持久或会话内记录后，通过既有读取入口刷新该摘要，让同一文章即时出现明确比例／日期和现有“继续上次阅读”按钮。展示采用写入后权威读取结果，不乐观回显被跨标签页较新值取代或已清除的旧样本。确证的移除仍与不可读区分，现有60条／20,000字符、数据导出、异步恢复与生命周期规则不改。
- 新回归编译并运行真实摘要 template，覆盖不可读且无缓存／存在旧缓存、重试恢复为空／旧记录、storage事件恢复并清理旧错误、首个持久／会话内样本出现原生续读按钮、hash禁用优先，以及并发新值／清除不回显旧样本。阅读回归 **40/40**，与简约／目录聚焦合计 **81/81**，再加真实文章父模板hash优先集成回归共 **98/98**，0失败／取消／跳过／todo；最终日志 `output/block110-final/focused-final-4.log`。修正前条件关联、重复重试按钮等轮次不计最终通过。
- 唯一计入的串行 attempt2 fresh `npm run check` 完整退出 **0**：Node **3,220总／3,213通过／7既有build-gated skip／0失败／0取消／0todo**，Worker／Functions类型、显式heap **1,536 MiB**的vue-tsc、生产构建、**218项资源引用／123扫描文件／缺失与孤儿0**及既有预算通过。CPU0、Node测试并发1、Node heap **768 MiB**；同一fresh build的Stage4／5／6／BlogList／Post／Home六门禁 **112/112**（**7／24／71／3／4／3**），均0失败／取消／跳过／todo；**729源文件／231产物**SHA-256指纹贯穿检查与门禁且匹配磁盘。首轮fresh check为 **3,220总／3,212通过／1失败／7既有skip**：`tests/blog-block68-article-search.test.mjs:364` 的真实父template fixture漏传 `readingPositionUnavailable` 而报ReferenceError；补默认 `false` 后聚焦98/98，随后完成上述fresh重跑。首轮在Node失败即停止、未到类型／构建，失败日志保留且不计最终验收。
- 同构建冷gzip JS／CSS：入口 **54,270／3,826 B**、Home **69,898／8,845 B**、BlogList **74,165／7,119 B**、Post **75,981／7,092 B**。BlogList JS在未变 **74,500 B**上限下余 **335 B**；Nest主壳＋deferred experience **1,685＋48,542＝50,227 B**，低于 **54,000 B**（不含共享依赖／可选后代，非静态闭包）；预算均未放宽。全量保留 **316条Vue fixture warnings**、Stage6门禁35条及本机 `%VITE_API_BASE%`／Nest构建提示，不声称零warning。Node／Vue内存renderer和本机gzip不是实际浏览器键盘、读屏、视觉、Axe、实体设备或线上性能验收；这些未运行，Ego不可用。未等待其他lane释放通知或连续60秒静默门槛，未干预其他进程，不声称整机独占。
- 最终严格五路径：`TODO.md`、本文件、`src/views/BlogPostView.vue`、`tests/blog-block68-article-search.test.mjs`、`tests/blog-stage6-reading.test.mjs`；**767个范围外tracked文件**、Block109及更早历史和两条受保护生产TODO不变，错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在／未执行，新增凭证模式命中0（模式扫描不是完整secret audit）。两名只读勘察已达到代理上限，无嵌套委派／额外审查，不宣称独立最终审查放行。访客首页和隐藏站主管理入口不变，不增加面板，不改 BlogList、Home、API、路由、存储 schema／键、依赖、Worker、Functions 或 Nest。推前再次用origin专用key fresh fetch并 `merge --ff-only origin/main` 返回Already up to date，`origin/main`=`9e0ce7f7334557248e8fd68e0a6cb0fa3d8eafd4` 保持为B祖先。全绿后单一署名提交、每端各push一次并认证ls-remote，最终SHA与交付只写外部STATUS并停止等评审；不合并B→main，不部署、不操作生产／Cloudflare／其他lane／subhub-worker。完整证据在忽略目录 `output/block110-final/`。

## Block109：文章目录筛选与失效锚点恢复（2026-12-21，本地工程验收通过，交付核验见外部 STATUS）

- 继续扩展既有原生收拢式文章目录，不改变访客首页，也不增加主页面板或显眼工具区。长目录（至少5个可导航标题）提供最多80字符的本机即时标题筛选；NFKC／小写匹配不改原章节ID或链接字面，筛选结果为空时保留明确说明与恢复方式。无二／三级标题时目录仍说明可直接阅读，其他正文锚点不受影响。
- 目录键盘交互限定在原生details内：输入框Escape清空且保留输入焦点；输入框方向键／Enter进入当前匹配标题，目录链接方向键与Home／End在当前可见目标中移动、边界不环绕，IME／修饰键保持原生行为。有效选择仍通过路由定位并保留所有query（含 `find`）。文章与锚点准备、Vue DOM patch完成后才判定片段失效；验证目标优先于document-wide查找，可接受当前文章页内／相关阅读的有效锚点及 `#main-content`，不把转场旧页重复ID当作当前页目标。无效／非法百分号编码fragment提供低调提示，显式恢复仅清hash、保留路径及完整query；路由失败或静默未导航可重试。文章／路由竞争和卸载会丢弃迟到结果，焦点只在仍位于即将消失的恢复控件或body时移动到文章标题。
- 聚焦回归最终 **80总／79通过／1个既有fresh-build专属skip／0失败／0取消／0todo**。fresh `npm run check`退出 **0**：Node **3,216总／3,209通过／7个既有build-gated skip／0失败／0取消／0todo**，Worker／Functions类型、显式heap **1,536 MiB**的vue-tsc、生产构建和 **218项资源引用／123扫描文件／缺失与孤儿0**均通过。CPU0、Node测试并发1、Node heap **768 MiB**。同一build的Stage4／5／6／BlogList／Post／Home六门禁 **108/108**（7／24／67／3／4／3），无失败／取消／跳过／todo；**729源／231产物**SHA-256指纹跨门禁不变并匹配磁盘。
- 同构建冷gzip JS／CSS：入口 **54,259／3,826 B**、Home **69,890／8,845 B**、BlogList **74,155／7,119 B**、Post **75,843／7,090 B**；BlogList JS距未变 **74,500 B**上限余 **345 B**。Nest壳＋延迟experience **1,684＋48,536＝50,220 B**，未超过 **54,000 B**；未放宽预算。全量保留 **316条Vue fixture lifecycle warnings**、本机 `%VITE_API_BASE%` 提示及Nest构建提示，不声称零warning。Node／Vue setup测试与gzip不代表真实浏览器、布局／视觉、Axe、读屏、实体设备或线上性能验收；这些未运行。中间一次门禁调用器把测试路径误作env命令、另一次指纹顺序比较错误，均不计通过；正确串行重跑的六门禁及逐文件指纹核对通过。早期两个锚点回归失败和stage18旧静态断言调整后的轮次亦不计最终结果。
- 严格五路径：`TODO.md`、本文件、`src/views/BlogPostView.vue`、`tests/blog-block94-simplicity.test.mjs`、`tests/blog-reading-experience.test.mjs`；**767个范围外tracked文件**及Block108和更早历史保持不变，两条受保护生产TODO未改，错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在／未执行；新增凭证模式命中0（不是完整secret audit）。访客简约、站主入口隐藏、主页无新增面板；未改BlogList／Worker／Functions／Nest／API／路由／持久化／依赖。推前已用origin专用key显式fetch并 `merge --ff-only origin/main`，返回Already up to date；`origin/main`=`9e0ce7f7334557248e8fd68e0a6cb0fa3d8eafd4` 保持为B祖先，未合并B→main。两个只读scout之外误启动第三个只读审查后立即停止、不采用其结果，超过用户≤2硬限；不再启动／恢复代理，不声称独立最终审查放行。全绿后单一署名提交，origin／alt各仅push一次并认证 `ls-remote`；本地证据在忽略目录 `output/block109-final/`。不合并B→main、不部署、不操作生产数据／Cloudflare／其他lane／subhub-worker。

## Block108：专栏结果与目录身份边界一致（2026-12-21，本地工程验收通过，交付核验见外部 STATUS）

- 修复BlogList结果predicate为任意合集交换冒号，导致选择canonical专栏 `专栏:Road` 时把普通精确标签 `专栏：Road` 文章也纳入的问题。仅对受支持的 `系列:`／`系列：` 生成另一冒号别名，专栏沿用原精确成员规则；名称大小写／字面全宽字符、普通标签、URL与snapshot原拼写不折叠或重写，catalog／directory parser保持原样。
- 新增回归复用真实编译BlogList script、facet template与实际click handler，四条摘要分别带半角／全角冒号的专栏／系列标签，核对canonical计数、选择后结果和目录一致，并保留普通全角冒号标签精确筛选；现有用例继续覆盖两种系列别名及两种加载顺序。单文件 **12/12**；同一测试隔离注入Block107 `52cc2cf` git-show源码为 **12总／11通过／1失败**，唯一失败正是误纳入 `column-fullwidth`，当前同12项全过；未替换tracked源码。
- 唯一计入的串行 attempt3：最终聚焦 **130总／127通过／3既有build-gated skip／0失败／0取消／0todo**；fresh `npm run check` 完整退出 **0**：Node **3,208总／3,201通过／7既有build-gated skip／0失败／0取消／0todo**，Worker／Functions／Vue类型、生产构建、**218资源引用／123扫描文件／缺失与孤儿0**及既有预算通过。同一fresh build的Stage4／5／6、BlogList／Post／Home六门禁 **108/108**（**7／24／67／3／4／3**），各门禁0失败／取消／跳过／todo；**729源码／231产物**SHA-256指纹贯穿验收且匹配磁盘。
- 同构建冷gzip JS／CSS：入口 **54,276／3,826 B**、Home **69,909／8,845 B**、BlogList **74,174／7,119 B**、Post **74,214／6,888 B**；BlogList JS在未变 **74,500 B**上限内余 **326 B**，Nest外壳＋延迟experience主chunk gzip **1,686＋48,532＝50,218／54,000 B**（不含共享依赖／可选后代，非静态闭包），均未放宽预算。CPU0、Node测试并发1、Node heap **768 MiB**、vue-tsc heap **1,536 MiB**（显式vue-tsc覆盖已核实），未等待其他lane释放通知或干预进程。全量记录 **316条Vue fixture warnings**及本机API变量／Nest构建提示，不声称零warning。
- 严格 **2次只读代理执行**（契约定位、最终独立源码与回归复审），代理未调用skill或嵌套委派；复审无未解决阻塞，未追加或恢复代理。工程日志、敏感度、审查、范围与指纹证据在忽略目录 `output/block108-final/`。回归使用Node／Vue setup及facet vnode handler，相关服务／DOM／定时器是既有桩，不代表完整浏览器渲染／端到端验收；真实浏览器／视觉／Axe／读屏／实体设备未验，本机gzip非线上传输或设备性能。全量Vue lifecycle fixture warnings保留，不声称零warning。attempt1和attempt2的focused suite均通过，但各自fresh npm run check在Node测试阶段中断，无成功终态，均不计完整验收；最终只计入后续完整退出0且同构建六门禁通过的fresh attempt。早期敏感度验证的Node heap为1536 MiB，保留其历史证据；本次fresh验收除vue-tsc显式1536 MiB外，其余Node heap均为768 MiB。各启跑采样按进程与可用内存检查后立即运行，无连续60秒门槛；启跑后曾观测到其他工作树测试／verify与本块聚焦或构建阶段重叠，未停止或干预其他进程，不声称整机独占。早期新增用例的cleanup笔误及敏感度脚本对默认spec reporter的提取不匹配已修正，均非最终验收；reporter precheck日志另存。
- 范围严格 4 路径：`TODO.md`、`docs/home-blog-redesign.md`、`src/views/BlogListView.vue`、`tests/blog-stage8-collections.test.mjs`；**768个范围外tracked文件**、Block107及更早文档和两条受保护生产TODO不变；错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在／未执行，新增凭证模式命中0（模式扫描不是完整secret audit）。访客简约、站主入口隐藏、主页无新增面板；无模板／CSS／API／路由／存储／依赖／Worker／Functions／Nest改动。推前显式fetch与 `merge --ff-only origin/main` 返回Already up to date，`9e0ce7f7334557248e8fd68e0a6cb0fa3d8eafd4` 保持为B祖先；只在全绿后单一署名提交、每端各push一次与认证ls-remote，最终SHA／双端refs／干净树仅在外部STATUS记录并停等评审。不合并B→main，不部署、迁移、写生产数据、改Cloudflare或触碰其他lane／subhub-worker。

## Block107：可选博客工具加载失败局部恢复（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- Vue异步组件的 `errorComponent` 提供错误视图，但不会阻止加载错误继续交给祖先capture hook。BlogList四个 `optionalPanel()` 入口原来因此被App的ErrorBoundary整页接管，局部“工具未加载，请收起后重新打开”提示和原文章都被替换。修复仅在当前BlogList setup中使用 `WeakSet<Error>` 记录已知loader failure，最近的 `onErrorCaptured` 精确匹配并立即删除标记后停止传播；未被标记的真实组件错误仍向全局边界传播。不改全局ErrorBoundary、telemetry或其他异步组件策略，没有定时器或自动重试循环。
- 搜索选项、阅读清单、站点信息与订阅工具仍按原有显式展开意图懒加载；局部失败依原提示收起／重开，重建wrapper后再调用loader。年报／归档已有各自catch，高亮器已有文本fallback，均未改动；本块不声称修复其他懒组件加载失败。访客主页简约、隐藏站主入口和无主页面板保持，无模板／CSS／API／路由／存储／依赖／Worker／Functions／Nest改动。
- 回归编译完整真实BlogList SFC和template，与实际ErrorBoundary运行在Vue内存renderer；仅控制四条可选import，服务、辅助导入组件和浏览器输入值DOM指令使用桩。操作真实disclosure的click／toggle handler，核对四项局部加载失败保留同一个真实文章li、无请求／URL／存储写入、显式关闭后第二次import成功、成功加载工具setup／render错误仍到全局边界、外层收起与页面卸载后迟到失败和监听／timer清理。当前文件 **8/8**；同一测试隔离git-show基线Block106 `3a453af` 源码而不改工作源码，**8总／4通过／4失败**，四项loader rejection复现旧行为，当前八项通过。
- 唯一计入的串行 attempt1：最终聚焦 **129总／126通过／3既有build-gated skip／0失败／0取消／0todo**；fresh `npm run check` 完整退出 **0**：Node **3,207总／3,200通过／7既有build-gated skip／0失败／0取消／0todo**，Worker／Functions／Vue类型、生产构建、**218资源引用／123扫描文件／缺失与孤儿0**及既有预算通过。同一fresh build的Stage4／5／6、BlogList／Post／Home六门禁 **108/108**（**7／24／67／3／4／3**），各门禁0失败／取消／跳过／todo；**729源码／231产物**SHA-256指纹贯穿验收且匹配磁盘。
- 同构建冷gzip JS／CSS：入口**54,264／3,826 B**、Home**69,891／8,845 B**、BlogList**74,157／7,119 B**、Post**74,197／6,888 B**；BlogList JS在未变 **74,500 B**上限内余 **343 B**，未放宽预算。CPU0、Node测试并发1、Node／vue-tsc heap **1,536 MiB**（显式vue-tsc覆盖已核实），未等待其他lane释放通知或干预进程。全量记录 **315条Vue fixture warnings**（本块新增capture hook也会让旧的无组件实例setup fixture报警，不能全部称为既有warning）及本机API变量／Nest构建提示，不声称零warning。
- 严格 **2次只读代理执行**（契约定位、最终独立源码与新回归复审），无skill调用／嵌套委派；复审无未解决阻塞，未再启动或恢复代理。工程日志、敏感度、审查、范围和指纹证据在忽略目录 `output/block107-final/`。回归是Vue内存renderer而非浏览器chunk网络／布局端到端验收；输入值DOM指令、服务和无关导入组件使用桩，未运行真实浏览器／视觉／Axe／读屏／实体设备验收。本机gzip不是线上传输或设备性能。早期synthetic probe不是最终覆盖；完整列表初版fixture因输入DOM指令缺口失败，纠正后通过，失败日志保留且不计最终验收。
- 范围严格四路径：`TODO.md`、`docs/home-blog-redesign.md`、`src/views/BlogListView.vue`、`tests/blog-stage8-tool-errors.test.mjs`；**768个范围外tracked文件**、Block106及更早文档与两条受保护生产TODO不变；错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在／未执行，新增凭证模式命中0（模式扫描不是完整secret audit）。访客简约、站主入口隐藏、主页无新增面板；无模板／CSS／API／路由／存储／依赖／Worker／Functions／Nest改动。推前显式fetch与 `merge --ff-only origin/main` 返回Already up to date，`9e0ce7f7334557248e8fd68e0a6cb0fa3d8eafd4` 保持为B祖先；只在全绿后单一署名提交、每端各push一次与认证ls-remote，最终SHA／双端refs／干净树只记录外部STATUS并停等评审。不合并B→main，不部署、迁移、操作生产／Cloudflare／其他lane／subhub-worker。

## Block106：断点关闭本机工具时保留键盘焦点（2026-12-20，本地工程验收通过，过程超限，交付核验见外部 STATUS）

- 桌面缩到≤900px且移动筛选仍收起时，`syncLayout()` 会关闭可选本机工具，`v-if="listToolsOpen"` 随后卸载其子控件。若键盘焦点仍停在内部，卸载会令焦点失去稳定目标。修复只在这一关闭分支捕获当前工具区焦点，并在条件正文卸载前同步聚焦仍存在的原生 `summary`（`preventScroll`）；不增加 `nextTick` 或定时焦点任务，不会在访客已移焦后重新抢回。区外焦点保持，移动筛选展开时不关闭工具，反向断点及原侧栏历史取消规则不改。
- 本块没有新控件／访客面板／站主入口、API、路由、持久化、依赖或 Worker 改动。可选工具仍须原有显式展开，搜索／筛选／收藏／阅读不要求打开工具；主页继续简约、站主管理入口保持隐藏。实现仅 BlogList 四行新增，专用 Node 回归覆盖实际编译 script 与真实 mounted 媒体监听，并编译模板核实摘要持久性；DOM 移除只在测试 harness 中建模，不冒充实际浏览器渲染。
- 九项回归覆盖同步恢复发生在移除之前、关闭后新焦点不被抢回、区外焦点、原摘要焦点、移动筛选展开、移动→桌面、原历史焦点取消、快速断点与卸载监听／定时器清理及真实模板目标。隔离 `cad2028` 源码、不替换工作源码的敏感度运行 **9总／7通过／2失败**，当前专用文件 **9/9**；最终聚焦 **121总／118通过／3既有build-gated skip／0失败／0取消／0todo**。早期更宽方向实现和不完整 harness 的失败轮不计最终验收；最终实现已收敛，不声称解决未覆盖方向的缺陷。
- attempt1 fresh `npm run check` 已完整退出 **0**：Node **3,199总／3,192通过／7既有skip／0失败／0取消／0todo**；Worker／Functions／Vue类型、生产构建、**218资源引用／123扫描文件／缺失与孤儿0**及既有预算通过。原六门禁流程在会话结束时中断于Stage6，无终态，不计整体通过；续跑不把中断轮补写成成功，而是核实同一源／产物指纹后重跑全部六门禁 **108/108**（Stage4／5／6／BlogList／Post／Home：**7／24／67／3／4／3**），无门禁失败／取消／跳过／todo。已完成fresh全量结果保持有效，未重建替换产物；**728源码／231产物**从fresh check后到续跑门禁后均一致。
- 同一构建冷gzip JS／CSS：入口 **54,262／3,826 B**、Home **69,897／8,845 B**、BlogList **74,098／7,119 B**、Post **74,201／6,888 B**；BlogList JS在未变 **74,500 B**上限内余 **402 B**，没有放宽预算。此前聊天所报74,162 B不准确，最终以同构建报告74,098 B为准。CPU0、Node并发1、Node／vue-tsc heap **1,536 MiB**，不等待其他lane释放通知或干预进程；保留 **144条既有Vue fixture warnings**、本机API变量及Nest构建提示，不声称零warning。真实浏览器／视觉／Axe／读屏／实体设备未运行，本机SFC及gzip不代替这些验收或线上性能证据。
- 流程偏差必须保留：实际累计 **6次代理执行**（两个workflow scout、两个误重复直接scout、一个workflow review，续跑又误启动一次review后停止），超出用户 **≤2硬限**；均已停止，没有最终独立审查 clearance，不再启动或恢复任何代理。不能因工程检查通过而声称过程合规。完整证据保存在忽略目录 `output/block106-final/`。
- 范围严格四路径（两份仓库文档、BlogList及新专用回归），其余 **767个范围外跟踪文件**、Block105及更早文档历史与两条受保护生产TODO保持不变；错误迁移不存在／未执行，新增凭证模式命中0（不是完整secret audit）。推前显式fetch后fast-forward到上游 `9e0ce7f7334557248e8fd68e0a6cb0fa3d8eafd4`，该上游已合入 `cad2028`、两者源码树一致，续跑再次fetch与merge为Already up to date；没有B→main合并。本地全绿后才允许单一署名提交和每端各推一次，最终SHA／认证ls-remote／干净树只在外部STATUS核实记录，随后停止等评审；不部署或操作生产／Cloudflare／Worker／Functions／Nest／A lane／subhub-worker。

## Block105：系列别名筛选状态统一（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- BlogList 的目录解析与结果 predicate 已用 canonical collection key 合并 `系列:` 和 `系列：` 两种受支持前缀；侧栏 pressed／active 及点击 toggle 原先仍以原始 tag 字符串比较。若 URL 选择 `系列：Road`，但当前加载窗口首个合集 tag 为 `系列:Road`，结果会命中两个别名文章，却没有 pressed 的唯一侧栏 facet，点它还会把筛选拼写换掉而不能取消。
- 修复只在 BlogList 视图内复用 `parseBlogCollectionTag(...).key` 作选择等价：已加载合集的当前/候选 facet、`selectedCollectionInfo` 与 toggle 都按同一个 canonical key；点击相同 key 的别名则清空，选择不同合集才采用新点击 tag，URL／快照的受支持原拼写不因渲染而重写。canonical parser 只合并系列冒号形式，不折叠系列名称、大小写或全／半角，不混淆专栏／系列，也未改变普通 tag 的 exact `includes`。无新访客控件、主页面板、站主入口、API、路由、存储、依赖或 Worker 修改。
- 测试编译并执行 BlogList 真实合集 list template，遍历 actual facet vnode 的 `aria-pressed`、active class、label 与 click handler；两种加载顺序下从 URL 选择另一个 alias 后都应显示唯一选中并点击清除。覆盖查询及快照带来的原始 URL 拼写、其他 query/hash、ordinary `Topic` exactness、专栏、`Road`／`road`／`Ｒｏａｄ` distinct identity、无效点击无副作用、目录 kind 更换、摘要窗口变化与 canonical selectedInfo fallback。修复前使用 Block104 独立源码的测试 harness 对 press 与 alias-toggle 两类各复现一条失败；当前定向文件 **11/11**。早期模板source assertion、debounce settle及snapshot首次URL同步计数的测试断言失败已纠正，失败日志保留；不把早期轮次计入验收。
- 最终聚焦 **112总／109通过／3既有build-gated skip／0失败／0取消／0todo**。唯一 serial acceptance attempt1 的 fresh `npm run check` 退出 **0**：Node **3,190总／3,183通过／7既有skip／0失败／0取消／0todo**；Worker／Functions／Vue类型、构建、**218资源引用／123扫描文件／缺失与孤儿0**及既有预算通过。同一 fresh build Stage4／5／6、BlogList／Post／Home Stage10 六门禁 **108/108**（**7／24／67／3／4／3**），全部0失败／取消／跳过／todo；**727源码／231产物**指纹一致。冷gzip JS／CSS：入口 **54,263／3,826 B**、Home **69,890／8,845 B**、BlogList **74,077／7,118 B**、Post **74,191／6,888 B**；BlogList JS 比未变 **74,500 B**限额低 **423 B**，无预算放宽。
- CPU0、Node测试并发1、Node/vue-tsc heap **1,536 MiB**，不等待其他lane释放通知或干预其进程；辅助等待任务达到时限停止，主验收正常退出0。保留 **144条既有Vue fixture warnings**与本机 `%VITE_API_BASE%`／Nest 构建提示，不声称零warning。实际浏览器／视觉／Axe／读屏／实体设备未验；Node/SFC与本机gzip不代替这些验收或线上性能证据。
- 严格 **2次代理执行**：一次只读测试契约定位、一次独立只读源码与当时测试diff审查，均无skill／嵌套委派，审查无findings；后补同契约测试覆盖由主协调者验收，无额外代理。严格四路径（两份文档、BlogList与本回归），**766个范围外跟踪文件**、两条受保护生产TODO及Block104更早历史不变；错误迁移不存在／未执行，新增凭证模式命中0（非完整secret audit）。完整证据在忽略目录 `output/block105-final/`；推前fetch后 `merge --ff-only origin/main` 为 Already up to date，`318bccd0097f85dcdc2c8956d18875c5c8e8878f` 保持为B祖先。全绿后单一署名提交、双端各推一次并认证 `ls-remote`，最终SHA及干净树只在外部STATUS核实记录；未合并B→main、不部署或操作生产／Cloudflare／Worker／Functions／Nest／A lane／subhub-worker，交付后停止等评审。

## Block104：Unicode 折叠后任一词搜索误命中空词（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- NFKC 会把 U+00A8 等 spacing accents 展开成 ASCII 空格加 combining mark。原 BlogList 非 phrase 查询在折叠后直接按空白切词，leading `''` 在 `any` 的 `terms.some(hits)` 中恒为真，使仅输入 spacing accent 的结果泛匹配所有已加载文章；`all`／`advanced` 也会把空 token 当无意义条件忽略，造成其余真实条件过宽。现仅对已折叠后的非 phrase token 过滤空字符串，不触碰 phrase 的整段字面语义，不过滤实际的非空 combining-mark token，也不改变 NFKC、大小写／希腊 final sigma、字段范围、附加条件及分页规则。
- 聚焦回归包括四类 spacing accent（`¨`、`¯`、`´`、`゛`）在 `all/title/summary/tags/author` 五范围下均不靠空 token 命中；关键词中真实词仍可命中，any/all/advanced 中被 NFKC 生成的 combining mark 仍能搜索，phrase 原样命中含空格的规范化文字，附加排除条件保持生效，清空查询仍显示普通已载入结果。确定性 harness 同时断言无列表请求／正文读取／history 存储写入。修复前隔离复现成功，最初失败轮因恢复查询 fixture 不完整排除；纠正后两条红测均失败，修复后 `blog-stage16-search` **21/21**，Block104聚焦 **129总／126通过／3既有build-gated skip／0失败／0取消／0todo**。
- 唯一计入的串行 attempt1 fresh `npm run check` 退出 **0**：Node **3,188总／3,181 pass／7既有skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue类型、fresh生产构建、**218资源引用／123扫描文件／缺失与孤儿0**及现有预算通过。Stage4／5／6、BlogList／Post／Home Stage10 同构建门禁 **108/108**（**7／24／67／3／4／3**），各门禁0失败／取消／跳过／todo；**727源／231产物**指纹全程一致。冷gzip入口 **54,267／3,826 B**、Home **69,896／8,845 B**、BlogList **74,063／7,119 B**、Post **74,201／6,888 B**；BlogList JS 距未变 **74,500 B**上限余 **437 B**。CPU0、Node并发1、Node/vue-tsc heap **1,536 MiB**。保留 **144条既有Vue fixture warnings**及本机API变量／Nest构建提示，不声称零warning；Node/SFC与本机gzip非真实浏览器、视觉、Axe、读屏、设备或线上性能验收。
- 过程偏差必须如实记录：两个只读 workflow scout 各自启动 code-review skill 时各触发一次隐式fork，累计实际代理执行 **4**，超过用户≤2限制。未再启动代理；不宣称过程合规或有独立最终审查 clearance。两名 scout 提出的 BlogList 可恢复 lazy-tool 错误被全局 ErrorBoundary接管、合集半角／全角冒号逻辑按钮 pressed/toggle 身份不一致、桌面缩到移动断点时局部工具移除但焦点未恢复，是另外的候选；均不在本块范围，未声称解决。
- 范围严格四路径（两份仓库文档、BlogList 与 `tests/blog-stage16-search.test.mjs`），无 UI/API／路由／存储／依赖／Worker改动，无预算放宽。两条受保护生产TODO不变，禁用迁移不存在／未执行；凭证模式新增命中0仅是模式扫描而非完整 secret audit。浏览器／视觉／辅助技术／设备验收未运行；本机gzip不是线上或设备性能结论。origin/main继续为B祖先；单一提交、双端各推一次、认证 `ls-remote`、干净树和最终SHA只记录于外部 STATUS，未合并main或部署。

## Block103：保留 BlogList 搜索结果中的字面 slug（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- BlogList 原先将 slug 原样拼进 `/blog/${slug}`，导致 `?`、`#`、`%` 等保留字符被 URL 当成 query／hash／转义语法，可能丢失 slug 后缀或打开错误页面。现使用既有 `blog-post` 命名路由与 `params.slug`，让 Vue Router 编码路径参数；普通标题链接及 F3→Enter 共用该 target。仅原本合格的短、有效 phrase 搜索继续传 `find`，其他模式不 handoff。访客简约主页、隐藏站主管理入口与主页无新面板保持；无新路由／API／存储／依赖／Worker。
- Regression 直接解析实际 BlogList 标题链接模板，并用生产路由形状的 memory router 检查 7 种 slug（含 `?`、`#`、`%`、`/`、Unicode、空格、`+&=`）× 9 种查询／模式状态的 route 与 href 往返；F3→Enter 另验证命中选择后同样保留完整 slug 和合格 `find`，且不触发列表发现请求。修复前隔离基线的 query/hash slug 两例均可复现截断；修复后定向文件 36/36。
- 最终聚焦 **170 总／167 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；唯一计入的 attempt2 fresh `npm run check` 退出 **0**：Node **3,186 总／3,179 pass／7 个既有 skip／0 fail／0 cancelled／0 todo**，Worker／Functions／Vue 类型、生产构建、**218 资源引用／123 扫描文件／缺失与孤儿0**及现有预算通过。Stage4／5／6、BlogList／Post／Home Stage10 同构建门禁 **108/108**（**7／24／67／3／4／3**），各门禁无失败／取消／跳过／todo。**727 源／231 产物**指纹全程匹配；冷 gzip 入口 **54,265／3,826 B**、Home **69,896／8,845 B**、BlogList **74,056／7,119 B**、Post **74,199／6,888 B**。BlogList JS 距未变 **74,500 B**上限余 **444 B**；未放宽预算。CPU0、Node 并发1、Node／vue-tsc heap **1,536 MiB**。
- 保留 **144 条既有 Vue fixture warnings**、本机 `%VITE_API_BASE%` 提示及 Nest 构建 notices，不声称零 warning。attempt1 遭会话中止且没有完成记录，排除；attempt2 为最终验收。仅两次代理执行：只读勘察及独立只读复审，未超≤2限制；复审未发现阻塞。确定性 SFC／memory router 测试不是实际浏览器路由、guard/unmount、hard reload 或服务端读取验收，也不代替视觉、Axe、读屏、实体设备验证；本机 gzip 不是线上传输／设备性能结论。
- 最终严格四路径：`TODO.md`、本文件、`src/views/BlogListView.vue`、`tests/blog-block68-search.test.mjs`。scope audit、日志与指纹位于忽略目录 `output/block103-final/`；两条受保护生产 TODO 未改，禁用迁移不存在／未执行，新增凭证模式命中0（pattern scan不是完整 secret audit）。`origin/main` `318bccd0097f85dcdc2c8956d18875c5c8e8878f` 已 fetch 且为 B 祖先；未合并 B→main、不部署、不操作生产／Cloudflare／Worker／Functions／Nest／A lane／subhub-worker。最终提交、双推、认证 ls-remote 和工作区状态完成后仅更新外部 STATUS 并停等评审。

## Block102：文章锚点下继续正文查找（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- 访客从文章搜索结果进入带 `find` 的文章并选 TOC 标题后，URL 同时保留查询与 hash。锚点定位事务完成后可继续用上一处／下一处或 F3／Shift+F3 查找正文；定位事务进行中仍禁用搜索移动。显式搜索定位不改变路由 hash／query，不触发 TOC 或续读位置写入。
- hash 仍优先于“继续上次阅读”；修复只从文章查找的 disabled 条件移除已 settled 的 `route.hash`，仍保留 `preparingAnchor || restoringReading`。用 Vue 对真实父模板的 render 回归断言 settled hash 下的查找 enabled、恢复／预备锁与续读仍 disabled，并以 bubbling DOM fixture 覆盖正反向 F3、hash 不变；TOC 回归验证 `find` query 连同其他 query/hash 保留。
- 无新增访客工具、主页面板、管理入口、API、路由、持久化、依赖、Worker 或 Home／BlogList 源码改动。聚焦 **135／132通过／3既有skip／0失败**，fresh `npm run check` **3184／3177通过／7既有skip／0失败／0取消／0todo**；同一 fresh build 六门禁 **108/108**（7／24／67／3／4／3）全过。218资源引用／123扫描文件缺失／孤儿0，727源／231构建产物指纹一致。BlogList冷gzip JS／CSS **74,048／7,119 B**，JS距未变 **74,500 B**限额余452 B；CPU0、Node并发1、Node／vue-tsc heap1536 MiB。验证尝试1–3仅因验收脚本precondition错误在任何测试启动前退出，不计结果；attempt4为唯一验收。保留144条既有Vue fixture warnings及本机API变量提示，不声称零warning。流程更正（Block103 核对原始记录）：实际启动3次只读代理（勘察、已完成复审、误重复启动后停止的复审），超出最多2次限制；原“两次”及历史本地agent-ledger不作为合规证据。已完成复审无阻塞；未完成真实浏览器异步路由滚动端到端、视觉／辅助技术／实体设备验收。本机gzip不代表线上传输或设备性能。

## Block101：正文命中焦点后的连续 F3 导航（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- 本块以一个可复现的博客阅读改进定块：正文查找首次 F3 后，焦点位于 Markdown 正文命中 `mark`，后续 F3／Shift+F3 继续导航逻辑命中。查找摘要与 Markdown 正文是兄弟子树，原摘要 `@keydown` 无法收到正文焦点事件；现仅为当前正文／query 添加受控监听，并复用既有导航逻辑，不增加访客工具、主页面板、站主管理入口、API、路由、存储或依赖。
- 正文监听只接受当前查找生成的 `.article-search-hit` 目标；普通 Markdown 链接、图片及其他后代不接管 F3。现有 IME／229、修饰键、已取消事件、定位锁、环绕、滚动／聚焦和摘要区行为保持。query／文章／正文替换及卸载均移除监听并清除自有高亮。
- 回归使用带 bubbling 路径的确定性 DOM fixture，覆盖首处→下一处→上一处、普通链接和无命中不拦截、IME／修饰键／定位锁，以及 query 清空、正文替换、卸载 cleanup。聚焦 **149 总／146 pass／3 既有 build-gated skip／0 fail／0 cancelled／0 todo**；fresh `npm run check` **3156 总／3149 pass／7 既有 skip／0 fail／0 cancelled／0 todo**；六个同构建门禁 **108/108**（7／24／67／3／4／3），无门禁失败／取消／跳过／todo。
- 同一 fresh build 的源／产物指纹 **723／231** 全程一致并匹配磁盘；冷 gzip BlogList **74,046／7,119 B**，JS 比未变 **74,500 B** 上限低 **454 B**，Home **69,893／8,845 B**、Post **74,202／6,890 B**。CPU0、Node 并发1、Node／vue-tsc heap1536 MiB；既有143条 Vue fixture warnings、本机 `%VITE_API_BASE%` 与 Nest notices 保留，不声称零 warning。Node／SFC 与本机 gzip 不代表真实浏览器、视觉、Axe、读屏、设备或线上传输验收。
- 早期 attempt1 因正文监听会过宽拦截普通后代而排除；修正后的 attempt2 为唯一最终验收。只读勘察与只读复审共2次代理执行，未再委派；门禁窗口检测到 tangwz-c validator，未等待或干预，不声称整机独占。Ego 未安装。范围严格四路径，本块不合 B 到 main、不部署、不改生产／Cloudflare／Worker／Functions／Nest／A lane／subhub-worker；两条受保护生产 TODO保持原样。提交、双端推送、远端认证与外部 STATUS 待完成后记录。

## Block100：正文查找跨行内排版（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- 结果目标是“看得见的连续短语也找得到”：原逐文字节点查找把 `杭州**旅行**指南` 或含链接的同一短语误报为正文无命中。本轮仅改既有正文定位helper和组件及其回归，不为行数添加功能，不增加访客面板、站主管理按钮或主页内容。
- 同一块内的普通行内排版组成有界文本run，规范化后的命中再映射回原节点，保留原文字、强调／链接元素、标题ID和代码复制内容；段落、列表项、表格单元格、换行／图片、隐藏／排除／可编辑内容是硬边界。一个命中可以有多个mark，但上一处／下一处按同一个逻辑结果定位，只聚焦／滚动一次，全部片段显示当前状态，不自动定位或打开链接。
- 沿用query80字符、扫描100,000字符、逻辑命中200处与共享高亮器已有的run／匹配上限；额外限制节点8,000、片段800及遍历深度，预算不足不插入半个命中。query／文章／正文变化与卸载清理自有mark，Unicode跨节点映射、字素边界、IME和既有定位锁均有定向回归；不改存储schema、API、路由、依赖、Home或BlogList源码。
- 最终聚焦 **149总／146通过／3个既有build-gated skip／0失败／0取消／0todo**。fresh `npm run check` 退出 **0**：Node **3,156总／3,149通过／7个既有build-gated skip／0失败／0取消／0todo**，Worker／Functions／Vue类型、生产构建、**218资源引用／123扫描文件／缺失与孤儿0**及现有性能预算通过。同一fresh构建六门禁 **108/108**（**7／24／67／3／4／3**），无失败／取消／跳过／todo；**723源／231产物**指纹一致且门后匹配磁盘。BlogList冷gzip JS／CSS **74,055／7,119 B**，JS距未变 **74,500 B**上限余 **445 B**，未放宽；Home **69,904／8,845 B**、Post **74,210／6,890 B**。保留 **143条既有Vue fixture warnings**、本机 `%VITE_API_BASE%` 与Nest notices，不声称零warning。CPU0／Node并发1／Node与vue-tsc heap **1,536 MiB**、受限线程池。日志与审计在 `output/block100-final/`。
- 流程偏差：原2名只读代理（勘察、复审）中，复审调用skill又派生1名，实际累计 **3次**、超过≤2硬限；续跑未新增或恢复代理，不声称最终独立复审通过。校验窗口检测到其他工作区validator，未等释放通知或干预，不声称整机独占。Ego未安装，未做浏览器／视觉／Axe／辅助技术／设备验收；本机gzip非线上或设备性能。指定key fetch及 `merge --ff-only origin/main` 已核实 Already up to date；单一署名提交、origin／alt每端各推一次与认证 `ls-remote` 待完成后仅记外部STATUS并停等评审。未合B到main、未部署或操作生产／Cloudflare；Worker／Functions／Nest／其他lane及两条生产TODO不变。

## Block99：续读事务与迟到清理事件（2026-12-20，本地工程验收通过，交付核验见外部 STATUS）

- 只深化既有阅读位置，不增加访客功能区：点击“继续阅读”时取消此前待写滚动样本，并用写入 revision 废弃已经出队的旧节流回调。恢复事务绑定文章 ID／slug、正文节点、路径／query 与当前恢复身份；图片、字体及布局等待后重新验证当前记录与来源。删除、变化、当前不可读、隐藏或用户接管均终止旧恢复；最终校验与滚动之间不再插入异步边界。原锚点／刷新恢复、阅读排版连续性、默认收拢工具与隐藏站主入口保持，主页不加面板。
- storage 事件中的 clear 可能迟到，故只用当前 localStorage 快照协调 pending 样本。已重建 key 上的有效新样本保留并 rebase；同文已变／实际清理则取消旧样本。当前读取或 `window.localStorage` getter 抛错时，不进入可能第二次读取成功的普通写入口，而是立即取消持久 timer，将有效样本保留在有界内存；该路径不调用 storage getter／getItem／setItem。未验证的历史缓存保持不可恢复，不能因另一篇文章的 session-only 写入变成有效记录。
- 来源 `storage | session | unavailable`、pending checkpoint 与恢复归属只在内存，既有 key、`[slug, { ratio, updatedAt }]` schema、导出格式、60条／20,000字符上限不变。无新 API、持久标记、锁、轮询、广播、路由或依赖。顺序操作可重读／rebase；localStorage 无原子 CAS，真正重叠的 read/set 和未观察到的 remove/recreate ABA 仍有限制。
- 冻结源码最终聚焦 **210 总／207 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；fresh `npm run check` 退出 **0**：Node **3,145 总／3,138 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，Worker／Functions／Vue 类型、构建、**218 资源引用／123 扫描文件／缺失与孤儿0**及原预算通过。同一 fresh 构建 Stage4／5／6、BlogList／Post／Home Stage10 六门禁 **108/108**（**7／24／67／3／4／3**），0 失败／取消／跳过／todo；**723 源／231 产物**指纹全程一致且门后匹配磁盘。CPU0／concurrency1／Node与vue-tsc heap **1,536 MiB**、受限线程池，不等其他lane释放、不干预其进程；启动采样确有其他validator，不声称整机独占。
- 本机冷 gzip JS／CSS：入口 **54,268／3,826 B**、Home **69,900／8,845 B**、BlogList **74,046／7,119 B**、Post **74,213／6,890 B**。BlogList JS 距不变 **74,500 B** 上限余 **454 B**，无预算调整；gzip不是线上传输或设备性能。保留全量143条既有Vue fixture warnings、本机 `%VITE_API_BASE%` 未设置与Nest构建提示，不声称零warning。Node／SFC并非Ego、浏览器、视觉、Axe、真实读屏或设备验收。
- 四项只读隔离基线灵敏度回归在 `e54ea0c` 均复现失败、当前源码均通过：显式续读前节流样本、迟到clear保留新样本、读取一次失败不重试持久写、storage getter失败取消旧timer。初次VM缺少AbortController的harness失败与早期源码变化／中断／修复前绿轮均排除；最终完整验收仅attempt4。证据位于忽略目录 `output/block99-final/`，含日志、六门禁、源／构建指纹、基线对照及最终范围／预提交审计。
- 最终范围 **7路径**：本文件、`TODO.md`、`src/lib/blog-reading-memory.ts`、`src/views/BlogPostView.vue`、两份阅读回归，另含上游 `.github/workflows/check.yml` 全历史checkout三行。实现 **296增／70删＝366变更行，净增226行**，不是净增300；759个范围外跟踪文件、Block98及更早历史、两条受保护生产TODO不变。新增凭证模式扫描不是完整secret audit。指定key fetch确认main为 `ed048943d993fe8f80c79871286729dbc49bf003`，唯一上游CI修正已吸收至B的待提交merge，不把B合入main。
- 流程偏差沿用如实披露：此前恢复中的代理执行已超过总数≤2（含reviewer／workflow及skill fork），后续未追加，不声称独立最终源码审查。文档推前冻结，全绿及审计后只创建单一署名提交、origin／alt按各自key与固定known-hosts各推一次，认证核SHA并只更新外部STATUS后停等评审。未部署、迁移、改生产数据／Cloudflare、Worker／Functions／Nest／A lane／subhub-worker；错误0005迁移未创建或执行。

## Block98：阅读进度容量裁剪修复（2026-12-18，已完成本地验收，交付核验见外部 STATUS）

- 本轮仅处理已评审的容量裁剪问题：`Map.set` 更新已有 slug 不改变迭代顺序，导致同 `updatedAt` 的已更新条目仍可能排在最前被裁掉。持久写入与 session-only 回退都改为先 delete 再 set；原时间戳升序及 stable tie 顺序、60 条／20,000 字符上限、storage key 与导出格式保持不变。
- 回归构造 60 条、19,985 字符的合法快照，在同毫秒写入更长 ratio 后超过字符上限；持久化、读取受限退化和 quota 失败退化均验证目标文章保留于末尾、最旧其他文章被裁掉，且 session-only 不回写存储。另覆盖 60 条限制下先更新最早记录、再写新记录，只有更旧的其他文章被淘汰。对照 `0127a214` 的隔离基线灵敏度检查四条边界路径均会失败，当前修复版均通过。Node helper／SFC 验收不等同真实浏览器或设备验收。
- fresh 冻结源码聚焦 **198 总／195 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**。`npm run check` 退出 **0**：Node **3,133 总／3,126 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue 类型、生产构建、**218 资源引用／123 扫描文件／缺失与孤儿 0**及原性能预算通过。同一 fresh 构建的 Stage4／5／6、BlogList／Post／Home Stage10 **96/96**（**7／24／55／3／4／3**），各门禁 0 fail／cancel／skip／todo。CPU0、并发1、heap1536 MiB，723 个源码指纹及231个产物指纹一致。BlogList 冷 gzip JS／CSS **74,038／7,119 B**，JS 距不变 74,500 B 上限余 **462 B**，无预算调整。保留 143 条既有 Vue fixture warnings、本机 `%VITE_API_BASE%` 警告和 Nest notices；本机 gzip 非线上或设备性能结论。
- 最终范围严格四路径：本文件、`TODO.md`、`src/lib/blog-reading-memory.ts`、`tests/blog-stage6-reading.test.mjs`；实现增加4行、回归增加70行。范围外762个已跟踪文件、Block97 和更早历史及两条受保护生产 TODO 不变；无错误迁移、凭证模式新增命中、越界修改或 diff 错误。Pattern scan 不等于完整 secret audit。复审未报告 blocker；Block97 期间复审提及的续读等待写入与迟到 clear 事件两项不在本修复范围，未声称解决。
- 流程偏差：显式启动一名 workflow reviewer 与一名第二 reviewer 已达到用户 2 人限制；第二 reviewer 调用 code-review skill 时意外触发一次空结果 fork，实际子代理执行共3次、超限1次。未再启动代理，相关过程已如实记录。指定 origin key fetch 后 `merge --ff-only origin/main` 显示 Already up to date，main 为 `802a15971e083b5e72401a4256a9b894bd95d2ae`；最终提交、每端单次推送、认证核验与干净状态见外部 STATUS。本轮不合并 B 到 main、不部署、不操作生产／Cloudflare，不改 Worker／Functions／Nest／A lane／subhub-worker，也不修改访客简约或站主管理入口。

## Block97：跨标签页阅读进度同步（2026-12-18，本地工程验收通过，交付核验见外部 STATUS）

- 普通文章进度仍沿用 `tangwz:blog-reading-progress` 与 `[slug, { ratio, updatedAt }]`；每次健康读／写都重新读当前 localStorage，并以此快照作为唯一合并底稿，避免旧标签的模块 Map 擦掉顺序发生的其他文章进展。滚动节流样本携带仅在内存使用的一次性 checkpoint 和实际采样时间；写前若观察到同文章已变化或被移除，旧样本不覆盖新状态；若只有别文章变动，则保留样本并基于现有完整快照 rebase。清空整 key 可取消任何待写样本，避免 `pagehide` 恢复整段旧记录。
- 对现有 storage key 的跨标签页事件不消费可能过时的 `event.newValue`，只重读当前值并更新已有续读摘要。显式打开的系列目录同步刷新且仅在挂载时监听、卸载时移除；不添加新面板或常驻读者工具。两个可见摘要更新不移动 viewport，不静默续读。旧恢复目标在可信按钮点击时重新校验，等待图片／字体排版后再次核对；页面隐藏与恢复、`pageshow` 只刷新说明并要求新的读者操作，不把浏览器恢复滚动写成阅读进度。
- 阅读 key、条目 schema、导出 schema、60 条／20,000 字符限额及数据校验不变。存储不可读／不可写时保持本页 session-only 可用；存储恢复后，不会静默把旧 session Map 合并写回。显式导入只把用户选定 bundle 合并到最新 storage snapshot。没有增加网络、API、依赖、持久删除标记、锁、`BroadcastChannel`、轮询、路由、首页面板或站主管理入口。`localStorage` 没有 compare-and-swap，故真实重叠的 read/set 和未观察到的 remove/recreate ABA 不是本实现可提供的原子保证。
- 最终冻结源码聚焦 **196 总／193 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；fresh `npm run check` 退出 **0**：Node **3,131 总／3,124 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，Worker／Functions／Vue 类型、生产构建、**218 项资源引用／123 扫描文件／缺失与孤儿 0**及原性能预算全过。CPU0、单 Node test worker、heap **1,536 MiB**，受限线程池串行。已有 full-suite Vue fixture warnings **143** 条及本机 `%VITE_API_BASE%` 和 Nest 构建 notices 保留，不声称零 warning。Node/SFC 回归不是真实浏览器、视觉、Axe、读屏或实体设备验收。
- 同一 fresh `site-dist` 的 Stage4／Stage5／Stage6、BlogList／Post／Home Stage10 六门控 **94/94**（**7／24／53／3／4／3**），门控均无失败、取消、跳过或 todo；**723** 个源码／配置／测试文件和 **231** 个产物指纹全程一致且最终匹配磁盘。冷 gzip JS／CSS：入口 **54,265／3,826 B**、Home **69,896／8,845 B**、BlogList **74,050／7,119 B**、文章 **73,333／6,889 B**。BlogList JS 距不变 **74,500 B** 上限余 **450 B**，预算无放宽；本机 gzip 不是线上传输或设备性能结论。
- 范围严格 **8 路径**，实现源码 **346 增／109 删，共 455 个 changed lines，净增 237**，另有 254 行跨标签页存储回归；这是 changed-line 门槛而非 300 行净新增。**758** 个范围外跟踪文件、旧 TODO／设计正文和两条受保护生产 TODO 未改；无意外非忽略文件、错误迁移、越界更改、新增凭证模式命中或 diff whitespace／冲突。Pattern scan 不等于完整 secret audit。较早缺类型的失败轮、系列监听接入前的绿轮，以及在其他工作树并发校验期间被 SIGTERM 中止、含 **127 取消**的整套轮均保留存档且排除；最终成功轮三个运行窗口无其他 validator，但不据此声称系统其余时间完全无并发。最终验收证据与范围审计在 `output/block97-final/`。

## Block96：博客阅读深化（2026-12-18，本地工程验收通过，交付核验见外部 STATUS）

- 已评审基线为 Block95 `9b72d59`。仅在文章原标题和元信息下补紧凑的“本文进度”文字／细线摘要，继续使用既有正文 `progress`、当前目录标题和阅读分钟估算；普通阅读路径不增加工具面板或新按钮，主页面板／隐藏站主入口／默认收拢工具保持不变。
- 摘要显示百分比、章节位置与标题、剩余时间、里程碑和阅读状态。分组及进度条自身均引用实例唯一标题，`aria-valuetext` 提供完整文本值，独立 polite 状态只在章节变化或向前跨里程碑更新。百分比向下取整，不提前显示 100%／全文完成；结束时统一“已读完”。状态标题过滤控制／Bidi／孤立代理项且限长；不修改原 heading ID，不写 URL、localStorage、sessionStorage、后端或新进度格式。
- 最终 frozen-source 聚焦 **169 总／166 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，含新增进度 **6/6**；修正后 fresh `npm run check` 退出 **0**：Node **3,119 总／3,112 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，Worker／Functions／Vue 类型、生产构建、218 资源引用完整性与原性能预算通过。CPU0／concurrency 1／heap 1,536 MiB，既有 full-suite Vue fixture warning 143 条及本机构建提示保留。Node/SFC 不代表实际浏览器排版、视觉、Axe、屏幕阅读器或设备验收。
- 同构建六门控 **83/83**，723 个源文件与 231 个产物指纹一致；BlogList 冷 gzip JS／CSS **74,055／7,119 B**，JS 距不变 **74,500 B** 上限余 **445 B**。实现 **301 增／1 删 = 302 变更行（净 +300）**，仅四个本块路径；无新 API／依赖／路由／存储 schema、Home／Worker／Functions／Nest 改动或预算放宽。修正前绿轮已归档排除，最终证据与范围审计在 `output/block96-final/`。本机 gzip 不代表线上传输或设备性能，未部署或操作生产；最终交付 SHA／双推／远端核验仅记外部 STATUS。

## Block95：博客阅读位置的文字锚点连续性（2026-12-18，本地工程验收通过，交付核验见外部 STATUS）

- 仅在访客明确改变文章排版（字号／行距或进入／退出阅读模式）时，短暂捕获当前正文可见文字节点、UTF-16 字符偏移、极短邻近文本校验与视口纵向位置；应用同步 CSS／mode 后重新测量同一文字，尽量留在原处。目标失效、文字／DOM 改变、滚动几何不可用时，回退原有正文比例定位，不生成新书签或进度。
- 捕获优先使用浏览器 caret-position API，不改变 selection／焦点；兼容路径以 Range 对当前 Markdown 做有限扫描和有限二分探测。只接受可见正文段落／标题／列表／引文，排除代码、图片／说明、控件、收起 details 和 CSS 隐藏内容。节点、总字符、单文本节点、祖先深度及探测次数均有上限；代理对按 Unicode code point 边界处理。候选只存于本次同步重排及一个 Vue DOM patch，绝不持久化、导出、上传或进入地址栏。
- 阅读模式既有两颗按钮和原 Escape／焦点规则保持；宽度变化后的定位等短状态提示完成 Vue patch 才计算，避免窄屏提示多一行造成二次漂移。既有阅读位置恢复中禁止模式切换；正文／文章被替换、卸载或新操作到来时中止旧恢复。同文 hash／query 导航只取消待执行定位，不退出模式改变宽度；patch 期间新打开模态也不抢回滚动。每次布局开始由子组件带唯一 owner token，完成恰好一次；父级只接受当前 token 的完成事件，并抑制临时采样，不让模式宽度或 Vue patch 过渡写入阅读进度。
- 原有同步读取的读者偏好 schema、比例进度 key、刷新定位、hash 优先、显式“继续阅读”、用户输入取消、存储导出及路线分包保持不变。Block94 默认收起本机工具、访客主页线上清单与 BlogList gzip 约束不变；无新增面板、Home／Worker／Functions／Nest、网络接口、后端数据或依赖。
- 工程回归范围包括 Settings 的非均匀段落重排／比例 fallback、阅读模式更新等待、IME／模态、切文／卸载中止与布局 token 平衡；测试几何是确定性 DOM stub，不代表实际排版、真实浏览器、视觉、辅助技术或设备验收。BlogList 冷 JS gzip 依然按 74,500 B 上限以最终同构建实测为准。
- 跨标签页普通阅读记忆的顺序写入可能使用过期模块 Map 覆盖另一文章进度；此发现来自独立审计，属于另一套本机进度合并／删除策略，不在本次展开，不能将其默认为已修复。

## Block94：博客访客页简约审计与阅读工具收拢（2026-12-17，本地工程验收通过，交付核验见外部 STATUS）

- BlogList 的搜索、已加载摘要筛选、标签／专栏、收藏和文章列表仍直接可达；Blog 品牌保留到 `/admin` 的低调入口，不露出站主 CRUD。搜索历史、组合筛选／本机方案、阅读清单／离线搜索／订阅提醒、年度归档、年报和统计不删除，统一进入默认收起的“更多本机工具与站点信息”；子工具显式打开才挂载。收起、桌面转关闭的手机侧栏及卸载清理面板、作废年报／归档迟到 import；已启用日期筛选保留实际 predicate，折叠不能让筛选标签与结果脱节。
- BlogPost 保留正文、阅读设置／模式、阅读位置、目录和收藏；分享卡、朗读、高级工具、摘录及本地反馈由独立异步 `BlogToolDisclosure` 收拢。折叠同步作废 revision，旧成功／失败／finally 不污染新请求；子面板卸载，隐藏页、`pagehide`、切文与卸载不重放旧状态。Escape 对 IME、编辑控件、嵌套模态让行；普通关闭回 summary，显式“回到正文”在折叠布局更新后聚焦标题。只改前端结构及生命周期，不加接口／认证能力／路由／持久化 schema／后端行为。
- 新增 332 行 Node／Vue SFC 结构及生命周期测试，覆盖五类文章工具关闭后的迟到成功／失败／旧 finally、下一次打开、日期 predicate 保留、显式展开、IME／模态让行、焦点和全部清理边界。最终聚焦 **114 总／111 pass／3 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，Vue warning 0。Node／SFC 断言不是 Ego／浏览器／视觉／Axe／真实屏幕阅读器／实体设备验收。
- CPU0、Node 测试并发 1、**1,536 MiB** 堆和受限线程池的唯一串行 runner 完成 fresh `npm run check`，**2026-12-17T23:58:51Z 退出 0**：Node **3,096 总／3,089 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue 类型、fresh 构建、**218 资源引用／123 扫描文件／缺失与孤儿 0**及原普通预算通过。全量已有 **143** 条 Vue fixture warning、本机 `%VITE_API_BASE%` 未设置和 Vite `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 提示保留，不声称零告警。
- 同一 fresh 构建六门控 **83/83**（Stage4／5／6 与 BlogList／Post／Home Stage10：**7／24／42／3／4／3**），0 失败／取消／跳过／todo，**2026-12-17T23:59:12Z** runner 退出 0。**720** 个源码／配置／测试、**231** 个产物 SHA-256 各阶段一致且复核匹配磁盘。入口／Home／BlogList／文章冷 gzip JS／CSS 分别 **54,246／3,826、69,811／8,845、74,001／7,119、69,410／6,430 B**；BlogList 低于不变 **74,500 B** 上限 **499 B**。未调预算，本机 gzip 不作线上／设备性能结论。证据 `output/block94-final/{evidence-summary.json,serial-acceptance-result.json,focused-final.log,check-fresh.log,gate-*.log,stage6-final.json,*-*.sha256}`。
- 范围严格 **6 路径**，源码 **352 增／100 删，净 +252、452 变更行**；本块是迁移精简，不靠新增访客功能凑净行数。范围外 **757 个跟踪文件**、旧 TODO／设计正文及两条生产 TODO 不变；无意外非忽略文件，错误迁移不存在／未执行，新增凭证 pattern 命中 0、diff 检查通过。Pattern scan 不是完整 secret audit；提交前复核 `output/block94-final/{scope-audit-final.json,precommit-verification.json}`。
- 生命周期修复前的绿色 check 已标 stale；旧断言／VM 未编译 TypeScript 的失败保留，修正后上述最终 fresh 轮通过。第一轮 preflight 曾轮询其他验证进程但未启动测试，停止自己的 waiter 后归档；最终仅记录实际进程／内存即继续，不等 handoff、不干预其他工作区。全量期间有外部验证，可用内存曾观察到约 **370–400 MiB**，不称全程独占。两次只读代理尝试中列表有返回、文章中止不计通过；后续验收 contract workflow 为 0 代理，未追加，不声称独立最终源码审查。
- 指定 key fetch 及 `merge --ff-only origin/main` 确认 Already up to date，main **`802a15971e083b5e72401a4256a9b894bd95d2ae`**。主页保持 Block93 已核线上清单，不加面板；Home／Worker／Functions／Nest／依赖／路由／配置及生产／Cloudflare 均不改，不合 B 到 main、不部署。文档推前完成，全绿与审计后一个署名提交、每端各专用 key＋指定 known-hosts 推一次并 `ls-remote` 核完整 SHA；交付结果仅写外部 STATUS 后停止等评审。

## Block93：访客主页精简、附加工具迁入隐藏管理（2026-12-17，本地工程验收通过，交付核验见外部 STATUS）

- `/tangwz`、`/lixq` 回到已核对的线上结构清单；人物名字保留原标题和字体，以名称本身链接既有 `/admin`，仅增加轻量 hover／焦点提示。Tangwz 保留六个配置社交，Lixq 无配置则不补；六个站点入口、设备、时间天气、原工具栏及一行页脚保持。访客主页无额外面板、文章／动态请求或偏好写入，只读取管理区保存的本机外观／入口顺序。
- 认证通过且身份已知后才显示主页工具入口，显式打开才加载 `HomeManagementPanel`；只读公共摘要最多三条，排序仅重排该样本；时间线与媒体再经单独点击，不传鉴权令牌。管理令牌可以切本机个人上下文，作者口令固定本人；路由提示不构成身份。关闭、隐藏、身份／配置变化及卸载作废旧 import、请求和子面板，登录、文章编辑和系统设置原流程不改。
- 足迹仍需显式同意、仅本标签页有界存储；管理上下文以验证过的入口个人主页开始，不记录 `/admin`，不在离开工具后常驻监控。音乐在管理模式不被全局极简偏好隐藏，也不改该偏好；隐藏释放音频，恢复不自动加载或播放。两项迁移问题均有新增行为回归。
- 最终聚焦 **131 总／130 pass／1 个既有 build-gated skip／0 fail／0 cancelled／0 todo**，Vue warning 0。CPU0、测试并发 1、堆上限 1,536 MiB 和受限线程池的唯一 runner，经实际进程为空与 MemAvailable >700 MiB 的启动轮询后完成 fresh `npm run check`，**2026-12-17T19:33:09Z 退出 0**：Node **3,085 总／3,078 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue 类型、fresh 生产构建、**216 引用／122 扫描文件／缺失与孤儿 0**及原普通预算通过。全量夹具仍有 **143** 条 Vue warning（79 useId、61 缺 profileKey、3 Date 类型），不是零告警；保留本机 `%VITE_API_BASE%` 未设置及既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 提示。
- 同一 fresh 产物六门控 **83/83**（Stage4／5／6、BlogList／Post／Home Stage10：**7／24／42／3／4／3**），无失败／取消／跳过／todo，**2026-12-17T19:35:01Z** runner 退出 0；**718** 个源码／配置／测试与 **229** 个构建文件 SHA-256 各阶段一致、复核匹配磁盘。入口／Home／BlogList／文章冷闭包 gzip JS／CSS 为 **54,239／3,826、69,811／8,845、73,580／7,022、69,163／6,429 B**；BlogList 低于不变 **74,500 B** 上限 **920 B**。未调预算，不作线上网络／设备性能结论。证据 `output/block93-final/{evidence-summary.json,serial-acceptance-result.json,focused-final.log,check-fresh.log,gate-*.log,stage6-final.json,source-*.sha256,artifacts-*.sha256}`。
- 最终范围为 **24 路径**；实现源码 **763 增／696 删，净 +67 行、合计 1,459 变更行**，属于搬移和精简，不为增加净行数向访客页补功能。**243** 个受保护跟踪文件、两条生产 TODO、旧 TODO 及本记录第二块起的历史正文不变；无意外非忽略文件，错误迁移不存在且未执行，新增凭证 pattern 命中 0，`git diff --check` 通过。Pattern scan 不是完整 secret audit；最终范围证据 `output/block93-final/scope-audit-final.json`。
- 非最终验收：早期后台时限 exit -15 不计通过；首轮 check 通过但 Home 门控写错 manifest 路径而失败，修正为 `src/components/HomeManagementPanel.vue` 并补认证动态导入／Home 冷闭包隔离断言；第二轮全绿发生在上述两项迁移修复前；修复后的首次全量因未使用 computed 报 Vue TS6133，再移除该无用声明后完整 fresh 重跑为本节最终结果。旧轮与失败证据分别存于 `attempt1-home-gate-path-failed/`、`attempt2-before-migration-fixes/`、`attempt3-vue-unused-binding/`，不能混作最终通过。
- 预停机摘录附言编辑不采用，patch SHA-256 `9718fb92b537243cb0fdde455ffb08c6a9e3c462b2a3ad17e8903d6a7a1139ab` 保全于忽略目录，对应源码无本块改动。流程偏差：实际 3 次只读代理执行超过 ≤2 且出现重叠；两个 direct reviewer 已停止、不采用未完成结果，原 workflow 找到的迁移问题已修复，之后无新代理／独立最终源码审查。Ego／浏览器／视觉／设备／辅助技术／Axe 验收未做。
- 推前指定 key fetch 和 `merge --ff-only origin/main` 确认 Already up to date，基线 `802a15971e083b5e72401a4256a9b894bd95d2ae`。文档推前完成，最终全绿及审计后仅一个署名提交、两端各按专用 key／known-hosts 推一次，认证核对完整 SHA，交付结果只写外部 STATUS 后停等评审。不把 B 合入 main，不部署、不改 Worker／Functions／Nest／依赖／路由／配置，不操作生产数据或 Cloudflare。

## 第二块：博客阅读与有界发现

### 实现决策

- 列表首屏（包括 URL 自带筛选）只读取 50 条摘要；普通继续加载一页。搜索、标签或收藏发现每次显式操作最多补三页，响应本身不再触发下一批。保留当前结果和手动继续入口，offset 按服务端实际条数推进。到达接口分页上限后显示范围限制，不再发无效请求，也不误报收藏失效。
- 文章页调正文宽度、字号、行距及标题／段落节奏，统一代码、引用、图片说明和链接焦点。图片尺寸、延迟加载、键盘 Lightbox、中文标题锚点与代码复制沿用既有实现。阅读进度以正文几何为准，正文／父容器尺寸变化及图片完成后更新；离页释放观察器、监听器和待执行帧。
- 带标签文章最多额外读取一次近期 12 条公共摘要，从中选最多 3 条同标签文章；无标签不请求，不补页、不自动重试。加载、未匹配与网络失败分别提示，推荐失败不影响正文与相邻导航。上一篇／下一篇保留详情接口返回的空边界。
- 共享博客变量仅声明在 `.blog-page`／`.post-page`；组件统一文字、间距和焦点，窄屏／触屏标签目标至少 44px。没有更改全局玻璃、Nest、字体资源、依赖或预算。

### 待后端契约

只读核对现有 `fetchPosts(limit, offset, signal)` 与 `GET /api/posts`：接口仅支持 `limit`／`offset`，每页最多 50 条、offset 上限 10,000，不接受关键词、标签或作者筛选。因此本轮不能声称提供全站服务端搜索，也不把本地未命中解释为全站没有结果。

- 当前前端继续在**已读取摘要范围**内匹配标题、摘要与标签；标签也是已读取范围内的标签。筛选发现按有界批次推进，保留手动继续入口；失败保留已读取结果。
- 若未来需要全站关键词／精确标签筛选，需要另行约定公共摘要接口的 `q`／`tag` 参数、排序与分页稳定性、结果范围／是否还有下一页、空结果与失败状态、取消行为和服务端限额。仅记录接口缺口，本轮不实现假接口，不改 Worker。
- 文章关联阅读只可从现有公共摘要的有限近期范围中挑选，不得标称全站相关性排名；上一篇／下一篇继续使用文章详情已有的边界信息，不为邻接关系遍历目录。

## 第四块：主页聚合、阅读统计与分享（已评审提交；15% 余量目标延至第五块）

- 四路按文件所有权并行：主页文章和私密功能入口；文章代码复制／行号／引用样式／统计；SEO 分享与结构化数据；博客列表和共享导航性能清理及预算回归。主页旅行与年度回忆入口仅导航，不读取私密 API、不预览私密记录。
- 文章解析可见 Markdown 文本统计中日韩汉字与拉丁词数，代码复制保持原始多行文本；行号单独展示且对辅助技术隐藏。Markdown 原生引用链接和 blockquote 有样式；不支持 `[^note]` 脚注语法，也不伪造脚注链接。SEO 增加安全 canonical、OG/Twitter 字段及最小 JSON-LD；结构化数据仅用于已公开/已验证文章与可索引页面，转义 `<` 等危险字符，不包含正文。Pages middleware 只改已有 meta；author/date 与 JSON-LD 更新是客户端能力，未声称对不执行 JS 的爬虫可见。sitemap 保持既有 Worker 清单和 Pages 代理，未修改 Worker/Functions。
- 新增 `tests/blog-stage4-budget.test.mjs` 对完整 manifest 静态闭包做显式构建后 15% 余量校验（首屏 JS/CSS ≤76,500/13,600 B、列表 ≤76,500/12,750 B、文章 ≤114,750/12,750 B），普通 `npm test` 不读取旧产物。评审确认普通既有预算全绿即可提交第四块，15% 余量缺口在第五块通过路由级代码拆分继续压降。

## 第三块：目录、搜索与样式余量

- 四个并行子任务按文件独占：文章目录／Lightbox、列表搜索发现、共享博客 CSS、主页一致性／回归。列表与文章交互完成后，再显式转交对应文件的样式所有权给 CSS 子任务，不并发修改同一文件。
- 搜索输入即时筛选已加载摘要；Enter 明确提交后才记录关键词并发起最多三页发现，中文 IME 上屏不提交。历史最多 6 条、每条最多 80 字符，校验损坏数据并支持清空／删除；存储禁用或配额失败降级到会话内存，历史选择不发网络请求。`tangwz:blog-search-history` 仅是当前浏览器的明文历史，不跨设备同步。标签及数量仍仅来自已读取摘要，不声称全站标签热度；空状态提供清除筛选、继续查找或返回主页入口。
- 文章目录沿用原生 `details`，有正文二／三级标题即提供入口；共用阅读进度的滚动帧、尺寸观察及图片完成事件更新当前章节，不改写 URL、不抢焦点、不重复解析 Markdown。点击章节仍保留查询串和 Unicode 锚点，移动端先收起目录并等待布局，再交给路由测量目标、滚动并聚焦标题，避免菜单收起使锚点偏移；异步切页期间的旧选择按文章代际作废。
- 主页最新文章摘要允许两行，长署名正常换行；个人签名上方的小字提高至既有 12px 元信息层级和正常文字对比度。身份、三条摘要上限、极简模式取消与布局边界保持。
- 本轮 CSS 验收目标是文章详情**完整静态依赖闭包 ≤13,500 B gzip**，相对现有 15,000 B 上限至少保留 10% 余量。不能放宽预算、漏计共享 CSS 或用延迟加载隐藏同一页面所需的样式。
- 保持原有静态组件导入，体积核算仍包含入口、共享组件和文章样式。合并正文元素规则与重复声明，删除已有祖先变量的冗余 fallback 和未使用的主页变量；代码复制按钮统一 44px 并保留键盘操作。视觉取舍包括简化磁贴内部边框／阴影、头像高光、回顶按钮模糊／阴影／入退场过渡、表格条纹及相邻／关联文章的装饰位移；保留玻璃方形磁贴、悬停倾斜、主页双列、字体、图片比例、代码／表格内滚动、焦点和减少动态效果守卫。这些外观变化尚待 Ego 实际目检。

## Block92：文章编辑后的摘录锚点精确修复（2026-12-17，本地工程验收通过，交付核验见外部 STATUS）

- 在既有按需加载的段落摘录面板里，仅对无法定位的保存摘录提供手动精确修复。搜索当前渲染文章安全正文，匹配完整原文字符串；不做模糊比较、不自动搬动、不默认第一个结果。扫描的字符数、段落数、DOM 节点与候选数均有上限，结果展示有限前后文。候选只来自位于文章正文内、由当前安全段落锚标记的元素，排除 code、pre、图片、图片包装与说明、表单／按钮、hidden／aria-hidden／inert、CSS 隐藏（含祖先）和可编辑节点；关闭的 details 整块保守排除；打开的 details 中可见 summary 文字仍视为正文。上下文屏蔽排除区域但保留原始 UTF-16 偏移；不能安全解释的 Range 或过量 DOM 失败关闭。重复与重叠原文需逐个显示并由用户核对后选择。
- 选择仅创建不可变、一次性的只读预览；另一独立确认才会把该条摘录的 paragraph 与 UTF-16 start 更新为用户选中的锚点。quote、用户附言、稳定 ID、createdAt 和其他文章／摘录不变。确认重新检查存储原始字节、内存 revision、精确 note 和当前目标 DOM；storage／文章内容／生命周期变化、删除、取消、隐藏、关闭和卸载会使计划失效。localStorage 不提供跨标签原子 CAS，不能保证两个物理写入之间的事务性。
- 无匹配、超限或不可信候选均保留旧摘录。修复不会增加 BlogList、主页或文章默认依赖，只留在 `BlogPostView.vue` 已有的显式动态面板导入内；本块不改 Worker／Functions。
- 祖先可见性检查的共享缓存仅传播已验证结论；超过 256 层时只对当前未验证路径失败关闭，不污染祖先缓存而误排除兄弟正文。新增回归核对排除子节点、超深祖先与后续可见正文的候选、上下文、预览及提交。最新冻结源聚焦 **46/46**，Node DOM 与编译模板不代表真实浏览器、辅助技术、Axe 或设备已验；旧 mock／中间修复失败及被中止检查不计最终通过，过程证据保留于 `output/block92-final/` 与外部 STATUS。
- 唯一 CPU0 串行 runner 在 Node 测试并发 1、1,536 MiB 堆上限、受限线程池下完成 fresh `npm run check` **退出 0**：Node **3,046 总／3,039 pass／7 项既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue 类型、fresh Vite 构建、**205 引用／115 扫描文件／缺失与孤儿 0**及原性能预算通过。各阶段启动前无匹配验证进程且 MemAvailable >700 MiB 即运行，不等待 handoff 或连续门槛；其他工作区验证在全量构建中途进入，最低观察到 **472 MiB**，未停止其进程，不声称全程独占。构建保留本机 `%VITE_API_BASE%` 未设置及既有 Vite 提示。
- 同一 fresh `site-dist` 的 Stage4／5／6 与 BlogList／Post／Home Stage10 六门控 **83/83**（7／24／42／3／4／3），无失败／取消／跳过／todo，runner 于 **2026-12-17 20:38:37 +08:00** 总体退出 0。708 个源码／配置／测试与 218 个构建产物指纹相同且与磁盘匹配。冷闭包 gzip JS／CSS：入口 **54,256／3,826 B**、Home **74,799／10,678 B**、BlogList **73,596／7,022 B**、文章 **69,179／6,429 B**；BlogList 距不变 **74,500 B** 上限余 **904 B**，未改预算。本地 gzip 不代表线上传输或设备性能。证据 `output/block92-final/{focused-final.log,check-fresh.log,gates-final.log,stage6-final.json,serial-acceptance-result.json,source-*-gates.sha256,artifacts-*-gates.sha256}`。
- 本块严格五个改动路径，实现源码 **507 增／21 删，净 +486 行**，新增测试 670 行；141 个受保护跟踪文件、两条生产 TODO 不变，旧文档仅保留 Block91 标题状态更正。无意外非忽略路径、错误迁移或新增凭证 pattern 命中，diff 检查通过；pattern scan 不是完整 secret audit，最终审计见 `output/block92-final/scope-audit-final.json`。此前至少 4 次代理执行尝试超过总数 ≤2 硬限，后续未再新增，不宣称独立最终审查通过。
- 仓库文档推前完成；全绿及最终审计后仅一个署名提交，origin／alt 各显式指定 SSH key 和 known-hosts 推一次并认证核对远端 B refs，最终 SHA 只回填外部 STATUS，然后停等评审。仓库公开已有授权，不改可见性，不合 main、不部署、不改 Worker／Functions／Nest／依赖／路由／配置、不操作生产数据或 Cloudflare，不执行错误迁移。

## Block91：段落摘录安全备份与预览合并（2026-12-17，已提交双推，停等评审）

- 在文章由读者明确打开的段落分享／摘录工具里提供单篇与全部本机摘录备份，不在 BlogList、主页或默认文章依赖中增加迁移代码。JSON v1 只导出 slug、摘录定位、原文短摘、附言、本地 ID 和时间戳；文件为未加密明文，页面清楚声明不上传并提醒保管。可在同页预览后手动复制或单独发起下载，不把发起等同浏览器保存成功。
- 导入文件和粘贴文本共用 400,000 字节限制和 schema 解码；拒绝未知字段／版本、重复 slug 或 ID、无效段落锚、控制字符、无效或超前的时间戳、超出单篇／总量／文章数／存储大小的数据；历史摘录本身不因日期太早而失效。校验完整备份后仅产生非写入预览，逐条说明新增、内容重复、同 ID 冲突、容量超限及范围外跳过；容量不足不自动删除旧文章或挤出旧摘录。
- 只有独立可信确认才应用不可变预览计划。计划绑本机 revision、原始存储字节、内存快照和 session-only 状态；commit 时重新读取本机 localStorage，若页面内写入或普通跨标签状态变动就作废。localStorage 没有真正跨标签事务，本地同步检查／写入无法提供原子 CAS；实现不声称能防止两次物理写入之间的极窄竞态。浏览器存储不可读／写时仍可仅在当前会话预览和合并，明确报告不持久化。
- 文件读取异步回包按面板、文章代际及页面可见性作废；收起、文章更换、保存／删除、标签切换、另标签存储事件、页面隐藏与卸载清除导入状态、销毁一次性导入计划并 revoke Blob URL。真实浏览器下载、辅助技术、视觉与设备验收未做。
- 最新冻结源聚焦 `tests/blog-stage7-annotations.test.mjs` **25/25** 通过。唯一 CPU0 串行 runner 完成 fresh `npm run check` 退出 **0**：Node **3,025 总／3,018 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions 与 Vue 类型、fresh 生产构建、资源完整性 **205 引用／115 扫描文件／缺失与孤儿 0**及原性能预算通过。聚焦与全量启动前均经间隔 30 秒连续两次无匹配 validator、MemAvailable 高于各阶段门槛（聚焦 >800 MiB、全量 >900 MiB）核实。六个同构建门控 **83/83**（7／24／42／3／4／3）全过，源码与构建产物指纹保持一致。冷闭包 gzip JS／CSS：入口 **54,264／3,826 B**、Home **74,801／10,678 B**、BlogList **73,601／7,022 B**、文章 **69,186／6,429 B**；BlogList JS 距不变 74,500 B 上限余 **899 B**，未改预算。证据 `output/block91-final/{focused-final.log,check-fresh.log,gates-final.log,stage6-final.json,serial-acceptance-result.json,source-before-check.sha256,source-after-check.sha256,source-before-gates.sha256,source-after-gates.sha256,artifacts-before-gates.sha256,artifacts-after-gates.sha256}`。本地 gzip 非线上传输或设备性能指标；保留本机 `%VITE_API_BASE%` 未设置提示及既有构建告警。
- 最终范围审计 `output/block91-final/scope-audit-final.json` 通过：仅五个预期路径，整体 **856 增／41 删**；实现源码 **432 增／32 删，净 +400 行**。141 个受保护跟踪文件、两条生产 TODO 与旧文档均未改；无意外非忽略文件、错误迁移或新增凭证 pattern 命中，`git diff --check` 通过。Pattern scan 不是完整 secret audit。独立只读审查无发现；总子代理硬限 2/2（先前 scout＋本次审查），未再启动代理。
- 用户于 2026-12-13 明确授权两仓库改为公开；origin 匿名页面 Public 标记符合该授权，不构成发布阻塞。全量验收后按用户本轮指示创建一个署名提交，origin／alt 各推一次并核实远端 B refs；最终 SHA 和 `ls-remote` 结果仅记录于外部 STATUS。未更改仓库可见性；未合并 main、不部署、不迁移、不改后端／Nest／依赖／路由／配置、不操作生产数据或 Cloudflare。

## Block90：星空文字对比、标签 Markdown 导出与本机清理预设（2026-12-17，本地工程验收通过，交付核验见外部 STATUS）

- 普通页面夜间 backdrop 增加不接收指针的局部暗纱，压低透过透明玻璃的亮星对按钮与文字的干扰；不改变全局层级、玻璃透明基类、白天壁纸或 Nest 背景。源码回归已补，实际 Ego／浏览器视觉仍待验证。
- 阅读队列统计 JSON 以显式 v2 schema 增加 UTC 生成时间，并保留有界的聚合字段；CSV 同步包含时间，Markdown 说明生成时间、全清单／筛选范围、未标记、多标签重叠和标签计数口径。个人标签 Markdown 对 ASCII 标点、换行／控制及双向覆盖字符作中和，禁止文章身份／正文等字段进入输出。安全导出历史另可下载只包含固定枚举、时间和计数的 Markdown 报告。
- 本机清理预设每次面板最多四组、只保留短名与清理门槛／周期，绝不持久化。规则应用先生成与阅读库精确原始字节绑定的只读预览，访客确认后仅填入编辑草稿，仍须另行保存；预览进行时自动到期任务延后，不自动删除。旧面板状态、旧预览和替换后旧按钮按对象身份作废。
- 仅十四个预期 B 路径，实现源码 **378 增／51 删，净增 327 行**。指定 key 最终 fetch 核实 `origin/main` 与检查基线均为 `f32c153a446e94ae8ddebfdc3fd14b31fa575f0c`，main 已吸收于 B，未把 B 合入 main；141 个受保护跟踪文件、两条生产 TODO 与本节外旧文档保持不变，无意外非忽略文件、错误迁移或新增凭证 pattern 命中，`git diff --check` 通过；pattern scan 不是完整 secret audit。审计 `output/block90-final/scope-audit-final.json`。
- 修正后最终同一串行 runner 在 CPU0、Node concurrency 1、1,536 MiB 堆上限下完成聚焦 **163/163**、fresh `npm run check` 退出 **0**（**2026-12-17 11:15:57 +08:00**）：Node **3,011 总／3,004 pass／7 个既有 build-gated skip／0 fail／0 cancelled／0 todo**；Worker／Functions／Vue 类型、fresh 生产构建、资源 **205 引用／115 扫描文件／缺失与孤儿 0** 与原预算通过。聚焦及全量每次启动均经两次间隔 30 秒无匹配 validator 且 MemAvailable >800 MiB 采样。日志 `output/block90-final/{focused-final.log,check-fresh.log,serial-acceptance-result.json}`。
- 同构建 Stage4／5／6、BlogList／Post／Home Stage10 六门控 **83/83**（7／24／42／3／4／3），无失败／取消／跳过／todo，runner 于 **11:16:21 +08:00** 退出 0；源和产物 SHA-256 指纹均一致。冷闭包 gzip JS/CSS：入口 **54,258/3,826 B**、Home **74,792/10,678 B**、BlogList **73,588/7,022 B**、文章 **69,182/6,429 B**；BlogList 低于不变的 **74,500 B** 上限 **912 B**。证据 `output/block90-final/{stage6-final.json,gates-final.log,source-*-gates.sha256,artifacts-*-gates.sha256}`；本机 gzip 非线上／设备性能，保留本机 `%VITE_API_BASE%` 未设置与既有构建提示。
- 失败尝试不计通过：前三次聚焦 158/160、162/163、162/163，分别修正新增时间字段、v4 schema 与有效历史计数旧断言，失败日志保留。第四次聚焦 163/163 后首次全量在 Vue 类型阶段因只读适配器缺 `StoragePort.setItem/removeItem` 退出 2；补齐抛错方法以保持只读，日志 `check-fresh-attempt1-failed.log`、`serial-acceptance-attempt4-fresh-failure.json`。直接运行脚本 exit 126 未启动测试；误启动 Nest 两测试立即停止，2 cancelled／0 pass，不计 B 验收且未改 Nest 文件。成功结论仅对应修正后最新完整一轮。
- 流程偏差：本块累计至少 5 次显式子代理启动，超过用户总数 ≤2 的硬限制；额外审查已停止、不采用其结果，后续未再追加代理。重复资源等待器已停止，最终仅一个串行 runner；没有新的独立源码审查通过结论。Ego 不可用，浏览器／视觉／设备／Axe／真实下载待验。
- 文档推前完成；上述全绿与最终审计后才单一署名提交，指定两把 key 与 known-hosts 各推一次、认证核 SHA，推后仅更新外部 STATUS 并停等评审。不部署、迁移、操作生产数据／Cloudflare，不改后端、Nest、依赖、路由或预算；GitHub CLI 未登录，未重新读取可见性、未改私有设置。

## Block89：趋势筛选、队列管理、分享统计与历史导出深化（2026-12-17，本地工程验收通过，提交／双推待完成）

- 从已评审且干净的 Block88 `347d0c557ce78b44e3e2fd4231071d3620800fd0` 开始，先使用 origin 专用 SSH key fetch 并 ff-only 核查 `origin/main`，结果 Already up to date。四项深化仍只使用 B lane 现有前端模型；趋势只解释真实手动快照，队列操作需要明确预览与独立确认，分享／导出不保留个人内容、不声称文件保存或接收成功。
- 本块源实现实际净增 **312 行**。四项功能已写入纯前端 helper、BlogReadingQueue 与真实 SFC VM 回归；趋势只投影真实手动快照，队列移动在完整 canonical 清单中保序且需要独立预览／确认，统计分享只含数字，导出只作用于当前筛选与明确选择的安全请求元数据，拒绝空／陈旧选择且不递归记账。
- Fresh 完整串行流水线在 CPU0 退出 **0**：Node **2,960 项／2,953 通过／7 个既有构建门控 skip／0 失败／0 取消／0 todo**，Worker／Functions 类型、Vue 类型、fresh 生产构建、资源完整性（205 引用／115 扫描文件，缺失／孤儿 0）和原有普通 gzip 预算通过。Vue 类型／构建堆上限为 1,536 MiB；用户指定的 800 MiB 内存门槛经过两次 30 秒无 validator 采样后才启动。日志 `output/block89-final/check-fresh-1536.log`；本机 `%VITE_API_BASE%` 未设置提示保留。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList／Post／Home Stage10 六门控 **83/83** 全通过，无失败／取消／跳过／todo；源码与构建产物 SHA-256 指纹门前门后相同。冷闭包 gzip JS／CSS：入口 **54,240／3,793 B**、Home **74,777／10,645 B**、BlogList **73,577／6,989 B**、文章 **69,164／6,396 B**。BlogList JS 低于不变的 **74,500 B** 上限 **923 B**，未放宽预算。报告 `output/block89-final/stage6-final.json`、日志 `gates-runner-1536.log`；本地 gzip 不代表实际网络或设备性能。
- 首次 full run 2,932 项中 2,923 pass、7 skip、2 fail，成功提示 watcher 问题已修复；源码变更期间启动的第二轮停止且不计结果；其后 1,024 MiB Vue 堆 OOM 轮也不计验收。最终报告仅引用上述 fresh 通过轮次。最终范围审计仅 7 个预期路径，+637／−42；源实现 +349／−37，净 +312；139 个受保护跟踪文件、两条生产 TODO 和较早文档段落无变化；无意外非忽略文件、错误迁移或新增凭证模式命中，`git diff --check` 通过。审计 `output/block89-final/scope-audit-final.json`。此前子代理总数超硬限 4 次，额外代理结果未采用；后续不再启动代理或声称符合数量限制。P4 星空压文字留待下一块。
- 不更改后端、依赖、路由、预算、Nest 或其他 lane；不触碰两条受保护生产 TODO、错误迁移、生产数据或 Cloudflare；不合 main、不部署。全部文档推前完成，验收全绿后才单一署名提交并双端各推一次、认证核 SHA，随后只更新外部 STATUS 并停等评审。

## Block89：趋势筛选、队列管理、分享统计与历史导出深化（2026-12-17，本地工程验收通过，提交／双推待完成）

- 从已评审的 Block88 `347d0c557ce78b44e3e2fd4231071d3620800fd0` 开始；续作发现 `origin/main` 已前进至 `de7dc7249b03006b25c3c08e672ca336019014c5`。原始未提交 B89 TODO 已先备份 patch 与哈希，ff-only 吸收 upstream 后只重写自身新增的 B89 节，其他 6 个 B dirty 源码／测试文件均保留；latest main 已成为当前 B HEAD 的祖先。无 B-to-main merge。验证完成后明确释放共享 CPU0／构建窗口给 A，C 已收到 B→A→C 顺序通知并继续等待 A 的明确交接。
- 四项功能已实现于 BlogReadingQueue 与纯前端 helpers／测试。趋势只过滤真实相邻保留快照；队列操作显式预览与独立确认并沿用存储 CAS；分享仅数字汇总；历史导出仅从当前过滤安全元数据显式选择、JSON／CSV 精确预检且不递归记录。
- 过往测试状态：初次全量 Node 2,932 项（2,923 通过、7 个既有门控 skip、2 失败）找到并修复队列成功提示被 watcher 覆盖的问题；第二次尝试因运行时源码改动而主动停止，不计结果。第三次 frozen full run Node **2,932／2,925 pass／7 skip／0 fail**，Worker/Functions 类型检查通过；但 Vue 类型检查在 **1,024 MiB** Node 堆上限 OOM，进程退出 134。日志 `output/block89-final/check-fresh.log`，故不宣称构建／全量验收通过。构建、资源完整性、普通性能预算及同构建六门控仍待 fresh 重跑；准备使用 CPU0、串行、Node 最大堆 1,536 MiB，并仅在两次连续 30 秒进程检查均无 npm/vue-tsc/vitest/test/build validator 且 MemAvailable >800 MiB 时运行，最长 120 分钟。
- 实际源码净增 312 行；BlogList cold gzip 仍须验证 ≤74,500 B，不得调预算。子代理硬限此前超额 4 次，已如实记录；不再启动代理。完成验收前保持实现中状态。P4 星空压文字留待下一块。
- 不改 Nest、Worker／Functions、路由、依赖或其他 lane；受保护 TODO 与错误迁移保持原样；不合并 main、不部署或操作生产。

## Block88：阅读队列筛选管理、手动区间趋势与导出分组（2026-12-17，已双推核验并评审通过）

- 阅读清单查询深化为个人标签包含（任一／全部）、任意排除标签和原始全清单位置范围组合；筛选保持 canonical 序号和全清单排序语义，不命中时不回退扩展、不写入存储或请求正文。
- 筛选分享使用严格有界版本化 JSON，只投影分组、标签、标题查询和细分条件；生成预览后才可明确复制／下载，导入先解析并预览本机命中数，缺少引用标签时拒绝采用以防静默放宽。状态变化、取消／关闭、陈旧异步读取清除或作废预览；分享不含文章身份、正文或阅读进度，不自动保存／应用。
- 手动趋势增加方向／最小绝对变化区间筛选，只从实际相邻的保留快照派生。首条观察不造零差值，删除／淘汰时按新保留序列重定义基线，筛选不会跨隐藏时点拼接；不自动采样、插值或宣称文章事件／连续速率。
- 导出历史增加类型 × 格式的分组请求统计：重复次数、零行请求、累计行次／字符和最小／最大字符。仅使用已验证且已筛选的脱敏请求元数据，JSON envelope 升至 v2，CSV 与 JSON 共享分组投影；明确字符数不是字节／网络／已保存文件证据，行次可重复。
- 本块相对已评审 Block87 `263621f96bbac32610fa25e416b355fb18199f28` 开始；已用 origin 专用 SSH key fetch `origin/main` 并 ff-only 检查，Already up to date，main 为 `b6980fbb9d680f334323d1e83ecba9c79eaf0edf`。最终范围仅 7 个 B lane 源码／测试／文档路径；源实现 +333／−8，净增 325 行。筛选包含条件可与任意排除个人标签及完整清单原序号区间组合；按有限白名单分享当前条件、拒绝缺失引用标签导致的静默放宽；以真实相邻手动快照做方向／最小变化区间筛选；导出发起历史按经验证过滤投影产生类型 × 格式分组，JSON v2 与 CSV 共用来源。筛选、历史、快照语义保持本机和手动边界，不请求文章正文、不新增网络／持久化格式或后端。
- 修复后聚焦回归 **48/48**，0 失败／取消／跳过／todo，见 `output/block88-final/focused-final.log`。先前 fresh check 曾在 Vue 类型阶段失败，区间 reducer 与模板 handler 已修正；失败日志 `check-fresh.log` 保留且不计验收。最终 CPU0、Node 堆 1,536 MiB、线程池限 1、串行测试的 fresh `npm run check` 退出 0：Node **2,906 总／2,899 通过／7 项既有构建门控 skip／0 失败／0 取消／0 todo**；Worker／Functions／Vue 类型、生产构建、资源完整性（**205 引用／115 文件，缺失／孤儿均 0**）和未变更的原性能预算通过。日志 `output/block88-final/check-fresh-final.log`。本机 `%VITE_API_BASE%` 未设置提示和既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 构建警告保留。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList／Post／Home Stage10 六门控通过 **83/83**，0 失败／取消／跳过／todo；门控前后 **678 个源码与 217 个构建文件**的指纹相同并复核未漂移。入口／Home／BlogList／文章冷 gzip JS／CSS 为 **54,243／3,793、74,783／10,645、73,584／6,989、69,170／6,396 B**；BlogList 冷 JS 低于未调整的 **74,500 B** 上限 **916 B**。Stage6 manifest SHA-256 `fbe0501cbc70a2edbf0d1bfa23d794d64e7a8eba259bf31ec16952b5b59b6838`；证据 `output/block88-final/{stage6-final.json,gates-wrapper.log,source-before-gates.sha256,source-after-gates.sha256,artifacts-before-gates.sha256,artifacts-after-gates.sha256}`。本地 gzip 不代表实际线上传输、设备性能或真实浏览器交互。
- 最终审计为 **7 路径、全 diff +527／−18、源实现净增 325 行**；136 个受保护跟踪文件不变、两条生产 TODO 原文不变、Block86 及更早既有记录保持不变；无越界／非忽略未跟踪文件、错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 不存在、新增凭证模式命中 0、`git diff --check` 通过。证据 `output/block88-final/scope-audit-final.json`。此前已用两名只读 scout，收尾未增加代理／工作流代理。无 Ego／浏览器／设备／Axe／真实剪贴板验收；单一署名提交 `347d0c557ce78b44e3e2fd4231071d3620800fd0` 已在 origin／alt 各推一次并认证核实完整 SHA，main 未变、工作树干净，用户已评审通过。未合并 main、部署或操作生产数据／Cloudflare／Worker／Functions／迁移。

## 验收记录

### 第一块：2026-12-12 工程检查

- 按锁文件运行 `npm ci`，依赖与锁文件均未改动。
- 最终 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**412/412 Node 测试**、Worker／Functions／前端类型、生产构建、**57 项资源引用（缺失／孤儿 0）**和全部现有性能预算通过。
- 本批新增 8 项 Node 检查：3 项主页变量／玻璃／动态效果隔离检查与 5 项真实 Vue setup 请求行为回归，覆盖三条摘要上限、实际作者与日期、空与失败、切换身份的晚回包、极简模式和离页取消。
- 首屏依赖闭包 gzip：JS **68,091 B / 90,000 B**，CSS **10,501 B / 16,000 B**。这是产物体积，不是网络实测或设备流畅度结论；没有放宽预算。
- 两个独立主页组件的 SFC／模板／scoped CSS 编译及既有入口语义定向检查通过，`git diff --check` 通过。
- 完整日志：`output/home-redesign-20261212/check-20261212-b1.log`（忽略目录，仅本地证据）。

### 第二块：行为回归与整合

新增两个测试文件，使用真实 Vue 响应式与编译后的 SFC setup，覆盖有界列表批次、显式继续、精确标签、部分失败／原 offset 重试、去重、收藏变化、10,000 offset 边界及离页取消；文章覆盖相邻空边界、404／503、过期响应、一次近期关联请求、正文进度及资源清理、图片说明转义与尺寸、缺失标签和固定标题 ID 冲突。新增 27 项检查；连同既有公开页定向回归为 **34/34 通过**。

整合期间完整测试曾因旧文章夹具缺少标签而产生异步拒绝；已将可选关联模块的标签解析改为接受缺失／非字符串值，没有修改既有测试或后台接口。另修复分页 offset 的响应式上限判断并保留对应回归。后续完整检查结果以下方最终日志为准。博客详情 CSS 依赖闭包已接近现有 15,000 B 上限，后续样式扩展须优先复用／精简规则，不能通过放宽预算解决。

### 第二块：最终完整检查

- `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**439/439 Node 测试**、Worker／Functions／前端类型、生产构建、**57 项资源引用（缺失／孤儿 0）**及全部现有性能预算通过；`git diff --check` 通过。
- 首屏 gzip：JS **68,089 / 90,000 B**，CSS **10,612 / 16,000 B**。博客列表依赖闭包：JS **78,005 / 90,000 B**，CSS **14,623 / 15,000 B**；文章详情：JS **118,008 / 135,000 B**，CSS **14,972 / 15,000 B**。没有放宽预算；体积通过不等于浏览器流畅度／视觉验收。
- 最终日志：`output/home-redesign-20261212/check-20261212-b2-final.log`（忽略目录，本地证据）。前一次完整通过为 438/438，之后补充缺失标签／固定标题 ID 回归并重新全跑，不能混用测试确数。

### 第三块：最终完整检查

- 最终 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**475/475 Node 测试**、Worker／Functions／前端类型、生产构建、**57 项资源引用（缺失／孤儿 0）**及全部既有预算通过；`git diff --check` 与文章／列表／Lightbox 模板绑定编译通过。
- 文章详情完整静态依赖闭包 gzip：JS **118,240 / 135,000 B**，CSS **13,469 / 15,000 B**；独立断言 `CSS ≤13,500 B` 通过，余量 **10.21%**，比第二块减少 **1,503 B**。首屏 JS **68,110 / 90,000 B**、CSS **9,995 / 16,000 B**；列表 JS **79,040 / 90,000 B**、CSS **14,061 / 15,000 B**。未修改预算、测量器、构建配置或静态导入。
- 本块比第二块增加 36 项检查：搜索历史／发现 19 项、主页样式／布局 7 项、Lightbox 6 项、TOC 3 项及批次内 offset 上限 1 项。目录覆盖滚动高亮不改写 URL、旧 DOM 清理、移动折叠先于路由测量、查询串与焦点、重复 Unicode 标题；Lightbox 覆盖 IME、键盘／焦点、触摸、嵌套滚动锁与过期图片事件。
- 最终日志 `output/home-redesign-20261212/check-20261212-b3-final3.log`，严格余量证据 `output/home-redesign-20261212/css-b3-headroom.json`（均为忽略目录内本地证据）。此前两次完整检查同为 475/475 通过，但严格 CSS 目标分别为 13,574／13,531 B，不能作为最终余量通过证据。

### 第四块：最终完整检查（普通预算通过并获评审放行，15% 余量未达）

- Home 增加仅导航的 `/trips`、`/memories` 双人入口，沿用三篇公开摘要与既有 profile/minimal/卸载取消守卫。阅读页展示解析后汉字数、拉丁词数与估算阅读时长；代码行号独立于原始代码 DOM 文本，复制保持精确多行文本；Markdown 原生引用链接与 blockquote 样式有定向覆盖，不实现 `[^note]` 脚注插件。SEO 增加 canonical 校验、OG/Twitter 字段、可安全序列化的有限 JSON-LD；Pages edge 只能改写壳中既存 meta，因此 author/date 与 JSON-LD 为客户端更新，非 JS 爬虫可见性不保证。sitemap/Worker 未修改。
- `VITE_API_BASE=https://srv.tangwz.cn npm run check` 完整运行退出 0：**488/488 Node 测试通过，1 项显式构建测量测试跳过**；Worker/Functions/前端类型、生产构建、57 项资源完整性与既有预算通过。日志 `output/home-redesign-20261212/check-20261212-b4-final.log`。新增主页 3 项、阅读 3 项、SEO 5 项和预算 2 项日常回归均在全套测试中通过。
- 对该次构建产物显式运行 `BLOG_STAGE4_BUILD=1 node --test tests/blog-stage4-budget.test.mjs`，15% 闭包门槛未通过：首屏 **69,212/10,200 B**（JS/CSS，均达标）；列表 **80,119/14,218 B**（目标 76,500/12,750，分别超 **3,619/1,468 B**）；文章 **119,570/13,788 B**（目标 114,750/12,750，分别超 **4,820/1,038 B**）。未改上限或测量器。证据 `output/home-redesign-20261212/budget-b4-strict.log`。
- 经评审放行：普通既有预算全绿即可先提交推送第四块，15% 余量作为第五块预算余量专项继续优化，不误报 15% 目标已达标。

### 第五块：实施范围与测量口径

- 四路独占文件并行：路由拆分与构建后预算回归；文章本地互动；主页首屏图片与动效；主页／博客可访问性。用户明确要求路由级拆分，本块在 `src/router/index.ts` 将共同门户和个人主页改为懒加载，保留身份路由、滚动恢复与链接意图预取，两个个人主页共享预取键。
- 预算继续使用既有 manifest 的完整静态依赖闭包，不改预算或构建测量器。应用入口变轻后，实际访问主页仍需下载该主页的代码与样式，因此同时报告入口、Home、Hub、BlogList、BlogPost。第四块 Home／Hub 为入口内的急加载组件，其访问闭包均为 69,212 B JS／10,200 B CSS；不能把入口拆出的全部字节说成主页访问节省。
- 公开评论接口尚无契约，本块只呈现服务边界与个人本地反馈／笔记，不展示虚构评论或全站点赞人数，不发送评论／反馈请求。本地数据为当前浏览器明文存储，不跨设备同步、不监听其他标签页写入；存储受限时提示仅当前浏览保留。每篇最多 10 条、每条 240 字符，最多保留 60 篇且序列化内容不超过 100,000 字符，超限移除较早文章并提示。存储损坏时不覆盖原内容，新操作留在会话内存；正常写入仍受上述容量上限约束。
- 头像设置尺寸与资源优先级、移除身份区延迟显现是加载策略优化，不能据此声称实测 LCP、CLS 或低端机帧率改善。查看器保留静态共享导入，仅激活时挂载；尝试异步拆分后发现共享辅助函数进入文章包，最终撤回该项拆分。文章使用依赖包已有的 `markdown-it/browser` 入口，保持相同解析 API，避免解析器的模块命名空间辅助函数被其他路由引用。背景视频仍保持无预载并延后至帧／空闲回调，静态背景图优先级降低。
- 可访问性验证覆盖静态语义、焦点行为与指定暗色面的计算对比度；真实昼夜背景仍需浏览器验收。全局根文字变量与基础焦点规则保持原值，提高对比度的变量和焦点样式只在主页／博客作用域生效。共享查看器增加明确焦点环和图片序号播报；侧栏改为二级标题并提供收起控件，页面焦点等待数据与过渡就绪后再恢复。

### 第五块：验证记录

- 四路并行结束后，整合源代码全量 Node 回归为 **519 项通过、0 失败、2 项显式构建后测试跳过**（总 521 项）。相对第四块新增 31 项日常测试：预算／预取 5、互动 9、首屏策略 8、无障碍 9；另新增 1 项构建后余量检查。已有阅读测试只补组件依赖 mock，未删减既有断言。
- 新回归执行实际 Vue／SFC setup、模板／scoped CSS 编译、存储读写／重载、预取失败重试与焦点恢复。已有阅读回归随实际依赖改用 `markdown-it/browser`，原有解析／图片／目录／复制断言保持。对比度按当前主题变量及指定暗色／合成背景计算，互动按钮实心强调色的文字分别达到 6.57:1／10.62:1；未将此等同浏览器全站验收。
- 最终完整检查为 **519/519 Node 测试通过、2 项显式构建后测试跳过**（总 521 项）；Worker／Functions／前端类型、生产构建、**71 项资源引用（缺失／孤儿 0）**和既有普通预算均通过。期间曾发现异步查看器与 Markdown 解析器模块命名空间导致共享块膨胀，最终保留查看器静态共享导入并改用 `markdown-it/browser` 入口；已补充 404 站名常量边界，Nest／情侣后台不再静态依赖文章块。详细修复过程以本地日志为准。
- 第五块已提交推送 `80daf61` 并获评审通过。当时冷访问记录为首屏 52,349／3,884 B、列表 71,647／8,932 B、文章 110,989／9,214 B（JS／CSS gzip），列表余量 20.39%／40.45%、文章余量 17.79%／38.57%。这些是构建字节及门槛结果，不是浏览器加载或帧率实测。

## 第六块：阅读续接、主页个性化与搜索

- 四路并行按文件独占：文章阅读／系列与续读；主页时段问候／推荐排序；搜索高亮／历史键盘导航；共享组件样式与预算。整合后由主会话单独运行完整检查与构建，避免并发清理产物。
- 既有文章详情只提供上一篇／下一篇，没有系列 ID、全量系列目录或稳定系列顺序契约。本轮保留服务端邻接结果；系列仅从显式系列标签与既有有限摘要中识别，展示已读取范围，不推断全站系列完整性。
- 阅读位置以正文可滚动距离比例保存在当前浏览器明文存储，最多 60 篇、序列化内容不超过 20,000 个 UTF-16 字符；不跨设备同步或追踪访客。只在用户输入后滚动时记录，以 1 秒合并写入，隐藏／换文章／离页时补存，损坏或受限存储降级为会话内存且提示。提供显式继续阅读，不自动覆盖 URL 锚点或浏览器前后退位置；等待预计目标及其前方图片与字体，最多 2.5 秒后按当前版面定位。输入、滚动、锚点／文章／正文节点变化、页面隐藏或卸载均取消旧定位任务。比例不是正文字符锚点，文章更新或旧图片延迟加载仍可能使位置偏移，界面已说明。
- 访客问候作为身份区次级文字，依据浏览器本地时间在整点及恢复可见时更新；隐藏时停止计时、卸载清理。推荐只重排已请求的三条公开摘要，默认保持时间排序，可明确选择「当前主页作者优先」，组内保持原顺序。不新增请求、私密数据、偏好存储或访客追踪。主页新增七项回归已通过；完整检查以整合后的最终记录为准。
- 搜索高亮只渲染文本片段，不使用用户输入拼接 HTML 或正则表达式；查询最多 80 个 UTF-16 字符、每段只检查前 4096 个字符且最多高亮 32 处，其余文字原样保留。处理 Unicode 大小写长度变化及补充字符边界。最近搜索延用现有六条容量和存储键，上下键进入真实历史按钮，Home／End 到首尾，Enter 仅选用并返回搜索框，Escape 保留关键词。只有搜索框下一次显式 Enter 才发起既有有界加载；保留输入法、修饰键、重复按键和卸载焦点任务守卫。
- 共享预算清理移除无消费者的 `.eyebrow` 样式、回顶按钮无过渡规则的 Transition 包裹及死选择器，减少动态效果的 `:active` 规则保持相同优先级。孤立源码压缩测得全局 CSS −72 B、BackTop JS −50 B／CSS −21 B；这些不是生产包净节省值，新增功能会同时增加资源。
- 预算按入口与路由静态资源并集去重计算；15% 为持续优化目标，既有普通预算必须全绿，不放宽上限。第六块开始时现有产物基线：入口 52,357／3,884 B、Home 72,434／10,404 B、Hub 57,010／6,192 B、列表 71,653／8,932 B、文章 110,998／9,214 B（JS／CSS gzip）。与第五块记录相差数个 JS 字节，使用本轮测量作为前后比较，不能混用不同构建哈希。

### 第六块：验证记录

- 新增 28 项日常回归（阅读 9、搜索 8、主页 7、预算／资源闭包 4），另新增 1 项显式构建后检查。实际 Vue／SFC setup、存储、定时器、焦点与取消逻辑均执行；原有阅读套件只补新 helper 的依赖 mock，既有断言保留。修正第五块预取测试以真实统计 Hub 懒加载及失败重试。
- 首次完整命令被工具 60 秒后台时限终止，不能作为验收；第二次 Node 547 项通过、3 项构建后检查跳过，但前端类型检查发现 HomeGreeting 的计时器被 Node 类型重载推断为 Timeout，已明确改为浏览器 number。
- 最终完整 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**547 项通过、0 失败、3 项显式构建后检查跳过**（总 550 项），Worker／Functions／前端类型、生产构建、**71 项资源引用（缺失／孤儿 0）**和全部普通预算通过。证据 `output/home-redesign-20261212/check-20261212-b6-final3.log`。构建后显式运行第四至第六块预算套件 **14/14 通过、无跳过**，包含 13 个普通路由静态依赖隔离和冷访问 15% 目标，未改上限或测量器。
- 最终冷访问 JS／CSS gzip：入口 **52,340／3,811 B**（较基线 −17／−73），Home **73,049／10,506 B**（+615／+102），Hub **56,992／6,119 B**（−18／−73），列表 **72,789／8,984 B**（+1,136／+52），文章 **112,968／9,213 B**（+1,970／−1）。新增阅读／搜索／主页功能带来净增量，未将孤立样式清理说成整体净节省；列表余量 **19.12%／40.11%**，文章 **16.32%／38.58%**，距离 15% JS 目标分别仍有 3,711／1,782 B。证据 `output/blog-stage6-budget/{before,after-build,final-closures}.json` 与 `output/home-redesign-20261212/budget-b6-strict.log`。61 个受保护文件指纹保持一致，浏览器验收边界见下文。

## 第七块：段落互动、动态聚合与阅读输出

- 评审接受第六块 `4f65a55` 后授权本轮四路并行：段落锚点分享／本地划线笔记；主页公开动态时间线；RSS／Atom 订阅发现；独立阅读模式与打印样式。文章页由段落互动一路独占，阅读控件先独立开发，所有权交回后再由主会话整合，避免同时编辑同一文件。
- 动态只读取既有公开接口，采用显式操作和有限窗口；不展示私密内容、不自动遍历全站，也不将未显示的图片当作未传输字节。现有动态接口返回内嵌图片，前端可避免渲染但不能靠样式减少服务端载荷；摘要接口需求若存在只记录，不改后端。
- RSS／Atom 沿用站内链接和既有最近 40 篇已发布摘要契约；发现说明不等同创建订阅、邮件提醒或全量历史。段落笔记只保存在当前浏览器明文存储，不同步、不提交公开评论；内容变化导致段落锚点或摘录失配须明确处理。
- 段落 ID 在所有标题 ID 预留后分配，重复文字和哈希碰撞追加后缀，既有标题链接优先。摘录工具仅显式打开时加载；限定正文单段 600 字符摘录、400 字符附言，每篇 20 条、总计 120 条／40 篇／100,000 个序列化字符。CSS Custom Highlights 不重写 Markdown DOM，不支持时显示段落边线；收起／离页清理。链接保留查询参数并使用段落相对路径，原文变动后仍可查看摘录但不错误定位。
- 动态时间线显式请求一次 `limit=2` 公开页，合并已有最多三篇摘要按时间排列；失败允许重试、成功不补页，身份／极简／卸载取消旧请求。响应中的图片字段不进入保留状态，但实际传输仍受现有接口影响。RSS／Atom 使用实际 HTTP(S) 页面 origin，复制失败展开可手动选择的地址，异步回包不抢焦点。
- 阅读模式只改当前文章根节点属性，替换正文／文章／根节点或卸载时恢复；保留导航和操作，Escape 遵守输入法、编辑器和弹窗优先级。打印仅显式调用浏览器对话框，文章路由限定样式保留标题／元信息／去查询和锚点的来源地址／正文，处理代码、表格、图片；排除本地摘录、交互与界面控件。不代表实体打印或实际 PDF 验收。
- 开始基线为入口 52,340／3,811 B、Home 73,049／10,506 B、Hub 56,992／6,119 B、列表 72,789／8,984 B、文章 112,968／9,213 B（JS／CSS gzip）。整合后重新构建并报告功能净增量；普通预算必须通过，15% 为目标，预算和测量器不放宽。62 个受保护文件记录指纹；尚无本轮全量验收结果。
- 运行时重启后恢复四路落盘工作，收回所有权并完成主会话整合。阅读相关实际组件／helper 回归 59/59；各路单独结果不相加冒充全量。`alt` B 分支比 `origin` 多两条仅 CI 配置提交，主会话先快进保留后再进行最终检查，无 main 合并或强推；最终仅一个第七块提交并分别同步两远端。

### 第七块：最终验证

- 完整 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**581 项通过、0 失败、3 项显式构建后检查跳过**（总 584），Worker／Functions／前端类型、生产构建、**73 项资源引用，缺失／孤儿 0**及全部普通预算通过。日志 `output/home-redesign-20261212/check-20261212-b7-final.log`。新增 34 项日常回归（段落 11、订阅 11、阅读打印 8、时间线 4）；旧阅读测试只补实际锚点 helper／新组件依赖，原有断言保留。
- 显式构建后预算套件 **14/14 通过，无跳过**，含 13 个普通路由静态隔离、完整冷访问并集和未放宽的 15% 目标。冷访问 JS／CSS gzip：入口 **52,349／3,811 B**（+9／0）；Home **74,927／10,827 B**（+1,878／+321）；Hub **57,005／6,119 B**（+13／0）；列表 **73,578／9,145 B**（+789／+161）；文章 **114,615／10,171 B**（+1,647／+958）。列表余量 **18.25%／39.03%**、文章 **15.10%／32.19%**；文章距 15% JS 目标仅剩 **135 B**，后续功能需继续量化。摘录面板仅显式打开时另行加载，其字节不属于冷访问，不能宣称没有额外下载成本。
- 证据 `output/blog-stage6-budget/{block7-before,block7-after,block7-final-closures}.json` 与 `output/home-redesign-20261212/budget-b7-strict.log`。受保护 62 个文件指纹保持一致。浏览器、选区／触屏真实交互、实际打印／PDF 效果均待 Ego 环境验收。

## 第八块：合集、本机足迹、朗读与结构化数据

- 第七块 `4d60057` 获评审通过后，四路按文件独占并行：博客列表的专栏／合集页面状态；主页本机足迹；文章显式朗读；SEO 元信息及 JSON-LD 深化。主会话收回所有权后统一审查、完整检查与构建，最后只提交一次并分别推送 origin／alt 的 B 分支。
- 专栏／合集基于已加载公开摘要中的 `专栏:`／`系列:` 精确标签，使用 `/blog?collection=<标签>` 页面状态，展示有限范围，不伪造全量系列／章节契约。本机足迹默认关闭；面板打开且处于完整个人主页时，明确同意后仅记录当前主页及下一次公开导航，不补记站内其他浏览。两人主页共用当前标签页的 `sessionStorage`，最多 12 个不同公开地址，可删除并关闭；存储失败使用内存并反馈删除失败。它不记录查询、锚点、身份、设备、私密路由或服务器访客数量，不上传。
- 朗读代码仅由明确打开工具加载，播放还需用户点击；读取已经渲染的正文，排除代码、图片和图注，支持暂停／继续／停止及离页清理。系统语音服务可能在线处理文字，界面须告知并标识本机声音，不能将浏览器语音说成完全离线。
- 结构化数据只使用已有公开元信息，为 WebSite、Person、BreadcrumbList 与已成功读取文章的 BlogPosting 补稳定 ID、精确标题和有界标签；API 的小写作者身份映射到公开主页。草稿／错误／私密页面不输出文章结构，切页清除旧字段与重复脚本，安全转义 JSON。无虚构评分、作者履历或全站统计，通用头像不冒充文章照片。客户端 JSON-LD 的新增不能代替服务端输出，也不承诺搜索结果展示。
- 四项新增 29 项行为测试：合集 7、足迹 8、朗读 7、SEO 7。主会话补旧列表测试的真实 helper 接线，保留既有断言；定向集成覆盖旧列表／搜索／公开页 44/44、朗读与段落工具 18/18、SEO 与构建元数据 15/15，以及最终合集／足迹 15/15。真实浏览器待验边界见下文。第八块开始冷访问基线 JS／CSS gzip：入口 52,349／3,811 B，Home 74,927／10,827 B，列表 73,578／9,145 B，文章 114,615／10,171 B；普通预算是硬门槛，15% 仍为目标，保留精确量化差额。

- 最终完整 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：**610 通过、0 失败、3 项显式构建后检查跳过**（总 613），Worker／Functions／前端类型、生产构建、**77 项资源引用、缺失／孤儿 0**与全部原普通预算通过。日志 `output/home-redesign-20261212/check-20261212-b8-final.log`。独立构建产物验证确认 13 个普通路由静态闭包隔离及普通预算通过，两个工具均不进入各自冷访问闭包；证据 `output/blog-stage6-budget/block8-final-validation.json`。
- 最终冷访问 JS／CSS gzip：入口 **52,957／3,811 B**（+608／0）；Home **76,070／10,879 B**（+1,143／+52）；Hub **57,608／6,119 B**（+603／0）；列表 **75,160／9,192 B**（+1,582／+47）；文章 **115,451／10,190 B**（+836／+19）。列表余量 **16.49%／38.72%**，文章 **14.48%／32.07%**。显式构建后严格目标套件 **11 通过、3 失败**，三项均因文章 JS 超过 114,750 B 的 15% 目标 **701 B**；原 135,000 B 普通上限保持通过，未放宽预算／断言，按已接受的软目标规则记录交付。
- 显式打开工具另需下载（相对各自冷访问并集）足迹 **2,853／590 B**、朗读 **3,036／409 B** JS／CSS gzip；这些不是消失的成本。测量使用入口加路由静态依赖并集、每资源独立 gzip 去重；证据 `output/blog-stage6-budget/{block8-before,block8-after,block8-final-validation}.json`、`output/home-redesign-20261212/budget-b8-{measure,validation,strict}.log`。受保护 62 个文件指纹及 19 文件授权清单核对通过。

## 第九块：年度归档、主页媒体与扩展阅读

- 按用户扩展要求使用 **8 个并行子代理**，独占年度归档、音乐／状态、双栏对照、图片画廊、播客、倒计时、标题思维导图、主页配置与接线；主会话负责文章懒加载入口、跨文件兼容、完整检查、预算及最终一次双推。起点为第八块 `8c14032`，仅 B 分支。
- 年度归档从已加载公开摘要按浏览器本地年月统计，明确部分范围、无效日期与零值含义，原生年份选择及每月条形／数据表共享同一数据。日期筛选只影响本次列表，可叠加已有搜索、标签、合集与收藏，不新增请求或 URL 契约；其他筛选变化和切页返回清除日期条件。单系列深色配色通过 dataviz 校验，实际视觉仍待验。
- 主页增加显式打开的音乐／近况、播客、倒计时入口，组件在 `ProfileScope` 下读取对应主页可选配置。当前未编造曲目、节目、近况或目标日期；缺配置有明确空态。音频仅接受自托管根相对地址，选择后才赋源，原生控件／显式播放，无自动播放、外部订阅读取、访客跟踪或保存；隐藏、离页、切身份、关闭及极简模式释放播放器。倒计时校验带秒及明确时区的 ISO 日期，按设备时钟计算，隐藏暂停计时、恢复重算，不每秒播报。
- 双栏对照提取当前正文纯文字，与手动粘贴的纯文字按段序并排，手机逐段上下排列；不自动翻译或声称语义对齐。每侧最多 12,000 UTF-16 单位／80 段，正文扫描另有限额，代码／图片／隐藏内容排除；只在内存，关闭、切文清空。思维导图仅组织现有一至四级标题，最多 80 个／20,000 节点，标签最多 240 Unicode 字符；点击先收起导图，再保留查询条件跳转原文锚点并聚焦。
- 图片画廊从已渲染正文收录前 40 张有效图片，限 20,000 节点、说明与 URL 长度，校验位图 data URL 签名；缩略图懒加载。显式点击复用统一 `Lightbox.vue`，通过父子交接避免与原文查看器叠锁，身份变化／卸载取消晚到工作并清理焦点、滚动和 inert。三个文章工具仅显式点击加载，工具之间互斥，加载失败可重试，过时模块不会在新文章中挂载。
- 新增 **72 项**行为测试在最终完整检查中全部通过（早先定向轮次为 71 项）：归档 5、音乐 10、对照 8、画廊 9、播客 7、倒计时 7、思维导图 11、主页接线 12、文章接线 3。覆盖真实编译 SFC、提供／注入、媒体与弹窗生命周期、IME、边界和失败重试；旧列表 VM 只补真实归档依赖／组件接线，原有断言保留。最终独立第九块套件 72/72 通过，证据 `output/home-redesign-20261212/block9-all-final.log`。
- 首轮完整检查在 600 秒工具时限内完成测试及 API／Functions 类型后，于前端类型阶段被停止，不能算完整通过。延长后台时限后的权威 `check-20261212-b9-final2.log` 退出 0：**682 通过、0 失败、3 项显式构建后检查跳过**（总 685），API／Functions／前端类型、生产构建、**91 项资源引用、缺失／孤儿 0**及普通预算通过。受保护 62 文件及最终 31 个实现／测试文件指纹保持一致；本轮共 32 个授权文件。
- 最终冷访问 JS／CSS gzip B：入口 **52,978／3,811**（+21／0）；Home **77,077／10,978**（+1,007／+99）；Hub **57,631／6,119**（+23／0）；列表 **76,992／9,840**（+1,832／+648）；文章 **116,206／10,222**（+755／+32）。独立构建验证 **13 个普通路由静态隔离及普通预算通过**。严格 15% 套件 **11 通过、3 失败**：Home／列表／文章 JS 分别超过目标 **577／492／1,456 B**；普通上限保持通过。列表 JS／CSS 余量 **14.45%／34.40%**，文章 **13.92%／31.85%**，按已接受软目标规则如实记录，不调整预算。
- 显式操作后额外下载 JS／CSS gzip：音乐 **2,019／624 B**、播客 **2,384／629 B**、倒计时 **1,539／376 B**、对照 **3,304／712 B**、画廊 **2,254／567 B**、思维导图 **1,811／629 B**；旧足迹 **2,854／590 B**、朗读 **3,037／409 B**。每项相对各自冷访问闭包计量，共享资源可能重叠，不能简单求和为连续操作成本。证据 `output/blog-stage6-budget/{block9-before,block9-after,block9-final-validation}.json` 与 `output/home-redesign-20261212/budget-b9-{measure,validation,strict}.log`。Ego 缺失，实际媒体、触屏灯箱、窄屏与 Axe／LCP／CLS 仍待验。

## 第十块：先恢复预算余量，再加入前端工具

- 第九块 `b5e088b` 获评审通过后，使用 8 个并行子代理：主页／列表／文章预算专项、独立依赖审计、评论草稿、小组件市场、版本比较、本机阅读年报。先仅接入预算改造并构建，再接入四项功能；没有中间提交或推送。原普通预算、15% 目标和冷访问计量均未放宽。
- 第一关通过 14/14 构建后断言：Home **76,146／10,798 B**、列表 **75,878／9,215 B**、文章 **113,807／9,718 B** JS／CSS gzip，三条路由均满足 15%。时间线保留可见说明和显式按钮，结果组件与公开请求在点击后加载；年度归档改为原生折叠入口；反馈／笔记显式展开后加载。重试、旧回包隔离、身份／极简重置和键盘焦点行为保留。
- 评论入口仅提供草稿与纯文本预览，不存在公开评论 API，不发布、不上传、不对其他读者显示。按文章隔离，最多 500 UTF-16 单位／5 条预览／20 篇，保留于当前标签页内存，SPA 返回可继续，刷新／关页清空；支持删除、清空、输入法保护和失败提示。未来公开评论仍缺服务端列表／提交、身份、审核和限频契约。
- 小组件市场仅配置内置音乐／状态、播客、倒计时三个入口的显示，不下载或执行第三方组件。两个主页分别保存 `tangwz:home-widgets:<profile>`，损坏／超限／不可用存储回默认；保存失败提示仅当前页面生效。工具互斥挂载，打开市场先卸载原媒体，勾选显示不会自动打开或播放。
- 版本对比使用实际当前 Markdown 与访客粘贴的旧稿，不伪造自动修订历史或调用后台。每侧最多 16,000 UTF-16 单位／200 行，先截限再规范换行，整行精确 LCS 的矩阵最多 40,401 格；统一／并排布局都有文字增删标记。截断有提示，不推断语义／移动，重复行可能有多种对齐；切文／关闭清空，纯文本输出。自动修订历史仍缺版本列表／详情接口。
- 阅读年报只在展开后读取已有本机进度的复制快照，最多 60 条，不带文章 ID，不新增追踪／请求／记录。每篇仅按最后更新时间的本地年月计入一次，随后更新可能换月；以原生表格呈现，空月不代表未阅读，不声称全年历史、次数、完成量或阅读时长。关闭／卸载清除面板数据，存储异常有明确空态与范围提示。
- 首次整合构建因精确静态资源排除规则达到 105 条而被原有 Pages 上限拦截；没有修改 Functions、防护规则或预算。将主页四个可选工具、文章的对照／思维导图／评论／版本工具各合并为显式点击后下载的模块族，只挂载选中组件；图库仍单独懒加载。最终构建规则为 **99/100**。同族代码会一起下载，后续操作成本按模块族计量，不宣称每个工具独立下载。
- 接入后构建的冷访问 JS／CSS gzip：Home **76,488／10,798 B**、列表 **76,273／9,216 B**、文章 **114,297／9,718 B**，相对第九块减少 **589／180**、**719／624**、**1,909／504 B**。三者距 15% JS 目标仅余 **12／227／453 B**，新功能必须继续保留预算验证。入口 **53,084／3,811 B**、Hub **57,723／6,119 B**。显式操作后的额外 JS／CSS gzip：主页媒体＋市场 **5,049／1,439 B**，文章编辑＋对照＋导图 **8,471／1,691 B**，年报 **3,187／601 B**，时间线 **2,216／506 B**，归档 **2,713／1,023 B**，反馈笔记 **3,789／898 B**；相对对应冷访问闭包去重，共享资源不可直接求和。证据 `output/blog-stage6-budget/block10-{before,budget-first,after,final-validation}.json`。冻结后的测试阶段 **729 通过、0 失败、7 项构建后检查显式跳过**（总 736）；构建后套件独立显式执行。首次全量轮次暴露旧主页 VM 缺新依赖和另一测试文件编辑期间的语法错误，修复后重新完整验收，不将旧轮次计作通过。独立只读源码复核未发现可确认的新缺陷；不等同浏览器验收。权威完整 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0（`output/home-redesign-20261212/check-20261212-b10-final2.log`）：API／Functions／前端类型、生产构建、**94 项资源引用、缺失／孤儿 0**、普通预算全部通过。针对该最终构建的严格与新增预算套件 **24/24 通过、无跳过**，13 个普通路由闭包隔离通过；受保护 62 文件及冻结 31 个实现／测试文件指纹未变，本轮共 32 个授权文件。普通 JS／CSS 上限下，Home 余量 **15.013%／32.513%**、列表 **15.252%／38.560%**、文章 **15.336%／35.213%**。证据 `budget-b10-final-strict.log`、`block10-final-scope.json` 与预算目录中的最终闭包报告。只同步 B 分支源码，待评审；真实浏览器边界不变。

### 待验边界

Ego 在当前 Linux 环境不可用；未启动系统 Edge 或重型 Playwright 替代。主页及博客桌面／320px 窄屏／手机／横屏的截图、昼夜对比度、页面高度、触屏与键盘焦点、头像／文内图片 Lightbox、长代码与表格横向滚动、目录及正文进度，以及动态／减少动态模式均须后续实际浏览器验收。没有截图、浏览器 Axe 或实体设备通过记录。静态样式检查、SSR 与 Node 行为测试不能替代真实视觉验收。

## 第十一块：订阅、主页动态墙、系列导航与单篇离线包

- 八路并行实现四项纯前端功能；Home 动态墙复用原明确点击加载与已有最多 3 篇文章／2 条公开动态，系列导航复用单次最近 12 篇摘要，订阅只使用同源 RSS／Atom、偏好在用户明确选择后本机保存。无新增 API 或后端契约。
- 离线包仅在读者明确操作后为当前文章生成单个 HTML；图片略去并说明，链接不保留有效目标，设置无脚本／无外联 CSP，不自动保存、缓存或覆盖历史。生成器延迟到再次点击生成时导入；系列与订阅面板也留在显式操作加载路径。
- Pages `_routes.json` 规则仍封顶 **100/100**：固定规则优先，按生成清单精确排除可容纳的资源，少数超额已知资源交给现有 middleware 放行；不加宽通配、不跳过 metadata/source-map 守卫。资源完整性检查 **100 项，缺失／孤儿 0**。
- 前几轮完整检查已分别记录：793/0/7 后 strict BlogList 76,511 B 超 11 B；压缩提示误删“已加载”后为 790/3/7，三项回归已修正。不得将这些中间结果当作本轮最终验收。
- 最终保留两种系列冒号前缀的等价过滤，精简范围提示但保留“已加载”、分页上限与本机收藏信息。当前源代码串行完整 `npm run check` 退出 0：**800 项，793 通过、0 失败、7 项构建后检查显式跳过**；API／Functions／前端类型、生产构建、100 项资源引用与普通预算全部通过。同一最终构建的显式构建后套件 **26/26 通过、无跳过**，strict 验证 **13 路由隔离与全部延迟闭包通过**。cold JS／CSS gzip：Home **76,474／10,798 B**、BlogList **76,497／9,217 B**、BlogPost **114,494／9,720 B**；JS 上限保持 **76,500／76,500／114,750 B**，余量分别 **26／3／256 B**，未放宽预算。权威日志为 `output/home-redesign-20261212/{check,postbuild,budget}-block11-authoritative.log`；测量报告 `output/blog-stage6-budget/block10-final-validation.json`。最终范围审计为 **34 个授权文件、62 个受保护文件指纹未变、Pages 100/100 规则**。
- 第十二块完成：搜索高亮使用惰性组件和文本插值渲染，历史限本机 6 条并可清除；空结果建议只来自已加载标签／专栏。离线阅读库需显式保存，最多 10 篇、估算 4 MB、30 天过期；浏览器配额、驱逐与站点外壳离线不可保证，故保留独立 HTML 下载。主页可选媒体／足迹移至显式入口懒加载，墙与订阅标记有限快照边界并提供重试；组件控件审计保持 44px 与 reduced-motion 样式。权威串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **795 项，788 通过、0 失败、7 项构建门禁跳过**；API／Functions 类型、前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**和普通预算通过。针对同一最终构建显式运行的构建后套件 **26/26 通过、0 失败、0 跳过**。严格验证退出 0，13 个普通路由隔离及全部延迟闭包通过；cold JS／CSS gzip 为 Home **75,900／10,972 B**（距严格 76,500 B 上限 600 B）、BlogList **74,893／8,770 B**（余 1,607 B）、BlogPost **114,493／9,720 B**（余 257 B），上限保持不变，未放宽预算。范围审计为 **28 个授权文件、62 个受保护文件指纹未变、Pages 100/100 规则**；`git diff --check` 通过。证据：`output/home-redesign-20261212/{check-block12-final,postbuild-block12-final,budget-block12-final,scope-block12-final}.log` 与同目录预算报告。已提交并只向 `origin`、`alt` 双推当前 B 分支，远端精确 SHA 已核对；未部署、未操作生产数据或 Cloudflare、未合并 main。Ego 不可用，未完成浏览器／真机／Axe／真实下载视觉验收；STATUS 位于工作区外的 `status-claude-tangwz-b.md`。

- 第十三块完成：订阅面板明确区分默认、本次会话临时格式与本机已保存格式；首页活动墙增加新／旧发布时间排序，但仍只看原先已加载的 3 篇文章与 2 条动态；系列导航显示当前篇在已加载目录中的序位，注明这不是章节顺序或完整进度；离线阅读库可显式更新已有文章快照并重算有效期，不扩展浏览器存储上限。联合定向套件 **44/44 通过**。权威串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **797 项，790 通过、0 失败、7 项构建门禁跳过**；API／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**和普通预算通过；同一构建的显式构建后套件 **26/26 通过**。严格门禁保持原值，13 个路由隔离与延迟族检查通过；cold JS／CSS gzip：Home **75,906／10,972 B**、BlogList **74,901／8,770 B**、BlogPost **114,500／9,720 B**，严格 JS 余量分别 **594／1,599／250 B**。相对第十二块冷加载分别增加 JS **6／8／7 B**、CSS **0／0／0 B**；订阅、时间线、离线库、系列功能仍分别延迟，额外 JS／CSS 为 **3,911／821、4,134／956、7,198／501、10,735／2,073 B**。范围审计 **10 个授权文件、62 个受保护文件指纹未变、Pages 100/100 规则**。证据：`output/home-redesign-20261213/{check-block13-final,postbuild-block13-final,budget-block13-final,scope-block13-final}.log` 与 `output/blog-stage6-budget/block13-final-validation.json`。Ego 不可用，未完成浏览器／真机／Axe／真实下载验收；只同步当前 B 分支，不部署、不操作生产数据或 Cloudflare、不合并 main。

- 第十四块完成：搜索无结果建议按精确／前缀／包含匹配及已加载计数排序，不扩展搜索范围；主页最新文章入口以透明描边卡片呈现并加强悬停／键盘焦点，减少动态效果时无过渡；文章朗读新增可键盘、指针及触屏操作的段落定位；可索引页面的 robots 指令允许大图预览，错误、草稿和私密页面仍为 `noindex`。无新增 API 或依赖。聚焦回归 **41/41 通过**。完整 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **803 项，796 通过、0 失败、7 项构建门禁跳过**；API／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过；同一构建的显式门禁套件 **26/26 通过**。strict 门禁未放宽，13 个普通路由隔离及延迟闭包检查通过。冷加载 JS／CSS gzip：Home **75,919／11,025 B**、BlogList **75,084／8,770 B**、BlogPost **114,516／9,720 B**；严格 JS 上限余量 **581／1,416／234 B**。范围审计 **8 个授权源文件、62 个受保护文件指纹未变、Pages 100/100 规则**；`git diff --check` 通过。证据：`output/home-redesign-20261214/{check-block14-final,postbuild-block14-final,budget-block14-final,scope-block14-final}.log`、`output/blog-stage6-budget/block14-final-validation.json`。Ego 不可用，未完成浏览器／真机／Axe／实机语音验收；未部署、未操作生产数据或 Cloudflare、未合并 main。

- 第十五块完成：订阅面板按所选 RSS／Atom 显式展开只读 OPML 文本，下载失败时可手动保存，不声称已订阅；主页活动墙新增仅针对已加载标题／摘录的本地文字搜索，与类型／作者／时间排序组合，不请求全文或更早历史；系列导航提供当前已加载目录的上一项／下一项，不推断章节顺序或完整边界；离线库新增显式清理过期副本，点击时重读有效期，保留未过期副本，无需写入的情况不写存储，失败不覆盖原数据。四个轨道保持原延迟边界，无新增接口或依赖。聚焦回归 **72/72 通过**。权威串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **824 项，817 通过、0 失败、7 项构建门禁跳过**；API／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**及普通预算通过；同一构建显式门禁套件 **26/26 通过、0 跳过**。严格上限不变，13 个普通路由隔离及全部延迟族检查通过。冷加载 JS／CSS gzip：Home **75,921／11,025 B**、BlogList **75,089／8,770 B**、BlogPost **114,515／9,720 B**；严格 JS 余量 **579／1,411／235 B**，相对第十四块 JS **+2／+5／−1 B**，CSS 均不变。订阅／活动墙／系列／离线库延迟闭包额外 JS／CSS 分别为 **4,375／878、4,496／991、10,921／2,160、7,443／500 B**。范围审计 **13 个授权文件（含本文档）、62 个受保护文件指纹未变、Pages 100/100 规则**；`git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block15-final,check-block15-final,postbuild-block15-final,budget-block15-final,scope-block15-final}.log` 和 `output/blog-stage6-budget/block15-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe／真实下载验收；只同步 B 分支，不部署、不操作生产数据或 Cloudflare、不合并 main。

- 第十六块完成：博客本地搜索扩展到当前已加载摘要里显示的作者名，搜索高亮同步作者文字，并在作者资料更新时刷新索引；主页最新文章卡为当前个人主页作者加非交互标记，复用已有摘要与链接；文章阅读工具新增惰性加载的标题导航，限定现有 H2/H3 标题、显示当前位置、首尾禁用并沿既有 hash 导航；公共页面描述改为更具体且对应实际页面内容，Open Graph 加入中文 locale 与现有 1080×1080 头像尺寸。未扩展搜索请求／分页、文章内容或 API；私密与错误页面 noindex、canonical 语义不变。四轨与既有阅读工具联合定向回归 **16/16 通过**。首次显式预算门禁测得文章冷 JS 114,788 B，超限 38 B；将标题导航并入既有惰性 editing-tools 族，只有选中面板挂载，未放宽上限。旧测试夹具补齐新增导出登记及精确导出清单。最终冻结源码的串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **834 项，827 通过、0 失败、7 项构建门禁跳过**；API／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建显式门禁 **26/26 通过、0 跳过**，13 个普通路由隔离和全部延迟闭包通过。最终冷 JS／CSS gzip：Home **76,081／11,046 B**、BlogList **75,261／8,773 B**、BlogPost **114,706／9,718 B**；严格 JS 上限保持 **76,500／76,500／114,750 B**，余量 **419／1,239／44 B**。相对第十五块 JS **+160／+172／+191 B**、CSS **+21／+3／−2 B**；标题导航所在 editing-tools 延迟族额外 JS／CSS **11,377／2,279 B**。范围审计 **12 个授权文件、62 个受保护指纹未变、Pages 100/100 规则**；11 个实现／测试文件冻结指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block16-final,check-block16-final,postbuild-block16-final,budget-block16-final,scope-block16-final}.log`、`output/blog-stage6-budget/block16-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收；只同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第十七块完成：订阅面板为已显式展开的所选 RSS／Atom OPML 文本增加一键复制，保留手动文本、失败重试及“不代表已订阅”的说明；主页活动墙按本地发布时间月份筛选，与类型／作者／搜索／排序组合，仅使用原先已加载的 3 篇文章与 2 条动态，不补取历史，月份失效时重置；系列目录增加有界序号、当前文章标题和“正在阅读”标记，不声称完整目录或章节顺序；离线库展示既有快照作者和发布日期，与保存／到期日期分开，不扩大存储或请求范围。四轨仍延迟加载，无新增 API 或依赖。联合定向回归先通过 **71/71**，扩展年份月份校验修正后的主页定向回归 **22/22**。最终冻结源码串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **844 项，837 通过、0 失败、7 项构建门禁跳过**；API／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建显式门禁 **26/26 通过、0 跳过**，13 个普通路由隔离和全部延迟族通过。冷 JS／CSS gzip：Home **76,096／11,046 B**、BlogList **75,275／8,773 B**、BlogPost **114,723／9,718 B**；严格 JS 上限 **76,500／76,500／114,750 B** 不变，余量 **404／1,225／27 B**。相对第十六块 JS **+15／+14／+17 B**，CSS 不变。订阅／活动墙／系列／离线库延迟闭包额外 JS／CSS 为 **4,542／879、4,891／992、11,447／2,388、7,526／501 B**，同族共享成本不可直接相加。范围审计 **11 个授权文件（含本文档）、62 个受保护指纹未变、Pages 100/100 规则**；10 个实现／测试文件冻结指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{check-block17-final,postbuild-block17-final,budget-block17-final,scope-block17-final}.log`、`output/blog-stage6-budget/block17-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe／真实剪贴板验收；只同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第十八块完成：搜索无结果建议改为跨标签／合集按精确、前缀、包含质量统一排序，精确合集不会被松散匹配标签挤出；仍只基于已加载标签／专栏。主页最新文章链接的无障碍名称明确为纯文本完整标题，保留作者角标、摘要、目标链接和两身份行为。文章标题导航新增原生 H2/H3 选择器及显式“前往”操作；选择不触发导航，当前标题／目录变化后清空，失效 ID 不可导航，继续复用现有 hash 与焦点处理，且仍在惰性工具族。Open Graph 站点名统一修正为共同主页 `Tangwz & Lixq`，不覆盖页面标题、文章作者、canonical 或私密／错误页 noindex。无新 API、依赖或请求；四轨定向合计 **44/44 通过**。权威串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **855 项，848 通过、0 失败、7 项显式构建门禁跳过**；API／Functions／前端类型、生产构建、资源完整性及普通预算通过。同一构建显式门禁 **26/26 通过、无跳过**，13 个普通路由隔离与全部延迟族通过。严格冷 JS／CSS gzip：Home **76,091／11,047 B**、BlogList **75,263／8,773 B**、BlogPost **114,721／9,718 B**；JS 上限仍为 **76,500／76,500／114,750 B**，余量 **409／1,237／29 B**。第十八块新增代码使同一 `blog-editing-tools` 延迟族增至 **11,720／2,435 B**，冷路由未受影响。范围审计 **10 个授权实现／测试文件、62 个受保护指纹不变、Pages 100/100**；冻结指纹和 `git diff --check` 通过。证据：`output/home-redesign-20261213/{check-block18-final,postbuild-block18-final,budget-block18-final,scope-block18-final}.log` 与 `output/blog-stage6-budget/block18-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收。仅同步 B 分支；不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第十九块完成：订阅面板的只读 RSS／Atom 地址及已明确展开的 OPML 文本现会在键盘聚焦时全选，仍可指针重新选择；不自动复制、不移动初始焦点，不改变剪贴板串行与显式失败重试。活动墙类型选项显示本次有效、去重且有界的已加载片段数，与筛选无关并明确非完整历史。系列选择器显示该系列在现有已加载目录内的篇目数（含当前文章），不推断完整总数、章节顺序或进度。离线库在列表成功刷新后显示有效期内／已过期快照数，标注“以刷新列表时为准”，没有计时或写入；坏存储时不显示陈旧数量。四项均不新增 API、依赖、请求或冷加载入口；联合定向 **94/94 通过**。最终冻结源码串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **868 项，861 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、资源完整性及普通预算通过。同一构建显式门禁 **26/26 通过、无跳过**；13 个普通路由隔离及所有延迟族通过。冷 gzip JS／CSS：Home **76,099／11,047 B**、BlogList **75,260／8,773 B**、BlogPost **114,710／9,718 B**；严格 JS 上限不变 **76,500／76,500／114,750 B**，余量 **401／1,240／40 B**。系列／离线库／订阅／活动墙延迟闭包 JS／CSS 分别 **11,720／2,435、7,527／501、4,542／879、4,890／992 B**。范围审计 **9 个授权文件（含本文档）、62 个受保护指纹未变、Pages 100/100**；8 个实现／测试文件冻结指纹及 diff 检查通过。证据：`output/home-redesign-20261213/{focused-block19-final,check-block19-final,postbuild-block19-final,budget-block19-final,scope-block19-final}.log`、`output/blog-stage6-budget/block19-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十块完成：博客空结果建议的大小写折叠改用 locale-independent `toLowerCase()`，与已有本地查询及高亮一致，避免土耳其语 locale 等环境对 `I/i` 匹配／去重不一致；仅扫描已有标签／合集，不增加请求或改历史。主页最新文章卡仅在键盘可见焦点时展开完整标题，普通状态仍两行预览；标题无障碍名称、链接与作者标记不变。惰性 H2/H3 选择器标出精确当前标题（重复标题按 ID 区分），不预选目的地或增加控件。OG/Twitter 分享图 alt 从双人头像更正为 `Tangwz 的头像`，与 `avatar.jpg` 实际归属相符；共同站点名、页面标题、文章作者、canonical 与私密 noindex 不变。四轨聚焦回归 **65/65 通过**，无新增 API 或依赖。权威冻结源码串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **874 项，867 通过、0 失败、7 项构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**及普通预算通过。同一构建显式门禁 **26/26 通过、无跳过**；13 个普通路由隔离、延迟族检查通过。严格冷 JS／CSS gzip：Home **76,117／11,061 B**、BlogList **75,271／8,773 B**、BlogPost **114,732／9,718 B**；上限保持 **76,500／76,500／114,750 B**，JS 余量 **383／1,229／18 B**。阅读工具仍在延迟 `blog-editing-tools` 族，额外 **11,734／2,434 B**。范围审计 **10 个授权文件（含本文档）、62 个受保护指纹不变、Pages 100/100**；9 个实现／测试文件冻结指纹与 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block20-final,check-block20-final,postbuild-block20-final,budget-block20-final,scope-block20-final}.log`、`output/blog-stage6-budget/block20-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收；未合并 main、未部署、未操作生产数据或 Cloudflare。

- 第二十一块完成：订阅面板的 OPML 复制及重试按钮在地址复制期间同步禁用，与现有剪贴板串行守卫保持一致；手动选择文本仍可用，不声称已添加订阅。主页活动墙在既有月份说明中列出当前有效、去重且有界快照实际覆盖的月份，独立于当前筛选结果；不补取历史。系列原生选择器通过实例独立的 `aria-describedby` 关联已有“已加载范围／日期非章节顺序”说明，保留标签、链接与顺序。离线库显式取消清空后，待 DOM 更新将焦点还给持久触发按钮；卸载后不再移动焦点，取消不访问存储、不改快照，成功清空路径不变。四轨无新 API、依赖、请求或冷加载入口。联合定向回归 **102/102 通过**。最终冻结源码串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **882 项，875 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建显式门禁 **26/26 通过、无跳过**；13 个普通路由隔离及全部延迟族通过。严格冷 JS／CSS gzip：Home **76,097／11,061 B**、BlogList **75,256／8,773 B**、BlogPost **114,718／9,718 B**；JS 上限保持 **76,500／76,500／114,750 B**，余量 **403／1,244／32 B**，相对第二十块 JS **−20／−15／−14 B**，CSS 不变。订阅／活动墙／系列／离线库延迟闭包额外 JS／CSS 分别 **4,558／877、5,025／992、11,748／2,433、7,588／501 B**，共享族成本不可直接相加。范围审计 **9 个授权文件（含本文档）、62 个受保护指纹不变、Pages 100/100**；8 个实现／测试文件冻结指纹与 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block21-final,check-block21-final,postbuild-block21-final,budget-block21-final,scope-block21-final}.log`、`output/blog-stage6-budget/block21-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe／真实剪贴板验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十二块实现冻结：搜索高亮拒绝包含孤立 UTF-16 代理项的查询，避免把半个字符误高亮成完整 emoji 或增补平面字母；完整字符、大小写折叠、原文重建与既有工作上限保留，仍走原惰性组件。主页最新文章卡的无列表符号 `<ol>` 增加 `role="list"`，保留原生 `<li>`、链接及键盘标题行为。惰性阅读标题选择器在选定标题被原地移除后清空待跳转选择，同 ID 返回不复活旧意图，仍需重新选择；无关原地修改保留有效选择。SEO 在长度限制前合并 ASCII 控制／空格连续段，避免有效摘要被空白挤出；内部 Unicode 空白、作者、canonical、私密 noindex 和转义不变。四轨无新增 API、依赖或请求。联合定向回归 **77/77 通过**。冻结源码串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **886 项，879 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**及普通预算通过。同一构建显式门禁 **26/26 通过、无跳过**；13 个普通路由隔离及全部延迟族通过。严格冷 JS／CSS gzip：Home **76,105／11,060 B**、BlogList **75,257／8,773 B**、BlogPost **114,713／9,718 B**；严格 JS 上限维持 **76,500／76,500／114,750 B**，余量 **395／1,243／37 B**。相较第二十一块冷 JS **+8／+1／−5 B**，CSS **−1／0／0 B**；标题选择器仍在既有延迟 `blog-editing-tools` 族，额外 **11,759／2,434 B**。最终范围审计 **9 个授权文件（含本文档）、62 个受保护指纹未变、Pages 100/100**；8 个实现／测试冻结指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block22-final,check-block22-final,postbuild-block22-final,budget-block22-final,scope-block22-final}.log`、`output/blog-stage6-budget/block22-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十三块完成：保留重启前四轨改动，订阅格式选择器通过实例独立的 `aria-describedby` 关联已有本机偏好状态说明，默认／已保存／存储不可用状态均保留原生标签；主页活动墙与系列目录的无列表符号 `<ol>` 显式增加 `role="list"`，保留原生条目、链接、有界来源、筛选及顺序；离线清空确认区内 Escape 复用取消逻辑并消费事件，还焦持久触发按钮，不读写存储、不改变快照、不关闭已打开的离线阅读器。无新增 API、依赖、请求或冷加载入口。联合定向回归 **127/127 通过、0 跳过**。早期全量检查被终止（退出 143），不计通过；后续完整串行脚本退出 0：Node **890 项，883 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建的显式门禁 **26/26 通过、0 跳过**；13 个普通路由隔离与全部延迟族通过。其他工作区存在并行负载；B 的 `site-dist`、`output/build`、`node_modules` 均为本工作区独立目录，本轮成功标记、冻结指纹及同产物门禁完整，不将并行负载本身解释为失败或冒称全机无并发。严格冷 JS／CSS gzip：Home **76,113／11,060 B**、BlogList **75,267／8,773 B**、BlogPost **114,725／9,718 B**；JS 上限维持 **76,500／76,500／114,750 B**，余量 **387／1,233／25 B**，相较第二十二块 JS **+8／+10／+12 B**，CSS 不变。订阅／活动墙／系列／离线库延迟闭包额外 JS／CSS 分别 **4,578／878、5,029／991、11,763／2,434、7,594／500 B**，共享族成本不可直接相加。范围审计 **9 个授权文件（含本文档）、62 个受保护指纹未变、Pages 100/100**；8 个实现／测试冻结指纹与 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block23-final,check-block23-final,postbuild-block23-final,budget-block23-final,scope-block23-final}.log`、`output/blog-stage6-budget/block23-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe／真实剪贴板验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十四块完成：搜索历史删除／清空在页面卸载后不再于 nextTick 恢复输入焦点，保留历史写入及当前查询；主页最新文章链接用实例／条目独立 `aria-describedby` 提供可选摘要，缺摘要时不留下悬空引用，完整标题名称不变；惰性阅读标题选择器关联现有“选择后须显式点击前往”的说明，实例 ID 独立且导航行为不变；SEO 有界文本截断若切开增补平面 Unicode 字符会移除尾部孤立高代理项，完整可容字符仍保留，canonical、作者、私密 noindex 与 schema 契约不变。四轨无新增 API、依赖或请求；阅读导航仍位于既有延迟族。联合定向回归 **61/61 通过、0 跳过**，各项均有红转绿回归。最终串行 `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 0：Node **894 项，887 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**和普通预算通过。同一构建的显式预算门禁 **26/26 通过、0 跳过**，13 个普通路由闭包隔离及延迟族检查通过。冷加载 JS／CSS gzip：Home **76,176／11,061 B**、BlogList **75,288／8,770 B**、BlogPost **114,749／9,718 B**；严格 JS 上限保持 **76,500／76,500／114,750 B**，余量 **324／1,212／1 B**，未放宽。标题导航所在延迟族额外 **11,770／2,434 B**。范围审计 **9 个授权文件（含本文）、62 个受保护指纹未变、Pages 100/100**；9 个冻结实现／测试文件指纹与 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block24-final,check-block24-final,postbuild-block24-final,budget-block24-final,scope-block24-final}.log`、`output/blog-stage6-budget/block24-final-validation.json`。中途与其他工作区验证重叠的检查均停止并排除，最终权威脚本完整退出 0。Ego 不可用，未声称浏览器／真机／Axe 验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十七块完成：订阅面板可用 Escape 关闭且不改变既有延迟加载、异步剪贴板关闭会话保护；活动墙接收时间仅接受有效 Date 时间戳（保留 epoch 0），非法元数据不再让模板 `toISOString()` 抛错；系列目录提示删除会被原生 `<details>` 折叠反驳的“明确展开”；离线阅读库在刷新、窗口聚焦、保存、更新、清理或移除导致库存视图变化时撤销旧清空确认，过期的确认按钮回调也不能删除副本。各轨均有红转绿回归；无新 API、依赖或请求，冷路由和延迟边界不变。四面板联合聚焦 **66/66 通过、0 跳过**。唯一完整串行 `taskset -c 0,1 bash output/home-redesign-20261213/validate-block27.sh` 退出 0：Node **903 项，896 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建显式门禁 **26/26 通过、0 跳过**；13 路由隔离、全部延迟族及严格预算通过。冷加载 gzip JS／CSS：Home **76,174／11,063 B**、BlogList **75,304／8,770 B**、BlogPost **114,748／9,718 B**；严格 JS 上限仍为 **76,500／76,500／114,750 B**，余量 **326／1,196／2 B**。订阅／活动墙／系列／离线库延迟闭包 JS／CSS 分别 **4,641／879、5,058／991、11,761／2,434、7,598／501 B**。范围审计 **9 个授权文件（含本文）、62 个受保护指纹不变、Pages 100/100**；8 个实现／测试文件冻结指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{focused-block27.log,check-block27-final.log,postbuild-block27-final.log,budget-block27-final.log,scope-block27-final.log}`、`output/blog-stage6-budget/block27-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收；仅同步 B 分支，不合并 main、不部署、不操作生产数据或 Cloudflare。

- 第二十八块完成：搜索历史按钮的 Enter 只由无修饰键的普通 Enter 显式选取；IME 确认、Ctrl/Meta/Alt/Shift+Enter 不再触发按钮原生 click，普通搜索 Enter 和既有 IME guard 保持。主页文章卡继续以完整标题为名称，并用实例／条目唯一 `aria-describedby` 关联可选摘要及可见的作者／发布时间元数据。延迟标题导航完成一次显式跳转后立即清空待选值，避免 active heading 更新前双击重播；仍可重新选择同一标题。SEO 公开文本清除所有孤立 UTF-16 代理码元、保留有效 surrogate pair 和既有长度边界；JSON-LD 脚本安全字符转义改为等价的紧凑字符串替换实现。无新增 API、依赖、请求或懒加载变化。四轨聚焦回归与相邻 SEO 检查 **50/50 通过、0 跳过**。一次串行 `taskset -c 2,3 bash output/home-redesign-20261213/validate-block28.sh` 退出 0：Node **906 项，899 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同构建显式预算门禁 **26/26 通过、0 跳过**；13 路由隔离和延迟族检查通过。严格冷加载 gzip JS／CSS：Home **76,181／11,063 B**、BlogList **75,286／8,770 B**、BlogPost **114,738／9,718 B**；严格 JS 上限保持 **76,500／76,500／114,750 B**，余量 **319／1,214／12 B**。阅读标题导航继续留在延迟 `blog-editing-tools` 族（**11,766／2,434 B** JS／CSS）。范围审计 **9 个授权实现／测试文件、62 个受保护指纹未变、Pages 100/100**；9 个冻结源码／测试指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{block28-focused.log,check-block28-final.log,postbuild-block28-final.log,budget-block28-final.log,scope-block28-final.log}`、`output/blog-stage6-budget/block28-final-validation.json`。Ego 不可用，未声称浏览器／真机／Axe 验收。

- 第二十九块完成：订阅 Escape 在 IME composition (`isComposing` / `keyCode 229`) 时不关闭面板，普通 Escape 仍关闭；主页活动墙仅在成功读取状态显示接收时间，避免 loading/error 下将 `0` 哨兵呈现为 1970，同时保留成功的 Unix epoch 0；系列名称仅在同名的半角／全角冒号变体并存时显示区分说明，选择值及 collection URL 仍保留原始精确标签；离线阅读激活时的 iframe/区域可访问标题与重建 HTML 来自同一份刚验证的存储快照，不再借用过期库存标题。无 API、依赖、请求或懒加载边界变化。四面板与离线存储联合回归 **80/80 通过、0 跳过**，包含 Unix epoch 0 文章发布时间的额外断言。证据：`output/home-redesign-20261213/block29-focused-final.log`（初始四面板运行 70/70 与离线库兼容运行 10/10 分别见 `block29-focused.log`、`block29-storage.log`）。首轮完整检查因旧兼容测试 `tests/blog-stage11-series-helper.test.mjs` 仍预期两种标签同显 `Road` 而失败（Node 909 项，901 pass、1 fail、7 构建门禁跳过），实现和精确 URL 未变；同步其标签期望后 helper＋目录聚焦 **15/15 通过、0 跳过**，证据 `output/home-redesign-20261213/block29-series-final.log`。
  - 修复后串行重跑 `bash output/home-redesign-20261213/validate-block29.sh` 退出 0：Node **909 项，902 通过、0 失败、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算通过。同一构建补跑门禁 **26/26 通过、0 跳过**，覆盖上述 7 项；13 路由隔离和 15 项延迟加载检查通过。
  - 冷加载 gzip JS／CSS：Home **76,187／11,063 B**、BlogList **75,291／8,770 B**、BlogPost **114,746／9,718 B**；严格 JS 上限仍为 **76,500／76,500／114,750 B**，余量 **313／1,209／4 B**。订阅／活动墙／系列／离线库延迟闭包 JS／CSS 分别为 **4,673／879、5,070／991、11,825／2,434、7,592／500 B**。范围审计 **12 个授权文件（含本文）、62 个受保护指纹不变、Pages 100/100**；11 个冻结实现／测试指纹及 `git diff --check` 通过。证据：`output/home-redesign-20261213/{check,postbuild,budget,scope}-block29-final.log`、`output/blog-stage6-budget/block29-final-validation.json`。Ego 不可用，未做浏览器／真机／Axe 验收；未部署。

- 第三十块完成：搜索按单个标签索引，不再误将标签存储分隔逗号作为可搜索正文；主页卡片空白标题以原 slug 作为可见及可访问名称，空白摘要不生成描述引用；阅读导航的上／下一个标题立即撤销旧的下拉待选项，阻止 active heading 回写前的过期跳转；SEO 先剔除孤立代理码元再归一空白与截断，避免无效码元挤掉有效分享文本，同时将 JSON-LD 五种转义合并为等价的一次替换。只使用 1 个子代理（搜索），无新增 API、依赖、请求或懒加载边界变化。四轨及相邻回归 **58/58 通过**，最终转义相关 SEO 回归 **22/22 通过**。首轮完整检查被工具 600 秒执行时限终止（585 pass、0 fail、44 cancelled、7 构建门禁跳过），不是全绿，证据 `check-block30-timeout.log`；类型、构建与预算未执行。冻结指纹未变，以 1,800 秒执行窗口重跑完整 `taskset -c 0,1 bash output/home-redesign-20261213/validate-block30.sh` 退出 0：Node **913 项，906 通过、0 失败、0 取消、7 项显式构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**和普通预算通过。同构建门禁 **26/26 通过、0 跳过**，覆盖全部 7 项；13 路由隔离和 15 项延迟加载检查通过。严格冷加载 gzip JS／CSS：Home **76,175／11,063 B**、BlogList **75,278／8,770 B**、BlogPost **114,724／9,718 B**；JS 上限保持 **76,500／76,500／114,750 B**，余量 **325／1,222／26 B**。阅读导航继续留在延迟族 **11,822／2,434 B**。范围审计 **10 个授权文件、62 个受保护指纹不变、Pages 100/100**；9 个冻结实现／测试指纹及 diff 检查通过。证据 `output/home-redesign-20261213/{block30-focused,block30-seo-final,check-block30-final,postbuild-block30-final,budget-block30-final,scope-block30-final}.log`、`output/blog-stage6-budget/block30-final-validation.json`。Ego 不可用，未做浏览器／真机／Axe 验收；未合并 main、未部署或操作生产数据／Cloudflare。

- 第三十一块完成：订阅面板中剪贴板与 OPML 导出的成功／失败提示独立存放，彼此并发完成不再覆盖；变更格式和重置会清理对应提示。活动墙显示文本将 tab 与 CR/LF 正规化为词间空格，保留字面排版空格且不再把跨行词粘接成误命中搜索词；系列条目先去掉无意义首尾空白，当前文章和已加载文章的空标题均稳定回退原 slug；离线保存成功后直接从已验证并原子写入的 Envelope 构造列表，不再额外读一次可能失败的存储、导致“已写入但报告失败”。无 API、依赖、网络请求或懒加载边界变化。仅 1 个子代理（订阅）。四轨联合回归 **114/114 通过、0 跳过**，三项主线先红后绿，订阅两项并发提示回归先红后绿。
  - 冻结源完整 `taskset -c 0,1 bash output/home-redesign-20261213/validate-block31.sh` 退出 0：Node **918 项，911 通过、0 失败、0 取消、7 项构建门禁跳过**；Worker／Functions／前端类型、生产构建、**108 项资源引用（缺失／孤儿 0）**与普通预算全部通过。同构建门禁 **26/26 通过、0 跳过**，覆盖前述 7 项；13 路由隔离和 15 项延迟加载检查通过。严格冷加载 gzip JS／CSS：Home **76,186／11,063 B**、BlogList **75,284／8,770 B**、BlogPost **114,731／9,718 B**；严格 JS 上限保持 **76,500／76,500／114,750 B**，余量 **314／1,216／19 B**。订阅／活动墙／系列／离线库仍在延迟闭包，JS／CSS 分别 **4,693／879、5,081／991、11,824／2,434、7,597／500 B**。
  - 范围审计 **8 个授权实现／测试文件、62 个受保护指纹未变、Pages 100/100**；8 个冻结实现／测试指纹和 `git diff --check` 通过。证据 `output/home-redesign-20261213/{block31-red,block31-main-green,block31-focused-final,check-block31-final,postbuild-block31-final,budget-block31-final,scope-block31-final}.log`、`docs/home-blog-redesign.md`。

- 第三十二块（搜索、卡片、阅读、SEO 十二期）
  - 选择已加载的标签或系列建议时清除冲突的另一项筛选和本次归档条件，保留查询、历史和收藏状态。列表内存快照记录当前系列，空串表示已明确清除。地址更新前进入文章再返回时，旧 URL 中的系列不会重新生效。无该字段的快照仍从 URL 读取系列。
  - 主页同一身份的多份卡片列表用 `useId()` 生成独立描述 ID。阅读器仅在有可导航标题时显示选择说明。分享元数据在转换为 ISO 日期前比较原始时间戳，保留相同的小数毫秒，省略早于发布的修改日期。缺少有效发布日期时独立校验修改日期。无新增 API、依赖或懒加载入口。
  - 重选同名建议、快速返回和小数毫秒三项回归先失败，修复后定向验证 **64/64 通过，0 跳过**。日志在 `output/home-redesign-20261213/block32-handoff-{red,focused}.log`。两次早期文章冷加载 gzip JS 为 114,758 B 和 114,757 B，均超过 114,750 B 上限，未计作通过。
  - `npm run check` 通过。Node 926 项中 919 项通过、0 失败、0 取消，7 项依赖构建的检查均在同一构建后补跑，构建后测试 **26/26 通过**。Worker、Functions 和前端类型、生产构建、108 项资源引用（缺失和孤儿均为 0）、普通预算、13 条路由隔离和 15 项延迟加载检查均通过。
  - 主页、博客列表、文章页冷加载 gzip JS／CSS 分别为 **76,185／11,064 B**、**75,301／8,770 B**、**114,734／9,718 B**。原 JS 上限 76,500／76,500／114,750 B 保持不变，余量分别为 315／1,199／16 B。
  - 本地范围脚本漏列简报允许的 `src/composables/blogBrowseCache.ts`。补入该精确路径后复查通过，10 个文件在授权范围内，62 个受保护文件未变，Pages 规则 100/100。9 个实现及测试文件指纹与 `git diff --check` 通过。验证日志位于 `output/home-redesign-20261213/{check,postbuild,budget,scope}-block32-final.log`。
  - Ego 不可用，未进行浏览器、真机和 Axe 验收。未合并 main、未部署、未操作生产数据或 Cloudflare。

## Block87：稳定批量队列排序与计数分享（2026-12-16，本地验收通过，已双推并评审通过）

### 实现草案与隐私边界

- 阅读队列的排序目标仅支持置于完整清单队首或移至队尾。选择来自当前过滤结果，但排序计划以完整清单 canonical 顺序重新分区：所选项按原相对顺序移动，未选项（包含筛选隐藏项）也保持彼此顺序。非空且确有变化才生成确认预览；预览展示所有受影响项的标题和新旧序号。筛选、选择、源清单或标签页 storage 事件变化后，旧计划不得提交。确认重新验证同一数组和序列化源，再经既有 `queueStore.write` CAS。
- 趋势计数分享只允许从当前端点比较的显示行投影生成严格计数 envelope，不输出个人标签、筛选文字、观察时点、快照行或文章字段。两处批量历史计数分享从同一过滤统计投影生成 JSON；无结果保留显示为 0，不扩大到全量。
- 三种分享均以显式按钮生成只读预览，剪贴板只在另一次可信按钮操作后触发。失败提供手动复制；筛选、历史、比较端点、清空和组件卸载撤销当前预览／回执，旧异步回调不能显示新数据的复制成功状态。主动复制属于信息披露，清除本页显示不能撤回已复制文本。
- 无新增接口、持久化格式、自动采样、网络、后端或路由；未改变普通预算。最终六组聚焦回归 105/105，0 失败／取消／跳过／todo；CPU0、1,536 MiB 堆上限及串行并发 1 的 fresh 全量检查退出 0，Node 2,902 总／2,895 通过／7 项既有构建门控 skip／0 失败／0 取消／0 todo，Worker／Functions／Vue 类型、生产构建、205 项资源引用／115 个扫描文件（缺失与孤儿 0）及现有性能预算通过。同一 fresh 构建的 Stage4／5／6、BlogList／Post／Home Stage10 为 83/83，门控前后源码／构建产物指纹一致。冷 gzip 入口／Home／BlogList／文章 JS／CSS 分别为 54,230／3,793、74,769／10,645、73,567／6,989、69,153／6,396 B；BlogList JS 低于不变的 74,500 B 上限 933 B。审计 12 个预期 B lane 文件、实现净增 319 行、136 个受保护路径不变、无凭证模式命中、无错误迁移且 `git diff --check` 通过。失败尝试保留且不计验收，具体窗口协调偏差和证据在 `TODO.md` Block87 段与 `output/block87-final/`。本地 gzip 不代表实际网络或设备；未做浏览器／设备／Axe／真实剪贴板验收。Block87 单一署名提交 `263621f96bbac32610fa25e416b355fb18199f28` 已在 origin／alt 双端核实，main 未变；用户已评审通过。不合 main、不部署、不操作生产数据或 Cloudflare。

## Block86：阅读队列筛选、历史导出预检、趋势统计与分享替换（2026-12-16，本地工程验收通过，待提交双推）

### 实现与边界

- 阅读队列标题查询只在当前本机清单已保存标题内匹配，限制 80 字并规范化全／半角及大小写；与原分组和私人标签任一／全部条件组合。结果保持清单 canonical 序号，组合筛选时禁用按过滤数组索引移动的重排操作；筛选变化仍清空批量勾选，不加载文章正文、公开标签或扩展目录。
- 博客与主页批量历史的导出预检和实际 data URL 共用现有 redacted JSON／CSV 编码器，展示同一当前过滤投影的显示／保留次数、状态和重复累计计数、字符数及原有 12,000 字符上限。空投影不回退到全量；显式点击反馈只表示发起，不表示浏览器成功保存。
- 趋势比较分别显示完整端点汇总与行级过滤后的类别计数；后者与比较表和筛选导出共享 `trendRows`，不改变手动快照、端点、历史或采样行为。
- 博客与主页历史筛选分享可选新建或替换特定现有预设。替换预览分开展示分享值与目标当前值；确认按原对象身份和预设数组快照守卫，保留目标名称与位置，不应用条件、不写 localStorage、搜索方案或主页视图。

### 最终工程验收

- 修正后 6 组聚焦回归 **100/100 通过**、0 失败／取消／跳过／todo：Block85 3、Block72 30、Block73 19、Block77 17、Home68 23、local history 8。首次 Block72 30 项运行中有两条旧下载状态文案断言失败（28/30）；按新 JSON 状态文案更新精确断言，重跑 30/30 通过，旧失败日志保留于 `output/block86-final/focused-block72.log`，接受日志 `focused-block72-rerun.log`。聚焦汇总 `focused-final.log`。
- fresh 单 CPU 串行全量流水线退出 0，CPU0、Node 堆 1,536 MiB、`MALLOC_ARENA_MAX=2`、测试并发 1：Node **2,897 总／2,890 通过／7 项既有构建门控 skip／0 失败／0 取消／0 todo**；Worker／Functions／Vue 类型、fresh 生产构建、资源完整性及原性能预算全过。日志 `output/block86-final/check-fresh-block86-final.log`。本机构建保留 `%VITE_API_BASE%` 未设置提示。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList／Post／Home Stage10 六门控合计 **83/83** 通过，0 失败／取消／跳过／todo。门控前后源码 **678 项**与构建产物 **217 项**指纹逐项一致。Stage6 报告 `output/block86-final/stage6-final.json`；门控汇总 `gates-run-final.log`。冷闭包 gzip：入口 JS／CSS **54,231／3,793 B**，Home **74,772／10,645 B**，BlogList **73,569／6,989 B**，文章 **69,155／6,396 B**。BlogList JS 低于未变更 **74,500 B** 上限 **931 B**，未调预算。Node gzip 是本地构建测量，不代表网络传输或设备性能。
- 不合 main、不部署、不操作 Worker／Functions／D1／生产数据／Cloudflare；没有真实浏览器、设备、Axe 或真实文件保存验收时不作相应声明。
- 流程偏差：Block86 只读范围扫描启动 1 个代理；后续只读审查 workflow 启动审查代理，其 code-review skill 又触发嵌套 reviewer；嵌套 reviewer 违反范围运行 3 条 node:test shell 命令（末条含两个串行测试），均失败且不计验收，日志 `output/block86-final/reviewer-unplanned-validation.log`。workflow 最终返回空 findings，但 code-review 调用被中断，不视为独立复审完成，也不据此声称无问题。协调者另误启动替代只读代理并立即停止、未采用结果；已确认至少 4 次代理执行，超出硬限 2，嵌套后代总数不能核实，不声称合规且不再启动代理。已显式 fetch `origin/main` 并 ff-only 快进至 `b6980fbb9d680f334323d1e83ecba9c79eaf0edf`；13 个脏 B 路径逐一哈希确认未变。首轮 B 聚焦共 100 项：Block85／73／77／Home68／history 共 70/70 通过，Block72 为 28 通过、2 失败；按新 JSON 下载状态提示修正两项旧断言后，Block72 复跑 30/30 通过，旧日志保留。C 明确 release 并报告全量 2,906 项／2,899 通过／7 skip／0 fail。Nest 报告接管 CPU0/site-dist，B 全量通过后已将窗口明确交给 Nest；B fresh 全量、同构建六门控与最终审计均通过，结果见上；接受的六组聚焦结果共 100/100，`focused-final.log` 汇总的是分别通过的序列，不是一轮合并运行。全量后 B 按用户最新指令执行六门控，之后明确归还 CPU0/site-dist 窗口给 Nest。最终复核和单一提交/双推仍待完成。

## Block85：批量历史统计与细分分享、阅读队列导出记录和趋势管理（2026-12-16，本地工程验收通过，待单次双推）

### 实现与边界

- 博客搜索导入与主页活动墙的批量历史共用验证过的脱敏投影：统计保留／当前显示数、活动／撤销／失效批次数及重复累计计数。历史展示筛选只作用于固定摘要，不检索草案／名称，不缩短完整可回退活动后缀；无效筛选不得把实际保留数报告为 0。包含新增统计字段的历史 JSON envelope 使用 v2；筛选分享兼容严格 v1，并以 v2 显式携带四项数量／转移细分。
- 阅读队列最多记录六条当前面板明确下载激活的安全元数据；筛选、统计和 JSON／CSV 复用验证后的记录投影。记录不含文件名、URL、标签名、筛选内容或文章资料；“下载发起”不代表浏览器保存成功，导出该历史不递归记入。范围统计只描述基础范围选项，额外行筛选不持久记录。
- 趋势比较使用两个明确选定的不同手动快照；先预览再确认。计划绑定原始历史及端点身份，确认回调也绑定创建时精确预览，防止取消后旧回调采用新预览。筛选只改变显示，不重排、删除或插值快照。

### 验证与交付状态

- 最终源码聚焦回归 **81/81**，0 失败／取消／跳过／todo：`output/block85-final/focused-final-accepted.log`。此前因并行全量检查中断的聚焦轮不计验收。
- 冻结源码后 CPU 0、Node 堆上限 **1,536 MiB**、`MALLOC_ARENA_MAX=2`、测试并发 1 的 fresh 全量流水线退出 0：Node **2,886 项／2,879 通过／7 项既有构建门控 skip／0 失败／0 取消／0 todo**；Worker／Functions／Vue 类型、生产构建、**205 项资源引用／115 个扫描文件／缺失与孤儿 0**及既有普通性能预算均通过，日志 `output/block85-final/check-fresh-final.log`。构建保留本机 `%VITE_API_BASE%` 未设置及既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 警告。之前退出 75、重叠后停止的命令以及类型修正前失败轮均不计通过。
- 同一 fresh 构建上的 Stage4／5／6、BlogList／Post／Home Stage10 共 **83/83**，0 失败／取消／跳过／todo；源码和构建产物门控前后指纹一致。首包／Home／BlogList／文章冷静态闭包 gzip JS／CSS 为 **54,233／3,793、74,767／10,645、73,567／6,989、69,155／6,396 B**。BlogList 冷 JS **73,567 B**，低于不变的 **74,500 B** 上限 **933 B**；未调整预算。证据见 `output/block85-final/` 中的 `gates-final.log`、`stage6-final.json` 及前后 source/artifact 指纹。gzip 数值不代表实际传输或设备性能。
- 最终范围 **12 路径**（10 个实现／测试文件、两份文档），总计 **573 增／93 删**；136 个受保护文件未改，Block84 及更早文档正文未改，错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 不存在，新增凭证模式命中 0，`git diff --check` 通过。审计 `output/block85-final/scope-audit-final.json`。未做 Ego／浏览器／真机／Axe／真实下载验收；未合 main、部署或操作生产／Worker／Functions／D1／Cloudflare。
- 流程偏差：审查 skill 意外启动嵌套审查代理，确定超过用户“总子代理≤2”限制；至少观察到 14 个不同审查任务 agent ID，另有此前一个实现代理。后代总数无法核实；发现后未再启动代理，不声称符合子代理限制。当前仅 B lane，提交与 origin／alt 单次推送待完成，之后停等评审。

## Block84：分享管理、导出细分、趋势统计与历史筛选（2026-12-16，本地工程验收完成，待双推后停等评审）

### 实现与边界

- 批量历史预设在博客搜索导入与主页活动墙内支持精确目标更新／改名，并提供预览和显式确认；更新保留次序、拒绝过期对象与规范化重名，不自动应用。历史 v1 分享仍仅携带 `query/action/state/blocked` 四字段；数量与转移细分只在本页会话有效、不随分享。
- 阅读清单统计增加最高篇数范围；手动趋势比较新增标签查询、结果类别、最小绝对变化过滤。表格与 JSON／CSV 导出复用同一筛选投影并保留 canonical 行身份，仍只含聚合标签／计数、公式安全和现有限额。
- 保留的手动标签观察展示 min/max 实际取值范围、相邻上升／下降／不变观察次数及正／负差值累计；首点没有 delta，不插值、不自动采样、不推断速率或文章增删事件。
- 首页及博客批量决策历史增加改变数、阻止数下限与迁移前／后状态筛选；界面与 JSON／CSV 共享同一 redacted 结果投影，过滤不更改完整回退后缀。可逆 before／after 草案、名称、筛选载荷和文章数据仍不导出。

### 最终工程验收

- 从评审通过 Block83 `3175a203c53c0e136e3cda4588830a18dd6d9833` 续作。显式 fetch `origin/main` 并 ff-only 快进 B 分支到 `e06c00d8dc584795d049d02e5d21ba7755005169`；再次 fetch 后为 Already up to date。当前本地 Block84 未合入 main。最终仅 10 个实现／测试文件本地改变；与 Block83 指纹不同的三处 Nest 文件均为此上游快进所带入，保护文件本地修改数为 0。
- 最终冻结源码的四套聚焦回归串行通过 **77/77**，0 失败／取消／跳过／todo，日志 `output/block84-final/focused-serial-final.log`。先前队列文件级运行曾在约 70 秒后仅有通用 `test failed`、未给出可证实原因，不能算通过；更正残留的旧导出历史空态断言和趋势过滤改变导出投影的陈旧链接用例后，隔离队列用例 1/1 与最终聚焦合跑 77/77 均通过。
- 源码冻结后的 CPU 0、Node 堆 1,536 MiB、测试并发 1 fresh 全量流水线退出 0：Node **2,882 项／2,875 通过／7 项已有构建门控 skip／0 失败、取消或 todo**；Worker／Functions／Vue 类型、生产构建、**205 项资源引用／115 文件／缺失与孤儿 0**及现有普通预算全过。日志 `output/block84-final/check-fresh-final.log`。构建保留本机 `%VITE_API_BASE%` 未设置警告。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 门控 **83/83**，0 失败／取消／跳过／todo；源码及构建指纹在门控前后相同。首屏／Home／BlogList／文章冷闭包 gzip JS／CSS：**54,238／3,793、74,785／10,645、73,580／6,989、69,157／6,396 B**。BlogList JS 在不变的 **74,500 B** 冷包上限内、余 **920 B**；未改预算。证据 `output/block84-final/{gates-final.log,stage6-final.json,source-before-gates.sha256,source-after-gates.sha256,artifacts-before-gates.sha256,artifacts-after-gates.sha256}`。
- `git diff --check`、新增内容凭证模式扫描和保护边界审计通过：136 个受保护文件无本地变化，旧 TODO 正文逐字不变，错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 不存在。未做 Ego／浏览器／真机／Axe／真实下载验收；不合 main、不部署、不操作 Worker／Functions／D1／生产数据／Cloudflare。Block84 累计曾使用只读计划代理 1 个，续作未新增代理／工作流代理，总数没有超过 2。提交、origin／alt 单次推送和外部 STATUS 更新待最终一并完成。

## Block83：预设分享、统计筛选、历史导出与快照趋势（2026-12-16，本地工程验收完成，待双推后停等评审）

### 实现与边界

- 仅扩展现有 B lane 博客／主页本地工具；以评审通过的 `afebc42` 为起点，fetch／merge `origin/main` 已完成且无需新合并。不合 main、不部署，不操作 Worker／D1／生产内容／Cloudflare。
- 两个批量历史面板的筛选预设可显式编码为版本化 JSON，仅携带四项固定条件。接收先解码预览，再用本地名称明确确认；不自动应用，不写搜索方案、主页视图或 localStorage，生命周期切换会清理预览。历史 JSON/CSV 只导出可读动作摘要和安全计数／转移，不序列化可逆 before/after、名称、筛选载荷、链接或文章内容。
- 阅读队列统计行筛选按标签文字、篇数门槛和当前筛选可见性过滤，返回 `stats.rows` 的原始对象以保证表格与 JSON/CSV 完全同口径。快照相邻摘要只比较 canonical 最多六条真实手动观察；首点 delta 为空，移除／淘汰后不补造中间时点，不推断速率、轮询或连续活动。
- 单 CPU 串行运行测试和构建，Node 堆 1,536 MiB；BlogList 冷静态 JS gzip 上限保持 74,500 B，任何预算均未放宽。没有新增网络、持久化、后端接口或生产操作。Ego／浏览器／真机／Axe／真实下载仍未验收。

### 最终工程验收

- 四个 Block83 相关回归套件最终合并重跑 **75/75**，0 失败／取消／跳过／todo，日志 `output/block83-final/focused-final.log`。CPU 0、`--test-concurrency=1` fresh 全量 Node **2,858 项／2,851 通过／7 项既有构建门控 skip／0 失败、取消或 todo**；Worker／Functions／Vue 类型、生产构建、**205 项资源引用／115 文件／缺失与孤儿 0**及普通性能预算通过。日志 `output/block83-final/check-fresh-final.log`。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 门控 **83/83**，0 失败／取消／跳过／todo；门控前后源码 677 文件行指纹和 217 个构建文件指纹一致。冷静态闭包 gzip JS／CSS：入口 **54,236／3,793 B**、Home **74,768／10,645 B**、BlogList **73,565／6,989 B**、文章 **69,155／6,396 B**；BlogList JS 距 74,500 B 余 **935 B**，未改预算。证据 `output/block83-final/{gates-final.log,stage6-final.json,verification-final.json,source-before-gates.sha256,source-after-gates.sha256,artifacts-before-gates.sha256,artifacts-after-gates.sha256}`。
- `git diff --check`、新增行凭证扫描、保护边界审计均通过：136 个保护文件无改动，Block82 及更早 TODO 正文逐字不变，错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 未出现。没有 Ego／浏览器／真机／Axe／真实下载验收；未合 main、不部署、不操作 Worker／Functions／D1／生产数据／Cloudflare。提交、双远端推送和外部 STATUS 更新待最终一次性完成。

## Block82：历史筛选预设、快照筛选、导出发起记录与趋势统计（2026-12-16，本地全量验收通过，待双推后停等评审）

### 设计与边界

- 主页活动墙与博客预设导入各自维护当前组件会话的最多三个历史筛选预设。预设只深拷贝固定动作／状态／阻止条件，显式保存、应用和移除，不进入搜索方案、localStorage 或导出文件；草案和完整活动后缀回退保持独立。
- 阅读队列快照管理可按个人标签、是否含标记和最低总篇数筛选最多六个真实手动聚合观察。筛选是展示投影，空结果不回退；隐藏选择即时清除并让旧删除预览失效，canonical 数组仍供比较、删除和序列导出使用。
- 趋势统计仅从实际保留快照计算标签新增／消失／增加／减少／未变化，以及一个标签的首末、观测最小／最大和净变化；不生成速率、连续曲线或文章身份推断。
- 明确点击统计、比较或序列下载时，仅在面板内保留最多六条发起元数据；不记录浏览器保存成功，不保留文件名、URL、标签名或内容，阻止／无效／卸载回调不写入。

### 最终验收

- 起点是评审通过的 Block81 `210d3f3b4dd680c2e9bd70c7ec0d53e89e032ab4`；显式使用 origin 专属 SSH key fetch `origin/main` 并检查合并，结果 Already up to date（main `78ea8f53a1210889f09ebc3da4455b3241a16a76` 仍是祖先）。累计子代理数不超过用户上限，本次续作未新增代理。
- 四个改动回归套件 **73/73**，0 失败／取消／跳过／todo。源码冻结后的 fresh 全量串行流水线使用 CPU 0、Node 堆上限 1,536 MiB、`--test-concurrency=1`，完整退出 0：Node **2,856 项／2,849 通过／7 项明确构建门控 skip／0 失败、取消或 todo**；Worker／Functions／Vue 类型、生产构建、资源完整性（**205 项引用／115 文件／缺失与孤儿 0**）及既有普通性能预算通过。日志 `output/block82-final/check-fresh-postmerge.log`。保留本机 `%VITE_API_BASE%` 未设置及既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 构建提示。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 门控各自通过，实际合计 **83/83**（7+24+42+3+4+3），0 失败／取消／跳过／todo。源码文件和 **217 个构建文件**在门控前后字节指纹完全一致。冷静态闭包 gzip JS／CSS：入口 **54,236／3,793 B**，Home **74,772／10,645 B**，BlogList **73,573／6,989 B**，文章 **69,160／6,396 B**。BlogList JS 比不变的 **74,500 B** 上限低 **927 B**，未调任何预算。证据 `output/block82-final/{gates-postmerge-all.log,stage6-final.json,source-before-postmerge-gates.sha256,source-after-postmerge-gates.sha256,artifacts-before-postmerge-gates.sha256,artifacts-after-postmerge-gates.sha256}`。
- `git diff --check`、新增行凭证模式扫描通过。保护边界审计确认 **136 个保护文件未改**、Block81 及更早 TODO 正文逐字不变、错误迁移 `worker/migrations/0005_auth_rate_limit.sql` 仍不存在。当前块仅改 B lane 前端／测试／仓库文档 **11 路径、9 个实现／测试文件 +342／−17 行（净增 325），连同文档共 +371／−18 行**；没有 Ego／浏览器／真机／Axe／真实下载验收。不合 main、不部署、不操作 Worker／Functions／D1／生产数据／Cloudflare。
- 提交与双远端推送待全绿后执行；用户指定每端单次推送、各用专属 SSH key 和 `/home/hatch/workspace/agent-runs/github-known-hosts`，随后核对 B refs SHA 及 main refs不变，更新外部 STATUS 并停等评审。


## Block81：历史筛选、趋势序列导出、快照管理与报告统计（2026-12-16，已双推，停等评审）

### 功能与数据边界

- **主页／预设批量历史**：在既有最多六条、组件会话内存的历史上增加固定动作摘要查询及动作、状态、是否有阻止项目过滤。过滤检视固定决策计数与迁移摘要，不读取批量导入名称、文章／动态、筛选条件或可逆快照；只改变历史呈现，回退仍基于完整活动后缀。
- **阅读标签快照序列**：可下载最多六个实际手动时点的聚合序列，范围选全部快照或一个所选个人标签，并支持 JSON／CSV。拒绝无标签的单标签导出、无效／过量聚合数据和超过 24,000 字符的结果；CSV 标签做公式前缀防护。内容不带文章标识、标题、正文、收藏或阅读状态，不插值日期，不开启自动采样；既有两点比较文件保持独立。
- **快照管理**：在面板内勾选记录，先预览再明确确认移除；计划绑定原快照历史身份，筛选变化、取消、追加或历史替换使旧计划失效。移除仅改当前面板内存快照，不影响阅读清单、标签或本机存储；卸载／收起时清除快照和选择。
- **清理报告统计**：在当前报告过滤结果上显示成功比例、零移除／实际移除成功次数、仅成功记录的确认移除／保留总数、平均与最大单次数，以及按清理门槛分布的成功／失败／未知计数。失败和未知不转成已确认的零删除；原 6 条／90 天与导出边界不变。

### 验证边界

- 起点是评审通过的 Block80 `30052b9`；Block81 只改四项既有本地前端功能及配套测试与文档。不合 main、不部署、不操作 Worker／D1／生产数据／Cloudflare，不改变冷包预算、依赖或路由；保护路径与两条生产 TODO保持不动。
- 五套聚焦回归 **136/136**，0 失败／取消／跳过／todo；另复现并修复了未选择标签时错误生成全量序列文件的边界。`git diff --check` 通过。
- 冻结源码后以 CPU 0、Node 堆上限 1,536 MiB、`--test-concurrency=1` 串行 fresh 全量检查完整退出 0：Node **2,852 项／2,845 通过／7 项构建门控 skip／0 失败、取消或 todo**；Worker／Functions／Vue 类型、生产构建、**205 项资源引用／115 文件／缺失与孤儿 0**及原性能预算全过。构建保留本机 `%VITE_API_BASE%` 未设置及既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 警告。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 门控 **24/24**，0 失败／跳过／todo。入口／Home／BlogList／文章冷静态闭包 gzip JS／CSS：**54,235／3,793、74,773／10,645、73,571／6,989、69,159／6,396 B**；BlogList JS 比 **74,500 B** 上限低 **929 B**，未改预算。证据 `output/block81-final/{gates-stage4.log,gates-stage5.log,gates-stage6.log,gates-bloglist-stage10.log,gates-post-stage10.log,gates-home-stage10.log,stage6-final.json,cold-gzip-final.json}`。
- 保护范围审计确认 14 个 B lane 路径、无依赖／路由／预算／Worker／Functions／Cloudflare 改动，origin/main 仍为祖先；错误 `worker/migrations/0005_auth_rate_limit.sql` 不存在、未创建／执行，新增内容凭证扫描为空，源码与构建指纹在门控前后保持一致。未做 Ego／浏览器／真机／Axe／真实下载验收；不合 main、不部署、不操作生产。

## Block79：撤销批量草案、标签趋势导出、清理报告过滤与预设批量确认（2026-12-15）

### 功能与状态边界

- **主页视图撤销**：只撤销最近一次产生变化的批量导入动作。撤销票据绑定当前文件代际和完整动作图的 post-batch 快照；逐项改动、替换导入、取消、profile／确认生命周期会让票据失效。无持久化写入，也不把撤销表述为恢复已保存数据。
- **阅读标签趋势导出**：允许选择手动内存快照对导出的格式及变化标签范围。输出仅含开始／结束时间、标签计数和聚合差异；拒绝非递增时间或大于 24,000 字符的输出。CSV 中可能被电子表格解释为公式的标签加单引号前缀，不包含 slug、标题、正文或阅读状态。
- **离线清理报告**：新增近 90 天与移除／保留数量下限过滤。汇总、列表与下载复用一致时钟和过滤结果；数量过滤仅确认成功的报告可匹配，失败／未知不伪装为 0，成功零值仍是可筛选的真实观测。
- **预设批量确认**：批量跳过／另存／唯一同名目标替换只改变草案；所选集合及整份计划都须再次预览。确认闭包携带一次性对象身份、选择和计划快照；改稿／改选／载入新文件、存储事件或卸载后旧回调不能提交。最终复用原 CAS 检查和唯一一次写入，不应用搜索、不发送请求。

### 最终验证

- 从 Block78 脏工作区续作；重新 fetch 并 fast-forward merge `origin/main`，结果 Already up to date。未新增子代理（全块累计不超过两个）；实现与测试共 10 个文件 **+499／−59，净增 440 行**；加 TODO 与本文档后全块为 **12 个路径**。四套相关回归 **127/127**，`git diff --check` 通过。
- 最终代码变化（含新增四项批量确认回归）的 fresh 全量流水线完整退出 0：Node **2,786 项，2,779 通过、0 失败、0 取消、7 个构建门控 skip、0 todo**；Worker／Functions／Vue 类型、生产构建、204 项资源引用／114 个扫描文件（缺失／孤儿 0）和既有性能预算均通过。只有本机 `%VITE_API_BASE%` 未设置提示，构建保留既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 警告。
- 同一最终 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 门控 **24/24**，无失败／跳过／todo。入口／Home／BlogList／文章冷静态闭包 gzip JS／CSS：**54,243／3,793、74,761／10,645、73,566／6,989、69,170／6,396 B**；BlogList JS 距 74,500 B 上限 **934 B**，不改预算。证据 `output/block79-final/{focused-final.log,preset-confirmation-focused.log,check-fresh-final3.log,gates-final3.log,stage6-final3.json}`。
- 未做 Ego／浏览器／真机／Axe 或真实下载体验验收；无 main 合并、部署或 Worker／D1／生产／Cloudflare 操作。两条生产 TODO、错误 `worker/migrations/0005_auth_rate_limit.sql` 与保护路径不动。

## Block78：本地工具批量冲突、手动标签趋势与报告（2026-12-15，已双推，停等评审）

### 可见功能和数据边界

- **主页视图批量冲突处理**：导入预览中可逐项勾选、选择全部或仅选择冲突项，再批量跳过／另存／替换。动作只更新导入草案；替换目标必须唯一且不能被多条所选／既有替换草案重复占用。无法安全替换的项目保留原动作并提示，最后仍由原导入合并计划复核整份快照、名额、默认与身份后一次确认写入。
- **个人标签趋势**：阅读清单内可手动记录全清单标签汇总，最多 6 个当前面板快照，选择不同时间点比较标签篇数、增减／新增／消失以及全清单、未标记与标签关联总量变化。快照仅含汇总标签计数、不含 slug／标题／阅读状态；筛选不会改变其全清单口径。无自动采样、定时记录或本机持久化，收起／卸载面板即清除；相同毫秒或时钟回拨不会覆盖已选快照。
- **清理报告**：当前已有过滤结果支持 JSON 与 CSV 下载，并摘要成功／失败／未知次数、仅累计已确认成功报告的移除／保留数量和过期门槛分布。失败／未知数量不推测为零，导出仍受 4,000 字符及 6 条／90 天报告边界约束，不含文章信息或撤销票据；CSV 公式起始符加防护前缀。
- **搜索预设冲突预览**：每项展开逐字段显示关键词、标签、合集、范围、匹配、字段、排序及附加条件的本机／导入值，跳过项也可阅读。拟议顺序和默认标记明确只是草案；同筛选本机方案会提示核对。重名、重复候选、歧义替换或超出五个名额时显示阻塞，但不会部分写入、应用筛选或丢弃候选预览。
- **BlogList 冷包**：仅按需展示的合集目录和无结果恢复面板拆为异步组件，原有提示／导航行为保留。冻结 fresh 构建相较 Block77 冷闭包回收 **723 B JS、67 B CSS**，未调整门槛。

### 验证与交付边界

- 起点为已评审 `927baf9`；先 fetch/merge `origin/main` 后仍以 `719b47b` 为基线，无新合并。源码仅限 B lane 博客／主页组件、对应前端 helper 与回归；相对基线 18 个既有／新增路径净增 **385 行**（+471／−86），未改依赖、路由、预算、保护路径或生产 TODO。无保护路径越界。
- 聚焦回归 **182/182**。冻结源码后使用 CPU 0、Node 堆上限 1,536 MiB 和 `--test-concurrency=1` 的完整等效检查流水线退出 0：Node 2,775 项／2,768 通过／0 失败、取消或 todo／7 项构建后门控跳过；Worker／Functions／Vue 类型、生产构建、**198 项资源引用／110 文件／缺失与孤儿 0**、原性能预算通过。构建有本机 `%VITE_API_BASE%` 未设置提示。
- 同一 fresh `site-dist` 的 Stage4／5／6、BlogList Stage10、Post Stage10、Home Stage10 **24/24** 通过，无失败／跳过／todo。冷静态闭包 gzip JS／CSS：入口 **54,234／3,793 B**、Home **74,741／10,645 B**、BlogList **73,545／6,989 B**、文章 **69,160／6,396 B**；BlogList 距 74,500 B 上限余 **955 B**，较 Block77 **74,268／7,056 B** 回收 723／67 B。证据：`output/block78-final/{focused-final.log,check-fresh-final.log,gates-fresh.log,stage6-fresh.json}`。
- 未做 Ego／浏览器／真机／Axe 或真实 CSV 下载视觉验收，不声称实体浏览器导出体验已验。未合 main、不部署、不操作 Worker／D1／生产数据／Cloudflare；`rate_limit` 原始 IP 留存与 `/api/status` 缓存两条 TODO、错误 `worker/migrations/0005_auth_rate_limit.sql` 均保持不动不执行。仓库文档推前完成。单一署名提交 `97f86c2` 已向 origin／alt 各推送一次并完成认证双端 SHA 核对；提交 SHA 和核验结果仅回填外部 STATUS，随后停等评审。

## Block77 预设导入冲突、标签统计导出、冲突记录搜索与清理报告（2026-12-15）

### 本机操作和数据范围

- **预设导入**。每项都可跳过、改名另存或明确替换同名方案。预览区分名称冲突、筛选重复、输入无效和容量不足。重复筛选只提示核对，重名目标不唯一或超过 5 个名额时禁止提交。替换保留本机名称、顺序和默认标记。确认时复查存储，导入不自动应用筛选。
- **标签统计导出**。JSON 和 CSV 均可列出所有个人标签，或仅列出当前筛选命中的标签。文件保留全清单和当前筛选的统计数，同一篇文章在同一标签下只计一次。CSV 转义引号并为可能被表格软件解释成公式的标签加前缀。导出不含文章标识、标题、正文、公开标签、收藏和阅读位置。
- **主页冲突记录**。确认导入后，从本次确认的方案生成记录。各主页身份独立保留 30 天内最多 16 条记录。可查名称、结果名称、日期、动作和冲突类型，也可限定到近 7 天。搜索仅读取记录元数据，不读取视图筛选条件和活动内容。
- **清理计划报告**。每次到期先记录“未知”，执行后更新为成功或失败。结果写入失败时，仅当前面板显示实际结果，重开仍以已保存的状态为准。可按状态、时间、过期门槛和数量筛选近 90 天内最多 6 条报告，并下载匹配的 JSON。报告不含文章信息或撤销票据。旧版计划可以省略 `reports`，其他新增字段会阻止执行，避免将未知范围误作全库授权。

### 验证与交付范围

- B 分支从评审通过的 `67e0c25` 快进到 `719b47b`，之后仅修改本块的 14 个文件。4 个改动套件 **119/119** 通过，含旧计划兼容、未知范围零写入、导入预览、下载内容和身份隔离回归。
- 运行时重启中断的检查未计入验收。重启后固定 CPU 0、Node 堆上限 1,536 MiB，显式使用 `--test-concurrency=1` 重跑 `npm run check`，退出 0。2,773 项中 2,766 通过，0 失败、0 取消、7 项依赖构建跳过。类型检查、构建、194 项资源引用和原性能预算通过。构建仍有 `INEFFECTIVE_DYNAMIC_IMPORT` 和 `PLUGIN_TIMINGS` 提示。
- 在同一份构建上逐名核对全部 7 项，相关套件 **24/24** 通过。按入口与 BlogList 静态依赖去重、逐文件 gzip，JS **74,268 B**，CSS **7,056 B**。JS 距 74,500 B 上限余 **232 B**。独立测量与 Stage6 一致，证据见 `output/block77-final/`。
- 未运行浏览器、真机、Axe 或跨设备文件交接验收。未向 main 合并、部署或改动生产数据、Worker、D1、Cloudflare 及受保护事项。

## Block76 搜索预设交接、标签统计、冲突记录与清理计划预览（2026-12-15，本地全量验收通过，待双推后停等评审）

### 可见功能与状态边界

- **搜索预设分享与导入**：保存方案可勾选导出为只含白名单 `/blog` 筛选链接的 v1 JSON；也可粘贴本站分享链接或读取文件进入预览。链接／文件不含本机名称、默认标记、搜索历史、收藏正文或动态数据。接收方在本机逐项命名，冲突可跳过、改名另存或明确替换；替换保留本机名称、位置和默认状态。确认前不写本机存储、不应用筛选、不访问链接。
- **阅读清单标签统计**：在既有 v1 本机清单中增加可展开只读统计，区分全清单与当前筛选命中篇数，并列总篇数、已标记、未标记、多标签篇数、标签分配次数及逐标签频次。同一篇对同一标签只计一次，多个标签允许重叠；不读取或混计公开文章 tags、阅读进度和收藏，任一／全部筛选、分组和批量打标行为不变。
- **主页冲突解决记录**：导入确认后仅按 profile 保存最多 16 条、30 天内有限元数据，记录视图名称、跳过／另存／替换、冲突类别和结果名称；不记录筛选文字、文章／动态正文、照片、活动载荷或完整视图。写记录采用存储基线复核，其他页面更新或存储不可用不覆盖新记录，记录与视图合并相互独立。
- **离线计划预览与提醒**：自动清理计划保持默认关闭、原有 0／3／7 天门槛及 1／7 天周期。展开预览只读显示当前计划预计符合条数、UTF-16 字节、全库条数和下次检查时间；面板可见期间可关闭到期提醒。预览不推进计划、不清理副本；后台、卸载、阅读／导入／清理／编辑中的暂停和十分钟撤销边界不变。

### 验证与交付边界

- 起点为已评审 `0ec02ef30b13ba7777d5f7fdf74dda0fc152016f`；继续 fetch/merge `origin/main` 返回 Already up to date。没有新增子代理，主会话串行实现四轨，仅改 B lane 既有前端／测试路径；未改 Worker、Functions、Nest、生产或受保护 TODO。
- 新增 Block76 helper 回归 **4/4**；与既有搜索、队列、主页和离线存储／面板回归合并后的串行聚焦回归 **142/142**；`vue-tsc --noEmit` 与 `git diff --check` 通过。
- `taskset -c 0 env NODE_OPTIONS='--max-old-space-size=1536' npm run check` fresh 退出 0：Node **2,725 项／2,718 通过／0 失败／0 取消／7 个明确 build-gated skip／0 todo**；Worker／Functions／Vue 类型、生产构建、资源完整性和普通性能预算通过。相同 fresh `site-dist` 上 Stage4 3/3、Stage5 6/6、Stage6 5/5、BlogList Stage10 3/3、文章 Stage10 4/4、Home Stage10 3/3，合计 **24/24**、无失败／跳过／todo。
- BlogList 冷静态闭包 gzip JS／CSS 为 **74,235／7,056 B**，JS 距 74,500 B 余 **265 B**，没有放宽预算。证据为 `/tmp/block76-check-final.log`、`/tmp/block76-focused-final.log`、`output/block76-bloglist-cold-gzip.json` 和 `output/block76-stage6-report.json`。
- 未做 Ego／浏览器／真机／Axe 或真实跨设备文件交接验收，不声称实体浏览器实际下载／导入成功。未部署、不合 main、不操作 Worker／D1／生产数据／Cloudflare；两条生产 TODO及错误 `worker/migrations/0005_auth_rate_limit.sql` 保持不动不执行。仓库文档推前完成，下一步仅单一署名提交、origin／alt 各推一次并核对远端 SHA，之后更新外部 STATUS 并停等评审。

## Block75 搜索方案管理、队列标签、主页导入预览与离线撤销（2026-12-15，本地全量验收通过，交付核验记录于外部 STATUS）

### 可见功能与状态边界

- **搜索方案管理**：五个既有本机方案可设置／取消一个默认快捷入口；打开面板、改名或设默认都不自动应用筛选，只有明确的“应用默认方案”操作发出白名单筛选。重命名保留默认；删除前展示名称、筛选和默认影响，确认后可在本机恢复原方案且不改变当前查询。storage 版本变化使旧预览／撤销失效，不覆盖其他标签页。
- **阅读队列多标签**：复用 v1 项目级个人标签，按多个标签的任一／全部命中筛选，计数包括未标记项。可逐项选择或选择当前筛选结果，批量添加／移除先预览受影响、未变化和被筛选隐藏的范围；任一条目超过五标签或合并后 v1 序列化体积超限时整批禁用。不改队列顺序、公开文章 tags、阅读进度或导出格式；筛选维度变化会清空旧批量选择。
- **主页导入冲突预览**：逐项说明文件与本机的名称／白名单条件，对冲突标注 ID、规范化名称或双重匹配，多个目标只能跳过或另存。显示确定后的另存／替换名称、条件、本机默认保留结果和八项容量；组合非法时仍展示行级提案但禁用全局确认。文件默认标记仍忽略，不在确认前写入、不自动应用筛选、不读取动态。
- **离线清理报告与撤销**：手动及计划清理成功后提供有限元数据报告、估算释放量和十分钟当前面板撤销。内容正文只留于不可导出／不持久化的弱引用内存票据。撤销仅补回仍缺失的 slug，保留原保存时间和到期时间，不覆盖同 slug 后续副本；超容量不写入且可在原期限内重试。其他库写入、跨标签页存储事件、再清理和卸载会作废撤销；单纯刷新不作废。

### 验证与交付边界

- 起点为已评审 `feb34bfcea87cf259a03c46b628c4bcf02ba0f5a`；两端专用 SSH key 再次 fetch 后核实 `origin/main` 已合入，`alt/main` 是祖先，未合并任何新上游提交。两个实现子代理按序分别负责队列与主页预览，剩余两轨及整合由主会话处理。流程偏差：之后误启动额外只读审查 Workflow，随即停止、无结果采用，超过本块两代理上限；不再新增代理。
- 串行聚焦回归 **127/127**：搜索 24/24、队列 18/18、主页集成 19/19、离线面板 66/66；离线撤销另有 **3/3** 定向复验。早期搜索交互测试中止于 OOM，未当作通过；自定义测试 renderer 修正后完整搜索文件通过。原竞争存储断言曾使用与基线相同的值；已修复为不同内容／版本并保留无覆盖断言。额外捕获清理前的真实组件删除回调，清理后执行 missing／updated 两种陈旧操作，验证不写库、保留有效报告及撤销，随后实际撤销保留新版和原有效期。
- `git diff --check` 通过，源码相对 Block74 起点净增约 **440 行**。单 CPU、1.5 GB 堆的 fresh `npm run check` 退出 0：Node **2,721 项／2,714 通过／0 失败／0 取消／7 个明确 build-gated skip／0 todo**；Worker／Functions／Vue 类型、生产构建、`check-site-dist` 资源完整性（**191 个引用、106 个文件，缺失／孤儿 0**）及普通性能预算均通过。384 MB 堆轮的 Vue OOM（退出 134）保留记录，不计通过。构建保留既有 `INEFFECTIVE_DYNAMIC_IMPORT` 与 `PLUGIN_TIMINGS` 警告，未声称消除。
- 同一 fresh `site-dist` 串行补跑 7 个构建门控文件，合计 **24/24**、0 fail／skip／todo：Stage4 3/3、Stage5 6/6、Stage6 5/5、Stage10 BlogList 3/3、Stage10 article 4/4、Home Stage10 3/3；七个原先 skip 的测试名均已覆盖，Stage6 报告覆盖 13 条普通路由的隔离与冷包边界。BlogList 冷静态闭包 gzip JS／CSS **74,253／7,056 B**，JS 距 74,500 B 余 **247 B**；初始 **54,224／3,793 B**、Home **74,742／10,645 B**、文章 **69,147／6,396 B**，未放宽任何预算。
- 无 Ego／浏览器／真机／Axe 验收，不声称实际跨设备导入或下载。未改 budget／dependency／router／受保护路径或生产 TODO；未合并 main、部署、写生产数据、修改 Cloudflare 或触及 `0005_auth_rate_limit.sql`。创建提交、双推和远端 SHA 核对后，停止等评审。

## Block80 批量历史、后缀回退、标签轨迹与清理筛选（2026-12-16，本地全量验收通过，待双推后停等评审）

### 实现与边界

- **批量草案历史**：主页活动视图与搜索预设导入使用共享纯 helper，分别保存在各组件会话内存，最多六条。历史只含固定动作类型、有限数量、状态迁移摘要及最多 4,096 字符的调用方投影快照；投影不含视图／方案名称、筛选内容、文章或动态数据。无变化或纯阻塞批次不产生记录、不挤掉可撤销记录；单项选择／决定修改、换文件、关闭、身份／预设存储版本变化等使旧历史不可用。
- **批次后缀回退**：可选择任一仍活动历史项预览该项及其后续所有活动批次的整体回退，重新规划完整拟议合并／保存结果后才可确认。取消与陈旧计划不修改当前草案；成功回退释放被消费的快照并阻止回调重放。主页回退仍只是待合并草案；预设回退不会写本机方案、应用搜索或越过其既有 CAS 确认。
- **个人标签轨迹**：在最多六个手动采样的全清单聚合快照中选择一个私人标签，展示每次真实记录时间、篇数与相邻记录差值。没有该标签的已记录时点按 0 篇计算；不插值、不伪造每日样本，改名显示旧标签减少和新标签出现。清空面板快照同时清选择，队列变化提示既有快照描述旧状态。
- **清理报告筛选**：当前活动的关键词、状态、过期门槛、日期范围与最少移除／保留数均可单独移除；原过滤集合继续驱动摘要、列表及导出。只调整报告视图，不变更离线副本或计划存储。

### 验证边界

- 起点为已评审 Block79 `572a1c4`；重启续作使用 origin 专用 SSH key fetch／ff-only merge `origin/main`，快进到 `78ea8f53a1210889f09ebc3da4455b3241a16a76`，随后复查 Already up to date。只向 B 分支引入上游，未向 main 合并。13 条本块路径含 11 个实现／测试文件 **+639／−47、净增 592 行**（其中前端实现净增 **413 行**）及两份仓库文档；`git diff --check` 通过。
- 最终六套聚焦 **152/152**。冻结后 fresh 完整五阶段、等效 `npm run check` 的串行流水线正常退出 **0**：CPU 0、1,536 MiB Node 堆、测试并发 1；Node **2,848 项／2,841 pass／7 个构建门控 skip／0 fail、cancelled、todo**；Worker／Functions／Vue 类型、生产构建、**205 资源引用／115 扫描文件／缺失与孤儿 0**及既有常规预算全过。保留本机 API 地址占位提示与既有 `INEFFECTIVE_DYNAMIC_IMPORT`／`PLUGIN_TIMINGS` 警告，未声称解决。日志 `output/block80-final/check-fresh-resume4.log`。
- 同一 fresh 产物的 Stage4／5／6、BlogList／Post／Home Stage10 六套门控 **24/24、0 skip**。入口／Home／BlogList／文章冷 gzip JS／CSS 依次 **54,231／3,793 B、74,760／10,645 B、73,558／6,989 B、69,156／6,396 B**；BlogList JS 比不变的 **74,500 B** 上限低 **942 B**。门控前后 **218 个产物指纹**相同，manifest SHA-256 `03d625bd3113dc84610afb1e456aeb81c4e4dbb1726891e3aa0ab40e24535d58`；**679 个源码／配置文件**未变。gzip 为本地 zlib 字节，不代表线上传输或设备性能。证据 `output/block80-final/{focused-resume3.log,gates-resume4.log,stage6-resume4.json,verification-resume4.json}`。
- **144 个保护文件**与合入 HEAD 一致，无本地更改；旧基线的 8 个 Nest 指纹差异只来自上游快进。两条生产 TODO 逐字保持；错误 `0005_auth_rate_limit.sql` 在此工作树不存在且未创建或执行。无预算、依赖、路由、Worker／Functions、生产／Cloudflare 或其他 lane 的本地实现修改。
- 失败与偏差保留：早期中断、1,024 MiB OOM（134）、之后暴露三处预设回退 TypeScript 错误的轮次不计通过，三处类型错误已修复；聚焦曾因测试未还原外部存储版本串扰，已修复；过早启动的一次 Stage4 由于 manifest 尚不存在而 2/3，未当作验收，正式六套门控均在 fresh check 后执行。用户总子代理 ≤2 限制此前因误启动第 3 个只读代理而超出，已立即停止、未采用结果；本次续作未新增代理。无 Ego／浏览器／真机／Axe 或真实下载验收。未部署、向 main 合并或操作生产；仓库文档推前完成，之后只允许一个署名提交、每端各推一次并核 SHA，最终 SHA 仅写外部 STATUS，然后停止等评审。

## Block74 搜索方案分享、清单标签、主页合并与离线计划（2026-12-15，本地验收完成，已双推，停等评审）

### 可见功能与数据边界

- **搜索方案分享**：在既有懒加载搜索面板为每个已保存方案生成当前 origin 的 `/blog` 分享地址，只复制 q/tag/saved/collection/match/in/sort/where 白名单；不携带方案名称、本机收藏记录、历史、临时年月筛选或其他 URL 参数。收藏开关作用于接收方本机收藏，查询词会进入可见 URL。附加条件保留 1,200 字符上限，单条最多 80 字、最多 8 条，总链接不超过 6,000 字符；拒绝非 HTTP(S)、带 path/query/凭据的 origin 与无效数据。剪贴板失败提供只读地址栏；当前筛选变化、方案成功编辑或冲突重读会清除旧链接和复制回执。新增逻辑保留在动态搜索面板路径。
- **阅读清单标签与分组**：沿用 `tangwz:blog-reading-queue:v1`，每篇最多 5 个本机标签、每项最多 20 个 Unicode 码点，以逗号／顿号分隔并 NFC 去重；不接受分隔符、控制字符或空标签。未带标签的旧 v1 仍有效；导入新项可带标签，重复文章保留本机标题与标签。标签独立于文章公开 tags、阅读位置与收藏；按标签（可多归属）或“未标记”分组仅改变视图，保留全局编号，仅“全部”视图允许调整顺序，导出勾选与分组独立。
- **主页视图文件合并**：按 profile 导出最多 8 个命名筛选，只含名称、白名单筛选和描述性默认标记，不含文章／动态数据、活动片段或照片。导入文件限 16,000 字符、v1 与同 profile；先预览，再逐项跳过／另存／替换，按 ID 或 NFKC 小写名称识别冲突并对照两侧条件。替换目标限定预览时已有本机视图，同一目标不能被多条导入项重复替换；保留本机默认状态，冲突另存自动加后缀。超过 8 个时报错不驱逐，确认前复查存储与内存快照，身份变化／关闭作废异步读取。合并不自动应用筛选；存储禁用仅会话保留。文件明文，和分享 fragment 独立。
- **离线自动清理计划**：计划单独存入同来源本机键，默认关闭；明确启用后按过期门槛 0／3／7 天及 1／7 天间隔执行，保存或修改计划后满一个周期首次触发。仅在离线库已打开且页面可见时检查，后台／关闭面板停止计时，阅读、勾选、比较、文件导入、清理预览或编辑计划期间暂缓。错过多周期至多补跑一次；删除前复查计划和文章快照，不续期或驱逐有效副本。报告区分成功、失败与未知，报告未能持久化时仅本面板可知实际结果；不声称 localStorage 检查—写入具有跨标签页原子锁。既有手动二阶段清理和 10 篇／4 MB UTF-16 估算／30 天边界不变。

### 验证与交付边界

- 起点为用户评审通过的 `0fd4ef576f795acc61c671010dbb08ea10818f03`。先以各自专用 SSH key fetch origin／alt，并将 origin/main `3776714145ab7b2451e71a8bf6ec2dc9858f3f59` 快进合入当前 B 工作树；合入 alt/main 后为 Already up to date。origin/main 在首次验证期间前进，本地 WIP 经带唯一标签和 SHA 的临时 stash 保留后恢复，完成 merge 后立即删除的正是该 stash。最终验收基线即上述 `3776714`，不向 main 合并。严格两个串行实现子代理（清单、离线），搜索、主页和集成由主会话完成，无额外／嵌套代理。
- 合并后四轨聚焦 **293/293 通过**。最终 fresh `VITE_API_BASE=https://srv.tangwz.cn npm run check` 退出 **0**：Node **2,708 项／2,701 pass／0 fail／0 cancelled／7 个既有构建门控 skip／0 todo**；Worker／Functions／Vue 类型、生产构建、**191 项资源引用／106 文件／缺失与孤儿 0**及既有常规性能预算通过。原 check 跳过的七项均在同一 fresh `site-dist` 上按名补跑；Stage4／5／6／10 与 Home 严格门控合计 **34/34 通过、0 跳过**。
- 该构建 BlogList 冷静态依赖闭包 gzip JS／CSS 为 **74,264／7,056 B**，JS 低于用户要求的 **74,500 B** 目标 **236 B**；初始 JS／CSS **54,225／3,793 B**，Home **74,751／10,645 B**，文章 **69,150／6,396 B**。未调整任何预算或严格门控。相同构建 manifest SHA-256 `543006324180e39103606a1466a72956de66e8403a47473f7aed8ff0789b49bd`，188 项构建资源／路由字节指纹在门控前后复核相同。
- 最终范围为相对合并基线 **16 条授权路径**（14 个实现／测试文件及 TODO、本文），源净增 **604 行**；**192 项保护文件指纹不变**，Pages 路由规则 **100/100**，两条生产 TODO逐字未变。冻结的 14 个实现／测试文件哈希、`git diff --check` 均通过。日志／报告在 `output/home-redesign-20261216/`：`block74-focused-merged-final.log`、`check-block74-merged-final.log`、`block74-build-gates-merged-final.log`、`block74-budget-final.json`、`block74-verification.json`、`block74-postdocs-scope.log`。构建仍报告已存在的 `INEFFECTIVE_DYNAMIC_IMPORT` 与 `PLUGIN_TIMINGS` 提示；未将其声称已解决。
- 不改预算、依赖、路由或保护实现；两条生产 TODO 与错误 `0005_auth_rate_limit.sql` 不动不执行。不部署、不操作 Worker／D1／生产数据／Cloudflare。Ego／浏览器／真机／Axe、真实下载与跨设备文件交接未验，Node／gzip 不代替这些结论。仓库文档推前完成，全绿后单一提交、origin／alt 各推一次并核对远端，最终 SHA 仅写外部 STATUS，然后停止等评审。

## Block73 搜索深化与文件交接（2026-12-15，本地验收通过，交付核验见外部 STATUS）

### 可见功能及守卫

- **本次加载的热门词**：显式展开搜索选项后才分析最多 200 条已加载标题，收藏视图只看本机收藏摘要；词按唯一文章去重计数，至少两篇标题出现才列入。选择词只更新标题完整词句搜索，保留其他条件，不扩大请求或声称全站热度。原六条历史可本机筛选、多选删除和撤销；五个命名方案可先查看条件、改名，覆盖内容须明确勾选，存储冲突重读后重试。
- **阅读队列交接**：可选择并单独安排导出子集的顺序，文件仍是可读的 v1 JSON；通过用户自己传文件在设备间交接，无上传或云同步。导入只预览有效候选，区分新增／本机重复，显式选择追加或将选中项优先，并展示合并顺序／容量；确认才写入，保留本机重复项的标题、未选余项和独立阅读进度。30 项和原体积限制、代际取消、跨标签页重读守卫保持，文章链接继续用 named route 保留 `/ ? #` 等精确 slug 字符。
- **主页默认及分享**：两个 profile 独立保存最多八个活动墙视图，可设置唯一默认、取消默认或分享选定视图。存储失败只在本次页面有效，明确不承诺下次恢复。分享片段为有界 UTF-8 Base64URL `#wall-v1=`，避免 Vue Router 的百分号二次解码；仅包含白名单 profile／筛选／排序，不含命名视图标题、活动内容或存储状态。查询词对接收方可见，筛选按接收方自己的已读公开片段运行；保留用户先打开时间线、再明确读取公开动态的原权限门，不自动补加载历史。分阶段数据到达不抢先丢弃分享条件，未匹配仍显示空态。
- **离线空间治理**：库存、每篇和已选条目显示 UTF-16 JSON 大小估算，清楚区分浏览器真实磁盘／quota。可按已过期、过期满三天或七天预演手动清理；有选择时只处理选择范围，否则明确全库范围。确认重新读取并核对策略、版本及精确快照，不删更新或新加入条目。可导出已选、当前显示或全库有效快照，说明跳过的过期／缺失项和实际生成包大小。沿用原 v1、十份／4 MB 估算／三十天限制，不自动清理、隐式续期或驱逐。

### 验证与交付边界

- 从已评审 `8103a68` 开始；已 fetch/merge `origin/main`，结果 Already up to date，alt CI `ffa951f` 已为祖先。严格两个按序实现子代理分别负责离线和队列，其他由主会话实现，无额外或嵌套代理。不将 B 合入 main。
- 当前四轨综合聚焦 **259/259 通过，0 fail/cancel/skip/todo**，包括真实 Vue Router 共享片段往返、批量历史撤销、方案编辑冲突、队列两种合并、离线快照清理及主页默认／显式读取门。初次综合轮一项测试把排除条件的第四个 checkbox 误算为历史条目，改按历史可访问标签选择后搜索 50/50，再综合 259/259；未删或弱化实现守卫。证据 `output/home-redesign-20261215/block73-focused-final.log`。
- 冻结实现及测试后，完整 `npm run check` 退出 0。Node 共 2,622 项，2,615 通过、0 失败、0 取消、7 项依赖产物的测试跳过、0 todo。Worker、Functions 和 Vue 类型检查、生产构建、191 项资源引用（106 个文件，缺失及孤儿均为 0）与原预算通过。同一构建上 Stage4/5/6/10 和 Home 测试 **24/24 通过**，按名覆盖全部 7 个跳过项。保留已有 Nest 的 `INEFFECTIVE_DYNAMIC_IMPORT` 提示。
- 最终冷静态闭包 gzip JS／CSS 的入口为 **54,224／3,793 B**，Home 为 **74,754／10,645 B**，BlogList 为 **74,268／7,056 B**，文章为 **69,148／6,396 B**。用同一 manifest 取入口与 BlogList 静态依赖并集、逐文件 gzip 复算，JS 距 74,500 B 上限余 **232 B**。原 76,500 B 和其他上限均保持。该数值不含按需点开的面板。
- 本次共 20 个路径。12 个源文件净增 **515 行**，另有 6 个测试文件及 2 份文档。18 个实现和测试文件的哈希保持冻结，189 个保护文件指纹与基线一致，Pages 规则 100/100。检查日志、构建清单摘要和逐项核验结果见 `output/home-redesign-20261215/{check-block73-final.log,block73-build-gates-final.log,block73-budget-final.json,block73-verification.json,block73-postcheck-scope.log}`。
- 不改保护实现、依赖、路由、构建／预算配置、生产 TODO 或错误迁移；不操作生产、D1、Worker／Functions、Cloudflare，不部署。Ego／浏览器／真机／Axe、实际下载与跨设备文件交接均未验，Node 和 gzip 不代表相应验收。仓库文档在一次提交／每端一次推送前完成；推后仅外部 STATUS 记录最终 SHA 与核验并停止等评审。

## Block72：本地搜索与阅读工作流（2026-12-14，本地全绿，交付核验见外部 STATUS）

### 可感知功能与数据边界

- **组合搜索**：顶部关键词可选完整词句／全部词／任一词，以及标题、摘要、标签、作者等字段范围；最多 8 条独立包含／排除条件，提供原顺序、日期、标题与相关度排序。条件仅匹配已加载公开摘要，不拉正文、不自动遍历更多分页。热门标签展示本次加载篇数，不宣称全站热度；原六条搜索历史继续使用。最多 5 个本机命名方案，保存前比对上次读取值，发现其他标签页修改则重读并要求重试。
- **分享与返回**：`q/tag/saved/collection/match/in/sort/where` 按白名单解码并同步地址，其他 query 和 hash 保留；收藏筛选使用接收方自己的本机收藏，不分享收藏内容。年月归档仍是本地临时条件，不混入分享或方案。浏览快照复制组合状态，即使在 180ms URL debounce 完成前打开文章，返回也不恢复旧条件。
- **阅读队列**：新按需面板管理最多 30 篇的 `tangwz:blog-reading-queue:v1`，可从筛选结果加入、置顶、上／下移、移除、导出／预览导入。节点按队列顺序呈现，显示既有阅读比例，文章页的显式「继续上次阅读」保持；移除不删除收藏、进度或副本。存储冲突先重读，拒绝存储时保留模块会话数据并提示，不声称跨设备同步或原子跨标签页锁。
- **进度迁移**：独立展开后才加载阅读位置导入／导出工具。明文文件仅包含 slug、比例和更新时间；原 `tangwz:blog-reading-progress` 格式、最多 60 条／20,000 字符上限和既有字号／行距／主题设置保持。导入先验证预览再确认，只保留每篇较新位置，写失败保留已有数据且不声称已应用；storage 更新／删除刷新队列与导出快照，损坏数据保留最后可用会话值并如实提示。
- **离线全文与本机提醒**：显式建立当前有效 Markdown 副本索引，剔除内嵌图片 data URL，再进行本地词句匹配；不请求正文或远程资源，副本变化／到期作废，收起清单卸载释放。订阅更新提醒只是手动启用的已加载公开文章时间检查点；可标记已加载更新或关闭清除，无轮询、系统通知、真实订阅成功或全站完整性承诺。
- **离线包批量管理**：已有所选副本可批量导出有效快照，JSON 包含原始 Markdown／链接／内嵌图片且未加密。导入仅接受同来源 v1 包，先校验时间、数据和渲染容量，选择新增项、预览合并条数与 UTF-16 估算，再独立确认并重读原存储值。重复保留本机版本，过期跳过，保留原有效期，不自动清理、续期或驱逐。原 10 篇／4 MB 估算／30 天上限未改，显示的占用不是浏览器剩余 quota 或实测磁盘字节。
- **主页个性化**：每个 profile 最多 8 个活动墙命名视图，保存类型／作者／月份／日期／词句／排序，应用不额外请求；不在当前片段内的日期回退全部。快捷入口只重排当前配置提供的条目，真实 DOM 与键盘顺序一致，保存不携带 URL 或图标。原样及春樱／夏海／秋枫／冬雪／节日灯火是手动白名单静态氛围，只作用主页局部色层，不碰共享 Backdrop、不按时钟或天气自动选择。

### 冷包与验证

- 搜索选项、阅读清单、位置迁移和站点信息均保留显式打开的异步边界，全文索引所需 Markdown 依赖不进入普通清单或 BlogList 冷路径；拆出信息面板但保留原展示内容与失败降级。未更改依赖、路由、构建配置或任何预算。
- 先 fetch/merge `origin/main` 的 `ca559ea`，本块审计基线为合并提交 `1b64fe2`；alt 独立 CI `ffa951f` 已为祖先，未将 B 合入 main。沿用本轮两个实现子代理，续验不启动其他代理；主会话集成后单轮完整验证，不重复实现断点前功能。
- 最终聚焦 **222/222、0 skip**。fresh `npm run check` **退出 0**：Node **2594 项／2587 pass／0 fail／0 cancelled／7 显式构建门控 skip／0 todo**，API／Functions／Vue 类型、生产构建、**191 资源引用／106 文件／缺失孤儿 0** 及普通预算通过。紧接着对同一构建执行 Stage4/5/6/10 和 Home 门控，**24/24、0 skip**，覆盖所有 7 个预构建跳过项。
- 最终冷静态闭包 gzip JS／CSS：入口 **54,215／3,793 B**，Home **74,532／10,645 B**，BlogList **74,242／7,056 B**，文章 **69,138／6,396 B**。BlogList 对 74,500 B 目标剩 **258 B**，原 76,500 B 上限未改；同构建 13 条普通路由隔离、Pages **100/100** 全过。实现／测试 26 路径加本文和 TODO 共 **28 路径**，源文件净增 **1,326 行**、136 个保护文件指纹及冻结源码／测试哈希不变，diff 检查通过。没有精确 parent 重建，不对差值作性能归因；gzip 不是实际网络、首屏时间或设备流畅度。
- 中断／取消轮和重叠构建记录不计最终成功；一次全量轮完成于 2577 pass／10 fail／7 skip，缺口为两个旧 Home VM 夹具未登记 `home-appearance` import。补 mock 保留原断言，受影响 15/15 后最终完整重跑。早期 74,233 B 不作最终产物数字，最终以 74,242 B 为准；既存 `INEFFECTIVE_DYNAMIC_IMPORT` 和 `PLUGIN_TIMINGS` 提示保留。
- 证据位于 `output/home-redesign-20261214/{check-block72-final2.log,block72-focused-frozen2.log,block72-home-harness-final.log,block72-build-gates-final.log,block72-budget-final.json,block72-postdocs-scope.log}`。未做 Ego／浏览器／真机／Axe 或实际下载、文件迁移视觉验收；未改保护实现、生产 TODO、错误迁移，不部署／操作生产、D1 或 Cloudflare。仓库文档推前完成，全绿后单一提交、双端各推一次，最终 SHA 核验仅写外部 STATUS，随后停等评审。

## Block71：可执行行为深化（2026-12-14，本地全绿，交付核验见外部 STATUS）

- 在已评审 `cdc4e5b` 上继续；严格一个订阅实现子代理，无额外或嵌套代理。订阅面板可复制所选 Feedly／Inoreader 的固定 HTTPS 阅读器链接，剪贴板失败可用只读字段手动复制；保留互斥、关闭／重开代际守卫，复制期间格式和阅读器选择锁定。不自动导航、不声称订阅完成。
- 活动墙新增真实 JSON 下载动作，内容严格为当前筛选／排序后的已加载公开片段投影（kind、author、ISO createdAt、title、截断 text、href），不包含原始载荷、正文或图片；数据 URL 不产生网络请求和持久化。系列位置列表每个标题均可路由打开原文章，不额外读取记录；离线库可只取消当前可见行的清理选择，保留跨筛选选择并作废旧预演，删除仍需重读和二次确认。
- 最终改动套件 **141/141**；最终完整 `npm run check` 退出 0：Node **2325／2318 pass／0 fail／0 cancelled／7 显式构建门控 skip／0 todo**，API／Functions／Vue 类型、构建、资源与普通预算通过。fresh build 严格 Stage4/5/6/10 与 Home 门控 **24/24、0 skip**。BlogList 冷静态闭包 gzip JS／CSS **73,970／7,222 B**，JS 目标 74,500 B 剩 530 B；原 76,500 B 和其他全部预算未放宽。54 个累计路径范围、132 项保护指纹、冻结实现哈希、Pages 规则 100/100 及 diff 检查通过。
- 前两次完整检查因旧 wall-month／wall-panel 把所有 anchor 当文章导航而失败，区分新增下载动作后全量重跑；只将最终退出 0 轮计为绿色。证据 `output/home-redesign-20261214/{check-block71-final3.log,block71-focused-final.log,block71-build-gates-final.log,block71-postdocs-scope.log}`。未做浏览器／实际下载／第三方服务／真机验收，不将 Node 或 gzip 视为端到端体验结论；未合并 main、部署、操作生产／Cloudflare、改保护路径／依赖／两条保护 TODO 或错误迁移。仓库文档推前完成，最终 SHA 与双端推送记录仅写外部 STATUS，停止等评审。

## Block70：订阅、活动墙、系列与离线深化（2026-12-14，已双推，用户评审通过 cdc4e5b）

- 订阅按需面板新增 Feedly／Inoreader 显式选择、传出地址预览和独立前往链接；仅固定 HTTPS 服务及当前选择格式的本站公开 RSS/Atom 地址可构造，切换格式实时更新。无自动请求、无自动跳转、无“已订阅”记账，关闭面板丢弃会话选择；新标签 `noopener noreferrer` 并设置 no-referrer。定向订阅 67 项通过，外部服务实际接收行为待验。
- 活动墙结果为空时，按单项移除当前筛选展示恢复选项及放宽后的本地匹配数；点击只移除该项，保留其余查询约束，零结果不自动纠错或扩展数据窗口。
- 系列本机位置可按全部、有记录、无记录、暂不可读筛选，来源仍限显式目录至多 13 项。筛选不再次读存储；异常读取独立归类，不推断未读。
- 离线阅读库可按最近刷新的有效期视图过滤，并把当前可见行并入清理选择。选择跨筛选保留；显式清空选择可取消，预览与确认继续由原安全逻辑重读并保留变化副本。不引入自动配额检测或隐式清理。
- 集成聚焦回归 **124/124**；全量 `npm run check` 退出 0：Node **2322 项／2315 pass／0 fail／0 cancelled／7 显式构建门控 skip／0 todo**，Worker／Functions／Vue 类型、生产构建、资源与普通性能预算通过。前一全量轮有 1 项离线确认区旧断言失败；该项独立复现及完整离线套件 38/38 通过，只有随后最终冻结源码全量轮计为绿色。fresh build 上 Stage4/5/6/10 与 Home 门控 **24/24**，BlogList 冷 JS gzip **73,957 B**（≤74,500 B；既有 76,500 B 上限未改）；Pages 规则 100 条，范围脚本核实 53 个路径、132 项保护指纹、冻结实现哈希通过。证据 `output/home-redesign-20261214/{check-block70-final3.log,block70-build-gates-final.log,block70-postcheck-scope.log}`。仍未提交／推送，外部 Feedly／Inoreader 与真实浏览器／设备行为待验。

## Block69：系列、离线、动态与分享（2026-12-14，本地完整检查待跑）

- 基线为已评审通过的 `d642ea7`。已 fetch 并核对 `origin/main` 最新 `695fb4f` 已是当前 HEAD 的祖先，merge 为 Already up to date；alt 独立 CI 提交 `ffa951f` 已包含。不向 main 合并，不部署。
- 四条实质功能由四个实现代理完成。系列／专栏只用已加载摘要，含可检索、筛选、排序、分段展开的目录、按需只读本机进度及确定性相关推荐；不把打开文章当成读完。推荐仅比较最多 12 篇已加载摘要，返回最多 3 篇，不新增请求。
- 离线库加入只读内容对照、过期及容量预估、选择副本的二阶段移除；应用序列化上限与浏览器真实 quota 清晰区分。确认操作重新读取存储，保留用户未选、已更新及新加入副本，错误／配额失败不自动删除仍有效快照。
- 主页活动墙增加本机发布日聚合、联动维度的上下文计数、当前筛选逐项解除及结果作者／来源／日期汇总。仍严格只用原本已加载公开摘要，原有手动加载门和来源身份去重不变。
- SEO 从实际 Markdown image token 而非原始 Markdown／代码／链接提取候选公开栅格图；安全校验后补 OG/Twitter image、真实尺寸与 alt 及代表图片关联 JSON-LD。canonical、公开作者／日期和 error/draft/private noindex 保留。用户显式展开后才加载本机 1200×630 文字分享卡，可下载 PNG；不读取正文、不载入远程图、不上传。它是客户端显示与导出，不是服务端动态 OG 生成，也不保证不执行 JS 的爬虫能看到。
- 合并聚焦套件 `output/home-redesign-20261213/block69-focused-final.log`：**124/124**，0 fail/cancel/skip/todo。之前 SEO 单轨含 1 个原 Stage10 构建门控 skip；仅最终构建后启用 `BLOG_STAGE10_BUILD=1` 补验，不据此宣称该项普通运行通过。系列代理报告 67/67，主页代理报告 65/65，离线代理报告 80/80，均为各自定向结果而非 full check。
- 冷包整改：合集解析／分组保持轻量静态入口，合集目录浏览与相关推荐评分拆至独立模块；BlogList 的头像区可选组件按需加载。离线存储原本只在文章工具动态分支，不在 BlogList 冷闭包，未作无效改动。未改任何预算；新门控要求 BlogList 冷 JS ≤74,500 B（原 76,500 B 上限保留）。fresh build 实测静态闭包 73,956 B；原 Stage4/5/6/10 与 Home 门控 24/24 通过，Block69 三轨测试 29/29、合集兼容定向 56/56、Vue 类型检查均通过。此前未达目标门控失败及修复过程日志保留。
- `git diff --check` 和 `block69-scope.mjs` 通过：最终冻结范围 47 个路径（含依赖拆分、严格余量断言及兼容夹具）在 B 白名单内，132 个既有保护文件与 8 个额外保护文件指纹不变；不改 Worker／API、路由、依赖或预算。范围脚本与 `validate-block69.sh` 作为最终冻结／构建后核验入口。
- 最终串行 `npm run check` 退出 0：Node 2314 项／2307 pass／0 fail／0 cancelled／7 显式构建门控 skip／0 todo；Worker／Functions／Vue 类型、生产构建、资源与普通性能预算通过。新构建产物上的 Stage4/5/6/10 与 Home 门控 24/24 通过，BlogList 冷 JS gzip 73,956 B（≤74,500 B，原 76,500 B 上限未改）；Pages 路由规则 100 条、132 项既有与 8 项额外保护指纹及 47 路径冻结范围复核通过。证据 `output/home-redesign-20261213/check-block69-final.log`、`block69-build-gates-final.log`、`block69-postcheck-scope.log`。Ego 当前不可用，未做真实浏览器、下载 PNG 视觉或社交爬虫验收。

## Block68：从标签微调转向实际流程（2026-12-14）

- **搜索**：列表新增可循环的实际命中导航与键盘工作流（F3／Shift+F3／Enter），历史删除、清空均可撤销；空态恢复只解除冲突筛选，不丢当前关键词或收藏范围，不扩大已加载摘要范围。文章链接携带有效 `find` 字符串；正文以文本节点标记，不拼 HTML 或选择器，不扫描私密数据。上限 100,000 字符／200 个命中；无正文命中时说明列表可能匹配标题／摘要／标签／作者。只在显式点击定位时滚动，不自动覆盖 hash、书签或刷新位置。
- **阅读设置**：三个白名单字号、三个行距、原样／静夜／暖墨主题，键 `tangwz:blog-reading-preferences`；偏好与既有阅读进度分开存储。面板同步挂载和水合 CSS，确保原位置测量前已应用样式；调整时先捕获正文阅读比例再重排定位，并作废旧写入计时器。非正文位置不被拉入正文；存储失败保留本会话并提示，关闭／换文章释放所拥有的样式。
- **主页架构**：四区目录将最近文章、公开片段、可选工具和两人空间按访问方式分组。定位不打开工具、不请求动态、不写路由。活动墙新增类型入口和联动月份索引，保留作者／文本／排序，按月分组显示；月份匹配数忽略当前月份条件但遵守其他筛选，零匹配月份仍可选择。移动端目录／入口单列，不改变原摘要上限、手动加载门和私人入口鉴权。
- **包体**：保持阅读设置同步以保证恢复时序，将文章 API、Markdown 辅助与可选面板拆为按需依赖。合并前 fresh build 冷静态闭包 gzip JS／CSS **67,207／6,380 B**，相对用户指定上一块 JS **70,310 B** 少 **3,103 B**，达到 ≥3,072 B；未放宽预算。此数只统计 manifest 静态 imports 闭包，后续动态 API／Markdown 仍会下载，不能解释为首篇总流量或真实加载延迟的等量降低。最终合并构建数另见下方验收，不将中间构建 69,124 B 当作最终结果。
- **集成与验收**：四个实现子代理并行分工，协调者集成并修复 Vue VM 测试夹具、归档 matcher 的响应式加载及正文定位。合并前完整 `npm run check` 退出 0（2,261 项／2,254 pass／0 fail／0 cancelled／7 显式构建门控 skips），文章同产物门禁 4/4；搜索／设置／主页定向 103/103、旧工具／主页 9/9。按授权合并 origin/main 与 alt CI 策略后，最终树完整 `npm run check` 退出 0（2,273／2,266／0 fail／0 cancelled／7 build-gated skip／0 todo），API／Functions／Vue 类型、生产构建与性能预算通过；资源完整性 166 引用／92 文件／缺失孤儿 0，另在最终同一 fresh build 上补跑路由／预算门禁 21/21。最终文章冷静态闭包 gzip JS／CSS **67,190／6,380 B**。早期 harness 失败、类型错误构建和中断轮不计通过，日志保留于 `output/home-redesign-20261213/`。
- **上游合并**：按授权从 `origin/main` 合入最新 `695fb4f`，保留其他 lane 既有功能；从 `alt/main` 合入 `ffa951f` 的主分支限定 CI，冲突保留 main 的逐步超时和手动浏览器执行门禁。不是把 B 合入 main。合并 commit `6edd230` 与 `57c60f6` 留在 B 分支历史；最终全量验证及构建门禁已通过，最终交付 commit 与双端 SHA 核验待完成。
- **边界**：仅 B 实现，未新增 Worker／API／路由／依赖或放宽预算；没有生产部署、数据写入、迁移或 Cloudflare 修改。未做 Ego／浏览器／真机／Axe，Node 与 gzip 结果不代表视觉、真实键盘端到端或实体设备性能。完成后仅推 B 到两个远端各一次，SHA 核验记外部 STATUS，停止等评审。
