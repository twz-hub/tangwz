import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { backupDirectory } from './db-backup.mjs'
import { verifyAndRemoveHandoff } from './credential-handoff.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const audit = JSON.parse(await readFile(path.join(root, '.tmp/credential-audit.json'), 'utf8'))
// A historic value may have been reused for any role, including administrator.
const types = audit.candidates.some((entry) => entry.production === 'accepted') ? ['ADMIN_TOKEN', 'TANGWZ_TOKEN', 'LIXQ_TOKEN'] : []
if (!types.length) { console.log('No verified active historical credentials require rotation.'); process.exit(0) }
if (types.some((type) => !['TANGWZ_TOKEN', 'LIXQ_TOKEN', 'ADMIN_TOKEN'].includes(type))) throw new Error('Unexpected credential type')
const varsPath = path.join(root, 'worker/.dev.vars')
let vars = await readFile(varsPath, 'utf8')
const replacements = types.map((type) => {
  const previous = vars.match(new RegExp(`^${type}=(.+)$`, 'm'))?.[1]?.trim().replace(/^["']|["']$/g, '')
  if (!previous) throw new Error(`Local value missing: ${type}`)
  return { type, previous, next: randomBytes(24).toString('base64url') }
})
const credentialsFile = path.join(backupDirectory, `login-credentials-${Date.now()}.txt`)
await writeFile(credentialsFile, replacements.map(({ type, next }) => `${type}=${next}`).join('\n') + '\n', { mode: 0o600, flag: 'wx' })
for (const item of replacements) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'secret', 'put', item.type, '--config', 'worker/wrangler.jsonc'], { cwd: root, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] })
    child.stdin.end(item.next + '\n')
    child.once('error', reject)
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Secret update failed for ${item.type}; replacement is in ${credentialsFile}`)))
  })
  vars = vars.replace(new RegExp(`^${item.type}=.*$`, 'm'), `${item.type}=${item.next}`)
  await writeFile(varsPath, vars, { mode: 0o600 })
  console.log(JSON.stringify({ type: item.type, updated: true, credentialsFile }))
}
try {
  await verifyAndRemoveHandoff(credentialsFile, async () => {
    for (const item of replacements) {
      const status = async (token) => {
        const response = await fetch('https://srv.tangwz.cn/api/admin/posts', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), redirect: 'error' })
        await response.body?.cancel()
        return response.status
      }
      const oldStatus = await status(item.previous)
      const newStatus = await status(item.next)
      console.log(JSON.stringify({ type: item.type, oldStatus, newStatus }))
      if (oldStatus !== 401 || newStatus !== 200) throw new Error(`Credential verification failed for ${item.type}`)
    }
  })
  console.log('Credential rotation verified; plaintext handoff removed.')
} catch (error) {
  console.error(`Credential rotation did not fully verify. Preserve the protected recovery file at ${credentialsFile}.`)
  throw error
}
