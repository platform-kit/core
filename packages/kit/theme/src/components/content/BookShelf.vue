<script setup lang="ts">
import { computed } from 'vue'
import { masteryOf } from 'platformkit/lib/mastery.js'
import Trophy from '../Trophy.vue'
import BookThumb from './BookThumb.vue'
import { bookShelf, bookProgress, us } from 'platformkit/lib/content.js'
const books = computed(() => bookShelf().map((b: { slug: string; title: string }) => ({ ...b, prog: bookProgress(b.slug) })))
const S = us('library').shelf.page
const P = us('library').progress.label
const TR = us('library').trophy.tier
</script>

<template>
  <div class="wrap">
    <header class="pk-head">
      <p v-if="S.eyebrow" class="lpeyebrow pk-eyebrow">{{ S.eyebrow }}</p>
      <h1>{{ S.heading }}</h1>
      <p class="subtitle">{{ S.subtitle }}</p>
    </header>
  </div>

  <div class="wrap shelfwrap">
    <BookThumb v-for="b in books" :key="b.slug" :book="b" :progress-aria-read="P['aria-read']">
      <template #after-meta>
        <span v-if="b.prog.opened" class="slot-prog">{{ b.prog.pct === 100 ? P.finished : b.prog.pct + '% ' + P.read }}</span>
        <span v-if="masteryOf(b.slug).tier" class="slot-trophy" :class="'is-' + masteryOf(b.slug).tier"><Trophy :tier="masteryOf(b.slug).tier!" :size="18" />{{ TR[masteryOf(b.slug).tier!] }}</span>
      </template>
    </BookThumb>
    <p v-if="!books.length" class="tabintro">{{ S.empty }}</p>
  </div>
</template>

<style scoped>
.shelfwrap { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 18px; padding-bottom: 80px }
@media (max-width: 640px) { .shelfwrap { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px } }   /* two to a row on a phone, never one tall book after another */
.slot-trophy { display: inline-flex !important; align-items: center; gap: 5px; margin-top: 6px; font-family: var(--m); font-size: 10px; letter-spacing: .08em; text-transform: uppercase }
.slot-trophy.is-bronze { color: #a3612c !important } .slot-trophy.is-silver { color: #7c8593 !important } .slot-trophy.is-gold { color: #b8811c !important }
.slot-prog { font-family: var(--m); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase;
  color: var(--accent); margin-top: 5px }
</style>
