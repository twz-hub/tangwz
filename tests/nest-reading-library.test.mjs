import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHELF_BOOKS, getShelfBook } from '../src/nest/bookshelf-catalog.ts'
import { getReadingBook, parseReadingBookmark, readingBookmarkKey, readingBooks } from '../src/lib/nest-reading-library.ts'

test('every original non-record shelf book resolves to its own complete reading content', () => {
  const catalogue = SHELF_BOOKS.filter((book) => book.kind === 'poetry' || book.kind === 'essay')
  assert.equal(catalogue.length, 7)
  assert.equal(readingBooks.length, catalogue.length)
  assert.equal(new Set(readingBooks.map((book) => book.id)).size, readingBooks.length)
  const contents = new Set()
  const chapterIds = new Set()
  for (const item of catalogue) {
    const book = getReadingBook(item.id)
    assert.ok(book)
    assert.equal(book.title, item.title)
    assert.equal(book.kind, item.kind)
    assert.equal(book.color, item.color)
    assert.equal(book.chapters.length, book.id === 'twelve-windows' ? 12 : 3)
    for (const chapter of book.chapters) {
      assert.ok(chapter.title.trim())
      assert.ok(chapter.content.trim().length >= 120)
      assert.ok(!contents.has(chapter.content), 'Different books must not repeat the same content')
      assert.ok(!chapterIds.has(chapter.id))
      contents.add(chapter.content)
      chapterIds.add(chapter.id)
    }
  }
  assert.equal(contents.size, 30)
  assert.equal(getReadingBook('diary'), undefined)
  assert.equal(getReadingBook('couple-album'), undefined)
  assert.equal(getReadingBook('missing'), undefined)
})

test('bookmarks keep chapter and page separate for every physical book', () => {
  const book = getReadingBook('spring-notes')
  const data = { chapter: book.chapters[1].id, page: 4 }
  assert.deepEqual(parseReadingBookmark(book, JSON.stringify(data)), data)
  assert.equal(parseReadingBookmark(getReadingBook('summer-tide'), JSON.stringify(data)), null)
  assert.equal(new Set(readingBooks.map((book) => readingBookmarkKey(book.id))).size, 7)
  assert.equal(getShelfBook(book.id).kind, 'poetry')
})

test('the seasonal volume has one stable chapter for every month and keeps an independent bookmark', () => {
  const book = getReadingBook('twelve-windows')
  assert.equal(book.kind, 'essay')
  assert.deepEqual(book.chapters.map(chapter => chapter.id), Array.from({ length: 12 }, (_, index) => `month-${String(index + 1).padStart(2, '0')}`))
  assert.equal(readingBookmarkKey(book.id), 'tangwz:nest-reading:twelve-windows')
  const bookmark = { chapter: 'month-12', page: 2, offset: 150 }
  assert.deepEqual(parseReadingBookmark(book, JSON.stringify(bookmark)), bookmark)
  assert.equal(parseReadingBookmark(getReadingBook('winter-window'), JSON.stringify(bookmark)), null)
})

test('corrupt or stale reading bookmarks reset without preventing a book from opening', () => {
  const book = readingBooks[0]
  for (const value of [null, '{', '[]', 'null', JSON.stringify({ chapter: 'removed', page: 2 }), ...[-1, 1.5, 10001, '3', null].map((page) => JSON.stringify({ chapter: book.chapters[0].id, page }))]) {
    assert.equal(parseReadingBookmark(book, value), null)
  }
})

test('new bookmarks retain Unicode content positions and clamp positions after content edits', () => {
  const book = { ...readingBooks[0], chapters: [{ id: 'unicode', title: 'Title', content: '春😀天𠮷' }] }
  const position = { chapter: 'unicode', page: 7, offset: 3 }
  assert.deepEqual(parseReadingBookmark(book, JSON.stringify(position)), position)
  assert.deepEqual(parseReadingBookmark(book, JSON.stringify({ ...position, offset: 100 })), { ...position, offset: 4 })
  for (const offset of [-1, 1.5, '3', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(parseReadingBookmark(book, JSON.stringify({ ...position, offset })), null)
  }
  assert.deepEqual(parseReadingBookmark(book, JSON.stringify({ chapter: 'unicode', page: 7 })), { chapter: 'unicode', page: 7 }, 'Legacy bookmarks must remain usable until their next pagination')
})
