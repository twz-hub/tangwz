import fs from 'node:fs/promises'
import { buildCat } from '../src/nest/build-cat.ts'
import { encodeCatBake } from '../src/nest/cat-bake.ts'

// 生成 public/nest/cat-coat-<quality>.bin；改了猫的造型后重跑 `npm run bake:cat`
await fs.mkdir(new URL('../public/nest/', import.meta.url), { recursive: true })
for (const quality of ['low', 'medium', 'high']) {
  const { group } = buildCat(quality)
  const coat = group.getObjectByName('Maimai_ContinuousCoat')
  const file = new URL(`../public/nest/cat-coat-${quality}.bin`, import.meta.url)
  const data = Buffer.from(encodeCatBake(coat.geometry))
  await fs.writeFile(file, data)
  console.log(quality, `${(data.length / 1024).toFixed(0)} KB`)
}
