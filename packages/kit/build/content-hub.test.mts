import assert from 'node:assert/strict'
import test from 'node:test'
import { hubBooksOf, recommendedHubBooks } from '../theme/src/lib/content-hub.js'

test("Content Hub preserves a site's curated book order and keeps the full-library default", () => {
  const shelf = [
    { slug: 'awakened-imagination', title: 'Awakened Imagination' },
    { slug: 'the-golden-key', title: 'The Golden Key' },
    { slug: 'it-works', title: 'It Works' },
  ]

  assert.deepEqual(hubBooksOf(shelf, ['the-golden-key', 'it-works']), [shelf[1], shelf[2]])
  assert.deepEqual(hubBooksOf(shelf, null), shelf)
  assert.deepEqual(hubBooksOf(shelf, ['missing', 'it-works', 'it-works']), [shelf[2]])
})

test('Recommended For You shows at most four books', () => {
  assert.deepEqual(recommendedHubBooks([1, 2, 3, 4, 5, 6]), [1, 2, 3, 4])
})
