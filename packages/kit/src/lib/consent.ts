/*
 * THE VISITOR'S ANSWER ABOUT ADVERTISING TAGS (openspec: tracking-consent) — one answer the whole site reads.
 *
 *   advertising        true once a module that uses advertising tags is on and configured (it calls enableAdvertising)
 *   consentYes         the answer: may an advertising tag load, may a conversion be sent
 *   bannerShown        whether the banner asks (an opt-in region, nothing chosen yet, no privacy signal)
 *   choose(answer, how)   Accept / Decline on the banner, or Don't share / Share again on the choices page
 *
 * Nothing here is shown or sent until a module enables advertising, so a site with no advertising tag has no banner, no
 * footer link and no request. The choice is kept in the analytics client's store beside its opt-out (dl.consent) and
 * reaches the server through the ingest door (lib/analytics.js reportConsent), which keeps it with a signed-in person's
 * account and, on a yes only, the match data a network needs. The rules themselves are lib/consent-rules.js.
 */
import { ref, computed } from 'vue'
import site from '#site'
import { get as storeGet, set as storeSet } from './store.js'
import { anonId, reportConsent } from './analytics.js'
import { regionOf, asks, answerOf, howOf, fbcOf, type Mode, type Choice } from './consent-rules.js'

const MODE: Mode = (site as any)?.tracking?.consent === 'opt-in' ? 'opt-in' : 'by-region'
const KEY = 'dl.consent', FBC = 'dl.fbc', REPORTED = 'dl.consent.reported'
const browser = typeof window !== 'undefined'
const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } })()

/* the browser's privacy signal: Global Privacy Control */
export const gpc = browser && (navigator as any).globalPrivacyControl === true

const read = () => { try { const v = storeGet(KEY); return v ? JSON.parse(String(v)) : null } catch { return null } }
const saved = ref<{ choice: Choice; how: string; at: string } | null>(browser ? read() : null)
const country = ref<string | null>(null)
export const advertising = ref(false)

export const region = computed(() => regionOf({ country: country.value, timeZone: tz }))
export const choice = computed<Choice>(() => saved.value?.choice ?? null)
export const consentYes = computed(() => advertising.value && answerOf({ mode: MODE, region: region.value, choice: choice.value, gpc }))
export const bannerShown = computed(() => advertising.value && !gpc && asks(MODE, region.value) && !choice.value)

/* Meta's click id on arrival, held for the session until the answer is yes */
let arrivedFbc: string | null = null
if (browser) {
  try {
    const id = new URLSearchParams(location.search).get('fbclid')
    arrivedFbc = id ? fbcOf(id) : sessionStorage.getItem(FBC)
    if (arrivedFbc) sessionStorage.setItem(FBC, arrivedFbc)
  } catch { /* private mode */ }
}
const cookie = (name: string) => { try { const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : null } catch { return null } }

/* to the door: the answer, and on a yes what a network matches a conversion by. A no from a region that was never
   asked is not news to anybody, so nothing is sent for it. */
export function report() {
  if (!browser || !advertising.value) return
  const yes = consentYes.value
  if (!yes && !choice.value && !gpc) return
  let fbc: string | null = null
  if (yes) { fbc = cookie('_fbc') || arrivedFbc || (() => { try { return storeGet(FBC) } catch { return null } })(); if (fbc) storeSet(FBC, fbc) }
  else storeSet(FBC, null)
  reportConsent({ anon: anonId(), answer: yes ? 'yes' : 'no', region: region.value, how: howOf({ choice: choice.value, how: saved.value?.how, gpc }), fbp: yes ? cookie('_fbp') : null, fbc })
  try { sessionStorage.setItem(REPORTED, '1') } catch { /* none */ }
}

/* a module that uses advertising tags is on and configured: the banner and the footer link may show, and the answer is
   reported once a session. The country is the host's, where the module's own door reads it. */
export function enableAdvertising(o: { country?: string | null } = {}) {
  if (!browser) return
  if (o.country) country.value = o.country
  const was = advertising.value
  advertising.value = true
  let reported = false
  try { reported = sessionStorage.getItem(REPORTED) === '1' } catch { /* none */ }
  if (!was && !reported) report()
}

export function choose(answer: 'yes' | 'no', how: 'banner' | 'link') {
  saved.value = { choice: answer, how, at: new Date().toISOString() }
  storeSet(KEY, JSON.stringify(saved.value))
  report()
}
