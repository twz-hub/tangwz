/**
 * 小窝视觉回归——比对阶段（普通 Node + sharp）。
 *
 * ego 运行时加载原生模块会崩溃，所以截图（visual-ego-core.mjs）与像素比对
 * （本脚本）分两个进程。用法：
 *   node scripts/visual-compare.mjs           与基线比对（失败退出码 1）
 *   node scripts/visual-compare.mjs --update  把 current 重录为基线
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

import { prepareImageForModel } from './prepare-image-for-model.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const BASELINE = path.join(ROOT, 'tests', 'visual', 'baseline')
const CURRENT = path.join(ROOT, 'tests', 'visual', 'current')
const UPDATE = process.argv.includes('--update')

/** 像素差异比例：每通道 ±3 量化误差内算一致（色调映射/阴影抖动）。 */
async function diffRatio(aPath, bPath, margin) {
  const [a, b] = await Promise.all([
    sharp(aPath).raw().toBuffer({ resolveWithObject: true }),
    sharp(bPath).raw().toBuffer({ resolveWithObject: true }),
  ])
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return 1
  const { width, height, channels } = a.info
  let differing = 0
  let total = 0
  for (let y = margin; y < height - margin; y++) {
    for (let x = margin; x < width - margin; x++) {
      const i = (y * width + x) * channels
      total++
      if (Math.abs(a.data[i] - b.data[i]) > 3 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 3 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 3) differing++
    }
  }
  return total ? differing / total : 1
}

const meta = JSON.parse(fs.readFileSync(path.join(CURRENT, 'capture-meta.json'), 'utf8'))
const failures = []
for (const shot of meta.shots) {
  const currentPath = path.join(CURRENT, `${shot.name}.png`)
  const reviewImage = await prepareImageForModel(currentPath)
  console.log(`[图片] ${shot.name} 模型查看版 ${reviewImage.bytes} bytes: ${reviewImage.path}`)

  const baselinePath = path.join(BASELINE, `${shot.name}.png`)
  if (!UPDATE && !fs.existsSync(baselinePath)) throw new Error(`Missing baseline: ${baselinePath}; inspect before --update`)
  if (UPDATE) {
    fs.copyFileSync(currentPath, baselinePath)
    console.log(`[基线] ${shot.name} 已更新`)
    continue
  }
  const ratio = await diffRatio(baselinePath, currentPath, meta.edgeMargin)
  const limit = shot.tolerance
  if (ratio > limit) {
    failures.push({ name: shot.name, ratio })
    console.error(`[差异] ${shot.name} 差异 ${(ratio * 100).toFixed(2)}% (容差 ${(limit * 100).toFixed(1)}%)`)
  } else {
    console.log(`[一致] ${shot.name} 差异 ${(ratio * 100).toFixed(2)}%`)
  }
}

if (failures.length) {
  console.error(`\n${failures.length} 个机位与基线不一致。当前图在 tests/visual/current/`)
  console.error('若是有意改动（含 ego lite 更新后的整体微移），确认无误后运行：npm run test:visual:update')
  process.exitCode = 1
} else {
  console.log('\n全部机位与基线一致')
}
