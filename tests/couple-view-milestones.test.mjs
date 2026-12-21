import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const coupleViewPath = resolve(process.cwd(), 'src/views/CoupleView.vue')
const source = readFileSync(coupleViewPath, 'utf8')

describe('CoupleView baseline and balanced columns', () => {
  it('keeps the couple identity, day count, anniversary, public moments, and both requested routes', () => {
    assert.match(source, /class="avatars"/)
    assert.match(source, /class="heart enter-blur"/)
    assert.match(source, /class="days-number">\{\{ animatedDays \}\}/)
    assert.match(source, /class="dates glass liquid-glass"/)
    assert.match(source, /class="moments glass liquid-glass"/)
    assert.match(source, /to="\/trips"/)
    assert.match(source, /to="\/memories"/)
    assert.match(source, /fetchCoupleDates/)
    assert.match(source, /coupleListMomentsPaged/)
  })

  it('removes post-baseline countdown, wish, and Couple album panels', () => {
    assert.doesNotMatch(source, /hundredDayCycle|countdown-linkage|selectedCountdownKey|anniversaryReminder/)
    assert.doesNotMatch(source, /wish-list|心愿清单|Couple 相册|story-mode-panel|love\/album/)
    assert.doesNotMatch(source, /role="progressbar"|date-progress|milestone-bar/)
  })

  it('uses equal desktop columns and shared card spacing', () => {
    assert.match(source, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/)
    assert.match(source, /\.love-left,\s*\.love-right\s*\{\s*min-width:\s*0;\s*gap:\s*16px;/)
    assert.match(source, /\.liquid-glass\s*\{/)
    assert.match(source, /backdrop-filter:\s*blur\(18px\)/)
    assert.match(source, /love-card glass liquid-glass/)
    assert.match(source, /dates glass liquid-glass/)
    assert.match(source, /moments glass liquid-glass/)
  })
})
