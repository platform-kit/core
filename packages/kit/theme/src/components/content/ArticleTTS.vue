<script setup lang="ts">
/*
 * An article read aloud (openspec: article-tts), in the audio embed's card: one player, one timeline over the whole
 * article (BookAudio.vue). Who reads, which voices are offered and the provider's recording are the shared rules
 * (lib/read-aloud.ts), the same as the e-book reader's; this keeps the in-browser engine's recording of the article.
 * The article's words are cut into parts (lib/chunks.ts recordingParts), the same for every voice, so a long article
 * starts in seconds and the reader can seek anywhere in it: a part not made yet is made next.
 * The in-browser engine is made in this browser part by part, kept here and shared to the bucket when signed in, and
 * joined into the whole here once every part is made; where the provider cannot be used it starts the moment the
 * player loads (a desktop that can run it only). The operating system's voice is never used: a browser that cannot
 * run an engine and has nothing made to play shows no player.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { speakable } from 'platformkit/lib/speech.js'
import { warmFirst, loadAudiobook, type VoiceEntry } from 'platformkit/modules/tts/index.js'
import { useReadAloud, waitFor } from '../../lib/read-aloud.js'
import BookAudio from './BookAudio.vue'

type VoiceList = { voice?: string, voices?: (string | VoiceEntry)[] }
const props = defineProps<{ slug: string, body: string, settings?: boolean | (VoiceList & { provider?: VoiceList, browser?: VoiceList & { engine?: string } }) }>()
const R = us('library').reader || {}
const A = R.article || {}
const G = R.generate || {}
const FOLDER = 'articles'

const text = computed(() => speakable(props.body))
const engine = shallowRef<any>(null)   /* modules/tts/lib/audiobook.ts, loaded when first needed */
const ra = useReadAloud({
  kind: FOLDER, slug: () => props.slug, text: () => text.value, settings: () => props.settings,
  engineDown: () => engine.value?.status?.down || {},
  onOwnVoice: () => { void switchRecording() },
})
const { canSpeak, useProvider, browserChoice, ownVoice, voices, entries, shownVoice } = ra

/* ---- the in-browser voice ---- */
const rec = shallowRef<any>(null)      /* the engine's recording of this text: its whole name and its parts */
async function engineReady() {
  const m = engine.value || (engine.value = await loadAudiobook())
  if (!rec.value) rec.value = await m.recordingOf(text.value, ra.entryOf(ownVoice.value), browserChoice.value.engine)
  await m.hydrate(m.hashesOf(rec.value))
  await m.probeRecording(props.slug, rec.value, FOLDER)
  return m
}
const played = computed(() => (engine.value && rec.value ? engine.value.playback(rec.value) : null))
/* the in-browser voice's part being made is heard while it is made, where this browser can play it (lib/live.ts) */
const stream = computed(() => (engine.value && !useProvider.value ? engine.value.live : null))
const hearing = () => !!stream.value?.supported && !!played.value?.list.some((s: any) => s.making && s.live)

/* ---- what the player is handed: one timeline, from whichever voice is playing ---- */
const parts = computed(() => ra.providerTimeline.value || (useProvider.value ? [] : played.value ? played.value.list : []))
const started = computed(() => parts.value.some((s: any) => s.src))

async function findRecording() {
  if (!text.value) return
  if (useProvider.value) await ra.findProvider()
  if (!useProvider.value) await startOwnVoice()
}
/* the provider cannot be used: the engine is the only way to a recording, so it starts now (what is already made,
   here or in the bucket, is found first) */
async function startOwnVoice() {
  const m = await engineReady().catch(() => null)
  if (!m || useProvider.value) return null
  if (canSpeak && played.value?.more) m.startRecording(props.slug, rec.value, '', FOLDER)
  return m
}
/* play pressed with nothing made: the first part, from the provider or the engine; true once it exists */
async function makeRecording(): Promise<boolean> {
  if (useProvider.value && await ra.providerFirst()) return true
  const m = await startOwnVoice()
  if (!m) return false
  if (played.value?.queue.length || hearing()) return true
  if (!canSpeak) return false
  return waitFor(() => !!played.value?.queue.length || hearing(), () => !!played.value?.failed)
}
/* the reader is at, or sought to, a part not made yet */
function needPart(i: number) {
  if (useProvider.value) { void ra.makeProviderFrom(i); return }
  if (engine.value && rec.value) engine.value.needPart(props.slug, rec.value, i, FOLDER, canSpeak)
}
/* playing began: the rest are made from here on, while it plays */
function continueRecording() {
  if (useProvider.value) { ra.continueProvider(); return }
  const m = engine.value
  if (!m || !rec.value || !played.value?.more) return
  if (canSpeak) m.startRecording(props.slug, rec.value, '', FOLDER)
  else void m.fetchRecording(props.slug, rec.value, FOLDER)
}
/* the provider stopped being what plays (it failed, the reader signed out, an engine voice was chosen): the engine
   picks up; it began to be what plays: what the engine had waiting leaves its queue and the provider's recording is found */
watch(useProvider, (yes, was) => {
  if (was && !yes) { rec.value = null; void startOwnVoice() }
  else if (yes && !was) { if (engine.value && rec.value) engine.value.dropRecording(rec.value); void findRecording() }
})

/* what the card says while a part is made */
const fill = (s: any, a: Record<string, unknown>) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (a[k] != null ? String(a[k]) : ''))
const mb = (n: number) => Math.round((n || 0) / 1048576)
const progress = computed(() => {
  if (useProvider.value) return ra.providerBusy.value ? { text: A['generate-starting'] || '', frac: 0 } : null
  const p = played.value, t = p?.track, s = engine.value?.status
  if (!p || !p.more || !t || !s) return null
  const frac = (p.part - 1 + (t.pieces ? t.piece / t.pieces : 0)) / p.parts
  if (t.status === 'generating') {
    if (p.queue.length) return { text: fill(A['generate-speaking'], { i: p.part, n: p.parts }), frac }
    return t.pieces ? { text: fill(A['generate-speaking'], { i: t.piece, n: t.pieces }), frac: t.piece / t.pieces } : loadingLine(s) || { text: A['generate-starting'] || '', frac: 0 }
  }
  if (t.status === 'queued') return loadingLine(s) || { text: '', frac: 0 }
  return null
})
function loadingLine(s: any) {
  const { done, total } = s.download
  if (s.phase === 'downloading') return { text: mb(total) ? fill(G.downloading, { done: mb(done), total: mb(total) }) : G.loading || '', frac: total ? done / total : 0 }
  return s.phase === 'loading' ? { text: G.loading || '', frac: 0 } : null
}

/* the player shows when there is something to play or a way to make it */
const shown = computed(() => started.value || useProvider.value || canSpeak)
const failedNote = ref('')
function unavailable() { failedNote.value = A['generate-failed'] || '' }

/* another engine voice: its own recording, kept apart from the others; the old one's waiting parts leave the queue and
   the player waits where it is for the part under the playhead (made first, as for a seek) */
async function switchRecording() {
  const next = ownVoice.value, key = browserChoice.value.engine
  const m = engine.value
  if (!m) { void startOwnVoice(); return }
  const old = rec.value
  const fresh = await m.recordingOf(text.value, ra.entryOf(next), key)
  if (ownVoice.value !== next || browserChoice.value.engine !== key) return
  await m.hydrate(m.hashesOf(fresh))
  if (ownVoice.value !== next) return
  if (old) m.dropRecording(old)
  rec.value = fresh
  await m.probeRecording(props.slug, fresh, FOLDER)
  if (canSpeak && played.value?.more && ownVoice.value === next && !useProvider.value) m.startRecording(props.slug, fresh, '', FOLDER)
}
/* this page is read in this engine: its files come down before any other's */
watch(() => browserChoice.value.engine, (key) => { if (canSpeak) warmFirst(key) }, { immediate: true })
watch(() => browserChoice.value.engine, (now, was) => { if (now !== was && rec.value) void switchRecording() })

onMounted(() => { ra.start(); void findRecording() })
watch(() => [props.slug, props.body] as const, () => { rec.value = null; if (!useProvider.value) void startOwnVoice() })
onBeforeUnmount(() => { ra.stop(); if (engine.value) engine.value.stop() })
</script>

<template>
  <BookAudio
    v-if="shown"
    variant="article"
    :parts="parts"
    :title="A.eyebrow || ''"
    :voices="voices"
    :entries="entries"
    :voice="shownVoice"
    :item="slug"
    :resolve-audio="makeRecording"
    :progress="progress"
    :stream="stream"
    @voice-change="ra.chooseVoice"
    @unavailable="unavailable"
    @started="continueRecording"
    @need="needPart"
  />
  <p v-if="failedNote" class="tts-note" role="alert">{{ failedNote }}</p>
</template>

<style scoped>
.tts-note { margin: 10px 0 0; font: 12px var(--m); color: var(--ink3) }
</style>
