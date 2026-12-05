<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import '@videojs/html/video/player'
import '@videojs/html/video/skin'
import { playerOf } from '../../lib/embed.js'
import { nudgeCuedYouTubePlayback, warmProviderMedia, type ProviderMediaElement } from '../../lib/provider-media.js'
import WaveAudio from './WaveAudio.vue'
import ProviderAudio from './ProviderAudio.vue'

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
  preview: { type: Number, default: 0 },          /* a recording: seconds a reader below its bar may hear (WaveAudio) */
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
watch(() => props.src, () => { started.value = false; paused.value = true })
function onPlay() {
  started.value = true; paused.value = false
  /* a press that lands while the warm-up is still building a YouTube embed reaches it before it can take
     it: the embed sits cued (state 5), the player says playing, and the clock never moves. Until it
     moves, a cued embed is told to play through its own API. */
  if (provider.value === 'youtube') nudgeCuedYouTubePlayback(embedEl.value)
}
function onPause() { paused.value = true }
function onEnd() { paused.value = true; emit('ended') }
const covered = computed(() => provider.value === 'youtube' && started.value && paused.value)
/* the warm-up: the provider's element starts with preload "none" and is built in place — preload
   "metadata" and its load() — never replaced, since a replaced element loses a press already made on it */
const root = ref<HTMLElement | null>(null)
const embedEl = ref<ProviderMediaElement | null>(null)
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
function build() {
  const el = embedEl.value
  if (warm.value && el && !started.value) warmProviderMedia(el)
}
/* the element mounts once its provider's script is in, which may be after the warm-up asked */
watch(embedEl, build)
onMounted(() => {
  if (!root.value || typeof IntersectionObserver === 'undefined') return warmUp()
  const idle = (fn: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 1200))
  io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) idle(warmUp) })
  io.observe(root.value)
})
onBeforeUnmount(() => io?.disconnect())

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
    <video-player v-else-if="ready" :key="media.src">
      <video-skin ref="skinEl" class="vp-skin vp-frame">
        <img v-if="posterSrc" slot="poster" :src="posterSrc" :alt="title" decoding="async" @error="posterMissing" />
        <youtube-video v-if="provider === 'youtube'" ref="embedEl" :src="media.src" preload="none" playsinline :autoplay="autoplay" @play="onPlay" @pause="onPause" @ended="onEnd"></youtube-video>
        <div v-if="covered" class="vp-cover" :style="posterSrc ? { backgroundImage: 'url(' + posterSrc + ')' } : null" aria-hidden="true"></div>
        <vimeo-video v-else-if="provider === 'vimeo'" ref="embedEl" :src="media.src" preload="none" playsinline :autoplay="autoplay" @play="onPlay" @pause="onPause" @ended="onEnd"></vimeo-video>
        <video v-else :src="media.src" preload="metadata" playsinline :autoplay="autoplay" @ended="emit('ended')"></video>
      </video-skin>
    </video-player>
    <div v-else class="vp-frame vp-wait"></div>
  </div>
</template>

<style scoped>
.vp { width: 100% }
/* on the wrapper: the video skin sets outline: none !important on itself */
.vp-keyed { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px; border-radius: 16px }
.vp-skin { display: block; width: 100%; --media-accent-color: var(--accent2); --media-border-radius: 16px; --media-border-color: var(--hair); --media-font-family: inherit }
.vp-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 16px; overflow: hidden; background: #000 }
.vp-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block }
.vp-frame img[slot='poster'] { width: 100%; height: 100%; object-fit: cover }
.vp-cover { position: absolute; inset: 0; background: #000 center / cover no-repeat; pointer-events: none }
video-skin:not(:defined) { visibility: hidden }
</style>
