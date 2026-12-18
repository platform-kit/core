/*
 * Spoken audio as MP3, in the browser, the way the build script writes it on
 * the machine (ffmpeg, mono, the same bitrate): one encoder fed piece by piece
 * as the voice speaks, so a chapter never has to sit in memory as raw samples.
 * Worker-only.
 */
import { Mp3Encoder } from '@breezystack/lamejs'

export const KBPS = 128
const FRAME = 1152   /* samples per MPEG frame; the encoder likes whole multiples */

export class Mp3Writer {
  constructor(sampleRate = 44100, kbps = KBPS) {
    ;(this as any).sampleRate = sampleRate
    ;(this as any).encoder = new Mp3Encoder(1, sampleRate, kbps)
    ;(this as any).parts = []
    ;(this as any).bytes = 0
    ;(this as any).pending = new Int16Array(0)
    ;(this as any).taken = 0
  }
  /* the MP3 bytes written since the last take, in order: a part played while it is made is fed these as they come
     (modules/tts/lib/live.ts); together with the rest after finish() they are the file, byte for byte */
  take(): Uint8Array {
    /* the encoder hands back signed bytes; viewed as they are, never converted */
    const parts: ArrayBufferView[] = (this as any).parts
    const fresh = parts.slice((this as any).taken).map((p) => new Uint8Array(p.buffer, p.byteOffset, p.byteLength))
    ;(this as any).taken = parts.length
    let n = 0
    for (const p of fresh) n += p.length
    const out = new Uint8Array(n)
    let at = 0
    for (const p of fresh) { out.set(p, at); at += p.length }
    return out
  }
  /* float samples in [-1, 1] → 16-bit, in whole frames; the remainder waits */
  write(float32: string|any[]|Float32Array<ArrayBuffer>) {
    const n = float32.length
    const merged = new Int16Array((this as any).pending.length + n)
    merged.set((this as any).pending, 0)
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, float32[i])); merged[(this as any).pending.length + i] = v < 0 ? v * 32768 : v * 32767 }
    const whole = merged.length - (merged.length % FRAME)
    if (whole) this._push((this as any).encoder.encodeBuffer(merged.subarray(0, whole)))
    ;(this as any).pending = merged.subarray(whole)
  }
  writeSilence(seconds: number) { this.write(new Float32Array(Math.floor(seconds * (this as any).sampleRate))) }
  _push(buf: string|any[]) { if (buf && buf.length) { (this as any).parts.push(buf); (this as any).bytes += buf.length } }
  /* the rest, and the file */
  finish() {
    if ((this as any).pending.length) this._push((this as any).encoder.encodeBuffer((this as any).pending))
    ;(this as any).pending = new Int16Array(0)
    this._push((this as any).encoder.flush())
    return new Blob((this as any).parts, { type: 'audio/mpeg' })
  }
}
