import { chromium, devices } from '@playwright/test'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

const base = process.env.PERF_BASE || 'http://127.0.0.1:8788'
const library = await readFile(new URL('../node_modules/web-vitals/dist/web-vitals.iife.js', import.meta.url), 'utf8')
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const results = []
try {
  for (const mobile of [false, true]) {
    for (const route of ['/', '/blog', '/nest']) {
      const context = await browser.newContext(mobile ? { ...devices['iPhone 13'], viewport: { width: 375, height: 812 } } : { viewport: { width: 1440, height: 900 } })
      const page = await context.newPage()
      await page.addInitScript({ content: library + ';globalThis.__vitals={};for(const fn of [webVitals.onLCP,webVitals.onINP,webVitals.onCLS])fn(m=>globalThis.__vitals[m.name]=m.value,{reportAllChanges:true});' })
      const session = await context.newCDPSession(page)
      if (mobile) {
        await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        await session.send('Network.enable')
        await session.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1600000 / 8, uploadThroughput: 750000 / 8 })
      }
      const started = Date.now()
      await page.goto(base + route, { waitUntil: 'load', timeout: 60000 })
      await page.waitForSelector('[data-route-path]', { timeout: 30000 })
      if (route === '/nest') await page.getByRole('button', { name: '还原视角', exact: true }).waitFor({ state: 'visible', timeout: 60000 })
      // A short observation window plus a real input, not a field INP claim.
      await page.waitForTimeout(2500)
      if (route === '/blog') {
        const search = page.locator('input[type="search"]')
        if (await search.count()) { await search.click(); await search.press('a'); await search.press('Backspace') }
      } else if (route === '/nest') await page.getByRole('button', { name: '放大', exact: true }).click({ timeout: 60000 })
      else await page.getByRole('heading').first().click()
      await page.waitForTimeout(500)
      const metrics = await page.evaluate(() => ({ vitals: globalThis.__vitals, navigation: performance.getEntriesByType('navigation').map(({ responseStart, domContentLoadedEventEnd, loadEventEnd }) => ({ responseStart, domContentLoadedEventEnd, loadEventEnd }))[0], transferBytes: performance.getEntriesByType('resource').reduce((sum, entry) => sum + (entry.transferSize || 0), 0) }))
      results.push({ device: mobile ? 'mobile-4xCPU-1.6Mbps' : 'desktop', route, elapsedMs: Date.now() - started, ...metrics })
      console.log(JSON.stringify(results.at(-1)))
      await context.close()
    }
  }
} finally { await browser.close() }
await mkdir('output', { recursive: true })
await writeFile('output/performance-baseline.json', JSON.stringify({ measuredAt: new Date().toISOString(), base, kind: 'Single-run laboratory observations; not real-user percentiles. INP requires a measured input.', targets: { LCP: 2500, INP: 200, CLS: 0.1 }, results }, null, 2))
