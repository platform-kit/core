/*
 * tts-speak's logic (openspec: article-tts), apart from Deno so a test can drive it with a stub provider and a stub
 * bucket. index.ts wires it to the real storage, the signed-in user and the provider key.
 *
 * ONLY THE SITE'S OWN WORDS. A request carries one part of an item's text (the parts are lib/chunks.ts's
 * recordingParts, cut the same way here, in the browser and in the build). The build writes each item's allow-list —
 * its parts' keys, in order (names.ts) — and a part whose key is not on its item's list is refused before the provider
 * is called; so is a voice the item does not offer (its own provider voices, carried on its list, else the site's).
 * So the function speaks nothing but what the site published, and since every part is made once per voice
 * and then served from the bucket, what the provider can be made to spend is the site's own text times its voices.
 *
 * ONE PART PER REQUEST, so a long text starts as soon as its first part is made and no request runs long. A saved part
 * is answered without calling the provider; a missing one is made and saved insert-only, so when two readers ask at
 * once the first copy stands. Nothing here joins parts: the reader's player joins them (lib/join.ts, mediabunny), so a
 * request's cost never grows with the length of the item.
 *
 * EVERY CLOUD SERVICE THE SITE HAS. A request names its service (else the site's first cloud one); each has its own
 * model, voices, key and adapter. The adapter is the service's own where the site names one, else the kit's for its api
 * (openai.ts): `speech` for an /audio/speech endpoint, `realtime` for OpenAI's Realtime API. A service off for the item
 * is not on its allow-list, and is refused before anything is spoken.
 */
import { allowedPath, fileName, partKey, providerPath, safeName, voiceFolder } from './names.ts'
import { openaiSpeech, SpeechRefused, chunks, type SpeechAdapter } from './openai.ts'
export { chunks }

export type TtsService = { api?: string, endpoint: string, model: string, defaultVoice: string, voices: string[], authenticatedOnly?: boolean }
export type TtsStore = {
  exists: (path: string) => Promise<boolean>
  read: (path: string) => Promise<Uint8Array | null>
  upload: (path: string, bytes: Uint8Array, meta: Record<string, string>, type?: string) => Promise<{ error?: { message: string } | null }>
  publicUrl: (path: string) => string
}
export type TtsSpeakDeps = {
  /* every cloud service, by key, and the one read first */
  services: Record<string, TtsService>
  default?: string
  /* a service's key, from its own environment variable */
  keyOf: (service: string) => string
  store: TtsStore
  userOf: (req: Request) => Promise<unknown>
  fetch?: typeof fetch
  headers?: Record<string, string>
  /* the kit's adapter for each api; a service's own by its key */
  apis?: Record<string, SpeechAdapter>
  adapters?: Record<string, SpeechAdapter | null | undefined>
}

/* an item's allow-list — its parts' keys, and for each cloud service on for it its own voices (none: the site's) — or
   null when the build wrote none. A list from before services were named carries one list of voices, the provider's */
type Allowed = { parts: string[], services: Record<string, string[]> | null, voices: string[] }
async function allowedOf(store: TtsStore, kind: string, slug: string): Promise<Allowed | null> {
  const bytes = await store.read(allowedPath(kind, slug)).catch(() => null)
  if (!bytes) return null
  try {
    const list = JSON.parse(new TextDecoder().decode(bytes))
    if (!Array.isArray(list?.parts)) return null
    const services = list.services && typeof list.services === 'object' && !Array.isArray(list.services)
      ? Object.fromEntries(Object.entries(list.services).map(([k, v]) => [k, Array.isArray(v) ? v.map(String).filter(Boolean) : []]))
      : null
    return { parts: list.parts.map(String), services, voices: Array.isArray(list.voices) ? list.voices.map(String).filter(Boolean) : [] }
  } catch { return null }
}

export function createTtsSpeak(deps: TtsSpeakDeps) {
  const doFetch = deps.fetch ?? fetch
  const apis: Record<string, SpeechAdapter> = { speech: openaiSpeech, ...(deps.apis || {}) }
  const keys = Object.keys(deps.services || {})
  const firstCloud = deps.default && deps.services[deps.default] ? deps.default : keys[0] || ''
  /* the cloud service an old allow-list (one list of voices) speaks for: the one called provider, else the first */
  const legacy = deps.services?.provider ? 'provider' : firstCloud
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...(deps.headers || {}), 'content-type': 'application/json' } })

  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json({ error: 'POST' }, 405)
    if (!keys.length) return json({ error: 'tts provider is not configured' }, 503)

    let body: Record<string, unknown>
    try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }
    const service = safeName(body.service) || firstCloud
    const p = deps.services[service]
    const apiKey = p ? deps.keyOf(service) : ''
    if (!p) return json({ error: 'not a speech service of this site' }, 400)
    if (!apiKey) return json({ error: 'tts provider is not configured' }, 503)
    if (p.authenticatedOnly && !(await deps.userOf(req))) return json({ error: 'sign in' }, 401)
    const text = String(body.text || '').trim()
    const kind = safeName(body.kind) || 'articles'
    const slug = safeName(body.slug)
    if (!text || !slug) return json({ error: 'invalid speech request' }, 400)

    /* the site's own words only: this part must be on the item's allow-list, and the service on for the item */
    const list = await allowedOf(deps.store, kind, slug)
    const key = await partKey(text)
    if (!list || !list.parts.includes(key)) return json({ error: 'not this site\'s words' }, 403)
    const own = list.services ? list.services[service] : service === legacy ? list.voices : undefined
    if (!own) return json({ error: 'this service is off for this item' }, 403)

    /* in a voice this item offers: its own list where it names one, the only list then; else the service's */
    const voices = own.length ? own : p.voices
    const voice = String(body.voice || (voices.includes(p.defaultVoice) ? p.defaultVoice : voices[0]))
    if (!voices.includes(voice)) return json({ error: 'voice is not allowed' }, 400)

    const path = providerPath(kind, slug, voiceFolder(service, voice), await fileName(p.model, voice, key))
    const finish = (cached: boolean) => json({ url: deps.store.publicUrl(path), cached })
    if (await deps.store.exists(path)) return finish(true)

    const speak = deps.adapters?.[service] || apis[p.api || 'speech']
    if (!speak) return json({ error: 'no adapter for this service' }, 503)
    let audio
    try {
      audio = await speak({ text, voice, model: p.model, endpoint: p.endpoint, apiKey, fetch: doFetch, api: p.api || 'speech' })
    } catch (e) {
      /* the provider's own reason (quota, rate limit, a bad voice) goes to the function's log for the site's owner; the
         reader's player is told only that the provider failed, and the next service reads instead */
      if (e instanceof SpeechRefused || (e as any)?.status) {
        console.error('tts provider refused', service, (e as any).status, (e as any).reason || (e as Error).message)
        return json({ error: 'tts provider refused', status: (e as any).status }, 502)
      }
      console.error('tts provider unreachable', service, e)
      return json({ error: 'tts provider unreachable' }, 502)
    }
    if (!audio || !(audio.bytes instanceof Uint8Array) || !audio.bytes.byteLength) return json({ error: 'tts provider answered no audio' }, 502)
    const { error } = await deps.store.upload(path, audio.bytes, { model: p.model, voice, service, made: 'provider' }, audio.type || 'audio/mpeg')
    /* another request saved it first: that copy stands */
    if (error && !/already exists|duplicate/i.test(error.message)) return json({ error: 'audio cache write failed' }, 500)
    return finish(!!error)
  }
}
