/*
 * THE REALTIME ADAPTER (openspec: article-tts): a cloud service with api: 'realtime' — OpenAI's Realtime API, where its
 * newer speech models run — speaks a part through a websocket session (@pk/core/speech.ts realtimeSpeech), which
 * streams raw 16-bit PCM. The part is kept as every other recording is, an MP3 (128 kbps constant-rate mono, as the
 * browser's recordings: src/lib/mp3.ts), so the reader's player joins it with the rest and nothing downstream knows
 * which way it was made.
 */
import { Mp3Encoder } from 'npm:@breezystack/lamejs@1.2.7'
import { realtimeSpeech, collect, REALTIME_RATE, type RealtimeSocket } from '@pk/core/speech.ts'
import type { SpeechAdapter } from './openai.ts'

const KBPS = 128
const FRAME = 1152

/* 16-bit little-endian PCM, mono, at `rate`, as one MP3 */
export function pcmToMp3(pcm: Uint8Array, rate = REALTIME_RATE): Uint8Array {
  const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.byteLength - (pcm.byteLength % 2))))
  const encoder = new Mp3Encoder(1, rate, KBPS)
  const out: Uint8Array[] = []
  for (let at = 0; at < samples.length; at += FRAME * 64) {
    const buf = encoder.encodeBuffer(samples.subarray(at, Math.min(samples.length, at + FRAME * 64)))
    if (buf.length) out.push(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength))
  }
  const tail = encoder.flush()
  if (tail.length) out.push(new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength))
  let size = 0
  for (const p of out) size += p.byteLength
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const p of out) { bytes.set(p, offset); offset += p.byteLength }
  return bytes
}

export const realtimeAdapter: SpeechAdapter = async ({ text, voice, model, endpoint, apiKey, connect }) => {
  const pcm = await collect(realtimeSpeech({ endpoint, apiKey, model, voice, text, connect: connect as ((url: string, protocols: string[]) => RealtimeSocket) | undefined }))
  if (!pcm.byteLength) return { bytes: new Uint8Array(0), type: 'audio/mpeg' }
  return { bytes: pcmToMp3(pcm), type: 'audio/mpeg' }
}
