<script setup lang="ts">
import { firstLoad } from 'platformkit/lib/page-data.js'
/* A booking type on its own page: /book/<slug>, in the site's layout like every page (bare only inside cal.com's embed) — the booker as the Coaching tab shows it, on the site's
   ground; the site's sign-in where the reader has none (every booking is an account's). Under cal.com's embed
   (?embed=<namespace>…) the page speaks the embed's messages (lib/cal-embed.js), so `Cal("init", { origin })` and
   `Cal("inline", { calLink: "book/<slug>" })` show it on an outside page (scheduling-api). Words: library.md
   `coaching.book-page` (the type's name is {title}: {session} is the site's own word for a session, filled in at build). */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { ROUTES } from '../router.js'
import { setHead } from 'platformkit/lib/seo.js'
import { us } from 'platformkit/lib/strings.js'
import { supabase, configured } from 'platformkit/lib/supabase.js'
import { isSignedIn, authSettled, user, onIdentity } from 'platformkit/lib/auth.js'
import { sessionOptions } from 'platformkit/lib/booking.js'
import { calEmbedContext, calEmbedMessenger } from 'platformkit/lib/cal-embed.js'
import { eventTypeId } from 'platformkit/supabase/functions/_shared/api/cal/event-type.js'
import SessionBooker from '../instrument/ui/results/SessionBooker.vue'
import SiteLayout from '../layouts/SiteLayout.vue'
import { entries as contentEntries } from 'platformkit/lib/content-query.js'
/* the content through its queries (lib/content-query.ts) */
const SESSIONS = (): any[] => contentEntries('sessions')

const props = defineProps({ path: { type: String, required: true } })
const slug = computed(() => props.path.slice(ROUTES.book.length + 1).split('/')[0])
const type = computed(() => SESSIONS().find((s: { slug: string; published: boolean }) => s.slug === slug.value && s.published !== false) || null)
const W = (us('library').coaching || {})['book-page'] || {}
const fill = (t: any, m: { [x: string]: string; session?: any }) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => (m[k] == null ? '' : m[k]))
setHead({ title: type.value ? fill(W.title, { title: type.value.title }) : (W.none || ''), description: type.value ? (type.value.line || '') : '', path: props.path, noindex: true })

/* the reader's bookings, for the allowance the options count */
const rows = ref<any>([])
async function load() { if (!isSignedIn.value || !configured) { rows.value = []; return } const { data } = await supabase!.from('bookings').select('uid,event,start_at,status,user_id,made_by').eq('user_id', user.value ? user.value.id : ''); rows.value = data || [] }
onIdentity(load)
/* the page is the type's own address, so it asks for that type by name (`only`): a hidden type, or an offer's call before
   its checkout, is off every list but still books here, behind its own gate */
const options = computed(() => sessionOptions(rows.value, [], { only: slug.value }))
const notMine = computed(() => isSignedIn.value && type.value && !options.value.length)
function openSignIn() { if ((window as any).DLauth) (window as any).DLauth.open({ intent: 'book' }) }

/* inside cal.com's embed: its messages */
const ctx = calEmbedContext()
const cal = calEmbedMessenger(ctx)
let ro: any = null
onMounted(() => {
  if (ctx && ctx.theme && ['light', 'dark'].includes(ctx.theme)) document.documentElement.setAttribute('data-theme', ctx.theme)
  if (!cal) return
  cal.ready()
  const root = document.querySelector('.bookpage')
  const report = () => cal.size(Math.max(document.documentElement.scrollHeight, root ? root.scrollHeight : 0), document.documentElement.scrollWidth)
  if (root && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(report); ro.observe(root); ro.observe(document.documentElement) }
  report()
})
watch(options, (o) => { if (cal && o.length) setTimeout(() => cal.linkReady(), 0) }, { immediate: true })
onBeforeUnmount(() => { if (ro) ro.disconnect() })
function onBooked(b: { uid: any; title: any; start: any; end: any; eventTypeId: any; status: any; join_url: any }) { if (cal && b) cal.booked({ ...b, eventTypeId: type.value ? eventTypeId(type.value.slug) : null }) }
function onMoved(b: { uid: any; title: any; start: any; end: any; eventTypeId: any; status: any }) { if (cal && b) cal.moved({ ...b, eventTypeId: type.value ? eventTypeId(type.value.slug) : null }) }
/* the reader's bookings, awaited, so the options are counted before the page is drawn (lib/page-data.ts) */
await firstLoad(load)
</script>

<template>
  <!-- on the site it is a page like every other, in the site's own layout; inside cal.com's embed on another site it is
       the booker alone, since that page has its own header -->
  <component :is="ctx ? 'div' : SiteLayout" v-bind="ctx ? {} : { current: ROUTES.book }">
  <div class="bookpage lproot" :class="{ 'bookpage-embed': !!ctx }">
    <main class="bookpage-main">
      <p v-if="!type" class="bookpage-note">{{ W.none }}</p>
      <template v-else-if="authSettled && !isSignedIn">
        <div class="bookpage-gate"><h2 class="bookpage-h">{{ fill(W.title, { title: type.title }) }}</h2><p v-if="type.line" class="bookpage-lead">{{ type.line }}</p><p class="bookpage-note">{{ W.signin }}</p><button type="button" class="btn solid" @click="openSignIn">{{ W['signin-button'] }}</button></div>
      </template>
      <p v-else-if="notMine" class="bookpage-note">{{ W['not-included'] }}</p>
      <SessionBooker v-else-if="options.length" :key="slug + ':' + (user ? user.id : '')" :options="options" @booked="onBooked" @moved="onMoved" />
      <p v-else class="bookpage-note">{{ W.loading }}</p>
    </main>
  </div>
  </component>
</template>

<style scoped>
.bookpage { color: var(--ink) }
.bookpage-embed { background: var(--paper) }
.bookpage-main { max-width: 980px; margin: 0 auto; padding: 32px 16px 64px }
.bookpage-gate { max-width: 520px; margin: 48px auto; text-align: center; display: grid; gap: 12px; justify-items: center }
.bookpage-h { font-size: clamp(26px, 4vw, 34px); margin: 0 } .bookpage-lead { color: var(--ink2); margin: 0 }
.bookpage-note { color: var(--ink3); text-align: center; padding: 32px 0; margin: 0 }
</style>
