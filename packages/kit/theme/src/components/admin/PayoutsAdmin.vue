<script setup lang="ts">
/*
 * PAYOUTS — what the business owes the people it pays, and the rules that decide it.
 *
 * Two lists and one honesty. The first list is who is owed something NOW, each with what stands in
 * the way said in words rather than left to be inferred from a greyed-out button. The second, inside
 * a person, is every line with the rule that made it — because "you were paid £340" is not an answer
 * to "why £340".
 *
 * The honesty: nothing here computes what anybody is owed. It reads the lines payouts_sweep wrote,
 * and the sweep is idempotent, so the button that runs it is safe to press twice. And where a
 * deployment has no payment keys — or the mock is on — the page says so rather than pretending money
 * moved.
 *
 * Rules are written HERE and nowhere else: a provider may not write the rule that says what they
 * earn, which the database holds and this page simply respects.
 *
 * Words: the `payouts` scope.
 */
import { ref, computed, watch, onMounted } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { supabase } from 'platformkit/lib/supabase.js'
import { TRIGGERS, AMOUNTS, ruleFault } from 'platformkit/lib/payouts.js'
import AdminHead from './AdminHead.vue'
import { user } from 'platformkit/lib/auth.js'
import { entries as contentEntries } from 'platformkit/lib/content-query.js'
/* the content through its queries (lib/content-query.ts) */
const SESSIONS = (): any[] => contentEntries('sessions')

const W = computed(() => us('payouts').page.main)
const P = computed(() => us('payouts').page.person)
const fill = (t: any, m: any) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => (m[k] == null ? '' : m[k]))

const loading = ref(true), error = ref(''), busy = ref(''), note = ref('')
const due = ref<any>([]), live = ref(false), siteDays = ref(30)
const openId = ref(''), person = ref<any>(null), editing = ref(false), draft = ref<any>(null)

const money = (c: any, cur: any) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: String(cur || 'usd').toUpperCase() }).format((Number(c) || 0) / 100) } catch (e) { return String(c) } }
const when = (d: string|number|Date) => { try { return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(d)) } catch (e) { return '' } }
const forever = (d: string|number|Date) => !d || new Date(d).getTime() > Date.now() + 100 * 365 * 864e5
const TYPES = computed(() => SESSIONS().filter((s: { published: boolean }) => s.published !== false).map((s: any) => s.slug))

async function call(action: string, body?: any) {
  const { data, error: e } = await supabase!.functions.invoke('payouts', { body: { action, ...(body || {}) } })
  if (e) throw e
  if (data && data.error) throw new Error(data.error)
  return data
}
async function load() {
  loading.value = true; error.value = ''
  /* everybody paid here, owed something now or not yet, so anybody can be given rules and an arrangement (openspec: payouts-per-person) */
  try { const r = await call('people'); due.value = r.people || []; live.value = !!r.live; siteDays.value = Math.round((Number(r.delay) || 43200) / 1440) }
  catch (e) { error.value = (e as any).message || W.value.error } finally { loading.value = false }
}
onMounted(load)

async function sweep() {
  busy.value = 'sweep'; error.value = ''; note.value = ''
  try {
    const r = await call('sweep')
    note.value = !r.written ? W.value['swept-none'] : r.written === 1 ? W.value['swept-one'] : fill(W.value.swept, { n: r.written })
    await load()
    if (openId.value) await openPerson(openId.value, true)
  } catch (e) { error.value = (e as any).message || W.value.error } finally { busy.value = '' }
}
async function sendAll() {
  busy.value = 'send'; error.value = ''; note.value = ''
  try { const r = await call('send'); note.value = r.sent === 1 ? W.value['sent-one'] : fill(W.value.sent, { n: r.sent || 0 }); await load() }
  catch (e) { error.value = (e as any).message || W.value.error } finally { busy.value = '' }
}
async function sendOne(d: { user_id: string }) {
  busy.value = d.user_id; error.value = ''; note.value = ''
  try { const r = await call('send', { user: d.user_id }); note.value = r.sent ? fill(W.value.sent, { n: 1 }) : (r.reason || ''); await load() }
  catch (e) { error.value = (e as any).message || W.value.error } finally { busy.value = '' }
}
async function openPerson(id: string, keep?: boolean) {
  if (!keep && openId.value === id) { openId.value = ''; person.value = null; return }
  openId.value = id; person.value = null; editing.value = false; howNote.value = ''
  try { person.value = await call('status', { user: id }); how.value = { mode: person.value.arrangement?.mode || 'manual', days: person.value.arrangement?.holdMinutes == null ? '' : String(Math.round(person.value.arrangement.holdMinutes / 1440)) } }
  catch (e) { error.value = (e as any).message || W.value.error }
}

/* --- how they are paid (openspec: payouts-per-person): by hand or automatically, and their own hold --- */
const how = ref<{ mode: 'manual' | 'automatic'; days: string }>({ mode: 'manual', days: '' })
const howNote = ref('')
const isMe = (id: string) => !!user.value && user.value.id === id
const howFault = computed(() => { const d = how.value.days.trim(); return d === '' || (/^\d+$/.test(d) && Number(d) <= 365) ? '' : P.value['hold-bad'] })
async function saveHow() {
  if (howFault.value) return
  busy.value = 'how'; error.value = ''; howNote.value = ''
  try {
    await call('arrangement', { user: openId.value, mode: how.value.mode, holdDays: how.value.days.trim() === '' ? null : Number(how.value.days) })
    howNote.value = P.value['how-saved']
    await load(); await openPerson(openId.value, true); howNote.value = P.value['how-saved']
  } catch (e) { error.value = (e as any).message || W.value.error } finally { busy.value = '' }
}
const howWords = (a: any) => a && a.mode === 'automatic'
  ? fill(W.value['chip-auto'], { days: a.holdMinutes == null ? siteDays.value : Math.round(a.holdMinutes / 1440) })
  : W.value['chip-hand']

/* --- the rules --- */
/* the FORM's amount is in the units a person types — dollars for a fixed amount, percent for a share
   — and is turned into the smallest unit (or basis points, which are the same arithmetic) on the way
   out. Switching the kind resets it, because 50 dollars and 50 percent are not the same number. */
const blank = () => ({ trigger: 'booking', booking_type: TYPES.value[0] || '', amount_kind: 'fixed', amount: 50, currency: 'usd', note: '' })
watch(() => draft.value && draft.value.amount_kind, (k, was) => { if (draft.value && k && was && k !== was) draft.value.amount = k === 'share' ? 10 : 50 })
function addRule() { draft.value = blank(); editing.value = true }
const asRule = computed(() => {
  const d = draft.value
  if (!d) return null
  return { ...d, booking_type: d.trigger === 'booking' ? d.booking_type : null, amount: Math.round(Number(d.amount) * 100) }
})
/* the pure rule, so the form refuses exactly what the database would and says the same sentence */
/* the pure rule refuses exactly what the database would; the page says it in its own words, since
   the shared message speaks of a 'booking' and this page's word for one is a session */
const fault = computed(() => {
  const f = asRule.value ? ruleFault(asRule.value) : null
  if (!f) return null
  return /share of/.test(f) ? P.value['share-on-period'] : f
})
async function saveRule() {
  if (!asRule.value || fault.value) return
  busy.value = 'rule'; error.value = ''
  try {
    const { error: e } = await supabase!.from('payout_rules').insert({ user_id: openId.value, ...asRule.value })
    if (e) throw e
    editing.value = false; draft.value = null
    await openPerson(openId.value, true)
  } catch (e) { error.value = (e as any).message || W.value.error } finally { busy.value = '' }
}
async function removeRule(r: any) {
  if (!window.confirm(P.value['remove-ask'])) return
  try { await supabase!.from('payout_rules').update({ active: false }).eq('id', r.id); await openPerson(openId.value, true) }
  catch (e) { error.value = (e as any).message || W.value.error }
}
const ruleWords = (r: any) => {
  const t = r.trigger === 'weekly' ? P.value['trigger-weekly'] : r.trigger === 'monthly' ? P.value['trigger-monthly'] : (r.booking_type || P.value['trigger-booking'])
  const a = r.amount_kind === 'share' ? (r.amount / 100).toFixed(2).replace(/\.00$/, '') + '%' : money(r.amount, r.currency)
  return a + ' · ' + t
}
</script>

<template>
  <div class="ui-page pa">
    <AdminHead :title="W.title" :sub="W.lead">
      <template #actions>
        <div class="pa-acts">
          <button type="button" class="pa-act" :disabled="busy === 'sweep'" @click="sweep">{{ busy === 'sweep' ? W.sweeping : W.sweep }}</button>
          <button type="button" class="pa-primary" :disabled="busy === 'send' || !due.some((d: any) => d.sendable)" @click="sendAll">{{ busy === 'send' ? W.sending : W['send-all'] }}</button>
        </div>
      </template>
    </AdminHead>
    <!-- WHERE NOTHING CAN REALLY BE SENT, the page says so rather than pretending -->
    <p v-if="!live" class="pa-mock">{{ W.mock }}</p>
    <p v-if="note" class="pa-note">{{ note }}</p>
    <p v-if="error" class="pa-err">{{ error }}</p>

    <h2 class="pa-sub">{{ W['people-title'] }}</h2>
    <p v-if="!loading && !due.length" class="pa-empty">{{ W['people-none'] }}</p>
    <ul v-else class="pa-due">
      <li v-for="d in due" :key="d.user_id" :class="{ open: openId === d.user_id }">
        <div class="pa-row">
          <b class="pa-amount" :class="{ owing: d.amount < 0, none: d.amount === 0 }">{{ money(d.amount, d.currency) }}</b>
          <span class="pa-who">{{ d.name || d.email }}<i class="pa-chip" :class="{ auto: d.arrangement && d.arrangement.mode === 'automatic' }">{{ howWords(d.arrangement) }}</i></span>
          <!-- what stands in the way, in words; nothing owed yet says so -->
          <span v-if="d.why || d.amount === 0" class="pa-why">{{ d.amount === 0 ? W['nothing-due'] : d.why }}</span>
          <span class="pa-row-acts">
            <button type="button" class="pa-act" @click="openPerson(d.user_id)">{{ openId === d.user_id ? W.close : W.open }}</button>
            <button v-if="d.amount > 0" type="button" class="pa-act pa-go" :disabled="!d.sendable || busy === d.user_id" @click="sendOne(d)">{{ W['send-one'] }}</button>
          </span>
        </div>

        <div v-if="openId === d.user_id && person" class="pa-person">
          <ul class="pa-nums">
            <li><b>{{ money(person.balance.earned, person.balance.currency) }}</b><span>{{ P.earned }}</span></li>
            <li><b>{{ money(person.balance.payable, person.balance.currency) }}</b><span>{{ P.payable }}</span></li>
            <li><b>{{ money(person.balance.waiting, person.balance.currency) }}</b><span>{{ P.waiting }}</span></li>
            <li><b>{{ money(person.balance.sent, person.balance.currency) }}</b><span>{{ P.sent }}</span></li>
          </ul>
          <p class="pa-acct">{{ !person.account || !person.account.connected ? P['no-account'] : person.account.ready ? P.ready : P['not-ready'] }}</p>

          <!-- HOW THEY ARE PAID: by hand or automatically, and their own hold (openspec: payouts-per-person) -->
          <h3 class="pa-sub3">{{ P['how-title'] }}</h3>
          <p v-if="isMe(openId)" class="pa-empty">{{ P.self }}</p>
          <form v-else class="pa-how" @submit.prevent="saveHow">
            <div class="pa-modes" role="radiogroup" :aria-label="P['how-title']">
              <label class="pa-mode" :class="{ on: how.mode === 'manual' }"><input v-model="how.mode" type="radio" value="manual" /><span><b>{{ P['by-hand'] }}</b><small>{{ P['by-hand-what'] }}</small></span></label>
              <label class="pa-mode" :class="{ on: how.mode === 'automatic' }"><input v-model="how.mode" type="radio" value="automatic" /><span><b>{{ P.automatic }}</b><small>{{ P['automatic-what'] }}</small></span></label>
            </div>
            <label class="pa-hold"><span>{{ P.hold }}</span>
              <span class="pa-hold-row"><input v-model="how.days" type="text" inputmode="numeric" :placeholder="String(siteDays)" :aria-invalid="!!howFault" /><em>{{ fill(P['hold-days'], { days: siteDays }) }}</em></span>
            </label>
            <p v-if="howFault" class="pa-fault">{{ howFault }}</p>
            <p v-if="person.lastSend && how.mode === 'automatic'" class="pa-empty">{{ fill(person.lastSend.outcome === 'sent' ? P['last-sent'] : P['last-failed'], { when: when(person.lastSend.at), amount: money(person.lastSend.amount, person.lastSend.currency), why: person.lastSend.message || '' }) }}</p>
            <div class="pa-save">
              <button type="submit" class="pa-primary" :disabled="!!howFault || busy === 'how'">{{ busy === 'how' ? P.saving : P.save }}</button>
              <em v-if="howNote" class="pa-note pa-inline">{{ howNote }}</em>
            </div>
          </form>

          <h3 class="pa-sub3">{{ P.rules }}</h3>
          <ul v-if="person.rules && person.rules.length" class="pa-rules">
            <li v-for="r in person.rules" :key="r.id">
              <b>{{ ruleWords(r) }}</b>
              <span v-if="r.note" class="pa-rule-note">{{ r.note }}</span>
              <button type="button" class="pa-act" @click="removeRule(r)">{{ P.remove }}</button>
            </li>
          </ul>
          <p v-else class="pa-empty">{{ P['no-rules'] }}</p>

          <form v-if="editing" class="pa-form" @submit.prevent="saveRule">
            <label class="pa-field"><span>{{ P.trigger }}</span>
              <select v-model="draft.trigger">
                <option v-for="t in TRIGGERS" :key="t" :value="t">{{ P['trigger-' + t] }}</option>
              </select>
            </label>
            <label v-if="draft.trigger === 'booking'" class="pa-field"><span>{{ P.type }}</span>
              <select v-model="draft.booking_type"><option v-for="t in TYPES" :key="t" :value="t">{{ t }}</option></select>
            </label>
            <label class="pa-field"><span>{{ P.kind }}</span>
              <select v-model="draft.amount_kind"><option v-for="k in AMOUNTS" :key="k" :value="k">{{ P['kind-' + k] }}</option></select>
            </label>
            <label class="pa-field"><span>{{ draft.amount_kind === 'share' ? P.share : P.amount }}</span>
              <input v-model.number="draft.amount" type="number" min="0" :step="draft.amount_kind === 'share' ? 0.5 : 1" />
            </label>
            <label class="pa-field pa-wide"><span>{{ P.note }}</span><input v-model="draft.note" type="text" maxlength="160" /></label>
            <p v-if="fault" class="pa-fault">{{ fault }}</p>
            <div class="pa-save">
              <button type="submit" class="pa-primary" :disabled="!!fault || busy === 'rule'">{{ busy === 'rule' ? P.saving : P.save }}</button>
              <button type="button" class="pa-act" @click="editing = false">{{ P.cancel }}</button>
            </div>
          </form>
          <button v-else type="button" class="pa-add" @click="addRule">{{ P['add-rule'] }}</button>

          <h3 class="pa-sub3">{{ P.lines }}</h3>
          <ul class="pa-lines">
            <li v-for="l in person.lines" :key="l.id" :class="{ 'is-reversal': l.amount < 0 || l.reverses }">
              <b>{{ money(l.amount, l.currency) }}</b>
              <span class="pa-about">{{ l.about }}</span>
              <span class="pa-state">{{ l.amount < 0 || l.reverses ? '' : l.paid_at ? when(l.paid_at) : forever(l.payable_at) ? '' : when(l.payable_at) }}</span>
            </li>
          </ul>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>

.pa-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; margin: 0 0 20px }
.pa-head h1 { margin: 0 0 4px; font-family: var(--fd); font-size: 26px; font-weight: 600; color: var(--ink) }
.pa-head p { margin: 0; font-size: 14px; color: var(--ink3) }
.pa-acts { display: flex; gap: 8px }
.pa-primary { font: inherit; font-size: 13.5px; padding: 9px 18px; border: 0; border-radius: 999px; background: var(--ink); color: var(--paper); cursor: pointer }
.pa-primary[disabled] { opacity: .4; cursor: default }
.pa-act { font: inherit; font-size: 12.5px; padding: 6px 13px; border: 1px solid var(--hair); border-radius: 999px; background: none; color: var(--ink2); cursor: pointer }
.pa-act:hover { border-color: var(--ink3); color: var(--ink) }
.pa-act[disabled] { opacity: .4; cursor: default }
.pa-go { border-color: color-mix(in srgb, var(--ink) 40%, transparent); color: var(--ink) }
.pa-mock { margin: 0 0 14px; padding: 10px 13px; font-size: 13px; color: var(--ink2); border: 1px dashed var(--hair); border-radius: 10px }
.pa-note { margin: 0 0 12px; font-size: 13px; color: var(--ink2) }
.pa-err { margin: 0 0 12px; font-size: 13px; color: #c4362a }
.pa-sub { font-family: var(--m); font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink3); margin: 22px 0 10px }
.pa-sub3 { font-family: var(--m); font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink3); margin: 18px 0 8px }
.pa-empty { font-size: 13.5px; color: var(--ink3); margin: 0 0 10px }
.pa-due { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px }
.pa-due > li { border: 1px solid var(--hair); border-radius: 12px; background: var(--card) }
/* named areas, because auto-placement put a two-row button group in the first column and left the
   person's own name with nowhere to go */
.pa-row { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; grid-template-areas: 'amount who acts' 'amount why acts'; align-items: center; gap: 2px 12px; padding: 13px 15px }
.pa-amount { grid-area: amount; font-family: var(--m); font-size: 15px; color: var(--ink) }
/* owed less than nothing is a reversal standing against what comes next, never a bill */
.pa-amount.owing, .pa-amount.none { color: var(--ink3) }
.pa-chip { margin-left: 8px; padding: 2px 8px; border-radius: 999px; font-style: normal; font-size: 11px; font-weight: 600; color: var(--ink3); border: 1px solid var(--hair); vertical-align: 1px }
.pa-chip.auto { color: var(--ink); border-color: color-mix(in srgb, var(--ink) 35%, transparent) }
.pa-how { display: grid; gap: 12px; margin: 0 0 6px }
.pa-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px }
.pa-mode { display: flex; gap: 10px; align-items: flex-start; padding: 11px 12px; border: 1px solid var(--hair); border-radius: 10px; cursor: pointer }
.pa-mode.on { border-color: var(--ink) }
.pa-mode input { margin-top: 3px; accent-color: var(--ink) }
.pa-mode span { display: grid; gap: 2px }
.pa-mode b { font-size: 13.5px; color: var(--ink) }
.pa-mode small { font-size: 12px; color: var(--ink3); line-height: 1.4 }
.pa-hold { display: grid; gap: 4px; font-size: 12px; color: var(--ink3) }
.pa-hold-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap }
.pa-hold input { font: inherit; font-size: 13.5px; color: var(--ink); width: 5.5rem; padding: 8px 10px; border: 1px solid var(--hair); border-radius: 8px; background: var(--paper) }
.pa-hold input[aria-invalid="true"] { border-color: #c4362a }
.pa-hold em { font-style: normal; font-size: 12.5px; color: var(--ink3) }
.pa-inline { margin: 0 }
.pa-who { grid-area: who; font-size: 14.5px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.pa-why { grid-area: why; font-size: 12.5px; color: var(--ink3) }
.pa-row-acts { grid-area: acts; display: flex; gap: 6px; align-self: center }
.pa-person { padding: 4px 15px 16px; border-top: 1px dashed var(--hair) }
.pa-nums { list-style: none; margin: 12px 0 10px; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px }
.pa-nums li { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--hair); border-radius: 10px }
.pa-nums b { font-family: var(--fd); font-size: 17px; font-weight: 600; color: var(--ink) }
.pa-nums span { font-family: var(--m); font-size: 9.5px; letter-spacing: .07em; text-transform: uppercase; color: var(--ink3) }
.pa-acct { margin: 0; font-size: 13px; color: var(--ink3) }
.pa-rules { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 6px }
.pa-rules li { display: flex; align-items: baseline; gap: 12px; font-size: 13.5px }
.pa-rules li .pa-act { margin-left: auto }
.pa-rules b { font-family: var(--m); font-size: 13px; color: var(--ink) }
.pa-rule-note { color: var(--ink3) }
.pa-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px 12px; margin: 0 0 12px; padding: 12px; border: 1px dashed var(--hair); border-radius: 10px }
.pa-wide { grid-column: 1 / -1 }
.pa-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink3) }
.pa-field input, .pa-field select { font: inherit; font-size: 13.5px; color: var(--ink); padding: 8px 10px; border: 1px solid var(--hair); border-radius: 8px; background: var(--paper) }
.pa-fault { grid-column: 1 / -1; margin: 0; font-size: 12.5px; color: #c4362a }
.pa-save { grid-column: 1 / -1; display: flex; gap: 10px; align-items: center }
.pa-add { font: inherit; font-size: 12.5px; padding: 7px 14px; border: 1px dashed var(--hair); border-radius: 999px; background: none; color: var(--ink2); cursor: pointer }
.pa-lines { list-style: none; margin: 0; padding: 0 }
.pa-lines li { display: grid; grid-template-columns: 90px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 8px 2px; border-bottom: 1px solid var(--hair); font-size: 13.5px }
.pa-lines li:last-child { border-bottom: 0 }
.pa-lines b { font-family: var(--m); font-size: 12.5px; color: var(--ink) }
.pa-lines li.is-reversal b { color: var(--ink3) }
.pa-about { color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.pa-state { font-family: var(--m); font-size: 11px; color: var(--ink3) }
@media (max-width: 640px) { .pa-row { grid-template-columns: 1fr; grid-template-areas: 'amount' 'who' 'why' 'acts'; gap: 6px } }
</style>
