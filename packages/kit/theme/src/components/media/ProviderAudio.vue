<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { nudgeCuedYouTubePlayback, warmProviderMedia, type ProviderMediaElement } from '../../lib/provider-media.js'
import AudioPlayerCard from './AudioPlayerCard.vue'
import AudioProgress from './AudioProgress.vue'

interface AudioProviderElement extends ProviderMediaElement {
  currentTime: number
  duration: number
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
})
const emit = defineEmits(['ended', 'unlock'])

const mediaEl = ref<AudioProviderElement | null>(null)
const playing = ref(false)
const ready = ref(false)
const locked = ref(false)
const error = ref('')
const now = ref(0)
const total = ref(0)
const RATES = [1, 1.25, 1.5, 2]
const rate = ref(1)
const FADE = 2.5

function updateMetadata() {
  const media = mediaEl.value
  if (!media) return
  if (Number.isFinite(media.duration) && media.duration > 0) total.value = media.duration
  ready.value = true
}
function updateTime() {
  const media = mediaEl.value
  if (!media) return
  now.value = Number.isFinite(media.currentTime) ? media.currentTime : 0
  hold(now.value)
}
function onPlay() {
  if (props.preview && mediaEl.value && mediaEl.value.currentTime >= props.preview - 0.05) {
    mediaEl.value.pause()
    locked.value = true
    return
  }
  playing.value = true
  if (props.provider === 'youtube') nudgeCuedYouTubePlayback(mediaEl.value)
}
function onPause() { playing.value = false }
function onEnded() { playing.value = false; emit('ended') }
function onError() {
  const providerError = mediaEl.value && (mediaEl.value as ProviderMediaElement & { error?: { message?: string } }).error
  error.value = providerError?.message || 'This audio could not be loaded.'
  console.error('Provider audio playback failed:', providerError || props.provider)
  ready.value = true
}
function attach(media: AudioProviderElement | null) {
  if (!media) return
  media.addEventListener('loadedmetadata', updateMetadata)
  media.addEventListener('durationchange', updateMetadata)
  media.addEventListener('canplay', updateMetadata)
  media.addEventListener('timeupdate', updateTime)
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
  const position = Math.min(Math.max(0, value), total.value)
  media.currentTime = position
  now.value = position
}
function skip(seconds: number) {
  const media = mediaEl.value
  if (!media) return
  media.currentTime = Math.min(Math.max(0, media.currentTime + seconds), total.value)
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
function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return
  if (event.key === ' ') { event.preventDefault(); toggle() }
  else if (event.key === 'ArrowRight') { event.preventDefault(); skip(10) }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); skip(-10) }
}
function hold(time: number) {
  const media = mediaEl.value
  if (!media) return
  if (!props.preview) { if (media.volume !== 1) media.volume = 1; return }
  const left = props.preview - time
  media.volume = Math.max(0, Math.min(1, left / FADE))
  if (left <= 0) {
    media.pause()
    if (time > props.preview + 0.25) media.currentTime = props.preview
    locked.value = true
  }
}

watch(() => props.preview, (preview, previous) => {
  if (preview) return
  locked.value = false
  if (mediaEl.value) mediaEl.value.volume = 1
  if (previous && now.value >= previous - 0.05) play()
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
      :locked="locked"
      :preview="preview"
      :error="error"
      :lock="lock"
      @toggle="toggle"
      @step-rate="stepRate"
      @unlock="emit('unlock')"
      @key-down="onKey"
    >
      <template #timeline>
        <AudioProgress :now="now" :total="total" :title="title" :disabled="!ready || !total || locked" @seek="seek" />
      </template>
    </AudioPlayerCard>
  </div>
</template>

<style scoped>
.provider-audio { position: relative; isolation: isolate; overflow: hidden }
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
