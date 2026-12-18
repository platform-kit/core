/*
 * A site engine's part, encoded off the page (lib/site-engines.ts). The kit's own engine encodes in its own worker; a
 * site's engine hands over samples, and they come here as they are made so the page never stalls on the encoder. One
 * writer per part, at the engine's rate, 128 kbps constant-rate mono like every recording (src/lib/mp3.ts).
 *
 *   in:  { type: 'start', id, rate, stream? } · { type: 'pcm', id, pcm } · { type: 'end', id } · { type: 'drop', id }
 *   out: { type: 'bytes', id, bytes } (stream only: the MP3 so far, as it is written; lib/live.ts)
 *        { type: 'done', id, blob, seconds, format }
 */
import { Mp3Writer, KBPS } from 'platformkit/lib/mp3.js'

const open: Record<string, { writer: Mp3Writer, rate: number, samples: number, stream: boolean }> = {}
const flush = (id: string, p: { writer: Mp3Writer, stream: boolean }) => {
  if (!p.stream) return
  const bytes = p.writer.take()
  if (bytes.length) self.postMessage({ type: 'bytes', id, bytes }, { transfer: [bytes.buffer as ArrayBuffer] })
}
self.onmessage = (e: MessageEvent) => {
  const m = e.data || {}
  if (m.type === 'start') { open[m.id] = { writer: new Mp3Writer(m.rate), rate: m.rate, samples: 0, stream: !!m.stream }; return }
  const p = open[m.id]
  if (!p) return
  if (m.type === 'pcm') { p.writer.write(m.pcm); p.samples += m.pcm.length; flush(m.id, p); return }
  if (m.type === 'drop') { delete open[m.id]; return }
  if (m.type === 'end') {
    delete open[m.id]
    const blob = p.writer.finish()
    flush(m.id, p)
    self.postMessage({ type: 'done', id: m.id, blob, seconds: Math.round(p.samples / p.rate), format: { codec: 'mp3', bitrate: KBPS * 1000, sampleRate: p.rate, channels: 1 } })
  }
}
