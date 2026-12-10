/*
 * Auth + session + entitlements. One reactive session for the whole app, the
 * sign-in methods over Supabase Auth (email+password, magic link, Google), and
 * the user "class" ladder — guest < authenticated < paid < subscribed — that the
 * gating and ad layers share.
 *
 * The class comes from the entitlements ledger (get_my_entitlements()), which is
 * written only by the service role, so the client can never talk itself into a
 * higher rung. It is one field of the session (lib/session.ts): saved, so a returning reader's gates
 * resolve before the network answers, refetched behind the page once stale and when the tab comes back into view,
 * and asked again right after a Checkout success redirect. Signing in attaches the
 * cloud sync (src/lib/sync.js); signing out detaches it and leaves the local
 * copy for the guest.
 */
/* who is here and what is known of them: the session (lib/session.ts, openspec: session). The exports below are views
   of it, so every caller keeps asking what it asked */
import { session as identitySession, useSession, storedSession } from './session.js'
import { ref, computed, watch } from 'vue'
import { identityBus } from './identity.js'
import { configured, getSupabase } from './supabase-env.js'
import { GRACE_MS } from './page-data.js'
/* get_my_entitlements (40-commerce.sql): what this person holds, by class, product, credit and tier, and their plan */
type Held = {
  class: 'subscribed' | 'paid' | 'authenticated' | 'guest'; products: string[]; credits: Record<string, number>; tiers: string[]
  plan: string | null; plan_key: string | null; plan_next: string | null; plan_next_key: string | null; plan_next_at: string | null
  plan_amount: number | null; expires_at: string | null
}
import { attachSync, detachSync, pushNow } from './sync.js'
import { entries } from './content-query.js'
import { reset as resetStore } from './store.js'
import { clear as clearCart } from './cart.js'
import { toast } from './toast.js'
import { us } from './content.js'
import { CLASSES, hasClass, classOf } from '../../supabase/functions/_shared/access.js'   /* the ladder, shared with the functions */
import { abilityFor, identityOf, entrySubject } from '../../supabase/functions/_shared/permissions.js'   /* the rules, shared with the functions */
import { rules as siteRules } from '#site/permissions'   /* and the site's own, run after the kit's */

export { CLASSES, hasClass, entrySubject }

/* sign-in methods: email + password is always on; the others are opt-in by env
   (they need an OAuth client / deliverable email respectively) */
const on = (v: any) => /^(1|true|yes|on)$/i.test(String(v || ''))
export const AUTH_GOOGLE = on(import.meta.env.VITE_AUTH_GOOGLE)
export const AUTH_MAGIC = on(import.meta.env.VITE_AUTH_MAGIC_LINK)

/* The verified outcome of a provider checkout return, read once before the URL is cleaned. */
export const checkoutResult = ref<any>(null)
export const checkoutMode = ref<any>(null)

export const session = ref<any>(null)
export const user = computed(() => (session.value ? session.value.user : null))
export const isSignedIn = computed(() => !!user.value)

/* the signed-in reader's role, read from their own profile row (which only
   they can read); the server re-checks it on every admin call, so this only
   decides what to show */
const S = useSession()
const has = (r: string) => S.roles.value.includes(r)
export const isAdmin = computed(() => has('admin'))
/* …or anybody who runs any part of the site at all */
export const isStaff = computed(() => S.roles.value.length > 0)
/* THE ROLES THIS PERSON HOLDS, and what each of them reaches. A person holds a SET — a coach who
   also writes articles holds both and is not thereby an administrator — and nothing outside this
   file compares a role's name: the four below are what a component asks, in the same words the
   database and the Edge Functions use, so the three can never drift apart about what a role means.
   The server re-checks every one of them; these only decide what to show. */
export const roles = S.roles
/* 'coach' is the old word for 'provider': a row written before the rename may still hold it, and the database's
   is_provider() accepts both the same way. It goes when the backfill has run everywhere, by a change of its own. */
export const isProvider = computed(() => has('provider') || has('coach') || has('admin'))
export const mayEditContent = computed(() => has('editor') || has('admin'))
export const maySeeFigures = computed(() => has('analyst') || has('admin'))
export const isSupport = computed(() => has('support') || has('admin'))
/* the address is proven (profiles.email_verified_at): the results wait for it.
   Supabase gives a session at sign-up; the proof is our own magic link, and
   mark_email_verified() sets the flag only for a token that came from one */
export const emailVerified = S.emailVerified
/* the role and the flag have been read for the current session — fetched, or saved and young enough to use (the
   lockdown waits for this before deciding anyone is not an admin) */
export const roleKnown = computed(() => !!S.userId.value && S.status.value === 'authenticated')
/*
 * THE FACE THIS PERSON WEARS, for the chrome that is on every page.
 *
 * It rides along with the role because that read already happens once per session against the
 * same row — so the header costs nothing extra to show somebody their own face. Without it the
 * header drew the first letter of their email, which is the one place a person sees themselves on
 * every page: they could design a face, save it, and still be a letter everywhere. A page that
 * needs the whole profile still asks for it (loadMe in account.js); this is only what is worn.
 */
/* writable: a screen that has just saved the person's face sets it here, and the session keeps it, with no read */
export const myFace = computed<any>({ get: () => S.face.value, set: (v) => identitySession.set('face', v) })
/* who is here is known: the session read and, for a signed-in reader, the role and the entitlements
   answered (or refused), or saved and young enough to use — the header shows nothing that depends on the person until
   this is true, so the buttons arrive together instead of popping in one database answer at a time */
const started = ref(false)
export const authSettled = computed(() => !configured || (started.value && S.status.value !== 'loading'))
/* WHO IS HERE, SHOWN WITHIN THE GRACE WINDOW. What depends on the person (the header's links and buttons, the first draw
   of a page, a member's view of a written page) waits for authSettled at most GRACE_MS after the session starts, as a
   page waits for a reader's own data (lib/page-data.ts); then it is drawn with what is known (the stored session, any
   saved answers), and what the reads change follows. Uncapped, a reader whose account reads were slow (the first visit
   after signing in, or a reload that cut them off before they were saved) had a page with no header for as long as the
   backend took. */
const graceOver = ref(false)
export const authShown = computed(() => authSettled.value || graceOver.value)
/* the same, to wait on: resolves once the person and their reads are known. `await authSettled` awaits a ref, which
   returns at once, so a reader asked as a guest whoever they were */
export const whenSettled = (): Promise<void> => authSettled.value ? Promise.resolve() : new Promise((done) => { const stop = watch(authSettled, (v) => { if (v) { stop(); done() } }) })
/*
 * WHO IS HERE, SAID ONCE, TO WHOEVER HOLDS SOMETHING OF THEIRS.
 *
 * Every module that keeps a person's data needs telling twice: somebody left, so discard it;
 * somebody arrived, so load it. There was only the first half (beforeSignOut), and signing out
 * ALSO reloads the page, so the missing half was invisible — a member who signed in on the
 * community page was told they were not in a space yet until they navigated, because nothing ever
 * told the spaces module that anybody had arrived.
 *
 * The rule itself is in lib/identity.js, pure and pinned by build/identity.test.mjs. This is the
 * one place in the app that drives it, and it drives it from settle() because settle() is where
 * the reads for a person begin and end. A watcher on isSignedIn would be wrong: that is true the
 * instant the session object exists, which is before the role and the entitlements have answered.
 *
 * Each hook is called detached and its failure swallowed: one module's trouble must not stop the
 * next being told, and none of them may fail a sign-in.
 */
const bus = identityBus()
export const onIdentity = (fn: any) => bus.on(fn)
const detached = (fn: any, id: any) => Promise.resolve().then(() => fn(id)).catch(() => { /* not another module's problem */ })

/* starts the session for a person (or settles a guest); true when it is a different person from the last. The modules
   are told once their identity is known — fetched, or saved and young enough to use */
function settle(s: any) {
  const id = s ? s.user.id : null
  if (!bus.begin(id)) { if (s) identitySession.begin(s.user); return false }
  identitySession.begin(s ? s.user : null).then(() => whenKnown(id)).then(() => {
    /* a late answer for somebody who has already gone announces nobody: the bus drops it */
    bus.settle(id, detached)
    if (id) markVerified()
  })
  return true
}
const whenKnown = (id: string | null) => new Promise<void>((done) => {
  const ready = () => S.userId.value !== id || S.status.value !== 'loading'
  if (ready()) return done()
  const stop = watch([S.userId, S.status], () => { if (ready()) { stop(); done() } })
})

/* asks again now, whatever the age of the saved answer: a role given, a profile changed */
async function refreshRole() { await identitySession.refresh('profile'); await identitySession.refresh('face') }
/* a session that came from the confirmation link (or a provider) proves the
   address; the server reads the proof off the token itself */
async function markVerified() {
  if (!configured || !session.value || emailVerified.value) return
  try {
    const { data } = await (await getSupabase()).rpc('mark_email_verified')
    if (data === true) await identitySession.refresh('profile')
  } catch (e) { /* offline */ }
}

/* hasClass — monotonic: a subscriber also clears every lower bar — is the shared rule's, re-exported above */

/* ---- entitlements: the session's (saved, refreshed behind the page; lib/session.ts) ---- */
export const entitlements = computed<(Held & { at?: number }) | null>(() => S.entitlements.value || null)
/* asks again now: after a purchase or a booking, when what is held has just changed */
export async function refreshEntitlements() {
  if (!configured || !session.value) return
  await identitySession.refresh('entitlements')
}

/* the rung the user stands on; a signed-in user with no grants is 'authenticated' */
export const userClass = computed(() => classOf(entitlements.value, !!user.value))
export const canAccess = (required: string) => hasClass(userClass.value, required || 'guest')

/*
 * WHAT THIS PERSON MAY DO, as one ability rather than four vocabularies.
 *
 * The identity is what this module has already settled — the session, the role, the grants the
 * database returned — and the rules are the kit's (supabase/functions/_shared/permissions.ts, the
 * same file the Edge Functions ask) followed by whatever the site registered as `permissions`. The
 * direction is one way and has to stay that way: the database says what is true, this module settles
 * it into an identity, the identity builds the ability, and everything else asks the ability. A ref
 * here is never computed back out of it.
 *
 * It is a convenience for the browser and not enforcement; the policies enforce, as they always did.
 */
export const identity = computed(() => identityOf({
  signedIn: !!user.value,
  verified: emailVerified.value,
  entitlements: entitlements.value,
  role: isAdmin.value ? 'admin' : isSupport.value ? 'support' : 'user',
  roles: roles.value,
}))
export const ability = computed(() => abilityFor(identity.value, siteRules))
/* the one question the rest of the app asks: `can('read', entrySubject(entry))` */
export const can = (action: string, subject: any) => ability.value.can(action, subject)
export const cannot = (action: string, subject: any) => ability.value.cannot(action, subject)
/* the membership tiers the account holds (the Stripe price's `tier`, kept by the
   webhook); a subscriber with no tier on the price holds none, and still counts as
   subscribed for the class ladder */
export const memberTiers = computed(() => (entitlements.value && Array.isArray(entitlements.value.tiers) ? entitlements.value.tiers : []))
export const hasTier = (slug: any) => memberTiers.value.includes(slug)
export const hasProduct = (key: any) =>
  !!(entitlements.value && Array.isArray(entitlements.value.products) && entitlements.value.products.includes(key))
/* the plan a subscriber is on: the live subscription's sku, or '' */
export const plan = computed(() => (entitlements.value && entitlements.value.plan) || '')
/* …and its identity: the offer's key, which a renamed sku never changes */
export const planKey = computed(() => (entitlements.value && entitlements.value.plan_key) || '')
/* a step down waiting for the period end: the plan it goes to, and when */
export const planNext = computed(() => (entitlements.value && entitlements.value.plan_next) || '')
export const planNextKey = computed(() => (entitlements.value && entitlements.value.plan_next_key) || '')
export const planNextAt = computed(() => (entitlements.value && entitlements.value.plan_next_at) || '')
/* paid sessions bought and not yet booked: { 'session:<sku>': n } */
export const credits = computed(() => (entitlements.value && entitlements.value.credits) || {})
/* credits are kept by the offer's key; asked for by sku, as the sessions name it */
const keyOf = (sku: any) => { const p = entries('products').find((x: any) => x.sku === sku); return p && p.key ? p.key : sku }
export const creditsFor = (sku: any) => Number(credits.value['session:' + keyOf(sku)] || 0)

const redirectTo = (target = '') => {
  const fallback = import.meta.env.VITE_APP_URL || window.location.origin
  if (!target) return fallback
  const url = new URL(target, window.location.origin)
  return url.origin === window.location.origin ? url.href : fallback
}
/* the address as the page opened: supabase-js reads a link's tokens out of the hash as it
   initialises (before any listener is on) and clears them, so what the link was for is noted
   here first — a password reset's landing says type=recovery */
const BOOT_HASH = typeof window !== 'undefined' ? window.location.hash || '' : ''

let initStarted = false
/* read the persisted session (no network wait for first paint), attach sync +
   entitlements if signed in, and follow every later change */
export async function initAuth() {
  if (initStarted) return
  if (!configured) return   /* authSettled is true by itself: there is nobody to know */
  initStarted = true
  /* A RETURNING MEMBER IS KNOWN AT ONCE: the session Supabase stored names them, and their saved identity, young enough,
     settles the session before Supabase has loaded or refreshed an expired token (lib/session.ts). getSession() below
     replaces it with the session as Supabase confirms it, or with nobody. */
  const stored = typeof localStorage !== 'undefined' ? storedSession(localStorage) : null
  if (stored) { session.value = stored; settle(stored) }
  started.value = true
  setTimeout(() => { graceOver.value = true }, GRACE_MS)

  /* A checkout return is only a request to verify the payment, never proof by itself. */
  const params = new URLSearchParams(window.location.search)
  const fromCheckout = params.get('checkout') === 'success'
  const checkoutSession = fromCheckout ? params.get('session') : null
  if (params.has('checkout')) {
    checkoutResult.value = fromCheckout ? 'pending' : 'cancel'
    checkoutMode.value = null
    const W = (us('store').page || {}).head || {}
    if (!fromCheckout) toast({ kind: 'note', title: W['cancel-heading'], body: W['cancel-subtitle'], dismiss: W.dismiss || '' })
    params.delete('checkout'); params.delete('session')
    const q = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash)
  }

  const { data } = await (await getSupabase()).auth.getSession()
  session.value = data.session
  if (!data.session) settle(null)   /* a guest: nothing more to read */
  /* back from the reset email with a session: the new-password form, not the page */
  if (data.session && /[#&]type=recovery(&|$)/.test(BOOT_HASH)) recovery.value = true
  if (data.session) {
    attachSync(data.session)
    if (fromCheckout) await (await getSupabase()).auth.refreshSession().catch(() => {})
    let bought = null
    if (fromCheckout) {
      try {
        const { data: result, error } = await (await getSupabase()).functions.invoke('confirm-checkout', {
          body: { session: checkoutSession || 'mock' },
        })
        if (error) {
          console.error('checkout confirmation could not be verified', error.status || 'request failed')
          bought = { outcome: 'error' }
        } else if (result?.ok === true) {
          bought = { outcome: 'success', mode: result.mode }
        } else if (result?.pending === true) {
          bought = { outcome: 'pending' }
        } else {
          console.error('checkout confirmation returned an unrecognized result')
          bought = { outcome: 'error' }
        }
      } catch (error) {
        console.error('checkout confirmation could not be verified', error instanceof Error ? error.name : 'unknown error')
        bought = { outcome: 'error' }
      }
    }
    settle(data.session)
    if (fromCheckout) {
      const W = (us('store').page || {}).head || {}
      checkoutResult.value = bought?.outcome || 'error'
      checkoutMode.value = bought?.mode || null
      if (bought?.outcome === 'success') {
        clearCart()
        const purchase = bought.mode === 'payment'
        toast({ kind: 'ok', title: W['success-heading'], body: purchase ? (W['success-subtitle-purchase'] || W['success-subtitle']) : W['success-subtitle'], dismiss: W.dismiss || '' })
      } else {
        const pending = bought?.outcome === 'pending'
        toast({
          kind: 'note',
          title: pending ? W['checkout-pending-heading'] : W['checkout-unverified-heading'],
          body: pending ? W['checkout-pending-subtitle'] : W['checkout-unverified-subtitle'],
          dismiss: W.dismiss || '',
        })
      }
    }
  } else if (fromCheckout) {
    const W = (us('store').page || {}).head || {}
    let bought
    try {
      const { data: result, error } = await (await getSupabase()).functions.invoke('confirm-checkout', {
        body: { session: checkoutSession || 'mock' },
      })
      if (error) {
        console.error('guest checkout confirmation could not be verified', error.status || 'request failed')
        bought = { outcome: 'error' }
      } else if (result?.ok === true) {
        bought = { outcome: 'success', mode: result.mode }
      } else if (result?.pending === true) {
        bought = { outcome: 'pending' }
      } else {
        console.error('guest checkout confirmation returned an unrecognized result')
        bought = { outcome: 'error' }
      }
    } catch (error) {
      console.error('guest checkout confirmation could not be verified', error instanceof Error ? error.name : 'unknown error')
      bought = { outcome: 'error' }
    }
    checkoutResult.value = bought.outcome
    checkoutMode.value = bought.mode || null
    if (bought.outcome === 'success') {
      clearCart()
      toast({ kind: 'ok', title: W['success-heading'], body: W['success-subtitle-guest'] || W['success-subtitle'], dismiss: W.dismiss || '' })
    } else {
      const pending = bought.outcome === 'pending'
      toast({
        kind: 'note',
        title: pending ? W['checkout-pending-heading'] : W['checkout-unverified-heading'],
        body: pending ? W['checkout-pending-subtitle'] : W['checkout-unverified-subtitle'],
        dismiss: W.dismiss || '',
      })
    }
  }
  /* the work is deferred a tick: supabase-js holds its auth lock while it calls this,
     and a call that needs the lock from inside (any request, which asks for the
     session) can deadlock — the documented pattern is to leave the callback first */
  ;(await getSupabase()).auth.onAuthStateChange((event: string, s: any) => {
    session.value = s
    /* back from the password-reset email: the link signed them in for the one purpose of
       choosing a new password, and the modal opens on that form (AuthModal watches this) */
    if (event === 'PASSWORD_RECOVERY') recovery.value = true
    setTimeout(() => {
      /* the same person again (a refreshed token, another tab) keeps what is known; the session refetches what has gone
         stale on its own, and when the tab comes back into view */
      if (s) { attachSync(s); settle(s) }
      else { detachSync(); identitySession.end().finally(() => settle(null)) }
    }, 0)
  })
}

const must = ({ error }: any) => { if (error) throw error }

export async function signInWithPassword(email: any, password: any) {
  must(await (await getSupabase()).auth.signInWithPassword({ email, password }))
}
/* Resolves to what Supabase said about the new account:
   'confirm'  — made and signed in (Supabase confirms the address at sign-up),
                and the app's own confirmation — a magic link — is on its way;
                the results wait for it
   'exists'   — this email already has an account (Supabase answers a sign-up
                for a known email with a user that has no identities, rather
                than saying so outright) */
export async function signUpWithPassword(email: any, password: any, returnTo = '') {
  const { data, error } = await (await getSupabase()).auth.signUp({ email, password, options: { emailRedirectTo: redirectTo(returnTo) } })
  if (error) throw error
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return 'exists'
  await sendConfirmation(email, returnTo).catch(() => { /* the gate offers it again */ })
  return 'confirm'
}
/* the confirmation: a magic link to the address; following it proves it */
export async function sendConfirmation(email: any, returnTo = '') {
  must(await (await getSupabase()).auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo(returnTo) } }))
}
export const resendConfirmation = sendConfirmation
export async function signInWithMagicLink(email: any, returnTo = '') {
  must(await (await getSupabase()).auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(returnTo) } }))
}
/* a forgotten password: the reset email (the "recovery" design under admin → Emails) carries a
   link back to the site; following it raises `recovery`, and the new password is set with the
   session it made */
export const recovery = ref(false)
export async function requestPasswordReset(email: any) {
  must(await (await getSupabase()).auth.resetPasswordForEmail(email, { redirectTo: redirectTo() }))
}
export async function setPassword(password: any) {
  must(await (await getSupabase()).auth.updateUser({ password }))
  recovery.value = false
}
export async function signInWithGoogle(returnTo = '') {
  must(await (await getSupabase()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo(returnTo) } }))
}
/* Signing out leaves the device as a fresh guest: push whatever is unsaved,
   end the session (which detaches the sync), throw the local document away —
   keeping device preferences — and reload so every module re-hydrates clean.
   Only an explicit sign-out does this; a session that merely expires is left
   alone so nothing vanishes unexpectedly. */
/* things that must drain before the local document is thrown away — the answers
   outbox registers here, so auth never has to import the engine */
export const beforeSignOut: ((() => Promise<void>) | (() => void))[] = []
export async function signOut() {
  await Promise.all(beforeSignOut.map((fn) => Promise.resolve().then(fn).catch(() => {})))
  await pushNow().catch(() => { /* offline — the last debounced push already ran */ })
  await (await getSupabase()).auth.signOut()
  detachSync()
  /* nothing of them stays saved (lib/session.ts) */
  await identitySession.end()
  await resetStore()
  try { sessionStorage.removeItem('dl.sid') } catch (e) { /* private mode */ }
  window.location.reload()
}
