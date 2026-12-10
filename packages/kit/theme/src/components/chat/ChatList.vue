<script setup lang="ts">
import type { PropType } from 'vue'
/*
 * The left pane: the reader's conversations, latest first, each with the
 * other party, the last line and how many are unread. Below them, whoever
 * else can be written to — for a member, the coaches they have not yet
 * written to; for a coach, a "New message" that opens the members picker
 * (ChatNewMessage.vue, a modal with a search). Words from content/app/ui/chat.md (page).
 *
 * A coach's inbox also says what is owed: each thread whose last word is the
 * member's carries a badge — "Reply due in 4h", "Overdue by 2h" — against the
 * reply time that member's membership promises (chat-hours on the product files,
 * by their highest tier, or the paid session's for a week of chat), and the list
 * can be ordered by activity, by when a thread was made, or by who is waiting,
 * the longest wait first. The badges keep time on their own, once a minute.
 */
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { titleOf } from 'platformkit/lib/provider.js'
import { tierRank } from 'platformkit/lib/storefront.js'
import { previewOf, whenOf, dueOf, spanOf, sortInbox } from 'platformkit/lib/chat/model.js'
import ChatAvatar from './ChatAvatar.vue'
import { entries as contentEntries } from 'platformkit/lib/content-query.js'
/* the content through its queries (lib/content-query.ts) */
const PRODUCTS = (): any[] => contentEntries('products')

const props = defineProps({
  coach: { type: Boolean, default: false },       /* the reader is a coach */
  conversations: { type: Array as PropType<any[]>, default: () => [] },
  people: { type: Array as PropType<any[]>, default: () => [] },     /* chat_people(): coaches + peers */
  activeId: { type: String as PropType<string | null>, default: null },
  me: { type: String, default: '' },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['pick', 'start', 'new'])
const P = us('chat').page.main
const C = us('chat').composer.main

const withThread = computed(() => new Set(props.conversations.map((c) => (c as any).peer && (c as any).peer.id)))
/* a member's coaches not yet written to */
/* chat_people answers with each person's set of roles; a coach is somebody holding `coach` */
const isProviderOf = (p: any) => !!p && ((p.roles || []).includes('provider') || (p.roles || []).includes('coach'))
const coaches = computed(() => (props.coach ? [] : props.people.filter((p) => isProviderOf(p) && !withThread.value.has((p as any).id))))
const lastLine = (c: any) => (c.last ? (c.last.sender_id === props.me ? P.you + ': ' : '') + previewOf(c.last, C) : '')
function start(id: any) { emit('start', id) }

/* ---- the coach's view: the order, and what each member is owed ---- */
const ORDERS = ['activity', 'created', 'awaiting']
const order = ref((() => { try { const o = localStorage.getItem('dl.chat.order'); return o !== null && ORDERS.includes(o) ? o : 'activity' } catch (e) { return 'activity' } })())
function setOrder(o: string) { order.value = o; try { localStorage.setItem('dl.chat.order', o) } catch (e) { /* private mode */ } }
const rows = computed(() => (props.coach ? sortInbox(props.conversations, order.value) : props.conversations))
/* the reply time a member's membership promises: their highest tier's product, else the paid session's */
const hours = computed(() => { const HOURS: any = { tier: {}, session: 0 }
for (const p of PRODUCTS()) { if (p['chat-hours'] > 0) { if (p.kind === 'membership' && p.tier) HOURS.tier[p.tier] = Math.max(HOURS.tier[p.tier] || 0, p['chat-hours']); if (p.kind === 'session') HOURS.session = HOURS.session ? Math.min(HOURS.session, p['chat-hours']) : p['chat-hours'] } }
return HOURS })
const hoursFor = (peer: any) => {
  if (!peer) return 0
  const HOURS = hours.value
  const tiers = (peer.tiers || []).filter((t: string|number) => HOURS.tier[t]).sort((a: any, b: any) => tierRank(b) - tierRank(a))
  if (tiers.length) return HOURS.tier[tiers[0]]
  return peer.session_chat ? HOURS.session : 0
}
const now = ref(Date.now())
let tick: any = null
onMounted(() => { tick = setInterval(() => { now.value = Date.now() }, 60000) })
onBeforeUnmount(() => clearInterval(tick))
const owed: any = (c: any) => { if (!props.coach) return null; const d = dueOf(c, hoursFor(c.peer), now.value); return d ? { over: d.over, text: (d.over ? P['due-over'] : P['due-in']).replace('{span}', spanOf(d.left)) } : c.awaiting_since ? { over: false, text: P.awaiting, soft: true } : null }
</script>

<template>
  <nav class="cl" :aria-label="P.conversations">
    <!-- the inbox's toolbar, as every inbox's (work-ui.css .wq-head): its name, its order, and a new message -->
    <div class="cl-head">
      <h1 class="cl-h">{{ P.heading }}</h1>
      <select v-if="coach && conversations.length > 1" class="cl-sort" :value="order" :aria-label="P['sort-label']" @change="setOrder(($event.target as any).value)">
        <option v-for="o in ORDERS" :key="o" :value="o">{{ P['sort-' + o] }}</option>
      </select>
      <button v-if="coach" type="button" class="cl-new" :aria-label="P['new-message']" :title="P['new-message']" @click="emit('new')">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
      </button>
    </div>

    <div class="cl-list">
      <p v-if="loading && !conversations.length" class="cl-empty">{{ P.loading }}</p>
      <p v-else-if="!conversations.length && !coaches.length" class="cl-empty">{{ P['empty-list'] }}</p>
      <TransitionGroup name="cl-move">
      <button v-for="c in rows" :key="c.id" type="button" class="cl-row" :class="{ on: c.id === activeId, unread: c.unread > 0, owed: !!owed(c), over: owed(c) && owed(c).over }"
              :aria-current="c.id === activeId ? 'true' : undefined" @click="emit('pick', c.id)">
        <ChatAvatar :name="c.peer ? c.peer.name : ''" :person="c.peer" :size="34" :coach="isProviderOf(c.peer)" />
        <span class="cl-body">
          <span class="cl-line1"><b>{{ c.peer ? c.peer.name : '' }}</b><time :datetime="c.last_message_at || c.created_at">{{ whenOf(c.last_message_at || c.created_at, now, P) }}</time></span>
          <span class="cl-line2"><span class="cl-last">{{ lastLine(c) || (isProviderOf(c.peer) ? titleOf(c.peer) : P['member-role']) }}</span><i v-if="c.unread > 0" class="cl-n">{{ c.unread }}</i></span>
          <!-- what is owed: the deadline the membership promises, or just that they are waiting -->
          <span v-if="owed(c)" class="cl-due pl-tag" :class="{ over: owed(c).over }">{{ owed(c).text }}</span>
        </span>
      </button>
      </TransitionGroup>

      <template v-if="coaches.length">
        <span class="cl-sub">{{ P.coaches }}</span>
        <button v-for="p in coaches" :key="p.id" type="button" class="cl-row cl-person" @click="start(p.id)">
          <ChatAvatar :name="p.name" :size="34" coach />
          <span class="cl-body"><b>{{ p.name }}</b><span>{{ P.start }}</span></span>
        </button>
      </template>
    </div>
  </nav>
</template>

<style scoped>
/* every inbox's list (work-ui.css): the toolbar, then the rows; the values fall back where the
   inbox's own (--ib-*) are not set, as on the results sheet's chat */
.cl { --cl-soft: var(--ib-soft, color-mix(in srgb, var(--ink) 66%, var(--paper)));
  display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; background: var(--ib-list, var(--chat-side, #faf9f5)); font-variant-numeric: tabular-nums }
.cl-head { display: flex; align-items: center; gap: 8px; height: var(--ib-bar, 56px); box-sizing: border-box; padding: 0 12px 0 var(--ib-x, 16px);
  border-bottom: 1px solid var(--hair) }
.cl-h { flex: 1 1 auto; min-width: 0; margin: 0; max-width: none; font-family: var(--fd); font-size: 18px; font-weight: 600; letter-spacing: -.012em; line-height: 1.2;
  color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.cl-sort { height: 28px; padding: 0 24px 0 9px; box-sizing: border-box; font: inherit; font-size: 12.5px; font-weight: 600; color: var(--ink2);
  background-color: transparent; border: 1px solid transparent; border-radius: 7px; cursor: pointer; appearance: none; -webkit-appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%);
  background-position: calc(100% - 13px) 52%, calc(100% - 9px) 52%; background-size: 4px 4px; background-repeat: no-repeat }   /* the order, as every inbox's (work-ui.css .wq-sort) */
.cl-sort:hover { color: var(--ink); border-color: var(--hair) }
.cl-new { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; color: var(--paper); background: var(--ink);
  border: 0; border-radius: 8px; cursor: pointer; transition: filter .15s }   /* the one thing to make (work-ui.css .wq-btn.primary.ico) */
.cl-new:hover { filter: brightness(1.15) }
.cl-new:focus-visible, .cl-sort:focus-visible, .cl-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.cl-list { overflow-y: auto; overscroll-behavior: contain; padding: 6px 8px 18px }
.cl-due { align-self: flex-start; margin-top: 3px }   /* the community's tag (atlas.css .pl-tag) */
.cl-move-move { transition: transform .3s cubic-bezier(.2,.8,.3,1) }
@media (prefers-reduced-motion: reduce) { .cl-due.over i { animation: none } .cl-move-move { transition: none } }
.cl-sub { display: block; font-size: 12px; font-weight: 600; color: var(--cl-soft); padding: 16px 10px 6px }
.cl-empty { font-size: 14px; color: var(--cl-soft); padding: 18px 12px; margin: 0 }
.cl-row { display: flex; align-items: flex-start; gap: 12px; width: 100%; text-align: left; font: inherit; color: var(--ink); background: none; border: 0;
  border-radius: 10px; padding: 10px; cursor: pointer; transition: background .12s }
.cl-row + .cl-row { margin-top: 1px }
.cl-row:hover { background: color-mix(in srgb, var(--ink) 4%, transparent) }
.cl-row.on { background: var(--ib-raise, var(--paper)); box-shadow: var(--ib-lift, 0 0 0 1px var(--hair)) }   /* the open row, raised, as every inbox's (work-ui.css .wq-row.on) */
.cl-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px }
.cl-line1, .cl-line2 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px }
.cl-row b { font-weight: 600; font-size: 14.5px; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.cl-row time { font-size: 12px; color: var(--cl-soft); white-space: nowrap; flex: none }
.cl-row.unread time { color: var(--accent2); font-weight: 600 }
.cl-last { font-size: 13.5px; line-height: 1.4; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.cl-row.unread .cl-last { color: var(--ink); font-weight: 600 }
.cl-n { flex: none; font-style: normal; font-size: 11.5px; font-weight: 700; color: #fff; background: var(--accent);
  border-radius: 999px; min-width: 20px; height: 20px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center }
.cl-person .cl-body span { font-size: 13.5px; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
</style>
