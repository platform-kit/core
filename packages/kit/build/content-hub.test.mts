import assert from 'node:assert/strict'
import test from 'node:test'
import { hubBooksOf, recommendedHubBooks } from '../theme/src/lib/content-hub.js'

test("Content Hub preserves a site's curated book order and keeps the full-library default", () => {
  const shelf = [
    { slug: 'plain-words', title: 'Plain Words' },
    { slug: 'the-field-guide', title: 'The Field Guide' },
    { slug: 'working-hours', title: 'Working Hours' },
  ]

  assert.deepEqual(hubBooksOf(shelf, ['the-field-guide', 'working-hours']), [shelf[1], shelf[2]])
  assert.deepEqual(hubBooksOf(shelf, null), shelf)
  assert.deepEqual(hubBooksOf(shelf, ['missing', 'working-hours', 'working-hours']), [shelf[2]])
})

test('Recommended For You shows at most four books', () => {
  assert.deepEqual(recommendedHubBooks([1, 2, 3, 4, 5, 6]), [1, 2, 3, 4])
})
