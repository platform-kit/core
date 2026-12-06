<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import CaptionLayer from './CaptionLayer.vue'
import { analyserLevels, createScene, type Scene } from '../../lib/visualizer-scene.js'
import type { CaptionCue, CaptionLanguage, VisualizerSettings } from '../../lib/media-captions.js'

/*
 * THE AUDIO VISUALIZER'S FRAME (openspec: media-captions): above the audio controls, the scene or the track's
 * looping background video, the active caption centred over it. The audio stays where it is; this only shows.
 * A browser that refuses WebGL gets the theme's colours as a still ground, never an empty frame.
 */
const props = withDefaults(defineProps<{
  settings: VisualizerSettings
  cue: CaptionCue | null
  cues?: CaptionCue[]
  time?: number
  playing?: boolean
  language?: string
  languages?: CaptionLanguage[]
  reducedMotion?: boolean
  analyser?: AnalyserNode | null
  title?: string
}>(), { cues: () => [], time: 0, playing: false, language: '', languages: () => [], reducedMotion: false, analyser: null, title: '' })

const V = us('library').media.visualizer
const stage = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const backdrop = ref<HTMLVideoElement | null>(null)
const still = ref(false)
const full = ref(false)
let scene: Scene | null = null
const buffer = new Uint8Array(128)

/* the theme's six visualizer colours (--viz-1 … --viz-6, tokens.css) as RGB. Each is painted on a pixel and read
   back, so any colour a look writes (oklch, a mix, a hex) arrives the same; a token a theme leaves out falls
   back to the accent. */
function colors(): [number, number, number][] {
  const host = stage.value || document.documentElement
  const css = getComputedStyle(host)
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const accent = css.getPropertyValue('--accent').trim() || '#d9593f'
  const out: [number, number, number][] = []
  for (let i = 1; i <= 6; i++) {
    const value = css.getPropertyValue('--viz-' + i).trim() || accent
    if (!pixel) { out.push([0.85, 0.4, 0.3]); continue }
    pixel.clearRect(0, 0, 1, 1); pixel.fillStyle = '#000'; pixel.fillStyle = value; pixel.fillRect(0, 0, 1, 1)
    const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data
    out.push([r / 255, g / 255, b / 255])
  }
  return out
}
function mount() {
  scene?.dispose(); scene = null
  if (props.settings.background === 'video' || !canvas.value) return
  const palette = colors()
  scene = createScene(canvas.value, {
    colors: palette,
    levels: () => (props.analyser && props.playing ? analyserLevels(props.analyser, buffer) : null),
    playing: () => props.playing,
    reducedMotion: () => props.reducedMotion,
  })
  still.value = !scene
}
/* the background video plays while the audio does */
watch([() => props.playing, backdrop], ([playing, el]) => {
  if (!el) return
  if (playing && !props.reducedMotion) void el.play().catch(() => {})
  else el.pause()
})
watch(() => props.settings.background, () => requestAnimationFrame(mount))

function toggleFull() {
  if (!stage.value) return
  if (document.fullscreenElement) void document.exitFullscreen()
  else void stage.value.requestFullscreen?.().catch((reason: unknown) => console.error('Fullscreen was refused:', reason))
}
const onFull = () => { full.value = document.fullscreenElement === stage.value }
onMounted(() => { mount(); document.addEventListener('fullscreenchange', onFull) })
onBeforeUnmount(() => { scene?.dispose(); document.removeEventListener('fullscreenchange', onFull) })
</script>

<template>
  <div ref="stage" class="viz" :class="{ 'viz-still': still, 'viz-full': full }">
    <video
      v-if="settings.background === 'video' && settings.video"
      ref="backdrop"
      class="viz-video"
      :src="settings.video"
      muted
      loop
      playsinline
      preload="auto"
      aria-hidden="true"
      tabindex="-1"
    ></video>
    <canvas v-else ref="canvas" class="viz-scene" aria-hidden="true"></canvas>
    <CaptionLayer placement="center" :cue="cue" :cues="cues" :time="time" :playing="playing" :language="language" :languages="languages" :reduced-motion="reducedMotion" />
    <button type="button" class="viz-full-btn" :aria-label="full ? V['exit-fullscreen'] : V.fullscreen" :title="full ? V['exit-fullscreen'] : V.fullscreen" @click="toggleFull">
      <svg v-if="!full" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
      <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
    </button>
  </div>
</template>

<style scoped>
.viz {
  position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; isolation: isolate;
  border-radius: 16px; background: #060608; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .06);
}
.viz-scene, .viz-video { position: absolute; inset: 0; width: 100%; height: 100%; display: block; object-fit: cover }
.viz-video { filter: brightness(.72) saturate(1.05) }
/* WebGL refused: the theme's colours, still */
.viz-still {
  background:
    radial-gradient(60% 70% at 30% 35%, color-mix(in srgb, var(--accent) 55%, transparent), transparent 70%),
    radial-gradient(55% 65% at 72% 68%, color-mix(in srgb, var(--accent2, var(--accent)) 45%, transparent), transparent 70%),
    #060608;
}
.viz-full { border-radius: 0; aspect-ratio: auto }
.viz-full-btn {
  position: absolute; z-index: 2; top: 10px; right: 10px; display: grid; place-items: center; width: 44px; height: 44px;
  border: 0; border-radius: 999px; color: #fff; cursor: pointer;
  background: rgb(255 255 255 / .1); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
  box-shadow: 0 0 0 1px rgb(255 255 255 / .16); opacity: .7; transition: opacity 160ms ease, background 160ms ease, transform 120ms ease;
}
.viz:hover .viz-full-btn, .viz-full-btn:focus-visible { opacity: 1 }
@media (hover: hover) { .viz-full-btn:hover { background: rgb(255 255 255 / .2) } }
.viz-full-btn:active { transform: scale(.94) }
.viz-full-btn:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 2px }
@media (max-width: 600px) { .viz { border-radius: 14px; aspect-ratio: 4 / 3 } }
</style>
