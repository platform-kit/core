<script setup lang="ts">
import { ref, computed } from 'vue'
import { us } from 'platformkit/lib/content.js'
import MediaPlayer from '../media/MediaPlayer.vue'
import { isAudioOnlySource } from '../../lib/media-track.js'
import { userClass } from 'platformkit/lib/auth.js'
import { allowedBy, requiredBy } from 'platformkit/lib/access.js'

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
   below it still sees the track and hears its first PREVIEW seconds; then it fades, stops and asks them up
   (WaveAudio). The page around it stays open: its bar, if any, is the article's own. */
const PREVIEW = 10
const need = computed(() => requiredBy(cur.value && cur.value.canAccess))
const open = computed(() => allowedBy(cur.value && cur.value.canAccess, userClass.value))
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
const at = ref(0)
const cur = computed(() => tracks.value[at.value])
const curIsAudioOnly = computed(() => cur.value.audioOnly === true && isAudioOnlySource(cur.value.src))

const autoplay = ref(true)     /* auto-advance the playlist (reader can switch it off) */
const autostart = ref(false)   /* whether the mounting track should begin playing itself */
function selectTrack(i: number) { autostart.value = true; at.value = i }
function onEnded() {
  if (autoplay.value && at.value < tracks.value.length - 1) { autostart.value = true; at.value += 1 }
}
</script>

<template>
  <figure class="media-block">
    <MediaPlayer
      :key="at"
      :src="cur.src"
      :poster="cur.poster || ''"
      :title="cur.title || ''"
      :audio="cur.type === 'audio'"
      :audio-only="curIsAudioOnly"
      :waveform="tracks.length === 1 && cur.type === 'audio' && cur.waveform === true"
      :autoplay="autostart"
      :preview="open ? 0 : PREVIEW"
      :lock="lock"
      @ended="onEnded"
      @unlock="unlock"
    />

    <figcaption v-if="tracks.length > 1" class="playlist">
      <div class="playlist-bar">
        <span class="playlist-count">{{ tracks.length }} {{ M.count }}</span>
        <label class="playlist-auto">
          <input type="checkbox" v-model="autoplay" />
          <span>{{ M.autoplay }}</span>
        </label>
      </div>
      <button
        v-for="(t, i) in tracks"
        :key="i"
        type="button"
        class="track"
        :class="{ on: i === at }"
        @click="selectTrack(i)"
      >
        <span class="track-n">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="track-t">{{ t.title || M.track + ' ' + (i + 1) }}</span>
        <span class="track-k">{{ t.type === 'audio' || (t.audioOnly === true && isAudioOnlySource(t.src)) ? M.audio : M.video }}</span>
      </button>
    </figcaption>
  </figure>
</template>

<style scoped>
.media-block { margin: 0 0 40px }
.playlist { margin-top: 10px; border: 1px solid var(--hair); border-radius: 14px; overflow: hidden }
.playlist-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 16px; background: var(--wash); border-bottom: 1px solid var(--hair) }
.playlist-count { font-family: var(--m); font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink3) }
.playlist-auto { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--ink2); cursor: pointer; user-select: none }
.playlist-auto input { width: 15px; height: 15px; accent-color: var(--accent2); cursor: pointer; margin: 0 }
.track { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 12px; align-items: center;
  width: 100%; text-align: left; background: none; border: 0; border-top: 1px solid var(--hair);
  font: inherit; padding: 12px 16px; cursor: pointer; color: var(--ink2) }
.track:first-child { border-top: 0 }
.track:hover { background: var(--wash) }
.track.on { color: var(--ink); background: var(--wash) }
.track.on .track-t { font-weight: 700 }
.track-n { font-family: var(--m); font-size: 11px; color: var(--accent2) }
.track-t { font-size: 14.5px }
.track-k { font-family: var(--m); font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink3) }
</style>
