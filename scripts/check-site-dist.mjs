// 部署预演：site-dist 里所有被引用的资源（index.html 直引 + JS 懒加载 chunk + 字体）必须存在，防线上 404
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = 'site-dist'
const refs = new Set()
const scanned = new Set()

function normalize(ref) {
  if (ref.startsWith('./')) return '/assets/' + ref.slice(2)
  if (ref.startsWith('assets/')) return '/' + ref
  return ref
}

function scanJs(path) {
  const rel = path.slice(root.length + 1).replace(/\\/g, '/')
  if (scanned.has(rel)) return
  scanned.add(rel)
  const content = readFileSync(path, 'utf8')
  for (const match of content.matchAll(/["'`](\.{0,2}\/?assets\/[^"'`]+?\.(?:js|css|woff2?))["'`]/g)) {
    const target = normalize(match[1])
    refs.add(target)
    if (target.endsWith('.js') && !scanned.has(target.slice(1))) scanJs(join(root, target.slice(1)))
  }
}

const html = readFileSync(join(root, 'index.html'), 'utf8')
for (const match of html.matchAll(/(?:src|href)="(\/[^"@]+?)"/g)) {
  refs.add(match[1])
  const clean = match[1].split('?')[0]
  if (clean.endsWith('.js')) scanJs(join(root, clean.slice(1)))
}

let missing = 0
for (const ref of [...refs].sort()) {
  const path = join(root, ref.split('?')[0].replace(/^\//, ''))
  const ok = existsSync(path)
  if (!ok) missing++
  console.log(`${ok ? 'OK  ' : 'MISS'} ${ref}`)
}
console.log(`\n引用 ${refs.size} 个资源（已扫描 ${scanned.size} 个 JS），缺失 ${missing}`)
if (missing > 0) process.exit(1)
