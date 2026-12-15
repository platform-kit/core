<script setup lang="ts">
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount, onErrorCaptured, type Component } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { matteRatio } from 'platformkit/lib/media-matte.js'
import { supabase } from 'platformkit/lib/supabase.js'
import { CAPTION_RENDERERS } from '#site/media-renderers'
import { playerOf } from '../../lib/embed.js'
import { CaptionLookupError, retryCaptions, LEAD_LOWER, authoredTrack, bridgeOverlayTracks, displayCue, type OverlayPick, overlayCaptionsWanted, loadCaptionTrack, isEnglishCode, suppressProviderCaptions, type CaptionInvoke, type CaptionTrack } from '../../lib/media-captions.js'
import CaptionLayer from './CaptionLayer.vue'
import { nudgeCuedYouTubePlayback, warmProviderMedia, type ProviderMediaElement } from '../../lib/provider-media.js'
import { createVideoPreviewController, type PreviewVideoElement, type VideoPreviewController } from '../../lib/video-preview.js'
import WaveAudio from './WaveAudio.vue'
import ProviderAudio from './ProviderAudio.vue'
import VideoPreviewGate from './VideoPreviewGate.vue'

/*
 * THE SITE'S PLAYER: every video or recording the theme shows a reader to play — an article's,
 * a wiki entry's or a doc's featured media, an ad's, the Video section, the hero's `player` visual.
 * Video.js 10 (the successor to vidstack, which its makers retired): a hosted file, a YouTube or a
 * Vimeo address plays inside the player's own skin and controls, never the provider's iframe
 * player; a Loom address keeps Loom's embed, the one provider Video.js has no media for.
 *
 * A YouTube or Vimeo player is warmed before the reader presses play: built once the player is on
 * screen and the page is idle, or at once when the pointer or focus reaches it — built on the click
 * instead, the press waited ~5s for the provider's script and frame. Until then nothing is fetched
 * from the provider but the poster (the page's, else its still). YouTube plays from youtube.com, not
 * its privacy-enhanced domain, which refuses some videos (error 151). Native audio is shown in a solid card with a
 * seek bar by default; a standalone track may opt into its wavesurfer waveform.
 */
const props = defineProps({
  src: { type: String, required: true },
  poster: { type: String, default: '' },
  title: { type: String, default: '' },
  audio: { type: Boolean, default: false },
  audioOnly: { type: Boolean, default: false },
  /* a matte: the video's own aspect ratio, framed in black inside the player (lib/media-track.ts, matteRatio) */
  matte: { type: [Number, String], default: null },
  waveform: { type: Boolean, default: false },
  autoplay: { type: Boolean, default: false },
  preview: { type: Number, default: 0 },          /* maximum preview for gated native audio, video, or audio-style provider media */
  lock: { type: Object, default: () => ({}) },    /* the words of its lock: { heading, subtitle, cta } */
  captions: { type: Object, default: null },      /* the track's caption settings: { mode, language?, renderer?, src?, options? }; provider captions when absent */
  visualizer: { type: Object, default: null },    /* an audio track's visualizer setting: { background, video?, options? } */
  visualizerSwitch: { type: Boolean, default: true },   /* false in a playlist, whose bar carries the Visualizer switch */
})
const emit = defineEmits<{
  ended: []
  unlock: []
  progress: [{ currentTime: number; duration: number; ratio: number }]
}>()

const media = computed(() => playerOf(props.src))
const provider = computed(() => media.value?.provider || '')

/* the player's elements are defined once a player is on the page: the library is a third of a megabyte that no page
   needs before it is on screen. Until then <video-player> and <video-skin> are plain elements around the <video>, and
   every step that needs them waits for their definition (customElements.whenDefined) */
const playerDefined = () => Promise.all([import('@videojs/html/video/player'), import('@videojs/html/video/skin')])
/* THE PROVIDER'S ELEMENT COMES AFTER THE PLAYER, never beside it. A <youtube-video> or <vimeo-video> finds its player by
   asking up the page when it is defined (a context request), and only a defined <video-player> answers. Loaded side by
   side, a provider element that arrived first asked nobody: the player had no media, and its play button threw
   StoreError NO_TARGET and played nothing (build/media-player.e2e.mts). Registered only when a page needs one. */
const ready = ref(false)
async function register() {
  await playerDefined()
  if (provider.value === 'youtube') await import('@videojs/html/media/youtube-video')
  else if (provider.value === 'vimeo') await import('@videojs/html/media/vimeo-video')
  ready.value = true
}
onMounted(register)
watch(provider, () => { ready.value = false; register() })

/* the poster: the page's, else the provider's stills in order, falling back when one is missing */
const at = ref(0)
watch(() => props.src, () => { at.value = 0 })
const posters = computed(() => (props.poster ? [props.poster] : media.value?.thumb || []))
const posterSrc = computed(() => posters.value[at.value] || '')
function posterMissing() { if (at.value < posters.value.length - 1) at.value += 1 }
/* YouTube draws its own title, channel and play button over the frame whenever it is paused, and no
   player parameter turns that off any more (showinfo is gone) — so once a YouTube video has started,
   a pause lays the poster back over the frame; the skin's controls stay above it */
const started = ref(false)
const paused = ref(true)
const videoLocked = ref(false)
watch(() => props.src, () => {
  started.value = false
  paused.value = true
  videoPreview?.dispose()
  videoPreview = null
  videoLocked.value = false
})
function onPlay() {
  if (videoLocked.value) {
    if (embedEl.value && !embedEl.value.paused) embedEl.value.pause()
    return
  }
  if (props.preview && embedEl.value && embedEl.value.currentTime >= props.preview) {
    if (videoPreview) videoPreview.lock()
    else {
      videoLocked.value = true
      if (!embedEl.value.paused) embedEl.value.pause()
    }
    return
  }
  started.value = true; paused.value = false
  /* a press that lands while the warm-up is still building a YouTube embed reaches it before it can take
     it: the embed sits cued (state 5), the player says playing, and the clock never moves. Until it
     moves, a cued embed is told to play through its own API. */
  if (provider.value === 'youtube') nudgeCuedYouTubePlayback(embedEl.value)
}
function onPause() { paused.value = true }
function onEnd() { paused.value = true; if (!videoLocked.value) emit('ended') }
function reportProgress(currentTime: number, duration: number) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0
  const safeTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0
  const ratio = safeDuration > 0 ? Math.max(0, Math.min(1, safeTime / safeDuration)) : 0
  emit('progress', { currentTime: safeTime, duration: safeDuration, ratio })
}
const covered = computed(() => provider.value === 'youtube' && started.value && paused.value && !videoLocked.value)
/* the warm-up: the provider's element starts with preload "none" and is built in place — preload
   "metadata" and its load() — never replaced, since a replaced element loses a press already made on it */
const root = ref<HTMLElement | null>(null)
type StandardVideoElement = ProviderMediaElement & PreviewVideoElement & {
  duration: number
  playbackRate: number
  play(): Promise<void>
}
const embedEl = ref<StandardVideoElement | null>(null)
let videoPreview: VideoPreviewController | null = null
let markerMedia: StandardVideoElement | null = null
const warm = ref(false)
/* a ring while the keyboard is in the player. Its focus sits inside the skin's shadow root, where the page's own
   :focus-visible never reaches, so the innermost focused element is asked instead */
const keyed = ref(false)
function onFocusIn() {
  let a: Element | null = document.activeElement
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
  keyed.value = !!a?.matches(':focus-visible')
  warmUp()
}
let io: IntersectionObserver | null = null
function warmUp() {
  io?.disconnect(); io = null
  if (warm.value) return
  warm.value = true
  build()
}
function bindVideoPreview(media: StandardVideoElement | null) {
  bindVideoPreviewMarker(media)
  videoPreview?.dispose()
  videoPreview = null
  videoLocked.value = false
  if (!media || !props.preview) return
  videoPreview = createVideoPreviewController(media, props.preview, () => {
    videoLocked.value = true
    paused.value = true
  })
}
function releaseVideoPreview() {
  const resume = videoPreview?.release() ?? false
  videoPreview = null
  videoLocked.value = false
  updateVideoPreviewMarker()
  if (!resume || !embedEl.value) return
  void embedEl.value.play().catch((reason: unknown) => {
    console.error('Video playback could not resume after access was granted:', reason)
  })
}
function updateVideoPreviewMarker() {
  const skin = skinEl.value as HTMLElement | null
  if (!skin) return
  const duration = embedEl.value?.duration ?? 0
  const visible = props.preview > 0 && Number.isFinite(duration) && duration > props.preview
  const position = visible ? (props.preview / duration) * 100 : 100
  skin.style.setProperty('--video-preview-marker-position', `${position}%`)
  skin.style.setProperty('--video-preview-marker-opacity', visible ? '1' : '0')
  skin.style.setProperty('--video-preview-marker-color', 'var(--accent2, var(--accent))')
  skin.style.setProperty('--video-preview-veil', 'color-mix(in srgb, var(--paper) 62%, transparent)')
}
function bindVideoPreviewMarker(media: StandardVideoElement | null) {
  if (markerMedia) {
    markerMedia.removeEventListener('loadedmetadata', updateVideoPreviewMarker)
    markerMedia.removeEventListener('durationchange', updateVideoPreviewMarker)
  }
  markerMedia = media
  if (markerMedia) {
    markerMedia.addEventListener('loadedmetadata', updateVideoPreviewMarker)
    markerMedia.addEventListener('durationchange', updateVideoPreviewMarker)
  }
  updateVideoPreviewMarker()
}
watch(() => props.preview, (preview) => {
  if (preview) bindVideoPreview(embedEl.value)
  else releaseVideoPreview()
})
function build() {
  const el = embedEl.value
  if (warm.value && el && !started.value) warmProviderMedia(el)
}
/* the element mounts once its provider's script is in, which may be after the warm-up asked */
watch(embedEl, (media) => {
  bindVideoPreview(media)
  build()
})
onMounted(() => {
  if (!root.value || typeof IntersectionObserver === 'undefined') return warmUp()
  const idle = (fn: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 1200))
  io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) idle(warmUp) })
  io.observe(root.value)
})
onBeforeUnmount(() => {
  io?.disconnect()
  videoPreview?.dispose()
  bindVideoPreviewMarker(null)
})

/* THE CENTRE PLAY BUTTON IN THE CONTROL BAR'S GLASS. The skin fills it with the accent colour, forced (!important) inside
   its own shadow root, where the page's styles never reach; a solid disc then hides whatever the poster says behind it.
   So one sheet is added to that shadow root, after the skin's own, giving the button the bar's surface: white at 10%, a
   16px blur, the same hairline ring. The skin's rules sit in cascade layers, where its !important outranks any unlayered
   one, so the sheet sets the two colours the button reads (--media-primary and its foreground) on the button itself. */
const skinEl = ref<any>(null)
let GLASS: CSSStyleSheet | null = null
function glassOf() {
  if (GLASS || typeof CSSStyleSheet === 'undefined') return GLASS
  try {
    GLASS = new CSSStyleSheet()
    GLASS.replaceSync(`.video-controls-center-play {
  --media-primary: rgb(255 255 255 / .1); --media-primary-foreground: #fff;
  -webkit-backdrop-filter: blur(16px) saturate(1.25); backdrop-filter: blur(16px) saturate(1.25);
  box-shadow: 0 0 0 1px rgb(255 255 255 / .18), 0 1px 3px rgb(0 0 0 / .15), 0 8px 24px -8px rgb(0 0 0 / .35);
}
    .video-controls-time-slider::before {
      content: ''; position: absolute; z-index: 3; top: 50%; left: var(--video-preview-marker-position, 100%); right: 0;
      height: 8px; transform: translateY(-50%); border-left: 1px dashed var(--video-preview-marker-color, transparent);
      background: var(--video-preview-veil, transparent); opacity: var(--video-preview-marker-opacity, 0); pointer-events: none;
    }
@media (hover: hover) { .video-controls-center-play:hover { --media-primary: rgb(255 255 255 / .2) } }`)
  } catch { GLASS = null }
  return GLASS
}
watch(skinEl, async (el) => {
  if (!el || typeof customElements === 'undefined') return
  await customElements.whenDefined('video-skin')
  requestAnimationFrame(() => {
    const sr = el.shadowRoot, sheet = glassOf()
    if (sr && sheet && !sr.adoptedStyleSheets.includes(sheet)) sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet]
    updateVideoPreviewMarker()
  })
})
const loomSrc = computed(() => media.value?.src + (props.autoplay ? '?autoplay=1' : ''))

/*
 * CUSTOM CAPTIONS (openspec: media-captions). Only a YouTube or Vimeo video track whose frontmatter says
 * `captions: { mode: custom }`; every other track keeps the provider's captions untouched. The cues come
 * from the media-captions function once the player warms; while they show, the provider's own captions
 * are off, and a failed lookup, a failed renderer or the reader's choice puts them back. The reader's
 * choice (a language, or the player's captions) is kept per source.
 */
const C = us('library').media.captions
const matte = computed(() => matteRatio(props.matte))
const wantsCaptions = computed(() => overlayCaptionsWanted(props.captions, provider.value) && !props.audio && !props.audioOnly)
const choiceKey = computed(() => 'pk-captions:' + props.src)
function savedChoice(): { custom: boolean, language: string, off?: boolean } | null {
  try { const v = JSON.parse(localStorage.getItem(choiceKey.value) || 'null'); return v && typeof v.custom === 'boolean' && typeof v.language === 'string' ? v : null } catch { return null }
}
const saved = typeof localStorage === 'undefined' ? null : savedChoice()
const captionCustom = ref(saved ? saved.custom : true)
const captionLanguage = ref(saved?.language || (props.captions as any)?.language || '')
const captionsOff = ref(!!saved?.off)
/* the reader has picked captions for this source, here or on an earlier visit */
let chosen = !!saved
const captionTrack = shallowRef<CaptionTrack | null>(null)
const captionState = ref<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
const rendererFailed = ref(false)
const time = ref(0)
const reducedMotion = ref(false)
const renderer = computed<Component>(() => {
  const key = (props.captions as any)?.renderer
  return (key && (CAPTION_RENDERERS as Record<string, Component>)[key]) || CaptionLayer
})
const customActive = computed(() => wantsCaptions.value && captionCustom.value && captionState.value === 'ready' && !rendererFailed.value && !!captionTrack.value)
const captionCues = computed(() => captionTrack.value?.cues || [])
const rendererOptions = computed(() => ((props.captions as any)?.options as Record<string, unknown>) || {})
/* no line until the video has played (started, above): a loaded, paused video shows its picture, not its first caption */
const activeCue = computed(() => (customActive.value && started.value && !videoLocked.value ? displayCue(captionTrack.value!.cues, time.value, reducedMotion.value ? 0 : LEAD_LOWER, props.preview) : null))
const captionOptions = computed(() => (captionTrack.value?.availableLanguages.length ? captionTrack.value.availableLanguages : captionTrack.value ? [{ code: captionTrack.value.language, label: captionTrack.value.language }] : []))

let lookup = 0
let unmounted = false
onBeforeUnmount(() => { unmounted = true })
async function loadCaptions() {
  if (import.meta.env.SSR) return   /* captions are fetched by the reader's browser, never into the built page */
  /* fetched whichever the reader chose: the menu needs the languages to offer a way back from the player's captions */
  if (!wantsCaptions.value) return
  const ask = ++lookup
  captionState.value = 'loading'
  try {
    /* an authored WebVTT file first (one language), then the caption function */
    const authored = !captionLanguage.value || captionLanguage.value === ((props.captions as any)?.language || 'en').toLowerCase() ? await authoredTrack(props.captions as any) : null
    if (ask !== lookup) return
    if (authored) { captionTrack.value = authored; captionState.value = 'ready'; return }
    if (!supabase) throw new CaptionLookupError('provider_not_configured')
    /* asked again until it answers, while this is still the lookup wanted (retryCaptions) */
    const invoke = supabase.functions.invoke.bind(supabase.functions) as CaptionInvoke, language = captionLanguage.value || undefined
    const track = await retryCaptions(() => loadCaptionTrack(invoke, props.src, language), { live: () => ask === lookup && !unmounted })
    if (ask !== lookup) return
    /* ON BY DEFAULT ONLY IN ENGLISH. A track nobody chose, in another language, is offered in the menu but not shown:
       a reader never meets a caption in a language they did not pick (an authored track, the site's own, is above) */
    if (!language && !chosen && !isEnglishCode(track.language)) { captionCustom.value = false; captionsOff.value = true }
    captionTrack.value = track
    captionState.value = 'ready'
  } catch (reason) {
    if (ask !== lookup) return
    console.error('Custom captions are unavailable; the player keeps its own captions:', reason instanceof CaptionLookupError ? reason.code : reason)
    captionState.value = 'unavailable'
  }
}
watch([warm, wantsCaptions], ([w, want]) => { if (w && want && captionState.value === 'idle') loadCaptions() }, { immediate: true })
function chooseCaptions(value: string) {
  rendererFailed.value = false
  if (value === '__provider') captionCustom.value = false
  else {
    captionCustom.value = true
    const changed = value !== (captionTrack.value?.language || captionLanguage.value)
    captionLanguage.value = value
    if (changed || captionState.value !== 'ready') loadCaptions()
  }
  captionsOff.value = false
  saveChoice()
}
function saveChoice() {
  chosen = true
  try { localStorage.setItem(choiceKey.value, JSON.stringify({ custom: captionCustom.value, language: captionLanguage.value, off: captionsOff.value })) } catch { /* private mode: the choice lasts the page */ }
}

/*
 * THE PLAYER'S OWN CC BUTTON (lib/media-captions.ts, bridgeOverlayTracks). Once the overlay's languages are known
 * and the embed is up, they join the player's caption menu beside the provider's own tracks, and what the reader
 * picks there is the choice. A provider whose list takes no new tracks (Vimeo) keeps the menu under the frame.
 */
const bridged = ref(false)
let unbridge: (() => void) | null = null
function onBridgePick(pick: OverlayPick) {
  if (pick === '__off') { captionCustom.value = false; captionsOff.value = true; saveChoice(); return }
  if (pick === '__provider') { captionCustom.value = false; captionsOff.value = false; saveChoice(); return }
  chooseCaptions(pick)
}
function bridge() {
  unbridge?.(); unbridge = null; bridged.value = false
  const el = embedEl.value as (StandardVideoElement & { textTracks?: unknown; readyState?: number }) | null
  if (!el || !wantsCaptions.value || captionState.value !== 'ready' || !captionTrack.value) return
  const selected: OverlayPick = captionsOff.value ? '__off' : captionCustom.value ? (captionLanguage.value || captionTrack.value.language) : '__provider'
  unbridge = bridgeOverlayTracks(el.textTracks as any, captionOptions.value, { selected, providerLabel: (label) => label + ' (' + C.provider + ')', onPick: onBridgePick })
  bridged.value = !!unbridge
}
/* after the embed has its metadata: the provider's own first sync then keeps the reader's choice rather than resetting it */
watch([embedEl, captionState], ([el, state]) => {
  if (!el || state !== 'ready') return
  const target = el as unknown as HTMLMediaElement
  if ((target.readyState || 0) >= 1) bridge()
  else target.addEventListener('loadedmetadata', () => bridge(), { once: true })
}, { immediate: true })
onBeforeUnmount(() => unbridge?.())
/* a site renderer that throws is dropped for this track, and the provider's captions come back */
onErrorCaptured((err) => {
  if (!customActive.value) return
  console.error('The caption renderer failed; the player keeps its own captions:', err)
  rendererFailed.value = true
  return false
})

/* the provider's captions off while custom cues show */
let restoreProvider: (() => void) | null = null
watch([customActive, embedEl, bridged], ([on, el, inMenu]) => {
  restoreProvider?.(); restoreProvider = null
  if (on && el && !inMenu) restoreProvider = suppressProviderCaptions((el as any).textTracks)
})

/* the playback clock: the element's own events, and a frame loop while it plays so a cue changes on time */
let clockEl: StandardVideoElement | null = null
let frame = 0
function tick() { if (clockEl) time.value = clockEl.currentTime || 0 }
function loop() { tick(); frame = requestAnimationFrame(loop) }
function startLoop() { if (!frame && customActive.value) frame = requestAnimationFrame(loop) }
function stopLoop() { if (frame) cancelAnimationFrame(frame); frame = 0; tick() }
const CLOCK_EVENTS: Array<[string, () => void]> = [['timeupdate', tick], ['seeked', tick], ['seeking', tick], ['playing', startLoop], ['pause', stopLoop], ['ended', stopLoop]]
watch([embedEl, wantsCaptions], ([el, want]) => {
  if (clockEl) for (const [e, f] of CLOCK_EVENTS) clockEl.removeEventListener(e, f)
  stopLoop()
  clockEl = want ? el : null
  if (clockEl) { for (const [e, f] of CLOCK_EVENTS) clockEl.addEventListener(e, f); tick() }
})
watch(customActive, (on) => { if (on && clockEl && !clockEl.paused) startLoop(); else if (!on) stopLoop() })
let motion: MediaQueryList | null = null
const onMotion = () => { reducedMotion.value = !!motion?.matches }
onMounted(() => {
  if (typeof matchMedia === 'undefined') return
  motion = matchMedia('(prefers-reduced-motion: reduce)'); onMotion()
  motion.addEventListener('change', onMotion)
})
onBeforeUnmount(() => {
  restoreProvider?.()
  stopLoop()
  if (clockEl) for (const [e, f] of CLOCK_EVENTS) clockEl.removeEventListener(e, f)
  motion?.removeEventListener('change', onMotion)
})

let progressEl: StandardVideoElement | null = null
function emitVideoProgress() {
  if (!progressEl || props.audio) return
  reportProgress(progressEl.currentTime || 0, progressEl.duration || 0)
}
const VIDEO_PROGRESS_EVENTS: Array<[string, () => void]> = [
  ['timeupdate', emitVideoProgress],
  ['seeked', emitVideoProgress],
  ['loadedmetadata', emitVideoProgress],
  ['durationchange', emitVideoProgress],
  ['ended', emitVideoProgress],
]
watch(embedEl, (el) => {
  if (progressEl) for (const [event, fn] of VIDEO_PROGRESS_EVENTS) progressEl.removeEventListener(event, fn)
  progressEl = el
  if (!progressEl || props.audio) return
  for (const [event, fn] of VIDEO_PROGRESS_EVENTS) progressEl.addEventListener(event, fn)
  emitVideoProgress()
})
watch(() => props.audio, () => emitVideoProgress())
onBeforeUnmount(() => {
  if (!progressEl) return
  for (const [event, fn] of VIDEO_PROGRESS_EVENTS) progressEl.removeEventListener(event, fn)
})
</script>

<template>
  <div v-if="media" ref="root" class="vp" :class="{ 'vp-audio': audio, 'vp-keyed': keyed }" @pointerenter="warmUp" @focusin="onFocusIn" @focusout="keyed = false" @touchstart.passive="warmUp">
    <WaveAudio v-if="audio" :src="media.src" :title="title" :autoplay="autoplay" :waveform="waveform" :preview="preview" :lock="lock" :visualizer="visualizer" :visualizer-switch="visualizerSwitch" :captions="captions" @ended="emit('ended')" @unlock="emit('unlock')" @progress="emit('progress', $event)" />
    <ProviderAudio
      v-else-if="audioOnly && (provider === 'youtube' || provider === 'vimeo') && ready"
      :key="media.src"
      :src="media.src"
      :provider="provider"
      :title="title"
      :autoplay="autoplay"
      :preview="preview"
      :lock="lock"
      :visualizer="visualizer"
      :visualizer-switch="visualizerSwitch"
      :captions="captions"
      @ended="emit('ended')"
      @unlock="emit('unlock')"
      @progress="emit('progress', $event)"
    />
    <div v-else-if="provider === 'loom'" class="vp-frame">
      <iframe :src="loomSrc" :title="title" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div>
    <template v-else-if="ready">
      <video-player :key="media.src" :inert="videoLocked || undefined" :aria-hidden="videoLocked ? 'true' : undefined">
        <video-skin ref="skinEl" class="vp-skin vp-frame" :style="preview > 0 ? { '--media-controls-before-start': 'visible' } : undefined" :inert="videoLocked || undefined" :aria-hidden="videoLocked ? 'true' : undefined">
          <img v-if="posterSrc" slot="poster" :src="posterSrc" :alt="title" decoding="async" @error="posterMissing" />
          <youtube-video v-if="provider === 'youtube'" ref="embedEl" :src="media.src" preload="none" playsinline :autoplay="autoplay" :inert="videoLocked || undefined" :aria-hidden="videoLocked ? 'true' : undefined" @play="onPlay" @pause="onPause" @ended="onEnd"></youtube-video>
          <vimeo-video v-else-if="provider === 'vimeo'" ref="embedEl" :src="media.src" preload="none" playsinline :autoplay="autoplay" @play="onPlay" @pause="onPause" @ended="onEnd"></vimeo-video>
          <video v-else ref="embedEl" :src="media.src" preload="metadata" playsinline :autoplay="autoplay" @play="onPlay" @pause="onPause" @ended="onEnd"></video>
          <div v-if="matte" class="vp-matte" :style="{ '--matte': matte }" aria-hidden="true"><div class="vp-matte-window"></div></div>
          <div v-if="covered" class="vp-cover" :style="posterSrc ? { backgroundImage: 'url(' + posterSrc + ')' } : null" aria-hidden="true"></div>
          <component
            :is="renderer"
            v-if="customActive && !videoLocked"
            class="vp-captions"
            :cue="activeCue"
            :cues="captionCues"
            :time="time"
            :playing="!paused"
            :language="captionTrack?.language || ''"
            :languages="captionTrack?.availableLanguages || []"
            :reduced-motion="reducedMotion"
            :options="rendererOptions"
          />
        </video-skin>
      </video-player>
      <Transition name="video-gate" appear>
        <VideoPreviewGate v-if="videoLocked" class="vp-video-gate" :lock="lock" @unlock="emit('unlock')" />
      </Transition>
    </template>
    <div v-else class="vp-frame vp-wait"></div>
  </div>
</template>

<style scoped>
.vp { position: relative; width: 100% }
/* on the wrapper: the video skin sets outline: none !important on itself */
.vp-keyed { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px; border-radius: 16px }
.vp-skin { display: block; width: 100%; --media-accent-color: var(--accent2); --media-border-radius: 16px; --media-border-color: var(--hair); --media-font-family: inherit }
.vp-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 16px; overflow: hidden; background: #000 }
.vp-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block }
.vp-frame img[slot='poster'] { width: 100%; height: 100%; object-fit: cover }
.vp-cover { position: absolute; inset: 0; background: #000 center / cover no-repeat; pointer-events: none }
.vp :deep(video-player[aria-hidden='true']) { pointer-events: none }
video-skin:not(:defined) { visibility: hidden }
/* the matte: a window at the video's ratio, fitted inside whatever shape the frame has (fullscreen included);
   everything outside it is black. Over the picture and its poster, under the captions and the controls */
/* the skin stacks its poster above the media (no z-index), its control backdrop at 10, title 20, controls 30 */
.vp-matte { position: absolute; inset: 0; z-index: 4; overflow: hidden; pointer-events: none; container-type: size }
.vp-skin .vp-captions { z-index: 5 }
.vp-matte-window {
  position: absolute; inset: 0; margin: auto;
  width: min(100cqw, 100cqh * var(--matte)); height: min(100cqh, 100cqw / var(--matte));
  box-shadow: 0 0 0 100vmax #000;
}
</style>
