<script setup lang="ts">
/*
 * TWO-STEP SIGN-IN ON A PERSON IN PEOPLE (openspec: two-factor-auth): whether they have it, when it was last reset, and the
 * reset itself — for somebody who has lost their phone. The reset removes every app they set up and signs them out
 * everywhere; the confirmation says both. Never offered on an administrator's own row: another administrator does that.
 */
import { computed, ref, watch } from 'vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { us } from 'platformkit/lib/strings.js'
import { user } from 'platformkit/lib/auth.js'

const props = defineProps<{ person: string }>()
const W = computed(() => (us('two-factor').reset || {}).main || {})
const fill = (s: string, f: Record<string, string | number>) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => String(f[k] ?? ''))
const when = (iso: string) => new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(iso))
const self = computed(() => !!user.value && user.value.id === props.person)
const status = ref<{ apps: number; lastReset: string | null } | null>(null)
const asking = ref(false), busy = ref(false), said = ref(''), error = ref('')

async function call(action: string) {
  const { data, error: e } = await supabase!.functions.invoke('two-factor', { body: { action, user: props.person } })
  if (e || data?.error) {
    let message = data?.error || ''
    const ctx = (e as any)?.context
    if (!message && ctx && typeof ctx.json === 'function') { try { message = (await ctx.json()).error } catch { /* no body */ } }
    throw new Error(message || (e as any)?.message || 'error')
  }
  return data
}
async function load() {
  status.value = null; said.value = ''; error.value = ''; asking.value = false
  if (self.value) return
  try { status.value = await call('status') } catch (e: any) { error.value = e.message }
}
watch(() => props.person, load, { immediate: true })
async function reset() {
  busy.value = true; error.value = ''
  try { await call('reset'); said.value = W.value.done; asking.value = false; const s = await call('status'); status.value = s }
  catch (e: any) { error.value = fill(W.value.failed, { message: e.message }) }
  finally { busy.value = false }
}
</script>

<template>
  <div v-if="!self" class="tfr">
    <h3 class="tfr-title">{{ W.title }}</h3>
    <template v-if="status">
      <p class="tfr-line">{{ status.apps ? fill(status.apps === 1 ? W.on : W['on-many'], { n: status.apps }) : W.off }}<template v-if="status.lastReset"> {{ fill(W['last-reset'], { date: when(status.lastReset) }) }}</template></p>
      <div v-if="asking" class="tfr-ask" role="group" :aria-label="W['confirm-title']">
        <b>{{ W['confirm-title'] }}</b>
        <p>{{ W['confirm-body'] }}</p>
        <div class="tfr-row">
          <button type="button" class="tfr-btn tfr-btn-bad" :disabled="busy" @click="reset">{{ W.confirm }}</button>
          <button type="button" class="tfr-btn" :disabled="busy" @click="asking = false">{{ W.cancel }}</button>
        </div>
      </div>
      <button v-else-if="status.apps" type="button" class="tfr-btn" @click="asking = true">{{ W.reset }}</button>
    </template>
    <p v-if="said" class="tfr-said" role="status">{{ said }}</p>
    <p v-if="error" class="tfr-error" role="alert">{{ error }}</p>
  </div>
</template>

<style>
/* a panel among the person's others in People */
.tfr { background: var(--card); border: 1px solid var(--hair); border-radius: 13px; padding: 15px 17px; display: grid; gap: 10px; justify-items: start; }
.tfr-title { margin: 0; font-family: var(--m); font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); }
.tfr-line { margin: 0; font-size: 14px; color: var(--ink); }
.tfr-ask { display: grid; gap: 6px; padding: 12px 14px; border-radius: 10px; background: color-mix(in srgb, var(--bad, #b3261e) 7%, transparent); }
.tfr-ask b { font-size: 14px; }
.tfr-ask p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--ink2); }
.tfr-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
.tfr-btn { font: 600 12.5px/1 var(--f); padding: 7px 12px; border-radius: 999px; border: 1px solid var(--ink); background: transparent; color: var(--ink); cursor: pointer; }
.tfr-btn:hover { background: var(--ink); color: var(--paper); }
.tfr-btn-bad { border-color: var(--bad, #b3261e); background: var(--bad, #b3261e); color: #fff; }
.tfr-btn:disabled { opacity: .5; cursor: default; }
.tfr-said { margin: 0; font-size: 13px; color: var(--ink2); }
.tfr-error { margin: 0; font-size: 13px; color: var(--bad, #b3261e); }
</style>
