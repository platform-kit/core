<script setup lang="ts">
/*
 * An article read aloud (openspec: article-tts), in the audio embed's card: one player, one timeline over the whole
 * article (BookAudio.vue). The article is one page; everything about reading it — who reads, the voices, every
 * service's recording — is the one implementation the e-book reader uses too (lib/read-aloud.ts). The article's words
 * are cut into parts, the same for every voice, so a long article starts in seconds and the reader can seek anywhere
 * in it: a part not made yet is made next. Where no cloud service can read, an in-browser engine starts the moment the
 * player loads (a desktop that can run it only). The operating system's voice is never used: a browser that cannot run
 * an engine and has nothing made to play shows no player.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { speakable } from 'platformkit/lib/speech.js'
import type { VoiceEntry } from 'platformkit/modules/tts/index.js'
import { useReadAloud } from '../../lib/read-aloud.js'
import BookAudio from './BookAudio.vue'

type VoiceList = { voice?: string, voices?: (string | VoiceEntry)[] }
const props = defineProps<{ slug: string, body: string, settings?: boolean | (VoiceList & Record<string, unknown>) }>()
const R = us('library').reader || {}
const A = R.article || {}
const G = R.generate || {}
const PAGE = 'article'

const text = computed(() => speakable(props.body))
const ra = useReadAloud({
  kind: 'articles', slug: () => props.slug, settings: () => props.settings,
  pages: () => (text.value ? [{ key: PAGE, text: text.value }] : []), current: () => PAGE, startOnLoad: true,
})
const { canSpeak, cloud, voices, entries, shownVoice, played, stream, timeline } = ra
const started = computed(() => timeline.value.some((s: any) => s.src))

/* what the card says while a part is made */
const fill = (s: any, a: Record<string, unknown>) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (a[k] != null ? String(a[k]) : ''))
const mb = (n: number) => Math.round((n || 0) / 1048576)
const progress = computed(() => {
  if (cloud.value) return ra.cloudBusy.value ? { text: A['generate-starting'] || '', frac: 0 } : null
  const p = played.value, t = p?.track, s = ra.engine.value?.status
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
const shown = computed(() => started.value || !!cloud.value || canSpeak)
const failedNote = ref('')
function unavailable() { failedNote.value = A['generate-failed'] || '' }

onMounted(() => ra.start())
onBeforeUnmount(() => ra.stop())
</script>

<template>
  <BookAudio
    v-if="shown"
    variant="article"
    :parts="timeline"
    :title="A.eyebrow || ''"
    :voices="voices"
    :entries="entries"
    :voice="shownVoice"
    :item="slug"
    :resolve-audio="ra.makeRecording"
    :progress="progress"
    :stream="stream"
    @voice-change="ra.chooseVoice"
    @unavailable="unavailable"
    @started="ra.continueRecording"
    @need="ra.needPart"
  />
  <p v-if="failedNote" class="tts-note" role="alert">{{ failedNote }}</p>
</template>

<style scoped>
.tts-note { margin: 10px 0 0; font: 12px var(--m); color: var(--ink3) }
</style>
