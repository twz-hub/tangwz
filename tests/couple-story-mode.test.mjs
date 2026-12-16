import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const coupleSource = readFileSync(resolve(process.cwd(), 'src/views/CoupleView.vue'), 'utf8')

describe('CoupleView album story mode and milestone timeline', () => {
  it('supports story mode autoplay with reduced-motion guard and manual prev/next controls', () => {
    assert.match(coupleSource, /storyFrames/)
    assert.match(coupleSource, /storyAutoPlay/)
    assert.match(coupleSource, /prefersReducedMotion/)
    assert.match(coupleSource, /function prevStoryFrame\(/)
    assert.match(coupleSource, /function nextStoryFrame\(/)
    assert.match(coupleSource, /function toggleStoryAutoPlay\(/)
    assert.match(coupleSource, /开启自动轮播/)
    assert.match(coupleSource, /暂停自动轮播/)
  })

  it('links milestone timeline nodes with story frames and countdown selection', () => {
    assert.match(coupleSource, /storyMilestones/)
    assert.match(coupleSource, /activeMilestoneIndex/)
    assert.match(coupleSource, /function selectMilestoneNode\(/)
    assert.match(coupleSource, /selectedCountdownKey\.value = countdownKey/)
    assert.match(coupleSource, /<ol class="story-timeline" aria-label="里程碑时间线">[\s\S]*?<li v-for="\(node, idx\) in storyMilestones"[\s\S]*?<button[\s\S]*class="story-timeline-node"[\s\S]*?<\/button>[\s\S]*?<\/li>[\s\S]*?<\/ol>/)
    assert.doesNotMatch(coupleSource, /role="list"[^>]*>[\s\S]*?<button[\s\S]*class="story-timeline-node"/)
    assert.match(coupleSource, /\.story-timeline > li \{[\s\S]*?flex: 1 1 140px;/)
  })
})
