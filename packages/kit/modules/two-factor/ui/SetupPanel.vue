<script setup lang="ts">
/*
 * SETTING UP AN APP (openspec: two-factor-auth): the code to scan, the key to type where scanning is not possible, and the
 * first code to confirm it. The platform makes the app and checks the code; confirming turns the session's assurance up
 * and signs the person's other sessions out, which the account section says once it is done.
 */
import { ref, computed, onMounted } from 'vue'
import { us } from 'platformkit/lib/strings.js'
import { startSetup, confirmSetup } from '../lib/standing.js'
import CodeField from './CodeField.vue'

const props = defineProps<{ name: string; heading?: boolean }>()
const emit = defineEmits<{ (e: 'done'): void }>()
const W = computed(() => (us('two-factor').setup || {}).main || {})
const state = ref<'starting' | 'ready' | 'failed'>('starting')
const setup = ref<{ factorId: string; qr: string; secret: string } | null>(null)
const busy = ref(false), error = ref(''), copied = ref(false)

/* the platform's code is an SVG, handed back as an image address; shown as an image, so nothing of it runs in the page */
const qrSrc = computed(() => { const q = setup.value?.qr || ''; return !q ? '' : q.startsWith('data:') ? q : 'data:image/svg+xml;utf8,' + encodeURIComponent(q) })
const keyShown = computed(() => (setup.value?.secret || '').replace(/(.{4})/g, '$1 ').trim())

async function begin() {
  state.value = 'starting'; error.value = ''
  try { const s = await startSetup(props.name); setup.value = { factorId: s.factorId, qr: s.qr, secret: s.secret }; state.value = 'ready' }
  catch { state.value = 'failed' }
}
onMounted(begin)
async function code(c: string) {
  if (!setup.value || busy.value) return
  busy.value = true; error.value = ''
  try { await confirmSetup(setup.value.factorId, c); emit('done') }
  catch { error.value = W.value.wrong }
  finally { busy.value = false }
}
async function copy() {
  try { await navigator.clipboard.writeText(setup.value?.secret || ''); copied.value = true; setTimeout(() => { copied.value = false }, 1800) } catch { /* the key is on screen to read */ }
}
</script>

<template>
  <div class="tfs">
    <h2 v-if="heading" class="tfs-title">{{ W.title }}</h2>
    <p v-if="state === 'starting'" class="tfs-note" role="status">{{ W.starting }}</p>
    <div v-else-if="state === 'failed'" class="tfs-note">
      <p role="alert">{{ W.failed }}</p>
      <button type="button" class="tfs-btn" @click="begin">{{ W.retry }}</button>
    </div>
    <div v-else class="tfs-grid">
      <div class="tfs-qr"><img :src="qrSrc" :alt="W['step-scan']" width="176" height="176" /></div>
      <ol class="tfs-steps">
        <li>{{ W['step-scan'] }}</li>
        <li>
          {{ W['step-key'] }}
          <span class="tfs-key"><code>{{ keyShown }}</code><button type="button" class="tfs-copy" @click="copy">{{ copied ? W.copied : W.copy }}</button></span>
        </li>
        <li>
          {{ W['step-code'] }}
          <CodeField :label="W['code-label']" :busy="busy" :error="error" :autofocus="false" @code="code" />
          <span v-if="busy" class="tfs-note" role="status">{{ W.working }}</span>
        </li>
      </ol>
    </div>
  </div>
</template>

<style>
.tfs { display: grid; gap: 14px; font-family: var(--f); color: var(--ink); }
.tfs-title { margin: 0; font: 700 20px/1.25 var(--fd, var(--f)); }
.tfs-note { margin: 0; font-size: 14px; color: var(--ink2, var(--ink)); display: grid; gap: 10px; justify-items: start; }
.tfs-grid { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 22px; align-items: start; }
.tfs-qr { padding: 10px; border-radius: 14px; background: #fff; border: 1px solid var(--hair); line-height: 0; }
.tfs-qr img { display: block; width: 176px; height: 176px; }
.tfs-steps { margin: 0; padding-left: 20px; display: grid; gap: 16px; font-size: 14.5px; line-height: 1.5; }
.tfs-steps li::marker { font-weight: 700; color: var(--ink3, var(--ink)); }
.tfs-steps li { display: grid; gap: 8px; }
.tfs-key { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tfs-key code { font: 600 13.5px/1.4 var(--m, ui-monospace, monospace); padding: 6px 9px; border-radius: 8px; background: color-mix(in srgb, var(--ink) 6%, transparent); word-break: break-all; }
.tfs-copy, .tfs-btn { font: 600 13px/1 var(--f); padding: 8px 12px; border-radius: 999px; border: 1px solid var(--ink); background: transparent; color: var(--ink); cursor: pointer; }
.tfs-copy:hover, .tfs-btn:hover { background: var(--ink); color: var(--paper); }
@media (max-width: 560px) { .tfs-grid { grid-template-columns: 1fr; } .tfs-qr { justify-self: start; } }
</style>
