<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import WaveSurfer from 'wavesurfer.js'

/*
 * THE AUDIO PLAYER: a recording drawn as its own waveform (wavesurfer.js), on a solid card in the page's colours.
 * The played part of the wave takes the accent; a click or a drag on the wave seeks; the round button plays and
 * pauses; the time reads elapsed / total; the rate steps 1× → 1.25× → 1.5× → 2×. Space plays and pauses, the arrows
 * skip ten seconds, while the player has focus.
 *
 * It plays through an ordinary <audio> element (handed to wavesurfer as its media), so the file streams as it would
 * anywhere; the wave is drawn once the browser has the file. The colours are read from the page (--ink, --accent)
 * and read again when the theme changes, so the wave follows light and dark.
 */
const props = defineProps({
  src: { type: String, required: true },
  title: { type: String, default: '' },
  autoplay: { type: Boolean, default: false },
  /* PREVIEW: seconds a reader below the recording's bar may hear (0 = all of it). The last FADE seconds of the
     preview ramp the volume down; at the mark it stops and the lock rises over the card. A seek past the mark is
     held at it. Once the bar is cleared (preview back to 0) the lock lowers and the recording plays on from there.
     The file itself is not withheld: this is the reader's view, as a gated page's hero is. */
  preview: { type: Number, default: 0 },
  lock: { type: Object, default: () => ({}) },   /* { heading, subtitle, cta } */
})
const emit = defineEmits(['ended', 'unlock'])
const FADE = 2.5
const locked = ref(false)

const root = ref<HTMLElement | null>(null)
const waveEl = ref<HTMLElement | null>(null)
const playing = ref(false)
const ready = ref(false)
const now = ref(0)
const total = ref(0)
const RATES = [1, 1.25, 1.5, 2]
const rate = ref(1)
let ws: WaveSurfer | null = null
let audio: HTMLAudioElement | null = null
let themeObserver: MutationObserver | null = null
let darkQuery: MediaQueryList | null = null

const clock = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60), r = Math.floor(s % 60)
  return m + ':' + String(r).padStart(2, '0')
}

/* the page's colours, as wavesurfer needs them: plain strings, resolved from the custom properties */
function colours() {
  const el = root.value || document.documentElement
  const cs = getComputedStyle(el)
  const ink = cs.getPropertyValue('--ink').trim() || '#1c1713'
  const accent = cs.getPropertyValue('--accent').trim() || '#c8382f'
  return { wave: `color-mix(in srgb, ${ink} 22%, transparent)`, progress: accent }
}
function paint() {
  if (!ws) return
  const c = colours()
  /* canvas cannot parse color-mix(), so the wave colour is resolved through an element first */
  const probe = document.createElement('span')
  probe.style.color = c.wave
  ;(root.value || document.body).appendChild(probe)
  const wave = getComputedStyle(probe).color
  probe.remove()
  ws.setOptions({ waveColor: wave, progressColor: c.progress })
}

function build() {
  if (!waveEl.value) return
  audio = new Audio()
  audio.preload = 'metadata'
  audio.src = props.src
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
  ws.on('ready', (d: number) => { ready.value = true; total.value = d; if (props.autoplay) ws && ws.play() })
  ws.on('timeupdate', (t: number) => { now.value = t; hold(t) })
  ws.on('play', () => { if (props.preview && ws && ws.getCurrentTime() >= props.preview - 0.05) { ws.pause(); locked.value = true; return } playing.value = true })
  ws.on('pause', () => { playing.value = false })
  ws.on('finish', () => { playing.value = false; emit('ended') })
  audio.addEventListener('loadedmetadata', () => { if (audio && isFinite(audio.duration)) total.value = audio.duration })
}
function destroy() {
  if (ws) { ws.destroy(); ws = null }
  if (audio) { audio.pause(); audio.removeAttribute('src'); audio = null }
  playing.value = false; ready.value = false; now.value = 0; total.value = 0
}

/* the preview's edge: the volume falls over the last FADE seconds, and at the mark the recording stops and locks */
function hold(t: number) {
  if (!audio) return
  if (!props.preview) { if (audio.volume !== 1) audio.volume = 1; return }
  const left = props.preview - t
  audio.volume = Math.max(0, Math.min(1, left / FADE))
  if (left <= 0) {
    if (ws) { ws.pause(); if (t > props.preview + 0.25) ws.setTime(props.preview) }
    locked.value = true
  }
}
watch(() => props.preview, (p, was) => {
  if (p) return
  locked.value = false
  if (audio) audio.volume = 1
  /* cleared while stopped at the mark: play on from where the preview ended */
  if (was && ws && ws.getCurrentTime() >= was - 0.05) ws.play()
})
const toggle = () => { if (!ws) return; if (locked.value) return; ws.playPause() }
const skip = (s: number) => { if (ws) ws.setTime(Math.min(Math.max(0, ws.getCurrentTime() + s), ws.getDuration() || 0)) }
function stepRate() {
  rate.value = RATES[(RATES.indexOf(rate.value) + 1) % RATES.length]
  if (ws) ws.setPlaybackRate(rate.value, true)
}
function onKey(e: KeyboardEvent) {
  if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return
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
watch(() => props.src, () => { destroy(); build() })
onBeforeUnmount(() => {
  destroy()
  if (themeObserver) themeObserver.disconnect()
  if (darkQuery) darkQuery.removeEventListener('change', paint)
})
</script>

<template>
  <div ref="root" class="wa" :class="{ 'wa-on': playing, 'wa-wait': !ready, 'wa-locked': locked, 'wa-preview': preview > 0 }" tabindex="0" role="group" :aria-label="title || 'Audio'" @keydown="onKey">
    <div class="wa-row" :inert="locked || undefined">
    <!-- the title and the clock head the card; the controls and the wave share one centre line under them -->
    <div class="wa-top">
      <b v-if="title" class="wa-title">{{ title }}</b>
      <span class="wa-time"><span>{{ clock(now) }}</span><span class="wa-sep">/</span><span>{{ clock(total) }}</span></span>
    </div>
    <button type="button" class="wa-play" :aria-label="playing ? 'Pause' : 'Play'" @click="toggle">
      <svg v-if="!playing" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" /></svg>
      <svg v-else viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /></svg>
    </button>
    <div class="wa-main">
      <div class="wa-wavebox">
        <div ref="waveEl" class="wa-wave"></div>
        <!-- past the preview the wave is veiled: the reader sees how much more there is -->
        <span v-if="preview > 0 && total > 0" class="wa-veil" :style="{ left: Math.min(100, (preview / total) * 100) + '%' }" aria-hidden="true" />
      </div>
    </div>
    <button type="button" class="wa-rate" :aria-label="'Playback speed ' + rate + 'x'" @click="stepRate">{{ rate }}×</button>
    </div>
    <!-- the lock: rises over the card when the preview ends -->
    <transition name="wa-lock">
      <div v-if="locked" class="wa-lock" role="dialog" aria-live="polite" :aria-label="lock.heading">
        <span class="wa-lock-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></svg>
        </span>
        <div class="wa-lock-text">
          <b class="wa-lock-h">{{ lock.heading }}</b>
          <span class="wa-lock-sub">{{ lock.subtitle }}</span>
        </div>
        <button type="button" class="wa-lock-cta" @click="emit('unlock')">{{ lock.cta }}</button>
      </div>
    </transition>
  </div>
</template>

<style scoped>
/* a solid card in the page's colours: never see-through, so it reads the same over a cover, a gradient or the paper */
.wa {
  position: relative;
  display: grid;
  overflow: hidden;
  isolation: isolate;
  border-radius: 24px;
  background: var(--paper);
  color: var(--ink);
  border: 1px solid var(--hair);
  box-shadow: 0 1px 2px #0000000f, 0 22px 48px -24px #00000066;
  outline: none;
}
.wa:focus-visible { box-shadow: 0 0 0 2px var(--accent2, var(--accent)), 0 22px 48px -24px #00000066 }
/* the player row and the lock share one cell: the card is as tall as the taller of the two */
.wa-row, .wa-lock { grid-area: 1 / 1 }
.wa-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px 22px;
  padding: 20px 24px 22px 22px;
  transition: opacity 420ms ease, filter 420ms ease, scale 420ms cubic-bezier(.2, .7, .2, 1);
}
.wa-locked .wa-row { opacity: .14; filter: blur(3px) saturate(.6); scale: .985 }

.wa-wavebox { position: relative }
/* the part a preview does not reach, veiled */
.wa-veil {
  position: absolute; z-index: 3; top: -2px; bottom: -2px; right: 0;
  background: color-mix(in srgb, var(--paper) 62%, transparent);
  border-left: 1px dashed color-mix(in srgb, var(--ink) 30%, transparent);
  pointer-events: none;
}

/* the lock: the recording's own card, turned into the ask */
.wa-lock {
  z-index: 1;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  padding: 20px 24px 20px 22px;
  background:
    radial-gradient(120% 140% at 0% 50%, color-mix(in srgb, var(--accent) 14%, transparent) 0%, transparent 60%),
    linear-gradient(90deg, color-mix(in srgb, var(--paper) 70%, transparent), color-mix(in srgb, var(--paper) 88%, transparent));
}
.wa-lock-icon {
  display: grid; place-items: center;
  width: 60px; height: 60px; border-radius: 50%;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--paper));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent);
}
.wa-lock-text { display: grid; gap: 4px; min-width: 0 }
.wa-lock-h { font-family: var(--fd); font-weight: 600; font-size: 19px; letter-spacing: -.015em; line-height: 1.2; color: var(--ink) }
.wa-lock-sub { font-family: var(--f); font-size: 14.5px; line-height: 1.45; color: var(--ink2) }
.wa-lock-cta {
  font: inherit; font-family: var(--f); font-size: 15px; font-weight: 600;
  padding: 13px 26px; border-radius: 999px; border: 0; cursor: pointer;
  color: var(--paper);
  background: linear-gradient(180deg, color-mix(in srgb, var(--ink) 82%, var(--paper)), var(--ink));
  box-shadow: 0 1px 0 #ffffff26 inset, 0 10px 22px -12px #000000a6;
  transition: transform 150ms ease, box-shadow 200ms ease;
}
.wa-lock-cta:hover { transform: translateY(-1px); box-shadow: 0 1px 0 #ffffff26 inset, 0 14px 26px -12px #000000b3 }
.wa-lock-cta:active { transform: translateY(1px) scale(.98) }
.wa-lock-cta:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px }
/* it rises in as the sound fades out */
.wa-lock-enter-active { transition: opacity 520ms ease, transform 620ms cubic-bezier(.2, .8, .2, 1) }
.wa-lock-enter-active .wa-lock-icon { transition: transform 700ms cubic-bezier(.3, 1.4, .5, 1) 120ms }
.wa-lock-enter-from { opacity: 0; transform: translateY(14px) }
.wa-lock-enter-from .wa-lock-icon { transform: scale(.6) }
.wa-lock-leave-active { transition: opacity 260ms ease }
.wa-lock-leave-to { opacity: 0 }
@media (prefers-reduced-motion: reduce) {
  .wa-row, .wa-lock-enter-active, .wa-lock-enter-active .wa-lock-icon { transition: none }
}

/* the play button: the one filled control, the page's ink with the paper's mark */
.wa-play {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  border: 0;
  padding: 0 0 0 2px;
  background: var(--ink);
  color: var(--paper);
  cursor: pointer;
  box-shadow: 0 8px 20px -10px #00000080;
  transition: transform 150ms ease, box-shadow 200ms ease;
}
.wa-on .wa-play { padding: 0 }
.wa-play:hover { transform: translateY(-1px); box-shadow: 0 12px 24px -10px #00000099 }
.wa-play:active { transform: translateY(1px) scale(.97) }
.wa-play:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px }

.wa-main { min-width: 0 }
.wa-top { grid-column: 1 / -1; display: flex; align-items: baseline; justify-content: space-between; gap: 16px; min-width: 0 }
.wa-title { font-family: var(--fd); font-weight: 600; font-size: 17px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.wa-time { flex: none; display: inline-flex; gap: 6px; font-family: var(--m); font-size: 12px; color: var(--ink3); font-variant-numeric: tabular-nums }
.wa-sep { opacity: .5 }
.wa-wave { width: 100%; min-height: 64px; cursor: pointer }
/* while the file is read the wave is a quiet line, not an empty gap */
.wa-wait .wa-wave { background: linear-gradient(var(--hair), var(--hair)) 0 50% / 100% 2px no-repeat; border-radius: 2px }

.wa-rate {
  min-width: 48px;
  height: 34px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--hair);
  background: none;
  color: var(--ink2);
  font-family: var(--m);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease;
}
.wa-rate:hover { border-color: var(--ink3); color: var(--ink) }
.wa-rate:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 2px }

@media (max-width: 600px) {
  .wa { border-radius: 20px }
  .wa-row { gap: 14px; padding: 16px 16px 16px 14px }
  /* on a phone the ask stacks: icon and words, then the button across the card */
  .wa-lock { grid-template-columns: auto minmax(0, 1fr); gap: 12px 14px; padding: 16px }
  .wa-lock-icon { width: 44px; height: 44px }
  .wa-lock-h { font-size: 16.5px }
  .wa-lock-sub { font-size: 13.5px }
  .wa-lock-cta { grid-column: 1 / -1; padding: 12px 20px }
  .wa-play { width: 50px; height: 50px }
  .wa-rate { min-width: 40px; height: 30px; padding: 0 8px; font-size: 11px }
  .wa-title { font-size: 15px }
  .wa-wave { min-height: 48px }
}
</style>
