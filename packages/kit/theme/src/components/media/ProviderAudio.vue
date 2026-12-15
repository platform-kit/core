<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { nudgeCuedYouTubePlayback, warmProviderMedia, type ProviderMediaElement } from '../../lib/provider-media.js'
import { previewPositionFor, previewVolumeAt, previewVolumeFor } from '../../lib/media-track.js'
import AudioPlayerCard from './AudioPlayerCard.vue'
import MediaVisualizer from './MediaVisualizer.vue'
import { useVisualizer } from '../../lib/use-visualizer.js'
import AudioProgress from './AudioProgress.vue'

interface AudioProviderElement extends ProviderMediaElement {
  currentTime: number
  duration: number
  error: { message?: string } | null
  paused: boolean
  volume: number
  playbackRate: number
  play(): Promise<void>
  pause(): void
}

const props = defineProps({
  src: { type: String, required: true },
  provider: { type: String, required: true },
  title: { type: String, default: '' },
  autoplay: { type: Boolean, default: false },
  preview: { type: Number, default: 0 },
  lock: { type: Object, default: () => ({}) },
  visualizer: { type: Object, default: null },   /* the track's visualizer setting (openspec: media-captions) */
  visualizerSwitch: { type: Boolean, default: true },   /* false in a playlist, whose bar carries the switch */
  captions: { type: Object, default: null },
})
const emit = defineEmits<{
  ended: []
  unlock: []
  progress: [{ currentTime: number; duration: number; ratio: number }]
}>()

const mediaEl = ref<AudioProviderElement | null>(null)
const playing = ref(false)
const ready = ref(false)
const locked = ref(false)
const error = ref('')
const now = ref(0)
const total = ref(0)
const volume = ref(1)
const RATES = [1, 1.25, 1.5, 2]
const rate = ref(1)
let previewSeekPending = false
const viz = useVisualizer({
  src: () => props.src,
  settings: () => props.visualizer,
  captions: () => props.captions as any,
  clock: () => mediaEl.value,
  playing,
  locked,
  preview: () => props.preview,
})
function reportProgress(currentTime: number, duration: number) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0
  const safeTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0
  const ratio = safeDuration > 0 ? Math.max(0, Math.min(1, safeTime / safeDuration)) : 0
  emit('progress', { currentTime: safeTime, duration: safeDuration, ratio })
}

function updateMetadata() {
  const media = mediaEl.value
  if (!media) return
  if (Number.isFinite(media.duration) && media.duration > 0) total.value = media.duration
  reportProgress(now.value, total.value)
  ready.value = true
}
function updateTime() {
  const media = mediaEl.value
  if (!media) return
  const time = Number.isFinite(media.currentTime) ? media.currentTime : 0
  now.value = locked.value && props.preview ? props.preview : time
  reportProgress(now.value, total.value)
  if (!locked.value) hold(time)
}
function onPlay() {
  if (props.preview && mediaEl.value && mediaEl.value.currentTime >= props.preview - 0.05) {
    previewSeekPending = false
    lockAtPreview()
    return
  }
  playing.value = true
  if (props.provider === 'youtube') nudgeCuedYouTubePlayback(mediaEl.value)
}
function onPause() { playing.value = false }
function onEnded() {
  if (mediaEl.value?.error) { onError(); return }
  playing.value = false
  reportProgress(total.value, total.value)
  emit('ended')
}
function onError() {
  const providerError = mediaEl.value?.error
  error.value = providerError?.message || 'This audio could not be loaded.'
  console.error('Provider audio playback failed:', providerError || props.provider)
  playing.value = false
  ready.value = true
}
function attach(media: AudioProviderElement | null) {
  if (!media) return
  media.addEventListener('loadedmetadata', updateMetadata)
  media.addEventListener('durationchange', updateMetadata)
  media.addEventListener('canplay', updateMetadata)
  media.addEventListener('timeupdate', updateTime)
  media.addEventListener('volumechange', onVolumeChange)
  media.addEventListener('play', onPlay)
  media.addEventListener('pause', onPause)
  media.addEventListener('ended', onEnded)
  media.addEventListener('error', onError)
  updateMetadata()
  updateTime()
  if (props.autoplay) play()
}
function detach(media: AudioProviderElement | null) {
  if (!media) return
  media.removeEventListener('loadedmetadata', updateMetadata)
  media.removeEventListener('durationchange', updateMetadata)
  media.removeEventListener('canplay', updateMetadata)
  media.removeEventListener('timeupdate', updateTime)
  media.removeEventListener('volumechange', onVolumeChange)
  media.removeEventListener('play', onPlay)
  media.removeEventListener('pause', onPause)
  media.removeEventListener('ended', onEnded)
  media.removeEventListener('error', onError)
  media.pause()
}
function play() {
  const media = mediaEl.value
  if (!media || locked.value) return
  error.value = ''
  warmProviderMedia(media)
  void media.play().catch((reason: unknown) => {
    error.value = 'This audio could not be played.'
    console.error('Provider audio playback failed:', reason)
  })
}
function warmUp() { warmProviderMedia(mediaEl.value) }
function toggle() {
  if (locked.value) return
  if (!mediaEl.value) {
    error.value = 'The audio player is not ready.'
    return
  }
  if (mediaEl.value.paused) play()
  else mediaEl.value.pause()
}
function seek(value: number) {
  const media = mediaEl.value
  if (!media) return
  if (props.preview && value >= props.preview) {
    previewSeekPending = media.currentTime < props.preview - 0.05
    lockAtPreview()
    return
  }
  previewSeekPending = false
  const position = previewPositionFor(value, total.value, props.preview)
  media.currentTime = position
  now.value = position
}
function skip(seconds: number) {
  const media = mediaEl.value
  if (!media) return
  seek(media.currentTime + seconds)
}
function stepRate() {
  rate.value = RATES[(RATES.indexOf(rate.value) + 1) % RATES.length]
  if (!mediaEl.value) return
  try {
    mediaEl.value.playbackRate = rate.value
  } catch (reason) {
    error.value = 'Playback speed is unavailable for this source.'
    console.error('Provider playback-rate change failed:', reason)
  }
}
function onVolumeChange() {
  const media = mediaEl.value
  if (!media || locked.value) return
  const gain = previewVolumeAt(media.currentTime, props.preview)
  if (gain > 0) volume.value = Math.max(0, Math.min(1, media.volume / gain))
}
function setVolume(value: number) {
  volume.value = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  const media = mediaEl.value
  if (!media) return
  media.volume = previewVolumeFor(volume.value, media.currentTime, props.preview)
}
function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return
  if (event.key === ' ') { event.preventDefault(); toggle() }
  else if (event.key === 'ArrowRight') { event.preventDefault(); skip(10) }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); skip(-10) }
}
function hold(time: number) {
  const media = mediaEl.value
  if (!media || locked.value) return
  if (!props.preview) { if (media.volume !== volume.value) media.volume = volume.value; return }
  const left = props.preview - time
  const targetVolume = previewVolumeFor(volume.value, time, props.preview)
  if (Math.abs(media.volume - targetVolume) > 0.01) media.volume = targetVolume
  if (left <= 0) { previewSeekPending = false; lockAtPreview() }
}
function lockAtPreview() {
  const media = mediaEl.value
  if (!media || !props.preview) return
  if (!media.paused && !media.error) media.pause()
  now.value = props.preview
  playing.value = false
  locked.value = true
}

watch(() => props.preview, (preview, previous) => {
  if (preview) { hold(now.value); return }
  locked.value = false
  const media = mediaEl.value
  if (media) media.volume = volume.value
  if (previous && now.value >= previous - 0.05) {
    if (previewSeekPending && media && media.currentTime < previous - 0.05) {
      previewSeekPending = false
      media.addEventListener('seeked', play, { once: true })
      media.currentTime = previous
    } else {
      previewSeekPending = false
      play()
    }
  }
})
onMounted(() => attach(mediaEl.value))
onBeforeUnmount(() => detach(mediaEl.value))
</script>

<template>
  <div class="provider-audio" @pointerenter="warmUp" @focusin="warmUp" @touchstart.passive="warmUp">
    <div class="provider-audio-source" aria-hidden="true">
      <video-player>
        <video-skin>
          <youtube-video v-if="provider === 'youtube'" ref="mediaEl" :src="src" preload="none" playsinline />
          <vimeo-video v-else ref="mediaEl" :src="src" preload="none" playsinline />
        </video-skin>
      </video-player>
    </div>
    <AudioPlayerCard
      class="provider-audio-card"
      :title="title"
      :now="now"
      :total="total"
      :playing="playing"
      :ready="ready"
      :rate="rate"
      :volume="volume"
      :locked="locked"
      :preview="preview"
      :error="error"
      :lock="lock"
      @toggle="toggle"
      @step-rate="stepRate"
      @volume-change="setVolume"
      @unlock="emit('unlock')"
      :visual="viz.offered.value"
      :visual-on="viz.on.value"
      :visual-switch="visualizerSwitch"
      @key-down="onKey"
      @toggle-visual="viz.toggle"
    >
      <template #stage>
        <MediaVisualizer
          v-if="viz.settings.value"
          :settings="viz.settings.value"
          :cue="viz.cue.value"
          :cues="viz.track.value?.cues || []"
          :time="viz.time.value"
          :playing="playing"
          :language="viz.track.value?.language || ''"
          :languages="viz.track.value?.availableLanguages || []"
          :reduced-motion="viz.reducedMotion.value"
          :analyser="viz.analyser.value"
          :title="title"
        />
      </template>
      <template #timeline>
        <AudioProgress :now="now" :total="total" :title="title" :disabled="!ready || !total || locked" @seek="seek" />
      </template>
    </AudioPlayerCard>
  </div>
</template>

<style scoped>
.provider-audio { position: relative; isolation: isolate }
.provider-audio-source {
  position: absolute; z-index: 0; top: 50%; left: 50%; width: 200px; height: 200px;
  overflow: hidden; opacity: 0; pointer-events: none; transform: translate(-50%, -50%);
}
.provider-audio-card { position: relative; z-index: 1 }
.provider-audio-source :deep(video-player),
.provider-audio-source :deep(video-skin),
.provider-audio-source :deep(youtube-video),
.provider-audio-source :deep(vimeo-video) { display: block; width: 200px; height: 200px }
</style>
