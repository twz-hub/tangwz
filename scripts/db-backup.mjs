import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, rename, readdir, unlink, open } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('../', import.meta.url))
export const backupDirectory = path.resolve(root, '..', 'backups', 'tangwz')

export function restoreDrill(sql) {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(sql)
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('Integrity check failed')
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign-key check failed')
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all()
    const counts = Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`SELECT COUNT(*) AS n FROM "${name.replaceAll('"', '""')}"`).get().n]))
    for (const name of ['posts', 'devices', 'couple_profile', 'site_settings', 'guestbook']) {
      if (!(name in counts)) throw new Error(`Missing required table: ${name}`)
    }
    return counts
  } finally { db.close() }
}

function exportDatabase(destination) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'export', 'tangwz', '--remote', '--config', 'worker/wrangler.jsonc', '--output', destination], { cwd: root, windowsHide: true, stdio: 'ignore' })
    const timer = setTimeout(() => { child.kill(); reject(new Error('D1 export timed out')) }, 180000)
    child.once('error', (error) => { clearTimeout(timer); reject(error) })
    child.once('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`D1 export failed (${code}); run wrangler whoami to check authentication`)) })
  })
}

export async function verifyBackup(file) {
  if (path.dirname(path.resolve(file)) !== backupDirectory || !/^d1-[\dT-]+\.sql$/.test(path.basename(file))) throw new Error('Backup must be a named archive in the backup directory')
  const sql = await readFile(file)
  const manifest = JSON.parse(await readFile(`${file}.json`, 'utf8'))
  const digest = createHash('sha256').update(sql).digest('hex')
  if (digest !== manifest.sha256) throw new Error('Backup checksum mismatch')
  const tables = restoreDrill(sql.toString('utf8'))
  if (JSON.stringify(tables) !== JSON.stringify(manifest.tables)) throw new Error('Restore row-count mismatch')
  return { file, bytes: sql.length, tables, sha256: digest }
}

export async function runBackup(dueOnly = false) {
  await mkdir(backupDirectory, { recursive: true })
  const lockPath = path.join(backupDirectory, '.backup.lock')
  const lock = await open(lockPath, 'wx').catch(() => { throw new Error(`Backup lock exists: ${lockPath}; check for a running backup before removing a stale lock`) })
  const statePath = path.join(backupDirectory, 'state.json')
  try {
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
    let state = {}
    try { state = JSON.parse(await readFile(statePath, 'utf8')) } catch { /* First backup. */ }
    if (dueOnly && state.month === month && typeof state.latest === 'string') {
      try {
        await verifyBackup(path.join(backupDirectory, state.latest))
        return { skipped: true, month, currentArchiveVerified: true }
      } catch { /* Replace a missing or damaged current archive with a fresh export. */ }
    }
    const stamp = new Date().toISOString().replace(/[:.Z]/g, '-').replace(/-$/, '')
    const archive = path.join(backupDirectory, `d1-${stamp}.sql`)
    const pending = `${archive}.partial`
    await exportDatabase(pending)
    const sql = await readFile(pending)
    const tables = restoreDrill(sql.toString('utf8'))
    const sha256 = createHash('sha256').update(sql).digest('hex')
    const manifest = { createdAt: new Date().toISOString(), bytes: sql.length, sha256, tables, restoreVerified: true }
    await writeFile(`${archive}.json.partial`, JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600 })
    await rename(pending, archive)
    await rename(`${archive}.json.partial`, `${archive}.json`)
    await verifyBackup(archive)
    await writeFile(`${statePath}.partial`, JSON.stringify({ month, latest: path.basename(archive), verifiedAt: manifest.createdAt }))
    await rename(`${statePath}.partial`, statePath)
    // Keep at least 12 months; only remove named archives after a new verified backup.
    for (const name of await readdir(backupDirectory)) {
      const match = /^d1-(\d{4})-(\d{2})-(\d{2})T[\d-]+\.sql$/.exec(name)
      if (!match) continue
      if (Date.now() - Date.parse(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`) < 400 * 86400000) continue
      await unlink(path.join(backupDirectory, name))
      await unlink(path.join(backupDirectory, `${name}.json`)).catch(() => {})
    }
    return { file: archive, ...manifest }
  } finally { await lock.close(); await unlink(lockPath) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verify = process.argv.indexOf('--verify')
  const task = verify >= 0 ? verifyBackup(process.argv[verify + 1] ?? '') : runBackup(process.argv.includes('--due'))
  task.then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(error.message); process.exitCode = 1 })
}
