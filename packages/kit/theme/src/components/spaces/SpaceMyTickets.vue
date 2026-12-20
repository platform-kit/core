<script setup lang="ts">
/*
 * A PERSON'S OWN TICKETS. What they have asked the business to sort out, and where each one has
 * got to — no queue, no priorities, no assignees, none of the desk's own apparatus. The one
 * question a customer has about a ticket is "what is happening with it", and the answer is its
 * state and whatever anybody has said to them.
 *
 * The internal notes are not filtered out here; they never arrive. The read they come through
 * (support_ticket_mine) leaves them behind in the database, so no mistake in this file can show
 * somebody the team thinking out loud about them.
 *
 * Words from spaces.md (## tickets).
 */
import { computed, ref, onMounted } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { mine, loadMyTickets, openMyTicket, ageOf } from 'platformkit/lib/desk/tickets.js'
import { daySections, groupRuns, timeOf } from 'platformkit/lib/chat/model.js'
import { messageBlocks } from 'platformkit/lib/chat/markup.js'
import SpaceAvatar from './SpaceAvatar.vue'
import SpaceIcon from './SpaceIcon.vue'
import MessageText from '../chat/MessageText.vue'
import ThreadDetails from './ThreadDetails.vue'
import './work-ui.css'   /* the frame every inbox wears */

const W = computed(() => us('spaces').tickets.main)
const now = ref(Date.now())
onMounted(loadMyTickets)

/* on a phone the ticket covers the list, so it closes */
const shut = () => { mine.open = null }
const open = computed(() => mine.open && mine.open.ticket)
const timeline = computed(() => (mine.open && mine.open.timeline) || [])
/* the states as the person who raised it reads them, not as the desk files them */
const stateWord = (s: string) => W.value['mine-' + s] || W.value['state-' + s] || s
/* what the title bar no longer carries, behind the Details button */
const details = computed(() => {
  const t: any = open.value
  if (!t) return []
  return [
    { text: (W.value.ref || '#{n}').replace('{n}', t.ref) },
    { text: stateWord(t.status) },
    { text: (W.value.opened || '').replace('{span}', ageOf(t, now.value)) },
  ]
})
const replies = (t: { replies: any }) => (Number(t.replies) === 1 ? W.value['replies-one'] : (W.value['replies-many'] || '').replace('{n}', t.replies))
/* where it got to, rather than the desk's own book-keeping: "now Waiting on you" says the thing
   they want to know, and a from-and-to says the thing we want to know */
const said = (e: { kind: string; data?: { to?: string } }) => {
  const to = e.kind === 'status' && e.data && e.data.to
  return to ? (W.value['said-now'] || '').replace('{to}', stateWord(to)) : ''
}
/* the timeline as days and runs; a change that changed nothing is left out, and what happened
   breaks a run, so it is its own sender */
const days = computed(() => daySections(groupRuns(timeline.value
  .filter((e: any) => e.body || (said(e) && !(e.data && e.data.from && e.data.from === e.data.to)))
  .map((e: any) => ({ ...e, sender_id: e.body ? (e.by_contact ? 'me' : 'agent:' + (e.agent_name || '')) : 'event:' + e.id }))),
  now.value, us('chat').page.main))
</script>

<template>
  <section class="mt wq">
    <div class="mt-list wq-list">
      <!-- the inbox's toolbar, as every inbox's -->
      <header class="mt-head wq-head">
        <h2>{{ W['mine-title'] }}</h2>
      </header>
      <div class="mt-rows wq-rows">
        <p v-if="mine.loading && !mine.list.length" class="wq-quiet">{{ W.loading }}</p>
        <template v-else-if="mine.list.length">
          <button
            v-for="t in mine.list" :key="t.id" type="button" class="mt-row wq-row"
            :class="{ on: open && open.id === t.id }" @click="openMyTicket(t.id)">
            <span class="mt-tile" aria-hidden="true"><SpaceIcon name="ticket" :size="16" /></span>
            <span class="wq-mid">
              <span class="wq-top"><b class="wq-title">{{ t.title }}</b><u class="wq-time">{{ ageOf(t, now) }}</u></span>
              <span class="wq-say">{{ (W.ref || '#{n}').replace('{n}', t.ref) }}<template v-if="Number(t.replies)"> · {{ replies(t) }}</template></span>
              <span class="wq-meta"><span class="pl-tag" :class="{ 'is-accent': t.status === 'open' }">{{ stateWord(t.status) }}</span></span>
            </span>
          </button>
        </template>
        <div v-else class="su-none mt-none">
          <h3>{{ W['empty-mine'] }}</h3>
          <p>{{ W['empty-mine-line'] }}</p>
        </div>
      </div>
    </div>

    <div class="mt-pane wq-pane">
      <template v-if="open">
        <header class="mt-thead wq-thead">
          <div class="wq-who">
            <h3>{{ open.title }}</h3>
          </div>
          <div class="wq-actions">
            <ThreadDetails :label="W.details" :heading="open.title" :lines="details" :close-label="W.cancel" />
            <button type="button" class="wq-x" :aria-label="W.cancel" :title="W.cancel" @click="shut"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>
          </div>
        </header>
        <div class="mt-when wq-scroll">
          <div v-if="open.body" class="mt-opening"><MessageText :blocks="messageBlocks(open.body)" /></div>
          <!-- what they said on the right, as their own; the team's answers on the left: a day said once,
               each run headed once by who and when, where the ticket got to a quiet line between -->
          <template v-for="d in days" :key="d.key">
            <div class="wq-day"><span>{{ d.label }}</span></div>
            <template v-for="e in d.messages" :key="e.id">
              <template v-if="e.body">
                <div v-if="e.first" class="wq-by" :class="{ mine: e.by_contact }">
                  <SpaceAvatar v-if="!e.by_contact" class="wq-face" :name="e.agent_name || W.someone" :size="22" />
                  <b>{{ e.by_contact ? W.you : (e.agent_name || W.someone) }}</b>
                  <time :datetime="e.created_at">{{ timeOf(e.created_at) }}</time>
                </div>
                <div class="wq-msg" :class="{ mine: e.by_contact, cont: !e.first }">
                  <div class="mt-text"><MessageText :blocks="messageBlocks(e.body)" /></div>
                </div>
              </template>
              <p v-else class="wq-event">{{ said(e) }}<time :datetime="e.created_at">{{ timeOf(e.created_at) }}</time></p>
            </template>
          </template>
        </div>
      </template>
      <p v-else class="wq-pick">{{ W.pick }}</p>
    </div>
  </section>
</template>

<style scoped>
/* the site's global stylesheet styles bare elements; every rule here says what it wants instead. The
   frame is every inbox's (work-ui.css); what is here is a ticket's own number and state. */
/* a ticket has no face: its tile stands where a person's would, so the rows line up with every inbox's */
.mt-tile { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 9px; color: var(--ink2);
  background: var(--ib-raise); box-shadow: var(--ib-lift) }
.mt-none { padding: 32px 12px }
.mt-opening { margin: 16px 0 4px; padding: 16px 18px; border-radius: 14px; background: var(--ib-raise); box-shadow: var(--ib-lift);
  font-size: 14.5px; line-height: 1.55; color: var(--ink) }
.mt-opening :deep(p), .mt-text :deep(p) { margin: 0; max-width: none; color: inherit; font-size: inherit; line-height: inherit }
.mt-opening :deep(p + p), .mt-text :deep(p + p) { margin-top: .5em }
.mt-text { overflow-wrap: anywhere }
@media (max-width: 900px) {
  .mt-pane { position: fixed; inset: calc(var(--headh) + var(--spbar-m-height, 0px)) 0 var(--pk-dock, 0px); z-index: 33; background: var(--paper) }
  .mt-pane:has(> .wq-pick) { display: none }
}
</style>
