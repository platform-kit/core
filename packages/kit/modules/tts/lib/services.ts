/*
 * THE READ-ALOUD SERVICES (openspec: article-tts). One list: every service that can read a site's words, whether it
 * runs in the cloud (a speech API the site has a key for) or in the reader's browser (the kit's own engine, or an
 * engine the site registers). Each has a kind, its voices, and one switch for the whole site (`enabled`, on unless it
 * says false); `tts.default` names the one read first and turns nothing on. An article or a book turns any service on
 * or off for itself (tts.services), names its own first (tts.default) and its own voices for any service under that
 * service's key (tts.<service>: { voice, voices }, as tts.provider and tts.browser always were).
 *
 *   tts: {
 *     default: 'cloud',
 *     services: {
 *       cloud:      { kind: 'cloud', api: 'realtime', model: '…', voices: [...], defaultVoice: '…' },
 *       pocket:     { kind: 'browser', module: './tts/pocket.js', voices: [...] },
 *       supertonic: { enabled: false },          // the kit's own engine: on unless switched off
 *     },
 *   }
 *
 * The settings of before keep working: tts.provider is the cloud service `provider`, tts.engines the browser ones
 * (each on where it said enabled: true or was tts.browser.engine), tts.browser the kit's own engine's switch and the
 * site's voices for the engine it named. readServices reads both shapes into one; nothing else reads tts.provider,
 * tts.engines or tts.browser.
 *
 * A VOICE BELONGS TO ITS SERVICE. Two services may both have a voice called "anna", and a site does not choose the
 * names a provider gives its voices; so inside the kit a voice is its service and its name together (voiceKey), and
 * the reader sees only the voice's name and its service's credit.
 *
 * Pure: the build checks with it and the browser chooses with it.
 */
import { OWN_VOICES, OWN_ENTRIES, OWN_DEFAULT, voiceEntries, voiceFaults, voiceListFor, type VoiceEntry } from './voices.js'
import { OWN_ENGINE, OWN_INFO, enginesOf, cannotSpeak, speaksWith, type EngineInfo } from './engines.js'

export type ServiceKind = 'cloud' | 'browser'
/* how a cloud service is reached: `speech` is an OpenAI-shaped /audio/speech (text in, an audio file out), which most
   speech providers offer; `realtime` is OpenAI's Realtime API (a websocket session that streams raw audio) */
export type CloudApi = 'speech' | 'realtime'
export const CLOUD_APIS: CloudApi[] = ['speech', 'realtime']

/* a service as the browser knows it (#site tts.services) */
export type Service = {
  key: string, kind: ServiceKind, enabled: boolean, voices: VoiceEntry[], defaultVoice: string, credit?: string, label?: string,
  /* cloud */
  api?: CloudApi, model?: string, authenticatedOnly?: boolean,
  /* browser */
  clones?: boolean, own?: boolean,
  /* every voice the engine can speak, where the site offers fewer: an item may still name one of the others */
  speaks?: VoiceEntry[],
}
export type PublicTts = { services: Service[], default: string }
/* a cloud service as the speech function knows it: where it is, the key's variable and its own adapter, if any */
export type CloudServer = { key: string, api: CloudApi, model: string, endpoint: string, apiKeyEnv: string, voices: string[], defaultVoice: string, authenticatedOnly: boolean, enabled: boolean, adapter?: string }

/* an item's own read-aloud fields; every other key is a service's, holding its voices */
const ITEM_FIELDS = ['voice', 'voices', 'provider', 'browser', 'services', 'default']
const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const KEY = /^[a-z][a-z0-9-]*$/

/*
 * THE SITE'S SETTINGS, BOTH SHAPES, AS ONE. Answers the cloud services' raw settings, the browser engines' (as
 * enginesOf checks them), the kit's own engine's switch and voices, the voices the site offers of each engine where
 * that is narrower than the engine's own, the services in order, and the default.
 */
export type ReadServices = {
  clouds: Record<string, Record<string, any>>
  engines: Record<string, Record<string, any>>
  own: { enabled: boolean, voices?: unknown, defaultVoice?: string }
  offers: Record<string, { voices?: unknown, defaultVoice?: string }>
  order: string[]
  default: string
}
export function readServices(raw: unknown): ReadServices {
  const t = isObject(raw) ? raw : {}
  const clouds: ReadServices['clouds'] = {}, engines: ReadServices['engines'] = {}, offers: ReadServices['offers'] = {}
  let own: ReadServices['own'] = { enabled: true }
  const listed: string[] = []
  if (t.services != null) {
    if (!isObject(t.services)) throw new Error('tts.services: expected { <key>: { kind, voices, … } }')
    for (const [key, s] of Object.entries(t.services)) {
      const at = `tts.services.${key}`
      if (!KEY.test(key)) throw new Error(`${at}: a service's key is lowercase letters, digits and dashes`)
      if (ITEM_FIELDS.includes(key) && key !== 'provider') throw new Error(`${at}: ${key} is a name an item's read-aloud settings use for themselves; give the service another key`)
      if (!isObject(s)) throw new Error(`${at}: expected { kind, voices, … }`)
      if (s.enabled != null && typeof s.enabled !== 'boolean') throw new Error(`${at}.enabled: true or false (on for the whole site)`)
      if (key === OWN_ENGINE) {
        if (s.kind != null && s.kind !== 'browser') throw new Error(`${at}: the kit's own engine runs in the browser`)
        own = { enabled: s.enabled !== false, voices: s.voices, defaultVoice: s.defaultVoice }
      } else if (s.kind === 'cloud') clouds[key] = { ...s, enabled: s.enabled !== false }
      else if (s.kind === 'browser') { const { kind: _k, ...e } = s; engines[key] = { ...e, enabled: s.enabled !== false } }
      else throw new Error(`${at}.kind: cloud (a speech API) or browser (an engine in the reader's browser)`)
      listed.push(key)
    }
  }
  /* the settings of before */
  const p = t.provider
  if (isObject(p) && p.enabled === true && !clouds.provider) { clouds.provider = { ...p, kind: 'cloud', enabled: true }; listed.unshift('provider') }
  const b = isObject(t.browser) ? t.browser : {}
  const legacyEngine = b.engine ? String(b.engine) : ''
  if (isObject(t.engines)) {
    for (const [key, e] of Object.entries(t.engines)) {
      if (engines[key] || clouds[key]) continue
      engines[key] = isObject(e) ? { ...e, enabled: e.enabled === true || legacyEngine === key } : e as any
      listed.push(key)
    }
  }
  if (b.enabled != null && typeof b.enabled !== 'boolean') throw new Error('tts.browser.enabled: true or false (the kit engine, on for the whole site)')
  if (b.enabled === false && !(isObject(t.services) && t.services[OWN_ENGINE])) own = { ...own, enabled: false }
  if (legacyEngine && legacyEngine !== OWN_ENGINE && !engines[legacyEngine]) throw new Error(`tts.browser.engine: ${legacyEngine} is not one of tts.engines (${Object.keys(engines).join(', ') || 'none registered'}) or ${OWN_ENGINE}`)
  if (b.voices != null || b.defaultVoice != null) {
    if (!legacyEngine || legacyEngine === OWN_ENGINE) own = { ...own, ...(b.voices != null ? { voices: b.voices } : {}), ...(b.defaultVoice != null ? { defaultVoice: String(b.defaultVoice) } : {}) }
    else offers[legacyEngine] = { voices: b.voices, defaultVoice: b.defaultVoice != null ? String(b.defaultVoice) : undefined }
  }
  const clouded = listed.filter((k) => clouds[k])
  const engined = listed.filter((k) => engines[k])
  const def = t.default != null ? String(t.default) : clouds.provider ? 'provider' : legacyEngine || clouded[0] || engined[0] || OWN_ENGINE
  const known = [...clouded, ...engined, OWN_ENGINE]
  if (!known.includes(def)) throw new Error(`tts.default: ${def} is not one of the site's services (${known.join(', ')})`)
  /* the order the services are offered in: the default, the cloud ones, the engine the old settings named, the
     other engines, the kit's own */
  const order = [def, ...clouded, legacyEngine, ...engined, OWN_ENGINE].filter((k, i, a) => k && a.indexOf(k) === i && known.includes(k))
  return { clouds, engines, own, offers, order, default: def }
}

/* the site's services, checked, as the browser knows them */
export function publicTts(raw: unknown): PublicTts {
  const r = readServices(raw)
  const { engines } = enginesOf(r.engines)
  const out: Service[] = []
  for (const key of r.order) {
    if (r.clouds[key]) out.push(cloudOf(key, r.clouds[key]))
    else if (key === OWN_ENGINE) out.push(browserService(OWN_INFO, r.own.enabled, { voices: r.own.voices, defaultVoice: r.own.defaultVoice }, `tts.services.${OWN_ENGINE}.voices`))
    else out.push(browserService(engines[key], r.engines[key].enabled === true, r.offers[key], `tts.services.${key}.voices`))
  }
  return { services: out, default: r.default }
}
function cloudOf(key: string, s: Record<string, any>): Service {
  const at = key === 'provider' && s.kind === 'cloud' && !s.api ? 'tts.provider' : `tts.services.${key}`
  const faults = voiceFaults(s.voices, `${at}.voices`)
  if (faults.length) throw new Error(faults.join('\n'))
  const voices = voiceEntries(s.voices)
  const defaultVoice = String(s.defaultVoice || voices[0]?.id || '')
  if (!voices.length || !voices.some((v) => v.id === defaultVoice)) throw new Error(`${at}: a cloud service needs its voices, and a defaultVoice among them`)
  const api = (s.api == null ? 'speech' : String(s.api)) as CloudApi
  if (!CLOUD_APIS.includes(api)) throw new Error(`${at}.api: speech (an /audio/speech endpoint) or realtime (OpenAI's Realtime API)`)
  /* the model is the site's to name; a provider configured before this was a setting keeps the model it had */
  const model = s.model ? String(s.model) : key === 'provider' ? 'gpt-4o-mini-tts' : ''
  if (!model) throw new Error(`${at}.model: the model the service speaks with`)
  return {
    key, kind: 'cloud', enabled: s.enabled !== false, api, model, voices: s.credit ? voices.map((v) => (v.credit ? v : { ...v, credit: String(s.credit) })) : voices, defaultVoice,
    ...(s.credit ? { credit: String(s.credit) } : {}), ...(s.label ? { label: String(s.label) } : {}), authenticatedOnly: s.authenticatedOnly === true,
  }
}
function browserService(info: EngineInfo, enabled: boolean, offer: { voices?: unknown, defaultVoice?: string } | undefined, where: string): Service {
  const faults = offer?.voices != null ? [...voiceFaults(offer.voices, where), ...cannotSpeak(offer.voices, info, where)] : []
  if (faults.length) throw new Error(faults.join('\n'))
  const named = voiceEntries(offer?.voices)
  const listed = named.length ? named.map((e) => ({ ...(info.voices.find((v) => v.id === e.id) || {}), ...e })) : info.voices
  const voices = info.credit ? listed.map((e) => (e.credit ? e : { ...e, credit: info.credit })) : listed
  const ids = voices.map((e) => e.id)
  const defaultVoice = offer?.defaultVoice ? String(offer.defaultVoice) : ids.includes(info.defaultVoice) ? info.defaultVoice : ids[0] || ''
  if (ids.length && !ids.includes(defaultVoice)) throw new Error(`${where.replace(/\.voices$/, '')}.defaultVoice: expected one of its voices`)
  return {
    key: info.key, kind: 'browser', enabled, voices, defaultVoice, clones: info.clones, ...(named.length && !info.own ? { speaks: info.voices } : {}),
    ...(info.own ? { own: true } : {}), ...(info.credit ? { credit: info.credit } : {}), ...(info.label ? { label: info.label } : {}),
  }
}

/* the cloud services as the speech function knows them: every one the site has, on or off site-wide, since an item
   may turn one on for itself (the allow-list says which are on for each item) */
export function cloudServers(raw: unknown): Record<string, CloudServer> {
  const r = readServices(raw)
  const pub = publicTts(raw)
  const out: Record<string, CloudServer> = {}
  for (const s of pub.services) {
    if (s.kind !== 'cloud') continue
    const c = r.clouds[s.key]
    const at = s.key === 'provider' && !c.api ? 'tts.provider' : `tts.services.${s.key}`
    const endpoint = String(c.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '')
    const apiKeyEnv = String(c.apiKeyEnv || 'OPENAI_API_KEY')
    if (!/^https?:\/\//.test(endpoint)) throw new Error(`${at}.endpoint: expected an http or https URL`)
    if (!/^[A-Z][A-Z0-9_]*$/.test(apiKeyEnv)) throw new Error(`${at}.apiKeyEnv: expected an environment-variable name`)
    let adapter: string | undefined
    if (c.adapter != null && c.adapter !== '') {
      adapter = String(c.adapter).replace(/^\.\//, '')
      if (!/^[\w-]+(\/[\w.-]+)*\.ts$/.test(adapter) || adapter.includes('..')) throw new Error(`${at}.adapter: a .ts module in the site's functions folder, like _shared/my-speech.ts`)
    }
    out[s.key] = { key: s.key, api: s.api!, model: s.model!, endpoint, apiKeyEnv, voices: s.voices.map((v) => v.id), defaultVoice: s.defaultVoice, authenticatedOnly: !!s.authenticatedOnly, enabled: s.enabled, ...(adapter ? { adapter } : {}) }
  }
  return out
}

/* ---- an item ---- */

/* the services an item turns on or off for itself: { <key>: true | false } */
export function itemServicesOf(tts: unknown): Record<string, boolean> {
  const t = isObject(tts) ? tts.services : null
  if (!isObject(t)) return {}
  return Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean>
}
/*
 * THE SERVICES ON FOR AN ITEM, in the order they read: the item's own first (tts.default), else the site's default,
 * then the site's order. The engine an item names in the settings of before (tts.browser.engine) reads before the
 * site's engines and after its cloud services, as it always did. Each is on where the item says so, else where it is
 * one the item names, else by the site's switch. A service the site does not have is never on.
 */
export function servicesFor(tts: PublicTts | null | undefined, itemTts: unknown): Service[] {
  const all = tts?.services || []
  const byKey = new Map(all.map((s) => [s.key, s]))
  const own = itemServicesOf(itemTts)
  const t = isObject(itemTts) ? itemTts : {}
  const itemDefault = t.default && byKey.has(String(t.default)) ? String(t.default) : ''
  const legacyEngine = isObject(t.browser) && t.browser.engine && byKey.get(String(t.browser.engine))?.kind === 'browser' ? String(t.browser.engine) : ''
  let keys = [tts?.default || '', ...all.map((s) => s.key)].filter((k, i, a) => k && a.indexOf(k) === i && byKey.has(k))
  if (legacyEngine) {
    keys = keys.filter((k) => k !== legacyEngine)
    const at = keys.findIndex((k) => byKey.get(k)!.kind === 'browser')
    keys.splice(at < 0 ? keys.length : at, 0, legacyEngine)
  }
  if (itemDefault) keys = [itemDefault, ...keys.filter((k) => k !== itemDefault)]
  const named = [itemDefault, legacyEngine].filter(Boolean)
  return keys.map((k) => byKey.get(k)!).filter((s) => own[s.key] ?? (named.includes(s.key) || s.enabled))
}

/*
 * AN ITEM'S VOICES FOR ONE SERVICE: its own list for that service where it names one (the only voices then offered),
 * else the site's. Its own list is under the service's key (tts.<service>); the settings of before name the first
 * cloud service's under tts.provider (or an article's plain voice and voices), and a browser engine's under
 * tts.browser (for the engine it names, or any where it names none).
 */
export function itemVoicesFor(itemTts: unknown, service: Service, services: Service[] = []): { voice?: string, voices?: unknown[] } | null {
  if (!isObject(itemTts)) return null
  const t = itemTts
  if (service.key !== 'browser' && isObject(t[service.key])) return { voice: t[service.key].voice, voices: t[service.key].voices }
  if (service.kind === 'cloud') {
    /* the old provider list is the `provider` service's, or the first cloud one where the site has no `provider` */
    const firstCloud = services.find((s) => s.kind === 'cloud')?.key
    if (service.key !== 'provider' && !(firstCloud === service.key && !services.some((s) => s.key === 'provider'))) return null
    const p = isObject(t.provider) ? t.provider : null
    if (p) return { voice: p.voice, voices: p.voices }
    return t.voice || Array.isArray(t.voices) ? { voice: t.voice, voices: Array.isArray(t.voices) ? t.voices : undefined } : null
  }
  const b = isObject(t.browser) ? t.browser : null
  if (!b || (b.engine && String(b.engine) !== service.key)) return null
  return { voice: b.voice, voices: b.voices }
}
/* the voices one service offers for an item, each with its credit */
export function serviceChoice(service: Service, itemTts: unknown, services: Service[] = []) {
  const known = service.kind === 'cloud' ? undefined : service.own ? OWN_VOICES : speaksWith(infoOf(service))
  const choice = voiceListFor({ voices: service.voices.map((v) => v.id), defaultVoice: service.defaultVoice, entries: service.voices }, itemVoicesFor(itemTts, service, services), known)
  const entries = service.credit ? choice.entries.map((e) => (e.credit ? e : { ...e, credit: service.credit })) : choice.entries
  return { service: service.key, voices: choice.voices, defaultVoice: choice.defaultVoice, entries }
}

/* ---- a voice, inside the kit ---- */
const SEP = '|'
export const voiceKey = (service: string, voice: string) => service + SEP + voice
export function splitVoiceKey(key: string): { service: string, voice: string } {
  const at = String(key || '').indexOf(SEP)
  return at < 0 ? { service: '', voice: String(key || '') } : { service: key.slice(0, at), voice: key.slice(at + 1) }
}

/* ---- the build's checks of an item ---- */
export function itemServiceFaults(itemTts: unknown, tts: PublicTts, where: string): string[] {
  if (!isObject(itemTts)) return []
  const known = tts.services.map((s) => s.key)
  const out: string[] = []
  const raw = itemTts.services
  if (raw != null) {
    if (!isObject(raw)) return [`${where}: tts.services is { <service>: true | false }`]
    for (const [k, v] of Object.entries(raw)) {
      if (!known.includes(k)) out.push(`${where}: tts.services.${k} is not a service of this site (${known.join(', ')})`)
      else if (typeof v !== 'boolean') out.push(`${where}: tts.services.${k} is true or false`)
    }
  }
  if (itemTts.default != null && !known.includes(String(itemTts.default))) out.push(`${where}: tts.default ${itemTts.default} is not a service of this site (${known.join(', ')})`)
  for (const [k, list] of Object.entries(itemTts)) {
    if (ITEM_FIELDS.includes(k)) continue
    const s = tts.services.find((x) => x.key === k)
    if (!s) { out.push(`${where}: tts.${k} is not a service of this site (${known.join(', ')})`); continue }
    if (!isObject(list)) { out.push(`${where}: tts.${k} is { voice, voices }`); continue }
    out.push(...voiceFaults(list.voices, `${where}: tts.${k}.voices`))
    if (s.kind === 'browser') out.push(...cannotSpeak(list.voices, infoOf(s), `${where}: tts.${k}.voices`))
  }
  const b = isObject(itemTts.browser) ? itemTts.browser : null
  if (b) {
    const key = b.engine ? String(b.engine) : OWN_ENGINE
    const s = tts.services.find((x) => x.key === key && x.kind === 'browser')
    if (!s) out.push(`${where}: tts.browser.engine ${key} is not one of the site's engines or ${OWN_ENGINE}`)
    else out.push(...voiceFaults(b.voices, `${where}: tts.browser.voices`), ...cannotSpeak(b.voices, infoOf(s), `${where}: tts.browser.voices`))
  }
  return out
}
/* what an engine can speak, from its published service: the kit's own its ten voices */
function infoOf(s: Service): EngineInfo {
  return s.own ? OWN_INFO : { key: s.key, clones: !!s.clones, voices: s.speaks || s.voices, defaultVoice: s.defaultVoice }
}
export { OWN_ENGINE, OWN_DEFAULT, OWN_ENTRIES }

/*
 * THE ENGINES THE SITE'S CONTENT USES, for the warm-up: the first engine each item read aloud is read in (each book —
 * any book can be read aloud — and each article with read-aloud on). Another engine on for an item comes down when a
 * reader chooses one of its voices. Written by the content build (.velite/tts-engines.json) and read by the browser's
 * warm-up, which fetches only these engines' files.
 */
export function enginesUsed(content: { books?: any[], articles?: any[] }, tts: PublicTts): string[] {
  const used = new Set<string>()
  const firstEngine = (itemTts: unknown) => servicesFor(tts, itemTts).find((s) => s.kind === 'browser')?.key || OWN_ENGINE
  for (const b of content.books || []) if (b) used.add(firstEngine(b.tts))
  for (const a of content.articles || []) if (a && a.tts) used.add(firstEngine(a.tts))
  return [...used].sort()
}
/* every voice clip the site can be read in: each engine's voices, the voices the site offers, and its content's own */
export function voiceClips(raw: unknown, content: { books?: any[], articles?: any[] } = {}): string[] {
  const out = new Set<string>()
  const add = (list: unknown) => { for (const e of voiceEntries(list)) if (e.sample) out.add(e.sample) }
  const r = readServices(raw)
  add(r.own.voices)
  for (const e of Object.values(r.engines)) add(e?.voices)
  for (const o of Object.values(r.offers)) add(o.voices)
  for (const items of [content.books || [], content.articles || []]) {
    for (const item of items) {
      const t = item?.tts
      if (!isObject(t)) continue
      for (const [k, v] of Object.entries(t)) if (isObject(v) && k !== 'services') add(v.voices)
    }
  }
  return [...out].sort()
}
