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
  <div v-if="bannerShown" class="consent" role="region" :aria-label="W.label">
    <p class="consent-text">{{ W.text }}</p>
    <div class="consent-actions">
      <button type="button" class="consent-btn" @click="choose('yes', 'banner')">{{ W.accept }}</button>
      <button type="button" class="consent-btn" @click="choose('no', 'banner')">{{ W.decline }}</button>
      <a class="consent-policy" :href="W['policy-href'] || '/privacy'">{{ W.policy }}</a>
    </div>
  </div>
</template>

<style>
/* bottom-left, clear of the support chat's launcher and its prompt in the bottom-right corner */
.consent { position: fixed; z-index: 1500; left: 24px; bottom: 24px; width: min(640px, calc(100vw - 420px)); box-sizing: border-box;
  display: flex; align-items: center; gap: 16px 24px; padding: 16px 18px; border: 1px solid var(--hair); border-radius: 14px;
  background: var(--paper); color: var(--ink); box-shadow: 0 10px 30px rgba(0, 0, 0, .12); font-family: var(--f);
  animation: consent-in .28s ease-out both; }
.consent-text { margin: 0; flex: 1; font-size: 14px; line-height: 1.5; }
.consent-actions { display: flex; align-items: center; gap: 8px; flex: none; }
/* the two choices: one look, one size, one weight */
.consent-btn { font: 600 14px/1 var(--f); min-width: 96px; padding: 11px 18px; border-radius: 999px; border: 1px solid var(--ink);
  background: var(--ink); color: var(--paper); cursor: pointer; }
.consent-btn:hover { opacity: .85; }
.consent-btn:focus-visible, .consent-policy:focus-visible { outline: 2px solid var(--accent, var(--ink)); outline-offset: 2px; }
.consent-policy { margin-left: 6px; font-size: 13px; color: var(--ink3, var(--ink)); text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; }
@keyframes consent-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { .consent { animation: none; } }
@media (max-width: 1060px) { .consent { flex-direction: column; align-items: stretch; width: min(520px, calc(100vw - 112px)); } }
@media (max-width: 640px) {
  .consent { left: 10px; right: 10px; bottom: 10px; width: auto; padding: 14px; gap: 12px; }
  .consent-actions { flex-wrap: wrap; }
  .consent-btn { flex: 1; }
  .consent-policy { width: 100%; margin: 2px 0 0; text-align: center; }
}
</style>
