<script setup lang="ts">
import { ref, computed, onMounted, onErrorCaptured, onBeforeUnmount } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { supabase } from 'platformkit/lib/supabase.js'
import MediaPlayer from '../media/MediaPlayer.vue'
import { setVisualizerChoice, visualizerChoice } from '../../lib/use-visualizer.js'
import { visualizerOf } from '../../lib/media-captions.js'
import { isAudioOnlySource, previewSecondsFor, runtimeLabelOf, runtimeSourceOf } from '../../lib/media-track.js'
import { createPlaylistOrder, nextTrackIndex, previousTrackIndex, trackAfterEnd, type RepeatMode } from '../../lib/playlist-controls.js'
import { userClass } from 'platformkit/lib/auth.js'
import { allowedBy, requiredBy } from 'platformkit/lib/access.js'
import { get as storeGet, set as storeSet, onReconcile } from 'platformkit/lib/store.js'

/*
 * The featured media on an article, wiki or docs page: one track or a playlist,
 * audio or video. Every track plays in the site's player (MediaPlayer: a hosted
 * file, a YouTube or a Vimeo address in the player's own skin).
 * `media` is the frontmatter — { type, src, title?, poster? } or an array of those.
 * In a playlist, a track that finishes rolls into the next one; a reader can turn
 * that off.
 */
const props = defineProps({ media: { type: [Object, Array], required: true } })
const M = us('library').media.playlist

/* A TRACK'S OWN BAR: `canAccess` on a track (the article's ladder: authenticated, paid, subscribed). A reader
   below it still sees the track and hears its preview; then it fades, stops and asks them up (WaveAudio or ProviderAudio).
   The page around it stays open: its bar, if any, is the article's own. */
const need = computed(() => requiredBy(cur.value && cur.value.canAccess))
const open = computed(() => allowedBy(cur.value && cur.value.canAccess, userClass.value))
const preview = computed(() => previewSecondsFor(cur.value, open.value))
const lock = computed(() => {
  const G = us('gate') as any
  const L = (G.media && G.media.lock) || G.doc.lock
  const v = need.value === 'subscribed' ? 'sub' : need.value === 'paid' ? 'paid' : 'signin'
  return { heading: L['heading-' + v] || G.doc.lock['heading-' + v], subtitle: L['subtitle-' + v] || G.doc.lock['subtitle-' + v], cta: L['cta-' + (v === 'paid' ? 'buy' : v)] || G.doc.lock['cta-' + (v === 'paid' ? 'buy' : v)] }
})
function unlock() {
  if (need.value === 'authenticated') { const a = (window as any).DLauth; if (a) a.open() }
  else location.href = '/store'
}

const tracks = computed(() => (Array.isArray(props.media) ? props.media : [props.media]))
const runtimeLabels = ref<Record<string, string>>({})
type TrackProgress = { currentTime: number; duration: number; ratio: number; updatedAt: number }
const PLAYLIST_PROGRESS_KEY = 'dl.playlist.progress.v1'
const savedProgress = ref<Record<string, TrackProgress>>({})
let lastPersistAt = 0
function progressKeyOf(track: any): string {
  const source = runtimeSourceOf(track)
  return typeof source === 'string' && source ? source : String(track?.src || '')
}
function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}
function progressOf(track: any): TrackProgress | null {
  const key = progressKeyOf(track)
  if (!key) return null
  return savedProgress.value[key] || null
}
function persistProgress() {
  try { storeSet(PLAYLIST_PROGRESS_KEY, JSON.stringify(savedProgress.value)) }
  catch (reason) { console.error('Playlist progress could not be saved:', reason) }
}
function loadProgress() {
  try {
    const raw = storeGet(PLAYLIST_PROGRESS_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
    const next: Record<string, TrackProgress> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const row = value as Partial<TrackProgress>
      const duration = Number.isFinite(row.duration) && Number(row.duration) > 0 ? Number(row.duration) : 0
      const currentTime = Number.isFinite(row.currentTime) && Number(row.currentTime) >= 0 ? Number(row.currentTime) : 0
      const ratio = clampRatio(Number.isFinite(row.ratio) ? Number(row.ratio) : (duration > 0 ? currentTime / duration : 0))
      const updatedAt = Number.isFinite(row.updatedAt) ? Number(row.updatedAt) : 0
      next[key] = { currentTime, duration, ratio, updatedAt }
    }
    savedProgress.value = next
  } catch (reason) {
    console.error('Playlist progress could not be read:', reason)
  }
}
const at = ref(0)
const cur = computed(() => tracks.value[at.value])
const curIsAudioOnly = computed(() => cur.value.audioOnly === true && isAudioOnlySource(cur.value.src))

const autoplay = ref(true)     /* auto-advance the playlist (reader can switch it off) */
/* the Visualizer switch sits beside Autoplay while the track playing offers one (openspec: media-captions) */
const curVisual = computed(() => (cur.value.type === 'audio' || curIsAudioOnly.value) && !!visualizerOf(cur.value.visualizer))
const VZ = us('library').media.visualizer
const onVisualSwitch = (e: Event) => setVisualizerChoice((e.target as HTMLInputElement).checked)
const autostart = ref(false)   /* whether the mounting track should begin playing itself */
const repeat = ref<RepeatMode>('off')
const shuffle = ref(false)
const order = ref(tracks.value.map((_, index) => index))
const playerKey = ref(0)
/*
 * THE PLAYER NEVER TAKES THE PAGE WITH IT. An error thrown inside it (a renderer, a provider's element, a lookup that
 * escaped its own handling) stops here, so the article and the track list stay; the player is drawn again after 1, 2,
 * 4, 8 and 16 seconds, which is the whole recovery a passing failure needs.
 */
let redraws = 0, redraw: ReturnType<typeof setTimeout> | null = null
onErrorCaptured((err, _instance, info) => {
  console.error('The player failed and will be drawn again:', err, info)
  if (!redraw && redraws < 5) redraw = setTimeout(() => { redraw = null; playerKey.value += 1 }, 1000 * 2 ** redraws++)
  return false
})
onBeforeUnmount(() => {
  if (redraw) clearTimeout(redraw)
  if (offProgressReconcile) { offProgressReconcile(); offProgressReconcile = null }
  persistProgress()
})
const canGoNext = computed(() => nextTrackIndex(order.value, at.value, repeat.value) !== null)
const repeatLabel = computed(() => M['repeat-' + repeat.value])

async function loadRuntimeLabels() {
  const sources: string[] = []
  for (const track of tracks.value) {
    const src = runtimeSourceOf(track)
    if (src && !sources.includes(src)) sources.push(src)
  }
  if (tracks.value.length < 2 || !sources.length) return
  if (!supabase) {
    console.error('Playlist runtime lookup is unavailable because Supabase is not configured.')
    return
  }
  try {
    const { data, error } = await supabase.functions.invoke('media-durations', { body: { sources } })
    if (error) throw error
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.errors)) throw new TypeError('The media-durations function returned an invalid response.')
    const labels: Record<string, string> = {}
    for (const item of data.items) {
      if (typeof item.src === 'string' && typeof item.label === 'string' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0) {
        labels[item.src] = item.label
      }
    }
    runtimeLabels.value = labels
    for (const failure of data.errors) {
      console.error('Playlist runtime lookup failed for source:', failure.src, failure.error)
    }
  } catch (reason) {
    console.error('Playlist runtime lookup failed:', reason)
  }
}

onMounted(loadRuntimeLabels)
onMounted(loadProgress)
let offProgressReconcile: (() => void) | null = null
onMounted(() => {
  offProgressReconcile = onReconcile((keys) => {
    if (keys.indexOf(PLAYLIST_PROGRESS_KEY) >= 0) loadProgress()
  })
})

function onTrackProgress(payload: { currentTime: number; duration: number; ratio: number }) {
  const track = cur.value
  if (!track) return
  const key = progressKeyOf(track)
  if (!key) return
  const currentTime = Number.isFinite(payload.currentTime) && payload.currentTime >= 0 ? payload.currentTime : 0
  const duration = Number.isFinite(payload.duration) && payload.duration > 0 ? payload.duration : 0
  const ratio = clampRatio(Number.isFinite(payload.ratio) ? payload.ratio : (duration > 0 ? currentTime / duration : 0))
  const previous = savedProgress.value[key]
  const changed = !previous || Math.abs(previous.currentTime - currentTime) >= 1 || Math.abs(previous.ratio - ratio) >= 0.005 || Math.abs(previous.duration - duration) >= 1
  if (!changed) return
  savedProgress.value = { ...savedProgress.value, [key]: { currentTime, duration, ratio, updatedAt: Date.now() } }
  const nowMs = Date.now()
  if (ratio >= 0.995 || nowMs - lastPersistAt > 1200) {
    lastPersistAt = nowMs
    persistProgress()
  }
}

function trackRuntimeLabel(track: any): string {
  const base = runtimeLabelOf(track, runtimeLabels.value[track.src], { audio: M.audio, video: M.video })
  const progress = progressOf(track)
  if (!progress || progress.ratio <= 0) return base
  return base + ' · ' + Math.round(progress.ratio * 100) + '%'
}

function restartTrack() {
  autostart.value = true
  playerKey.value += 1
}
function playTrack(index: number, resetShuffleOrder = false) {
  if (resetShuffleOrder && shuffle.value) order.value = createPlaylistOrder(tracks.value.length, index, true)
  at.value = index
  restartTrack()
}
function selectTrack(index: number) {
  if (index === at.value) restartTrack()
  else playTrack(index, true)
}
function previous() {
  const index = previousTrackIndex(order.value, at.value)
  if (index === at.value) restartTrack()
  else playTrack(index)
}
function next() {
  const index = nextTrackIndex(order.value, at.value, repeat.value)
  if (index !== null) playTrack(index)
}
function cycleRepeat() {
  repeat.value = repeat.value === 'off' ? 'all' : repeat.value === 'all' ? 'one' : 'off'
}
function toggleShuffle() {
  shuffle.value = !shuffle.value
  order.value = createPlaylistOrder(tracks.value.length, at.value, shuffle.value)
}
function onEnded() {
  const index = trackAfterEnd(order.value, at.value, autoplay.value, repeat.value)
  if (index === null) return
  if (index === at.value) restartTrack()
  else playTrack(index)
}
</script>

<template>
  <figure class="media-block">
    <MediaPlayer
      :key="playerKey"
      :src="cur.src"
      :poster="cur.poster || ''"
      :title="cur.title || ''"
      :audio="cur.type === 'audio'"
      :audio-only="curIsAudioOnly"
      :waveform="tracks.length === 1 && cur.type === 'audio' && cur.waveform === true"
      :autoplay="autostart"
      :preview="preview"
      :lock="lock"
      :captions="cur.captions || null"
      :matte="cur.matte ?? null"
      :visualizer="cur.visualizer || null"
      :visualizer-switch="tracks.length < 2"
      @ended="onEnded"
      @unlock="unlock"
      @progress="onTrackProgress"
    />

    <figcaption v-if="tracks.length > 1" class="playlist">
      <div class="playlist-bar">
        <span class="playlist-count">{{ tracks.length }} {{ M.count }}</span>
        <div class="playlist-controls" role="group" :aria-label="M.controls">
          <button type="button" class="playlist-control" :aria-label="M.shuffle" :title="M.shuffle" :aria-pressed="shuffle" @click="toggleShuffle">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h2.5c1.1 0 2.1-.5 2.7-1.4l8.6-12.2C16.4 3.5 17.3 3 18.4 3H22M2 6h2.5c1.1 0 2.1.5 2.7 1.4l8.6 12.2c.6.9 1.6 1.4 2.7 1.4H22" /></svg>
          </button>
          <button type="button" class="playlist-control" :aria-label="M.previous" :title="M.previous" @click="previous">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14" /><path d="M19 5 9 12l10 7Z" fill="currentColor" stroke="none" /></svg>
          </button>
          <button type="button" class="playlist-control" :aria-label="M.next" :title="M.next" :disabled="!canGoNext" @click="next">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v14" /><path d="m5 5 10 7-10 7Z" fill="currentColor" stroke="none" /></svg>
          </button>
          <button type="button" class="playlist-control playlist-repeat" :aria-label="repeatLabel" :title="repeatLabel" :aria-pressed="repeat !== 'off'" @click="cycleRepeat">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg>
            <span v-if="repeat === 'one'" class="playlist-repeat-one" aria-hidden="true">1</span>
          </button>
        </div>
        <div class="playlist-switches">
          <label v-if="curVisual" class="playlist-auto">
            <span>{{ VZ.label }}</span>
            <span class="playlist-switch">
              <input type="checkbox" role="switch" class="playlist-visual" :checked="visualizerChoice" @change="onVisualSwitch" />
              <span class="playlist-switch-track" aria-hidden="true"></span>
            </span>
          </label>
          <label class="playlist-auto">
            <span>{{ M.autoplay }}</span>
            <span class="playlist-switch">
              <input type="checkbox" role="switch" v-model="autoplay" />
              <span class="playlist-switch-track" aria-hidden="true"></span>
            </span>
          </label>
        </div>
      </div>
      <button
        v-for="(t, i) in tracks"
        :key="i"
        type="button"
        class="track"
        :class="{ on: i === at, 'has-progress': (progressOf(t)?.ratio || 0) > 0 }"
        @click="selectTrack(i)"
      >
        <span class="track-n">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="track-t">{{ t.title || M.track + ' ' + (i + 1) }}</span>
        <span class="track-k">{{ trackRuntimeLabel(t) }}</span>
        <span class="track-p" aria-hidden="true"><span class="track-pf" :style="{ width: ((progressOf(t)?.ratio || 0) * 100) + '%' }" /></span>
      </button>
    </figcaption>
  </figure>
</template>

<style scoped>
.media-block { margin: 0 0 40px }
.playlist { margin-top: 10px; border: 1px solid var(--hair); border-radius: 14px; overflow: hidden }
.playlist-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px;
  padding: 10px 16px; background: var(--wash); border-bottom: 1px solid var(--hair) }
.playlist-count { font-family: var(--m); font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink3) }
.playlist-controls { display: flex; align-items: center; justify-content: center; gap: 2px; padding: 3px;
  border: 1px solid var(--hair); border-radius: 999px; background: color-mix(in srgb, var(--paper) 35%, transparent) }
.playlist-control { position: relative; display: grid; place-items: center; flex: none; width: 36px; height: 36px;
  padding: 0; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--ink3); cursor: pointer;
  transition: color .16s, background .16s, border-color .16s, transform .16s }
.playlist-control svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round }
.playlist-control:hover:not(:disabled) { color: var(--ink); background: var(--card) }
.playlist-control:active:not(:disabled) { transform: scale(.92) }
.playlist-control:focus-visible { outline: 2px solid var(--accent2); outline-offset: 2px }
.playlist-control:disabled { opacity: .38; cursor: not-allowed }
.playlist-control[aria-pressed='true'] { color: var(--accent2); border-color: color-mix(in srgb, var(--accent2) 38%, transparent);
  background: color-mix(in srgb, var(--accent2) 15%, var(--paper)) }
.playlist-repeat-one { position: absolute; top: 2px; right: 2px; display: grid; place-items: center; width: 12px; height: 12px;
  border: 1px solid var(--wash); border-radius: 50%; background: var(--accent2); color: var(--paper); font: 700 8px/1 var(--m) }
.playlist-switches { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px 18px; justify-self: end }
.playlist-auto { display: inline-flex; align-items: center; gap: 10px; font-size: 12.5px; color: var(--ink2); cursor: pointer; user-select: none }
.playlist-switch { position: relative; display: inline-flex; flex: none; width: 38px; height: 22px }
.playlist-switch input { position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer }
.playlist-switch-track { position: absolute; inset: 0; border: 1px solid var(--hair); border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 7%, var(--paper)); transition: background .18s, border-color .18s }
.playlist-switch-track::before { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--ink3); box-shadow: 0 1px 2px #0003; transition: transform .18s, background .18s }
.playlist-switch input:checked + .playlist-switch-track { border-color: color-mix(in srgb, var(--accent2) 52%, var(--hair)); background: color-mix(in srgb, var(--accent2) 18%, var(--paper)) }
.playlist-switch input:checked + .playlist-switch-track::before { transform: translateX(16px); background: var(--accent2) }
.playlist-switch input:focus-visible + .playlist-switch-track { outline: 2px solid var(--accent2); outline-offset: 2px }
.playlist-auto:hover .playlist-switch-track { border-color: var(--ink3) }
.track { position: relative; display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 8px 12px; align-items: center;
  width: 100%; text-align: left; background: none; border: 0; border-top: 1px solid var(--hair);
  font: inherit; padding: 12px 16px; cursor: pointer; color: var(--ink2) }
.track:first-child { border-top: 0 }
.track:hover { background: var(--wash) }
.track.on { color: var(--ink); background: var(--wash) }
.track.on .track-t { font-weight: 700 }
.track-n { font-family: var(--m); font-size: 11px; color: var(--accent2) }
.track-t { font-size: 14.5px }
.track-k { font-family: var(--m); font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink3) }
.track-p { position: absolute; left: 62px; right: 16px; bottom: 0; display: block; height: 3px; border-radius: 999px; background: transparent; overflow: hidden; pointer-events: none; opacity: 0 }
.track.has-progress .track-p { opacity: 1 }
.track-pf { display: block; height: 100%; background: var(--accent); transition: width .2s ease }
@media (max-width: 560px) {
  .playlist-bar { grid-template-columns: 1fr 1fr; row-gap: 8px }
  .playlist-count { grid-column: 1; grid-row: 1 }
  .playlist-switches { grid-column: 2; grid-row: 1 }
  .playlist-controls { grid-column: 1 / -1; grid-row: 2 }
}
</style>
