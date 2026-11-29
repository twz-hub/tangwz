import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_READING_PREFERENCES, parseReadingPreferences, readingPreferencesKey } from '../src/lib/nest-reading-preferences.ts'

test('reading preferences round trip with the shared local storage key', () => {
  const preferences = { fontSize: 'large', lineHeight: 'relaxed', paper: 'dim' }
  assert.deepEqual(parseReadingPreferences(JSON.stringify(preferences)), preferences)
  assert.match(readingPreferencesKey, /^tangwz:/)
})

test('damaged preferences keep valid fields and safely default everything else', () => {
  for (const raw of [null, '{', 'null', '[]', '"large"']) assert.deepEqual(parseReadingPreferences(raw), DEFAULT_READING_PREFERENCES)
  assert.deepEqual(parseReadingPreferences('{"fontSize":"large","lineHeight":999,"paper":"remote-url"}'), { ...DEFAULT_READING_PREFERENCES, fontSize: 'large' })
  const parsed = parseReadingPreferences(null)
  parsed.fontSize = 'small'
  assert.deepEqual(parseReadingPreferences(null), DEFAULT_READING_PREFERENCES, 'Editing one book must not mutate the default settings')
})
