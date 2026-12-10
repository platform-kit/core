<script setup lang="ts">
/*
 * THE SHAPE OF WHAT IS COMING (openspec: page-delivery, a page never waits on a reader's own data). A screen whose
 * reader data is still on its way after the page is shown holds its space with these lines, shimmering, so the answer
 * fills it without moving the layout and nothing claims the reader has nothing before the backend has said so.
 *
 *   <WaitLines />                 three lines of text
 *   <WaitLines :lines="5" />      a list
 *   <WaitLines block="180px" />   a card or a chart: one block of that height
 */
withDefaults(defineProps<{ lines?: number; block?: string }>(), { lines: 3, block: '' })
const WIDTHS = ['92%', '78%', '64%', '86%', '70%']
</script>

<template>
  <div class="pk-wait" role="status" aria-busy="true" aria-label="Loading">
    <i v-if="block" class="pk-wait-block" :style="{ height: block }" />
    <template v-else>
      <i v-for="n in lines" :key="n" :style="{ width: WIDTHS[(n - 1) % WIDTHS.length] }" />
    </template>
  </div>
</template>

<style scoped>
.pk-wait { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 }
.pk-wait i { display: block; height: 12px; border-radius: 6px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--ink) 6%, transparent) 0%, color-mix(in srgb, var(--ink) 11%, transparent) 40%, color-mix(in srgb, var(--ink) 6%, transparent) 80%);
  background-size: 300% 100%; animation: pk-wait 1.4s ease-in-out infinite }
.pk-wait i.pk-wait-block { width: 100%; border-radius: 10px }
@keyframes pk-wait { from { background-position: 100% 0 } to { background-position: -100% 0 } }
@media (prefers-reduced-motion: reduce) { .pk-wait i { animation: none } }
</style>
