/* the app itself, imported by main.js once the content is in place: the css, the look, the session, the mount */
import { createApp, createSSRApp, watch, nextTick } from 'vue'
import App from './App.vue'
import { initAuth, authShown } from 'platformkit/lib/auth.js'
import { initLockdown } from 'platformkit/lib/lockdown.js'
import { initBuildCheck } from 'platformkit/lib/build-check.js'
import { registerServiceWorker } from 'platformkit/lib/sw-register.js'
import { initAuthNotices } from 'platformkit/lib/auth-notices.js'
import { init as initAnalytics } from 'platformkit/lib/analytics.js'
import { startBugCapture } from './lib/posthog-capture.js'
import './tailwind.css'
import './tokens.css'   /* the design's tokens, shared with the embeds */
import './atlas.css'
import './looks/design.css'
import '#site/looks'   /* every palette the site declares */
import { look, applyLook } from 'platformkit/lib/look.js'
import { route } from 'platformkit/lib/router.js'
import { loadPageCode } from './lib/page-code.js'
import { startPrefetch } from './lib/prefetch.js'
import { hydrating } from 'platformkit/lib/hydration.js'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { makeQueryClient, startFromPage, setPageClient } from 'platformkit/lib/page-data.js'
import { useClient, loadPageData } from 'platformkit/lib/content-query.js'
import { avatarsReady } from 'platformkit/lib/avatar.js'

/* the site's look (content/site.md, or ?look= for this visit) goes on the root
   before the app mounts, so the first paint is already in it */
applyLook(look.value)

/* A PAGE RENDERED FOR THIS ADDRESS (build/prerender.mts, entry-server.ts) is taken over as it stands: the app hydrates the
   HTML the server wrote instead of drawing the page again (openspec: static-rendering). Any other address was served the
   plain shell, which holds no page, and the app mounts into it fresh. */
let hydrate = false
try {
  const pre = document.documentElement.dataset.prerendered
  const here = location.pathname.replace(/\/+$/, '') || '/'
  const root = document.getElementById('app')
  if (pre && pre === here && root && root.firstElementChild) {
    hydrate = true
  } else if (root) root.innerHTML = ''
} catch (e) { /* no document */ }

const app = hydrate ? createSSRApp(App) : createApp(App)
/* the page's data (lib/page-data.ts): the client starts from what the page file carries, so taking it over fetches nothing */
const queryClient = makeQueryClient()
startFromPage(queryClient)
useClient(queryClient)
/* and a page's preload may start a reader's queries in it before the click (lib/page-data.ts, prefetchReader) */
setPageClient(queryClient)
app.use(VueQueryPlugin, { queryClient })

function start() {
  startBugCapture()
  /* restore any signed-in session and follow later changes; not awaited, so
     first paint never waits on the network (it degrades to the guest app) */
  initAuth()
  /* LOCKDOWN_MODE=1: everyone but the admins is signed out and told the app is closed */
  initLockdown()
  /* what an email link left in the address — an expired one, or a confirmation — is said in a toast */
  initAuthNotices()
  /* the event batcher + unload flush (and PostHog, only if a key is configured) */
  initAnalytics()
  /* the pages its links open, fetched ahead of the press (lib/prefetch.ts) */
  startPrefetch()
  /* a page open since an earlier build is offered a reload, on focus and on navigation (lib/build-check.ts) */
  initBuildCheck(() => route.value)
  /* the worker that keeps the app's files, activated at a navigation once a deploy is in (lib/sw-register.ts) */
  registerServiceWorker()
}
/* A PAGE TAKEN OVER starts the session only once it is: the server drew the guest's page, and hydration keeps whatever
   the server wrote (a class, an attribute) without comparing it again, so a session that had settled first would leave
   the guest's state on screen for good. Settling after the mount changes the page like any later change. A fresh page
   starts it first, as before. */
if (!hydrate) start()

/* PrimeVue powers the dev-only content admin (/admin). Loaded behind the DEV
   guard and via dynamic import, so none of it reaches a production build. Its
   primary palette is tuned to the app's teal accent, and dark mode follows the
   site's data-theme. */
if (import.meta.env.DEV) {
  const [{ default: PrimeVue }, { definePreset }, { default: Aura }] = await Promise.all([
    import('primevue/config'),
    import('@primevue/themes'),
    import('@primevue/themes/aura'),
  ])
  const preset = definePreset(Aura, {
    semantic: {
      primary: {
        50: '#effcf7', 100: '#d6f7ea', 200: '#aeeed6', 300: '#78e0bd', 400: '#42cca1',
        500: '#1cb287', 600: '#0f926e', 700: '#0d7457', 800: '#0e5c47', 900: '#0d4b3b', 950: '#052e25',
      },
    },
  })
  app.use(PrimeVue, { theme: { preset, options: { darkModeSelector: '[data-theme="dark"]', cssLayer: false } } })
}

/* A PAGE TAKEN OVER is taken over whole, in one pass. A page whose code is its own chunk would otherwise be hydrated
   when that code arrived, after the rest of the app: the app's own overlays, teleported to <body>, would take over first
   and claim the page's teleported markup as theirs, and the session would have settled before the page was drawn. So
   the chunk is fetched first and the mount follows. Never awaited at the top of this module: the chunk imports what this
   module is still evaluating, and would wait for it for ever.
   While it takes the page over, the app draws the server's version of anything dealt per visitor (an A/B variant) and the
   guest's page; the visitor's own and the session follow as ordinary changes (lib/hydration.ts). */
if (hydrate) {
  /* a page baked with drawn faces takes the drawing first, so the take-over finds the same faces (lib/avatar.ts) */
  const faces = document.querySelector('#app img[src^="data:image/svg+xml"]') ? avatarsReady() : null
  Promise.all([loadPageCode(route.value), faces]).then(() => {
    hydrating.value = true
    app.mount('#app')
    return nextTick()
  }).then(() => { hydrating.value = false; start() })
} else {
  /* A PAGE DRAWN HERE (no written page: the dev server, an address made after the build, a member's own page) is drawn
     once, whole. Mounted at once, the header drew over an empty page, the session's buttons and face settled into it, and
     the page arrived a moment later: three versions of one page. So the first page's data and code (its sections, its
     styles) and the session are waited for, the screen stays as the browser left it meanwhile, and then the app draws
     the page as it stays. The session's wait is the grace window (auth.ts authShown): slower reads fill in after. */
  const settled = new Promise<void>((done) => {
    if (authShown.value) return done()
    const stop = watch(authShown, (v) => { if (v) { stop(); done() } })
  })
  Promise.all([loadPageData(route.value).catch(() => {}), loadPageCode(route.value).catch(() => {}), avatarsReady(), settled])
    .catch(() => {}).then(() => app.mount('#app'))   /* the page is drawn when it resolves (App.vue, <Suspense>) */
}

/* a baked page is the guest's; a browser with a session kept it hidden (build/prerender-app.mts, memberGuard) until
   the app knows who is here and has drawn their page, or the grace window has passed (auth.ts authShown) */
watch(authShown, (v) => { if (v) nextTick(() => document.getElementById('pk-member-hide')?.remove()) }, { immediate: true })
