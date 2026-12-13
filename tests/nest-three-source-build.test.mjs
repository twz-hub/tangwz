import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolve } from 'node:path'
import { build, loadConfigFromFile } from 'vite'

test('production Three alias uses one source class graph including addon imports', async () => {
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, resolve('vite.config.ts'))
  assert.ok(loaded)
  const entry = '\0nest-three-source-probe'
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    resolve: loaded.config.resolve,
    plugins: [{
      name: 'nest-three-source-probe',
      resolveId: id => id === entry ? entry : undefined,
      load: id => id === entry ? `
        import { BufferGeometry, BoxGeometry, Vector3 } from 'three';
        import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
        import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
        const box = new RoundedBoxGeometry(2, 1, 3, 2, 0.1);
        const merged = mergeGeometries([box, box]);
        box.computeBoundingBox();
        export const sameGraph = box instanceof BoxGeometry && box instanceof BufferGeometry && merged instanceof BufferGeometry;
        export const size = box.boundingBox.getSize(new Vector3()).toArray();
        export const vertices = [box.attributes.position.count, merged.attributes.position.count];
        box.dispose(); merged.dispose();
      ` : undefined,
    }],
    build: {
      write: false, minify: false,
      rolldownOptions: { input: entry, preserveEntrySignatures: 'strict' },
    },
  })
  assert.ok(!Array.isArray(result))
  const chunks = result.output.filter(item => item.type === 'chunk')
  assert.equal(chunks.length, 1)
  const modules = Object.keys(chunks[0].modules)
  assert.ok(modules.some(id => /three\/src\/core\/BufferGeometry\.js$/.test(id)))
  assert.ok(modules.some(id => /three\/examples\/jsm\/geometries\/RoundedBoxGeometry\.js$/.test(id)))
  assert.ok(!modules.some(id => /three\/build\/three\.(?:core|module)\.js$/.test(id)))
  const probe = await import(`data:text/javascript;base64,${Buffer.from(chunks[0].code).toString('base64')}`)
  assert.equal(probe.sameGraph, true)
  for (const [actual, expected] of probe.size.map((value, index) => [value, [2, 1, 3][index]])) {
    assert.ok(Math.abs(actual - expected) < 1e-5)
  }
  assert.ok(probe.vertices[0] > 0)
  assert.equal(probe.vertices[1], probe.vertices[0] * 2)
})
