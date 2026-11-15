import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'

let server
try {
  let serving = false
  try { serving = (await fetch('http://127.0.0.1:5173/nest')).ok } catch { /* Start a local dev server. */ }
  if (!serving) { server = await createServer(); await server.listen() }
  const executable = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : chromium.executablePath()
  const { mkdtemp, readFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const directory = await mkdtemp(join(tmpdir(), 'tangwz-visual-'))
  const child = spawn(executable, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${directory}`, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let port
  let launchError
  child.once('error', (error) => { launchError = error })
  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (launchError) throw launchError
      try { port = Number((await readFile(join(directory, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break } catch { await new Promise((resolve) => setTimeout(resolve, 100)) }
    }
    if (!port) throw new Error('Headless browser did not start')
    const code = await new Promise((resolve, reject) => {
      const runner = spawn(process.execPath, ['scripts/nest-visual.mjs', ...process.argv.slice(2)], { stdio: 'inherit', windowsHide: true, env: { ...process.env, CDP_PORT: String(port), VISUAL_BASE: 'http://127.0.0.1:5173' } })
      runner.once('error', reject)
      runner.once('exit', resolve)
    })
    process.exitCode = code ?? 1
  } finally {
    const cdpBrowser = port ? await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null) : null
    if (cdpBrowser) { const session = await cdpBrowser.newBrowserCDPSession(); await session.send('Browser.close').catch(() => {}) }
    child.kill()
    // Directory was freshly created in tmpdir above and belongs solely to this runner.
    if (directory.startsWith(join(tmpdir(), 'tangwz-visual-'))) await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
} finally { await server?.close() }
