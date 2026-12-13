import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'

test('Pacifico keeps its preloaded self-hosted WOFF2 bytes without a duplicate WOFF fallback', async () => {
  const html = await readFile('index.html', 'utf8')
  const main = await readFile('src/main.ts', 'utf8')
  const css = await readFile('src/style.css', 'utf8')
  const font = await readFile('node_modules/@fontsource/pacifico/files/pacifico-latin-400-normal.woff2')
  assert.equal(font.subarray(0, 4).toString(), 'wOF2')
  assert.match(html, /rel="preload"[^>]*pacifico-latin-400-normal\.woff2[^>]*as="font"/)
  assert.doesNotMatch(main, /import\s+['"]@fontsource\/pacifico\//)
  const face = css.match(/@font-face\s*\{[^}]*font-family:\s*'Pacifico'[^}]*\}/)?.[0]
  assert.ok(face)
  assert.match(face, /font-display:\s*swap/)
  assert.match(face, /font-weight:\s*400/)
  assert.match(face, /@fontsource\/pacifico\/files\/pacifico-latin-400-normal\.woff2/)
  assert.doesNotMatch(face, /\.woff['")]/)
  const result = await build({
    configFile: false, logLevel: 'silent',
    build: { write: false, assetsInlineLimit: 0, rolldownOptions: { input: resolve('src/style.css') } },
  })
  assert.ok(!Array.isArray(result))
  const fonts = result.output.filter(item => /\.woff2?$/.test(item.fileName))
  assert.equal(fonts.length, 1)
  assert.ok(fonts[0].fileName.endsWith('.woff2'))
  assert.deepEqual(Buffer.from(fonts[0].source), font, 'same licensed font bytes, not a resubset or replacement')
  const compiledCss = result.output.find(item => item.fileName.endsWith('.css'))
  assert.ok(compiledCss)
  assert.ok(String(compiledCss.source).includes(fonts[0].fileName))
  assert.doesNotMatch(String(compiledCss.source), /node_modules|\.woff["')]/)
})
