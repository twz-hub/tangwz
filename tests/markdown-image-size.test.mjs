import assert from 'node:assert/strict'
import { test } from 'node:test'
import MarkdownIt from 'markdown-it'
import {
  applyMarkdownImageDimensions,
  markdownImageSizeTitle,
  parseMarkdownImageSizeTitle,
} from '../src/lib/markdown-image-size.ts'

function renderedImage(markdown) {
  const parser = new MarkdownIt()
  const tokens = parser.parse(markdown, {})
  const image = tokens.flatMap((token) => token.children ?? []).find((token) => token.type === 'image')
  assert.ok(image)
  return { image, html: () => parser.renderer.render(tokens, parser.options, {}) }
}

test('new image metadata becomes intrinsic dimensions and is not exposed as a title', () => {
  const sizeTitle = markdownImageSizeTitle(1200, 600)
  assert.equal(sizeTitle, 'tangwz-image-size:1200x600')
  assert.deepEqual(parseMarkdownImageSizeTitle(sizeTitle), { width: 1200, height: 600 })

  const article = renderedImage(`![Photo](data:image/jpeg;base64,AAAA "${sizeTitle}")`)
  assert.equal(applyMarkdownImageDimensions(article.image), true)
  assert.match(article.html(), /width="1200" height="600"/)
  assert.doesNotMatch(article.html(), /tangwz-image-size/)
})

test('legacy image titles and images without dimensions remain unchanged', () => {
  const titled = renderedImage('![Photo](https://example.invalid/photo.jpg "Summer photo")')
  assert.equal(applyMarkdownImageDimensions(titled.image), false)
  assert.match(titled.html(), /title="Summer photo"/)
  assert.doesNotMatch(titled.html(), /width=|height=/)

  const untitled = renderedImage('![Photo](https://example.invalid/photo.jpg)')
  assert.equal(applyMarkdownImageDimensions(untitled.image), false)
  assert.doesNotMatch(untitled.html(), /width=|height=|title=/)
})

test('only bounded positive integer dimension metadata is recognized', () => {
  for (const title of [
    null,
    '',
    'caption tangwz-image-size:1200x600',
    'tangwz-image-size:0x600',
    'tangwz-image-size:1200x0',
    'tangwz-image-size:100001x600',
    'tangwz-image-size:1.5x600',
  ]) {
    assert.equal(parseMarkdownImageSizeTitle(title), null)
  }
  assert.throws(() => markdownImageSizeTitle(0, 10), RangeError)
  assert.throws(() => markdownImageSizeTitle(10, 100001), RangeError)
})
