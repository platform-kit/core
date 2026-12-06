<script setup lang="ts">
import { computed } from 'vue'
import { WORD_FADE, wordTimes, type CaptionCue, type CaptionLanguage } from '../../lib/media-captions.js'

/*
 * THE KIT'S CAPTION LINE (openspec: media-captions). `lower`: over a video someone is watching, the way a film
 * subtitle sits, on a scrim that is there only while a line is. `center`: inside the audio visualizer, larger,
 * in the middle of the scene. One line at a time in the site's display face; a line fades and sharpens in and
 * softens out, and the first line fades in too. Lines never overlap: back-to-back lines take turns, the old one
 * fading out, a gap of at least 3 frames, then the new one fading in. Under reduced motion a line simply changes.
 * In the visualizer, within a line the words come on as they are said (the source's word times, else an even spread): the whole
 * line is laid out from the start, so nothing reflows, and each word fades up in its place. The text is in the page for assistive technology, never a live region: a cue is not announced.
 * A site's own renderer (media.captionRenderers) receives the same props.
 */
const props = withDefaults(defineProps<{
  cue: CaptionCue | null
  cues?: CaptionCue[]
  time?: number
  playing?: boolean
  language?: string
  languages?: CaptionLanguage[]
  reducedMotion?: boolean
  options?: Record<string, unknown>
  placement?: 'lower' | 'center'
}>(), { cues: () => [], time: 0, playing: false, language: '', languages: () => [], reducedMotion: false, options: () => ({}), placement: 'lower' })
const shown = computed(() => props.cue)
/* each word of the line, and whether it has been said by now */
const words = computed(() => {
  const cue = shown.value
  if (!cue) return []
  const next = props.cues.find((c) => c.start > cue.start)
  const times = wordTimes(cue, next?.start)
  /* a word's fade ends as it is said (media-captions.ts, caption timing) */
  /* over video the whole line comes at once; word by word is the visualizer's */
  const whole = props.placement !== 'center'
  return cue.text.split(' ').map((text, i) => ({ text, said: whole || props.time >= times[i] - WORD_FADE }))
})
</script>

<template>
  <div class="cap" :class="['cap-' + placement, { 'cap-has': !!shown, 'cap-still': reducedMotion }]" :lang="language || undefined">
    <Transition :name="reducedMotion ? 'cap-none' : 'cap-fade'" :mode="reducedMotion ? undefined : 'out-in'" appear>
      <p v-if="shown" :key="shown.start + ':' + shown.text" class="cap-line"><template v-for="(w, i) in words" :key="i"><span class="cap-word" :class="{ said: w.said }">{{ w.text }}</span>{{ i < words.length - 1 ? ' ' : '' }}</template></p>
    </Transition>
  </div>
</template>

<style scoped>
.cap {
  position: absolute; inset: 0; z-index: 1; display: grid; pointer-events: none; container-type: size;
}
.cap-line {
  grid-area: 1 / 1; margin: 0; color: #fff; text-align: center; text-wrap: balance;
  font-family: var(--fd, var(--f, inherit)); font-weight: 500; letter-spacing: -0.01em;
}

/* over a watched video: low, film-subtitle size, a scrim only while a line shows */
/* the line sits just above the player's control bar (its top is 55px up the frame, 48px on a phone) */
.cap-lower { align-items: end; justify-items: center; padding: 0 7% 68px }
.cap-lower::before {
  content: ''; position: absolute; inset: 45% 0 0 0; z-index: -1;
  background: linear-gradient(to bottom, rgb(0 0 0 / 0), rgb(0 0 0 / .5));
  opacity: 0; transition: opacity 500ms ease;
}
.cap-lower.cap-has::before { opacity: 1 }
.cap-lower .cap-line {
  max-width: 30em; font-size: clamp(15px, 3.2cqi, 34px); line-height: 1.28;
  text-shadow: 0 1px 2px rgb(0 0 0 / .6), 0 0 22px rgb(0 0 0 / .45);
}

/* inside the visualizer: centred and larger, the scene behind it */
.cap-center { align-items: center; justify-items: center; padding: 10% 9% }
.cap-center .cap-line {
  max-width: 20em; font-size: clamp(19px, 4.8cqi, 54px); line-height: 1.18;
  text-shadow: 0 2px 30px rgb(0 0 0 / .55), 0 1px 3px rgb(0 0 0 / .5);
}

/* in: a long ease-out, so a line settles rather than lands; out: a gentle ease-in-out */
/* a word comes up in its place: from faint and soft to full, eased out */
/* 280ms: WORD_FADE in media-captions.ts, which starts the fade that much before the word is said */
.cap-word { display: inline-block; opacity: 0; filter: blur(4px); transition: opacity 280ms cubic-bezier(.22, 1, .36, 1), filter 280ms cubic-bezier(.22, 1, .36, 1) }
.cap-word.said { opacity: 1; filter: none }
.cap-still .cap-word { transition: none }
/* LINE_ENTER, LINE_GAP and LINE_LEAVE in media-captions.ts: a 450ms fade-in after a 125ms gap, a 350ms fade-out */
/* in: a soft start and a long settle; out: eased at both ends, so neither lands or cuts */
.cap-fade-enter-active, .cap-fade-appear-active { transition: opacity 450ms cubic-bezier(.33, 0, .15, 1) 125ms, filter 450ms cubic-bezier(.33, 0, .15, 1) 125ms, transform 450ms cubic-bezier(.33, 0, .15, 1) 125ms }
.cap-fade-leave-active { transition: opacity 350ms cubic-bezier(.45, 0, .55, 1), filter 350ms cubic-bezier(.45, 0, .55, 1), transform 350ms cubic-bezier(.45, 0, .55, 1) }
.cap-fade-enter-from, .cap-fade-appear-from { opacity: 0; filter: blur(5px); transform: translateY(5px) }
.cap-fade-leave-to { opacity: 0; filter: blur(3px) }
.cap-center .cap-fade-leave-to { transform: translateY(-3px) }
.cap-still.cap-lower::before { transition: none }
@media (max-width: 600px) { .cap-lower { padding-bottom: 58px } }
@media (prefers-reduced-motion: reduce) {
  .cap-fade-enter-active, .cap-fade-appear-active, .cap-fade-leave-active, .cap-lower::before, .cap-word { transition: none }
}
</style>
