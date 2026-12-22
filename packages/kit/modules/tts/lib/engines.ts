/*
 * IN-BROWSER SPEECH ENGINES (openspec: article-tts). The kit's own engine (Supertonic, the books' voice) is one; a site
 * registers its own in platformkit.config.js under tts.engines — a key, the module that implements it, and what the
 * player needs before the module is ever loaded: its voices and default, a credit, whether it clones a voice from a
 * clip, and any files it needs served from the site's own origin. Which engine reads an item is the item's
 * (tts.browser.engine), else the site's (tts.browser.engine), else the kit's own.
 *
 * Pure: the build validates with it and the browser chooses with it.
 *
 * WHAT A SITE'S ENGINE MODULE IS. Its default export (or `createEngine`) is called once, in the browser, with the
 * engine's context, and returns a SpeechEngine. The engine only turns words into samples; everything around it is the
 * kit's: the parts and the timeline, the queue and seeking, encoding each part to MP3 (off the page), naming each
 * recording by engine, voice and words, the browser cache, the audio bucket, and the join. It may do its work where it
 * likes (a worker of its own is best: the page must not stall), and it is told to stop through the signal.
 *
 * AN ENGINE'S MODEL FILES (tts.engines.<key>.models: the origin's address and the file names). The deploy copies each
 * file once into the site's `models` bucket, in a folder named for the engine and the origin's address, so a new
 * revision is a new folder (build/engine-models.mts); the dev server does the same to the local stack only. The engine
 * is handed both places, the origin first and the site's copy only when the origin does not answer, as the kit's own
 * engine's weights are fetched (lib/weights.ts), so the site's bandwidth is spent only when the origin is down.
 *
 * THE WARM-UP. While a reader moves about the site, the files of every engine the site's content uses are fetched
 * into the browser's cache before anyone presses play (lib/support.ts warmSpeech): the kit's own through lib/weights.ts,
 * a site's through its prefetch(), which fetches and caches and builds nothing.
 */
import { OWN_VOICES, OWN_DEFAULT, OWN_ENTRIES, voiceEntries, voiceFaults, voiceListFor, type VoiceEntry } from './voices.js'

export const OWN_ENGINE = 'supertonic'

export interface EngineContext {
  /* the engine's key in tts.engines */
  key: string
  /* where the files it listed in tts.engines.<key>.files are served from, with a trailing slash */
  files: string
  /* its model files (tts.engines.<key>.models): their names, and the places to fetch them from, in order (each with a
     trailing slash): the origin, then the site's copy where the site has a backend. Absent where none are listed */
  models?: { files: string[], sources: string[] }
}
export interface SpeechEngine {
  /* false where this browser cannot run it: the kit's own engine reads instead, where that can */
  supported?(): boolean
  /* fetch and build what it needs, reporting bytes as they arrive; called once, before anything is spoken */
  load(onProgress?: (p: { done: number, total: number }) => void): Promise<void>
  /* fetch what load() will need into the browser's cache, building nothing: the warm-up, while the reader browses.
     Report bytes, as load() does: a reader who presses play meanwhile is shown them. `signal` aborts when another voice
     is needed first: pass it to fetch, and keep only whole files */
  prefetch?(onProgress?: (p: { done: number, total: number }) => void, signal?: AbortSignal): Promise<void>
  /* the rate of the samples speak() hands over (known once loaded) */
  readonly sampleRate: number
  /* make a voice ready: one of its own by id, or a clone from the clip's samples (mono, at clip.rate). Called once per
     voice (per clip, for a clone) before it is first spoken in; what it returns is handed back to speak() */
  voice(entry: VoiceEntry, clip?: { pcm: Float32Array, rate: number }): Promise<unknown>
  /* speak the words in a prepared voice, handing over mono samples as they are made (each a new array the engine no
     longer touches), and resolve when done or stopped. `progress` reports pieces where the engine knows them. */
  speak(text: string, voice: unknown, opts: { onPcm(pcm: Float32Array): void, progress?(piece: number, pieces: number): void, signal: AbortSignal }): Promise<void>
  /* free everything: the reader left */
  dispose?(): void
}
export type EngineFactory = (ctx: EngineContext) => SpeechEngine | Promise<SpeechEngine>

/* what the browser knows of an engine before loading it (#site tts.engines.<key>) */
export type EngineInfo = { key: string, label?: string, credit?: string, clones: boolean, voices: VoiceEntry[], defaultVoice: string, own?: boolean, enabled?: boolean }
export const OWN_INFO: EngineInfo = { key: OWN_ENGINE, clones: false, voices: OWN_ENTRIES, defaultVoice: OWN_DEFAULT, own: true }

/* which voices an engine can speak: its own list, and — where it clones — any voice with a clip */
export const speaksWith = (info: EngineInfo) => (e: VoiceEntry) => info.voices.some((v) => v.id === e.id) || (info.clones && !!e.sample)

/* the site's tts settings, as published (#site tts), reduced to what the browser chooses from */
type PublicTts = { provider?: unknown, browser?: { engine?: string, voices?: string[], defaultVoice?: string, entries?: VoiceEntry[], enabled?: boolean }, engines?: Record<string, EngineInfo> } | null | undefined

/*
 * THE SERVICES ON FOR AN ITEM (openspec: article-tts, services on for the site or for one item). Each service has a
 * switch for the whole site: the provider is on where the site has one; a site engine where it says enabled: true or is
 * the site's default (tts.browser.engine); the kit's own unless tts.browser.enabled is false. An item turns any of them
 * on or off for itself under tts.services ({ provider: false, <engine>: true }); an engine it names under
 * tts.browser.engine is on for it and its first. In order: the item's named engine, the site's default, the site's
 * other engines as it lists them, the kit's own last.
 */
export type ItemServices = { provider: boolean, engines: string[] }
export function itemServicesOf(tts: unknown): Record<string, boolean> {
  const t = tts && typeof tts === 'object' ? (tts as Record<string, any>).services : null
  if (!t || typeof t !== 'object' || Array.isArray(t)) return {}
  return Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean>
}
export function servicesFor(tts: PublicTts, itemTts: unknown): ItemServices {
  const engines = tts?.engines || {}
  const own = itemServicesOf(itemTts)
  const named = itemVoicesEngine(itemTts)
  const siteDefault = tts?.browser?.engine || OWN_ENGINE
  const siteOn = (k: string) => (k === OWN_ENGINE ? tts?.browser?.enabled !== false : !!engines[k]?.enabled || siteDefault === k)
  const order = [named, siteDefault, ...Object.keys(engines), OWN_ENGINE].filter((k, i, a) => k && a.indexOf(k) === i && (k === OWN_ENGINE || engines[k]))
  const on = order.filter((k) => (k === named ? own[k] !== false : own[k] ?? siteOn(k)))
  return { provider: !!tts?.provider && own.provider !== false, engines: on }
}
const itemVoicesEngine = (tts: unknown) => {
  const b = tts && typeof tts === 'object' ? (tts as Record<string, any>).browser : null
  return b && typeof b === 'object' && b.engine ? String(b.engine) : ''
}

/*
 * THE IN-BROWSER VOICE FOR AN ITEM: which engine, and its voices. The item's engine where it names a registered one,
 * else the site's, else the kit's own; `down` names engines this browser could not run, which give way to the kit's.
 * The voices: the item's own list where it names one; else the site's list where the engine is the site's default one;
 * else the engine's own. Every entry carries the engine's credit unless it names its own.
 */
export type BrowserChoice = { engine: string, voices: string[], defaultVoice: string, entries: VoiceEntry[], info: EngineInfo }
export function browserChoiceFor(tts: PublicTts, item: { engine?: string, voice?: string, voices?: unknown[] } | null, down: Record<string, boolean> = {}): BrowserChoice {
  const engines = tts?.engines || {}
  const named = item?.engine || tts?.browser?.engine || OWN_ENGINE
  const key = named !== OWN_ENGINE && engines[named] && !down[named] ? named : OWN_ENGINE
  const info = key === OWN_ENGINE ? OWN_INFO : engines[key]
  const siteDefaultEngine = (tts?.browser?.engine || OWN_ENGINE) === key
  const base = siteDefaultEngine && tts?.browser?.entries?.length
    ? { voices: tts.browser.entries.map((e) => e.id), defaultVoice: tts.browser.defaultVoice || info.defaultVoice, entries: tts.browser.entries }
    : { voices: info.voices.map((e) => e.id), defaultVoice: info.defaultVoice, entries: info.voices }
  /* an item that names another engine than the one that reads it (it could not run here) keeps its voices to itself */
  const mine = item && (!item.engine || item.engine === key) ? item : null
  const choice = voiceListFor(base, mine, key === OWN_ENGINE ? OWN_VOICES : speaksWith(info))
  /* an engine left with no voice to speak in (one that only clones, for an item that gives it no clip) is no choice */
  if (!choice.voices.length && key !== OWN_ENGINE) return browserChoiceFor(tts, item, { ...down, [key]: true })
  const entries = choice.entries.map((e) => (info.credit && !e.credit ? { ...e, credit: info.credit } : e))
  return { engine: key, voices: choice.voices, defaultVoice: choice.defaultVoice, entries, info }
}

/*
 * THE BUILD'S CHECKS. The site's engines, and its browser settings: each engine a key of letters, digits and dashes, a
 * module, its voices well formed with the default on the list; the browser's engine registered; a voice an engine
 * cannot speak refused with the voice named (a clip for an engine that does not clone, a name the kit's engine does not
 * have). Answers the published settings (no module paths, no files).
 */
/* an engine's model files, as the build and the browser use them: the origin's address, the names, and the folder of
   the site's copy (engines/<key>/<a hash of the address>, so a new address is a new folder) */
export type EngineModels = { base: string, files: string[], folder: string }
export type EngineServer = { module: string, files: string[], models?: EngineModels }
/* FNV-1a, 64-bit, as hex: the same in node and the browser, and stable */
function hash64(text: string) {
  let h = 0xcbf29ce484222325n
  for (const b of new TextEncoder().encode(text)) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn }
  return h.toString(16).padStart(16, '0')
}
export const modelsFolder = (key: string, base: string) => `engines/${key}/${hash64(base).slice(0, 12)}`
function modelsOf(raw: unknown, key: string, at: string): EngineModels | undefined {
  if (raw == null) return undefined
  const m = raw as Record<string, unknown>
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${at}: expected { base, files }`)
  const base = typeof m.base === 'string' ? m.base : ''
  if (!/^https:\/\/[^\s?#]+\/$/.test(base)) throw new Error(`${at}.base: the https address the files are under, ending in / (pin a revision, so the site's copy stays the same files)`)
  if (!Array.isArray(m.files) || !m.files.length) throw new Error(`${at}.files: the names of the files under base`)
  const files = m.files.map(String)
  for (const f of files) if (!/^[\w.-][\w./-]*$/.test(f) || f.includes('..') || f.startsWith('/')) throw new Error(`${at}.files: ${f} — a name under base, like model.onnx`)
  if (new Set(files).size !== files.length) throw new Error(`${at}.files: a file is listed twice`)
  return { base, files, folder: modelsFolder(key, base) }
}
/* the places to fetch an engine's model files from, in order: the origin, then the site's copy where there is one */
export function modelSources(models: EngineModels, supabaseUrl: string) {
  const site = String(supabaseUrl || '').replace(/\/+$/, '')
  return [models.base, ...(/^https?:\/\//.test(site) ? [`${site}/storage/v1/object/public/models/${models.folder}/`] : [])]
}
export function enginesOf(raw: unknown): { engines: Record<string, EngineInfo>, server: Record<string, EngineServer> } {
  const engines: Record<string, EngineInfo> = {}, server: Record<string, EngineServer> = {}
  if (raw == null) return { engines, server }
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('tts.engines: expected { <key>: { module, voices, … } }')
  for (const [key, e] of Object.entries(raw as Record<string, any>)) {
    const at = `tts.engines.${key}`
    if (!/^[a-z][a-z0-9-]*$/.test(key)) throw new Error(`${at}: an engine's key is lowercase letters, digits and dashes`)
    if (key === OWN_ENGINE) throw new Error(`${at}: ${OWN_ENGINE} is the kit's own engine`)
    if (!e || typeof e !== 'object') throw new Error(`${at}: expected { module, voices, … }`)
    if (typeof e.module !== 'string' || !e.module) throw new Error(`${at}.module: the site's module that implements the engine`)
    const faults = voiceFaults(e.voices, `${at}.voices`)
    if (faults.length) throw new Error(faults.join('\n'))
    const clones = e.clones === true
    const voices = voiceEntries(e.voices)
    if (!voices.length && !clones) throw new Error(`${at}.voices: an engine that does not clone names the voices it has`)
    for (const v of voices) if (v.sample && !clones) throw new Error(`${at}.voices: ${v.id} has a sample, and ${key} does not clone (clones: true)`)
    const defaultVoice = e.defaultVoice ? String(e.defaultVoice) : voices[0]?.id || ''
    if (voices.length && !voices.some((v) => v.id === defaultVoice)) throw new Error(`${at}.defaultVoice: expected one of ${at}.voices`)
    const files = Array.isArray(e.files) ? e.files.map(String) : []
    for (const f of files) if (!/^[@a-z0-9][\w.@/-]*$/i.test(f) || f.includes('..')) throw new Error(`${at}.files: ${f} — a file in an installed package, like onnxruntime-web/dist/ort.min.mjs`)
    if (e.enabled != null && typeof e.enabled !== 'boolean') throw new Error(`${at}.enabled: true or false (on for the whole site)`)
    engines[key] = { key, ...(e.label ? { label: String(e.label) } : {}), ...(e.credit ? { credit: String(e.credit) } : {}), clones, voices, defaultVoice, ...(e.enabled === true ? { enabled: true } : {}) }
    const models = modelsOf(e.models, key, `${at}.models`)
    server[key] = { module: e.module, files, ...(models ? { models } : {}) }
  }
  return { engines, server }
}
export function browserOf(raw: unknown, engines: Record<string, EngineInfo>) {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const engine = b.engine ? String(b.engine) : OWN_ENGINE
  if (engine !== OWN_ENGINE && !engines[engine]) throw new Error(`tts.browser.engine: ${engine} is not one of tts.engines (${Object.keys(engines).join(', ') || 'none registered'}) or ${OWN_ENGINE}`)
  const info = engine === OWN_ENGINE ? OWN_INFO : engines[engine]
  const faults = [...voiceFaults(b.voices, 'tts.browser.voices'), ...cannotSpeak(b.voices, info, 'tts.browser.voices')]
  if (faults.length) throw new Error(faults.join('\n'))
  const named = voiceEntries(b.voices)
  const entries = named.length ? named.map((e) => ({ ...(info.voices.find((v) => v.id === e.id) || {}), ...e })) : info.voices
  const voices = entries.map((e) => e.id)
  const defaultVoice = b.defaultVoice ? String(b.defaultVoice) : voices.includes(info.defaultVoice) ? info.defaultVoice : voices[0]
  if (!voices.includes(defaultVoice)) throw new Error('tts.browser.defaultVoice: expected one of tts.browser.voices')
  if (b.enabled != null && typeof b.enabled !== 'boolean') throw new Error('tts.browser.enabled: true or false (the kit engine, on for the whole site)')
  return { engine, voices, defaultVoice, entries, ...(b.enabled === false ? { enabled: false } : {}) }
}
/* the voices of a list an engine cannot speak, each named */
export function cannotSpeak(list: unknown, info: EngineInfo, where: string): string[] {
  const out: string[] = []
  for (const e of voiceEntries(list)) {
    if (e.sample && !info.clones) out.push(`${where}: ${e.id} has a sample, and ${info.key} does not clone a voice from a clip`)
    else if (!e.sample && !info.voices.some((v) => v.id === e.id)) out.push(`${where}: ${info.key} has no voice ${e.id}${info.clones ? ' (give it a sample to clone it from)' : ` — its voices are ${info.voices.map((v) => v.id).join(', ')}`}`)
  }
  return out
}
/*
 * THE ENGINES THE SITE'S CONTENT USES, for the warm-up: each book's (any book can be read aloud), and each article's
 * with read-aloud on — its own engine where it names a registered one, else the site's. Written by the content build
 * (.velite/tts-engines.json) and read by the browser's warm-up, which fetches only these engines' files.
 */
export const ENGINES_USED_FILE = 'tts-engines.json'
export function enginesUsed(content: { books?: any[], articles?: any[] }, siteEngine: string = OWN_ENGINE, engines: Record<string, EngineInfo> = {}, ownEnabled = true): string[] {
  /* the engine each item read aloud is read in first (servicesFor): the warm-up fetches those; another engine on for
     an item comes down when a reader chooses one of its voices */
  const tts: PublicTts = { browser: { engine: siteEngine === OWN_ENGINE || engines[siteEngine] ? siteEngine : OWN_ENGINE, ...(ownEnabled ? {} : { enabled: false }) }, engines }
  const used = new Set<string>()
  for (const b of content.books || []) if (b) used.add(servicesFor(tts, b.tts).engines[0] || OWN_ENGINE)
  for (const a of content.articles || []) if (a && a.tts) used.add(servicesFor(tts, a.tts).engines[0] || OWN_ENGINE)
  return [...used].sort()
}
/*
 * THE VOICE CLIPS, copied to the site's own storage like the model files: every clip the site can be read in (the site's
 * voice list, each engine's own voices, and the voices its content names), written by the content build beside the
 * engines used. Each is kept in the models bucket at clips/<a hash of its address>, its extension kept. The browser
 * asks the clip's own address first and the copy only when that fails (clipSources); the copy is the clip byte for
 * byte, so a voice's recordings, named by the clip's content hash, are the same whichever answered.
 */
const CLIP_EXT = /\.(wav|mp3|ogg|oga|opus|flac|m4a|aac|webm)$/i
export function clipPath(url: string) {
  let ext = ''
  try { const m = new URL(url).pathname.match(CLIP_EXT); if (m) ext = m[0].toLowerCase() } catch { /* not an address: no extension */ }
  return `clips/${hash64(url)}${ext}`
}
/* the places to fetch a clip from, in order: its own address, then the site's copy where there is one */
export function clipSources(url: string, supabaseUrl: string) {
  const site = String(supabaseUrl || '').replace(/\/+$/, '')
  return [url, ...(/^https?:\/\//.test(site) ? [`${site}/storage/v1/object/public/models/${clipPath(url)}`] : [])]
}
export function voiceClips(tts: any, content: { books?: any[], articles?: any[] } = {}): string[] {
  const out = new Set<string>()
  const add = (list: unknown) => { for (const e of voiceEntries(list)) if (e.sample) out.add(e.sample) }
  add(tts?.browser?.voices)
  for (const e of Object.values(tts?.engines || {})) add((e as any)?.voices)
  for (const items of [content.books || [], content.articles || []]) {
    for (const item of items) { const b = item?.tts?.browser; if (b && typeof b === 'object') add(b.voices) }
  }
  return [...out].sort()
}
/* an item's in-browser settings against the site's engines: the engine registered, every voice one it can speak */
export function itemSpeechFaults(tts: unknown, engines: Record<string, EngineInfo>, where: string): string[] {
  /* the services it turns on or off: each one the site has, each a true or false */
  const raw = tts && typeof tts === 'object' ? (tts as Record<string, any>).services : null
  if (raw != null) {
    if (typeof raw !== 'object' || Array.isArray(raw)) return [`${where}: tts.services is { <service>: true | false }`]
    const known = ['provider', OWN_ENGINE, ...Object.keys(engines)]
    const bad = Object.entries(raw).flatMap(([k, v]) => (!known.includes(k) ? [`${where}: tts.services.${k} is not a service of this site (${known.join(', ')})`] : typeof v !== 'boolean' ? [`${where}: tts.services.${k} is true or false`] : []))
    if (bad.length) return bad
  }
  const b = tts && typeof tts === 'object' ? (tts as Record<string, any>).browser : null
  if (!b || typeof b !== 'object') return []
  const key = b.engine ? String(b.engine) : OWN_ENGINE
  if (key !== OWN_ENGINE && !engines[key]) return [`${where}: tts.browser.engine ${key} is not one of the site's engines (tts.engines) or ${OWN_ENGINE}`]
  const info = key === OWN_ENGINE ? OWN_INFO : engines[key]
  return [...voiceFaults(b.voices, `${where}: tts.browser.voices`), ...cannotSpeak(b.voices, info, `${where}: tts.browser.voices`)]
}
