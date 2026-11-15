import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const base = process.env.PAGES_BASE || 'http://127.0.0.1:8788'
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chromium' })
try {
  for (const mode of ['public', 'private', 'dnt', 'gpc']) {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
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
    await page.goto(base + (mode === 'private' ? '/admin' : '/?private-query=hidden'))
    await page.waitForSelector('[data-route-path]')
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
    console.log(`${mode}: diagnostics privacy and deduplication OK`)
    await context.close()
  }
} finally { await browser.close() }
