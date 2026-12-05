<script setup lang="ts">
import { onMounted, ref } from 'vue'

defineProps<{
  lock: { heading?: string; subtitle?: string; cta?: string }
}>()
const emit = defineEmits<{ unlock: [] }>()
const cta = ref<HTMLButtonElement | null>(null)

onMounted(() => cta.value?.focus())
</script>

<template>
  <div class="video-gate" role="dialog" aria-live="polite" :aria-label="lock.heading">
    <div class="video-gate-card">
      <span class="video-gate-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></svg>
      </span>
      <div class="video-gate-copy">
        <b>{{ lock.heading }}</b>
        <span>{{ lock.subtitle }}</span>
      </div>
      <button ref="cta" type="button" class="video-gate-cta" @click="emit('unlock')">{{ lock.cta }}</button>
    </div>
  </div>
</template>

<style scoped>
.video-gate {
  position: absolute; z-index: 5; inset: 0; display: grid; place-items: center; padding: 20px;
  border-radius: 16px; background: rgb(0 0 0 / .92); backdrop-filter: blur(2px);
}
.video-gate-card {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 16px;
  width: min(100%, 560px); padding: 22px; border: 1px solid var(--hair); border-radius: 22px;
  background: var(--paper); color: var(--ink); box-shadow: 0 20px 48px -24px #0009;
}
.video-gate-icon {
  display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--paper));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent);
}
.video-gate-copy { display: grid; gap: 4px; min-width: 0 }
.video-gate-copy b { color: var(--ink); font-family: var(--fd); font-size: 18px; font-weight: 600; line-height: 1.2 }
.video-gate-copy span { color: var(--ink2); font-family: var(--f); font-size: 14px; line-height: 1.45 }
.video-gate-cta {
  min-height: 44px; padding: 11px 22px; border: 0; border-radius: 999px; background: var(--ink); color: var(--paper);
  cursor: pointer; font: inherit; font-family: var(--f); font-size: 14px; font-weight: 600;
}
.video-gate-cta:focus-visible { outline: 2px solid var(--accent2, var(--accent)); outline-offset: 3px }
:global(.video-gate-enter-active) { transition: opacity 420ms ease }
:global(.video-gate-enter-from) { opacity: 0 }
:global(.video-gate-enter-active .video-gate-card) { transition: transform 620ms cubic-bezier(.2, .8, .2, 1) }
:global(.video-gate-enter-from .video-gate-card) { transform: translateY(14px) scale(.98) }
:global(.video-gate-leave-active) { transition: opacity 260ms ease }
:global(.video-gate-leave-to) { opacity: 0 }
@media (max-width: 600px) {
  .video-gate { padding: 12px }
  .video-gate-card { grid-template-columns: auto minmax(0, 1fr); gap: 12px; padding: 16px }
  .video-gate-icon { width: 42px; height: 42px }
  .video-gate-copy b { font-size: 16px }
  .video-gate-copy span { font-size: 13px }
  .video-gate-cta { grid-column: 1 / -1; width: 100% }
}
@media (prefers-reduced-motion: reduce) {
  :global(.video-gate-enter-active),
  :global(.video-gate-enter-active .video-gate-card),
  :global(.video-gate-leave-active) { transition: none }
}
</style>
