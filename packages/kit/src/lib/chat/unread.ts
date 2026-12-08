/*
 * How many messages await the signed-in reader, across every conversation —
 * the number on the header's chat button. Kept light on purpose: SiteLayout
 * mounts on every page, so this imports no player and no recorder. The count
 * comes from chat_unread() on sign-in, on return to the tab, and whenever a
 * message row arrives on the reader's own realtime listener (RLS narrows the
 * stream to conversations they are in); the open thread bumps it directly.
 */
import { ref, watch } from 'vue'
import { configured, getSupabase } from '../supabase-env.js'
import { session, isProvider, canAccess } from '../auth.js'
import { moduleOn } from '../modules.js'

export const unread = ref(0)

let channel: any = null
let started = false
let timer: any = null

/* whether the chat is for this reader at all: a coach, or a member */
/* — and only where the site has the coaching chat: with the module off there is nothing to ask */
export const chatOn = () => moduleOn('coaching') && !!session.value && (isProvider.value || canAccess('subscribed'))

export async function refresh() {
  if (!configured || !session.value || !moduleOn('coaching')) { unread.value = 0; return }
  try {
    const { data, error } = await (await getSupabase()).rpc('chat_unread')
    if (!error) unread.value = Number(data) || 0
  } catch (e) { /* offline: keep the last count */ }
}
export function bump(n: number) { unread.value = Math.max(0, unread.value + (n || 0)) }

/* the client is loaded first; a watch stopped while it loaded is not started */
let wanted = false
async function listen() {
  wanted = true
  if (channel || !configured || !session.value) return
  const supabase = await getSupabase()
  if (channel || !wanted || !session.value) return
  channel = supabase.channel('chat:unread')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) => {
      if (row.sender_id === session.value.user.id) return
      /* a beat later, so the open thread's own read mark (if any) has landed first */
      clearTimeout(timer); timer = setTimeout(refresh, 400)
    })
    /* counted again once the channel is up: a message that landed between the
       first count and the join would otherwise wait for the next return to the tab */
    .subscribe((status) => { if (status === 'SUBSCRIBED') refresh() })
}
function unlisten() {
  wanted = false
  if (channel) { const c = channel; channel = null; getSupabase().then((sb) => sb.removeChannel(c)).catch(() => { /* gone */ }) }
}

export function startUnreadWatch() {
  if (started || !configured || typeof document === 'undefined') return   /* the server render: no session, no tab */
  started = true
  watch(session, (s) => { if (s) { refresh(); listen() } else { unread.value = 0; unlisten() } }, { immediate: true })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session.value) refresh() })
}
