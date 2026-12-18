/*
 * A recording's parts joined into one file (openspec: article-tts): real MP3s, made by the kit's own encoder, joined
 * with mediabunny as the reader's player joins them (packets copied, no decoding), so it is pinned without WebCodecs.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as mb from 'mediabunny'
import { Mp3Writer } from '../../../src/lib/mp3.ts'
import { joinParts } from '../lib/join-parts.ts'

/* a tone of the given length, as an MP3 */
async function tone(seconds: number, hz: number, rate = 24000) {
  const w = new Mp3Writer(rate)
  const n = Math.round(seconds * rate), s = new Float32Array(n)
  for (let i = 0; i < n; i++) s[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / rate)
  w.write(s)
  return new Uint8Array(await w.finish().arrayBuffer())
}
const lengthOf = async (bytes: Uint8Array) => {
  const input = new mb.Input({ source: new mb.BufferSource(bytes), formats: mb.ALL_FORMATS })
  try { return await input.computeDuration() } finally { input.dispose() }
}

test('MP3 parts join into one MP3 as long as all of them', async () => {
  const parts = [await tone(1.5, 220), await tone(2.25, 330), await tone(0.75, 440)]
  const each = await Promise.all(parts.map(lengthOf))
  const joined = await joinParts(mb, parts)
  assert.equal(joined.mimeType, 'audio/mpeg')
  assert.equal(joined.extension, '.mp3')
  const whole = await lengthOf(joined.bytes)
  const sum = each.reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(whole - sum) < 0.1, `joined ${whole}s, parts ${sum}s`)
  assert.ok(Math.abs(joined.seconds - sum) < 0.1)
})

test('parts that differ in format are refused where nothing can re-encode them', async () => {
  const parts = [await tone(1, 220, 24000), await tone(1, 220, 44100)]
  await assert.rejects(joinParts(mb, parts), /differ in format/)
})
