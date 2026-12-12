# 小窝卡通化改造（分支预览，未部署）

## 模型与工程取舍

2026-12-12 起，麦麦采用原型 `cat-prototype/build-cat-toon.js` 的大头、梨形坐姿、大三角耳、粗尾巴、暖白与浅灰斑的设计语言。当前模型在 `src/nest/build-cat.ts`，使用程序化低成本几何与三阶 Toon 材质，不再生成毛发丝、SDF 融合表面或下载预烘焙壳体。

- 工厂继续返回 group/head/tail/eyes/paw/ears；head 与 tail 为 Group，子网格可单独拾取。
- 几何在房间单位下生成，root scale 保持 1 作为动画基准，头部 `baseY` 和耳朵 `baseRotationZ` 保留。
- 尾巴绕 y 轴横摆，避免原 z 轴摆动让粗尾巴穿过坐垫；主循环先计算，增强行为后叠加。
- 不改书架身份、碰撞、漫游路径、私密接口或数据库结构。
- `cat-surface/fur/bake/features`、`bake:cat`、三个 cat-coat 二进制资产与实现专属旧测试已退役；新测试验证当前造型、性能上限、交互身份与资源生命周期。
- `scripts/*maimai*.py` 和 `docs/NEST_AGENT1_VERIFICATION.md` 等旧写实研究/性能证据仅作历史保留，不是当前生成管线或新模型验收。导出的新模型没有旧脚本要求的 ContinuousCoat/ShortFur 网格。

## 视觉验收边界

当前 Linux 环境没有可用的 `ego-browser`，不能使用历史 Windows 截图冒充新版验收，也不按项目禁令自动改用其他浏览器或启动重型完整 headless 套件。

**六机位 PNG 基线保持未改，当前模型的基线待在有 Ego 的环境重新捕获、目检并重录。** 不能为了新造型通过旧像素差异而放宽容差。工程测试不是浏览器视觉通过证明。

待验范围：庭院/室内全景/漫游在 1440×900、390×844、320×568、812×375 的截图和非空像素；猫正面/侧面/近景与触摸反馈；灯光/电视/窗帘、缩放 0.9/还原、双指防误触、减少动态效果、阅读暂停/恢复和离页资源释放。实体手机与低端 GPU 流畅度不能由 Node 模型生成计时推断。

本轮所有代码仅在 `wz/claude-tangwz-20261212` 分支提交/推送，不合并 main、不部署，不执行生产数据/迁移或修改 Cloudflare 规则。`rate_limit` IP 保留和 `/api/status` 缓存 TODO 不属于本轮。
