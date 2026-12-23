<script setup lang="ts">
/*
 * A recording read aloud: a book's chapter, or an article (openspec: article-tts). One player and ONE TIMELINE for the
 * whole text, whether it is one file or a recording in parts (`parts`: every part, made or not — its file once made,
 * its length measured or estimated from its words until then; lib/parts.ts timelineOf).
 *
 *   The timeline spans the whole length from the start; a part not yet made is drawn as a dotted run where its bars
 *   will be, so what is made shows as the waveform filling in.
 *   Seeking anywhere goes there: into a made part at once; into a part not yet made, the player asks for it (`need`,
 *   which puts that part first in what is made next), shows it is waiting, and starts at the chosen point when it exists.
 *   The next part is loaded while the current one plays, so parts follow with no gap.
 *   A part being made is heard while it is made, where the page hands over `stream` and the browser can play it
 *   (modules/tts/lib/live.ts): the player plays the part's MP3 as the engine writes it, from its first sentence, in the
 *   same element (speed, volume, clock and pause as for a file), and plays on to its end once it is finished; the
 *   saved part is the same bytes, so the next part follows as usual. Where it cannot, the player waits for the part.
 *   When the parts are joined into one file (the whole replaces them in `parts`), the player carries on from the same
 *   point in the new file.
 *
 * Played with two audio elements (the current part and the next, swapped at each part's end); the waveform is drawn on
 * a canvas from each made part's decoded peaks. A book's reader mounts it when a recording or its first part exists. An
 * article's player (ArticleTTS.vue) is the audio embed's card; with nothing made yet it may be handed `resolveAudio`,
 * which starts the recording when the reader presses play, and `unavailable` says it could not. The operating
 * system's voice is never used. Every visible word comes from content/app/ui/library.md (reader.audio).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import AudioPlayerCard from '../media/AudioPlayerCard.vue'
import VoicePicker, { preloadFlags } from './VoicePicker.vue'
import type { VoiceEntry } from 'platformkit/modules/tts/index.js'

type Span = { src: string; seconds: number; estimated?: boolean; making?: boolean; live?: string }
/* a part's live feed, played in an element (modules/tts/lib/live.ts; the page passes its read-aloud module's `live`) */
type LivePlay = { stop(): void, readonly complete: boolean }
type LiveSource = { readonly supported: boolean; play(el: HTMLAudioElement, id: string, dropped: () => void): LivePlay | null }
const props = withDefaults(defineProps<{
  src?: string
  seconds?: number
  /* the whole timeline: every part, made ('src') or not yet ('' with an estimated length; 'making' while being made) */
  parts?: Span[]
  /* the chapter's or the article's title, for the accessible name and the eyebrow */
  title?: string
  /* 'full', 'summary' or 'intro' — which words of a chapter are being read */
  kind?: string
  variant?: 'book' | 'article'
  /* the voices the reader may choose between, for whichever voice is playing, and the chosen one; entries, where given,
     say what the picker marks each with (VoicePicker.vue). The book's player shows no picker: the reader's settings do */
  voices?: string[]
  entries?: VoiceEntry[]
  voice?: string
  /* the playback speed, where the page holds it (the book's reader, in its settings); unset, the player's own button */
  rate?: number
  /* nothing made yet: start making it when play is pressed (true when the first part exists; it arrives in `parts`) */
  resolveAudio?: () => Promise<boolean>
  /* which text this is (a chapter, an article): the reader's place is kept while it stays the same */
  item?: string
  /* while a part is being made: what is happening, and how far (0–1) */
  progress?: { text: string; frac?: number } | null
  /* the parts being made, heard while they are made (spans carrying `live`) */
  stream?: LiveSource | null
}>(), {
  src: '', seconds: 0, parts: () => [], item: '', title: '', kind: 'full', variant: 'book', voices: () => [], entries: () => [], voice: '', rate: undefined, progress: null, stream: null,
})
const emit = defineEmits<{ voiceChange: [voice: string]; unavailable: []; started: []; need: [index: number] }>()

const A = (us('library').reader || {}).audio || {}
const list = computed<Span[]>(() => (props.parts.length ? props.parts : props.src ? [{ src: props.src, seconds: props.seconds }] : []))

/* ---- the timeline ---- */
const measured = reactive<Record<string, number>>({})   /* a made part's real length, once its file is read */
const lengths = computed(() => list.value.map((s) => (s.src && measured[s.src]) || s.seconds || 0))
const starts = computed(() => { let t = 0; return lengths.value.map((l) => { const s = t; t += l; return s }) })
const total = computed(() => lengths.value.reduce((a, b) => a + b, 0))
const spanAt = (t: number) => {
  const st = starts.value
  for (let i = st.length - 1; i >= 0; i--) if (t >= st[i]) return i
  return 0
}
const pos = ref(0)          /* where the reader is in the whole recording, in seconds */
const cur = ref(0)          /* the part that position is in */
const playing = ref(false)
const waiting = ref(false)  /* wants to play, at a part not made (or not loaded) yet */
const busy = ref(false)     /* resolveAudio at work */
const wantPlay = ref(true)  /* while resolveAudio works: whether to play once it has something */
const failed = ref(false)
const ended = ref(false)
const volume = ref(1)
const rate = ref(props.rate || 1)
const RATES = [1, 1.25, 1.5, 2]
const anyMade = computed(() => list.value.some((s) => !!s.src))
/* playable: something made, a way to make it, or a timeline whose parts are asked for as the reader reaches them */
const ready = computed(() => anyMade.value || !!props.resolveAudio || list.value.length > 0)

const fmt = (seconds: number) => {
  const safe = Math.max(0, Math.round(seconds || 0))
  return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0')
}
const clock = computed(() => fmt(pos.value) + ' / ' + fmt(total.value))
const eyebrow = computed(() => (props.kind === 'summary' ? A['eyebrow-summary'] : props.kind === 'intro' ? A['eyebrow-intro'] : A.eyebrow) || props.title)
/* the picker's options: the voices, in order, each with what the page knows of it */
const options = computed<VoiceEntry[]>(() => props.voices.map((id) => props.entries.find((e) => e.id === id) || { id }))
/* the settings panel's flags, fetched now so they are there when it opens */
watch(options, (list) => { if (typeof window !== 'undefined') preloadFlags(list) }, { immediate: true })

/* ---- playback: the current part's element, and the next part's, loaded ahead ---- */
let active: HTMLAudioElement | null = null
let spare: HTMLAudioElement | null = null
let activeSrc = '', spareSrc = ''
let pendingOffset = 0
let loading = false   /* a part is being loaded to play: nothing else may take the element meanwhile */
let frame = 0

function element() {
  const el = new Audio()
  el.preload = 'auto'
  el.addEventListener('loadedmetadata', () => { const src = el === active ? activeSrc : spareSrc; if (src && !src.startsWith(LIVE) && Number.isFinite(el.duration) && el.duration > 0) measured[src] = el.duration })
  el.addEventListener('ended', () => { if (el === active) onEnded() })
  el.addEventListener('error', () => {
    if (el !== active || !activeSrc) return
    /* a part heard while made that the element could not play: wait for the saved part instead */
    if (liveAt >= 0) { liveLost(); return }
    failed.value = true; playing.value = false
  })
  el.addEventListener('playing', () => { if (el === active) { playing.value = true; waiting.value = false; ended.value = false; tick(); emit('started') } })
  el.addEventListener('pause', () => { if (el === active && !el.ended) playing.value = false })
  return el
}
function apply(el: HTMLAudioElement) { el.playbackRate = rate.value; el.volume = volume.value }
const whenLoaded = (el: HTMLAudioElement) => (el.readyState >= 1 ? Promise.resolve() : new Promise<void>((r) => { el.addEventListener('loadedmetadata', () => r(), { once: true }); el.addEventListener('error', () => r(), { once: true }) }))

/* ---- a part heard while it is made ---- */
const LIVE = 'live:'
let live: LivePlay | null = null
let liveAt = -1          /* the part the element plays from its feed */
let liveWake: (() => void) | null = null   /* ends a wait for the feed's first bytes when the feed is let go */
function stopLive() { live?.stop(); live = null; liveAt = -1; liveWake?.(); liveWake = null }
/* the feed went (the part was stopped, or failed) or would not play: wait at the same point for the part */
function liveLost() {
  if (liveAt < 0 || !active) return
  const i = liveAt, at = Math.max(0, active.currentTime || 0), wanted = playing.value || waiting.value
  stopLive()
  activeSrc = ''
  active.pause(); active.removeAttribute('src'); active.load()
  playing.value = false
  cur.value = i; pendingOffset = at; pos.value = starts.value[i] + at
  waiting.value = wanted
  emit('need', i)
}
/* the feed's element at `offset` seconds into part i. It holds only the bytes made so far, and a point past them would
   land where they end, so the point waits, paused, until the bytes reach it. A part that ends short of the point (it
   ran shorter than the timeline thought) is entered at the same share of it, as a saved part is. False when the reader
   moved on meanwhile */
let reaching = 0
async function reachFeed(i: number, offset: number) {
  const el = active, mine = ++reaching
  const share = lengths.value[i] ? Math.min(1, offset / lengths.value[i]) : 0
  const here = () => !!el && el === active && liveAt === i && mine === reaching
  const end = () => (el && el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0)
  if (el && end() < offset) el.pause()
  while (here() && live && !live.complete && end() < offset + 0.25) await new Promise((r) => setTimeout(r, 250))
  if (!here() || !el) return false
  const at = end() >= offset ? offset : share * end()
  if (Math.abs(el.currentTime - at) > 0.05) el.currentTime = at
  return true
}
/* part i from its feed, `offset` seconds in */
async function playFeed(i: number, offset: number, play: boolean) {
  const s = list.value[i]
  if (!active || !spare || !s || !s.live || !props.stream) return false
  if (liveAt === i && live) {
    /* already following it: only the point and the playing */
    cur.value = i; pos.value = starts.value[i] + offset
    waiting.value = play
    if (!(await reachFeed(i, offset))) return true
    if (play) await active.play().catch(() => { waiting.value = false })
    return true
  }
  stopLive()
  spare.pause(); active.pause()
  const id = s.live
  const got = props.stream.play(active, id, () => { if (liveAt === i) liveLost() })
  if (!got) return false
  live = got; liveAt = i; activeSrc = LIVE + id
  cur.value = i; pos.value = starts.value[i] + offset
  apply(active)
  failed.value = false
  waiting.value = play
  loading = true
  try {
    await Promise.race([whenLoaded(active), new Promise<void>((r) => { liveWake = r })])
    liveWake = null
    if (!active || liveAt !== i) return true
    if (!(await reachFeed(i, offset))) return true
    if (play) await active.play().catch(() => { waiting.value = false })
  } finally { loading = false }
  return true
}

/* part i from `offset` seconds into it; playing if asked. A part not made yet: asked for, and waited on */
async function load(i: number, offset: number, play: boolean) {
  if (!active || !spare) return
  const s = list.value[i]
  cur.value = i
  pos.value = starts.value[i] + offset
  /* being made: heard from its feed, and the parts after it asked for next (asked first: the wait for the feed may end
     with the reader somewhere else) */
  if (s && !s.src && s.live && play && props.stream?.supported) {
    emit('need', i)
    if (await playFeed(i, offset, play)) return
  }
  if (!s || !s.src) {
    if (liveAt >= 0) { stopLive(); activeSrc = '' }
    active.pause()
    pendingOffset = offset
    waiting.value = play
    emit('need', i)
    return
  }
  /* how far into the part, as a share of it: its real length may differ from the one the timeline had for it */
  const share = lengths.value[i] ? Math.min(1, offset / lengths.value[i]) : 0
  if (activeSrc !== s.src) {
    stopLive()
    if (spareSrc === s.src) { [active, spare] = [spare, active]; [activeSrc, spareSrc] = [spareSrc, activeSrc] }
    else { active.pause(); active.src = s.src; activeSrc = s.src }
  }
  spare.pause()
  apply(active)
  failed.value = false
  waiting.value = play
  loading = true
  try {
    await whenLoaded(active)
    if (!active || activeSrc !== s.src) return   /* moved on while it loaded */
    const real = Number.isFinite(active.duration) && active.duration > 0 ? active.duration : 0
    const at = real ? share * real : offset
    if (Math.abs(active.currentTime - at) > 0.05) active.currentTime = at
    if (play) await active.play().catch(() => { waiting.value = false })
  } finally { loading = false }
  ahead()
}
/* the next made part, loaded while this one plays */
function ahead() {
  const next = list.value[cur.value + 1]
  if (!spare || !next || !next.src || spareSrc === next.src) return
  spare.src = next.src; spareSrc = next.src; spare.load()
}
function onEnded() {
  if (cur.value < list.value.length - 1) { void load(cur.value + 1, 0, true); return }
  playing.value = false; ended.value = true
  pos.value = total.value
}
/* the playhead while playing, every frame */
function tick() {
  cancelAnimationFrame(frame)
  const step = () => {
    if (!active || !playing.value) return
    pos.value = starts.value[cur.value] + active.currentTime
    draw()
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}

async function toggle() {
  if (playing.value || waiting.value) { active?.pause(); playing.value = false; waiting.value = false; return }
  if (busy.value) { wantPlay.value = !wantPlay.value; return }
  if (!anyMade.value) {
    /* nothing made and no way to ask for it here: wait at the reader's place for its part, which is asked for (need) */
    if (!props.resolveAudio) { const i = spanAt(pos.value); await load(i, Math.max(0, pos.value - starts.value[i]), true); return }
    busy.value = true; wantPlay.value = true
    try {
      if (await props.resolveAudio()) { await nextTick(); if (wantPlay.value) { const i = spanAt(pos.value); await load(i, Math.max(0, pos.value - starts.value[i]), true) } }
      else emit('unavailable')
    } finally { busy.value = false }
    return
  }
  if (ended.value || pos.value >= total.value - 0.05) { ended.value = false; await load(0, 0, true); return }
  const i = spanAt(pos.value)
  await load(i, Math.max(0, pos.value - starts.value[i]), true)
}
function seek(t: number) {
  const to = Math.max(0, Math.min(total.value, t))
  const i = spanAt(to)
  ended.value = false
  void load(i, to - starts.value[i], playing.value || waiting.value)
}
function nextRate() { setRate(RATES[(RATES.indexOf(rate.value) + 1) % RATES.length]) }
function setRate(r: number) {
  rate.value = r
  if (active) apply(active)
  if (spare) apply(spare)
}
/* the page's speed (the book's reader settings), applied at once to what is playing */
watch(() => props.rate, (r) => { if (r && r !== rate.value) setRate(r) })
function setVolume(value: number) {
  volume.value = Math.max(0, Math.min(1, value))
  if (active) apply(active)
  if (spare) apply(spare)
}
function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
  if (event.key === ' ') { event.preventDefault(); toggle() }
}

/* the parts changed: a part waited for arrived, the next became loadable, or the parts were joined into the whole.
   The reader stays at the same point in the recording, in whichever file now holds it. */
watch(() => list.value.map((s) => s.src || (s.live ? LIVE + s.live : '')).join('\n'), () => {
  if (!active) return
  /* the part heard while made is finished: the element plays its feed, the same bytes as the saved part, to the end */
  if (liveAt >= 0 && list.value[liveAt]?.src) activeSrc = list.value[liveAt].src
  /* waiting on a part: that part, by its place (the estimated lengths before it may have changed meanwhile) */
  const i = waiting.value ? cur.value : spanAt(pos.value), s = list.value[i]
  const offset = waiting.value ? pendingOffset : Math.max(0, pos.value - starts.value[i])
  /* waiting on a part that is now being made: heard from its feed */
  if (s && !s.src && s.live && waiting.value && liveAt !== i && props.stream?.supported) { void load(i, offset, true); ahead(); void decodeMissing(); draw(); rippleLoop(); return }
  /* playing, and the part under the playhead has no file now (another voice was chosen): wait there for it */
  if (s && !s.src && playing.value && !waiting.value && liveAt !== i) void load(i, offset, true)
  else if (s && s.src && s.src !== activeSrc && (playing.value || waiting.value)) void load(i, offset, true)
  /* not playing: the element lets go of the file it had, and a failure that file had goes with it (a ready-made file
     missing from the store, replaced by a service's parts once the reader's sign-in is known) */
  else if (s && s.src !== activeSrc && !playing.value && !loading && liveAt !== i) { cur.value = i; activeSrc = ''; failed.value = false; if (active) { active.removeAttribute('src'); active.load() } }
  ahead()
  void decodeMissing()
  draw()
  rippleLoop()
})
/* another text altogether (another chapter, another article): back to its start. Another voice of the same text, or a
   ready-made file in place of its parts, keeps the reader's place */
watch(() => props.item, (a, b) => {
  if (a === b) return
  pos.value = 0; cur.value = 0; ended.value = false
})

/* ---- the waveform: one canvas over the whole timeline ---- */
const box = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const PEAKS_PER_SECOND = 40
const peaks = reactive<Record<string, Float32Array>>({})
let peakMax = 0
let decoding = false
let resize: ResizeObserver | null = null
let observer: MutationObserver | null = null
let dragging = false

async function decodeMissing() {
  if (decoding || typeof OfflineAudioContext === 'undefined') return
  decoding = true
  try {
    for (const s of list.value) {
      if (!s.src || peaks[s.src]) continue
      const bytes = await fetch(s.src).then((r) => r.arrayBuffer()).catch(() => null)
      if (!bytes) continue
      const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes).catch(() => null)
      if (!audio) continue
      const data = audio.getChannelData(0), per = Math.max(1, Math.floor(audio.sampleRate / PEAKS_PER_SECOND))
      const out = new Float32Array(Math.ceil(data.length / per))
      for (let b = 0; b < out.length; b++) { let m = 0; for (let k = b * per, e = Math.min(data.length, k + per); k < e; k++) { const v = Math.abs(data[k]); if (v > m) m = v } out[b] = m }
      for (const v of out) if (v > peakMax) peakMax = v
      peaks[s.src] = out
      if (!measured[s.src]) measured[s.src] = audio.duration
      draw()
    }
  } finally { decoding = false }
  /* parts made while this ran */
  if (list.value.some((s) => s.src && !peaks[s.src])) void decodeMissing()
}

function colours() {
  const styles = getComputedStyle(box.value?.closest('.wa, .ba, .apc') || document.documentElement)
  return {
    wave: styles.getPropertyValue('--pgink2').trim() || styles.getPropertyValue('--ink').trim() || '#888',
    progress: styles.getPropertyValue('--accent2').trim() || styles.getPropertyValue('--accent').trim() || '#0b6e6e',
  }
}
const HEIGHT = computed(() => (props.variant === 'article' ? 64 : 36))
const BAR = computed(() => (props.variant === 'article' ? 3 : 2))
const GAP = 2

/* the loudest moment between two times, 0–1; -1 where the part is not made, -2 where it is being made; null where it
   is made but not read yet */
function level(t0: number, t1: number): number | null {
  let m = 0, any = false
  for (let i = spanAt(t0); i < list.value.length && starts.value[i] < t1; i++) {
    const s = list.value[i]
    if (!s.src) return s.making ? -2 : -1
    const p = peaks[s.src]
    if (!p) return null
    const a = Math.max(0, Math.floor((t0 - starts.value[i]) * PEAKS_PER_SECOND)), b = Math.min(p.length, Math.ceil((t1 - starts.value[i]) * PEAKS_PER_SECOND))
    for (let k = a; k < Math.max(b, a + 1) && k < p.length; k++) { if (p[k] > m) m = p[k]; any = true }
  }
  return any ? m / (peakMax || 1) : 0
}
function draw() {
  const c = canvas.value
  if (!c || !box.value) return
  const w = box.value.clientWidth, h = HEIGHT.value, dpr = window.devicePixelRatio || 1
  if (!w) return
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
  const g = c.getContext('2d')
  if (!g) return
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  const col = colours(), T = total.value || 1, bar = BAR.value, step = bar + GAP, n = Math.max(1, Math.floor(w / step))
  const played = (pos.value / T) * w
  const now = performance.now(), still = reduceMotion()
  for (let k = 0; k < n; k++) {
    const x = k * step, t0 = (k / n) * T, t1 = ((k + 1) / n) * T
    const v = level(t0, t1)
    const done = x + bar <= played
    g.fillStyle = done ? col.progress : col.wave
    if (v === -2) {
      /* being made: low bars in a slow ripple that runs along the stretch, so it reads as work in progress; still,
         and a little brighter than the dots, where the reader asks for less motion */
      const amp = still ? 0.1 : 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(now / 260 - x / 14))
      const bh = Math.max(2, amp * h)
      g.globalAlpha = still ? 0.55 : 0.4 + 0.25 * (amp / 0.16)
      g.beginPath()
      ;(g as any).roundRect ? (g as any).roundRect(x, (h - bh) / 2, bar, bh, bar / 2) : g.rect(x, (h - bh) / 2, bar, bh)
      g.fill()
    } else if (v === -1) {
      /* not made yet: a dot on the line where its bars will be */
      g.globalAlpha = 0.35
      g.fillRect(x, h / 2 - 1, bar, 2)
    } else {
      const amp = v === null ? 0.12 : Math.max(0.04, v)
      const bh = Math.max(2, amp * h)
      g.globalAlpha = v === null ? 0.45 : 1
      g.beginPath()
      ;(g as any).roundRect ? (g as any).roundRect(x, (h - bh) / 2, bar, bh, bar / 2) : g.rect(x, (h - bh) / 2, bar, bh)
      g.fill()
    }
  }
  g.globalAlpha = 1
  g.fillStyle = col.progress
  g.fillRect(Math.min(w - 1, played), 0, 1, h)
}
watch([pos, total, () => props.variant], () => { if (!playing.value) draw() })

/* while a part is being made its stretch ripples: drawn every frame then (the playhead's own loop does it while
   playing), and not at all where the reader asks for less motion */
const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const making = computed(() => list.value.some((s) => s.making && !s.src))
let ripple = 0
function rippleLoop() {
  cancelAnimationFrame(ripple)
  if (!making.value || reduceMotion()) { draw(); return }
  const step = () => {
    if (!making.value) { draw(); return }
    if (!playing.value) draw()
    ripple = requestAnimationFrame(step)
  }
  ripple = requestAnimationFrame(step)
}
watch(making, rippleLoop)

/* clicking or dragging on the waveform seeks; while dragging the playhead follows, and the seek happens on release */
const timeAt = (e: PointerEvent) => { const r = canvas.value!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total.value }
function down(e: PointerEvent) { if (!total.value) return; dragging = true; canvas.value?.setPointerCapture(e.pointerId); pos.value = timeAt(e); draw() }
function move(e: PointerEvent) { if (!dragging) return; pos.value = timeAt(e); draw() }
function up(e: PointerEvent) { if (!dragging) return; dragging = false; seek(timeAt(e)) }
function seekKey(e: KeyboardEvent) {
  const by = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0
  if (by) { e.preventDefault(); seek(pos.value + by) }
  else if (e.key === 'Home') { e.preventDefault(); seek(0) }
  else if (e.key === 'End') { e.preventDefault(); seek(total.value - 0.5) }
}

onMounted(() => {
  active = element(); spare = element()
  observer = new MutationObserver(() => draw())
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look'] })
  resize = new ResizeObserver(() => draw())
  if (box.value) resize.observe(box.value)
  if (list.value[0]?.src) { activeSrc = list.value[0].src; active.src = activeSrc; apply(active) }
  ahead()
  void decodeMissing()
  draw()
  rippleLoop()
})
watch(box, (el) => { if (el && resize) { resize.observe(el); draw() } })
onBeforeUnmount(() => {
  cancelAnimationFrame(frame); cancelAnimationFrame(ripple)
  stopLive()
  for (const el of [active, spare]) if (el) { el.pause(); el.removeAttribute('src'); el.load() }
  active = spare = null
  observer?.disconnect(); resize?.disconnect()
})
</script>

<template>
  <AudioPlayerCard
    v-if="variant === 'article'"
    :title="title"
    :now="pos"
    :total="total"
    :playing="playing || waiting || (busy && wantPlay)"
    :ready="ready"
    :rate="rate"
    :volume="volume"
    :locked="false"
    :preview="0"
    :error="failed ? (A.failed || '') : ''"
    :lock="{}"
    :visual="false"
    :visual-on="false"
    :visual-switch="false"
    @toggle="toggle"
    @step-rate="nextRate"
    @volume-change="setVolume"
    @key-down="onKey"
  >
    <!-- the voice, in the player's settings (the cog above the volume): which voices are offered, and a fallback to
         another engine, change nothing on the card itself; the reader just hears it begin -->
    <template v-if="voices.length > 1" #settings>
      <div class="tts-settings-h">{{ A.voice || 'Voice' }}</div>
      <VoicePicker inline class="tts-settings-voices" :options="options" :model-value="voice" :disabled="busy" :label="A.voice || 'Voice'" @update:model-value="emit('voiceChange', $event)" />
    </template>
    <template #timeline>
      <div v-if="list.length" class="tts-timeline">
        <div ref="box" class="wa-wave ba-wave tts-wave" role="slider" tabindex="0" :aria-label="title" :aria-valuemin="0" :aria-valuemax="Math.round(total)" :aria-valuenow="Math.round(pos)" :aria-valuetext="clock" @keydown="seekKey">
          <canvas ref="canvas" :style="{ height: HEIGHT + 'px' }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" />
        </div>
        <div v-if="progress && (waiting || busy || !anyMade)" class="tts-making" role="status">
          <span class="tts-making-line">{{ progress.text }}</span>
        </div>
      </div>
      <div v-else-if="progress" class="tts-making" role="status">
        <span class="tts-making-line">{{ progress.text }}</span>
        <span class="tts-making-bar"><i :class="{ pulse: !progress.frac }" :style="{ width: Math.round((progress.frac || 0) * 100) + '%' }" /></span>
      </div>
      <div v-else ref="box" class="wa-wave ba-wave tts-wave"><canvas ref="canvas" :style="{ height: HEIGHT + 'px' }" /></div>
    </template>
  </AudioPlayerCard>

  <div v-else class="ba" :class="{ playing: playing || waiting, ready, failed }" role="region" :aria-label="(A.aria || 'Listen') + ': ' + title">
    <button type="button" class="ba-play" :disabled="!ready || failed" :aria-label="playing || waiting ? A.pause : A.play" @click="toggle">
      <svg v-if="!(playing || waiting)" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M6 4.5v11l9-5.5z" fill="currentColor"/></svg>
      <svg v-else viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M6 4.5h3v11H6zM11 4.5h3v11h-3z" fill="currentColor"/></svg>
    </button>
    <div class="ba-body">
      <div class="ba-line">
        <span class="ba-eyebrow">{{ eyebrow }}</span>
        <span v-if="failed" class="ba-time">{{ A.failed }}</span>
        <span v-else class="ba-time">{{ clock }}</span>
      </div>
      <div ref="box" class="ba-wave tts-wave" role="slider" tabindex="0" :aria-label="title" :aria-valuemin="0" :aria-valuemax="Math.round(total)" :aria-valuenow="Math.round(pos)" :aria-valuetext="clock" @keydown="seekKey">
        <canvas ref="canvas" :style="{ height: HEIGHT + 'px' }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.tts-settings-h { font: 10px var(--m); letter-spacing: .15em; text-transform: uppercase; color: var(--ink2); margin: 2px 2px 8px }
.tts-settings-voices :deep(.vp-list) { grid-template-columns: 1fr; padding: 1px; border: 0; background: none }
/* two rows: the eyebrow line above, and the play button, waveform and speed on one row below it, so the buttons centre
   on the waveform itself however tall the line above grows (a voice picker in it) */
.ba { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-areas: ". line" "play wave"; align-items: center; column-gap: 14px; row-gap: 2px; width: 100%; max-width: 660px; margin: 0 auto; padding: 10px 22px 0 }
.ba-play { grid-area: play }
.ba-play { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; flex: none; color: var(--pg); background: var(--pgink); border: 0; border-radius: 50%; cursor: pointer; transition: transform .12s }
.ba-play:hover:not(:disabled) { transform: scale(1.05) }
.ba-play:disabled { opacity: .35; cursor: default }
.ba-body { display: contents }
.ba-line { grid-area: line; min-width: 0; display: flex; justify-content: space-between; align-items: center; gap: 10px }
.ba-eyebrow { font-family: var(--m); font-size: 9.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--pgink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.ba-time { font-family: var(--m); font-size: 11px; color: var(--pgink2); font-variant-numeric: tabular-nums; white-space: nowrap }
.ba-wave { width: 100%; cursor: pointer }
.ba > .ba-body > .ba-wave { grid-area: wave; min-width: 0 }
.tts-wave { position: relative; display: block; width: 100%; outline: none; touch-action: none }
.tts-wave:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent2, var(--accent, currentColor)) 55%, transparent); border-radius: 4px }
.tts-wave canvas { display: block; width: 100%; cursor: pointer }
/* the voice, in the card's top row beside the time: the card's own type and hairline */
.tts-timeline { display: grid; gap: 6px; width: 100% }
/* the recording being made: one line and a thin bar where the waveform will be */
.tts-making { display: grid; gap: 8px; width: 100%; font: 11px var(--m); color: inherit }
.tts-making-line { opacity: .75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.tts-making-bar { position: relative; display: block; height: 4px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, currentColor 14%, transparent) }
.tts-making-bar i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: var(--accent2, var(--accent, currentColor)); transition: width .3s }
.tts-making-bar i.pulse { width: 30% !important; animation: tts-slide 1.4s ease-in-out infinite }
@keyframes tts-slide { from { left: -30% } to { left: 100% } }
@media (prefers-reduced-motion: reduce) { .tts-making-bar i.pulse { animation: none; left: 0 } }
@media (max-width: 480px) { .ba { column-gap: 10px; padding: 8px 16px 0 } }
</style>
