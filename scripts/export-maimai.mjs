import fs from 'node:fs/promises'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { buildCat } from '../src/nest/build-cat.ts'

// GLTFExporter uses the browser FileReader interface even for texture-free exports.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result
      this.onloadend?.()
    })
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = `data:${blob.type};base64,${Buffer.from(result).toString('base64')}`
      this.onloadend?.()
    })
  }
}

const { group } = buildCat()
// Empty mesh controls must remain in the hierarchy, but export as ordinary nodes.
group.traverse((object) => {
  if (object.isMesh && !object.geometry.getAttribute('position')) object.isMesh = false
  // Blender rebuilds the iris texture; Node has no canvas image encoder.
  if (object.isMesh && object.material.map?.isDataTexture) {
    object.material = object.material.clone()
    object.material.map = null
    object.material.color.setHex(0x7a9ba8)
  }
})
const result = await new GLTFExporter().parseAsync(group, { binary: true })
await fs.mkdir('output/maimai', { recursive: true })
await fs.writeFile('output/maimai/Maimai.glb', Buffer.from(result))
console.log(`Exported output/maimai/Maimai.glb (${result.byteLength} bytes)`)
