<script setup lang="ts">
/*
 * THE CODE SCREEN (openspec: two-factor-auth), mounted by the shell over every page and the admin. It stands in front of
 * the page — nothing behind it shows — while the person signed in owes the second step here:
 *   - they turned two-step sign-in on, or a requirement covers them everywhere: on every page, from the moment they sign
 *     in with a password;
 *   - a requirement covering them names this page: here, and only here.
 * With an app, it asks for its code. Without one, where it is required of them, it walks them through setting one up
 * first. Either way the session passes to aal2 and the page is theirs; the server already refused them meanwhile, so
 * nothing behind this screen was ever only hidden.
 */
import { computed, ref, watch, nextTick } from 'vue'
import { us } from 'platformkit/lib/strings.js'
import { route } from 'platformkit/lib/router.js'
import { isSignedIn, signOut } from 'platformkit/lib/auth.js'
import { standing, loaded, owedOn, verifiedApps, enterCode } from '../lib/standing.js'
import CodeField from './CodeField.vue'
import SetupPanel from './SetupPanel.vue'

const W = computed(() => (us('two-factor').gate || {}).main || {})
const A = computed(() => (us('two-factor').account || {}).main || {})
const shown = computed(() => isSignedIn.value && loaded.value && !!standing.value && owedOn(route.value))
const hasApp = computed(() => verifiedApps.value.length > 0)
const busy = ref(false), error = ref('')
const box = ref<HTMLElement | null>(null)

/* while it stands, the page behind it neither scrolls nor takes focus */
watch(shown, async (on) => {
  if (typeof document === 'undefined') return
  document.documentElement.style.overflow = on ? 'hidden' : ''
  if (on) { await nextTick(); box.value?.focus() }
}, { immediate: true })

async function code(c: string) {
  busy.value = true; error.value = ''
  try { await enterCode(c) } catch { error.value = W.value.wrong } finally { busy.value = false }
}
</script>

<template>
  <div v-if="shown" class="tfg" role="dialog" aria-modal="true" aria-labelledby="tfg-title">
    <div ref="box" class="tfg-box" tabindex="-1">
      <template v-if="hasApp">
        <h1 id="tfg-title" class="tfg-title">{{ W.title }}</h1>
        <p class="tfg-lead">{{ W.lead }}</p>
        <CodeField :label="W['code-label']" :busy="busy" :error="error" @code="code" />
        <p v-if="busy" class="tfg-quiet" role="status">{{ W.working }}</p>
        <p class="tfg-quiet">{{ W.lost }}</p>
      </template>
      <template v-else>
        <h1 id="tfg-title" class="tfg-title">{{ W['setup-title'] }}</h1>
        <p class="tfg-lead">{{ W['needs-setup'] }}</p>
        <SetupPanel :name="A['first-app']" />
      </template>
      <button type="button" class="tfg-out" @click="signOut">{{ W['sign-out'] }}</button>
    </div>
  </div>
</template>

<style>
.tfg { position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; padding: 24px; overflow: auto;
  background: var(--paper); color: var(--ink); font-family: var(--f); }
.tfg-box { width: min(560px, 100%); display: grid; gap: 16px; outline: none; }
.tfg-title { margin: 0; max-width: none; font: 700 clamp(26px, 4vw, 34px)/1.15 var(--fd, var(--f)); letter-spacing: -.01em; }
.tfg-lead { margin: 0; font-size: 16px; line-height: 1.55; color: var(--ink2, var(--ink)); }
.tfg-quiet { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--ink3, var(--ink)); }
.tfg-out { justify-self: start; margin-top: 8px; padding: 0; border: 0; background: none; font: 600 13.5px/1 var(--f); color: var(--ink2, var(--ink));
  text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.tfg-out:focus-visible { outline: 2px solid var(--accent, var(--ink)); outline-offset: 3px; }
@media (max-width: 560px) { .tfg { place-items: start center; padding: 56px 18px 32px; } }
</style>
