import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { test } from 'node:test'
import { MODEL_IMAGE_MAX_BYTES, prepareImageForModel } from '../scripts/prepare-image-for-model.mjs'

test('image review preparation keeps originals and produces a verified sub-limit JPEG', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'image-review-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))

  const input = path.join(directory, 'large-shot.png')
  const output = path.join(directory, 'review.jpg')
  const width = 1800
  const height = 1200
  const pixels = randomBytes(width * height * 3)
  await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toFile(input)
  const original = await fs.readFile(input)
  const originalBytes = (await fs.stat(input)).size
  assert.ok(originalBytes > MODEL_IMAGE_MAX_BYTES)

  const result = await prepareImageForModel(input, output)
  const outputBytes = (await fs.stat(output)).size
  const decoded = await sharp(output).metadata()

  assert.equal(result.bytes, outputBytes)
  assert.ok(outputBytes <= MODEL_IMAGE_MAX_BYTES)
  assert.equal(decoded.format, 'jpeg')
  assert.ok(decoded.width <= 1600 && decoded.height <= 1600)
  assert.deepEqual(await fs.readFile(input), original)
})

test('image review preparation rejects overwriting the source or a misleading output extension', async () => {
  await assert.rejects(prepareImageForModel('input.png', 'input.png'), /不能作为输出路径/)
  await assert.rejects(prepareImageForModel('input.png', 'output.png'), /必须使用/)
})

test('image review preparation protects the source through file aliases', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'image-review-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const input = path.join(directory, 'source.jpg')
  const alias = path.join(directory, 'alias.jpg')
  await sharp({ create: { width: 32, height: 24, channels: 3, background: '#416c48' } }).jpeg().toFile(input)
  const original = await fs.readFile(input)
  await fs.link(input, alias)
  await assert.rejects(prepareImageForModel(input, alias), /不能作为输出路径/)
  if (process.platform === 'win32') {
    await assert.rejects(prepareImageForModel(input, input.toUpperCase()), /不能作为输出路径/)
  }
  assert.deepEqual(await fs.readFile(input), original)
})

test('image review preparation honors EXIF orientation and decodes the result', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'image-review-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const input = path.join(directory, 'rotated.jpg')
  const output = path.join(directory, 'review.jpg')
  await sharp({ create: { width: 1800, height: 900, channels: 3, background: '#416c48' } })
    .jpeg().withMetadata({ orientation: 6 }).toFile(input)
  const result = await prepareImageForModel(input, output)
  const { info } = await sharp(output).raw().toBuffer({ resolveWithObject: true })
  assert.equal(result.width, 800)
  assert.equal(result.height, 1600)
  assert.equal(info.width, 800)
  assert.equal(info.height, 1600)
})
