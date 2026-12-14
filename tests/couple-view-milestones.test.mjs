import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const coupleViewPath = resolve(process.cwd(), 'src/views/CoupleView.vue')
const source = readFileSync(coupleViewPath, 'utf8')

describe('CoupleView milestones, countdown linkage, and liquid-glass', () => {
  it('computes and renders 100-day cycle progress', () => {
    assert.match(source, /hundredDayCycle\s*=\s*computed/)
    assert.match(source, /cycleIndex/)
    assert.match(source, /daysInCycle/)
    assert.match(source, /hundred-cycle-box/)
    assert.match(source, /role="progressbar"/)
    assert.match(source, /百日周期/)
  })

  it('provides interactive anniversary countdown linkage', () => {
    assert.match(source, /selectedCountdownKey/)
    assert.match(source, /linkedCountdowns/)
    assert.match(source, /activeLinkedCountdown/)
    assert.match(source, /countdown-linkage/)
    assert.match(source, /role="tablist"/)
    assert.match(source, /is-celebratory/)
  })

  it('unifies entry cards with liquid-glass styling', () => {
    assert.match(source, /\.liquid-glass\s*\{/)
    assert.match(source, /backdrop-filter:\s*blur\(18px\)/)
    assert.match(source, /love-card glass liquid-glass/)
    assert.match(source, /wishes glass liquid-glass/)
    assert.match(source, /dates glass liquid-glass/)
    assert.match(source, /moments glass liquid-glass/)
    assert.match(source, /album glass liquid-glass/)
  })
})
