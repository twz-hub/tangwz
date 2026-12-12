import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const homeTokens = source.match(/\.home-page\s*\{([\s\S]*?)\n\}/)?.[1]

const requiredTokens = [
  '--home-font-display',
  '--home-font-body',
  '--home-size-display',
  '--home-size-body',
  '--home-leading-body',
  '--home-space-4',
  '--home-space-section',
  '--home-ink-strong',
  '--home-ink-muted',
  '--home-accent',
  '--home-accent-pink',
]

test('homepage visual tokens stay scoped and cover its editorial system', () => {
  assert.ok(homeTokens, 'style.css should define the .home-page token scope')
  for (const token of requiredTokens) assert.match(homeTokens, new RegExp(`${token}:`))
  assert.match(homeTokens, /--home-ink-strong:\s*rgba\(255,\s*255,\s*255,\s*0\.96\)/)
})

test('homepage token scope cannot override shared styles or introduce motion', () => {
  assert.ok(homeTokens)
  const properties = [...homeTokens.matchAll(/(?:^|;)\s*([\w-]+)\s*:/g)].map(match => match[1])
  assert.ok(properties.length >= requiredTokens.length)
  assert.ok(properties.every(property => property.startsWith('--home-')),
    'the scope must contain only homepage custom properties, not global aliases or visual rules')
  assert.equal([...source.matchAll(/--home-[\w-]+\s*:/g)].length, properties.length,
    'homepage token declarations must not leak into :root or unrelated scopes')
  assert.doesNotMatch(homeTokens, /@(?:import|font-face|keyframes)\b|url\(/,
    'the visual language must not add fonts, assets, or animation definitions')
})

test('shared transparent glass and reduced-motion safeguards remain intact', () => {
  for (const selector of ['glass', 'glass-chip']) {
    const rule = source.match(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`))?.[1]
    assert.ok(rule, `the shared .${selector} rule must exist`)
    assert.match(rule, /background:\s*transparent\s*;/)
  }
  const reducedMotion = source.slice(source.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reducedMotion, /animation-iteration-count:\s*1\s*!important/)
  assert.match(reducedMotion, /transition-duration:\s*0\.01ms\s*!important/)
})
