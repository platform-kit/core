/*
 * Text read aloud on this machine: the queue of recordings to make, the worker
 * that makes them, and what each one has become. Reactive, so a player can show
 * a recording's state as it changes. A page hands over a whole text (a chapter,
 * an article) and it is recorded in parts that play as they are finished (see
 * the end of this file).
 *
 * A chapter's recording is named by the hash of its words and its voice
 * (src/lib/speech.js, the same name the build script gives it; each of the
 * engine's voices is its own recording) and kept in the browser's cache
 * under that name, as an MP3, so a reopened chapter plays at once and a
 * chapter the script later records simply takes over the same key.
 *
 * The bucket the pregenerated recordings are served from is also where a
 * finished chapter goes: before a chapter is made here, the bucket is asked
 * for that name (a HEAD on its public url) — a chapter any reader has already
 * spoken plays at once, nowhere generated twice — and a chapter finished here
 * is uploaded there under the same name when the reader is signed in (the
 * bucket's policy lets a signed-in reader add a recording, never replace one),
 * with the engine and the format in the object's metadata, so the library's
 * recordings fill in as people read. The build script adopts what it finds
 * there into the store (build/tts.mjs), which is how those become the copy
 * of record.
 */
import { reactive } from 'vue'
import { ENGINE, hashInput } from 'platformkit/lib/speech.js'
import { supabase } from 'platformkit/lib/supabase.js'
import { session } from 'platformkit/lib/auth.js'
import { recordingParts } from './chunks.js'
import { playbackOf, jobsOf, frontOf, fromPart, interrupts, type Recording } from './parts.js'
import { OWN_ENGINE } from './engines.js'
import { voiceEntry, type VoiceEntry } from './voices.js'
import { speakPart, engineFor, voiceTag, disposeEngines, hasEngine } from './site-engines.js'
import { warmer } from './warming.js'
import { LiveHub, liveSupported, playLive } from './live.js'

const BUCKET = 'audio'
/* a recording's folder in the bucket: books/ for a chapter, articles/ for an article */
const bucketUrl = (slug: string, hash: string, folder = 'books') => (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1/object/public/' + BUCKET + '/' + folder + '/' + slug + '/' + hash + '.mp3'
/* the script and the browser both write 128 kbps constant-rate mono, so a
   recording's length follows from its size closely enough for the player's
   label (the player measures the real one once it has the file) */
const KBPS = 128
const secondsOf = (bytes: number) => Math.round((bytes * 8) / (KBPS * 1000))

const AUDIO_CACHE = 'dl-audio'
const key = (hash: string) => '/__audio/' + hash + '.mp3'

export const status = reactive<any>({ phase: 'idle', provider: null, download: { done: 0, total: 0 }, error: null, slug: null, down: {} })
/* hash → { status: 'queued' | 'generating' | 'done' | 'failed', url, seconds, piece, pieces, title, error } */
export const tracks = reactive<any>({})

/* the recording's name for a text in a voice: sha1 of the shared hash input, 16 hex. The engine's default voice gives
   the names recordings had before a voice could be chosen, so those are still found */
export async function hashText(text: string, voice: string = ENGINE.voice) {
  const bytes = new TextEncoder().encode(hashInput(text, { ...ENGINE, voice: voice || ENGINE.voice }))
  const digest = await crypto.subtle.digest('SHA-1', bytes)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

/* a site engine's recording's name: its engine, the voice (with its clip's hash, for a clone) and the words. Never the
   kit's engine's form, so no two engines share a file */
async function hashSite(text: string, engine: string, tag: string) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(['engine:' + engine, tag, text].join('\n')))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

const cacheOpen = () => (typeof caches !== 'undefined' ? caches.open(AUDIO_CACHE) : Promise.resolve(null))
/* name → the engine and voice it is spoken in (recordingOf), for the engine and for the shared copy's details */
type Speaker = { engine: string, voice: VoiceEntry, tag: string }
const speakerOf: Record<string, Speaker> = {}
const ownVoiceOf = (hash: string) => speakerOf[hash]?.engine === OWN_ENGINE ? speakerOf[hash].voice.id : ENGINE.voice

/* Is this recording in the bucket already? Asked once per name; a hit becomes
   a done track served from the bucket's public url. */
const probed: Record<string, Promise<boolean>> = {}
export function probe(slug: string, hash: string, folder = 'books') {
  if (!hash || !slug) return Promise.resolve(false)
  if (tracks[hash] && tracks[hash].status === 'done') return Promise.resolve(true)
  if (!import.meta.env.VITE_SUPABASE_URL) return Promise.resolve(false)
  const k = folder + '/' + slug + '/' + hash
  if (!probed[k]) probed[k] = fetch(bucketUrl(slug, hash, folder), { method: 'HEAD', cache: 'no-store' }).then((r) => {
    if (!r.ok) return false
    if (!tracks[hash] || tracks[hash].status !== 'done') tracks[hash] = { ...(tracks[hash] || {}), status: 'done', url: bucketUrl(slug, hash, folder), seconds: secondsOf(Number(r.headers.get('content-length')) || 0), remote: true }
    completed(hash)
    return true
  }).catch(() => false)
  return probed[k]
}

/* a finished chapter goes up to the bucket under its name, when the reader
   may write there: signed in, and the name not taken (never replaced) */
async function share(folder: string, slug: string, hash: string, blob: string|ArrayBuffer|ArrayBufferView<ArrayBufferLike>|Blob|Buffer<ArrayBufferLike>|File|FormData|NodeJS.ReadableStream|ReadableStream<Uint8Array<ArrayBufferLike>>|URLSearchParams, seconds: any, format: any) {
  if (!supabase || !session.value || !slug) return false
  const { error } = await supabase.storage.from(BUCKET).upload(folder + '/' + slug + '/' + hash + '.mp3', blob, {
    contentType: 'audio/mpeg', cacheControl: '31536000', upsert: false,
    metadata: { ...(speakerOf[hash] && speakerOf[hash].engine !== OWN_ENGINE ? { name: speakerOf[hash].engine, voice: speakerOf[hash].tag } : { ...ENGINE, voice: ownVoiceOf(hash) }), ...(format || {}), seconds, made: 'browser', provider: status.provider || null, at: new Date().toISOString() },
  })
  if (error) return false
  if (tracks[hash]) tracks[hash].shared = true
  return true
}

/* what this browser already has of a set of recordings */
export async function hydrate(hashes: any) {
  const cache = await cacheOpen()
  if (!cache) return
  for (const h of hashes) {
    if (tracks[h] && tracks[h].status === 'done') continue
    const hit = await cache.match(key(h))
    if (!hit) continue
    const blob = await hit.blob()
    tracks[h] = { status: 'done', url: URL.createObjectURL(blob), seconds: Number(hit.headers.get('x-seconds')) || 0, title: (tracks[h] || {}).title || '' }
  }
}

/* ---- a part heard while it is made (lib/live.ts): each part being made feeds its MP3 bytes here as they are
   written, where this browser can play them; the player follows the feed of the part under its playhead ---- */
const hub = new LiveHub()
const streaming = () => liveSupported()
export const live = {
  get supported() { return liveSupported() },
  play: (el: HTMLAudioElement, id: string, dropped: () => void) => playLive(el, hub, id, dropped),
}

/* ---- the worker and the queue ---- */
let worker: any = null
let workerMay: Promise<void> = Promise.resolve()   /* the worker's messages wait, in order, while the warm-up finishes its files */
const queue = reactive<any>([])   /* [{ hash, text, title }] not yet sent; reactive so "n ahead" follows it */
let current: any = null      /* the job being made, by either engine */
let currentStop: AbortController | null = null   /* a site engine's job's stop */
const jobs: any = {}         /* hash → job */
const engineOfHash = (hash: string) => speakerOf[hash]?.engine || OWN_ENGINE

function boot() {
  if (worker) return worker
  worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' })
  status.phase = 'downloading'
  worker.onmessage = async (e: any) => {
    const m = e.data || {}
    if (m.type === 'download') { status.phase = 'downloading'; status.download = { done: m.done, total: m.total } }
    else if (m.type === 'loading') status.phase = 'loading'
    else if (m.type === 'ready') { status.phase = 'ready'; status.provider = m.provider; warmer.loaded(OWN_ENGINE) }
    else if (m.type === 'progress') { const t = tracks[m.id]; if (t) { t.status = 'generating'; t.piece = m.piece; t.pieces = m.pieces } }
    else if (m.type === 'bytes') hub.push(m.id, m.bytes)
    else if (m.type === 'done') { hub.end(m.id); await finished(m.id, m.blob, m.seconds, m.format) }
    else if (m.type === 'error') {
      if (m.id) { hub.drop(m.id); const t = tracks[m.id]; if (t && t.status !== 'done') { t.status = m.message === 'cancelled' ? 'queued' : 'failed'; t.error = m.message } if (current === m.id) { current = null; pump() } }
      else { warmer.loaded(OWN_ENGINE, false); status.phase = 'failed'; status.error = m.message; if (current && engineOfHash(current) === OWN_ENGINE) hub.drop(current); for (const j of queue) if (tracks[j.hash] && engineOfHash(j.hash) === OWN_ENGINE) tracks[j.hash].status = 'failed'; queue.splice(0, queue.length, ...queue.filter((j: any) => engineOfHash(j.hash) !== OWN_ENGINE)) }
    }
  }
  worker.onerror = (e: { message: any }) => { warmer.loaded(OWN_ENGINE, false); status.phase = 'failed'; status.error = String(e.message || e); if (current && engineOfHash(current) === OWN_ENGINE) hub.drop(current) }
  workerMay = warmer.read(OWN_ENGINE, (p) => { if (worker) { status.phase = 'downloading'; status.download = p } })
  tell({ type: 'load' })
  return worker
}
function tell(m: any) { const to = worker; void workerMay.then(() => to.postMessage(m)) }

async function pump() {
  if (current || !queue.length) return
  const job = queue.shift()
  /* made meanwhile (a part stopped for a seek that finished before the stop reached it) */
  if (tracks[job.hash]?.status === 'done') return pump()
  /* an engine that could not run here: its parts wait for the page to choose the kit's engine instead */
  const key = engineOfHash(job.hash)
  if (status.down[key]) { if (tracks[job.hash]) tracks[job.hash].status = 'failed'; return pump() }
  current = job.hash
  /* the bucket first: a chapter another reader has spoken is not made again */
  if (await probe(job.slug, job.hash, job.folder)) { current = null; return pump() }
  if (current !== job.hash) return
  tracks[job.hash] = { ...(tracks[job.hash] || {}), status: 'generating', piece: 0, pieces: 0, title: job.title }
  const stream = streaming()
  if (stream) hub.open(job.hash)
  if (key === OWN_ENGINE) {
    boot()
    tell({ type: 'speak', id: job.hash, text: job.text, stream, engine: { voice: ownVoiceOf(job.hash) } })
    return
  }
  void speakSite(job, key, stream)
}

/* a part, by the site's engine: the engine loaded (status follows it), the part spoken and encoded, then handled as the
   kit's worker's 'done' is. A stop puts it back to queued; an engine that cannot run here is marked down for the page */
async function speakSite(job: any, key: string, stream = false) {
  const stopper = currentStop = new AbortController()
  const hash = job.hash
  const progress = (piece: number, pieces: number) => { const t = tracks[hash]; if (t && current === hash) { t.piece = piece; t.pieces = pieces } }
  try {
    await warmSite(key)
    const made = await speakPart(key, hash, job.text, speakerOf[hash].voice, stopper.signal, progress, stream ? (bytes) => hub.push(hash, bytes) : undefined)
    if (!made) { hub.drop(hash); if (tracks[hash] && tracks[hash].status !== 'done') tracks[hash].status = 'queued' }
    else { hub.end(hash); await finished(hash, made.blob, made.seconds, made.format) }
  } catch (e: any) {
    hub.drop(hash)
    if (status.down[key]) { if (tracks[hash]) tracks[hash].status = 'failed' }
    else { const t = tracks[hash]; if (t && t.status !== 'done') { t.status = 'failed'; t.error = String(e?.message || e) } }
  } finally {
    if (currentStop === stopper) currentStop = null
    if (current === hash) { current = null; void pump() }
  }
}
/* the site's engine, loaded once; one that cannot run here is down, and its waiting parts fail so the page moves on */
function warmSite(key: string) {
  status.phase = status.phase === 'ready' ? 'ready' : 'downloading'
  return engineFor(key, (p) => { status.phase = 'downloading'; status.download = { done: p.done, total: p.total } })
    .then(() => { status.phase = 'ready'; status.provider = key })
    .catch((e) => {
      status.down = { ...status.down, [key]: true }
      console.warn('read-aloud: the ' + key + ' engine cannot run here; the kit\'s own reads instead', e)
      for (const j of queue) if (engineOfHash(j.hash) === key && tracks[j.hash]) tracks[j.hash].status = 'failed'
      throw e
    })
}
/* the part the engine is on, stopped */
function stopCurrent() {
  if (!current) return
  if (engineOfHash(current) === OWN_ENGINE) { if (worker) tell({ type: 'cancel', id: current }) }
  else if (currentStop) currentStop.abort()
}
/* a part made, by either engine: cached here, played, shared, and the next one begun */
async function finished(hash: string, blob: Blob, seconds: number, format: unknown) {
  const cache = await cacheOpen()
  if (cache) await cache.put(key(hash), new Response(blob, { headers: { 'content-type': 'audio/mpeg', 'x-seconds': String(seconds) } }))
  tracks[hash] = { ...(tracks[hash] || {}), status: 'done', url: URL.createObjectURL(blob), seconds }
  const j = jobs[hash]
  if (current === hash) { current = null; void pump() }
  if (j) share(j.folder, j.slug, hash, blob, seconds, format).catch(() => {})
  completed(hash)
}

/* build the engine now, before anything is asked of it: the weights the warm-up downloaded are read from the cache,
   the sessions built and the voice tried, so the first part a reader asks for is the only wait. Called where a reader
   is about to want a recording that does not exist yet; the sessions hold about a gigabyte, so never sooner. */
export function warm(engine: string = OWN_ENGINE) { if (engine === OWN_ENGINE) boot(); else if (hasEngine(engine)) warmSite(engine).catch(() => {}) }

/* queue these recordings (a book's chapters, or an article), in this order; ones already made are skipped */
export function start(slug: any, list: any, folder = 'books') {
  status.slug = slug
  for (const j of list) {
    if (tracks[j.hash] && (tracks[j.hash].status === 'done' || tracks[j.hash].status === 'generating')) continue
    /* the one being made, still asking the bucket first (pump): not queued a second time */
    if (j.hash === current) continue
    if (queue.some((q: { hash: any }) => q.hash === j.hash)) continue
    const job = { ...j, slug, folder }
    jobs[j.hash] = job
    tracks[j.hash] = { ...(tracks[j.hash] || {}), status: 'queued', title: j.title }
    queue.push(job)
  }
  pump()
}

/* the chapter the reader is looking at goes next */
export function prioritise(hash: any) {
  const i = queue.findIndex((q: { hash: any }) => q.hash === hash)
  if (i > 0) queue.unshift(...queue.splice(i, 1))
}

/* how many wait ahead of a chapter */
export function ahead(hash: any) { const i = queue.findIndex((q: { hash: any }) => q.hash === hash); return i < 0 ? 0 : i + (current ? 1 : 0) }

/* leaving the book: stop everything and free the engine's memory */
export function stop() {
  queue.splice(0)
  hub.dropAll()
  if (currentStop) currentStop.abort()
  if (worker) { if (current) worker.postMessage({ type: 'cancel', id: current }); worker.terminate(); worker = null; warmer.loaded(OWN_ENGINE, false) }
  void disposeEngines()
  if (current && tracks[current] && tracks[current].status !== 'done') tracks[current].status = 'queued'
  current = null
  status.phase = 'idle'; status.slug = null; status.download = { done: 0, total: 0 }
}

/* ---- a recording in parts (lib/chunks.ts, recordingParts; lib/parts.ts) ----
   A page hands over its whole text; it is recorded part by part, each part its own job and its own saved file, and
   what the player gets is the parts finished so far, in order, with whether more are coming. A recording saved whole
   (before parts existed, or by the build script) is still found by the whole text's name and played as it is. */
export async function recordingOf(text: string, voice: string | VoiceEntry = ENGINE.voice, engine: string = OWN_ENGINE): Promise<Recording> {
  const entry = voiceEntry(voice) || { id: ENGINE.voice }
  /* the kit's engine names a recording as it always has; a site's by engine, voice and (for a clone) the clip's hash */
  const tag = engine === OWN_ENGINE ? entry.id : await voiceTag(entry)
  const nameOf = (t: string) => (engine === OWN_ENGINE ? hashText(t, entry.id) : hashSite(t, engine, tag))
  const speaker: Speaker = { engine, voice: entry, tag }
  const whole = await nameOf(text)
  speakerOf[whole] = speaker
  const parts = []
  for (const t of recordingParts(text)) { const hash = await nameOf(t); speakerOf[hash] = speaker; parts.push({ hash, text: t }) }
  return { whole, parts }
}
export const hashesOf = (rec: Recording | null) => (rec ? [rec.whole, ...rec.parts.map((p) => p.hash)] : [])

/* the bucket, for a recording nobody here has: the whole first, then its opening part. The later parts are asked for
   when they come up (pump), so a page of many recordings costs two requests each. */
export async function probeRecording(slug: string, rec: Recording | null, folder = 'books') {
  if (!rec) return false
  known(slug, rec, folder)
  if (await probe(slug, rec.whole, folder)) return true
  return rec.parts.length ? probe(slug, rec.parts[0].hash, folder) : false
}

/* what can be played of a recording now (lib/parts.ts) */
export const playback = (rec: Recording | null) => playbackOf(rec, tracks, status.phase === 'failed')

/* queue a recording's parts, in order; already-made ones are skipped */
export function startRecording(slug: string, rec: Recording | null, title = '', folder = 'books') {
  startRecordings(slug, rec ? [{ rec, title }] : [], folder)
}
/* several recordings (a book's chapters from the one being read), in order */
export function startRecordings(slug: string, list: { rec: Recording, title?: string }[], folder = 'books') {
  for (const { rec } of list) known(slug, rec, folder)
  const jobs = jobsOf(list, tracks)
  if (jobs.length) start(slug, jobs, folder)
}
/* what a browser that cannot make recordings does instead: asks the bucket for the remaining parts, in order */
export async function fetchRecording(slug: string, rec: Recording | null, folder = 'books') {
  if (!rec) return
  for (const p of rec.parts) if (!(await probe(slug, p.hash, folder))) return
}

/* the recording the reader is on goes next, all its parts in order */
export function prioritiseRecording(rec: Recording | null) {
  if (rec) queue.splice(0, queue.length, ...frontOf(queue, rec))
}
/* how many jobs wait ahead of a recording's next part */
export function aheadOf(rec: Recording | null) {
  const p = rec && rec.parts.find((x) => !tracks[x.hash] || tracks[x.hash].status !== 'done')
  return p ? ahead(p.hash) : 0
}

/* the reader sought to a part not yet made: it is made now, then the parts after it, then the ones before
   (lib/parts.ts, fromPart). The part the engine is on is stopped at its next piece and goes back in the queue, unless
   it is on its last piece (interrupts); a browser that cannot make the part asks the bucket for it */
export function needPart(slug: string, rec: Recording | null, index: number, folder = 'books', canMake = true) {
  if (!rec || !rec.parts[index]) return
  const want = rec.parts[index].hash
  if (tracks[want]?.status === 'done') return
  if (!canMake) { void probe(slug, want, folder); return }
  startRecording(slug, rec, '', folder)
  if (interrupts(current, tracks[current], want) && jobs[current]) {
    if (!queue.some((q: any) => q.hash === current)) queue.unshift(jobs[current])
    stopCurrent()
  }
  queue.splice(0, queue.length, ...fromPart(queue, rec, index))
}

/* the reader moved on from a recording (chose another voice): its parts still waiting leave the queue, and the one
   being made is stopped. What is made of it stays, in this browser and the bucket, for when that voice is chosen again */
export function dropRecording(rec: Recording | null) {
  if (!rec) return
  const mine = new Set(rec.parts.map((p) => p.hash))
  const keep = queue.filter((q: any) => !mine.has(q.hash))
  queue.splice(0, queue.length, ...keep)
  if (current && mine.has(current) && tracks[current]?.status === 'generating') stopCurrent()
}

/* ---- the whole, once every part is made ----
   The parts are joined into one file (lib/join.ts, mediabunny) and kept under the whole text's name, which the player
   prefers from then on: one file, one waveform. Shared to the bucket like a part, so later listeners get it whole. */
const recordings: Record<string, { rec: Recording, slug: string, folder: string }> = {}
const joining = new Set<string>()
function known(slug: string, rec: Recording, folder: string) { if (!recordings[rec.whole]) recordings[rec.whole] = { rec, slug, folder } }
function completed(hash: string) {
  for (const r of Object.values(recordings)) if (r.rec.parts.some((p) => p.hash === hash)) void joinWhole(r)
}
async function joinWhole({ rec, slug, folder }: { rec: Recording, slug: string, folder: string }) {
  if (rec.parts.length < 2 || tracks[rec.whole]?.status === 'done' || joining.has(rec.whole)) return
  if (!rec.parts.every((p) => tracks[p.hash]?.status === 'done' && tracks[p.hash].url)) return
  joining.add(rec.whole)
  try {
    const blobs = await Promise.all(rec.parts.map((p) => fetch(tracks[p.hash].url).then((r) => r.blob())))
    const { joinRecording } = await import('./join.js')
    const joined = await joinRecording(blobs)
    const blob = new Blob([joined.bytes as BlobPart], { type: joined.mimeType })
    const seconds = Math.round(joined.seconds)
    const cache = await cacheOpen()
    if (cache && joined.mimeType === 'audio/mpeg') await cache.put(key(rec.whole), new Response(blob, { headers: { 'content-type': joined.mimeType, 'x-seconds': String(seconds) } }))
    tracks[rec.whole] = { ...(tracks[rec.whole] || {}), status: 'done', url: URL.createObjectURL(blob), seconds, joined: true }
    /* the bucket keeps MP3 only; a whole re-encoded to another format stays in this browser */
    if (joined.mimeType === 'audio/mpeg') share(folder, slug, rec.whole, blob, seconds, null).catch(() => {})
  } catch (e) {
    console.warn('read-aloud: the parts could not be joined; they play as they are', e)
  } finally { joining.delete(rec.whole) }
}
