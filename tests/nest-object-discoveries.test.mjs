import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseObjectDiscoveries } from '../src/lib/nest-object-discoveries.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

test('discovery storage tolerates malformed, older, mixed and repeated records', () => {
  for (const raw of [null, '', '{', 'null', 'true', '{}', '"tea"']) assert.deepEqual(parseObjectDiscoveries(raw), [])
  assert.deepEqual(parseObjectDiscoveries('["tea","unknown",false,{"id":"cat"},"tea","cat","fire"]'), ['tea', 'cat', 'fire'])
})

test('scene reports an object only after its camera transition allows the interaction', async () => {
  const restore = installDomStub()
  try {
    const { NestScene } = await import('../src/nest/scene.ts')
    const states = []
    const scene = Object.create(NestScene.prototype)
    Object.assign(scene, { view: 'inside', transition: { target: 'inside', spot: 'table' },
      activity: { tea: 0 }, walk: { isLying: false }, onState: value => states.push(value), requestRender() {} })
    scene.activate('tea')
    assert.equal(states.length, 0)
    assert.equal(scene.pendingInteraction, 'tea')
    scene.transition = null
    scene.activate(scene.pendingInteraction)
    assert.deepEqual(states.at(-1).interaction, { kind: 'tea', revision: 1 })
    scene.emitState()
    assert.equal(states.at(-1).interaction.revision, 1, 'feedback and hover emissions must not invent visits')
    scene.activate('tea')
    assert.equal(states.at(-1).interaction.revision, 2)
    scene.view = 'far'
    scene.activate('cat')
    assert.equal(scene.interaction.revision, 2, 'unavailable objects cannot count as discovered')
  } finally { restore() }
})
