/*
 * A recording's parts joined into one file in the browser (openspec: article-tts). The join itself is
 * lib/join-parts.ts; here it is given the browser's mediabunny and,
 * where the parts differ in format and the browser has no AAC encoder of its own, the kit's mediabunny AAC encoder.
 * Loaded only when a recording's last part is made.
 */
import * as mb from 'mediabunny'
import { joinParts, type Joined } from './join-parts.ts'

let aacReady: Promise<void> | null = null
async function aac() {
  if (!aacReady) aacReady = (async () => {
    if (await mb.canEncodeAudio('aac')) return
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
    registerAacEncoder()
  })()
  return aacReady
}

export async function joinRecording(parts: Blob[]): Promise<Joined> {
  try { return await joinParts(mb, parts) } catch (e: any) {
    if (!/differ in format/.test(String(e?.message))) throw e
    await aac()
    return joinParts(mb, parts, { transcode: true })
  }
}
export type { Joined }
