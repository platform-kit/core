<script setup lang="ts">
/*
 * "DO NOT SHARE MY PERSONAL INFORMATION", at /privacy-choices (openspec: tracking-consent): where any visitor stops sharing
 * what they do here with advertising partners, or shares again. The footer links here on every page while a module that
 * uses advertising tags is on. A browser sending Global Privacy Control is told its signal is honoured, and cannot share
 * from here: the signal wins. The answer is this browser's, and a signed-in person's account keeps it too. Words from
 * the `privacy` scope.
 */
import { computed, ref, onMounted } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { setHead } from 'platformkit/lib/seo.js'
import { advertising, consentYes, gpc, choose } from 'platformkit/lib/consent.js'
import SiteLayout from '../layouts/SiteLayout.vue'

const W = computed(() => ((us('privacy').choices || {}).main || {}))
const P = computed(() => ((us('privacy').banner || {}).main || {}))
const saved = ref(false)
/* the module that enables advertising answers a moment after the page: until then, nothing is said either way */
const settled = ref(false)
onMounted(() => { setHead({ title: W.value.title || 'Privacy choices', description: W.value.lead || '' }); setTimeout(() => { settled.value = true }, 1500) })
function pick(answer: 'yes' | 'no') { choose(answer, 'link'); saved.value = true }
</script>

<template>
  <SiteLayout>
    <div class="pc">
      <h1 class="pc-title">{{ W.title }}</h1>
      <p class="pc-lead">{{ W.lead }}</p>
      <template v-if="advertising">
        <p class="pc-state" :class="consentYes ? 'is-on' : 'is-off'" role="status">
          <span class="pc-dot" aria-hidden="true"></span>{{ gpc ? W.gpc : consentYes ? W.sharing : W['not-sharing'] }}
        </p>
        <div v-if="!gpc" class="pc-actions">
          <button type="button" class="pc-btn" :aria-pressed="!consentYes" @click="pick('no')">{{ W.stop }}</button>
          <button type="button" class="pc-btn" :aria-pressed="consentYes" @click="pick('yes')">{{ W.share }}</button>
        </div>
        <p v-if="saved" class="pc-saved">{{ W.saved }}</p>
      </template>
      <p v-else-if="settled" class="pc-state is-off" role="status"><span class="pc-dot" aria-hidden="true"></span>{{ W.off }}</p>
      <p class="pc-foot"><a :href="P['policy-href'] || '/privacy'">{{ W.policy }}</a></p>
    </div>
  </SiteLayout>
</template>

<style>
.pc { max-width: 600px; margin: 0 auto; padding: 72px 24px 96px; box-sizing: border-box; font-family: var(--f); color: var(--ink); }
.pc-title { margin: 0 0 14px; font-family: var(--fd, var(--f)); font-size: clamp(28px, 4vw, 38px); line-height: 1.15; }
.pc-lead { margin: 0 0 28px; font-size: 17px; line-height: 1.6; color: var(--ink2, var(--ink)); }
.pc-state { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 18px; padding: 14px 16px; border: 1px solid var(--hair); border-radius: 12px; font-size: 15px; line-height: 1.5; }
.pc-dot { flex: none; width: 9px; height: 9px; margin-top: 7px; border-radius: 50%; background: var(--ink3, var(--ink)); }
.pc-state.is-on .pc-dot { background: var(--accent, var(--ink)); }
.pc-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.pc-btn { font: 600 15px/1 var(--f); min-width: 150px; padding: 13px 20px; border-radius: 999px; border: 1px solid var(--ink); background: transparent; color: var(--ink); cursor: pointer; }
.pc-btn[aria-pressed="true"] { background: var(--ink); color: var(--paper); }
.pc-btn:focus-visible { outline: 2px solid var(--accent, var(--ink)); outline-offset: 2px; }
.pc-saved { margin: 14px 0 0; font-size: 14px; color: var(--ink3, var(--ink)); }
.pc-foot { margin: 36px 0 0; font-size: 14px; }
.pc-foot a { color: var(--ink); text-underline-offset: 2px; }
@media (max-width: 640px) { .pc { padding: 44px 18px 72px; } .pc-btn { flex: 1; min-width: 0; } }
</style>
