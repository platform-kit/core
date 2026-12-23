/*
 * THE KIT'S SPEECH ADAPTERS (openspec: article-tts), one for each way a cloud service is reached (its `api`): `speech`,
 * any OpenAI-compatible /audio/speech endpoint, and `realtime`, OpenAI's Realtime API (realtime.ts). An adapter has one
 * job — speak one part's words in a voice and answer the audio's bytes and type — and everything around it is the
 * function's (handler.ts): sign-in, the allow-list, the voices, caching, failure reporting. A service with another API
 * names its own adapter (tts.services.<key>.adapter, a module in the site's functions folder) with the same shape.
 */
import { SpeechRefused, speechCall, refusalOf } from '@pk/core/speech.ts'
export { SpeechRefused }

/* what an adapter is handed, and what it answers or throws */
export type SpeechRequest = { text: string, voice: string, model: string, endpoint: string, apiKey: string, fetch: typeof fetch, api?: string, connect?: unknown }
export type SpeechAudio = { bytes: Uint8Array, type: string }
export type SpeechAdapter = (req: SpeechRequest) => Promise<SpeechAudio>

/* pieces under the provider's input limit, cut at sentence ends; a sentence longer than the limit is cut inside it */
export function chunks(text: string, max = 3800) {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []
  const output: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > max) { output.push(current.trim()); current = '' }
    if (sentence.length > max) {
      if (current) { output.push(current.trim()); current = '' }
      for (let at = 0; at < sentence.length; at += max) output.push(sentence.slice(at, at + max).trim())
    } else current += sentence
  }
  if (current.trim()) output.push(current.trim())
  return output.filter(Boolean)
}

export const openaiSpeech: SpeechAdapter = async ({ text, voice, model, endpoint, apiKey, fetch: doFetch }) => {
  const pieces: Uint8Array[] = []
  let size = 0
  for (const input of chunks(text)) {
    const response = await speechCall({ endpoint, apiKey, model, voice, input, format: 'mp3', fetch: doFetch })
    if (!response.ok) throw await refusalOf(response)
    const bytes = new Uint8Array(await response.arrayBuffer())
    pieces.push(bytes); size += bytes.byteLength
  }
  /* a part longer than one provider request (none of the kit's parts is: they stop well under the limit): its pieces,
     one after another. MP3 is a run of independent frames, so the result plays straight through */
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const piece of pieces) { bytes.set(piece, offset); offset += piece.byteLength }
  return { bytes, type: 'audio/mpeg' }
}
