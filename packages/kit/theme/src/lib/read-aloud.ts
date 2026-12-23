/*
 * READING A TEXT ALOUD (openspec: article-tts): the one implementation every player uses, the article player
 * (ArticleTTS.vue) and the e-book reader (BookReader.vue) alike. An article is one page and a book many; each player
 * says which pages it has, which one is read now, and shows the player. Everything else is here, once.
 *
 *   - The services: every read-aloud service on for the item, cloud or in-browser, in the order they read
 *     (lib/services.ts servicesFor). A cloud service can be used where this browser reaches the site's backend (signed
 *     in, where the service says only signed-in readers are) and until it fails; an in-browser engine where this
 *     browser can run it.
 *   - Who reads: the service of the voice the reader chose, where it can be used; else the first that can. Where none
 *     can (a phone, say), the first in-browser engine, which plays what is already made of it, here or in the bucket.
 *   - The voices: every voice of every service that can be used, in one list; a voice is its service and its name
 *     together (voiceKey), so two services' voices of one name stay apart; the reader sees the name and the credit.
 *   - A cloud service's recording: the page's text cut into parts (lib/chunks.ts recordingParts), each asked of
 *     tts-speak in turn from the one the reader is at, kept in the audio bucket per service and voice for every later
 *     reader, and joined in this browser into one file once every part is made (lib/join.ts). A refusal of the item's
 *     words moves to the next service for this text; any other failure, for an hour in this browser.
 *   - An engine's recording: every page named in the voice (the tts module's recordingOf), what is made of each found
 *     here or in the bucket, the page now read made part by part as the reader reaches it, and shared to the bucket.
 */
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { isSignedIn } from 'platformkit/lib/auth.js'
import site from '#site'
import { ttsSupported, loadJoin, loadAudiobook, warmFirst, OWN_ENGINE, servicesFor, serviceChoice, voiceKey, splitVoiceKey, nameRecordings, recordingParts, timelineOf, fileName, partKey, providerPath, voiceFolder, type Service, type VoiceEntry } from 'platformkit/modules/tts/index.js'

const SERVICE_KEY = 'pk-tts-service'
const HOUR = 3600 * 1000
/* each service's remembered voice apart: the kit's engine's and the old provider's under the keys they always had */
export const voiceKeyOf = (service: string) => (service === OWN_ENGINE ? 'pk-tts-browser-voice' : service === 'provider' ? 'pk-tts-voice' : 'pk-tts-voice-' + service)
const failedKeyOf = (service: string) => (service === 'provider' ? 'pk-tts-provider-failed' : 'pk-tts-failed-' + service)
function stored(key: string) { try { return localStorage.getItem(key) || '' } catch { return '' } }
function store(key: string, value: string | null) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* private mode */ } }
/* the reader's last choice for a service, where this item offers it, else the item's or the service's starting voice */
export function remembered(service: string, choice: { voices: string[], defaultVoice: string }) {
  const saved = stored(voiceKeyOf(service))
  return saved && choice.voices.includes(saved) ? saved : choice.defaultVoice
}

export type ReadAloudPage = { key: string, text: string, title?: string }
export type ReadAloudOptions = {
  kind: 'articles' | 'books'
  slug: () => string
  /* the item's tts settings */
  settings: () => any
  /* every page whose words are here: an article's one, a book's every page in both modes */
  pages: () => ReadAloudPage[]
  /* the page now read ('' for none) */
  current: () => string
  /* an engine starts making the page as soon as nothing else can read it (the article); else only when the player or
     the caller asks (the book, which offers its Generate) */
  startOnLoad?: boolean
  /* a page the site already has a recording of (a book's store manifest): not looked for in the bucket */
  recorded?: (key: string) => boolean
}

type Choice = ReturnType<typeof serviceChoice>
const OWN_FALLBACK: Service = { key: OWN_ENGINE, kind: 'browser', enabled: true, voices: [], defaultVoice: '', own: true }

export function useReadAloud(o: ReadAloudOptions) {
  const siteTts: any = (site as any)?.tts || null
  const canSpeak = ttsSupported()
  const engine = shallowRef<any>(null)   /* modules/tts/lib/audiobook.ts, loaded when first needed */
  const page = computed(() => o.pages().find((p) => p.key === o.current()) || null)
  const text = computed(() => page.value?.text || '')
  const words = computed(() => recordingParts(text.value))

  /* ---- the services, and which can be used here ---- */
  const services = computed<Service[]>(() => servicesFor(siteTts, o.settings()))
  const choices = computed(() => new Map<string, Choice>(services.value.map((s) => [s.key, serviceChoice(s, o.settings(), siteTts?.services || [])])))
  const failed = reactive<Record<string, boolean>>({})   /* failed in this browser within the hour */
  const refused = reactive<Record<string, boolean>>({})  /* this text only: the function would not speak its words */
  const down = (): Record<string, boolean> => engine.value?.status?.down || {}
  function usable(s: Service) {
    if (!choices.value.get(s.key)?.voices.length) return false
    if (s.kind === 'cloud') return !!supabase && (!s.authenticatedOnly || isSignedIn.value) && !failed[s.key] && !refused[s.key]
    return canSpeak && !down()[s.key]
  }
  const usableServices = computed(() => services.value.filter(usable))
  const chosenService = ref('')
  /* each service's voice: the reader's choice for it, else the item's or the service's starting voice */
  const voiceOf = reactive<Record<string, string>>({})
  const voiceFor = (key: string) => { const c = choices.value.get(key); return c ? (voiceOf[key] && c.voices.includes(voiceOf[key]) ? voiceOf[key] : remembered(key, c)) : '' }
  /* the in-browser engine that reads, or would where nothing in the cloud can: the reader's choice, else the first that
     can run here, else the first on for the item (it plays what is made), else the kit's own */
  const engineService = computed<Service>(() => {
    const browsers = services.value.filter((s) => s.kind === 'browser')
    return browsers.find((s) => s.key === chosenService.value && usable(s)) || browsers.find(usable) || browsers.find((s) => !down()[s.key]) || browsers[0]
      || (siteTts?.services || []).find((s: Service) => s.key === OWN_ENGINE) || OWN_FALLBACK
  })
  /* who reads */
  const reader = computed<Service>(() => usableServices.value.find((s) => s.key === chosenService.value) || usableServices.value[0] || engineService.value)
  const cloud = computed(() => (reader.value.kind === 'cloud' ? reader.value : null))
  const readerVoice = computed(() => voiceFor(reader.value.key))
  const engineVoice = computed(() => voiceFor(engineService.value.key))

  /* ---- the voices the picker offers ---- */
  const listed = computed(() => (usableServices.value.length ? usableServices.value : [reader.value]))
  const entries = computed(() => listed.value.flatMap((s) => (choices.value.get(s.key)?.entries || []).map((e: VoiceEntry) => ({ ...e, id: voiceKey(s.key, e.id), name: e.id }))))
  const voices = computed(() => entries.value.map((e) => e.id))
  const shownVoice = computed(() => voiceKey(reader.value.key, readerVoice.value))
  /* a voice's entry, by its own name, in the engine that reads */
  const entryOf = (id: string) => (choices.value.get(engineService.value.key)?.entries || []).find((e) => e.id === id) || { id }

  function chooseVoice(key: string) {
    const { service, voice } = splitVoiceKey(key)
    if (!choices.value.get(service)?.voices.includes(voice)) return
    voiceOf[service] = voice
    store(voiceKeyOf(service), voice)
    chosenService.value = service
    store(SERVICE_KEY, service)
  }

  /* ---- a cloud service's recording of the page now read ---- */
  const base = () => String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const publicUrl = (path: string) => `${base()}/storage/v1/object/public/audio/${path}`
  const exists = (url: string) => fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false)
  const pv = reactive({ service: '', voice: '', text: '', paths: [] as string[], wholeUrl: '', made: [] as string[], asking: new Set<number>() })
  let turn = 0
  let makingFrom = -1
  function cloudDown(key: string) { failed[key] = true; store(failedKeyOf(key), String(Date.now())) }
  function dropWhole() { if (pv.wholeUrl.startsWith('blob:')) URL.revokeObjectURL(pv.wholeUrl); pv.wholeUrl = '' }
  /* the text's parts named for the service and voice; what the bucket already has of its opening part found. Later
     parts another reader made are answered from the bucket by tts-speak when they come up, without the service */
  async function findCloud() {
    const n = ++turn
    makingFrom = -1
    const s = cloud.value
    if (!s || !text.value || !s.model) return
    const v = readerVoice.value, t = text.value
    const paths = await Promise.all(words.value.map(async (w) => providerPath(o.kind, o.slug(), voiceFolder(s.key, v), await fileName(s.model!, v, await partKey(w)))))
    if (n !== turn) return
    dropWhole()
    Object.assign(pv, { service: s.key, voice: v, text: t, paths, made: paths.map(() => ''), asking: new Set() })
    if (paths[0] && await exists(publicUrl(paths[0])) && n === turn) pv.made[0] = publicUrl(paths[0])
  }
  /* every part made: this browser joins them into one file, which the player switches to from where the reader is */
  let joiningTurn = -1
  async function joinCloud() {
    if (pv.wholeUrl || pv.made.length < 2 || pv.made.some((u) => !u) || joiningTurn === turn) return
    const n = joiningTurn = turn
    try {
      const blobs = await Promise.all(pv.made.map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`part ${r.status}`); return r.blob() })))
      const { joinRecording } = await loadJoin()
      const joined = await joinRecording(blobs)
      if (n !== turn) return
      pv.wholeUrl = URL.createObjectURL(new Blob([joined.bytes as BlobPart], { type: joined.mimeType }))
    } catch (e) {
      console.warn('read-aloud: the parts could not be joined; they play as they are', e)
    } finally { if (joiningTurn === n) joiningTurn = -1 }
  }
  async function askCloud(i: number): Promise<boolean> {
    const s = cloud.value
    if (!supabase || !s || s.key !== pv.service || pv.made[i] || pv.asking.has(i)) return !!pv.made[i]
    pv.asking.add(i)
    const n = turn
    try {
      const { data, error } = await supabase.functions.invoke('tts-speak', { body: { kind: o.kind, slug: o.slug(), service: s.key, voice: pv.voice, text: words.value[i] } })
      if (n !== turn) return false
      if (!error && data?.url) {
        /* tts-speak answers with the file's path; an older function's whole address is kept as it came */
        pv.made[i] = String(data.url).startsWith('/') ? base() + data.url : data.url
        void joinCloud()
        return true
      }
      if ((error as any)?.context?.status === 403) refused[s.key] = true; else cloudDown(s.key)
    } catch { if (n === turn) cloudDown(s.key) }
    finally { pv.asking.delete(i) }
    return false
  }
  /* from part `from` to the end, then the parts before it: the part the reader is at (or sought to) first */
  async function makeCloudFrom(from: number) {
    makingFrom = from
    const n = words.value.length
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n
      if (makingFrom !== from || !cloud.value) return
      if (pv.made[i] || pv.asking.has(i)) continue
      if (!(await askCloud(i))) return
    }
  }
  /* one timeline for the player, from the cloud service's parts; null where it has nothing for this text yet */
  const cloudTimeline = computed(() => {
    const s = cloud.value
    if (!s || pv.service !== s.key || pv.voice !== readerVoice.value || pv.text !== text.value || !pv.paths.length) return null
    const spans = timelineOf(words.value.map((w, i) => ({ text: w, src: pv.made[i], making: pv.asking.has(i) })))
    if (pv.wholeUrl) return [{ src: pv.wholeUrl, seconds: spans.reduce((a, x) => a + x.seconds, 0), estimated: true }]
    return spans
  })
  const cloudBusy = computed(() => !!cloud.value && pv.asking.size > 0)

  /* ---- an engine's recording of every page ---- */
  const recs = shallowRef<Record<string, any>>({})   /* page key → its recording (whole name and parts) */
  let naming = 0
  /* every page named in the engine's voice, and what is already made of them found: here, then in the bucket for each
     page the site has no recording of (one another reader spoke is played, not made). A naming begun later stands
     over one still running */
  async function nameAll() {
    const n = ++naming
    const m = engine.value || (engine.value = await loadAudiobook())
    if (n !== naming) return null
    const key = engineService.value.key, v = engineVoice.value
    const jobs = o.pages().map((p, index) => ({ ...p, index }))
    const map = await nameRecordings(jobs, (j) => j.key, () => true, (j) => m.recordingOf(j.text, entryOf(v), key), () => n === naming)
    if (!map || key !== engineService.value.key || v !== engineVoice.value) return null
    recs.value = map
    await m.hydrate(Object.values(map).flatMap((r: any) => m.hashesOf(r)))
    for (const [k, r] of Object.entries(map)) if (!o.recorded?.(k)) m.probeRecording(o.slug(), r, o.kind).catch(() => {})
    return m
  }
  const currentRec = computed(() => recs.value[o.current()] || null)
  const played = computed(() => (engine.value && currentRec.value ? engine.value.playback(currentRec.value) : null))
  /* the engine's part being made is heard while it is made, where this browser can play it (lib/live.ts) */
  const stream = computed(() => (engine.value && !cloud.value ? engine.value.live : null))
  const hearing = () => !!stream.value?.supported && !!played.value?.list.some((s: any) => s.making && s.live)
  /* the rest of the page made from where it stands, while it plays (fetched only, where this browser cannot make it) */
  function startEngine() {
    const m = engine.value
    if (!m || !currentRec.value || !played.value?.more || cloud.value) return
    if (canSpeak) m.startRecording(o.slug(), currentRec.value, page.value?.title || '', o.kind)
    else void m.fetchRecording(o.slug(), currentRec.value, o.kind)
  }
  /* several pages made in order, the reader's own Generate (a book's): the recordings of those keys */
  function startPages(keys: string[]) {
    const m = engine.value
    if (!m || !canSpeak) return
    const list = keys.map((k) => ({ rec: recs.value[k], title: o.pages().find((p) => p.key === k)?.title || '' })).filter((x) => x.rec)
    if (list.length) m.startRecordings(o.slug(), list, o.kind)
  }

  /* ---- what the player asks ---- */
  /* play pressed with nothing made: the first part, from whoever reads; true once it exists */
  async function makeRecording(): Promise<boolean> {
    if (cloud.value) {
      void makeCloudFrom(0)
      const ok = await waitFor(() => !!pv.made[0] || !!pv.wholeUrl || !cloud.value)
      if (ok && cloud.value) return true
    }
    if (!currentRec.value) await nameAll()
    if (cloud.value || !currentRec.value) return false
    if (played.value?.queue.length || hearing()) return true
    if (!canSpeak) return false
    startEngine()
    return waitFor(() => !!played.value?.queue.length || hearing(), () => !!played.value?.failed || !!cloud.value)
  }
  /* the reader is at, or sought to, a part not made yet */
  function needPart(i: number) {
    if (cloud.value) { void makeCloudFrom(i); return }
    if (engine.value && currentRec.value) engine.value.needPart(o.slug(), currentRec.value, i, o.kind, canSpeak)
  }
  /* playing began: the rest are made from here on, while it plays */
  function continueRecording() {
    if (cloud.value) { const i = pv.made.findIndex((u) => !u); if (i >= 0 && !pv.wholeUrl) void makeCloudFrom(i); return }
    startEngine()
  }
  /* the player's timeline, from whoever reads */
  const timeline = computed(() => cloudTimeline.value || (cloud.value ? [] : played.value ? played.value.list : []))

  /* ---- another reader, voice or page ---- */
  /* a cloud service now reads: what the engine had waiting leaves its queue and the service's recording is found. An
     engine now reads, or another voice of one: every page named again in it, the old one's waiting parts leave the
     queue, and the player waits where it is for the part under the playhead (made first, as for a seek) */
  const switched = ref(0)
  async function readerChanged() {
    if (cloud.value) { if (engine.value && currentRec.value) engine.value.dropRecording(currentRec.value); void findCloud(); return }
    turn++; makingFrom = -1
    const old = currentRec.value
    const m = await nameAll()
    if (!m || cloud.value) return
    if (old && old !== currentRec.value) m.dropRecording(old)
    switched.value++
    if (o.startOnLoad) startEngine()
  }
  /* this page is read in this engine: its files come down before any other's */
  watch(() => engineService.value.key, (key) => { if (canSpeak && key) warmFirst(key) }, { immediate: true })
  let unwatch: (() => void)[] = []
  /* read once the page is in the browser; from then on another reader, voice or page has its own recording */
  function start() {
    for (const s of siteTts?.services || []) if (s.kind === 'cloud') failed[s.key] = Date.now() - Number(stored(failedKeyOf(s.key)) || 0) < HOUR
    chosenService.value = stored(SERVICE_KEY)
    if (unwatch.length) return
    unwatch = [
      watch(() => [reader.value.key, readerVoice.value] as const, (now, was) => { if (now[0] !== was[0] || now[1] !== was[1]) void readerChanged() }),
      /* another text (a new page, another mode, a gated page's words arriving) has its own refusal and its own parts */
      watch(() => [o.slug(), text.value] as const, () => { for (const k of Object.keys(refused)) delete refused[k]; if (cloud.value) void findCloud() }),
      watch(() => o.pages().map((p) => p.key + '\n' + p.text).join('\n\n'), () => { if (!cloud.value) void nameAll().then(() => { if (o.startOnLoad) startEngine() }) }),
      watch(currentRec, (r) => { if (r && engine.value && !cloud.value) { engine.value.prioritiseRecording(r); if (!o.recorded?.(o.current())) engine.value.probeRecording(o.slug(), r, o.kind).catch(() => {}) } }),
    ]
    if (cloud.value) void findCloud()
    else void nameAll().then(() => { if (o.startOnLoad) startEngine() })
  }
  function stop() { turn++; makingFrom = -1; naming++; dropWhole(); for (const u of unwatch) u(); unwatch = []; if (engine.value) engine.value.stop() }

  return {
    canSpeak, engine, services, cloud, reader, readerVoice, engineService, engineVoice,
    voices, entries, shownVoice, entryOf, chooseVoice,
    recs, currentRec, played, stream, timeline, cloudBusy, switched,
    nameAll, makeRecording, needPart, continueRecording, startPages,
    start, stop,
  }
}

export function waitFor(done: () => boolean, fail: () => boolean = () => false) {
  return new Promise<boolean>((resolve) => {
    const stop = watch([done, fail], ([d, f]) => { if (d || f) { stop(); resolve(d) } }, { immediate: true, deep: true })
  })
}
