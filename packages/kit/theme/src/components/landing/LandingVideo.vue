<script setup lang="ts">
import { md } from './md.js'
import SectionHead from './SectionHead.vue'
import MediaPlayer from '../media/MediaPlayer.vue'
/*
 * Video: one video with a caption — a file, a YouTube or Vimeo address in the site's player
 * (MediaPlayer), or a Loom address in Loom's embed. Nothing loads from the provider until the
 * reader presses play: until then the poster stands in (the page's, else the provider's still).
 *
 * Slots for a look's skin: `head` and `player`.
 */
const props = defineProps({
  eyebrow: { type: String, default: '' },
  heading: { type: String, default: '' },
  lead: { type: String, default: '' },
  video: { type: String, default: '' },
  poster: { type: String, default: '' },
  caption: { type: String, default: '' },
  size: { type: String, default: 'wide' },    /* wide | narrow */
})
</script>

<template>
  <section class="lpsec lpvideo">
    <div class="lpwrap">
      <slot name="head" :eyebrow="eyebrow" :heading="heading" :lead="lead"><SectionHead :eyebrow="eyebrow" :heading="heading" :lead="lead" center /></slot>
      <slot name="player" :video="video" :poster="poster" :caption="caption" :md="md">
        <figure v-if="video" class="lpvd lprv" :class="'lpvd-' + size">
          <MediaPlayer :src="video" :poster="poster" :title="heading || caption || ''" />
          <figcaption v-if="caption" v-html="md(caption)"></figcaption>
        </figure>
      </slot>
    </div>
  </section>
</template>

<style scoped>
.lpvd { margin: 0 auto; display: flex; flex-direction: column; gap: 14px; align-items: center }
.lpvd-wide { max-width: 960px } .lpvd-narrow { max-width: 680px }
.lpvd figcaption { font-size: 14px; color: var(--ink3); text-align: center }
</style>
