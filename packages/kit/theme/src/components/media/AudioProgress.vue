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
  height: 34px;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  touch-action: pan-y;
}
.audio-progress:focus { outline: none }
.audio-progress:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px; border-radius: 999px }
.audio-progress::-webkit-slider-runnable-track {
  height: 8px;
  border-radius: 999px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--paper) 18%, transparent), transparent 70%),
    linear-gradient(90deg, var(--accent) 0%, var(--accent2, var(--accent)) var(--progress), color-mix(in srgb, var(--accent) 22%, var(--paper)) var(--progress), color-mix(in srgb, var(--ink) 24%, var(--paper)) 100%);
  box-shadow: inset 0 1px 2px #00000018, 0 1px 0 #ffffff20;
  transition: height 160ms ease;
}
.audio-progress::-moz-range-track {
  height: 8px;
  border-radius: 999px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 22%, var(--paper)), color-mix(in srgb, var(--ink) 24%, var(--paper)));
}
.audio-progress::-moz-range-progress {
  height: 8px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent), var(--accent2, var(--accent)));
}
.audio-progress::-webkit-slider-thumb {
  appearance: none;
  box-sizing: border-box;
  width: 20px;
  height: 20px;
  margin-top: -6px;
  border: 2px solid var(--paper);
  border-radius: 50%;
  background: linear-gradient(145deg, var(--accent2, var(--accent)), var(--accent));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent2, var(--accent)) 32%, transparent), 0 3px 9px #00000045, inset 0 1px 2px #ffffff70;
  transition: width 160ms ease, height 160ms ease, margin 160ms ease, box-shadow 160ms ease;
}
.audio-progress::-moz-range-thumb {
  box-sizing: border-box;
  width: 20px;
  height: 20px;
  border: 2px solid var(--paper);
  border-radius: 50%;
  background: linear-gradient(145deg, var(--accent2, var(--accent)), var(--accent));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent2, var(--accent)) 32%, transparent), 0 3px 9px #00000045, inset 0 1px 2px #ffffff70;
  transition: width 160ms ease, height 160ms ease, box-shadow 160ms ease;
}
.audio-progress:hover::-webkit-slider-runnable-track { height: 9px }
.audio-progress:hover::-webkit-slider-thumb {
  width: 24px;
  height: 24px;
  margin-top: -8px;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent2, var(--accent)) 25%, transparent), 0 3px 9px #00000045, inset 0 1px 2px #ffffff70;
}
.audio-progress:hover::-moz-range-track,
.audio-progress:hover::-moz-range-progress { height: 9px }
.audio-progress:hover::-moz-range-thumb {
  width: 24px;
  height: 24px;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent2, var(--accent)) 25%, transparent), 0 3px 9px #00000045, inset 0 1px 2px #ffffff70;
}
.audio-progress:focus-visible::-webkit-slider-thumb,
.audio-progress:focus-visible::-moz-range-thumb {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent2, var(--accent)) 25%, transparent), 0 3px 9px #00000045, inset 0 1px 2px #ffffff70;
}
.audio-progress:disabled { cursor: default; opacity: .8 }
@media (prefers-reduced-motion: reduce) {
  .audio-progress::-webkit-slider-runnable-track,
  .audio-progress::-webkit-slider-thumb,
  .audio-progress::-moz-range-thumb { transition: none }
}
</style>
