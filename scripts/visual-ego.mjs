// 捕获阶段：npm run test:visual 的前半段 → ego-browser nodejs < scripts/visual-ego.mjs
//
// ego 的 stdin 脚本以 ego 安装目录为模块根（无脚本路径、不继承环境变量），
// 相对导入全部失效——这里只做一件事：用绝对 file URL 导入核心模块。
// 仓库移动后同步更新 REPO 一行。像素比对在 scripts/visual-compare.mjs。
import { pathToFileURL } from 'node:url'

const REPO = 'D:/博客/zcode'
const { captureAll } = await import(pathToFileURL(`${REPO}/scripts/visual-ego-core.mjs`).href)
await captureAll()
