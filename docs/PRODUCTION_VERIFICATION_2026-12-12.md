# 线上验证记录：2026-12-12

结论：本轮覆盖的页面与主要公开交互可用，仍有两项已复现的接口／缓存问题。GitHub 浏览器 CI 也处于失败状态，不能把此次定向验收当作全量测试通过。

## 实际版本

| 对象 | 远端核实状态 |
| --- | --- |
| Pages 正式部署 | `70e61fc7-8357-45cf-b2ee-75f06a4a5756`，北京时间 2026-12-08 21:25:28 创建 |
| Pages 源标记 | `73d7501292a34af9013f0f366a6d7e94423c56bd`，`commitDirty=true`，不能仅用此提交还原发布产物 |
| Worker | `634ff59e-3c5a-446f-835b-c5215167fbb0`，100% 流量；部署 `374372fa-b54a-4703-a7fd-8d48f2c8eeb2` |
| GitHub main | 私有仓库 `twz-hub/tangwz`，`c89c953788cbbe6495731e08bcb6b4d37127d95f` |
| 自动发布关系 | Pages 项目 `source=null`，当前部署由 `ad_hoc` 触发；GitHub 上传没有自动发布到官网 |

`www.tangwz.cn` 与固定生产部署的 `/`、`/nest` 模块入口引用一致，递归发现的 50 个 JS/CSS 文件（28 JS、22 CSS）SHA-256 全部一致。HTML 本身字节不同，未找到对应的 12 月 8 日封存构建，不能称为全部源码或全部资源与历史构建一致。

## 已确认问题

1. API 域 `HEAD /sitemap.xml` 两次返回 `404`；Worker GET 和官网域 GET/HEAD 均为 `200`。修复已在 GitHub 源码中，本轮未部署 Worker。普通官网页面和官网 sitemap 访问未因此失败。
2. `/api/status` 初始样本为 `public, max-age=30`，重复请求出现 `public, max-age=14400`、`CF-Cache-Status: HIT`、`Age: 0`，补验可复现。证据证明策略不一致，未证明当前数据已陈旧四小时，也未定位具体规则原因。

另外，GitHub `Site checks` 运行 `48892537583` 已结束且失败。失败步骤为 `npm run test:browser`：96 项中 70 通过、26 失败，包含收藏状态、旧照片、文章锚点断言及 Nest／手机场景超时。未确认这些失败是否影响当前线上版本，不能统一归因于运行环境；本轮没有修改或重跑该套件。

## 验证通过范围

- HTTP：74 次串行 GET/HEAD/OPTIONS，193 条断言通过、6 条失败对应上述两项问题、1 条内容条件不足。15 类路由的状态、元数据／安全头、404、私密页面 noindex/no-store、内部 manifest/source map 屏蔽、双域 RSS/Atom、公开 JSON 和 CORS 均按本轮断言通过；六类私密 API 匿名请求均为 `401 + no-store`。
- 裸域：根路径与 `/blog?verification=20261212` 均正确 301 到 www，路径和查询参数保留。此前 AGENTS 中的未完成描述已过期，本轮没有修改重定向规则。
- 浏览器：Ego 单页串行验证七类公开页、五类锁定页和两类 404，在 1440x900 与 320x568 未见页面脚本异常、console.error、重复 ID、横向溢出、可见破图或 Axe WCAG 违规。另验 `/nest`，覆盖总计 15 类路由。个人主页来源返回与情侣空间／出行父级返回正常；情侣页等待公开资料落定后的天数和纪念日一致。
- 小窝：1440x900、320x568、812x375 的庭院／全景六视图均有非空场景像素，并已查看本轮截图。电视、灯光、放大／缩小／还原有响应；放大后中央区域明显变化，缩小和还原后接近原图，仅属于图像证据，不是精确镜头参数断言。
- 书架：分类计数 16/6/6/1/3；十二月随笔在三尺寸可读、正文未裁切，翻页、阅读设置和本次会话内合书续读通过。三册私密书仍需口令，未请求私密内容；未逐本阅读 16 册。
- 电台与图鉴：三尺寸布局与 Axe 检查通过，电台换段／栏目、关闭回焦、图鉴焦点循环和六物件访问／本机发现通过。仅浏览图鉴不增加发现进度。
- 动效与清理：通过 WebGL 绘制调用计数，观察到正常场景持续绘制、打开电台或书本停止绘制、关闭恢复。CDP 触摸捏合未误开书；SPA 离开小窝后画布移除、450ms 观察期无新增 WebGL 绘制，滚动和 inert 恢复。生产无开发调试出口，未断言内部 disposed 状态或精确 0.9 缩放比例。

## 边界与证据

手机 `/memories` 记录到 18 条 CSP Report-Only 事件，涉及脚本和连接；页面和请求仍成功，未记录强制拦截，策略来源未在本轮定位。不能表述为全程零 CSP 告警。

线上公开文章列表为空，未创建合成文章，真实文章正文和图片流程未覆盖。未登录、提交内容、执行鉴权写入、迁移或修改 Cloudflare 配置。浏览器存储隔离到内存，因此书签、阅读偏好和图鉴发现仅证明本轮会话行为，不证明刷新后持久化。没有完整网络失败跟踪、实体手机、打印或全量浏览器回归。

本轮未重新构建、提交或推送；只新增本记录并更新项目状态文档。没有启动新的开发服务，既有服务与未跟踪截图／错误迁移草稿保留。Ego TaskSpace 47 已关闭。

证据目录为 `output/production-verification-20261212/`（gitignore）：`http/final.json`、`versions/pages-refreshed.json`、`versions/worker-refreshed.json`、`versions/production-assets.json`、`versions/github-browser-failure-summary.json`；浏览器最终文件为 `public-desktop-final.json`、`public-mobile.json`、`locked-errors.json`、`navigation.json`、`nest-scenes.json` 的六视图、`nest-controls.json`、`canvas-pixels.json`、`reading.json`、`station-atlas.json` 的电台部分、`atlas-final.json`、`motion-final.json`、`couple-settled.json` 及经压缩解码后目检的五张联系图。

初版浏览器脚本因跨轮 CDP 注入缺失、未进入漫游就查找电视按钮、重复点击菜单开关而中断，后续对应复验已完成；保留初版结果，不计作应用回归，也不冒充原轮全部通过。HTTP 初版对中文鉴权错误的英文文案断言已由补验纠正。

后续应分别处理 Worker sitemap 修复发布、状态缓存策略，以及 GitHub 失败用例诊断；本报告不构成生产变更授权。
