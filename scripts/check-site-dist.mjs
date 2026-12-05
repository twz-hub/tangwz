// 部署预演：site-dist 里所有被引用的资源（index.html 直引 + JS 懒加载 chunk + 字体）必须存在，防线上 404。
// 另外两道保险：
// 1) 孤儿产物反查——assets/ 下没被引用图覆盖的 js/css 是上一批构建的残留（清理失败混进来的），直接判失败；
// 2) public/ 关键资源显式点名——config/组件里的字符串常量不走 /assets/ 引用图，缺失时静默 404。
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { checkPublicBuildFiles, privateManifestPath } from './private-build-manifest.mjs'

const root = 'site-dist'
const refs = new Set()
const scanned = new Set()
const dynamicPaths = new Set(['/feed.xml', '/atom.xml'])

await checkPublicBuildFiles(root)

function normalize(ref) {
  if (ref.startsWith('./')) return '/assets/' + ref.slice(2)
  if (ref.startsWith('assets/')) return '/' + ref
  return ref
}

function scanFile(path) {
  const rel = path.slice(root.length + 1).replace(/\\/g, '/')
  if (scanned.has(rel)) return
  scanned.add(rel)
  const content = readFileSync(path, 'utf8')
  for (const match of content.matchAll(/["'`](?:\.{1,2}\/)?\/?assets\/[^"'`]+?\.(?:js|css|woff2?)["'`]/g)) {
    const target = normalize(match[0].slice(1, -1))
    refs.add(target)
    if (target.endsWith('.js') && !scanned.has(target.slice(1))) scanFile(join(root, target.slice(1)))
  }
  if (rel.endsWith('.css')) {
    // CSS 里的字体/图片走 url()，引号与 ./ 前缀都可能省略
    for (const match of content.matchAll(/url\(\s*["']?(?:\.{1,2}\/)?\/?assets\/[^)"']+?["']?\s*\)/g)) {
      refs.add(normalize(match[0].replace(/^url\(\s*["']?/, '').replace(/["']?\s*\)$/, '')))
    }
  }
}

const html = readFileSync(join(root, 'index.html'), 'utf8')
{
  const manifest = JSON.parse(readFileSync(privateManifestPath, 'utf8'))
  const visited = new Set()
  function visit(key) {
    if (visited.has(key)) return
    visited.add(key)
    const item = manifest[key]
    if (!item) throw new Error(`Missing manifest entry: ${key}`)
    for (const file of [item.file, ...(item.css ?? []), ...(item.assets ?? [])]) refs.add(`/${file}`)
    for (const dependency of [...(item.imports ?? []), ...(item.dynamicImports ?? [])]) visit(dependency)
  }
  for (const [key, item] of Object.entries(manifest)) if (item.isEntry) visit(key)
}
// 路径里允许 @：字体回退成 /node_modules/@fontsource/... 时必须照常报 MISS，而不是被正则跳过
for (const match of html.matchAll(/(?:src|href)="(\/[^"<>]+?)"/g)) {
  const clean = match[1].split('?')[0]
  // Pages Functions serves feeds; these links do not refer to static build assets.
  if (dynamicPaths.has(clean)) continue
  refs.add(match[1])
  if (clean.endsWith('.js')) scanFile(join(root, clean.slice(1)))
  if (clean.endsWith('.css')) scanFile(join(root, clean.slice(1)))
}

// public/ 关键资源清单：不进 /assets/ 引用图，丢了只能在这里点名发现
const publicChecks = [
  'favicon.svg',
  'manifest.webmanifest',
  '_headers',
  'robots.txt',
  'avatar-240.webp',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.webp',
  'nest/cat-coat-low.bin',
  'nest/cat-coat-medium.bin',
  'nest/cat-coat-high.bin',
  'wallpaper.mp4',
  'wallpaper-poster.webp',
  'wallpaper-day.mp4',
  'wallpaper-day-poster.webp',
]

let missing = 0
for (const ref of [...refs].sort()) {
  const path = join(root, ref.split('?')[0].replace(/^\//, ''))
  const ok = existsSync(path)
  if (!ok) missing++
  console.log(`${ok ? 'OK  ' : 'MISS'} ${ref}`)
}
for (const rel of publicChecks) {
  const ok = existsSync(join(root, rel))
  if (!ok) missing++
  console.log(`${ok ? 'OK  ' : 'MISS'} /${rel}`)
}

// 孤儿产物：可达图之外的 js/css = 上批构建残留，部署会把它们原样传上去
let orphans = []
try {
  orphans = readdirSync(join(root, 'assets')).filter(
    (name) => /\.(js|css)$/.test(name) && !refs.has(`/assets/${name}`),
  )
} catch {
  console.error('\nassets/ 目录不存在——构建产物异常')
  process.exit(1)
}
for (const name of orphans) {
  missing++
  console.log(`ORPHAN /assets/${name}（上一批构建的残留，不在任何引用链里）`)
}

console.log(`\n引用 ${refs.size} 个资源（已扫描 ${scanned.size} 个文件），缺失/孤儿 ${missing}`)
if (refs.size < 20) {
  console.error('引用数异常偏少：扫描逻辑可能没匹配上产物格式，先检查正则再上线')
  process.exit(1)
}
if (orphans.length > 0) {
  console.error('发现孤儿产物：请关闭占用 site-dist 的进程后重新构建')
  process.exit(1)
}
if (missing > 0) process.exit(1)
