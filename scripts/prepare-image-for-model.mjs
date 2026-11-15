import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'

// Leaves room for base64 encoding within the gateway's 1 MiB image limit.
export const MODEL_IMAGE_MAX_BYTES = 750_000
const MAX_DIMENSION = 1600
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b

export async function prepareImageForModel(inputPath, outputPath) {
  const input = path.resolve(inputPath)
  const suffix = createHash('sha256').update(input).digest('hex').slice(0, 10)
  const output = path.resolve(outputPath ?? path.join(
    path.dirname(fileURLToPath(import.meta.url)), '..', '.tmp', 'image-review', `${path.parse(input).name}-${suffix}-review.jpg`,
  ))
  if (samePath(input, output)) throw new Error('输入原图不能作为输出路径')
  if (!['.jpg', '.jpeg'].includes(path.extname(output).toLowerCase())) {
    throw new Error('输出路径必须使用 .jpg 或 .jpeg 扩展名')
  }

  const source = await fs.stat(input, { bigint: true })
  const destination = await fs.stat(output, { bigint: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (destination && source.dev === destination.dev && source.ino === destination.ino) {
    throw new Error('输入原图不能作为输出路径')
  }

  const metadata = await sharp(input, { limitInputPixels: 100_000_000 }).metadata()
  if (!metadata.width || !metadata.height) throw new Error('无法读取图片尺寸')

  const dimensions = metadata.autoOrient ?? metadata
  let scale = Math.min(1, MAX_DIMENSION / Math.max(dimensions.width, dimensions.height))
  let quality = 82
  for (let attempt = 0; attempt < 32; attempt++) {
    const width = Math.max(1, Math.floor(dimensions.width * scale))
    const height = Math.max(1, Math.floor(dimensions.height * scale))
    const encoded = await sharp(input, { limitInputPixels: 100_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize({ width, height, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true, progressive: true })
      .toBuffer()

    if (encoded.byteLength <= MODEL_IMAGE_MAX_BYTES) {
      const verified = await sharp(encoded).metadata()
      if (verified.format !== 'jpeg' || !verified.width || !verified.height) {
        throw new Error('压缩结果未通过 JPEG 解码校验')
      }
      await sharp(encoded).raw().toBuffer()
      await fs.mkdir(path.dirname(output), { recursive: true })
      await fs.writeFile(output, encoded)
      const written = await fs.stat(output)
      if (written.size !== encoded.byteLength || written.size > MODEL_IMAGE_MAX_BYTES) {
        throw new Error(`输出图片未通过体积校验：${written.size} 字节`)
      }
      return { path: output, bytes: written.size, width: verified.width, height: verified.height }
    }

    if (quality > 50) quality -= 8
    else {
      quality = 74
      scale *= 0.82
    }
  }
  throw new Error(`无法将图片压至 ${MODEL_IMAGE_MAX_BYTES} 字节以内`)
}

async function main() {
  const [, , inputPath, outputPath] = process.argv
  if (!inputPath || inputPath === '--help' || inputPath === '-h') {
    console.log('用法: node scripts/prepare-image-for-model.mjs <输入图片> [输出.jpg]')
    console.log(`输出将限制在 ${MODEL_IMAGE_MAX_BYTES} 字节以内；默认写入 .tmp/image-review/。`)
    return
  }
  const result = await prepareImageForModel(inputPath, outputPath)
  console.log(`${result.path}\n${result.bytes} bytes (${result.width}x${result.height})`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
