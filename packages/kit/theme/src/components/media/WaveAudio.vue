<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import WaveSurfer from 'wavesurfer.js'
import AudioPlayerCard from './AudioPlayerCard.vue'
import AudioProgress from './AudioProgress.vue'

const props = defineProps({
  src: { type: String, required: true },
  title: { type: String, default: '' },
  autoplay: { type: Boolean, default: false },
  waveform: { type: Boolean, default: false },
  preview: { type: Number, default: 0 },
  lock: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['ended', 'unlock'])
const FADE = 2.5
const locked = ref(false)
const waveEl = ref<HTMLElement | null>(null)
const playing = ref(false)
const ready = ref(false)
const error = ref('')
const now = ref(0)
const total = ref(0)
const RATES = [1, 1.25, 1.5, 2]
const rate = ref(1)
let ws: WaveSurfer | null = null
let audio: HTMLAudioElement | null = null
let themeObserver: MutationObserver | null = null
let darkQuery: MediaQueryList | null = null

function colours() {
  const el = waveEl.value?.closest('.wa') || document.documentElement
  const cs = getComputedStyle(el)
  const ink = cs.getPropertyValue('--ink').trim() || '#1c1713'
  const accent = cs.getPropertyValue('--accent').trim() || '#c8382f'
  return { wave: `color-mix(in srgb, ${ink} 22%, transparent)`, progress: accent }
}
function paint() {
  if (!ws) return
  const c = colours()
  const probe = document.createElement('span')
  probe.style.color = c.wave
  ;(waveEl.value?.closest('.wa') || document.body).appendChild(probe)
  const wave = getComputedStyle(probe).color
  probe.remove()
  ws.setOptions({ waveColor: wave, progressColor: c.progress })
}

function build() {
  audio = new Audio()
  audio.preload = 'metadata'
  audio.src = props.src
  audio.addEventListener('loadedmetadata', onMetadata)
  audio.addEventListener('durationchange', onMetadata)
  audio.addEventListener('error', onAudioError)
  if (props.waveform && waveEl.value) {
    ws = WaveSurfer.create({
      container: waveEl.value,
      media: audio,
      height: window.matchMedia && window.matchMedia('(max-width: 600px)').matches ? 48 : 64,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      cursorWidth: 0,
      dragToSeek: true,
      normalize: true,
      waveColor: '#00000033',
      progressColor: '#c8382f',
    })
    paint()
    ws.on('ready', (d: number) => { ready.value = true; total.value = d; if (props.autoplay) play() })
    ws.on('timeupdate', (t: number) => { now.value = t; hold(t) })
    ws.on('play', () => { if (props.preview && ws && ws.getCurrentTime() >= props.preview - 0.05) { ws.pause(); locked.value = true; return } playing.value = true })
    ws.on('pause', () => { playing.value = false })
    ws.on('finish', () => { playing.value = false; emit('ended') })
  } else {
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)
    audio.load()
  }
  if (props.autoplay && !props.waveform) play()
}
function destroy() {
  if (ws) { ws.destroy(); ws = null }
  if (audio) { audio.pause(); audio.removeAttribute('src'); audio = null }
  playing.value = false; ready.value = false; error.value = ''; now.value = 0; total.value = 0
}

function onMetadata() {
  if (!audio || !isFinite(audio.duration)) return
  total.value = audio.duration
  if (!ws) ready.value = true
}
function onTimeUpdate() {
  if (!audio) return
  now.value = audio.currentTime
  hold(now.value)
}
function onPlay() {
  if (props.preview && audio && audio.currentTime >= props.preview - 0.05) {
    audio.pause()
    locked.value = true
    return
  }
  playing.value = true
}
function onPause() { playing.value = false }
function onEnded() { playing.value = false; emit('ended') }
function onAudioError() {
  error.value = 'This audio could not be loaded.'
  ready.value = true
}
function play() {
  if (locked.value) return
  error.value = ''
  if (ws) {
    void ws.play().catch((reason: unknown) => {
      error.value = 'This audio could not be played.'
      console.error('Audio playback failed:', reason)
    })
  } else if (audio) {
    void audio.play().catch((reason: unknown) => {
      error.value = 'This audio could not be played.'
      console.error('Audio playback failed:', reason)
    })
  }
}
function setTime(value: number) {
  if (ws) ws.setTime(value)
  else if (audio) audio.currentTime = value
}
function hold(t: number) {
  if (!audio) return
  if (!props.preview) { if (audio.volume !== 1) audio.volume = 1; return }
  const left = props.preview - t
  audio.volume = Math.max(0, Math.min(1, left / FADE))
  if (left <= 0) {
    if (ws) ws.pause()
    else audio.pause()
    if (t > props.preview + 0.25) setTime(props.preview)
    locked.value = true
  }
}
watch(() => props.preview, (p, was) => {
  if (p) return
  locked.value = false
  if (audio) audio.volume = 1
  const time = ws?.getCurrentTime() ?? audio?.currentTime ?? 0
  if (was && time >= was - 0.05) play()
})
const toggle = () => {
  if (locked.value) return
  if (ws) { if (playing.value) ws.pause(); else play() }
  else if (audio?.paused) play()
  else audio?.pause()
}
const skip = (s: number) => {
  const time = ws?.getCurrentTime() ?? audio?.currentTime ?? 0
  const duration = ws?.getDuration() ?? audio?.duration ?? 0
  setTime(Math.min(Math.max(0, time + s), duration))
}
function seek(value: number) {
  const duration = ws?.getDuration() ?? audio?.duration ?? 0
  setTime(Math.min(Math.max(0, value), duration))
}
function stepRate() {
  rate.value = RATES[(RATES.indexOf(rate.value) + 1) % RATES.length]
  if (ws) ws.setPlaybackRate(rate.value, true)
  else if (audio) audio.playbackRate = rate.value
}
function onKey(e: KeyboardEvent) {
  if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return
  if (e.key === ' ') { e.preventDefault(); toggle() }
  else if (e.key === 'ArrowRight') { e.preventDefault(); skip(10) }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); skip(-10) }
}

onMounted(() => {
  build()
  themeObserver = new MutationObserver(paint)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'data-look'] })
  darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  if (darkQuery) darkQuery.addEventListener('change', paint)
})
watch(() => [props.src, props.waveform] as const, () => { destroy(); build() }, { flush: 'post' })
onBeforeUnmount(() => {
  destroy()
  if (themeObserver) themeObserver.disconnect()
  if (darkQuery) darkQuery.removeEventListener('change', paint)
})
</script>

<template>
  <AudioPlayerCard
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
      <div v-if="waveform" ref="waveEl" class="wa-wave"></div>
      <AudioProgress v-else :now="now" :total="total" :title="title" :disabled="!ready || !total || locked" @seek="seek" />
    </template>
  </AudioPlayerCard>
</template>
