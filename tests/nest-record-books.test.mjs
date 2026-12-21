import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { blogArticleRoute, loadRecordBookPage, recordBookAuthor, recordBookRoute } from '../src/lib/nest-record-books.ts'

const recordReaderSource = readFileSync(new URL('../src/components/NestRecordBook.vue', import.meta.url), 'utf8')
const recordLibrarySource = readFileSync(new URL('../src/lib/nest-record-books.ts', import.meta.url), 'utf8')
const experienceSource = readFileSync(new URL('../src/components/NestExperience.vue', import.meta.url), 'utf8')

test('private travel and yearbook books link to the original routes without querying private APIs', async () => {
  let calls = 0
  const sources = {
    listMoments: async () => { calls++; return [] },
    listPosts: async () => { calls++; return { posts: [], hasMore: false } },
  }
  assert.equal(recordBookRoute('couple-travel'), '/trips')
  assert.equal(recordBookRoute('couple-yearbook'), '/memories')
  assert.equal(await loadRecordBookPage('couple-travel', 0, new AbortController().signal, sources), null)
  assert.equal(await loadRecordBookPage('couple-yearbook', 0, new AbortController().signal, sources), null)
  assert.equal(calls, 0)
})

test('Couple album and two-person moments use the public paginated source on demand', async () => {
  const first = [
    { id: 30, author: 'Tangwz', content: '无照片', images: [], created_at: 100 },
    { id: 29, author: 'Lixq', content: '一起散步', images: ['photo.jpg'], created_at: 90 },
  ]
  const calls = []
  const sources = {
    listMoments: async (...args) => { calls.push(args); return first },
    listPosts: async () => { throw new Error('unexpected Blog request') },
  }
  const signal = new AbortController().signal
  const album = await loadRecordBookPage('couple-album', 0, signal, sources)
  assert.equal(calls[0][0], 20)
  assert.equal(calls[0][1], undefined)
  assert.equal(calls[0][2], signal)
  assert.deepEqual(album.entries.map(({ id }) => id), [29])
  assert.equal(album.cursor, 29)
  assert.equal(album.hasMore, false)

  calls.length = 0
  const moments = await loadRecordBookPage('couple-moments', 29, signal, sources)
  assert.deepEqual(calls[0].slice(0, 2), [20, 29])
  assert.deepEqual(moments.entries.map(({ author }) => author), ['Tangwz', 'Lixq'])
})

test('author Blog books share the published-post source, filter by author, and paginate summaries', async () => {
  const calls = []
  const sources = {
    listMoments: async () => { throw new Error('unexpected Couple request') },
    listPosts: async (...args) => {
      calls.push(args)
      return {
        posts: [
          { slug: 'one', title: 'Tang article', summary: '', tags: '', author: 'Tangwz', created_at: 1, updated_at: 1 },
          { slug: 'two', title: 'Lix article', summary: '', tags: '', author: 'Lixq', created_at: 2, updated_at: 2 },
        ],
        hasMore: true,
      }
    },
  }
  const signal = new AbortController().signal
  const tang = await loadRecordBookPage('blog-tangwz', 0, signal, sources)
  assert.deepEqual(calls[0], [50, 0, signal])
  assert.deepEqual(tang.entries.map(({ slug }) => slug), ['one'])
  assert.equal(tang.cursor, 2)
  assert.equal(tang.hasMore, true)
  const lix = await loadRecordBookPage('blog-lixq', 2, signal, sources)
  assert.deepEqual(lix.entries.map(({ slug }) => slug), ['two'])
  assert.equal(recordBookAuthor('blog-tangwz'), 'tangwz')
  assert.equal(recordBookAuthor('blog-lixq'), 'lixq')
  assert.equal(blogArticleRoute('post slug'), '/blog/post%20slug')
})

test('record UI stays read-only and fetches only after its lazy reader opens', () => {
  assert.match(experienceSource, /defineAsyncComponent\(\(\) => import\('\@\/components\/NestRecordBook\.vue'\)\)/)
  assert.match(experienceSource, /<NestRecordBook v-if="recordBook"/)
  assert.match(recordReaderSource, /onMounted\(\(\) => \{[\s\S]*?if \(!destination\.value\) void loadMore\(\)/)
  assert.match(recordReaderSource, /coupleListMomentsPaged, fetchPosts/)
  assert.doesNotMatch(recordReaderSource, /adminList|adminGet|adminSave|Authorization|coupleTripList|yearbook.*token/i)
  assert.match(recordLibrarySource, /\/trips/)
  assert.match(recordLibrarySource, /\/memories/)
})
