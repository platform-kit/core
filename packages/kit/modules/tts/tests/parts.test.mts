/*
 * A long text recorded in parts that play as they are finished (lib/chunks.ts recordingParts, lib/parts.ts): the cut,
 * what the player is handed at each stage, and the queue order.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordingParts, PART_FIRST, PART_MAX } from '../lib/chunks.ts'
import { playbackOf, jobsOf, frontOf, fromPart, paceOf, interrupts, type Recording, type Track, nameRecordings } from '../lib/parts.ts'

const sentence = (n: number) => `Sentence number ${n} says something plain about the subject at hand.`
const paragraph = (from: number, count: number) => Array.from({ length: count }, (_, i) => sentence(from + i)).join(' ')
const article = Array.from({ length: 30 }, (_, p) => paragraph(p * 10, 10)).join('\n\n')

test('the opening part is short, the rest are whole paragraphs within the limit, and nothing is lost', () => {
  const parts = recordingParts(article)
  assert.ok(parts.length > 3)
  assert.ok(parts[0].length <= PART_FIRST, 'the opening part is short')
  assert.ok(parts[0].length > 0)
  assert.ok(parts[1].length <= PART_MAX / 2, 'the second part is half size, made while the opening plays')
  for (const p of parts.slice(2)) assert.ok(p.length <= PART_MAX, 'later parts stay within the limit')
  assert.ok(parts[2].length > PART_MAX / 2, 'later parts are full size')
  const words = (s: string) => s.split(/\s+/).filter(Boolean)
  assert.deepEqual(words(parts.join(' ')), words(article), 'every word, in order')
  /* later parts begin at a sentence's start, never mid-sentence */
  for (const p of parts) assert.match(p, /^Sentence number \d+/)
})

test('a short text is one part; an empty one none; a long first sentence is still spoken whole', () => {
  assert.deepEqual(recordingParts('Just this.'), ['Just this.'])
  assert.deepEqual(recordingParts('   '), [])
  const long = 'A'.repeat(600) + ' ends here. Then more.'
  const parts = recordingParts(long)
  assert.equal(parts[0], 'A'.repeat(600) + ' ends here.')
  assert.equal(parts[1], 'Then more.')
})

const rec: Recording = { whole: 'w', parts: [{ hash: 'a', text: 'A' }, { hash: 'b', text: 'B' }, { hash: 'c', text: 'C' }] }

test('nothing made: nothing to play, the opening part is next', () => {
  const p = playbackOf(rec, { a: { status: 'generating', piece: 1, pieces: 2 } })!
  assert.deepEqual(p.queue, [])
  assert.equal(p.more, true)
  assert.equal(p.part, 1)
  assert.equal(p.track?.piece, 1)
})

test('the first part made: it plays while the rest are made; parts play only in order', () => {
  const p = playbackOf(rec, { a: { status: 'done', url: 'blob:a', seconds: 10 }, b: { status: 'generating' }, c: { status: 'done', url: 'blob:c', seconds: 9 } })!
  assert.deepEqual(p.queue, [{ src: 'blob:a', seconds: 10 }], 'c is made but waits behind b')
  assert.equal(p.more, true)
  assert.equal(p.part, 2)
  assert.equal(p.parts, 3)
})

test('every part made: the whole queue, nothing more to come', () => {
  const done = (u: string) => ({ status: 'done' as const, url: u, seconds: 5 })
  const p = playbackOf(rec, { a: done('1'), b: done('2'), c: done('3') })!
  assert.deepEqual(p.queue.map((q) => q.src), ['1', '2', '3'])
  assert.equal(p.more, false)
  assert.equal(p.failed, false)
})

test('a recording saved whole plays as it is, whatever its parts', () => {
  const p = playbackOf(rec, { w: { status: 'done', url: 'blob:w', seconds: 60 }, a: { status: 'queued' } })!
  assert.deepEqual(p.queue, [{ src: 'blob:w', seconds: 60 }])
  assert.equal(p.more, false)
})

test('a failed part, or a failed engine, marks the recording failed', () => {
  assert.equal(playbackOf(rec, { a: { status: 'done', url: 'x' }, b: { status: 'failed' } })!.failed, true)
  assert.equal(playbackOf(rec, { a: { status: 'queued' } }, true)!.failed, true)
  assert.equal(playbackOf(rec, { a: { status: 'queued' } })!.failed, false)
})

test('jobs: every part in order, skipping a recording saved whole', () => {
  const other: Recording = { whole: 'v', parts: [{ hash: 'x', text: 'X' }] }
  assert.deepEqual(jobsOf([{ rec, title: 'One' }, { rec: other }], {}).map((j) => j.hash + ':' + j.title), ['a:One', 'b:One', 'c:One', 'x:'])
  assert.deepEqual(jobsOf([{ rec }, { rec: other }], { w: { status: 'done' } }).map((j) => j.hash), ['x'])
})

test('the recording being read moves to the front with its parts in order', () => {
  const q = [{ hash: 'x' }, { hash: 'b' }, { hash: 'y' }, { hash: 'c' }]
  assert.deepEqual(frontOf(q, rec).map((j) => j.hash), ['b', 'c', 'x', 'y'])
})

test('the timeline holds every part, made or not: made parts at their length, the rest estimated from their words', () => {
  const words: Recording = { whole: 'w', parts: [{ hash: 'a', text: 'x'.repeat(300) }, { hash: 'b', text: 'y'.repeat(600) }, { hash: 'c', text: 'z'.repeat(150) }] }
  const none = playbackOf(words, {})!
  assert.equal(none.list.length, 3)
  assert.ok(none.list.every((s) => s.estimated && !s.src))
  assert.ok(Math.abs(none.list[1].seconds / none.list[0].seconds - 2) < 1e-9, 'an estimate follows the words')
  /* once a part is made, the others are estimated at its pace */
  const some = playbackOf(words, { a: { status: 'done', url: 'blob:a', seconds: 30 } })!
  assert.deepEqual(some.list[0], { src: 'blob:a', seconds: 30, estimated: false })
  assert.equal(some.list[1].seconds, 60)
  assert.equal(some.list[2].seconds, 15)
  /* a later part made before an earlier one is on the timeline in its place */
  const gap = playbackOf(words, { c: { status: 'done', url: 'blob:c', seconds: 15 } })!
  assert.equal(gap.list[2].src, 'blob:c')
  assert.equal(gap.list[0].src, '')
  assert.equal(gap.more, true)
})

test('a whole recording is one span', () => {
  const p = playbackOf(rec, { w: { status: 'done', url: 'blob:w', seconds: 60 } })!
  assert.deepEqual(p.list, [{ src: 'blob:w', seconds: 60, estimated: false }])
})

test('seeking to a part not yet made: it goes first, then the parts after it, then the ones before', () => {
  const q = [{ hash: 'a' }, { hash: 'x' }, { hash: 'b' }, { hash: 'c' }]
  assert.deepEqual(fromPart(q, rec, 1).map((j) => j.hash), ['b', 'c', 'a', 'x'])
  assert.deepEqual(fromPart(q, rec, 0).map((j) => j.hash), ['a', 'b', 'c', 'x'])
})

test('pace: the default until enough is made, then the recording\'s own', () => {
  assert.equal(paceOf([]), 14.5)
  assert.equal(paceOf([{ chars: 100, seconds: 10 }]), 14.5)
  assert.equal(paceOf([{ chars: 300, seconds: 20 }]), 15)
})

test('a paragraph longer than a part is cut between its sentences', () => {
  const huge = paragraph(0, 120)
  const parts = recordingParts('Opening line.\n\n' + huge)
  assert.ok(parts.length > 3)
  for (const p of parts) assert.ok(p.length <= PART_MAX, 'no part past the limit: ' + p.length)
  for (const p of parts.slice(1)) assert.match(p, /^Sentence number \d+/)
  const words = (s: string) => s.split(/\s+/).filter(Boolean)
  assert.deepEqual(words(parts.join(' ')), words('Opening line. ' + huge))
})

test('the part being made is the one reported, even ahead of the first unmade part (the reader sought there)', () => {
  const p = playbackOf(rec, { a: { status: 'done', url: 'blob:a', seconds: 5 }, b: { status: 'queued' }, c: { status: 'generating', piece: 1, pieces: 3 } })!
  assert.equal(p.part, 3)
  assert.equal(p.track?.piece, 1)
})

test('the part being made is marked on the timeline until it is made', () => {
  const tracks: Record<string, Track> = { a: { status: 'done', url: 'blob:a', seconds: 3 }, b: { status: 'generating', piece: 1, pieces: 4 } }
  const p = playbackOf(rec, tracks)!
  assert.deepEqual(p.list.map((s) => !!s.making), [false, true, false])
  tracks.b = { status: 'done', url: 'blob:b', seconds: 2 }
  assert.deepEqual(playbackOf(rec, tracks)!.list.map((s) => !!s.making), [false, false, false])
})

test('the part being made carries its name, so the player can hear it while it is made; a made part does not', () => {
  const tracks: Record<string, Track> = { a: { status: 'done', url: 'blob:a', seconds: 3 }, b: { status: 'generating', piece: 1, pieces: 4 } }
  assert.deepEqual(playbackOf(rec, tracks)!.list.map((s) => s.live || ''), ['', 'b', ''])
  tracks.b = { status: 'done', url: 'blob:b', seconds: 2 }
  assert.deepEqual(playbackOf(rec, tracks)!.list.map((s) => s.live || ''), ['', '', ''])
})

test('a seek stops the part being made, unless it is that part or on its last piece', () => {
  const at = (piece: number, pieces: number): Track => ({ status: 'generating', piece, pieces })
  assert.equal(interrupts('a', at(1, 6), 'c'), true)
  assert.equal(interrupts('a', at(0, 0), 'c'), true)
  assert.equal(interrupts('a', at(5, 6), 'c'), false)
  assert.equal(interrupts('c', at(1, 6), 'c'), false)
  assert.equal(interrupts(null, null, 'c'), false)
  /* found in the bucket, not yet sent to the engine: nothing to stop */
  assert.equal(interrupts('a', { status: 'queued' }, 'c'), false)
})

test('after a seek the sought part is made first, then the parts after it, then the ones before', () => {
  const five: Recording = { whole: 'w', parts: ['a', 'b', 'c', 'd', 'e'].map((h) => ({ hash: h, text: h })) }
  const queue = ['a', 'b', 'c', 'd', 'e', 'other'].map((hash) => ({ hash }))
  assert.deepEqual(fromPart(queue, five, 2).map((q) => q.hash), ['c', 'd', 'e', 'a', 'b', 'other'])
})

/* ---- a book's chapters named (nameRecordings): whole texts only, the latest naming standing ---- */
const book = [{ index: 0, key: 'one', text: 'One. All of it.' }, { index: 1, key: 'two', text: 'Two. A prev' }, null, { index: 2, key: 'three', text: '' }]
const keyOf = (j: { key: string }) => j.key
const nameIt = async (j: { text: string }) => 'named:' + j.text

test('a chapter whose text is not here yet is not named from its preview', async () => {
  assert.deepEqual(await nameRecordings(book, keyOf, (i) => i === 0, nameIt, () => true), { one: 'named:One. All of it.' })
  const arrived = book.map((j) => (j && j.key === 'two' ? { ...j, text: 'Two. The whole of it.' } : j))
  assert.equal((await nameRecordings(arrived, keyOf, () => true, nameIt, () => true))!.two, 'named:Two. The whole of it.')
})

test('a naming overtaken by a later one gives way, so the preview\'s names never replace the text\'s', async () => {
  let latest = true
  const slow = nameRecordings(book, keyOf, () => true, async (j) => { latest = false; return nameIt(j) }, () => latest)
  assert.equal(await slow, null)
})
