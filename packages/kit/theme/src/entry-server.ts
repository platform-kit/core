/* THE SERVER ENTRY (openspec: static-rendering): the same App the browser runs, rendered to HTML for one address.
   The build calls render() for every public route and writes the result into the shell (build/prerender.mts); the
   browser then takes that HTML over (app.ts, createSSRApp) instead of drawing the page again. Nothing a script does
   after mount can reach the file: onMounted, observers and timers never run here. */
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
import { setServerPath, route } from 'platformkit/lib/router.js'
import { takeServerHead } from 'platformkit/lib/seo.js'
import { look } from 'platformkit/lib/look.js'
import { siteFooterOff } from 'platformkit/lib/chrome.js'
import { loadPageCode } from './lib/page-code.js'
import { buildVariant, builtTests } from 'platformkit/lib/experiments.js'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { makeQueryClient, pageData } from 'platformkit/lib/page-data.js'
import { useClient, allCollections } from 'platformkit/lib/content-query.js'
export { dataFileOf, builtAnswers as answers, builtAnswerOf as answerOf } from 'platformkit/lib/content-query.js'
import { avatarsReady } from 'platformkit/lib/avatar.js'

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/* the head a page set while it rendered, as the tags setHead writes in the browser (src/lib/seo.ts) */
function headTags(h: any) {
  if (!h) return { title: '', tags: '' }
  const t: string[] = []
  const meta = (attr: string, key: string, v: unknown) => { if (v) t.push(`<meta ${attr}="${key}" content="${esc(v)}">`) }
  meta('name', 'description', h.description)
  if (h.url) t.push(`<link rel="canonical" href="${esc(h.url)}">`)
  meta('property', 'og:site_name', h.siteName)
  meta('property', 'og:title', h.title)
  meta('property', 'og:description', h.description)
  meta('property', 'og:type', h.type)
  meta('property', 'og:url', h.url)
  meta('property', 'og:image', h.image)
  meta('name', 'twitter:card', h.image ? 'summary_large_image' : 'summary')
  meta('name', 'twitter:site', h.twitter)
  meta('name', 'twitter:title', h.title)
  meta('name', 'twitter:description', h.description)
  meta('name', 'twitter:image', h.image)
  if (h.noindex) meta('name', 'robots', 'noindex, nofollow')
  return { title: h.title || '', tags: t.join('\n    ') }
}

/* opts.variants: for a page under a running A/B test, which variant to render, by experiment (the first when none is
   named); tests: each running test the render dealt, so the build renders its other variants beside it */
export async function render(url: string, opts: { onError?: (e: unknown, where: string) => void; variants?: Record<string, string> } = {}) {
  for (const k of Object.keys(buildVariant)) delete buildVariant[k]
  Object.assign(buildVariant, opts.variants || {})
  builtTests.length = 0
  setServerPath(url)
  takeServerHead()   /* nothing left over from the page before */
  /* a page's hold on the shared chrome is released when it unmounts, which never happens here: each render starts clean */
  siteFooterOff.value = false
  /* the page's code first, as the browser fetches it before taking the page over (lib/page-code.ts) */
  await loadPageCode(route.value)
  /* the faces are drawn into the file, not left as initials (lib/avatar.ts) */
  await avatarsReady()
  const app = createSSRApp(App)
  /* the page's data: each query a page starts is awaited, and what it answered goes into the page file (lib/page-data.ts) */
  const queryClient = makeQueryClient()
  app.use(VueQueryPlugin, { queryClient })
  /* the content's queries answer from every collection, held here, into this render's client (lib/content-query.ts) */
  useClient(queryClient)
  await allCollections()
  /* a component that fails on the server is reported, never rendered half-way into a file: the caller decides */
  const errors: unknown[] = []
  app.config.errorHandler = (e, _i, info) => { errors.push(e); if (opts.onError) opts.onError(e, info) }
  const ctx: { teleports?: Record<string, string>; modules?: Set<string> } = {}
  const html = await renderToString(app, ctx)
  const head = headTags(takeServerHead())
  if (errors.length) throw Object.assign(new Error(`server render of ${url} failed: ${(errors[0] as any)?.message || errors[0]}`), { errors })
  /* path: where the page sent itself (an old address, an unknown one goes home); the build writes the shell there */
  /* teleports: what a <Teleport to="body"> drew, written as the first child of <body>. Without it the browser looks for
     the teleport's markers from body.firstChild, finds #app instead, and replaces the page with the teleport. A teleport into an
     element of the page itself (#id, .class) is drawn by the browser once that element exists. */
  const teleports = (ctx.teleports && ctx.teleports.body) || ''
  return { html, title: head.title, head: head.tags, look: look.value, path: route.value, teleports, tests: builtTests.map((t) => ({ ...t })), data: pageData(queryClient),
    /* every component the page drew (@vitejs/plugin-vue records each in ctx.modules): its styles are linked in the head (build/prerender-app.mts, stylesOf) */
    modules: [...(ctx.modules || [])] }
}
