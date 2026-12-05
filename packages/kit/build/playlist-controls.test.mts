import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlaylistOrder, nextTrackIndex, previousTrackIndex, trackAfterEnd } from '../theme/src/lib/playlist-controls.js'

test('navigation follows the active order and respects repeat-all boundaries', () => {
  const order = [0, 2, 1]

  assert.equal(previousTrackIndex(order, 2), 0)
  assert.equal(previousTrackIndex(order, 0), 0)
  assert.equal(nextTrackIndex(order, 2, 'off'), 1)
  assert.equal(nextTrackIndex(order, 1, 'off'), null)
  assert.equal(nextTrackIndex(order, 1, 'all'), 0)
})

test('end transitions respect autoplay and repeat modes', () => {
  const order = [0, 1]

  assert.equal(trackAfterEnd(order, 0, true, 'off'), 1)
  assert.equal(trackAfterEnd(order, 1, true, 'off'), null)
  assert.equal(trackAfterEnd(order, 1, true, 'all'), 0)
  assert.equal(trackAfterEnd(order, 1, true, 'one'), 1)
  assert.equal(trackAfterEnd(order, 0, false, 'all'), null)

  const shuffled = [3, 1, 0]
  assert.equal(trackAfterEnd(shuffled, 3, true, 'off'), 1)
  assert.equal(trackAfterEnd(shuffled, 0, true, 'all'), 3)
  assert.deepEqual(shuffled, [3, 1, 0])
})

test('shuffle keeps the selected track first and visits each track once', () => {
  const values = [0.2, 0.8, 0.4]
  const order = createPlaylistOrder(5, 3, true, () => values.shift() ?? 0)

  assert.equal(order[0], 3)
  assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4])
  assert.deepEqual(createPlaylistOrder(5, 3, false), [0, 1, 2, 3, 4])
})
