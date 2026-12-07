/*
 * THE AUDIO VISUALIZER'S STATE, shared by the hosted and the provider audio players (openspec: media-captions).
 * Offered only on a track with a `visualizer` setting, and shown there unless the reader has switched it off;
 * that one choice is kept on this browser and shared by every player and switch on the page. Its captions load the first time it is shown (an authored file, else the caption function,
 * else none). A hosted file on the site's own origin is read by an analyser so the scene can follow it; nothing
 * else is captured, and nothing is asked of the reader.
 */
import { computed, onBeforeUnmount, onMounted, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { LEAD_CENTER, displayCue, sameOrigin, visualizerCaptions, visualizerOf, type CaptionInvoke, type CaptionSettings, type CaptionTrack } from './media-captions.js'

const CHOICE = 'pk-visualizer'
interface Clock { currentTime: number }

/* on unless switched off: one value for the page, so the playlist's switch and a player's agree */
export const visualizerChoice = ref((() => { try { return typeof localStorage === 'undefined' || localStorage.getItem(CHOICE) !== 'off' } catch { return true } })())
export function setVisualizerChoice(shown: boolean) {
  visualizerChoice.value = shown
  try { localStorage.setItem(CHOICE, shown ? 'on' : 'off') } catch { /* the choice lasts the page */ }
}

/* an element can be routed into Web Audio only once, so its source node is kept for its life */
const SOURCES = new WeakMap<HTMLMediaElement, { context: AudioContext; analyser: AnalyserNode }>()

export function useVisualizer(opts: {
  src: () => string
  settings: () => unknown
  captions: () => CaptionSettings | null | undefined
  clock: () => Clock | null
  playing: Ref<boolean>
  locked: Ref<boolean>
  preview: () => number
  hosted?: () => HTMLMediaElement | null
}) {
  const settings = computed(() => visualizerOf(opts.settings()))
  const offered = computed(() => !!settings.value)
  const on = computed(() => offered.value && visualizerChoice.value)
  const track = shallowRef<CaptionTrack | null>(null)
  const analyser = shallowRef<AnalyserNode | null>(null)
  const time = ref(0)
  const reducedMotion = ref(false)
  let loadedFor = ''
  let disposed = false
  onScopeDispose(() => { disposed = true })

  async function loadCaptions() {
    if (import.meta.env.SSR) return   /* fetched in the reader's browser, never during the server render */
    const src = opts.src()
    if (loadedFor === src) return
    loadedFor = src
    track.value = null
    const invoke = supabase ? (supabase.functions.invoke.bind(supabase.functions) as CaptionInvoke) : null
    /* asked again until it answers, while this track is still the one shown (retryCaptions) */
    const got = await visualizerCaptions(src, opts.captions(), invoke, fetch, { live: () => !disposed && opts.src() === src && loadedFor === src })
    if (opts.src() === src) track.value = got
  }
  function connect() {
    const el = opts.hosted?.()
    if (!el || analyser.value || !sameOrigin(el.currentSrc || el.src || opts.src())) return
    try {
      let routed = SOURCES.get(el)
      if (!routed) {
        const context = new AudioContext()
        const node = context.createAnalyser()
        node.fftSize = 256
        node.smoothingTimeConstant = 0.8
        context.createMediaElementSource(el).connect(node)
        node.connect(context.destination)
        routed = { context, analyser: node }
        SOURCES.set(el, routed)
      }
      if (routed.context.state === 'suspended') void routed.context.resume()
      analyser.value = routed.analyser
    } catch (reason) {
      console.error('The visualizer could not read this audio; it follows the clock instead:', reason)
    }
  }
  function toggle() { setVisualizerChoice(!visualizerChoice.value) }
  watch([on, () => opts.src()], ([shown]) => { if (shown && offered.value) void loadCaptions() }, { immediate: true })
  /* the audio graph starts on a press of play, which is the gesture an AudioContext needs */
  watch([on, opts.playing], ([shown, playing]) => { if (shown && playing) connect() })
  watch(() => opts.src(), () => { analyser.value = null })

  /* no line until the recording has played */
  const started = ref(false)
  watch(opts.playing, (p) => { if (p) started.value = true })
  watch(() => opts.src(), () => { started.value = false })
  let frame = 0
  const tick = () => { const c = opts.clock(); if (c) time.value = c.currentTime || 0; frame = requestAnimationFrame(tick) }
  watch([on, opts.playing], ([shown, playing]) => {
    cancelAnimationFrame(frame); frame = 0
    const c = opts.clock(); if (c) time.value = c.currentTime || 0
    if (shown && playing) frame = requestAnimationFrame(tick)
  })
  let motion: MediaQueryList | null = null
  const onMotion = () => { reducedMotion.value = !!motion?.matches }
  onMounted(() => {
    if (typeof matchMedia === 'undefined') return
    motion = matchMedia('(prefers-reduced-motion: reduce)'); onMotion()
    motion.addEventListener('change', onMotion)
  })
  onBeforeUnmount(() => { cancelAnimationFrame(frame); motion?.removeEventListener('change', onMotion) })

  const cue = computed(() => (on.value && started.value && track.value && !opts.locked.value ? displayCue(track.value.cues, time.value, reducedMotion.value ? 0 : LEAD_CENTER, opts.preview()) : null))
  return { settings, offered, on, toggle, track, analyser, time, cue, reducedMotion }
}
