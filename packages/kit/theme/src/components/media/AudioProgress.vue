<script setup lang="ts">
const props = defineProps<{
  now: number
  total: number
  title: string
  disabled: boolean
}>()
const emit = defineEmits<{ seek: [position: number] }>()

function seek(event: Event) {
  emit('seek', Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <input
    class="audio-progress"
    type="range"
    min="0"
    :max="total || 1"
    :value="now"
    :style="{ '--progress': (total ? Math.min(100, now / total * 100) : 0) + '%' }"
    :aria-label="'Seek in ' + (title || 'audio')"
    :disabled="disabled"
    @input="seek"
  />
</template>

<style scoped>
.audio-progress {
  appearance: none;
  width: 100%;
  height: 24px;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  touch-action: pan-y;
}
.audio-progress:focus { outline: none }
.audio-progress:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px; border-radius: 999px }
.audio-progress::-webkit-slider-runnable-track {
  height: 3px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--accent2, var(--accent)) 0 var(--progress), color-mix(in srgb, var(--ink) 14%, var(--paper)) var(--progress) 100%);
  transition: height 140ms ease;
}
.audio-progress::-moz-range-track {
  height: 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 14%, var(--paper));
}
.audio-progress::-moz-range-progress { height: 3px; border-radius: 999px; background: var(--accent2, var(--accent)) }
.audio-progress::-webkit-slider-thumb {
  appearance: none;
  width: 8px;
  height: 8px;
  margin-top: -2.5px;
  border: 2px solid var(--paper);
  border-radius: 50%;
  background: var(--accent2, var(--accent));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent2, var(--accent)) 55%, transparent), 0 1px 3px #00000030;
  transition: width 140ms ease, height 140ms ease, margin 140ms ease;
}
.audio-progress::-moz-range-thumb {
  width: 5px;
  height: 5px;
  border: 2px solid var(--paper);
  border-radius: 50%;
  background: var(--accent2, var(--accent));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent2, var(--accent)) 55%, transparent), 0 1px 3px #00000030;
  transition: width 140ms ease, height 140ms ease;
}
.audio-progress:hover::-webkit-slider-runnable-track { height: 4px }
.audio-progress:hover::-webkit-slider-thumb { width: 11px; height: 11px; margin-top: -3.5px }
.audio-progress:hover::-moz-range-track,
.audio-progress:hover::-moz-range-progress { height: 4px }
.audio-progress:hover::-moz-range-thumb { width: 8px; height: 8px }
.audio-progress:disabled { cursor: default; opacity: .55 }
@media (prefers-reduced-motion: reduce) {
  .audio-progress::-webkit-slider-runnable-track,
  .audio-progress::-webkit-slider-thumb,
  .audio-progress::-moz-range-thumb { transition: none }
}
</style>
