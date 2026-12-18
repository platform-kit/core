/*
 * THE KIT'S SPEECH ADAPTER: any OpenAI-compatible /audio/speech endpoint (openspec: article-tts). An adapter has one
 * job — speak one part's words in a voice and answer the audio's bytes and type — and everything around it is the
 * function's (handler.ts): sign-in, the allow-list, the voices, caching, failure reporting. A site with another API
 * names its own adapter (tts.provider.adapter, a module in the site's functions folder) with the same shape.
 */

/* what an adapter is handed, and what it answers or throws */
export type SpeechRequest = { text: string, voice: string, model: string, endpoint: string, apiKey: string, fetch: typeof fetch }
export type SpeechAudio = { bytes: Uint8Array, type: string }
export type SpeechAdapter = (req: SpeechRequest) => Promise<SpeechAudio>
/* the provider said no (quota, rate limit, a bad voice): its status and its own reason, for the function's log */
export class SpeechRefused extends Error {
  status: number
  reason: string
  constructor(status: number, reason: string) { super(`tts provider refused (${status}): ${reason}`); this.status = status; this.reason = reason }
}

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
    const response = await doFetch(`${endpoint}/audio/speech`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, voice, input, response_format: 'mp3' }),
    })
    if (!response.ok) {
      const reason = await response.json().then((b: any) => String(b?.error?.message || b?.error || ''), () => '').catch(() => '')
      throw new SpeechRefused(response.status, reason)
    }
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
