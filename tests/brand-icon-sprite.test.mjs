import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const icons = { bilibili: 'bilibili', cloudflare: 'cloudflare', discord: 'discord', github: 'github', netease: 'neteasecloudmusic', qq: 'qq', rss: 'rss', vercel: 'vercel' }

test('same-origin brand sprite preserves all installed simple-icons path geometry', () => {
  const sprite = read('src/lib/brand-icons.svg')
  assert.equal([...sprite.matchAll(/<symbol /g)].length, 8)
  for (const [id, name] of Object.entries(icons)) {
    const path = read(`node_modules/simple-icons/icons/${name}.svg`).match(/<path[^>]*\/>/)[0]
    assert.ok(sprite.includes(`<symbol id="${id}" viewBox="0 0 24 24">${path}</symbol>`), id)
  }
  assert.doesNotMatch(sprite, /<script|<image|<foreignObject|href=|fill=/i)
  assert.match(read('src/lib/brand-icons.ts'), /brand-icons\.svg\?url&no-inline/)
  assert.doesNotMatch(read('src/lib/brand-icons.ts'), /DOMParser|\?raw/)
})

test('brand consumers use SVG references while non-brand symbols remain inline and monochrome', () => {
  const sites = read('src/components/SiteList.vue'), socials = read('src/components/SocialLinks.vue')
  assert.equal([...sites.matchAll(/<use v-if="brandIcons\[site.icon\]" :href="brandIcons\[site.icon\]"/g)].length, 3)
  assert.match(sites, /<path v-else :d="iconMap\[site.icon\]/)
  assert.match(socials, /<path v-if="social.icon === 'mail'" :d="MAIL_PATH"/)
  assert.match(socials, /<use v-else :href="iconMap\[social.icon\]"/)
  for (const source of [sites, socials]) assert.match(source, /fill="currentColor"/)
})
