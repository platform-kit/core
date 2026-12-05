<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import '@videojs/html/video/player'
import '@videojs/html/video/skin'
import { playerOf } from '../../lib/embed.js'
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
  waveform: { type: Boolean, default: false },
  autoplay: { type: Boolean, default: false },
  preview: { type: Number, default: 0 },          /* maximum preview for gated native audio, video, or audio-style provider media */
  lock: { type: Object, default: () => ({}) },    /* the words of its lock: { heading, subtitle, cta } */
})
const emit = defineEmits(['ended', 'unlock'])

const media = computed(() => playerOf(props.src))
const provider = computed(() => media.value?.provider || '')

/* the provider's media elements are registered only when a page needs one */
const ready = ref(false)
async function register() {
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
</script>

<template>
  <div v-if="media" ref="root" class="vp" :class="{ 'vp-audio': audio, 'vp-keyed': keyed }" @pointerenter="warmUp" @focusin="onFocusIn" @focusout="keyed = false" @touchstart.passive="warmUp">
    <WaveAudio v-if="audio" :src="media.src" :title="title" :autoplay="autoplay" :waveform="waveform" :preview="preview" :lock="lock" @ended="emit('ended')" @unlock="emit('unlock')" />
    <ProviderAudio
      v-else-if="audioOnly && (provider === 'youtube' || provider === 'vimeo') && ready"
      :key="media.src"
      :src="media.src"
      :provider="provider"
      :title="title"
      :autoplay="autoplay"
      :preview="preview"
      :lock="lock"
      @ended="emit('ended')"
      @unlock="emit('unlock')"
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
          <div v-if="covered" class="vp-cover" :style="posterSrc ? { backgroundImage: 'url(' + posterSrc + ')' } : null" aria-hidden="true"></div>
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
</style>
