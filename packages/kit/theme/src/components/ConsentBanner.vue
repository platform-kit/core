<script setup lang="ts">
/*
 * THE ADVERTISING-COOKIE BANNER (openspec: tracking-consent): shown to a visitor in an opt-in region, while a module that
 * uses advertising tags is on and configured, until they choose. At the foot of the page, never over the reading: not a
 * modal, nothing behind it is blocked. Accept and Decline are the same size and weight, and nothing is chosen for them.
 * It fades in once, and not at all with reduced motion. Words from the `privacy` scope.
 */
import { computed } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { bannerShown, choose } from 'platformkit/lib/consent.js'

const W = computed(() => ((us('privacy').banner || {}).main || {}))
</script>

<template>
  <div v-if="bannerShown" class="cb" role="region" :aria-label="W.label">
    <p class="cb-text">{{ W.text }}</p>
    <div class="cb-actions">
      <button type="button" class="cb-btn" @click="choose('yes', 'banner')">{{ W.accept }}</button>
      <button type="button" class="cb-btn" @click="choose('no', 'banner')">{{ W.decline }}</button>
      <a class="cb-policy" :href="W['policy-href'] || '/privacy'">{{ W.policy }}</a>
    </div>
  </div>
</template>

<style>
/* bottom-left, clear of the support chat's launcher and its prompt in the bottom-right corner */
.cb { position: fixed; z-index: 1500; left: 24px; bottom: 24px; width: min(640px, calc(100vw - 420px)); box-sizing: border-box;
  display: flex; align-items: center; gap: 16px 24px; padding: 16px 18px; border: 1px solid var(--hair); border-radius: 14px;
  background: var(--paper); color: var(--ink); box-shadow: 0 10px 30px rgba(0, 0, 0, .12); font-family: var(--f);
  animation: cb-in .28s ease-out both; }
.cb-text { margin: 0; flex: 1; font-size: 14px; line-height: 1.5; }
.cb-actions { display: flex; align-items: center; gap: 8px; flex: none; }
/* the two choices: one look, one size, one weight */
.cb-btn { font: 600 14px/1 var(--f); min-width: 96px; padding: 11px 18px; border-radius: 999px; border: 1px solid var(--ink);
  background: var(--ink); color: var(--paper); cursor: pointer; }
.cb-btn:hover { opacity: .85; }
.cb-btn:focus-visible, .cb-policy:focus-visible { outline: 2px solid var(--accent, var(--ink)); outline-offset: 2px; }
.cb-policy { margin-left: 6px; font-size: 13px; color: var(--ink3, var(--ink)); text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; }
@keyframes cb-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { .cb { animation: none; } }
@media (max-width: 1060px) { .cb { flex-direction: column; align-items: stretch; width: min(520px, calc(100vw - 112px)); } }
@media (max-width: 640px) {
  .cb { left: 10px; right: 10px; bottom: 10px; width: auto; padding: 14px; gap: 12px; }
  .cb-actions { flex-wrap: wrap; }
  .cb-btn { flex: 1; }
  .cb-policy { width: 100%; margin: 2px 0 0; text-align: center; }
}
</style>
