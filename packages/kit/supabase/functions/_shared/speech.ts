/*
 * SPEECH FROM A CLOUD SERVICE, BOTH WAYS IT IS REACHED (openspec: article-tts; the copilot's voice too). A service says
 * which in its settings (`api`), and the model is always the site's setting, never this file's:
 *
 *   speech    an OpenAI-shaped POST {endpoint}/audio/speech: the words in, an audio file (or a stream of it) out. Most
 *             speech providers offer this shape, so it stays the default and stays as it was.
 *   realtime  OpenAI's Realtime API: a websocket session at {endpoint}/realtime?model=… that is told to read the words
 *             as written and streams raw audio back (16-bit PCM, mono, 24 kHz), event by event.
 *
 * Each answers a stream of bytes as they arrive, so the copilot can pass a voice through while it is spoken and the
 * read-aloud function can keep the whole part. The key is handed in and never leaves the function that holds it.
 */

/* the service said no (quota, rate limit, a bad voice): its status and its own reason, for the function's log */
export class SpeechRefused extends Error {
  status: number
  reason: string
  constructor(status: number, reason: string) { super(`speech service refused (${status}): ${reason}`); this.status = status; this.reason = reason }
}

/* ---- speech: POST /audio/speech ---- */
export type SpeechCall = { endpoint: string, apiKey: string, model: string, voice: string, input: string, format: string, stream?: boolean, fetch?: typeof fetch }
export async function speechCall(o: SpeechCall): Promise<Response> {
  const base = String(o.endpoint || '').replace(/\/+$/, '')
  const url = /\/audio\/speech$/.test(base) ? base : `${base}/audio/speech`
  return (o.fetch ?? fetch)(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${o.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: o.model, voice: o.voice, input: o.input, response_format: o.format, ...(o.stream ? { stream_format: 'audio' } : {}) }),
  })
}
export async function refusalOf(response: Response) {
  const reason = await response.json().then((b: any) => String(b?.error?.message || b?.error || ''), () => '').catch(() => '')
  return new SpeechRefused(response.status, reason)
}

/* ---- realtime: OpenAI's Realtime API over a websocket ---- */
export const REALTIME_RATE = 24000
/* what the session is told: to read, not to answer. The Realtime API has no setting for reading words as written, so
   the instruction says it, the words come as the reader's message, and a test of the live service checks the result */
export const READ_AS_WRITTEN = 'You are a narrator. Read the user\'s message aloud exactly as written, word for word, in a natural reading voice. Do not answer it, comment on it, translate it, summarise it, or add or leave out any words.'

/* the socket, as the session needs it: the browser-standard WebSocket, or a stand-in in a test */
export type RealtimeSocket = {
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((e: unknown) => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onerror: ((e: unknown) => void) | null
  onclose: ((e: { code?: number, reason?: string }) => void) | null
}
export type RealtimeCall = { endpoint: string, apiKey: string, model: string, voice: string, text: string, connect?: (url: string, protocols: string[]) => RealtimeSocket, signal?: AbortSignal, timeoutMs?: number }

export const realtimeUrl = (endpoint: string, model: string) =>
  `${String(endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '').replace(/^http/, 'ws')}/realtime?model=${encodeURIComponent(model)}`

function base64Bytes(b64: string) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/*
 * The words read in a voice, as a stream of raw PCM (16-bit little-endian, mono, REALTIME_RATE). The session: once it
 * is created, it is set to answer in audio only, in the voice and the format; the words go in as the reader's message;
 * a response is asked for; each audio delta is handed on as it arrives, and the stream ends when the response is done.
 * A refusal (an error event, a response that ends other than completed, a socket closed early) errors the stream with
 * the service's own reason. The key travels as the socket's subprotocol, the way the Realtime API takes it from a
 * client that cannot set headers.
 */
export function realtimeSpeech(o: RealtimeCall): ReadableStream<Uint8Array> {
  const connect = o.connect ?? ((url: string, protocols: string[]) => new WebSocket(url, protocols) as unknown as RealtimeSocket)
  let socket: RealtimeSocket | null = null
  let finished = false
  let timer: ReturnType<typeof setTimeout> | undefined
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const end = (error?: Error) => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        try { socket?.close(1000) } catch { /* already closed */ }
        if (error) controller.error(error); else controller.close()
      }
      if (o.signal?.aborted) { end(new SpeechRefused(499, 'aborted')); return }
      o.signal?.addEventListener('abort', () => end(new SpeechRefused(499, 'aborted')), { once: true })
      timer = setTimeout(() => end(new SpeechRefused(504, 'the realtime session did not finish in time')), o.timeoutMs ?? 120_000)
      try {
        socket = connect(realtimeUrl(o.endpoint, o.model), ['realtime', `openai-insecure-api-key.${o.apiKey}`])
      } catch (e) { end(e instanceof Error ? e : new Error(String(e))); return }
      const send = (event: Record<string, unknown>) => socket!.send(JSON.stringify(event))
      let asked = false
      socket.onmessage = (e) => {
        let m: any
        try { m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer)) } catch { return }
        if (m.type === 'session.created' && !asked) {
          asked = true
          send({ type: 'session.update', session: { type: 'realtime', instructions: READ_AS_WRITTEN, output_modalities: ['audio'], audio: { output: { format: { type: 'audio/pcm', rate: REALTIME_RATE }, voice: o.voice } } } })
          send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: o.text }] } })
          send({ type: 'response.create', response: { output_modalities: ['audio'] } })
        } else if (m.type === 'response.output_audio.delta' && typeof m.delta === 'string') {
          if (!finished) controller.enqueue(base64Bytes(m.delta))
        } else if (m.type === 'response.done') {
          const status = m.response?.status
          if (status === 'completed') end()
          else end(new SpeechRefused(502, String(m.response?.status_details?.error?.message || m.response?.status_details?.reason || status || 'the response did not complete')))
        } else if (m.type === 'error') {
          const err = m.error || {}
          end(new SpeechRefused(/rate|quota/i.test(String(err.code || err.type || '')) ? 429 : 400, String(err.message || err.code || 'error')))
        }
      }
      socket.onerror = () => end(new SpeechRefused(502, 'the realtime session failed'))
      socket.onclose = (e) => end(finished ? undefined : new SpeechRefused(502, `the realtime session closed early${e?.reason ? `: ${e.reason}` : ''}`))
    },
    cancel() { finished = true; clearTimeout(timer); try { socket?.close(1000) } catch { /* already closed */ } },
  })
}

/* a stream's bytes, whole */
export async function collect(stream: ReadableStream<Uint8Array>) {
  const pieces: Uint8Array[] = []
  let size = 0
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value && value.byteLength) { pieces.push(value); size += value.byteLength }
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of pieces) { out.set(p, at); at += p.byteLength }
  return out
}
