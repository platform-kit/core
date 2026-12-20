<script setup lang="ts">
import type { PropType } from 'vue'
/*
 * THE DESK'S TICKETS. A chat is a conversation; a ticket is a piece of work. This is the second
 * side of the support surface: a list of what is open, ordered by what is most urgent rather than
 * by what moved last, and a pane that shows one whole — who it is about, who is on it, everything
 * that has happened to it, and the conversations it came out of.
 *
 * Three things are deliberate:
 *
 *   the list is narrowed by CHOSEN chips and never by a syntax, as everywhere else here;
 *   a reply and a note are the same box with a switch, because they are the same act with a
 *     different audience, and two boxes would be one to get wrong;
 *   every control writes through the database's own function, so a state change and the line on
 *     the timeline that explains it can never come apart.
 *
 * Words from spaces.md (## tickets).
 */
import { computed, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { us } from 'platformkit/lib/content.js'
import {
  tickets, loadTickets, openTicket, closeTicket, raise, setTicket, assignTicket, answerValues,
  sayOnTicket, linkTicket, sortTickets, owedOn, ageOf, narrow, STATES, PRIORITIES, isLive,
  statusOfTicket, priorityOf,
} from 'platformkit/lib/desk/tickets.js'
import { stampOf } from 'platformkit/lib/spaces/model.js'
import { messageBlocks } from 'platformkit/lib/chat/markup.js'
import { daySections, groupRuns, timeOf } from 'platformkit/lib/chat/model.js'
import './work-ui.css'   /* the frame every Work queue wears */
import SpaceAvatar from './SpaceAvatar.vue'
import SpaceComposer from './SpaceComposer.vue'
import SpaceIcon from './SpaceIcon.vue'
import StatusPicker from '../StatusPicker.vue'
import MessageText from '../chat/MessageText.vue'
import ThreadDetails from './ThreadDetails.vue'

const props = defineProps({
  me: { type: String, default: '' },
  /* who a ticket may be put on: the staff, as the desk already knows them */
  agents: { type: Array as PropType<any[]>, default: () => [] },
})
const W = computed(() => us('spaces').tickets.main)

const order = ref('busy')
const status = ref('open')
const assignee = ref<any>(null)
const q = ref('')
/* WHAT THEY WERE RAISED WITH. A site that asks a form before a ticket is raised has told the desk
   something in every answer, and this is where that pays: the desk offers whatever the site asked —
   "the urgent ones", "the ones about the reader" — for fields this kit has never heard of. */
const answer = ref<any>(null)
const values = ref<any>([])
const fields = computed(() => {
  const by: Record<string, Array<{ field: string, value: string, tickets: number }>> = {}
  for (const v of values.value as any[]) (by[v.field] = by[v.field] || []).push(v)
  return Object.entries(by).map(([field, vs]) => ({ field, values: vs }))
})
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined

onMounted(async () => { await loadTickets(); values.value = await answerValues(true).catch(() => []); tick = setInterval(() => { now.value = Date.now() }, 60000) })

const shown = computed<any>(() => sortTickets(narrow(tickets.list, {
  status: status.value, assignee: assignee.value, q: q.value, answer: answer.value,
}, props.me), order.value))

/* the states as the one picker every inbox uses (StatusPicker), each counted under whatever else narrows the list */
const stateOptions = computed(() => [['open', W.value['state-open']], ['owed', W.value['state-owed']], ['resolved', W.value['state-resolved']], ['all', W.value['filter-all']]]
  .map(([value, label]) => ({ value, label, count: narrow(tickets.list, { status: value, assignee: assignee.value, q: q.value, answer: answer.value }, props.me).length })))
const open = computed<any>(() => tickets.open && tickets.open.ticket)
const timeline = computed<any>(() => (tickets.open && tickets.open.timeline) || [])
const assignees = computed(() => (tickets.open && tickets.open.assignees) || [])
const chats = computed<any>(() => (tickets.open && tickets.open.chats) || [])

const owed: any = (t: any) => owedOn(t, W.value, now.value)
/* what the title bar no longer carries, one line each, behind the Details button */
const details = computed(() => {
  const t: any = open.value
  if (!t) return []
  const out: any[] = [{ text: (W.value.ref || '#{n}').replace('{n}', t.ref) }]
  out.push({ text: (W.value.opened || '').replace('{span}', ageOf(t, now.value)) + (viaWord(t.opened_via) ? ' · ' + viaWord(t.opened_via) : '') })
  if (t.contact) {
    out.push({ text: t.contact.name })
    if (t.contact.email) out.push({ text: t.contact.email, href: 'mailto:' + t.contact.email })
  }
  const due = owed(t)
  if (due) out.push({ text: due.text, tone: due.over ? 'over' : '' })
  return out
})
const stateWord = (s: string) => W.value['state-' + s] || s
const priorityWord = (p: string) => W.value['priority-' + p] || p
/* a ticket written before the shape was two states still reads: shape.js carries what each old
   word means now, and every surface asks it rather than comparing a string of its own */
const stateOf = (t: any) => statusOfTicket(t)
const urgencyOf = (t: any) => priorityOf(t)
const viaWord = (v: string) => W.value['via-' + v] || ''
const nameOf = (id: any) => (props.agents.find((a) => (a as any).id === id) || {}).name || W.value.someone
const said = (e: any) => {
  const d = e.data || {}
  if (e.kind === 'opened') return W.value['said-opened']
  if (e.kind === 'status') return (W.value['said-status'] || '').replace('{from}', stateWord(d.from)).replace('{to}', stateWord(d.to))
  if (e.kind === 'priority') return (W.value['said-priority'] || '').replace('{to}', priorityWord(d.to))
  if (e.kind === 'assigned') return (W.value['said-assigned'] || '').replace('{who}', nameOf(d.who))
  if (e.kind === 'unassigned') return (W.value['said-unassigned'] || '').replace('{who}', nameOf(d.who))
  if (e.kind === 'linked') return W.value['said-linked']
  if (e.kind === 'unlinked') return W.value['said-unlinked']
  if (e.kind === 'due') return d.at ? (W.value['said-due'] || '').replace('{when}', new Date(d.at).toLocaleDateString()) : W.value['said-due-clear']
  return ''
}
/* what was SAID is drawn as a message; what HAPPENED is a quiet line */
const isSaid = (e: any) => e.kind === 'reply' || e.kind === 'note' || (e.kind === 'opened' && e.body) || e.kind === 'file'
/* a change that changed nothing (Open to Open) is not something that happened */
const idle = (e: any) => e.kind === 'status' && e.data && e.data.from === e.data.to
const whoOf = (e: any) => (e.by_contact ? ((open.value && open.value.contact) || {}).name || W.value.someone : e.agent_name || W.value.someone)
/* the timeline as days and runs; what happened breaks a run, so it is its own sender */
const days = computed(() => daySections(groupRuns(timeline.value.filter((e: any) => !idle(e) && (isSaid(e) || said(e)))
  .map((e: any) => ({ ...e, sender_id: isSaid(e) ? (e.by_contact ? 'contact' : 'agent:' + (e.agent_name || '')) + (e.internal ? ':note' : '') : 'event:' + e.id }))),
  now.value, us('chat').page.main))

async function pick(t: any) { await openTicket(t.id) ; await nextTick(); foot.value && foot.value.scrollIntoView({ block: 'end' }) }
const foot = ref<any>(null)

/* --- answering --- */
const text = ref('')
const internal = ref(false)
const busy = ref(false)
async function say() {
  const body = text.value.trim()
  if (!body || busy.value || !open.value) return
  busy.value = true
  await sayOnTicket((open.value as any).id, body, internal.value)
  text.value = ''
  busy.value = false
  await nextTick(); foot.value && foot.value.scrollIntoView({ block: 'end' })
}

/* --- raising one --- */
const making = ref(false)
const draft = ref({ title: '', body: '', priority: 'normal', assign: [] as string[] })
async function make() {
  if (!draft.value.title.trim()) return
  busy.value = true
  const r = await raise({ title: draft.value.title, body: draft.value.body, priority: draft.value.priority, assign: draft.value.assign.length ? draft.value.assign : null })
  busy.value = false
  making.value = false
  draft.value = { title: '', body: '', priority: 'normal', assign: [] }
  if (r && r.id) await openTicket(r.id)
}
/* the properties row: one of its menus open at a time, closed by a press anywhere else or a new ticket */
const menu = ref('')
const away = (e: any) => { if (menu.value && !(e.target && e.target.closest && e.target.closest('.st-menu'))) menu.value = '' }
onMounted(() => document.addEventListener('pointerdown', away))
onBeforeUnmount(() => { document.removeEventListener('pointerdown', away); clearInterval(tick) })
watch(() => open.value && open.value.id, () => { menu.value = ''; internal.value = false })
const onIt = (id: any) => assignees.value.some((a: any) => (a as any).id === id)
</script>

<template>
  <section class="st wq">
    <div class="st-list wq-list">
      <!-- the inbox's toolbar: its name, its state, and the one thing to make -->
      <header class="st-head wq-head">
        <h2>{{ W.title }}</h2>
        <StatusPicker v-model="status" :options="stateOptions" :label="W.state" />
        <button type="button" class="wq-btn primary ico" :aria-label="W.new" :title="W.new" @click="making = true"><SpaceIcon name="plus" :size="16" /></button>
      </header>

      <!-- every narrowing is chosen, never typed (but the search): OPEN, RESOLVED and the one derived
           narrowing true of every kind of desk, who is waiting on a reply, are the state above; whose
           and the order are here. The tabs this replaced ("In hand", "With them") were a guess about how
           one business works, and a ticket here may be a SaaS bug or a coaching question. -->
      <div class="wq-controls">
        <div class="wq-find">
          <SpaceIcon name="search" :size="14" />
          <input v-model="q" type="search" :placeholder="W.find" :aria-label="W.find" />
        </div>
        <button type="button" class="wq-chip" :class="{ on: assignee === 'mine' }" :aria-pressed="assignee === 'mine'" @click="assignee = assignee === 'mine' ? null : 'mine'">{{ W['filter-mine'] }}</button>
        <button type="button" class="wq-chip" :class="{ on: assignee === 'nobody' }" :aria-pressed="assignee === 'nobody'" @click="assignee = assignee === 'nobody' ? null : 'nobody'">{{ W['filter-nobody'] }}</button>
        <select v-model="order" class="wq-sort" :aria-label="W.sort">
          <option v-for="o in ['busy', 'new', 'waiting', 'due']" :key="o" :value="o">{{ W['sort-' + o] }}</option>
        </select>
        <!-- and by what they were raised with, where a form raised them: a select per field, offering
             the values the site's own questions actually got back -->
        <label v-for="f in fields" :key="f.field" class="st-answer">
          <span>{{ f.field }}</span>
          <select
            class="wq-sort"
            :value="answer && answer.field === f.field ? answer.value : ''"
            @change="answer = ($event.target as any).value ? { field: f.field, value: ($event.target as any).value } : null">
            <option value="">{{ W['filter-any'] }}</option>
            <option v-for="v in f.values" :key="v.value" :value="v.value">{{ v.value }} ({{ v.tickets }})</option>
          </select>
        </label>
      </div>

      <div class="st-rows wq-rows">
        <p v-if="tickets.loading && !tickets.list.length" class="wq-quiet">{{ W.loading }}</p>
        <template v-else-if="shown.length">
          <!-- a row, as every inbox row: who it is from, the subject and its age, then one tag (what is
               owed, else how urgent). The number, state, chats and people are the open ticket's. -->
          <button
            v-for="t in shown" :key="t.id" type="button" class="st-row wq-row"
            :class="{ on: open && open.id === t.id, done: !isLive(t) }" @click="pick(t)">
            <SpaceAvatar :name="t.contact ? t.contact.name : t.title" :size="34" />
            <span class="st-mid wq-mid">
              <span class="wq-top"><b class="wq-title">{{ t.contact ? t.contact.name : t.title }}</b><u class="wq-time">{{ ageOf(t, now) }}</u></span>
              <span v-if="t.contact" class="st-subject wq-say">{{ t.title }}</span>
              <span v-if="owed(t) || urgencyOf(t) !== 'normal'" class="st-facts wq-meta">
                <span v-if="owed(t)" class="wq-due pl-tag" :class="{ over: owed(t).over }">{{ owed(t).text }}</span>
                <span v-else class="pl-tag" :class="{ over: urgencyOf(t) === 'urgent' }">{{ priorityWord(urgencyOf(t)) }}</span>
              </span>
            </span>
          </button>
        </template>
        <!-- an empty list is said once, in the pane beside it, as the desk says it -->
        <p v-else-if="open" class="wq-quiet">{{ q || assignee || status !== 'open' ? W['empty-filtered'] : W.empty }}</p>
      </div>
    </div>

    <div class="st-pane wq-pane">
      <template v-if="open">
        <header class="st-thead wq-thead">
          <div class="wq-who">
            <h3>{{ open.title }}</h3>
          </div>
          <div class="wq-actions">
            <ThreadDetails :label="W.details" :heading="open.title" :lines="details" :close-label="W.cancel" />
            <button type="button" class="wq-x" :aria-label="W.cancel" :title="W.cancel" @click="closeTicket()"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>
          </div>
        </header>

        <!-- ITS PROPERTIES, one row of small pickers: what state it is in, how urgent, who is on it,
             and the conversations it came out of. Each says what it is to a screen reader; the eye
             reads the value, which is what it came for. -->
        <div class="st-props">
          <label class="st-pill" :class="'is-' + stateOf(open)">
            <b class="st-dot" aria-hidden="true"></b>
            <select :value="stateOf(open)" :aria-label="W.state" @change="setTicket(open.id, { status: ($event.target as any).value })">
              <option v-for="s in STATES" :key="s" :value="s">{{ stateWord(s) }}</option>
            </select>
          </label>
          <label class="st-pill st-pri" :class="open.priority">
            <SpaceIcon name="flag" :size="13" />
            <select :value="open.priority" :aria-label="W.priority" @change="setTicket(open.id, { priority: ($event.target as any).value })">
              <option v-for="p in PRIORITIES" :key="p" :value="p">{{ priorityWord(p) }}</option>
            </select>
          </label>
          <div class="st-menu">
            <button type="button" class="st-pill" :aria-label="W.assignees" :aria-expanded="menu === 'who'" @click="menu = menu === 'who' ? '' : 'who'">
              <span v-if="assignees.length" class="st-faces"><SpaceAvatar v-for="a in assignees.slice(0, 3)" :key="a.id" :name="a.name" :size="20" /></span>
              <SpaceIcon v-else name="person" :size="14" />
              <span>{{ assignees.length === 1 ? assignees[0].name : assignees.length ? '' : W.assign }}</span>
            </button>
            <ul v-if="menu === 'who'" class="st-drop" :aria-label="W.assignees">
              <li v-for="a in agents" :key="a.id">
                <button type="button" :class="{ on: onIt(a.id) }" :aria-pressed="onIt(a.id)" @click="assignTicket(open.id, a.id, !onIt(a.id))">
                  <SpaceAvatar :name="a.name" :size="22" /><span class="st-drop-name">{{ a.name }}</span><SpaceIcon v-if="onIt(a.id)" name="tick" :size="14" />
                </button>
              </li>
              <li v-if="!agents.length" class="st-drop-quiet">{{ W.nobody }}</li>
            </ul>
          </div>
          <div v-if="chats.length" class="st-menu">
            <button type="button" class="st-pill" :aria-label="W.chats" :aria-expanded="menu === 'chats'" @click="menu = menu === 'chats' ? '' : 'chats'">
              <SpaceIcon name="dm" :size="14" /><span>{{ chats.length }}</span>
            </button>
            <ul v-if="menu === 'chats'" class="st-drop" :aria-label="W.chats">
              <li v-for="c in chats" :key="c.id">
                <button type="button" @click="linkTicket(open.id, c.id, false); menu = ''"><SpaceIcon name="dm" :size="14" /><span class="st-drop-name">{{ W.unlink }}</span></button>
              </li>
            </ul>
          </div>
        </div>

        <div class="st-when wq-scroll">
          <!-- WHAT IT WAS RAISED WITH comes first, as the thread's opening entry: the form's answers
               where a form raised it, else its description — so nobody spends their first three
               replies asking what a form already asked. -->
          <div v-if="(tickets.open!.answers || []).length || open.body" class="st-opening">
            <dl v-if="(tickets.open!.answers || []).length" class="st-asked">
              <template v-for="a in tickets.open!.answers" :key="a.field">
                <dt>{{ a.field }}</dt><dd>{{ Array.isArray(a.value) ? a.value.join(', ') : a.value }}</dd>
              </template>
            </dl>
            <div v-else class="st-body"><MessageText :blocks="messageBlocks(open.body)" /></div>
          </div>
          <!-- the customer on the left, the staff on the right, as on the desk: a day said once, each run
               headed once by who and when (a ticket has more than one of the staff, so each run says who),
               and what happened rather than was said a quiet line between them -->
          <template v-for="s in days" :key="s.key">
            <div class="wq-day"><span>{{ s.label }}</span></div>
            <template v-for="e in s.messages" :key="e.id">
              <template v-if="isSaid(e)">
                <div v-if="e.first" class="wq-by" :class="{ mine: !e.by_contact }">
                  <SpaceAvatar class="wq-face" :name="whoOf(e)" :size="22" />
                  <b>{{ whoOf(e) }}</b>
                  <time :datetime="e.created_at">{{ timeOf(e.created_at) }}</time>
                </div>
                <div class="wq-msg st-said" :class="{ mine: !e.by_contact, cont: !e.first, note: e.internal }">
                  <em v-if="e.internal" class="st-noteflag"><SpaceIcon name="lock" :size="11" />{{ W['note-only'] }}</em>
                  <div class="st-text"><MessageText :blocks="messageBlocks(e.body)" /></div>
                </div>
              </template>
              <p v-else class="wq-event st-happened">
                <i>{{ e.agent_name || W.someone }}</i> {{ said(e) }}
                <time :datetime="e.created_at">{{ timeOf(e.created_at) }}</time>
              </p>
            </template>
          </template>
          <div ref="foot"></div>
        </div>

        <!-- the desk's own reply box; a reply and a team note are the same act with a different
             audience, so they are one box with a switch in its own row -->
        <div class="st-say" :class="{ note: internal }">
          <SpaceComposer
            :key="open.id" class="wq-write" :placeholder="internal ? W.note : W.reply" :disabled="busy"
            :may-mention="false" :may-voice="false" :may-file="false" @send="(s) => { text = s.body; say() }">
            <template #tools>
              <span class="st-mode" role="group" :aria-label="W['note-only']">
                <button type="button" :class="{ on: !internal }" :aria-pressed="!internal" @click="internal = false">{{ W.reply }}</button>
                <button type="button" :class="{ on: internal }" :aria-pressed="internal" @click="internal = true"><SpaceIcon name="lock" :size="12" />{{ W.note }}</button>
              </span>
            </template>
          </SpaceComposer>
        </div>
      </template>
      <div v-else-if="!shown.length && !tickets.loading" class="su-none wq-pick">
        <h3>{{ q || assignee || status !== 'open' ? W['empty-filtered'] : W.empty }}</h3>
        <p v-if="!q && !assignee && status === 'open'">{{ W['empty-line'] }}</p>
      </div>
      <p v-else class="wq-pick">{{ W.pick }}</p>
    </div>

    <!-- raising one: the same fields the function takes, and nothing that teaches a syntax -->
    <div v-if="making" class="st-veil wq-veil" @click.self="making = false">
      <form class="st-make wq-make" @submit.prevent="make">
        <h3>{{ W.new }}</h3>
        <label>{{ W['new-title'] }}<input v-model="draft.title" type="text" :placeholder="W['new-title-hint']" /></label>
        <label>{{ W['new-body'] }}<textarea v-model="draft.body" rows="4"></textarea></label>
        <label>{{ W['new-priority'] }}
          <select v-model="draft.priority">
            <option v-for="p in PRIORITIES" :key="p" :value="p">{{ priorityWord(p) }}</option>
          </select>
        </label>
        <div class="st-makewho">
          <span>{{ W['new-assign'] }}</span>
          <div class="st-whos">
            <button
              v-for="a in agents" :key="a.id" type="button" class="st-chip" :class="{ on: draft.assign.includes(a.id) }" :aria-pressed="draft.assign.includes(a.id)"
              @click="draft.assign = draft.assign.includes(a.id) ? draft.assign.filter((x) => x !== a.id) : [...draft.assign, a.id]">
              <SpaceAvatar :name="a.name" :size="20" /><span>{{ a.name }}</span>
            </button>
          </div>
        </div>
        <footer>
          <button type="button" class="wq-btn" @click="making = false">{{ W.cancel }}</button>
          <button type="submit" class="wq-btn primary" :disabled="!draft.title.trim() || busy">{{ W['new-go'] }}</button>
        </footer>
      </form>
    </div>
  </section>
</template>

<style scoped>
/* the site's global stylesheet styles bare elements; every rule here says what it wants instead.
   The frame (the panes, the toolbars, the rows, the buttons, the bubbles, the reply box) is
   work-ui.css, shared with every inbox; what is here is the ticket's own: its number, state and
   priority, its properties row, the people on it, what a form raised it with, the team's notes. */
.st-row { grid-template-columns: auto minmax(0, 1fr) }
.st-row.done .wq-title { color: var(--ib-soft) }
.st-faces { display: inline-flex }
.st-faces > :deep(*) + :deep(*) { margin-left: -5px }
.st-faces :deep(.sav) { box-shadow: 0 0 0 2px var(--paper) }

/* a state is a word with a dot, not a colour wheel: open is the accent, being worked the link's
   colour, awaiting a reply the ink's soft, done grey; urgency alone is said in the warning colour */
.st-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--ib-soft) }
.st-state.open .st-dot, .is-open .st-dot { background: var(--accent) }
.st-state.doing .st-dot, .is-doing .st-dot { background: var(--sp-link) }
.st-state.resolved .st-dot, .is-resolved .st-dot { background: color-mix(in srgb, var(--ink) 30%, var(--paper)) }
.st-state { color: var(--ink2) }
.st-pri.urgent, .st-pri.high { font-weight: 600; color: color-mix(in srgb, var(--sp-warn, #b4452f) 72%, var(--ink)) }   /* the warning, pulled toward the ink so it reads on either ground */

/* --- its properties: one row of small pickers under its title --- */
.st-props { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 9px 16px; border-bottom: 1px solid var(--hair) }
.st-pill { position: relative; display: inline-flex; align-items: center; gap: 6px; height: 30px; box-sizing: border-box; padding: 0 10px;
  font: inherit; font-size: 13px; font-weight: 600; color: var(--ink); background: transparent;
  border: 1px solid var(--hair); border-radius: 8px; cursor: pointer; transition: border-color .15s, background .15s }
.st-pill:hover { border-color: var(--ib-field); background: var(--ib-hover) }
.st-pill:has(select:focus-visible), .st-pill:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.st-pill select { field-sizing: content; font: inherit; color: inherit; background-color: transparent; border: 0; padding: 0 16px 0 0; margin: 0; cursor: pointer; outline: none;
  appearance: none; -webkit-appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%);
  background-position: calc(100% - 6px) 55%, calc(100% - 2px) 55%; background-size: 4px 4px; background-repeat: no-repeat }
.st-pill select option { color: var(--ink); background: var(--paper) }
.st-pill.st-pri :deep(svg) { color: var(--ib-soft) }
.st-pill.st-pri.high :deep(svg), .st-pill.st-pri.urgent :deep(svg) { color: currentColor }
.st-pill .st-faces { margin: 0 }
.st-menu { position: relative }
.st-drop { position: absolute; left: 0; top: calc(100% + 6px); z-index: 30; min-width: 220px; list-style: none; margin: 0; padding: 5px;
  background: var(--paper); border: 1px solid var(--hair); border-radius: 11px; box-shadow: 0 14px 34px -8px color-mix(in srgb, #000 30%, transparent) }
.st-drop button { display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; font: inherit; font-size: 13.5px; color: var(--ink);
  background: transparent; border: 0; border-radius: 7px; padding: 6px 8px; cursor: pointer }
.st-drop .st-drop-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.st-drop button:hover { background: var(--ib-on) }
.st-drop button.on { font-weight: 600 }
.st-drop button :deep(svg) { flex: none; color: var(--accent) }
.st-drop-quiet { padding: 8px; font-size: 13px; color: var(--ib-soft) }

/* --- the thread --- */
/* what it was raised with: the brief the thread answers, on the raised sheet, the measure of the thread */
.st-opening { margin: 16px 0 4px; padding: 16px 18px; border-radius: 14px; background: var(--ib-raise); box-shadow: var(--ib-lift) }
.st-body { max-width: 70ch; font-size: 14.5px; line-height: 1.55; color: var(--ink) }
.st-body :deep(p) { margin: 0 0 .6em; max-width: none; color: inherit } .st-body :deep(p:last-child) { margin-bottom: 0 }
.st-asked { display: grid; grid-template-columns: minmax(90px, max-content) minmax(0, 1fr); gap: 8px 16px; margin: 0 }
.st-asked dt { font-size: 12.5px; font-weight: 600; color: var(--ib-soft); padding-top: 1px }
.st-asked dd { margin: 0; font-size: 14px; color: var(--ink); line-height: 1.5; white-space: pre-wrap }
.st-text { overflow-wrap: anywhere }
.st-text :deep(p) { margin: 0; max-width: none; color: inherit; font-size: inherit; line-height: inherit }
.st-text :deep(p + p) { margin-top: .5em }
/* a note is the one thing on a ticket the customer never sees, so it says so and looks unlike a reply */
.wq-msg.st-said.note { background: var(--sp-tint); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--sp-tint-bar) 35%, transparent) }
.st-noteflag { display: flex; align-items: center; gap: 5px; margin: 0 0 4px; font-style: normal; font-size: 11.5px; font-weight: 700;
  color: color-mix(in srgb, var(--sp-tint-bar) 55%, var(--ink)) }
/* what happened to the ticket is the frame's quiet line (work-ui.css .wq-event) */

/* --- the reply box: Reply or a team note, chosen in its own row; a note tints the box --- */
.st-say { flex: none }
.st-mode { display: inline-flex; gap: 2px; margin-left: 4px; padding: 2px; border-radius: 8px; background: var(--ib-on) }
.st-mode button { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; font: inherit; font-size: 12.5px; font-weight: 600;
  color: var(--ink2); background: transparent; border: 0; border-radius: 6px; cursor: pointer; transition: background .15s, color .15s }
.st-mode button:hover { color: var(--ink) }
.st-mode button.on { color: var(--ink); background: var(--paper); box-shadow: 0 1px 2px color-mix(in srgb, #000 14%, transparent) }
.st-mode button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.st-say.note :deep(.sc-box) { background: var(--sp-tint); border-color: color-mix(in srgb, var(--sp-tint-bar) 40%, transparent) }

/* the answers a form raised them with, as the list's filters */
.st-answer { display: inline-flex; align-items: center; gap: 2px; font-size: 12.5px; font-weight: 600; color: var(--ib-soft) }
.st-answer .wq-sort { margin: 0 }

/* raising one: who it is put on, chosen as chips */
.st-makewho { display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; font-weight: 600; color: var(--ink2) }
.st-whos { display: flex; flex-wrap: wrap; gap: 6px }
.st-chip { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; color: var(--ink2);
  background: transparent; border: 1px solid var(--hair); border-radius: 999px; padding: 3px 11px 3px 3px; cursor: pointer }
.st-chip:hover { color: var(--ink); border-color: var(--ib-field) }
.st-chip.on { color: var(--ink); font-weight: 600; background: var(--ib-on); border-color: var(--ib-field) }

@media (max-width: 900px) {
  .st-pane { position: fixed; inset: calc(var(--headh) + var(--spbar-m-height, 0px)) 0 var(--pk-dock, 0px); z-index: 33; background: var(--paper) }
  .st-pane:has(> .wq-pick) { display: none }
}
</style>
