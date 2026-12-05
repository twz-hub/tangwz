// dist 目录常有进程句柄把旧产物锁成 delete-pending（删了也枚举得到）。
// site-dist 是活的构建输出，残留会把上一批陈旧 chunk 混进部署包（实测堆积过 9.4MB），
// 所以 site-dist 清不掉必须大声报错拦下构建；旧的 dist 已不再是构建输出，试删失败就算了。
import { rmSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Windows 下 node 的 rmSync 可能被运行环境静默吞掉删除（代理沙箱里实测：
 * rmSync 报成功但文件原封不动），句柄锁则是 delete-pending 等释放。
 * 两种情况都用 PowerShell Remove-Item 兜底；仍删不掉才放行/拦下。
 */
function powerShellRemove(dir) {
  try {
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', `Remove-Item -LiteralPath '${dir}' -Recurse -Force -ErrorAction Stop`],
      { stdio: 'pipe', timeout: 60_000 },
    )
  } catch {
    /* 由调用方检查目录是否真的消失 */
  }
}

async function cleanDir(dir, required) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* delete-pending 通常在句柄释放后即可删除，稍后重试 */
    }
    if (!existsSync(dir)) return
    if (process.platform === 'win32') powerShellRemove(dir)
    if (!existsSync(dir)) return
    // 句柄释放是异步的，紧挨着重试必然全失败；实测间隔几百毫秒就够了
    await sleep(400)
  }
  if (required) {
    console.error(
      `\nclean-dist: 无法清空 ${dir}（可能被 vite preview / 资源管理器等进程占用）。` +
      `\n请关闭占用它的程序后重试，否则上一批陈旧产物会混进本次部署。\n`,
    )
    process.exit(1)
  }
  console.warn(`clean-dist: 旧的 ${dir} 清理失败，忽略（它已不是构建输出）`)
}

rmSync('output/build/manifest.json', { force: true })
await cleanDir('site-dist', true)
await cleanDir('dist', false)
