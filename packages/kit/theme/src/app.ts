/* the app itself, imported by main.js once the content is in place: the css, the look, the session, the mount */
import { createApp, createSSRApp, watch, nextTick } from 'vue'
import App from './App.vue'
import { initAuth, authSettled } from 'platformkit/lib/auth.js'
import { initLockdown } from 'platformkit/lib/lockdown.js'
import { initAuthNotices } from 'platformkit/lib/auth-notices.js'
import { init as initAnalytics } from 'platformkit/lib/analytics.js'
import './tailwind.css'
import './tokens.css'   /* the design's tokens, shared with the embeds */
import './atlas.css'
import './looks/design.css'
import '#site/looks'   /* every palette the site declares */
import { look, applyLook } from 'platformkit/lib/look.js'
import { route } from 'platformkit/lib/router.js'
import { loadPageCode } from './lib/page-code.js'
import { hydrating } from 'platformkit/lib/hydration.js'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { makeQueryClient, startFromPage } from 'platformkit/lib/page-data.js'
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
    /* the page is already on screen: taking it over must not fade it in a second time (atlas.css, App.vue) */
    document.documentElement.classList.add('pk-baked')
  } else if (root) root.innerHTML = ''
} catch (e) { /* no document */ }

const app = hydrate ? createSSRApp(App) : createApp(App)
/* the page's data (lib/page-data.ts): the client starts from what the page file carries, so taking it over fetches nothing */
const queryClient = makeQueryClient()
startFromPage(queryClient)
app.use(VueQueryPlugin, { queryClient })

function start() {
  /* restore any signed-in session and follow later changes; not awaited, so
     first paint never waits on the network (it degrades to the guest app) */
  initAuth()
  /* LOCKDOWN_MODE=1: everyone but the admins is signed out and told the app is closed */
  initLockdown()
  /* what an email link left in the address — an expired one, or a confirmation — is said in a toast */
  initAuthNotices()
  /* the event batcher + unload flush (and PostHog, only if a key is configured) */
  initAnalytics()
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
} else app.mount('#app')

/* a baked page is the guest's; a browser with a session kept it hidden (build/prerender-app.mts, memberGuard) until
   the app knows who is here and has drawn their page */
watch(authSettled, (v) => { if (v) nextTick(() => document.getElementById('pk-member-hide')?.remove()) }, { immediate: true })
