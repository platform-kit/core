<script setup lang="ts">
/*
 * TWO-STEP SIGN-IN ON THE ACCOUNT PAGE (openspec: two-factor-auth). Shown while the site's policy offers it to this
 * person or requires it of them; nothing at all otherwise. Off: what it is and Turn on. Setting up: the panel. On: since
 * when, each app with its own Remove, and Add a backup app. Required: it says so, and the last app cannot be removed.
 */
import { computed, ref, watch } from 'vue'
import { us } from 'platformkit/lib/strings.js'
import { standing, loaded, verifiedApps, required, removeApp } from '../lib/standing.js'
import SetupPanel from './SetupPanel.vue'

const W = computed(() => (us('two-factor').account || {}).main || {})
const fill = (s: string, f: Record<string, string>) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => f[k] ?? '')
const when = (iso: string) => new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso))

const shown = computed(() => loaded.value && !!standing.value && standing.value.offered)
const on = computed(() => verifiedApps.value.length > 0)
const since = computed(() => verifiedApps.value.map((a) => a.created_at).sort()[0] || '')
const adding = ref<'' | 'first' | 'backup'>('')
const confirming = ref(''), busy = ref(''), note = ref(''), error = ref('')

/* the last app may not go while two-step sign-in is required of them */
const mayRemove = computed(() => !required.value || verifiedApps.value.length > 1)

/* the first app confirmed: the setup panel gives way to the list the moment the platform says so, so the moment is
   read here rather than from the panel, which is already gone */
watch(on, (now, was) => { if (now && !was && adding.value === 'first') { note.value = W.value['turned-on']; adding.value = '' } })
function done() { if (adding.value === 'backup') adding.value = '' }
async function remove(id: string) {
  busy.value = id; error.value = ''
  try { await removeApp(id); note.value = W.value.removed; confirming.value = '' }
  catch (e: any) { error.value = String(e?.message ?? e) }
  finally { busy.value = '' }
}
</script>

<template>
  <div v-if="shown" class="tfa" aria-labelledby="tfa-title">
    <div class="tfa-head">
      <h2 id="tfa-title" class="tfa-title">{{ W.title }}</h2>
      <span v-if="required" class="tfa-tag">{{ W.required }}</span>
    </div>
    <p class="tfa-lead">{{ W.lead }}</p>

    <template v-if="!on">
      <SetupPanel v-if="adding === 'first'" :name="W['first-app']" @done="done" />
      <div v-else><button type="button" class="tfa-go" @click="adding = 'first'; note = ''">{{ W['turn-on'] }}</button></div>
    </template>

    <template v-else>
      <p class="tfa-on"><span class="tfa-dot" aria-hidden="true"></span>{{ fill(W['on-since'], { date: when(since) }) }}</p>
      <ul class="tfa-apps" :aria-label="W.apps">
        <li v-for="a in verifiedApps" :key="a.id">
          <span class="tfa-app"><b>{{ a.name || W['first-app'] }}</b><i>{{ fill(W['app-added'], { date: when(a.created_at) }) }}</i></span>
          <template v-if="mayRemove">
            <span v-if="confirming === a.id" class="tfa-confirm">
              <em>{{ W['remove-confirm'] }}</em>
              <button type="button" class="tfa-btn tfa-btn-bad" :disabled="busy === a.id" @click="remove(a.id)">{{ W.remove }}</button>
              <button type="button" class="tfa-btn" @click="confirming = ''">{{ W.cancel }}</button>
            </span>
            <button v-else type="button" class="tfa-btn" @click="confirming = a.id">{{ W.remove }}</button>
          </template>
        </li>
      </ul>
      <SetupPanel v-if="adding === 'backup'" :name="W['backup-app']" @done="done" />
      <div v-else class="tfa-backup">
        <button type="button" class="tfa-btn" @click="adding = 'backup'; note = ''">{{ W['add-backup'] }}</button>
        <span v-if="verifiedApps.length < 2" class="tfa-quiet">{{ W['backup-hint'] }}</span>
      </div>
    </template>

    <p v-if="note" class="tfa-note" role="status">{{ note }}</p>
    <p v-if="error" class="tfa-error" role="alert">{{ error }}</p>
  </div>
</template>

<style>
/* the account page's own card, as its other sections draw it */
.tfa { margin: 0 0 18px; padding: 22px 24px; background: var(--paper); border: 1px solid var(--hair); border-radius: 16px; display: grid; gap: 14px; font-family: var(--f); color: var(--ink); }
.tfa-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.tfa-title { margin: 0; font: 700 17px/1.3 var(--fd, var(--f)); letter-spacing: -.01em; }
.tfa-tag { font: 600 12px/1 var(--f); padding: 6px 10px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink2, var(--ink)); }
.tfa-lead { margin: 0; font-size: 14.5px; line-height: 1.55; color: var(--ink2, var(--ink)); max-width: 56ch; }
.tfa-go { font: 600 14px/1 var(--f); padding: 11px 18px; border-radius: 999px; border: 1px solid var(--ink); background: var(--ink); color: var(--paper); cursor: pointer; }
.tfa-go:hover { opacity: .85; }
.tfa-on { margin: 0; display: flex; align-items: center; gap: 9px; font-size: 14.5px; font-weight: 600; }
.tfa-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--good, #2e7d4f); }
.tfa-apps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.tfa-apps li { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 11px 13px; border: 1px solid var(--hair); border-radius: 12px; background: var(--card, var(--paper)); }
.tfa-app { display: grid; gap: 2px; }
.tfa-app b { font-size: 14.5px; font-weight: 600; }
.tfa-app i { font-style: normal; font-size: 12.5px; color: var(--ink3, var(--ink)); }
.tfa-confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tfa-confirm em { font-style: normal; font-size: 13px; color: var(--ink2, var(--ink)); max-width: 30ch; }
.tfa-btn { font: 600 13px/1 var(--f); padding: 8px 13px; border-radius: 999px; border: 1px solid var(--ink); background: transparent; color: var(--ink); cursor: pointer; }
.tfa-btn:hover { background: var(--ink); color: var(--paper); }
.tfa-btn-bad { border-color: var(--bad, #b3261e); color: var(--bad, #b3261e); }
.tfa-btn-bad:hover { background: var(--bad, #b3261e); color: #fff; }
.tfa-btn:disabled { opacity: .5; cursor: default; }
.tfa-backup { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.tfa-quiet { font-size: 13px; color: var(--ink3, var(--ink)); }
.tfa-note { margin: 0; font-size: 13.5px; color: var(--ink2, var(--ink)); }
.tfa-error { margin: 0; font-size: 13.5px; color: var(--bad, #b3261e); }
.tfa :focus-visible { outline: 2px solid var(--accent, var(--ink)); outline-offset: 2px; }
</style>
