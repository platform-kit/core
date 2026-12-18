<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useSlots, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import VideoPreviewGate from './VideoPreviewGate.vue'

const M = us('library').media.playlist
const V = us('library').media.visualizer

const props = defineProps<{
  title: string
  now: number
  total: number
  playing: boolean
  ready: boolean
  rate: number
  volume: number
  locked: boolean
  preview: number
  error: string
  lock: { heading?: string; subtitle?: string; cta?: string }
  visual?: boolean      /* the track offers the visualizer (openspec: media-captions) */
  visualOn?: boolean
  visualSwitch?: boolean  /* false in a playlist: its bar carries the switch, beside Autoplay */
}>()
const emit = defineEmits<{
  toggle: []
  stepRate: []
  volumeChange: [value: number]
  unlock: []
  keyDown: [event: KeyboardEvent]
  toggleVisual: []
}>()

const volumeOpen = ref(false)
const volumeRoot = ref<HTMLDivElement | null>(null)
const volumeButton = ref<HTMLButtonElement | null>(null)
let volumeCloseTimer: number | null = null

function clearVolumeClose() {
  if (volumeCloseTimer === null) return
  window.clearTimeout(volumeCloseTimer)
  volumeCloseTimer = null
}
function openVolume() {
  clearVolumeClose()
  volumeOpen.value = true
}
function closeVolume() {
  clearVolumeClose()
  volumeOpen.value = false
}
function scheduleVolumeClose() {
  clearVolumeClose()
  volumeCloseTimer = window.setTimeout(() => {
    volumeOpen.value = false
    volumeCloseTimer = null
  }, 140)
}
function onVolumeFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && volumeRoot.value?.contains(next)) return
  closeVolume()
}
function onVolumeKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  closeVolume()
  volumeButton.value?.focus()
}
function setVolume(event: Event) {
  emit('volumeChange', Number((event.target as HTMLInputElement).value))
}

/* THE PLAYER'S SETTINGS (a read-aloud player's voice): a cog stacked above the volume, opening a panel with whatever the
   page puts in the settings slot. Shown only where the page has settings to offer. Escape, a click outside or the cog
   again closes it, and the focus goes back to the cog */
const slots = useSlots()
const settingsOpen = ref(false)
const settingsRoot = ref<HTMLDivElement | null>(null)
const settingsButton = ref<HTMLButtonElement | null>(null)
const settingsPanel = ref<HTMLDivElement | null>(null)
function toggleSettings() {
  settingsOpen.value = !settingsOpen.value
  if (settingsOpen.value) nextTick(() => (settingsPanel.value?.querySelector('[tabindex="0"], button, input, select') as HTMLElement | null)?.focus())
}
function closeSettings(focus = true) { settingsOpen.value = false; if (focus) nextTick(() => settingsButton.value?.focus()) }
function onSettingsKeyDown(event: KeyboardEvent) { if (event.key === 'Escape' && settingsOpen.value) { event.preventDefault(); event.stopPropagation(); closeSettings() } }
function settingsOutside(event: PointerEvent) { if (settingsOpen.value && !settingsRoot.value?.contains(event.target as Node)) closeSettings(false) }
watch(settingsOpen, (open) => { if (open) document.addEventListener('pointerdown', settingsOutside, true); else document.removeEventListener('pointerdown', settingsOutside, true) })
defineExpose({ closeSettings })

watch(() => props.locked, (locked) => { if (locked) { closeVolume(); settingsOpen.value = false } })
onBeforeUnmount(() => { clearVolumeClose(); document.removeEventListener('pointerdown', settingsOutside, true) })

const clock = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60), r = Math.floor(s % 60)
  return m + ':' + String(r).padStart(2, '0')
}
</script>

<template>
  <div class="wa" :class="{ 'wa-on': playing, 'wa-wait': !ready, 'wa-locked': locked && !(visual && visualOn), 'wa-gated': locked && visual && visualOn, 'wa-preview': preview > 0 }" tabindex="0" role="group" :aria-label="title || 'Audio'" @keydown="emit('keyDown', $event)">
    <div v-if="visual && visualOn" class="wa-stage" :inert="locked || undefined"><slot name="stage" /></div>
    <div class="wa-row" :inert="locked || undefined">
      <div class="wa-top">
        <b v-if="title" class="wa-title">{{ title }}</b>
        <span class="wa-meta">
          <!-- a control of the player's own beside the time (a read-aloud player's voice) -->
          <slot name="meta" />
          <span class="wa-time"><span>{{ clock(now) }}</span><span class="wa-sep">/</span><span>{{ clock(total) }}</span></span>
          <label v-if="visual && visualSwitch !== false" class="wa-visual">
            <span>{{ V.label }}</span>
            <span class="wa-switch">
              <input type="checkbox" role="switch" class="wa-visual-toggle" :checked="!!visualOn" @change="emit('toggleVisual')" />
              <span class="wa-switch-track" aria-hidden="true"></span>
            </span>
          </label>
        </span>
      </div>
      <button type="button" class="wa-play" :aria-label="playing ? 'Pause' : 'Play'" @click="emit('toggle')">
        <svg v-if="!playing" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" /></svg>
        <svg v-else viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /></svg>
      </button>
      <div class="wa-main">
        <div class="wa-wavebox">
          <slot name="timeline" />
          <span v-if="preview > 0 && total > 0" class="wa-veil" :style="{ left: Math.min(100, (preview / total) * 100) + '%' }" aria-hidden="true" />
        </div>
        <div v-if="error" class="wa-error" role="alert">{{ error }}</div>
      </div>
      <div class="wa-actions">
        <div v-if="slots.settings" ref="settingsRoot" class="wa-settings-control" @keydown="onSettingsKeyDown">
          <button ref="settingsButton" type="button" class="wa-rate wa-volume-toggle wa-settings-toggle" :aria-label="M.settings || 'Settings'" :title="M.settings || 'Settings'"
                  aria-haspopup="dialog" :aria-expanded="settingsOpen" @click="toggleSettings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          </button>
          <div v-if="settingsOpen" ref="settingsPanel" class="wa-settings-panel" role="dialog" :aria-label="M.settings || 'Settings'">
            <slot name="settings" />
          </div>
        </div>
        <div
          ref="volumeRoot"
          class="wa-volume-control"
          @pointerenter="openVolume"
          @pointerleave="scheduleVolumeClose"
          @focusin="openVolume"
          @focusout="onVolumeFocusOut"
          @keydown="onVolumeKeyDown"
        >
          <button
            ref="volumeButton"
            type="button"
            class="wa-rate wa-volume-toggle"
            :aria-label="M.volume || 'Volume'"
            :aria-expanded="volumeOpen"
            @click="openVolume"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3Z" /><path v-if="volume > 0" d="M16 9a5 5 0 0 1 0 6M18.5 6.5a8.5 8.5 0 0 1 0 11" /><path v-else d="m16 9 5 6m0-6-5 6" /></svg>
          </button>
          <div v-if="volumeOpen" class="wa-volume-popover" role="group" :aria-label="M.volume || 'Volume'">
            <input
              class="wa-volume-slider"
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="volume"
              :disabled="!ready || locked"
              :aria-label="M.volume || 'Volume'"
              :aria-valuetext="Math.round(volume * 100) + '%'"
              :style="{ '--volume': Math.round(volume * 100) + '%' }"
              @input="setVolume"
            />
          </div>
        </div>
        <button type="button" class="wa-rate" :aria-label="'Playback speed ' + rate + 'x'" @click="emit('stepRate')">{{ rate }}×</button>
      </div>
    </div>
    <!-- with the visualizer showing, the card is a video-sized frame: the video player's gate covers it whole
         (openspec: media-captions), so the size does not change as the preview ends -->
    <Transition name="video-gate" appear>
      <VideoPreviewGate v-if="locked && visual && visualOn" class="wa-video-gate" :lock="lock" @unlock="emit('unlock')" />
    </Transition>
    <transition name="wa-lock">
      <div v-if="locked && !(visual && visualOn)" class="wa-lock" role="dialog" aria-live="polite" :aria-label="lock.heading">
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
.wa {
  position: relative; display: grid; overflow: visible; isolation: isolate; border-radius: 24px;
  background: var(--paper); color: var(--ink); border: 1px solid var(--hair);
  box-shadow: 0 1px 2px #0000000f, 0 22px 48px -24px #00000066; outline: none;
}
.wa:focus-visible { box-shadow: 0 0 0 2px var(--accent2, var(--accent)), 0 22px 48px -24px #00000066 }
.wa-row, .wa-lock { grid-area: 2 / 1 }
.wa-stage { grid-area: 1 / 1; padding: 12px 12px 0 }
.wa-video-gate { border-radius: inherit }
.wa-stage :slotted(.viz) { border-radius: 13px }
.wa-row {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center;
  gap: 16px 22px; padding: 20px 24px 22px 22px;
  transition: opacity 420ms ease, filter 420ms ease, scale 420ms cubic-bezier(.2, .7, .2, 1);
}
.wa-locked .wa-row { opacity: .14; filter: blur(3px) saturate(.6); scale: .985 }
/* under the full gate nothing beneath moves: the cover does the hiding, and the card holds still */
.wa-gated .wa-row { pointer-events: none }
.wa-wavebox { position: relative; display: flex; align-items: center; min-height: 64px }
.wa-veil {
  position: absolute; z-index: 3; top: -2px; bottom: -2px; right: 0;
  background: color-mix(in srgb, var(--paper) 62%, transparent);
  border-left: 1px dashed color-mix(in srgb, var(--ink) 30%, transparent); pointer-events: none;
}
.wa-lock {
  z-index: 1; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center;
  gap: 18px; padding: 20px 24px 20px 22px;
  border-radius: inherit;
  background: radial-gradient(120% 140% at 0% 50%, color-mix(in srgb, var(--accent) 14%, transparent) 0%, transparent 60%),
    linear-gradient(90deg, color-mix(in srgb, var(--paper) 70%, transparent), color-mix(in srgb, var(--paper) 88%, transparent));
}
.wa-lock-icon {
  display: grid; place-items: center; width: 60px; height: 60px; border-radius: 50%; color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--paper));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent);
}
.wa-lock-text { display: grid; gap: 4px; min-width: 0 }
.wa-lock-h { font-family: var(--fd); font-weight: 600; font-size: 19px; letter-spacing: -.015em; line-height: 1.2; color: var(--ink) }
.wa-lock-sub { font-family: var(--f); font-size: 14.5px; line-height: 1.45; color: var(--ink2) }
.wa-lock-cta {
  font: inherit; font-family: var(--f); font-size: 15px; font-weight: 600; padding: 13px 26px; border-radius: 999px;
  border: 0; cursor: pointer; color: var(--paper);
  background: linear-gradient(180deg, color-mix(in srgb, var(--ink) 82%, var(--paper)), var(--ink));
  box-shadow: 0 1px 0 #ffffff26 inset, 0 10px 22px -12px #000000a6;
  transition: transform 150ms ease, box-shadow 200ms ease;
}
.wa-lock-cta:hover { transform: translateY(-1px); box-shadow: 0 1px 0 #ffffff26 inset, 0 14px 26px -12px #000000b3 }
.wa-lock-cta:active { transform: translateY(1px) scale(.98) }
.wa-lock-cta:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px }
.wa-lock-enter-active { transition: opacity 520ms ease, transform 620ms cubic-bezier(.2, .8, .2, 1) }
.wa-lock-enter-active .wa-lock-icon { transition: transform 700ms cubic-bezier(.3, 1.4, .5, 1) 120ms }
.wa-lock-enter-from { opacity: 0; transform: translateY(14px) }
.wa-lock-enter-from .wa-lock-icon { transform: scale(.6) }
.wa-lock-leave-active { transition: opacity 260ms ease }
.wa-lock-leave-to { opacity: 0 }
@media (prefers-reduced-motion: reduce) { .wa-row, .wa-lock-enter-active, .wa-lock-enter-active .wa-lock-icon { transition: none } }
.wa-play {
  display: grid; place-items: center; width: 60px; height: 60px; border-radius: 50%; border: 0; padding: 0 0 0 2px;
  background: var(--ink); color: var(--paper); cursor: pointer; box-shadow: 0 8px 20px -10px #00000080;
  transition: transform 150ms ease, box-shadow 200ms ease;
}
.wa-on .wa-play { padding: 0 }
.wa-play:hover { transform: translateY(-1px); box-shadow: 0 12px 24px -10px #00000099 }
.wa-play:active { transform: translateY(1px) scale(.97) }
.wa-play:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px }
.wa-main { min-width: 0 }
.wa-main-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 24px; margin-top: 2px }
.wa-actions { display: flex; flex-direction: column; align-items: center; gap: 8px }
.wa-volume-control { position: relative; display: grid; place-items: center }
.wa-settings-control { position: relative; display: grid; place-items: center }
.wa-settings-panel {
  position: absolute; z-index: 6; right: calc(100% + 10px); top: 0; min-width: 240px; max-width: min(360px, 80vw); max-height: 320px; overflow-y: auto;
  padding: 12px; border: 1px solid var(--hair); border-radius: 16px; background: var(--paper); color: var(--ink);
  box-shadow: 0 12px 30px -12px #0009;
}
@media (prefers-reduced-motion: no-preference) { .wa-settings-panel { animation: wa-settings-in 140ms ease-out } }
@keyframes wa-settings-in { from { opacity: 0; transform: translateX(6px) } }
.wa-volume-toggle { display: grid; place-items: center; padding: 0; width: 48px }
.wa-volume-toggle svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round }
.wa-volume-popover {
  position: absolute; z-index: 5; left: 50%; bottom: calc(100% + 8px); display: grid; place-items: center;
  width: 44px; height: 132px; padding: 10px 12px; transform: translateX(-50%);
  border: 1px solid var(--hair); border-radius: 999px; background: var(--paper);
  box-shadow: 0 8px 24px -10px #0008;
}
.wa-volume-slider { appearance: none; writing-mode: vertical-lr; direction: rtl; width: 20px; height: 108px; margin: 0; padding: 0; background: transparent; cursor: pointer; touch-action: pan-x }
.wa-volume-slider::-webkit-slider-runnable-track { width: 4px; border-radius: 999px; background: linear-gradient(to top, var(--accent) var(--volume), color-mix(in srgb, var(--ink) 22%, var(--paper)) var(--volume)) }
.wa-volume-slider::-moz-range-track { width: 4px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 22%, var(--paper)) }
.wa-volume-slider::-moz-range-progress { width: 4px; border-radius: 999px; background: var(--accent) }
.wa-volume-slider::-webkit-slider-thumb { appearance: none; width: 12px; height: 12px; margin-left: -4px; border: 2px solid var(--paper); border-radius: 50%; background: var(--accent2, var(--accent)); box-shadow: 0 1px 4px #0005 }
.wa-volume-slider::-moz-range-thumb { width: 10px; height: 10px; border: 2px solid var(--paper); border-radius: 50%; background: var(--accent2, var(--accent)); box-shadow: 0 1px 4px #0005 }
.wa-volume-slider:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px; border-radius: 999px }
.wa-volume-slider:disabled { cursor: default; opacity: .55 }
.wa-top { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; min-width: 0 }
.wa-title { flex: 1 1 11em; min-width: 0; font-family: var(--fd); font-weight: 600; font-size: 17px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
/* the time and the switch keep to the title's line while it has room, and drop below it on a narrow card */
.wa-meta { flex: none; margin-left: auto; display: inline-flex; align-items: center; gap: 16px }
.wa-visual { display: inline-flex; align-items: center; gap: 10px; font-family: var(--f); font-size: 12.5px; color: var(--ink2); cursor: pointer; user-select: none }
.wa-switch { position: relative; display: inline-flex; flex: none; width: 38px; height: 22px }
.wa-switch input { position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer }
.wa-switch-track { position: absolute; inset: 0; border: 1px solid var(--hair); border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 7%, var(--paper)); transition: background .18s, border-color .18s }
.wa-switch-track::before { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--ink3); box-shadow: 0 1px 2px #0003; transition: transform .18s, background .18s }
.wa-switch input:checked + .wa-switch-track { border-color: color-mix(in srgb, var(--accent2) 52%, var(--hair)); background: color-mix(in srgb, var(--accent2) 18%, var(--paper)) }
.wa-switch input:checked + .wa-switch-track::before { transform: translateX(16px); background: var(--accent2) }
.wa-switch input:focus-visible + .wa-switch-track { outline: 2px solid var(--accent2); outline-offset: 2px }
.wa-visual:hover .wa-switch-track { border-color: var(--ink3) }
.wa-time { flex: none; display: inline-flex; gap: 6px; font-family: var(--m); font-size: 12px; color: var(--ink3); font-variant-numeric: tabular-nums }
.wa-sep { opacity: .5 }
:slotted(.wa-wave) { width: 100%; min-height: 64px; cursor: pointer }
.wa-wait :slotted(.wa-wave) { background: linear-gradient(var(--hair), var(--hair)) 0 50% / 100% 2px no-repeat; border-radius: 2px }
.wa-error { margin-top: 6px; color: var(--danger, #b42318); font-family: var(--f); font-size: 13px }
.wa-rate {
  min-width: 48px; height: 34px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--hair);
  background: none; color: var(--ink2); font-family: var(--m); font-size: 12px; cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease;
}
.wa-rate:hover { border-color: var(--ink3); color: var(--ink) }
.wa-rate:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 2px }
@media (max-width: 600px) {
  .wa { border-radius: 20px }
  .wa-row { gap: 14px; padding: 16px 16px 16px 14px }
  .wa-lock { grid-template-columns: auto minmax(0, 1fr); gap: 12px 14px; padding: 16px }
  .wa-lock-icon { width: 44px; height: 44px }
  .wa-lock-h { font-size: 16.5px }
  .wa-lock-sub { font-size: 13.5px }
  .wa-lock-cta { grid-column: 1 / -1; padding: 12px 20px }
  .wa-play { width: 50px; height: 50px }
  .wa-rate { min-width: 40px; height: 30px; padding: 0 8px; font-size: 11px }
  .wa-volume-toggle { width: 40px }
  .wa-stage { padding: 8px 8px 0 }
  .wa-title { font-size: 15px }
  .wa-wavebox { min-height: 48px }
  :slotted(.wa-wave) { min-height: 48px }
}
</style>
