import assert from 'node:assert/strict'
import test from 'node:test'
import { mediaBadge, pieceKinds, shortDate } from '../theme/src/components/content/meta.js'

test('short article dates use a compact, stable format', () => {
  assert.equal(shortDate('2026-12-03'), 'Dec 3, 2026')
  assert.equal(shortDate('not-a-date'), 'not-a-date')
})

const yt = (extra = {}) => ({ type: 'video', src: 'https://www.youtube.com/watch?v=abcdefghijk', ...extra })
const hosted = (type: string, extra = {}) => ({ type, src: '/media/x.' + (type === 'audio' ? 'mp3' : 'mp4'), ...extra })

test('a single track is tagged by how it plays, a YouTube video forced to audio included', () => {
  assert.equal(mediaBadge(hosted('audio')), 'Audio')
  assert.equal(mediaBadge([yt()]), 'Video')
  assert.equal(mediaBadge([yt({ audioOnly: true })]), 'Audio')
  /* audioOnly only applies to a YouTube or Vimeo source, as the player reads it */
  assert.equal(mediaBadge(hosted('video', { audioOnly: true })), 'Video')
  assert.equal(mediaBadge([yt(), yt()]), 'Playlist')
  assert.equal(mediaBadge([]), null)
})

test('the index counts a playlist of one kind under that kind as well', () => {
  assert.deepEqual(pieceKinds(undefined), ['text'])
  assert.deepEqual(pieceKinds([yt({ audioOnly: true })]), ['audio'])
  assert.deepEqual(pieceKinds([hosted('audio'), yt({ audioOnly: true })]), ['audio', 'playlist'])
  assert.deepEqual(pieceKinds([yt(), hosted('video')]), ['video', 'playlist'])
  assert.deepEqual(pieceKinds([hosted('audio'), yt()]), ['playlist'])
})
