<script setup lang="ts">
import { moduleOn } from 'platformkit/lib/modules.js'
import { mayInterrupt } from 'platformkit/lib/interrupt.js'
import { watch, computed, ref, shallowRef, onMounted, defineAsyncComponent, nextTick } from 'vue'
import { arriveWhole } from './lib/arrive.js'
import { contentSettled, contentPending } from 'platformkit/lib/content-query.js'
import { pageResolved } from 'platformkit/lib/page-data.js'
/* a page drawn where no payload carried its answers (an address made after the build) is held out of sight until what
   it read is here (lib/content-query.ts); with a payload nothing is pending and it shows at once */
let resolves = 0
async function onPageResolved() {
  /* a written page taken over is already on screen as drawn: its own entrance (plain CSS) is left to finish */
  const takenOver = resolves++ === 0 && document.documentElement.hasAttribute('data-prerendered')
  await nextTick()
  if (contentPending()) {
    const root = document.getElementById('app')
    if (root) root.style.visibility = 'hidden'
    await contentSettled()
    if (root) root.style.visibility = ''
  }
  if (!takenOver) arriveWhole()
  suspending = false; barDone()
  pageResolved()
}
import { route, ROUTES, INTERRUPT_ROUTES, DEV, CMS, STORE_ON, siteRouteOf } from './router.js'
import { warmSpeech } from 'platformkit/modules/tts/index.js'
/*
 * THE OVERLAYS COME AFTER THE PAGE (openspec: page-delivery). The sign-in dialog, an ad, the cart and a member's payment
 * notice draw nothing when a page is first shown — each opens on a press, a timer or the session — so neither side
 * renders them until the page is taken over, and their code (the players an ad may hold, the store, the dialog) is not in
 * what every page loads first. A sign-in asked for before the dialog's code is in is queued and opened when it is.
 */
const AuthModal = defineAsyncComponent(() => import('./components/AuthModal.vue'))
const CtaHost = defineAsyncComponent(() => import('./components/CtaHost.vue'))
const CartDrawer = defineAsyncComponent(() => import('./components/store/CartDrawer.vue'))
const UsagePaymentAlert = defineAsyncComponent(() => import('./components/UsagePaymentAlert.vue'))
const overlaysOn = ref(false)
onMounted(() => {
  const w: any = window
  if (!w.DLauth) { const queued: any[] = []; w.DLauth = { open: (o?: any) => { queued.push(o) }, close: () => { queued.length = 0 }, queued } }
  overlaysOn.value = true
})
import SiteToast from './components/SiteToast.vue'
/* the support launcher's code comes after the page; what the server drew of it stays as it is until then */
const SupportWidget = defineAsyncComponent(() => import('platformkit/modules/support/index.js').then((m) => m.SupportWidget))
import { MetaPixel } from 'platformkit/modules/social-publishing/index.js'
import ConsentBanner from './components/ConsentBanner.vue'
import { TwoFactorGate } from 'platformkit/modules/two-factor/index.js'
import { pageview } from 'platformkit/lib/analytics.js'
/* content published since the build, put in place when the next page is drawn (lib/content-live.ts) */
import { revision as contentRevision, applyHeld as applyHeldContent, found as contentFound } from 'platformkit/lib/content-live.js'
import { pageAt, propsOf } from 'platformkit/lib/pages.js'
/* every page this site shows: core's and each enabled module's, in the order they are tried (openspec: modules-as-packages).
   A page whose module is off is not in the table, so its chunk is never fetched. */
import { PAGES } from '#site/pages'
import { loadPageCode } from './lib/page-code.js'
import { loadPageData } from 'platformkit/lib/content-query.js'

/* the page this address shows, what it is given, and when it is mounted afresh: a page keyed by the route at every
   address, any other once per place in the table, as each branch of a v-if chain was */
const wanted = computed(() => {
  void contentFound.value   /* a page that found nothing put live rows in place: the address may now have a page (lib/content-live.ts showMissing) */
  const p = pageAt(PAGES, route.value, { CMS, DEV })
  if (!p) return null
  if (p.name === 'site-route') { const r = siteRouteOf(route.value); return { component: r.component, props: propsOf(p, route.value), key: r.path } }
  return { component: p.component, props: propsOf(p, route.value), key: p.keyBy === 'route' ? route.value : 'p' + p.order }
})
/*
 * THE PAGE ON SCREEN STAYS UNTIL THE NEXT ONE IS READY. A page is fetched the first time it is shown, and swapping to it
 * at once drew nothing — not even the header — until its code arrived, then faded the new page in: it read as having
 * arrived seconds before it had. So the address changes at once, the page in front stays, and the swap happens when the
 * next page's code is here (as Nuxt and Next keep the old route until the new one resolves); a thin bar runs along the
 * top while that takes longer than a moment, so the press is seen to have registered.
 */
const shown = shallowRef<any>(null)
/* the address the page on screen was drawn for */
let shownAt = ''
const loading = ref(false)
let slow: any = null
/* the FIRST page is drawn at once, here and on the server alike: the server renders it whole (entry-server.ts) and the
   browser hydrates that same tree, its page chunk awaited by the hydration itself (openspec: static-rendering) */
let first = true
/* the bar runs from 150 ms after the press until the next page is on screen: through its code and data file here, and
   through the brief wait for a reader's own data inside the swap (<Suspense> pending, lib/page-data.ts GRACE_MS) */
let suspending = false
const barAfter = () => { if (!slow && !loading.value) slow = setTimeout(() => { loading.value = true }, 150) }
const barDone = () => { clearTimeout(slow); slow = null; loading.value = false }
function onPagePending() { suspending = true; barAfter() }
watch(wanted, async (next) => {
  if (first) { first = false; shownAt = route.value; shown.value = next; return }
  /* the same address resolved again to the same page (a not-found page's live rows held nothing for it): the page stays as it is */
  if (next && shown.value && route.value === shownAt && next.key === shown.value.key && next.component === shown.value.component) return
  shownAt = route.value
  barDone(); barAfter()
  /* content published since the build, put in place before this page is drawn and never under the one on screen */
  try { await applyHeldContent() } catch { /* the page as built */ }
  /* the page's code and what it is drawn with (its sections): the same wait the first page has (lib/page-code.ts) */
  /* what it shows, as the build answered its queries, so it is drawn whole (lib/content-query.ts); first, since what the
     page draws with (its preload) may ask the same queries */
  await loadPageData(route.value)
  try { await loadPageCode(route.value) } catch { /* the page's own error state shows once it is swapped in */ }
  if (wanted.value !== next) return   /* somewhere else was asked for meanwhile: that one decides */
  shown.value = next
  /* a page that does not suspend is on screen now; one that does clears the bar when it resolves (onPageResolved) */
  await nextTick()
  if (!suspending && wanted.value === next) barDone()
}, { immediate: true })

import { site as SITE_RAW } from '#content'
const SITE_NAME = ((Array.isArray(SITE_RAW) ? SITE_RAW[0] : SITE_RAW) || {}).name || 'Site'
const TITLES = {
  [ROUTES.home]: SITE_NAME,
  [ROUTES.diagnostics]: SITE_NAME + ' — the app',
  [ROUTES.content]: SITE_NAME + ' — content',
  [ROUTES.admin]: SITE_NAME + ' — admin',
  [ROUTES.store]: SITE_NAME + ' — store',
}

/* the public pages set their own title and meta (src/lib/seo.js); only the
   dev-only admin, which has no page of its own to do it, is titled here */
function applyRouteMeta(path: string) {
  if (path === ROUTES.admin || path.startsWith(ROUTES.admin + '/')) document.title = TITLES[ROUTES.admin]
}

/* every route change is a page view */
/* the in-browser voice's weights start downloading, quietly, the first time a
   reader is somewhere they might read from (the tts module decides) */
watch(route, (path) => { applyRouteMeta(path); if (path !== ROUTES.preview) pageview(path); warmSpeech(path) }, { immediate: true })
</script>

<template>
  <!-- a usage payment that needs the customer, said above every page until it is settled -->
  <UsagePaymentAlert v-if="overlaysOn" />
  <div v-if="loading" class="route-loading" role="progressbar" aria-busy="true" aria-label="Loading" />
  <!-- THE PAGE AWAITS WHAT IT SHOWS, BRIEFLY. A page whose setup awaits a reader's own data (lib/page-data.ts,
       pageQuery, firstLoad) suspends for at most GRACE_MS; the page in front stays until the next one has resolved,
       the bar showing after 150 ms. On resolving, the parts' own entrances are taken to their end, so the page arrives
       as it stays (lib/arrive.ts) -->
  <Suspense @pending="onPagePending" @resolve="onPageResolved">
    <component :is="shown.component" v-if="shown" :key="shown.key + ':' + contentRevision" v-bind="shown.props" />
  </Suspense>
  <!-- global overlays, independent of which page rendered -->
  <template v-if="overlaysOn">
    <AuthModal />
    <CtaHost />
    <CartDrawer v-if="STORE_ON" />
  </template>
  <SiteToast />
  <!-- the support chat's launcher, on every public page (it hides itself on the admin and for the staff) -->
  <!-- the launcher appears only where something may: a place of work is not a place to be sold to,
       and that rule is one rule (lib/interrupt.js), asked by the chat and by the ad alike -->
  <SupportWidget v-if="moduleOn('support') && mayInterrupt(route, INTERRUPT_ROUTES)" />
  <!-- advertising tags (openspec: tracking-consent): the Pixel is the social module's, mounted as the chat is, and loads
       nothing until the one consent answer is yes; the banner asks where the region asks first. Neither on the admin. -->
  <!-- two-step sign-in's code screen, over any page the person owes it on, the admin included (openspec: two-factor-auth) -->
  <TwoFactorGate v-if="moduleOn('two-factor') && route !== ROUTES.preview" />
  <template v-if="!route.startsWith(ROUTES.admin) && route !== ROUTES.preview">
    <MetaPixel v-if="moduleOn('social-publishing')" />
    <ConsentBanner />
  </template>
</template>

<style>
/* the bar along the top while the next page's code arrives: a short sweep of the accent, nothing over the page itself */
.route-loading { position: fixed; z-index: 2000; top: 0; left: 0; right: 0; height: 2px; overflow: hidden; pointer-events: none; }
.route-loading::before { content: ''; position: absolute; top: 0; bottom: 0; left: -40%; width: 40%; background: var(--accent, #c8382f);
  animation: route-sweep 1.1s cubic-bezier(.4, 0, .2, 1) infinite; }
@keyframes route-sweep { to { left: 100%; } }
@media (prefers-reduced-motion: reduce) { .route-loading::before { animation: none; left: 0; width: 100%; opacity: .6; } }
</style>
