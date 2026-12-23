/*
 * A cloud service reached as `realtime` (openspec: article-tts; @pk/core/speech.ts): OpenAI's Realtime API, against a
 * stand-in socket, never a paid call. The session is set to read the words as written, in the voice and raw PCM; the
 * audio deltas come out in order as one stream; a refusal or a socket closed early is the service's failure.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { realtimeSpeech, realtimeUrl, collect, SpeechRefused, READ_AS_WRITTEN, REALTIME_RATE, type RealtimeSocket } from '@pk/core/speech.ts'

/* a socket that records what it is sent and answers with the events a script gives it */
function socket(answer: (sent: any, s: RealtimeSocket & { sent: any[], emit: (m: any) => void }) => void) {
  const s: any = {
    sent: [] as any[], url: '', protocols: [] as string[], closed: false,
    onopen: null, onmessage: null, onerror: null, onclose: null,
    send(data: string) { const m = JSON.parse(data); s.sent.push(m); queueMicrotask(() => answer(m, s)) },
    close() { s.closed = true },
    emit(m: any) { s.onmessage?.({ data: JSON.stringify(m) }) },
  }
  const connect = (url: string, protocols: string[]) => { s.url = url; s.protocols = protocols; queueMicrotask(() => s.emit({ type: 'session.created' })); return s as RealtimeSocket }
  return { s, connect }
}
const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64')

test('the session reads the words as written, in the voice, as raw PCM; the audio comes out whole and in order', async () => {
  const { s, connect } = socket((m, sock) => {
    if (m.type !== 'response.create') return
    sock.emit({ type: 'response.output_audio.delta', delta: b64([1, 2]) })
    sock.emit({ type: 'response.output_audio.delta', delta: b64([3, 4]) })
    sock.emit({ type: 'response.output_audio.done' })
    sock.emit({ type: 'response.done', response: { status: 'completed' } })
  })
  const pcm = await collect(realtimeSpeech({ endpoint: 'https://api.example.test/v1/', apiKey: 'k1', model: 'some-model', voice: 'marin', text: 'Read this.', connect }))
  assert.deepEqual([...pcm], [1, 2, 3, 4])
  assert.equal(s.url, 'wss://api.example.test/v1/realtime?model=some-model')
  assert.deepEqual(s.protocols, ['realtime', 'openai-insecure-api-key.k1'])
  assert.deepEqual(s.sent.map((m: any) => m.type), ['session.update', 'conversation.item.create', 'response.create'])
  const session = s.sent[0].session
  assert.equal(session.instructions, READ_AS_WRITTEN)
  assert.deepEqual(session.output_modalities, ['audio'])
  assert.deepEqual(session.audio.output, { format: { type: 'audio/pcm', rate: REALTIME_RATE }, voice: 'marin' })
  assert.deepEqual(s.sent[1].item.content, [{ type: 'input_text', text: 'Read this.' }])
  assert.equal(s.closed, true)
})

test('a refusal, a response that does not complete, or a socket closed early is the service\'s failure', async () => {
  const fails = async (answer: (m: any, s: any) => void) => {
    const { connect } = socket(answer)
    await assert.rejects(collect(realtimeSpeech({ endpoint: 'https://api.example.test/v1', apiKey: 'k', model: 'm', voice: 'v', text: 't', connect })), (e: any) => e instanceof SpeechRefused)
  }
  await fails((m, s) => { if (m.type === 'response.create') s.emit({ type: 'error', error: { code: 'invalid_api_key', message: 'bad key' } }) })
  await fails((m, s) => { if (m.type === 'response.create') s.emit({ type: 'response.done', response: { status: 'failed', status_details: { error: { message: 'no' } } } }) })
  await fails((m, s) => { if (m.type === 'response.create') s.onclose?.({ code: 1006 }) })
  /* a rate limit is told apart, for the function's log */
  const { connect } = socket((m, s) => { if (m.type === 'response.create') s.emit({ type: 'error', error: { code: 'rate_limit_exceeded', message: 'slow down' } }) })
  await assert.rejects(collect(realtimeSpeech({ endpoint: 'https://api.example.test/v1', apiKey: 'k', model: 'm', voice: 'v', text: 't', connect })), (e: any) => e.status === 429)
})

test('the address: the service\'s endpoint as a websocket, with the model the site names', () => {
  assert.equal(realtimeUrl('https://api.openai.com/v1', 'a model'), 'wss://api.openai.com/v1/realtime?model=a%20model')
  assert.equal(realtimeUrl('http://localhost:9/v1/', 'm'), 'ws://localhost:9/v1/realtime?model=m')
})
