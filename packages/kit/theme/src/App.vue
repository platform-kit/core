<script setup lang="ts">
import { moduleOn } from 'platformkit/lib/modules.js'
import { mayInterrupt } from 'platformkit/lib/interrupt.js'
import { watch, computed, ref, shallowRef } from 'vue'
import { route, ROUTES, INTERRUPT_ROUTES, DEV, CMS, STORE_ON, siteRouteOf } from './router.js'
import { warmSpeech } from 'platformkit/modules/tts/index.js'
import AuthModal from './components/AuthModal.vue'
import CtaHost from './components/CtaHost.vue'
import CartDrawer from './components/store/CartDrawer.vue'
import SiteToast from './components/SiteToast.vue'
import UsagePaymentAlert from './components/UsagePaymentAlert.vue'
import { SupportWidget } from 'platformkit/modules/support/index.js'
import { MetaPixel } from 'platformkit/modules/social-publishing/index.js'
import ConsentBanner from './components/ConsentBanner.vue'
import { TwoFactorGate } from 'platformkit/modules/two-factor/index.js'
import { pageview } from 'platformkit/lib/analytics.js'
import { pageAt, propsOf } from 'platformkit/lib/pages.js'
/* every page this site shows: core's and each enabled module's, in the order they are tried (openspec: modules-as-packages).
   A page whose module is off is not in the table, so its chunk is never fetched. */
import { PAGES } from '#site/pages'

/* the page this address shows, what it is given, and when it is mounted afresh: a page keyed by the route at every
   address, any other once per place in the table, as each branch of a v-if chain was */
const wanted = computed(() => {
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
const loading = ref(false)
let slow: any = null
/* the FIRST page is drawn at once, here and on the server alike: the server renders it whole (entry-server.ts) and the
   browser hydrates that same tree, its page chunk awaited by the hydration itself (openspec: static-rendering) */
let first = true
watch(wanted, async (next) => {
  if (first) { first = false; shown.value = next; return }
  const load = next && next.component && !next.component.__asyncResolved && next.component.__asyncLoader
  if (load) {
    clearTimeout(slow); slow = setTimeout(() => { loading.value = true }, 150)
    try { await load() } catch { /* the page's own error state shows once it is swapped in */ }
    clearTimeout(slow); loading.value = false
    if (wanted.value !== next) return   /* somewhere else was asked for meanwhile: that one decides */
  }
  shown.value = next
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
/* the next page arrives with its fade; only the baked first page skipped it (app.ts) */
watch(route, () => document.documentElement.classList.remove('pk-baked'))
</script>

<template>
  <!-- a usage payment that needs the customer, said above every page until it is settled -->
  <UsagePaymentAlert />
  <div v-if="loading" class="route-loading" role="progressbar" aria-busy="true" aria-label="Loading" />
  <component :is="shown.component" v-if="shown" :key="shown.key" v-bind="shown.props" />
  <!-- global overlays, independent of which page rendered -->
  <AuthModal />
  <CtaHost />
  <CartDrawer v-if="STORE_ON" />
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
