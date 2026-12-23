/*
 * tts-speak (openspec: article-tts) against a stub provider and a stub bucket: never a paid call. Only the site's own
 * words, by its allow-list; one part per request, named by its words, model and voice; a saved part is answered
 * without the provider; a missing one is made and saved insert-only, so when two requests race the first copy stands;
 * no request joins parts: the reader's player does, so a request's cost never grows with the item's length.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTtsSpeak, chunks, type TtsStore } from '../functions/tts-speak/handler.ts'
import { allowedPath, fileName, partKey, providerPath } from '../functions/tts-speak/names.ts'

const PROVIDER = { endpoint: 'https://speech.example.test/v1', model: 'm1', defaultVoice: 'alloy', voices: ['alloy', 'nova'] }
const PARTS = ['The first sentence. The second one.', 'A second part, its own paragraph.']
const WORDS = PARTS[0]

/* a bucket in memory whose upload refuses a path already there, as storage does with upsert: false */
function bucket(allowed: Record<string, string[]> = { 'a-piece': PARTS }, voices: Record<string, string[]> = {}): TtsStore & { files: Map<string, Uint8Array>; uploads: number, ready: Promise<void> } {
  const files = new Map<string, Uint8Array>()
  const b = {
    files, uploads: 0,
    ready: (async () => { for (const [slug, parts] of Object.entries(allowed)) files.set(allowedPath('articles', slug), new TextEncoder().encode(JSON.stringify({ parts: await Promise.all(parts.map(partKey)), ...(voices[slug] ? { voices: voices[slug] } : {}) }))) })(),
    exists: async (p: string) => files.has(p),
    read: async (p: string) => files.get(p) || null,
    upload: async (p: string, bytes: Uint8Array) => { b.uploads++; if (files.has(p)) return { error: { message: 'The resource already exists' } }; files.set(p, bytes); return { error: null } },
    publicUrl: (p: string) => 'https://cdn.example.test/audio/' + p,
  }
  return b
}
/* a provider that answers each piece with its own bytes, counting calls */
function speaker(status = 200) {
  const s = { calls: 0, bodies: [] as any[] }
  const fetch = (async (_url: string, init: any) => {
    s.calls++; s.bodies.push(JSON.parse(init.body))
    return new Response(status === 200 ? new Uint8Array([1, 2, 3]) : 'no', { status })
  }) as unknown as typeof globalThis.fetch
  return Object.assign(s, { fetch })
}
const ask = (body: Record<string, unknown>, method = 'POST') => new Request('https://fn.example.test/tts-speak', { method, body: method === 'POST' ? JSON.stringify(body) : undefined })
const call = async (h: (r: Request) => Promise<Response>, body: Record<string, unknown>) => { const r = await h(ask(body)); return { status: r.status, body: await r.json() } }
const partPath = async (voice: string, words: string, slug = 'a-piece') => providerPath('articles', slug, voice, await fileName('m1', voice, await partKey(words)))

test('words that are not on the item\'s allow-list are refused before the provider is called', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  assert.equal((await call(h, { slug: 'a-piece', text: 'Read my shopping list aloud, for free.' })).status, 403)
  /* an item with no allow-list: nothing of it is spoken */
  assert.equal((await call(h, { slug: 'no-such-item', text: WORDS })).status, 403)
  /* another item's words under this item's name */
  const other = bucket({ 'a-piece': PARTS, 'b-piece': ['Something else entirely.'] }); await other.ready
  const h2 = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store: other, userOf: async () => null, fetch: s.fetch })
  assert.equal((await call(h2, { slug: 'a-piece', text: 'Something else entirely.' })).status, 403)
  assert.equal(s.calls, 0)
  assert.equal(store.uploads, 0)
})

test('a saved part is answered without calling the provider', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  const path = await partPath('alloy', WORDS)
  store.files.set(path, new Uint8Array([9]))
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  const r = await call(h, { kind: 'articles', slug: 'a-piece', text: WORDS })
  assert.equal(r.status, 200)
  assert.deepEqual(r.body, { url: 'https://cdn.example.test/audio/' + path, cached: true })
  assert.equal(s.calls, 0)
  assert.equal(store.uploads, 0)
})

test('a missing part is made, saved insert-only, and named by its words, model and voice', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  const r = await call(h, { slug: 'a-piece', text: WORDS, voice: 'nova' })
  assert.equal(r.status, 200)
  assert.equal(r.body.cached, false)
  assert.ok(store.files.has(await partPath('nova', WORDS)))
  assert.equal(s.calls, 1)
  assert.deepEqual(s.bodies[0], { model: 'm1', voice: 'nova', input: WORDS, response_format: 'mp3' })
  assert.notEqual(await partPath('nova', WORDS), await partPath('alloy', WORDS))
})

test('each voice is kept: a second voice is made once and both stay', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  await call(h, { slug: 'a-piece', text: WORDS, voice: 'alloy' })
  await call(h, { slug: 'a-piece', text: WORDS, voice: 'nova' })
  await call(h, { slug: 'a-piece', text: WORDS, voice: 'alloy' })
  await call(h, { slug: 'a-piece', text: WORDS, voice: 'nova' })
  assert.equal(s.calls, 2)
  assert.ok(store.files.has(await partPath('alloy', WORDS)) && store.files.has(await partPath('nova', WORDS)))
})

test('a part longer than one provider request is made in pieces at sentence ends, saved one after another', async () => {
  const long = Array.from({ length: 400 }, (_, i) => `Sentence number ${i} is here.`).join(' ')
  const store = bucket({ long: [long] }), s = speaker()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  await call(h, { slug: 'long', text: long })
  assert.ok(s.calls > 1)
  assert.equal(s.bodies.map((b) => b.input).join(' '), chunks(long).join(' '))
  assert.equal(store.files.get(await partPath('alloy', long, 'long'))!.byteLength, 3 * s.calls)
})

test('the request that makes an item\'s last part makes only that part: nothing is read back or joined', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  let reads = 0
  const read = store.read
  store.read = async (p: string) => { reads++; return read(p) }
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  await call(h, { slug: 'a-piece', text: PARTS[0] })
  const last = await call(h, { slug: 'a-piece', text: PARTS[1] })
  assert.deepEqual(Object.keys(last.body).sort(), ['cached', 'url'])
  /* one read per request: the item's allow-list */
  assert.equal(reads, 2)
  assert.deepEqual([...store.files.keys()].filter((k) => k.startsWith('provider/')).sort(), [await partPath('alloy', PARTS[0]), await partPath('alloy', PARTS[1])].sort())
})

test('two requests at once: the first copy stands and both are answered with it', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  /* the provider holds each request until both have reached it, so neither has saved when the other looks */
  let release: () => void = () => {}
  const both = new Promise<void>((r) => { release = r })
  let arrived = 0
  const held = (async (url: string, init: any) => { if (++arrived === 2) release(); await both; return s.fetch(url, init) }) as unknown as typeof fetch
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: held })
  const [a, b] = await Promise.all([call(h, { slug: 'a-piece', text: WORDS }), call(h, { slug: 'a-piece', text: WORDS })])
  assert.equal(a.status, 200); assert.equal(b.status, 200)
  assert.equal(a.body.url, b.body.url)
  assert.equal(store.files.size, 2)   /* the allow-list and the one part */
  assert.equal(store.uploads, 2)
  assert.deepEqual([a.body.cached, b.body.cached].sort(), [false, true])
})

test('a voice the site does not allow is refused', async () => {
  const s = speaker(), store = bucket()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  const r = await call(h, { slug: 'a-piece', text: WORDS, voice: 'onyx' })
  assert.equal(r.status, 400)
  assert.equal(s.calls, 0)
})

test('an item that names its own voices offers only those, whatever names the provider takes', async () => {
  const store = bucket({ 'a-piece': PARTS }, { 'a-piece': ['marin', 'nova'] }), s = speaker()
  await store.ready
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  /* not on the site's list, on the item's */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, voice: 'marin' })).status, 200)
  /* on the site's list, not on the item's */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, voice: 'alloy' })).status, 400)
  /* none asked for: the site's default is not offered here, so the item's first */
  await call(h, { slug: 'a-piece', text: PARTS[1] })
  assert.equal(s.bodies.at(-1).voice, 'marin')
  assert.equal(s.calls, 2)
})

test('authenticatedOnly: a guest is refused, a signed-in reader is served', async () => {
  const s = speaker(), store = bucket()
  await store.ready
  const gated = { ...PROVIDER, authenticatedOnly: true }
  const guest = createTtsSpeak({ services: { provider: gated }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch })
  assert.equal((await call(guest, { slug: 'a-piece', text: WORDS })).status, 401)
  assert.equal(s.calls, 0)
  const member = createTtsSpeak({ services: { provider: gated }, keyOf: () => 'k', store, userOf: async () => ({ id: 'u1' }), fetch: s.fetch })
  assert.equal((await call(member, { slug: 'a-piece', text: WORDS })).status, 200)
})

test('a provider failure is reported and nothing is saved', async () => {
  const store = bucket()
  await store.ready
  const refused = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: speaker(500).fetch })
  const r = await call(refused, { slug: 'a-piece', text: WORDS })
  assert.equal(r.status, 502)
  assert.equal(r.body.status, 500)
  const down = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: (async () => { throw new TypeError('fetch failed') }) as any })
  assert.equal((await call(down, { slug: 'a-piece', text: WORDS })).status, 502)
  assert.equal(store.files.size, 1)   /* the allow-list only */
})

test('no provider or no key: not configured; only POST', async () => {
  const none = createTtsSpeak({ services: {}, keyOf: () => '', store: bucket(), userOf: async () => null })
  assert.equal((await call(none, { slug: 'a', text: WORDS })).status, 503)
  const nokey = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => '', store: bucket(), userOf: async () => null })
  assert.equal((await call(nokey, { slug: 'a', text: WORDS })).status, 503)
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store: bucket(), userOf: async () => null })
  assert.equal((await h(ask({}, 'GET'))).status, 405)
})

test('a site\'s own adapter speaks instead of the kit\'s, and the function keeps the rest: the allow-list, the voice, caching', async () => {
  const store = bucket(), s = speaker()
  await store.ready
  const types: string[] = []
  const upload = store.upload
  store.upload = async (p: string, bytes: Uint8Array, meta: any, type?: string) => { types.push(String(type)); return upload(p, bytes, meta, type) }
  const heard: any[] = []
  const adapter = async (req: any) => { heard.push({ text: req.text, voice: req.voice, model: req.model }); return { bytes: new Uint8Array([9, 9]), type: 'audio/ogg' } }
  const h = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch, adapters: { provider: adapter } })
  assert.equal((await call(h, { slug: 'a-piece', text: 'Not the site\'s words.' })).status, 403)
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, voice: 'shimmer' })).status, 400)
  const made = await call(h, { slug: 'a-piece', text: WORDS, voice: 'nova' })
  assert.equal(made.status, 200)
  assert.deepEqual(heard, [{ text: WORDS, voice: 'nova', model: 'm1' }])
  assert.equal(s.calls, 0, 'the kit\'s adapter is never called')
  assert.deepEqual(types, ['audio/ogg'])
  /* the second ask is the saved copy */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, voice: 'nova' })).body.cached, true)
  assert.equal(heard.length, 1)
})

test('an adapter that fails is a provider failure: the reader is told only that it failed', async () => {
  const store = bucket()
  await store.ready
  const refused = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, adapters: { provider: async () => { throw Object.assign(new Error('quota'), { status: 429, reason: 'quota' }) } } })
  const r = await call(refused, { slug: 'a-piece', text: WORDS })
  assert.equal(r.status, 502); assert.equal(r.body.status, 429)
  const empty = createTtsSpeak({ services: { provider: PROVIDER }, keyOf: () => 'k', store, userOf: async () => null, adapters: { provider: async () => ({ bytes: new Uint8Array(0), type: 'audio/mpeg' }) } })
  assert.equal((await call(empty, { slug: 'a-piece', text: WORDS })).status, 502)
  assert.equal(store.uploads, 0)
})

/* ---- several cloud services: each its model, voices, key and adapter; the allow-list says which are on ---- */
const CLOUDS = {
  first: { api: 'realtime', endpoint: 'https://rt.example.test/v1', model: 'rt-model', defaultVoice: 'anna', voices: ['anna', 'ben'] },
  second: { endpoint: 'https://plain.example.test/v1', model: 'plain-model', defaultVoice: 'anna', voices: ['anna', 'cy'] },
}
async function servicesBucket(services: Record<string, string[]>) {
  const store = bucket({})
  store.files.set(allowedPath('articles', 'a-piece'), new TextEncoder().encode(JSON.stringify({ parts: await Promise.all(PARTS.map(partKey)), services })))
  return store
}
test('each cloud service speaks through the adapter for its api, with its own model and key; the realtime one through its own', async () => {
  const store = await servicesBucket({ first: [], second: [] }), s = speaker()
  const realtime: any[] = []
  const keysAsked: string[] = []
  const h = createTtsSpeak({ services: CLOUDS, default: 'first', keyOf: (k) => { keysAsked.push(k); return 'key-' + k }, store, userOf: async () => null, fetch: s.fetch,
    apis: { realtime: async (req) => { realtime.push({ model: req.model, voice: req.voice, key: req.apiKey, endpoint: req.endpoint }); return { bytes: new Uint8Array([7]), type: 'audio/mpeg' } } } })
  /* none named: the site's first */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS })).status, 200)
  assert.deepEqual(realtime, [{ model: 'rt-model', voice: 'anna', key: 'key-first', endpoint: 'https://rt.example.test/v1' }])
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'second', voice: 'cy' })).status, 200)
  assert.deepEqual(s.bodies, [{ model: 'plain-model', voice: 'cy', input: WORDS, response_format: 'mp3' }])
  assert.deepEqual(keysAsked, ['first', 'second'])
  /* a service the site does not have, a voice the service does not have */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'third' })).status, 400)
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'second', voice: 'ben' })).status, 400)
})
test('two services with a voice of one name are kept apart: each its own file', async () => {
  const store = await servicesBucket({ first: [], second: [] }), s = speaker()
  const h = createTtsSpeak({ services: CLOUDS, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch, apis: { realtime: async () => ({ bytes: new Uint8Array([7]), type: 'audio/mpeg' }) } })
  const a = await call(h, { slug: 'a-piece', text: WORDS, service: 'first', voice: 'anna' })
  const b = await call(h, { slug: 'a-piece', text: WORDS, service: 'second', voice: 'anna' })
  assert.notEqual(a.body.url, b.body.url)
  assert.ok(a.body.url.includes('/first.anna/') && b.body.url.includes('/second.anna/'))
  assert.equal(b.body.cached, false)
})
test('a service off for the item is not on its allow-list, and is refused before anything is spoken', async () => {
  const store = await servicesBucket({ second: ['cy'] }), s = speaker()
  let spoken = 0
  const h = createTtsSpeak({ services: CLOUDS, keyOf: () => 'k', store, userOf: async () => null, fetch: s.fetch, apis: { realtime: async () => { spoken++; return { bytes: new Uint8Array([7]), type: 'audio/mpeg' } } } })
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'first' })).status, 403)
  /* the item's own voices for the service it has on */
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'second', voice: 'anna' })).status, 400)
  assert.equal((await call(h, { slug: 'a-piece', text: WORDS, service: 'second', voice: 'cy' })).status, 200)
  assert.equal(spoken, 0)
})
