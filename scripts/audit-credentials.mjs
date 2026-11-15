import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
const revisions = git('rev-list', '--all', '--', 'AGENTS.md', 'README.md', 'worker/wrangler.jsonc', 'worker/.dev.vars', '.env').trim().split(/\r?\n/).filter(Boolean)
const candidates = new Map()
const patterns = [
  /\b(ADMIN_TOKEN|TANGWZ_TOKEN|LIXQ_TOKEN)\s*[=:]\s*[`"']?([a-zA-Z0-9_!@#$%^&*.+-]{6,})/g,
  /\b(ADMIN_TOKEN|TANGWZ_TOKEN|LIXQ_TOKEN)[^\n]{0,40}?[`"']([a-zA-Z0-9_!@#$%^&*.+-]{6,})[`"']/g,
]
const ignore = /^(?:dev-|test-|example|your|token|undefined|null|false|true|secret|wrangler|localStorage|TANGWZ_TOKEN|LIXQ_TOKEN|ADMIN_TOKEN)/i
for (const revision of revisions) {
  for (const file of ['AGENTS.md', 'README.md', 'worker/wrangler.jsonc', 'worker/.dev.vars', '.env']) {
    let text
    try { text = git('show', `${revision}:${file}`) } catch { continue }
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const [, type, value] = match
        if (ignore.test(value)) continue
        const existing = candidates.get(value) ?? { type, files: new Set(), current: false }
        existing.files.add(file)
        candidates.set(value, existing)
      }
    }
  }
}
let local = ''
try { local = readFileSync(path.join(root, 'worker/.dev.vars'), 'utf8') } catch { /* Optional local secrets. */ }
const report = []
for (const [value, item] of candidates) {
  item.current = local.split(/\r?\n/).some((line) => line.match(/^[A-Z_]+=(.*)$/)?.[1]?.trim().replace(/^["']|["']$/g, '') === value)
  let production = 'not-tested'
  if (process.argv.includes('--verify')) {
    try {
      const response = await fetch('https://srv.tangwz.cn/api/admin/posts', { headers: { Authorization: `Bearer ${value}` }, redirect: 'error', signal: AbortSignal.timeout(12000) })
      await response.body?.cancel()
      production = response.status === 401 ? 'rejected' : response.status === 200 ? 'accepted' : `inconclusive-${response.status}`
    } catch { production = 'network-error' }
  }
  report.push({ type: item.type, files: [...item.files], matchesLocal: item.current, production })
}
const result = { checkedAt: new Date().toISOString(), scope: 'Literal admin/couple credentials in historic instructions/config; not a full secret scanner', revisions: revisions.length, candidates: report }
mkdirSync(path.join(root, '.tmp'), { recursive: true })
writeFileSync(path.join(root, '.tmp/credential-audit.json'), JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
if (report.some((item) => item.production === 'accepted')) process.exitCode = 2
