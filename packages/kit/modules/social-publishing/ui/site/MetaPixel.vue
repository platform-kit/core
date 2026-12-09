<script setup lang="ts">
/*
 * THE META PIXEL (openspec: meta-conversion-tracking), page views only. Mounted by the shell on every public page while
 * social publishing is on. It asks the module's door once a session whether tracking is set up (the Pixel ID, and the
 * country the host reports); set up, it tells the consent answer that a module using advertising tags is on — which is
 * what puts the banner and the footer link on the page — and loads Meta's script only once that answer is yes, never
 * before. Conversions are sent from the server; the Pixel sends PageView and nothing else, and no advanced matching.
 */
import { onMounted, watch } from 'vue'
import { configured, publicFunctionsUrl } from 'platformkit/lib/supabase-env.js'
import { route } from 'platformkit/lib/router.js'
import { deployingFetch } from 'platformkit/lib/deploying.js'
import { consentYes, enableAdvertising, report } from 'platformkit/lib/consent.js'
import { IN_PREVIEW } from 'platformkit/lib/analytics.js'

const KEY = 'dl.meta.config'
const door = () => (publicFunctionsUrl || (import.meta.env.VITE_SUPABASE_URL + '/functions/v1')).replace(/\/+$/, '') + '/social-conversions'
let pixel: string | null = null, loaded = false

async function config(): Promise<{ pixel: string | null; country: string | null }> {
  try { const c = sessionStorage.getItem(KEY); if (c) return JSON.parse(c) } catch { /* none */ }
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  const r = await deployingFetch(door(), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify({ action: 'config' }) })
  const c = r.ok ? await r.json() : { pixel: null, country: null }
  const out = { pixel: /^[0-9]{5,20}$/.test(String(c.pixel ?? '')) ? String(c.pixel) : null, country: c.country ?? null }
  try { sessionStorage.setItem(KEY, JSON.stringify(out)) } catch { /* none */ }
  return out
}

/* Meta's own base code, as Events Manager gives it, with the Pixel ID set and nothing else */
function load(id: string) {
  if (loaded) return
  loaded = true
  const w = window as any
  if (!w.fbq) {
    const n: any = w.fbq = function (...a: any[]) { n.callMethod ? n.callMethod.apply(n, a) : n.queue.push(a) }
    if (!w._fbq) w._fbq = n
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []
    const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js'
    document.head.appendChild(s)
  }
  w.fbq('init', id)
  w.fbq('track', 'PageView')
  /* the _fbp cookie Meta's script writes, reported once it is there, so a conversion can be matched to this visit */
  setTimeout(report, 2500)
}

onMounted(async () => {
  if (!configured || IN_PREVIEW) return
  const c = await config().catch(() => ({ pixel: null, country: null }))
  if (!c.pixel) return
  pixel = c.pixel
  enableAdvertising({ country: c.country })
  /* a yes loads it; a no after a yes tells Meta's script to stop at once (its consent revoke), a yes again to go on */
  watch(consentYes, (yes) => {
    const fbq = (window as any).fbq
    if (yes && pixel) { if (loaded && fbq) fbq('consent', 'grant'); else load(pixel) }
    else if (!yes && loaded && fbq) fbq('consent', 'revoke')
  }, { immediate: true })
})
/* a page view per route, once the Pixel is there; the first is init's */
watch(route, () => { if (loaded && consentYes.value && (window as any).fbq) (window as any).fbq('track', 'PageView') })
</script>

<template><span hidden></span></template>
