import assert from 'node:assert/strict'
import test from 'node:test'
import { hubBooksOf, recommendedHubBooks } from '../theme/src/lib/content-hub.js'

test("Content Hub preserves a site's curated book order and keeps the full-library default", () => {
  const shelf = [
    { slug: 'the-open-door', title: 'The Open Door' },
    { slug: 'the-garden-path', title: 'The Garden Path' },
    { slug: 'it-works', title: 'It Works' },
  ]

  assert.deepEqual(hubBooksOf(shelf, ['the-garden-path', 'it-works']), [shelf[1], shelf[2]])
  assert.deepEqual(hubBooksOf(shelf, null), shelf)
  assert.deepEqual(hubBooksOf(shelf, ['missing', 'it-works', 'it-works']), [shelf[2]])
})

test('Recommended For You shows at most four books', () => {
  assert.deepEqual(recommendedHubBooks([1, 2, 3, 4, 5, 6]), [1, 2, 3, 4])
})
