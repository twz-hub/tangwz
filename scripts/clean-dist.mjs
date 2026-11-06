// dist 目录曾有进程句柄把旧产物锁成 delete-pending（删了也枚举得到），
// 构建输出已迁到 site-dist；这里兜底清空，旧的 dist 也顺手试删。
import { rmSync } from 'node:fs'

for (const dir of ['site-dist', 'dist']) {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    /* dist 可能被陈旧句柄挂起，忽略——它已不再是构建输出 */
  }
}
