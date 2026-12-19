/*
 * A SITE'S ENGINE, IN THE BROWSER (lib/engines.ts says what one is). Loaded when a reader first needs it: its module
 * from the site (#site/tts-engines), built once, asked whether it can run here. A voice with a clip is cloned from that
 * clip: the clip is fetched once, its bytes hashed (the hash is part of the recording's name, so a changed clip records
 * afresh), decoded to mono samples and handed to the engine. A part is spoken into samples, which go as they come to
 * the encoder's worker (lib/mp3.worker.ts) and come back as the part's MP3 — and, where the part is heard while it is
 * made (lib/live.ts), as its MP3 bytes as they are written.
 */
import * as SITE from '#site/tts-engines'
import { modelSources, clipSources, type SpeechEngine, type EngineFactory, type EngineContext } from './engines.js'
import type { VoiceEntry } from './voices.js'
import type { Progress } from './warmer.js'
import { warmer } from './warming.js'

const FILES = '/_tts/'
const LOADERS = SITE.engines
/* each engine's model files; a registry generated before engines could list them has none */
const MODELS: Record<string, { base: string, files: string[], folder: string }> = (SITE as any).models || {}

/* ---- a clip: fetched once per URL, hashed, decoded when an engine needs its samples. Its own address first, then the
   site's copy (lib/engines.ts clipSources), which is the same bytes, so the hash and the recordings' names are too ---- */
const clips: Record<string, Promise<{ bytes: ArrayBuffer, hash: string }>> = {}
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
export function clipOf(url: string) {
  if (!clips[url]) clips[url] = (async () => {
    let why = 'nothing'
    for (const from of clipSources(url, import.meta.env.VITE_SUPABASE_URL || '')) {
      const r = await fetch(from).catch(() => null)
      if (!r || !r.ok) { why = r ? String(r.status) : 'nothing'; continue }
      const bytes = await r.arrayBuffer()
      return { bytes, hash: hex(await crypto.subtle.digest('SHA-1', bytes)).slice(0, 16) }
    }
    throw new Error(`the voice's clip answered ${why}`)
  })()
  clips[url].catch(() => { delete clips[url] })
  return clips[url]
}
/* the clip's samples, mono, at its own rate (the engine resamples to its own) */
async function samplesOf(bytes: ArrayBuffer): Promise<{ pcm: Float32Array, rate: number }> {
  const Ctx: any = (globalThis as any).OfflineAudioContext || (globalThis as any).webkitOfflineAudioContext
  const ctx = new Ctx(1, 1, 24000)
  const buf: AudioBuffer = await ctx.decodeAudioData(bytes.slice(0))
  const pcm = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) pcm[i] += d[i] / buf.numberOfChannels }
  return { pcm, rate: buf.sampleRate }
}
/* the voice as a recording's name knows it: its id, and the clip's hash where it is cloned */
export async function voiceTag(entry: VoiceEntry) {
  return entry.sample ? entry.id + '#' + (await clipOf(entry.sample)).hash : entry.id
}

/* ---- the encoder ---- */
let encoder: Worker | null = null
const waiting: Record<string, (m: any) => void> = {}
const feeding: Record<string, (bytes: Uint8Array) => void> = {}
function enc() {
  if (encoder) return encoder
  encoder = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' })
  encoder.onmessage = (e) => {
    const m = e.data || {}
    if (m.type === 'bytes') { feeding[m.id]?.(m.bytes); return }
    const w = waiting[m.id]
    if (w) { delete waiting[m.id]; delete feeding[m.id]; w(m) }
  }
  return encoder
}

/* ---- the engines ---- */
type Host = { engine: SpeechEngine, voices: Record<string, Promise<unknown>> }
const hosts: Record<string, Promise<Host>> = {}
export const hasEngine = (key: string) => !!LOADERS[key]

/* what an engine is handed: where its files are served, and where its model files come from (origin, then the site's
   copy) */
function contextOf(key: string): EngineContext {
  const m = MODELS && MODELS[key]
  return { key, files: FILES + key + '/', ...(m ? { models: { files: m.files, sources: modelSources(m, import.meta.env.VITE_SUPABASE_URL || '') } } : {}) }
}
/* the engine made (not loaded), from the site's module; throws where it cannot run here */
async function makeEngine(key: string) {
  const load = LOADERS[key]
  if (!load) throw new Error(`no engine ${key}`)
  const mod: any = await load()
  const make: EngineFactory = mod.createEngine || mod.default
  if (typeof make !== 'function') throw new Error(`the ${key} engine's module exports no factory`)
  const engine = await make(contextOf(key))
  if (engine.supported && !engine.supported()) throw new Error(`the ${key} engine cannot run in this browser`)
  return engine
}
/* the warm-up (lib/warming.ts): the engine's files into the browser's cache, nothing built. An engine with no
   prefetch is left alone: its load() fetches when a reader first needs it */
export async function prefetchEngine(key: string, onProgress?: (p: Progress) => void, signal?: AbortSignal) {
  if (!LOADERS[key]) return
  const engine = await makeEngine(key)
  try { if (engine.prefetch && !signal?.aborted) await engine.prefetch(onProgress, signal) } finally { engine.dispose?.() }
}

/* the engine, loaded and built, its warm-up waited for where it is under way; throws where it cannot run here (the
   caller gives way to the kit's own) */
export function engineFor(key: string, onProgress?: (p: Progress) => void): Promise<Host> {
  if (!hosts[key]) hosts[key] = (async () => {
    let ok = false
    try {
      const engine = await makeEngine(key)
      await warmer.read(key, onProgress)
      await engine.load(onProgress)
      ok = true
      return { engine, voices: {} }
    } finally { warmer.loaded(key, ok) }
  })()
  hosts[key].catch(() => { delete hosts[key] })
  return hosts[key]
}

/* speak one part in a voice; the MP3, or null when stopped. onBytes, where given, is fed the MP3 as it is written */
export async function speakPart(key: string, id: string, text: string, entry: VoiceEntry, signal: AbortSignal, progress?: (piece: number, pieces: number) => void, onBytes?: (bytes: Uint8Array) => void) {
  const host = await engineFor(key)
  const tag = await voiceTag(entry)
  if (!host.voices[tag]) {
    host.voices[tag] = (async () => host.engine.voice(entry, entry.sample ? await samplesOf((await clipOf(entry.sample)).bytes) : undefined))()
    host.voices[tag].catch(() => { delete host.voices[tag] })
  }
  const voice = await host.voices[tag]
  if (signal.aborted) return null
  const w = enc()
  if (onBytes) feeding[id] = onBytes
  w.postMessage({ type: 'start', id, rate: host.engine.sampleRate, stream: !!onBytes })
  const drop = () => { delete feeding[id]; w.postMessage({ type: 'drop', id }) }
  try {
    await host.engine.speak(text, voice, { signal, progress, onPcm: (pcm) => { if (!signal.aborted) w.postMessage({ type: 'pcm', id, pcm }, [pcm.buffer]) } })
  } catch (e) { drop(); throw e }
  if (signal.aborted) { drop(); return null }
  const done = new Promise<any>((resolve) => { waiting[id] = resolve })
  w.postMessage({ type: 'end', id })
  return done as Promise<{ blob: Blob, seconds: number, format: unknown }>
}

/* the reader left: free every engine and the encoder */
export async function disposeEngines() {
  for (const k of Object.keys(hosts)) { const h = hosts[k]; delete hosts[k]; h.then((x) => x.engine.dispose?.(), () => {}) }
  if (encoder) { encoder.terminate(); encoder = null }
  for (const k of Object.keys(waiting)) delete waiting[k]
  for (const k of Object.keys(feeding)) delete feeding[k]
}
