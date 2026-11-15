import sharp from 'sharp'
import path from 'node:path'
import { prepareImageForModel } from './prepare-image-for-model.mjs'

// 用法：node scripts/crop-review.mjs <in.png> <out.jpg> <cx> <cy> <size>
// cx/cy 是裁剪中心（0-1 归一化），size 是裁剪边长（像素）
const [, , input, output, cxArg, cyArg, sizeArg] = process.argv
const meta = await sharp(input).metadata()
const cx = Number(cxArg ?? 0.5)
const cy = Number(cyArg ?? 0.5)
const size = Math.min(Number(sizeArg ?? 700), meta.width, meta.height)
const left = Math.round(Math.max(0, Math.min(meta.width - size, cx * meta.width - size / 2)))
const top = Math.round(Math.max(0, Math.min(meta.height - size, cy * meta.height - size / 2)))
await sharp(input)
  .extract({ left, top, width: size, height: size })
  .resize(760, 760, { kernel: 'lanczos3' })
  .jpeg({ quality: 92 })
  .toFile(path.resolve(output))
const review = await prepareImageForModel(output)
console.log(JSON.stringify({ source: { w: meta.width, h: meta.height }, crop: { left, top, size }, review }, null, 2))
