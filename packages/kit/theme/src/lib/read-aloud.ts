/*
 * READING A TEXT ALOUD (openspec: article-tts): the one set of rules every player follows, the article player
 * (ArticleTTS.vue) and the e-book reader (BookReader.vue) alike, so a site's provider reads an article and a book
 * the same way and a fix reaches both.
 *
 *   - Who reads: the site's speech provider, for every reader it serves (signed in, where the site says only signed-in
 *     readers are) and until it fails; else the in-browser engine (the item's where it names one, else the site's,
 *     else the kit's — lib/engines.ts). A reader the provider serves may still choose an engine voice; that choice is
 *     remembered in this browser until they choose a provider voice.
 *   - Which voices: the provider's, then the engine's where this browser can run it, in one list; otherwise the list
 *     for the voice that is playing. The item's own list where it names one, else the site's (lib/voices.ts).
 *   - The provider's recording: the text cut into parts (lib/chunks.ts recordingParts), each asked of tts-speak in turn
 *     from the one the reader is at, kept in the audio bucket per voice for every later reader, and joined in this
 *     browser into one file once every part is made (lib/join.ts). A refusal of the item's words falls to the engine
 *     for this text; any other failure, for an hour in this browser.
 *
 * The engine half stays with the caller (an article is one text, a book many pages); this hands it the voice to read in
 * and tells it, through useProvider, when the provider stops or starts being what plays.
 */
import { computed, reactive, ref, watch } from 'vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { isSignedIn } from 'platformkit/lib/auth.js'
import site from '#site'
import { ttsSupported, loadJoin, OWN_ENGINE, browserChoiceFor, servicesFor, voiceListFor, itemVoices, recordingParts, timelineOf, fileName, partKey, providerPath, type VoiceEntry } from 'platformkit/modules/tts/index.js'

const FAILED_KEY = 'pk-tts-provider-failed'
const VOICE_KEY = 'pk-tts-voice'
const OWN_CHOSEN_KEY = 'pk-tts-own-chosen'
const ENGINE_KEY = 'pk-tts-engine'
const HOUR = 3600 * 1000
/* each in-browser engine's choice apart: the kit's under the key it always had */
export const voiceKeyOf = (key: string) => (key === OWN_ENGINE ? 'pk-tts-browser-voice' : 'pk-tts-voice-' + key)
function stored(key: string) { try { return localStorage.getItem(key) || '' } catch { return '' } }
function store(key: string, value: string | null) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* private mode */ } }
/* the reader's last choice, where this item offers it, else the item's or the site's starting voice */
export function remembered(storeKey: string, choice: { voices: string[], defaultVoice: string }) {
  const saved = stored(storeKey)
  return saved && choice.voices.includes(saved) ? saved : choice.defaultVoice
}

export type ReadAloudOptions = {
  kind: 'articles' | 'books'
  slug: () => string
  /* the text now read: the article, or the book's page in its mode */
  text: () => string
  /* the item's tts settings (its own voice lists) */
  settings: () => any
  /* engines that could not run here (the engine module's status.down) */
  engineDown: () => Record<string, boolean>
  /* the reader chose another engine voice while the engine reads: the caller switches its recording */
  onOwnVoice: (next: string) => void
}

export function useReadAloud(o: ReadAloudOptions) {
  const siteTts: any = (site as any)?.tts || null
  const canSpeak = ttsSupported()
  const provider = computed(() => siteTts?.provider || null)
  const words = computed(() => recordingParts(o.text()))

  /* ---- who reads ---- */
  const providerOut = ref(false)   /* failed in this browser within the hour */
  const refused = ref(false)       /* this text only: the function would not speak its words */
  const ownChosen = ref(false)     /* the reader chose an engine voice while the provider serves them */
  function providerDown() { providerOut.value = true; store(FAILED_KEY, String(Date.now())) }
  /* the services on for this item: the site's switches and the item's own (lib/engines.ts servicesFor) */
  const services = computed(() => servicesFor(siteTts, o.settings()))
  const providerServes = computed(() => !!provider.value && services.value.provider && (!provider.value.authenticatedOnly || isSignedIn.value) && !providerOut.value && !refused.value)
  const useProvider = computed(() => providerServes.value && !(ownChosen.value && canSpeak))

  /* ---- the voices ---- */
  const providerChoice = computed(() => (provider.value
    ? voiceListFor({ voices: provider.value.voices || [], defaultVoice: provider.value.defaultVoice || '', entries: provider.value.entries || [] }, itemVoices(o.settings(), 'provider'))
    : { voices: [] as string[], defaultVoice: '', entries: [] as VoiceEntry[] }))
  /* each engine on for the item and able to run here, with its voices: the item's own list for the engine it names */
  const itemBrowser = () => itemVoices(o.settings(), 'browser')
  const choiceFor = (k: string) => { const ib = itemBrowser(); return browserChoiceFor(siteTts, ib && (!ib.engine || ib.engine === k) ? { ...ib, engine: k } : { engine: k }, o.engineDown() || {}) }
  const engineChoices = computed(() => {
    const out: ReturnType<typeof choiceFor>[] = []
    for (const k of services.value.engines.length ? services.value.engines : [OWN_ENGINE]) {
      const c = choiceFor(k)
      if (!out.some((x) => x.engine === c.engine)) out.push(c)
    }
    return out
  })
  /* the engine that reads: the reader's choice where it is on for this item, else the first */
  const chosenEngine = ref('')
  const browserChoice = computed(() => engineChoices.value.find((c) => c.engine === chosenEngine.value) || engineChoices.value[0])
  const engineVoices = computed(() => engineChoices.value.flatMap((c) => c.voices))
  const engineEntries = computed(() => engineChoices.value.flatMap((c) => c.entries))
  const entryOf = (id: string) => browserChoice.value.entries.find((e) => e.id === id) || { id }
  const voice = ref('')   /* the provider's */
  const ownVoice = ref(remembered(voiceKeyOf(browserChoice.value.engine), browserChoice.value))   /* the engine's */
  const bothLists = computed(() => providerServes.value && canSpeak)
  const voices = computed(() => {
    const pv = providerChoice.value.voices, bv = canSpeak ? engineVoices.value : browserChoice.value.voices
    return bothLists.value ? [...pv, ...bv.filter((v) => !pv.includes(v))] : useProvider.value ? pv : bv
  })
  const entries = computed(() => {
    const be = canSpeak ? engineEntries.value : browserChoice.value.entries
    return bothLists.value ? [...providerChoice.value.entries, ...be] : useProvider.value ? providerChoice.value.entries : be
  })
  const shownVoice = computed(() => (useProvider.value ? voice.value : ownVoice.value))

  /* ---- the provider's recording of the text now read ---- */
  const base = () => String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const publicUrl = (path: string) => `${base()}/storage/v1/object/public/audio/${path}`
  const exists = (url: string) => fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false)
  const pv = reactive({ voice: '', text: '', paths: [] as string[], wholeUrl: '', made: [] as string[], asking: new Set<number>() })
  let turn = 0
  let makingFrom = -1

  function dropWhole() { if (pv.wholeUrl.startsWith('blob:')) URL.revokeObjectURL(pv.wholeUrl); pv.wholeUrl = '' }
  /* the text's parts named for the voice; what the bucket already has of its opening part found. Later parts another
     reader made are answered from the bucket by tts-speak when they come up, without the provider */
  async function findProvider() {
    const n = ++turn
    makingFrom = -1
    if (!voice.value) voice.value = remembered(VOICE_KEY, providerChoice.value)
    const v = voice.value, text = o.text(), m = provider.value?.model
    if (!text || !m) return
    const paths = await Promise.all(words.value.map(async (w) => providerPath(o.kind, o.slug(), v, await fileName(m, v, await partKey(w)))))
    if (n !== turn) return
    dropWhole()
    Object.assign(pv, { voice: v, text, paths, made: paths.map(() => ''), asking: new Set() })
    if (paths[0] && await exists(publicUrl(paths[0])) && n === turn) pv.made[0] = publicUrl(paths[0])
  }
  /* every part made: this browser joins them into one file, which the player switches to from where the reader is */
  let joiningTurn = -1
  async function joinProvider() {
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
  async function askProvider(i: number): Promise<boolean> {
    if (!supabase || !useProvider.value || pv.made[i] || pv.asking.has(i)) return !!pv.made[i]
    pv.asking.add(i)
    const n = turn
    try {
      const { data, error } = await supabase.functions.invoke('tts-speak', { body: { kind: o.kind, slug: o.slug(), voice: pv.voice, text: words.value[i] } })
      if (n !== turn) return false
      if (!error && data?.url) {
        /* tts-speak answers with the file's path; an older function's whole address is kept as it came */
        pv.made[i] = String(data.url).startsWith('/') ? base() + data.url : data.url
        void joinProvider()
        return true
      }
      if ((error as any)?.context?.status === 403) refused.value = true; else providerDown()
    } catch { if (n === turn) providerDown() }
    finally { pv.asking.delete(i) }
    return false
  }
  /* from part `from` to the end, then the parts before it: the part the reader is at (or sought to) first */
  async function makeProviderFrom(from: number) {
    makingFrom = from
    const n = words.value.length
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n
      if (makingFrom !== from || !useProvider.value) return
      if (pv.made[i] || pv.asking.has(i)) continue
      if (!(await askProvider(i))) return
    }
  }
  /* play pressed with nothing made: the first part; true once it exists, false once the provider stops being what plays */
  async function providerFirst(): Promise<boolean> {
    void makeProviderFrom(0)
    const ok = await waitFor(() => !!pv.made[0] || !!pv.wholeUrl || !useProvider.value)
    return ok && useProvider.value
  }
  function continueProvider() { const i = pv.made.findIndex((u) => !u); if (i >= 0 && !pv.wholeUrl) void makeProviderFrom(i) }
  /* one timeline for the player, from the provider's parts; null where the provider has nothing for this text yet */
  const providerTimeline = computed(() => {
    if (!useProvider.value || pv.voice !== voice.value || pv.text !== o.text() || !pv.paths.length) return null
    const spans = timelineOf(words.value.map((w, i) => ({ text: w, src: pv.made[i], making: pv.asking.has(i) })))
    if (pv.wholeUrl) return [{ src: pv.wholeUrl, seconds: spans.reduce((a, x) => a + x.seconds, 0), estimated: true }]
    return spans
  })
  const providerBusy = computed(() => useProvider.value && pv.asking.size > 0)

  /* ---- choosing a voice ---- */
  function chooseVoice(next: string) {
    if (providerServes.value && providerChoice.value.voices.includes(next)) {
      if (ownChosen.value) { ownChosen.value = false; store(OWN_CHOSEN_KEY, null) }
      if (next === voice.value && pv.voice === next) return
      voice.value = next
      store(VOICE_KEY, next)
      void findProvider()
      return
    }
    /* another engine's voice: that engine reads, in it (the caller switches its recording when the engine changes) */
    const owner = engineChoices.value.find((c) => c.voices.includes(next))
    if (!owner) return
    if (owner.engine !== browserChoice.value.engine) {
      store(voiceKeyOf(owner.engine), next)
      chosenEngine.value = owner.engine
      store(ENGINE_KEY, owner.engine)
      if (useProvider.value) { ownChosen.value = true; store(OWN_CHOSEN_KEY, '1') }
      return
    }
    if (useProvider.value) {
      /* from the provider to an engine voice: the voice first, so the engine starts in it */
      ownVoice.value = next
      store(voiceKeyOf(browserChoice.value.engine), next)
      ownChosen.value = true
      store(OWN_CHOSEN_KEY, '1')
      return
    }
    if (next === ownVoice.value) return
    ownVoice.value = next
    store(voiceKeyOf(browserChoice.value.engine), next)
    o.onOwnVoice(next)
  }
  /* the item's engine could not run here: the kit's own takes over, in its remembered or starting voice */
  watch(() => browserChoice.value.engine, (now, was) => { if (now !== was) ownVoice.value = remembered(voiceKeyOf(now), browserChoice.value) })
  /* read once the page is in the browser; from then on, another text (a new page, another mode) has its own refusal
     and its own parts. Watched from here, not at setup, so a caller may define its text after this is made */
  let unwatch: (() => void) | null = null
  function start() {
    providerOut.value = Date.now() - Number(stored(FAILED_KEY) || 0) < HOUR
    ownChosen.value = stored(OWN_CHOSEN_KEY) === '1'
    chosenEngine.value = stored(ENGINE_KEY)
    unwatch ||= watch(() => [o.slug(), o.text()] as const, () => { refused.value = false; if (useProvider.value) void findProvider() })
  }
  function stop() { turn++; makingFrom = -1; dropWhole(); if (unwatch) { unwatch(); unwatch = null } }

  return {
    canSpeak, provider, services, providerServes, useProvider, bothLists,
    providerChoice, browserChoice, entryOf, voice, ownVoice, voices, entries, shownVoice,
    findProvider, makeProviderFrom, providerFirst, continueProvider, providerTimeline, providerBusy,
    chooseVoice, start, stop,
  }
}

export function waitFor(done: () => boolean, fail: () => boolean = () => false) {
  return new Promise<boolean>((resolve) => {
    const stop = watch([done, fail], ([d, f]) => { if (d || f) { stop(); resolve(d) } }, { immediate: true, deep: true })
  })
}
