<script setup lang="ts">
import type { PropType } from 'vue'
/*
 * A MEMBER'S COACHING, inside the community (openspec: coaching-in-one-place).
 *
 * A business says once where coaching lives (platformkit.config.js coaching.where): the results
 * sheet, or here — and the conversation and the sessions go together. It is the same conversation
 * and the same sessions either way: the chat is CoachingPanel, the sessions are the sheet's own
 * Coaching page with its banner left off (what is coming, what has been, and the booker, which
 * offers only what this reader may book with what is left). No address of its own: the rail already
 * says where you are.
 *
 * What is in the place is places.js coachingPlace: the conversation where they may write to a coach,
 * the sessions where the sessions module is on. The community's navigation opens them apart: the
 * conversation is Coaching Chat in the Inbox, the sessions are Coaching (each a `place` of one), so
 * the tab bar shows only where a site puts both in one place. The coach's side is the desk's Clients queue.
 */
import { ref, computed, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import { say } from 'platformkit/lib/provider.js'
import CoachingPanel from '../chat/CoachingPanel.vue'
import CoachingPage from '../../instrument/ui/results/CoachingPage.vue'

const props = defineProps({
  /* { chat, sessions } — what this reader's place holds */
  place: { type: Object as PropType<any>, default: () => ({ chat: true, sessions: false }) },
})
const W = computed(() => us('spaces').coaching.main)
/* the sessions wear the coaching inbox's own eyebrow (chat page.main), never the community's */
const PE = computed(() => say(us('chat').page.main.eyebrow || ''))
const KEY = 'pk.coaching.tab'
const read = () => { try { return localStorage.getItem(KEY) || '' } catch (e) { return '' } }
const tabs = computed(() => [
  ...(props.place.chat ? [{ key: 'chat', word: W.value.chat }] : []),
  ...(props.place.sessions ? [{ key: 'sessions', word: W.value.sessions }] : []),
])
const tab = ref(read())
/* the remembered tab where it is still offered, else the first: the conversation where there is one */
watch(tabs, (t) => { if (!t.some((x) => x.key === tab.value)) tab.value = (t[0] || {}).key || '' }, { immediate: true })
function choose(k: string) { tab.value = k; try { localStorage.setItem(KEY, k) } catch (e) { /* this browser keeps nothing */ } }
</script>

<template>
  <div class="scoach">
    <nav v-if="tabs.length > 1" class="scoach-tabs" role="tablist">
      <button
        v-for="t in tabs" :key="t.key" type="button" role="tab" :class="{ on: tab === t.key }"
        :aria-selected="tab === t.key" @click="choose(t.key)"><span>{{ t.word }}</span></button>
    </nav>
    <div v-if="tab === 'chat'" class="scoach-chat"><CoachingPanel /></div>
    <div v-else-if="tab === 'sessions'" class="scoach-sessions">
      <!-- the place head (atlas.css .pl-head), under the coaching eyebrow the chat wears -->
      <header class="pl-head">
        <p v-if="PE" class="lpeyebrow pk-eyebrow">{{ PE }}</p>
        <h1 class="pl-title">{{ W.sessions }}</h1>
      </header>
      <CoachingPage framed />
    </div>
  </div>
</template>

<style scoped>
/* the site's global stylesheet styles bare elements; this says what it wants instead. The chat's
   own surfaces are named here because the site's --card is translucent and would show the rail
   through the list. The sessions wear the instrument's tokens on the sheet; here they are the
   community's, as the admin's Bookings maps them. */
.scoach { --chat-side: var(--paper);   /* the list on the place's ground, as the desk's is */
  --chat-peer: color-mix(in srgb, var(--ink) 6%, var(--paper));
  --chat-field: color-mix(in srgb, var(--ink) 5%, var(--paper));
  --chat-own: color-mix(in srgb, var(--accent) 11%, var(--paper)); --chat-own-ink: var(--ink);   /* the reader's own on the accent's tint, as every inbox's */
  --qink: var(--ink); --qink2: var(--ink2); --qink3: var(--ink3); --qhair: var(--hair);
  --qcard: var(--pl-card, color-mix(in srgb, var(--ink) 2.5%, var(--paper))); --qpaper: var(--paper); --qflip: var(--paper);
  --s2: 16px; --s3: 26px;
  display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; background: var(--paper) }
.scoach-tabs { flex: none; display: flex; gap: 4px; margin: 0; padding: 6px 16px 0; border: 0; border-bottom: 1px solid var(--hair) }
.scoach-tabs button { flex: none; padding: 0 12px; border: 0; border-radius: 10px 10px 0 0; background: transparent; font: inherit;
  font-size: 15px; font-weight: 600; color: var(--ink3); cursor: pointer; transition: color .2s, background .2s }
.scoach-tabs button:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 4%, transparent) }
.scoach-tabs button span { position: relative; display: block; padding: 10px 2px 12px }
.scoach-tabs button.on { color: var(--ink); font-weight: 700 }
.scoach-tabs button.on span::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent) }
.scoach-chat { flex: 1; min-height: 0; overflow: hidden }
/* the sessions at the community's measure (SpacesPage: one look for every place) */
.scoach-sessions { flex: 1; min-height: 0; overflow-y: auto; padding: var(--pl-top, 20px) var(--pl-x, 20px) var(--pl-bottom, 40px) }
.scoach-sessions > :deep(*) { max-width: var(--pl-max, none); margin-left: auto; margin-right: auto }
/* the sessions' sections as the community's one underline tab row (a space's .sp-stabs), and the booking card as every place's card */
.scoach-sessions :deep(.ctabs) { gap: 4px; width: auto; padding: 0; border: 0; border-bottom: 1px solid var(--hair); border-radius: 0; background: none }
.scoach-sessions :deep(.ctab) { position: relative; flex: none; padding: 10px 12px 12px; border-radius: 10px 10px 0 0; font-size: 15px; font-weight: 600; color: var(--ink3); background: transparent; transition: color .2s, background .2s }
.scoach-sessions :deep(.ctab:hover) { color: var(--ink); background: color-mix(in srgb, var(--ink) 4%, transparent) }
.scoach-sessions :deep(.ctab.on) { color: var(--ink); font-weight: 700; background: transparent }
.scoach-sessions :deep(.ctab.on)::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent) }
.scoach-sessions :deep(.bk) { border: 1px solid var(--hair); border-radius: var(--pl-r, 18px); background: var(--pl-card, var(--paper)); box-shadow: var(--pl-shadow, none) }
.scoach-sessions :deep(.bk)::before { display: none }
.scoach-sessions :deep(.bk-what > .bk-eyebrow) { display: none }
.scoach-sessions :deep(.bk-what) { padding: 24px 24px 26px }
.scoach-sessions :deep(.bk-what > .bk-h) { font-size: 19px; line-height: 1.3; font-weight: 700; letter-spacing: -.005em; margin: 0 0 16px }
@media (max-width: 760px) { .scoach-sessions :deep(.ctab) { flex: none; padding: 10px 10px 12px } .scoach-sessions :deep(.bk-what) { padding: 20px 18px 22px } }
</style>
