import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const base = process.env.PAGES_BASE || 'http://127.0.0.1:8788'
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname)
if (!local) throw new Error('Telemetry privacy checks require a local Pages origin')
const browser = await chromium.launch()
try {
  for (const mode of ['public', 'private', 'dnt', 'gpc', 'private-surface']) {
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' })
    // Production bundles may name production API origins. Never send QA traffic there.
    await context.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === new URL(base).origin) return route.continue()
      const fixtures = {
        '/api/couple/profile': { profile: null }, '/api/site/settings': { settings: {} },
        '/api/status': { devices: [] }, '/api/geo': { city: '', latitude: null, longitude: null },
        '/api/couple/check': { author: 'tangwz' },
      }
      await route.fulfill({
        json: fixtures[url.pathname] ?? {},
        headers: { 'Access-Control-Allow-Origin': new URL(base).origin, 'Access-Control-Allow-Headers': 'content-type,authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' },
      })
    })
    const page = await context.newPage()
    const events = []
    await page.addInitScript((privacy) => {
      Object.defineProperty(navigator, 'doNotTrack', { get: () => privacy === 'dnt' ? '1' : '0' })
      Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => privacy === 'gpc' })
      Math.random = () => 0.9
    }, mode)
    await page.route('**/api/telemetry', async (route) => {
      const request = route.request()
      if (request.method() === 'POST') {
        events.push(request.postDataJSON())
        assert.equal(request.headers().authorization, undefined)
        assert.equal(request.headers().cookie, undefined)
        assert.equal(request.headers().referer, undefined)
      }
      await route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'content-type' } })
    })
    let finishJournal
    let journalStarted
    const journalStartedPromise = new Promise((resolve) => { journalStarted = resolve })
    const journalReleasePromise = new Promise((resolve) => { finishJournal = resolve })
    if (mode === 'private-surface') await page.route('**/api/nest/journal**', async (route) => {
      journalStarted()
      await journalReleasePromise
      await route.fulfill({ status: 503, json: { error: 'QA journal temporarily unavailable' }, headers: { 'Access-Control-Allow-Origin': new URL(base).origin } })
    })
    await page.goto(base + (mode === 'private' ? '/admin' : mode === 'private-surface' ? '/nest' : '/?private-query=hidden'))
    await page.waitForSelector('[data-route-path]')
    if (mode === 'private-surface') {
      await page.getByRole('button', { name: '打开书架', exact: true }).click({ timeout: 60_000 })
      await page.getByRole('dialog', { name: '我们的书架', exact: true }).waitFor()
      assert.equal(await page.locator('[data-private-surface]').count(), 1)
    }
    await page.evaluate(() => {
      const error = new TypeError('private message, token=hidden')
      error.stack = 'private stack https://site.test/assets/qa.js:1:2?token=hidden'
      for (let i = 0; i < 3; i++) window.dispatchEvent(new ErrorEvent('error', { error }))
      const img = document.createElement('img')
      document.body.append(img)
      img.dispatchEvent(new Event('error'))
      img.remove()
    })
    if (mode === 'public') {
      await page.waitForFunction(() => performance.getEntriesByType('resource').some((entry) => entry.name.endsWith('/api/telemetry')))
    }
    await page.waitForTimeout(300)
    if (mode === 'public') {
      const errors = events.filter((event) => event.kind === 'error')
      assert.deepEqual(errors.map(({ code }) => code).sort(), ['ResourceError', 'TypeError'])
      assert.equal(errors.find(({ code }) => code === 'TypeError').source, '/assets/qa.js:1:2')
      assert.ok(errors.every(({ route }) => route === '/'))
      for (const event of events) {
        assert.ok(Object.keys(event).every((key) => ['kind', 'code', 'route', 'release', 'value', 'source'].includes(key)))
        assert.ok(!JSON.stringify(event).includes('hidden'))
      }
    } else assert.equal(events.length, 0, `${mode} must not send diagnostics`)
    if (mode === 'private-surface') {
      const dialog = page.getByRole('dialog', { name: '我们的书架', exact: true })
      await dialog.getByLabel('情侣口令', { exact: true }).fill('telemetry-qa-placeholder')
      await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
      await journalStartedPromise
      // Isolate the request-path privacy guard from the currently visible surface.
      // This represents a late failure arriving after the surface has disappeared.
      await page.locator('[data-private-surface]').evaluate((element) => element.removeAttribute('data-private-surface'))
      finishJournal()
      await dialog.getByText('QA journal temporarily unavailable', { exact: true }).waitFor()
      await page.waitForTimeout(300)
      assert.equal(events.length, 0, 'Late journal API errors must remain private without a surface marker')
      await dialog.getByRole('button', { name: '合上书架', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
      await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new ReferenceError('QA public control') })))
      await page.waitForFunction(() => performance.getEntriesByType('resource').some((entry) => entry.name.endsWith('/api/telemetry')))
      assert.equal(events.length, 1, 'Ordinary public reporting resumes after the private book closes')
      assert.equal(events[0].code, 'ReferenceError')
      console.log('private-surface: actual bookshelf, delayed journal failure and reporting resumption OK')
    }
    console.log(`${mode}: diagnostics privacy and deduplication OK`)
    await context.close()
  }
} finally { await browser.close() }
