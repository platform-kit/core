<script setup lang="ts">
/*
 * An article read aloud (openspec: article-tts), in the audio embed's card: one player, one timeline over the whole
 * article (BookAudio.vue). The article's words are cut into parts (lib/chunks.ts recordingParts: a short first part,
 * then whole paragraphs), the same for both voices, so a long article starts in seconds and the reader can seek
 * anywhere in it: a part not made yet is made next.
 *
 * Which voice:
 *   - the site's speech provider, for a reader it serves (signed in, where the site says only signed-in readers are):
 *     each part asked of tts-speak in turn, from the one the reader is at, and kept in the audio bucket for every
 *     later reader, per voice; once every part is made this browser joins them into the whole (lib/join.ts, mediabunny),
 *     which plays from then on: the function makes one part per request and never joins;
 *   - else the in-browser engine (the article's, the site's, or the kit's own Supertonic — lib/engines.ts), made in this browser part by part, kept
 *     here and shared to the bucket when signed in, and joined into the whole here once every part is made. Where the
 *     provider cannot be used it starts the moment the player loads, without waiting for play (a desktop that can run
 *     it only).
 * When the provider fails — not configured, refusing, unreachable — the kit's voice takes over at the same point, the
 * failure is remembered in this browser for an hour, and the reader never sees it. The voice list is the one for the
 * voice that is playing (the provider's, or the in-browser engine's ten), the article's own where it names one, so a
 * choice there always changes what is heard. Each choice is remembered here, the two apart.
 * The operating system's voice is never used: a browser that cannot run the kit's voice and has nothing made to play
 * shows no player.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { speakable } from 'platformkit/lib/speech.js'
import { supabase } from 'platformkit/lib/supabase.js'
import { isSignedIn } from 'platformkit/lib/auth.js'
import site from '#site'
const siteTts: any = (site as any)?.tts || null
import { ttsSupported, warmFirst, loadAudiobook, loadJoin, OWN_ENGINE, browserChoiceFor, voiceListFor, itemVoices, recordingParts, timelineOf, fileName, partKey, providerPath, type VoiceEntry } from 'platformkit/modules/tts/index.js'
import BookAudio from './BookAudio.vue'

type VoiceList = { voice?: string, voices?: (string | VoiceEntry)[] }
const props = defineProps<{ slug: string, body: string, settings?: boolean | (VoiceList & { provider?: VoiceList, browser?: VoiceList & { engine?: string } }) }>()
const R = us('library').reader || {}
const A = R.article || {}
const G = R.generate || {}
const FOLDER = 'articles'

const text = computed(() => speakable(props.body))
const words = computed(() => recordingParts(text.value))
const provider = computed(() => siteTts?.provider || null)
const canSpeak = ttsSupported()

/* ---- whether the provider is what plays ---- */
const FAILED_KEY = 'pk-tts-provider-failed'
const VOICE_KEY = 'pk-tts-voice'
/* each in-browser engine's choice apart: the kit's under the key it always had */
const voiceKeyOf = (key: string) => (key === OWN_ENGINE ? 'pk-tts-browser-voice' : 'pk-tts-voice-' + key)
const HOUR = 3600 * 1000
const failedRecently = () => { try { return Date.now() - Number(localStorage.getItem(FAILED_KEY) || 0) < HOUR } catch { return false } }
const providerOut = ref(false)   /* failed in this browser within the hour: every article goes straight to the kit's voice */
const refused = ref(false)       /* this article only: the function would not speak its words (not on the site's list) */
function providerDown() { providerOut.value = true; try { localStorage.setItem(FAILED_KEY, String(Date.now())) } catch { /* private mode */ } }
/* the provider serves this reader: there is one, it is open to them, and it has not failed. It reads first; the
   in-browser engine (the article's where it names one, else the site's, else the kit's) is the fallback, and its
   voices are offered beside the provider's, so a reader may still choose one */
const providerServes = computed(() => !!provider.value && (!provider.value.authenticatedOnly || isSignedIn.value) && !providerOut.value && !refused.value)
const OWN_CHOSEN_KEY = 'pk-tts-own-chosen'
const ownChosen = ref(false)   /* the reader chose an in-browser voice while the provider serves them */
const useProvider = computed(() => providerServes.value && !(ownChosen.value && canSpeak))

/* ---- the voices: each engine's own list, the article's where it names one (the only one then), else the site's,
   else every voice the engine has (lib/voices.ts). The in-browser engine is the article's where it names one, else the
   site's, else the kit's own, and the kit's where that one cannot run here (lib/engines.ts). The list shown is the one
   for the voice that is playing ---- */
const engine = shallowRef<any>(null)   /* modules/tts/lib/audiobook.ts, loaded when first needed */
const providerChoice = computed(() => (provider.value
  ? voiceListFor({ voices: provider.value.voices || [], defaultVoice: provider.value.defaultVoice || '', entries: provider.value.entries || [] }, itemVoices(props.settings, 'provider'))
  : { voices: [] as string[], defaultVoice: '', entries: [] as VoiceEntry[] }))
const browserChoice = computed(() => browserChoiceFor(siteTts, itemVoices(props.settings, 'browser'), engine.value?.status?.down || {}))
const entryOf = (id: string) => browserChoice.value.entries.find((e) => e.id === id) || { id }
const allowedVoices = computed(() => providerChoice.value.voices)
/* the reader's last choice, where this article offers it, else the article's or the site's starting voice */
function remembered(storeKey: string, choice: { voices: string[], defaultVoice: string }) {
  let saved = ''
  try { saved = localStorage.getItem(storeKey) || '' } catch { /* private mode */ }
  return saved && choice.voices.includes(saved) ? saved : choice.defaultVoice
}
const firstVoice = () => remembered(VOICE_KEY, providerChoice.value)
const voice = ref('')                                          /* the provider's */
const ownVoice = ref(remembered(voiceKeyOf(browserChoice.value.engine), browserChoice.value))   /* the in-browser engine's */
/* both lists while the provider serves this reader and this browser can run the engine: the provider's first */
const bothLists = computed(() => providerServes.value && canSpeak)
const voices = computed(() => (bothLists.value
  ? [...allowedVoices.value, ...browserChoice.value.voices.filter((v) => !allowedVoices.value.includes(v))]
  : useProvider.value ? allowedVoices.value : browserChoice.value.voices))
const entries = computed(() => (bothLists.value
  ? [...providerChoice.value.entries, ...browserChoice.value.entries]
  : useProvider.value ? providerChoice.value.entries : browserChoice.value.entries))
const shownVoice = computed(() => (useProvider.value ? voice.value : ownVoice.value))

/* ---- the provider's recording: each part's file, made or not, and the whole once this browser has joined them ---- */
const base = () => String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
const publicUrl = (path: string) => `${base()}/storage/v1/object/public/audio/${path}`
const exists = (url: string) => fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false)
type ProviderState = { voice: string, paths: string[], wholeUrl: string, made: string[], asking: Set<number> }
const pv = reactive<ProviderState>({ voice: '', paths: [], wholeUrl: '', made: [], asking: new Set() })
let turn = 0

async function providerPaths(v: string) {
  const m = provider.value.model
  return Promise.all(words.value.map(async (w) => providerPath(FOLDER, props.slug, v, await fileName(m, v, await partKey(w)))))
}
/* the joined whole is this browser's own (an object URL): let it go when the recording it was made from does */
function dropWhole() { if (pv.wholeUrl.startsWith('blob:')) URL.revokeObjectURL(pv.wholeUrl); pv.wholeUrl = '' }
/* what the bucket already has for this voice: its opening part. Later parts another reader made are answered from the
   bucket by tts-speak when they come up, without the provider, so one request per page suffices */
async function findProvider(n: number) {
  const v = voice.value
  const paths = await providerPaths(v)
  if (n !== turn) return
  dropWhole()
  Object.assign(pv, { voice: v, paths, made: paths.map(() => ''), asking: new Set() })
  if (paths[0] && await exists(publicUrl(paths[0])) && n === turn) pv.made[0] = publicUrl(paths[0])
}
/* every part made: this browser joins them into one file (lib/join.ts, mediabunny), which the player switches to from
   where the reader is. The speech function never joins, so no request's cost grows with the article's length; the
   parts come from the bucket (and this browser's HTTP cache), and a failed join leaves the parts playing as they are */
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
/* one part from the provider; true once it is made. A refusal of this article's words falls to the kit's voice for
   this article; any other failure, for an hour */
async function askProvider(i: number): Promise<boolean> {
  if (!supabase || !useProvider.value || pv.made[i] || pv.asking.has(i)) return !!pv.made[i]
  pv.asking.add(i)
  const n = turn
  try {
    const { data, error } = await supabase.functions.invoke('tts-speak', { body: { kind: FOLDER, slug: props.slug, voice: pv.voice, text: words.value[i] } })
    if (n !== turn) return false
    if (!error && data?.url) {
      /* tts-speak answers with the file's path; an older function's whole address is kept as it came */
      pv.made[i] = String(data.url).startsWith('/') ? base() + data.url : data.url
      void joinProvider()
      return true
    }
    const status = (error as any)?.context?.status
    if (status === 403) refused.value = true; else providerDown()
  } catch { if (n === turn) providerDown() }
  finally { pv.asking.delete(i) }
  return false
}
/* from part `from` to the end, one after another, then the parts before it: the part the reader is at (or sought
   to) first. A seek starts its part at once; a request already out finishes alongside and its part is kept */
let makingFrom = -1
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

/* ---- the in-browser voice ---- */
const rec = shallowRef<any>(null)      /* the kit's voice's recording of this text: its whole name and its parts */
async function engineReady() {
  const m = engine.value || (engine.value = await loadAudiobook())
  if (!rec.value) rec.value = await m.recordingOf(text.value, entryOf(ownVoice.value), browserChoice.value.engine)
  await m.hydrate(m.hashesOf(rec.value))
  await m.probeRecording(props.slug, rec.value, FOLDER)
  return m
}
const played = computed(() => (engine.value && rec.value ? engine.value.playback(rec.value) : null))
/* the in-browser voice's part being made is heard while it is made, where this browser can play it (lib/live.ts) */
const stream = computed(() => (engine.value && !useProvider.value ? engine.value.live : null))
const hearing = () => !!stream.value?.supported && !!played.value?.list.some((s: any) => s.making && s.live)

/* ---- what the player is handed: one timeline, from whichever voice is playing ---- */
const timeline = computed(() => {
  if (useProvider.value && pv.voice === voice.value && pv.paths.length) {
    const spans = timelineOf(words.value.map((w, i) => ({ text: w, src: pv.made[i], making: pv.asking.has(i) })))
    /* the whole, at the parts' length until the player reads its own */
    if (pv.wholeUrl) return [{ src: pv.wholeUrl, seconds: spans.reduce((a, x) => a + x.seconds, 0), estimated: true }]
    return spans
  }
  return played.value ? played.value.list : []
})
/* the whole timeline from the start, at its estimated length; play with nothing made yet asks for the first part */
const started = computed(() => timeline.value.some((s: any) => s.src))
const parts = timeline

async function findRecording() {
  const n = ++turn
  if (!text.value) return
  if (!voice.value) voice.value = firstVoice()
  if (useProvider.value && voice.value) await findProvider(n)
  if (n !== turn) return
  if (!useProvider.value) await startOwnVoice()
}
/* the provider cannot be used: the kit's voice is the only way to a recording, so it starts now (what is already made,
   here or in the bucket, is found first) */
async function startOwnVoice() {
  const m = await engineReady().catch(() => null)
  if (!m || useProvider.value) return null
  if (canSpeak && played.value?.more) m.startRecording(props.slug, rec.value, '', FOLDER)
  return m
}

/* play pressed with nothing made: the first part, from the provider or the kit's voice; true once it exists */
async function makeRecording(): Promise<boolean> {
  if (useProvider.value) {
    void makeProviderFrom(0)
    if (await waitFor(() => !!pv.made[0] || !!pv.wholeUrl || !useProvider.value)) if (useProvider.value) return true
  }
  /* the provider failed (or there is none): the kit's voice, at once — or what of it is already made, where this
     browser cannot run it */
  const m = await startOwnVoice()
  if (!m) return false
  if (played.value?.queue.length || hearing()) return true
  if (!canSpeak) return false
  return waitFor(() => !!played.value?.queue.length || hearing(), () => !!played.value?.failed)
}
function waitFor(done: () => boolean, fail: () => boolean = () => false) {
  return new Promise<boolean>((resolve) => {
    const stop = watch([done, fail], ([d, f]) => { if (d || f) { stop(); resolve(d) } }, { immediate: true, deep: true })
  })
}
/* the reader is at, or sought to, a part not made yet */
function needPart(i: number) {
  if (useProvider.value) { void makeProviderFrom(i); return }
  if (engine.value && rec.value) engine.value.needPart(props.slug, rec.value, i, FOLDER, canSpeak)
}
/* playing began: the rest are made from here on, while it plays */
function continueRecording() {
  if (useProvider.value) { const i = pv.made.findIndex((u) => !u); if (i >= 0 && !pv.wholeUrl) void makeProviderFrom(i); return }
  const m = engine.value
  if (!m || !rec.value || !played.value?.more) return
  if (canSpeak) m.startRecording(props.slug, rec.value, '', FOLDER)
  else void m.fetchRecording(props.slug, rec.value, FOLDER)
}
/* the provider stopped being what plays (it failed, or the reader signed out): the in-browser voice picks up; it began to
   be what plays (the sign-in was confirmed after the page loaded, or the article's engine cannot run here): what the
   in-browser voice had waiting leaves its queue and the provider's recording is found */
watch(useProvider, (yes, was) => { if (was && !yes) void startOwnVoice(); else if (yes && !was) { if (engine.value && rec.value) engine.value.dropRecording(rec.value); void findRecording() } })

/* what the card says while a part is made */
const fill = (s: any, a: Record<string, unknown>) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (a[k] != null ? String(a[k]) : ''))
const mb = (n: number) => Math.round((n || 0) / 1048576)
const progress = computed(() => {
  if (useProvider.value) return pv.asking.size ? { text: A['generate-starting'] || '', frac: 0 } : null
  const p = played.value, t = p?.track, s = engine.value?.status
  if (!p || !p.more || !t || !s) return null
  /* how far through the whole recording: the parts made, and the pieces of the one being made */
  const frac = (p.part - 1 + (t.pieces ? t.piece / t.pieces : 0)) / p.parts
  if (t.status === 'generating') {
    /* before anything plays: the opening part's pieces; once playing: which part of how many */
    if (p.queue.length) return { text: fill(A['generate-speaking'], { i: p.part, n: p.parts }), frac }
    return t.pieces ? { text: fill(A['generate-speaking'], { i: t.piece, n: t.pieces }), frac: t.piece / t.pieces } : loadingLine(s) || { text: A['generate-starting'] || '', frac: 0 }
  }
  if (t.status === 'queued') return loadingLine(s) || { text: '', frac: 0 }
  return null
})
/* the voice itself still coming down: how far, in megabytes where the engine counts bytes */
function loadingLine(s: any) {
  const { done, total } = s.download
  if (s.phase === 'downloading') return { text: mb(total) ? fill(G.downloading, { done: mb(done), total: mb(total) }) : G.loading || '', frac: total ? done / total : 0 }
  return s.phase === 'loading' ? { text: G.loading || '', frac: 0 } : null
}

/* the player shows when there is something to play or a way to make it */
const shown = computed(() => started.value || useProvider.value || canSpeak)
const failedNote = ref('')
function unavailable() { failedNote.value = A['generate-failed'] || '' }

function rememberOwnChosen(yes: boolean) {
  ownChosen.value = yes
  try { if (yes) localStorage.setItem(OWN_CHOSEN_KEY, '1'); else localStorage.removeItem(OWN_CHOSEN_KEY) } catch { /* private mode */ }
}
function chooseVoice(next: string) {
  const isProvider = providerServes.value && allowedVoices.value.includes(next)
  if (!isProvider) {
    if (!bothLists.value || ownChosen.value) { void chooseOwnVoice(next); return }
    /* from the provider to an in-browser voice: the voice first, so the engine starts in it */
    if (!browserChoice.value.voices.includes(next)) return
    ownVoice.value = next
    try { localStorage.setItem(voiceKeyOf(browserChoice.value.engine), next) } catch { /* private mode */ }
    rememberOwnChosen(true)
    return
  }
  if (ownChosen.value) rememberOwnChosen(false)
  voice.value = next
  try { localStorage.setItem(VOICE_KEY, next) } catch { /* private mode */ }
  makingFrom = -1
  void findRecording()
}
/* another of the in-browser engine's voices: its own recording, kept apart from the others. The old one's parts still
   waiting are dropped from the engine's queue; the new one takes over in one step, so the player stays where it is
   and waits there for the part under the playhead (which the engine makes first, as for a seek) */
async function chooseOwnVoice(next: string) {
  if (!browserChoice.value.voices.includes(next) || next === ownVoice.value) return
  ownVoice.value = next
  try { localStorage.setItem(voiceKeyOf(browserChoice.value.engine), next) } catch { /* private mode */ }
  await switchRecording()
}
/* the in-browser recording for the voice and engine now chosen; the old one's waiting parts leave the queue */
async function switchRecording() {
  const next = ownVoice.value, key = browserChoice.value.engine
  const m = engine.value
  if (!m) { void startOwnVoice(); return }
  const old = rec.value
  const fresh = await m.recordingOf(text.value, entryOf(next), key)
  if (ownVoice.value !== next || browserChoice.value.engine !== key) return
  await m.hydrate(m.hashesOf(fresh))
  if (ownVoice.value !== next) return   /* chosen again meanwhile: the later choice wins */
  if (old) m.dropRecording(old)
  rec.value = fresh
  await m.probeRecording(props.slug, fresh, FOLDER)
  if (canSpeak && played.value?.more && ownVoice.value === next && !useProvider.value) m.startRecording(props.slug, fresh, '', FOLDER)
}
/* this page is read in this engine: its files come down before any other's */
watch(() => browserChoice.value.engine, (key) => { if (canSpeak) warmFirst(key) }, { immediate: true })
/* the article's engine could not run here: the kit's own takes over, in its remembered or starting voice */
watch(() => browserChoice.value.engine, (now, was) => {
  if (now === was) return
  ownVoice.value = remembered(voiceKeyOf(now), browserChoice.value)
  if (rec.value) void switchRecording()
})

onMounted(() => {
  providerOut.value = failedRecently()
  try { ownChosen.value = localStorage.getItem(OWN_CHOSEN_KEY) === '1' } catch { /* private mode */ }
  void findRecording()
})
watch(() => [props.slug, props.body] as const, () => { makingFrom = -1; refused.value = false; rec.value = null; ownVoice.value = remembered(voiceKeyOf(browserChoice.value.engine), browserChoice.value); void findRecording() })
onBeforeUnmount(() => { turn++; makingFrom = -1; dropWhole(); if (engine.value) engine.value.stop() })
</script>

<template>
  <BookAudio
    v-if="shown"
    variant="article"
    :parts="parts"
    :title="A.eyebrow || ''"
    :voices="voices"
    :entries="entries"
    :voice="shownVoice"
    :item="slug"
    :resolve-audio="makeRecording"
    :progress="progress"
    :stream="stream"
    @voice-change="chooseVoice"
    @unavailable="unavailable"
    @started="continueRecording"
    @need="needPart"
  />
  <p v-if="failedNote" class="tts-note" role="alert">{{ failedNote }}</p>
</template>

<style scoped>
.tts-note { margin: 10px 0 0; font: 12px var(--m); color: var(--ink3) }
</style>
