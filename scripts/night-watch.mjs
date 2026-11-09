// 夜间看护：每 30 分钟一轮 npm run check + 线上探针，日志写 .tmp/night-log.md。
// check 失败立即退出（唤醒值守代理排查）；到 08:45 正常结束（唤醒代理写报告）。
import { execSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const LOG = '.tmp/night-log.md'
const END = new Date('2026-11-10T09:00:00+08:00').getTime()
const CUTOFF = END - 15 * 60 * 1000

appendFileSync(LOG, '# 夜间看护日志（2026-11-09 23:00 → 11-10 09:00）\n')
let cycle = 0
while (Date.now() < CUTOFF) {
  cycle++
  appendFileSync(LOG, `\n## 巡检 #${cycle} @ ${new Date().toISOString()}\n`)
  let checkOk = false
  try {
    execSync('npm run check', { stdio: 'pipe', timeout: 300_000 })
    checkOk = true
    appendFileSync(LOG, '- check: PASS\n')
  } catch (error) {
    const out = String(error.stdout ?? '') + String(error.stderr ?? '')
    appendFileSync(LOG, `- check: FAIL\n\n\`\`\`\n${out.slice(-1500)}\n\`\`\`\n`)
    console.error('CHECK FAILED — waking duty agent')
    process.exit(1)
  }
  try {
    const home = await fetch('https://www.tangwz.cn/')
    const geo = await fetch('https://srv.tangwz.cn/api/geo')
    const status = await fetch('https://srv.tangwz.cn/api/status')
    appendFileSync(LOG, `- 探针: 主页 ${home.status} / geo ${geo.status} / status ${status.status}\n`)
  } catch (error) {
    appendFileSync(LOG, `- 探针异常: ${String(error.message).slice(0, 200)}\n`)
  }
  const wait = Math.min(30 * 60_000, CUTOFF - Date.now())
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
}
appendFileSync(LOG, '\n## 窗口结束（08:45）\n')
console.log('night watch complete')
