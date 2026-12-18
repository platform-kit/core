/*
 * A part heard while it is made (lib/live.ts): the feed of each part being made, as the player follows it. The
 * Media Source half is the browser's; it is checked in a browser (an article and a book, play pressed while the first
 * part is made).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiveHub, type LiveEvent } from '../lib/live.ts'

const b = (...v: number[]) => new Uint8Array(v)

test('a follower gets what was fed so far and then every piece, in order, then the end', () => {
  const hub = new LiveHub()
  hub.open('p')
  hub.push('p', b(1, 2))
  const seen: LiveEvent[] = []
  const f = hub.follow('p', (e) => seen.push(e))!
  assert.deepEqual(f.chunks.map((c) => [...c]), [[1, 2]])
  assert.equal(f.ended, false)
  hub.push('p', b(3))
  hub.end('p')
  assert.deepEqual(seen.map((e) => e.type === 'bytes' ? [...e.bytes] : e.type), [[3], 'end'])
  /* still held while followed, gone once let go */
  assert.equal(hub.has('p'), true)
  f.stop()
  assert.equal(hub.has('p'), false)
})

test('a part finished with nobody following keeps nothing', () => {
  const hub = new LiveHub()
  hub.open('p'); hub.push('p', b(1)); hub.end('p')
  assert.equal(hub.size, 0)
  assert.equal(hub.follow('p', () => {}), null)
})

test('a part stopped or failed is dropped: its follower is told, and its bytes are thrown away', () => {
  const hub = new LiveHub()
  hub.open('p'); hub.push('p', b(1))
  const seen: string[] = []
  hub.follow('p', (e) => seen.push(e.type))
  hub.drop('p')
  assert.deepEqual(seen, ['drop'])
  assert.equal(hub.has('p'), false)
  /* nothing fed after the drop is kept */
  hub.push('p', b(2))
  assert.equal(hub.has('p'), false)
})

test('a part made again starts a fresh feed; a follower of the old one is told it went', () => {
  const hub = new LiveHub()
  hub.open('p'); hub.push('p', b(1))
  const seen: string[] = []
  hub.follow('p', (e) => seen.push(e.type))
  hub.open('p')
  assert.deepEqual(seen, ['drop', 'open'])
  const again = hub.follow('p', () => {})!
  assert.deepEqual(again.chunks, [])
})

test('nothing is fed after the end, and empty pieces are not fed at all', () => {
  const hub = new LiveHub()
  hub.open('p')
  const seen: string[] = []
  const f = hub.follow('p', (e) => seen.push(e.type))!
  hub.push('p', b())
  hub.end('p')
  hub.push('p', b(9))
  hub.end('p')
  assert.deepEqual(seen, ['end'])
  f.stop()
})

test('leaving the read-aloud drops every feed', () => {
  const hub = new LiveHub()
  hub.open('a'); hub.open('b')
  hub.dropAll()
  assert.equal(hub.size, 0)
})

test('the bytes taken as a part is written, with the rest after it is finished, are the saved file byte for byte', async () => {
  const { Mp3Writer } = await import('../../../src/lib/mp3.ts')
  const w = new Mp3Writer(24000)
  const taken: Uint8Array[] = []
  for (let k = 0; k < 6; k++) {
    w.write(Float32Array.from({ length: 7000 }, (_, i) => Math.sin((i + k * 7000) / 9) * 0.4))
    taken.push(w.take())
  }
  const file = new Uint8Array(await w.finish().arrayBuffer())
  taken.push(w.take())
  const fed = new Uint8Array(taken.reduce((n, t) => n + t.length, 0))
  let at = 0
  for (const t of taken) { fed.set(t, at); at += t.length }
  assert.ok(file.length > 1000)
  assert.deepEqual(fed, file)
  assert.equal(w.take().length, 0)
})
