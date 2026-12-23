#!/usr/bin/env node
/*
 * Static route generation (openspec: static-rendering). After `vite build`, every public route is rendered on the
 * server — the theme's entry-server, the same App the browser runs — and written into the shell as
 * dist/<route>/index.html: a crawler, a share preview or a reader with a slow connection gets the page's real markup,
 * title and meta tags, and the browser takes that markup over (hydration) instead of drawing the page again. Also
 * writes sitemap.xml and points robots.txt at it when the site knows its public address (content/site.md).
 *
 * Then the app's own pages (build/prerender-app.mjs): every address the app links to that the content list does not
 * name — the community, the courses, checkout, the account — rendered the same way, as an anonymous visitor gets them.
 *
 * The share cards are the one browser step (build/share-images.mjs): photographed first, so every page's og:image
 * exists, and completed after. Without a browser the pages are still written and the pictures wait;
 * PRERENDER=0 skips the whole step, PRERENDER=strict makes a missing browser or a failed page fail the build.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { preview } from 'vite'
import { publicRoutes } from './routes.mjs'
import { renderShareImages, completeShareImages } from './share-images.mjs'
import { site as SITE, forms as FORMS, products as PRODUCTS } from './content-node.mjs'
import { FORMS_ON } from './routes.mjs'
import { addressOf, appSeeds, keepAddress, ensureEveryAddress, pageFile, linksIn, stylesOf } from './prerender-app.mjs'
import { loadSite } from './site.mjs'
import { pageAddress } from '../src/lib/address.js'
import { isMain } from './is-main.mjs'
import { collector, snapshotDir } from './heatmap-snapshots.mjs'

const DIST = path.resolve(process.env.PRERENDER_DIST || 'dist')   /* the hydration test writes elsewhere (build/hydration.test.mts) */
const S = Array.isArray(SITE) ? SITE[0] : SITE
const BASE = String((S && S.url) || process.env.SITE_URL || '').replace(/\/+$/, '')
const strict = process.env.PRERENDER === 'strict'
const log = (m: string) => console.log('[prerender] ' + m)

async function writeSitemap(routes: string[]) {
  if (!BASE) { log('no public address in content/site.md — sitemap skipped'); return }
  const today = new Date().toISOString().slice(0, 10)
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    /* each page at its slash address, the one its file answers at on every host (lib/address.ts) */
    ...routes.map((r: string) => `  <url><loc>${BASE}${pageAddress(r)}</loc><lastmod>${today}</lastmod></url>`), '</urlset>', ''].join('\n')
  await fs.writeFile(path.join(DIST, 'sitemap.xml'), xml)
  const robots = path.join(DIST, 'robots.txt')
  let txt = ''
  try { txt = await fs.readFile(robots, 'utf8') } catch { txt = 'User-agent: *\nAllow: /\n' }
  if (!/^Sitemap:/m.test(txt)) await fs.writeFile(robots, txt.replace(/\n+$/, '') + `\n\nSitemap: ${BASE}/sitemap.xml\n`)
  log('sitemap.xml with ' + routes.length + ' urls')
}

/* every published form's document and its model beside its page — dist/form/<slug>/form.md, the forms.md document
   as written, and form.json, the model the runner reads — for anyone who wants the form as a file */
async function writeForms() {
  if (!FORMS_ON) return
  let n = 0
  for (const f of FORMS || []) {
    if (f.published === false) continue
    const dir = path.join(DIST, 'form', f.slug)
    await fs.mkdir(dir, { recursive: true })
    try { await fs.copyFile(path.resolve('content/forms', f.slug + '.md'), path.join(dir, 'form.md')) } catch { /* the document is the collection's */ }
    await fs.writeFile(path.join(dir, 'form.json'), JSON.stringify({ slug: f.slug, title: f.title, model: f.model }))
    n++
  }
  if (n) log(n + ' form(s) written beside their pages')
}

/* THE SERVER RENDERER (openspec: static-rendering): the theme's entry-server, loaded through the site's own vite config
   so its content, aliases and plugins are the build's. A production server: DEV is false, so no editing affordance of
   the local CMS reaches a file. The kit is never external here, since its pages are .vue and .ts. */
/* two renders' page data as one: each query once (lib/page-data.ts) */
function mergeData(a?: string, b?: string) {
  if (!a || !b) return a || b || ''
  const x = JSON.parse(a), y = JSON.parse(b), seen = new Set(x.queries.map((q: any) => q.queryHash))
  for (const q of y.queries) if (!seen.has(q.queryHash)) x.queries.push(q)
  return JSON.stringify(x).replace(/</g, '\\u003c')
}

async function serverRenderer() {
  process.env.NODE_ENV = 'production'
  const { createServer } = await import('vite')
  const vite = await createServer({
    mode: 'production', root: process.cwd(), appType: 'custom', logLevel: 'error',
    /* its own dependency cache: the dev server's (node_modules/.vite) is optimised for development, and a build run beside
       it would rewrite it under the running server, whose pages then answer 504 Outdated Optimize Dep */
    cacheDir: path.join(process.cwd(), 'node_modules', '.vite-prerender'),
    server: { middlewareMode: true, hmr: false, ws: false }, ssr: { noExternal: ['platformkit'] },
  })
  const mod: any = await vite.ssrLoadModule('platformkit/theme/entry-server.ts')
  return { dataFileOf: mod.dataFileOf as (route: string) => string, answers: mod.answers as () => Promise<Record<string, unknown>>, render: mod.render as (url: string, opts?: { variants?: Record<string, string> }) => Promise<{ html: string; title: string; head: string; look: string; path: string; teleports: string; data?: string; modules?: string[]; tests?: Array<{ id: string; shown: string; variants: Array<{ key: string; weight: number }> }> }>, close: () => vite.close() }
}

async function main() {
  try { await fs.access(path.join(DIST, 'index.html')) } catch { throw new Error('dist/index.html missing — run vite build first') }
  /* THE APP'S SHELL, kept before the home page is written over index.html: what a host's catch-all serves for an
     address that has no page of its own (build/host-config.mjs), and what every page file is built from. Taken only
     from a shell — a rerun over a baked index.html keeps the first. */
  {
    const index = await fs.readFile(path.join(DIST, 'index.html'), 'utf8')
    if (!/data-prerendered=/.test(index)) await fs.writeFile(path.join(DIST, 'shell.html'), index)
    await fs.copyFile(path.join(DIST, 'shell.html'), path.join(DIST, 'index.html'))
  }
  const routes = publicRoutes()
  /* however the run ends, every route has a page, or the build fails (prerender-app.mts, ensureEveryAddress) */
  const settle = async () => {
    const shell = await fs.readFile(path.join(DIST, 'shell.html'), 'utf8')
    const { shelled, missing } = await ensureEveryAddress(DIST, routes, shell)
    if (shelled.length) console.warn(`[prerender] ${shelled.length} route(s) had no baked page and are served as the app shell:\n  ` + shelled.join('\n  '))
    if (missing.length) { console.error(`[prerender] ${missing.length} route(s) have no page and would answer empty:\n  ` + missing.join('\n  ')); process.exit(1) }
    log(`every route has a page (${routes.length})`)
  }
  /* kept whether or not the pages are baked: a host's rules name the shell either way */
  if (process.env.PRERENDER === '0') { log('skipped (PRERENDER=0)'); await settle(); return }
  await writeSitemap(routes)
  await writeForms()
  const shell = await fs.readFile(path.join(DIST, 'shell.html'), 'utf8')

  /* THE SHARE PICTURES, the one step that needs a browser: each card is a page photographed. Without one the pages are
     still written; only the pictures wait (PRERENDER=strict makes that fail). */
  let browser: any = null, server: any = null, origin = '', gaveUp = false
  const wantPictures = process.env.SHARE_IMAGES !== '0'
  if (!wantPictures) log('share images skipped (SHARE_IMAGES=0)')
  else {
    try {
      const { chromium } = await import('playwright')
      /* PLAYWRIGHT_CHROMIUM_PATH points at a browser when the bundled one is not installed (a dev machine) */
      browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
      server = await preview({ root: process.cwd(), preview: { port: 0, host: '127.0.0.1', open: false }, logLevel: 'silent' })
      origin = server.resolvedUrls.local[0].replace(/\/$/, '')
    } catch (e: any) {
      if (strict) throw new Error('no browser for the share images: ' + (e.message || e))
      log('no browser — share images skipped, pages written without them')
      if (browser) await browser.close().catch(() => {})
      browser = null
    }
    if (browser) { const r = await renderShareImages({ browser, origin, dist: DIST }); gaveUp = r.gaveUp; if (r.failures.length && strict) { await browser.close(); await server.close(); process.exit(1) } }
  }

  /* heatmaps are part of analytics: a site that reports events keeps a copy of each page version (heatmap-snapshots.mts) */
  const siteConf: any = await loadSite()
  const copies = ((siteConf.analytics && siteConf.analytics.sources) || []).length ? collector(DIST) : null
  if (copies) await fs.rm(snapshotDir(DIST), { recursive: true, force: true })   /* this build's copies alone */
  const renderer = await serverRenderer()
  /* the files each module was built into: a page links the styles of what it draws (prerender-app.mts, stylesOf) */
  let modulesMap: Record<string, string[]> = {}
  try { modulesMap = JSON.parse(await fs.readFile(path.join(DIST, '.vite', 'ssr-manifest.json'), 'utf8')) }
  catch { throw new Error('dist/.vite/ssr-manifest.json missing — run vite build first (build.ssrManifest)') }
  const site = BASE || 'http://localhost'   /* the origin a link must have to be this site's own */
  const failures: string[] = []
  const baked: string[] = []   /* every page file written, whose pictures are completed below */
  const found = new Set<string>()
  const fileOf = (r: string) => r === '/' ? path.join(DIST, 'index.html') : path.join(DIST, r.replace(/^\//, ''), 'index.html')
  const write = async (r: string, doc: string) => { const out = fileOf(r); await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, doc); return out }
  /* a page the site ships itself (public/<address>/index.html) is kept; one an earlier run wrote is written again */
  const ownPage = async (r: string) => { try { const d = await fs.readFile(fileOf(r), 'utf8'); return !/data-prerendered=/.test(d) && d !== shell } catch { return false } }
  /* one address: rendered, written, its links kept; one the app sends elsewhere is the plain shell, so the app starts
     there and forwards (with no file the address would answer with nothing) */
  const bake = async (r: string, overwrite: boolean): Promise<'page' | 'shell' | 'kept'> => {
    const out = await renderer.render(r)
    if (out.path !== r) {
      const to = addressOf(out.path, site); if (to) found.add(to)
      if (!overwrite && await ownPage(r)) return 'kept'
      await write(r, shell); return 'shell'
    }
    for (const h of linksIn(out.html)) { const a = addressOf(h, site); if (a) found.add(a) }
    if (!overwrite && await ownPage(r)) return 'kept'
    /* a page under a running A/B test carries every variant, so the visitor's own is in place before the first paint */
    const test = out.tests && out.tests[0]
    const variants: Record<string, string> = {}
    const drawn = new Set<string>(out.modules || [])
    if (test) for (const v of test.variants) if (v.key !== test.shown) {
      const other = await renderer.render(r, { variants: { [test.id]: v.key } })
      variants[v.key] = other.html
      for (const m of other.modules || []) drawn.add(m)
      out.data = mergeData(out.data, other.data)   /* whichever variant the visitor gets, its data is in the page */
    }
    const ab = test ? { test, variants } : undefined
    const doc = pageFile(shell, r, { ...out, styles: stylesOf(modulesMap, drawn, shell) }, ab)
    baked.push(await write(r, doc))
    if (copies) await copies.add(r, doc, out, ab)
    /* what the page shows, beside it: the app fetches it before it draws this page after another (lib/content-query.ts) */
    if (out.data) { const d = path.join(DIST, renderer.dataFileOf(r)); await fs.mkdir(path.dirname(d), { recursive: true }); await fs.writeFile(d, out.data.replace(/\\u003c/g, "<")) }
    return 'page'
  }
  /* the pages that took long, named: a page waits on the backend only for what it asks it (lib/page-data.ts, SERVER_WAIT) */
  const slow: Array<[string, number]> = []
  const timed = async (r: string, overwrite: boolean) => { const at = Date.now(); try { return await bake(r, overwrite) } finally { const ms = Date.now() - at; if (ms > 1000) slow.push([r, ms]) } }
  const saySlow = () => { if (!slow.length) return; log(`${slow.length} page(s) took over a second: ` + slow.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([r, ms]) => `${r} ${(ms / 1000).toFixed(1)}s`).join(', ')); slow.length = 0 }
  const t0 = Date.now()
  let n = 0
  try {
    for (const r of routes) {
      try { if ((await timed(r, true)) === 'page') n++ }
      catch (e: any) { failures.push(r + ': ' + String(e.message || e).split('\n')[0]); await keepAddress(DIST, r, shell).catch(() => {}) }
    }
    log(`${n} of ${routes.length} routes written (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
    saySlow()
    /* each query that takes no argument (a shelf, an index) answered once, beside the pages: a page that does not carry
       the answer fetches it rather than the collections it is made from (lib/content-query.ts) */
    const answers = await renderer.answers()
    for (const [name, a] of Object.entries(answers)) { const d = path.join(DIST, renderer.dataFileOf('/q/' + name)); await fs.mkdir(path.dirname(d), { recursive: true }); await fs.writeFile(d, JSON.stringify(a)) }
    log(`${Object.keys(answers).length} query answers written`)

    /* THE APP'S OWN PAGES: the seeds and every link found, followed breadth-first */
    const conf: any = await loadSite()
    const base = (conf.community && conf.community.path) || '/feed'
    /* every place the kit's community can have — the Inbox's rows are linked only for a member, so a reload there needs
       its file too; a file for a place this site lacks is the shell the fallback would have served anyway */
    const places = ['coaching', 'courses', 'events', 'inbox', 'dms', 'coaching-chat', 'clients', 'comments', 'support', 'tickets', 'social-dms', 'social-comments', 'mentions', 'threads', 'saved', 'drafts', 'my-tickets', 'notifications', 'explore', ...((conf.community && conf.community.places) || []).map((p: any) => p.key)]
    /* each offer's own checkout: its Join is a button, not a link */
    const offers = (PRODUCTS || []).map((p: any) => p && p.sku).filter(Boolean).map((k: string) => '/checkout/' + encodeURIComponent(k))
    for (const a of [...appSeeds(base), ...places.map((k: string) => base + '/' + k), ...offers]) found.add(a)
    const done = new Set<string>(routes)
    let apps = 0
    const CAP = 2000
    const t1 = Date.now()
    while (done.size < CAP + routes.length) {
      const r = [...found].find((a) => !done.has(a))
      if (!r) break
      done.add(r)
      try { if ((await timed(r, false)) !== 'kept') apps++ }
      catch (e: any) { failures.push(r + ': ' + String(e.message || e).split('\n')[0]); await keepAddress(DIST, r, shell).catch(() => {}) }
    }
    log(`${apps} of the app's own pages written (${((Date.now() - t1) / 1000).toFixed(1)}s)`)
    saySlow()
  } finally { await renderer.close() }
  if (copies) { const c = await copies.finish(); log(`heatmaps: ${c.pages} page copies, ${c.assets} styling files kept for upload`) }

  /* every picture a baked page names is a file: drawn from its card, else the default (build/share-images.mjs) */
  if (browser) { await completeShareImages({ browser, origin, dist: DIST, files: baked, base: BASE, gaveUp }); await browser.close(); await server.close() }
  await settle()
  if (failures.length) {
    /* loud: each is served as the bare shell (no page head, no baked content) until the next build bakes it */
    console.warn(`[prerender] ${failures.length} page(s) could not be baked and are served as the app shell:\n  ` + failures.join('\n  '))
    if (strict) process.exit(1)
  }
}

/* isMain compares without the extension: the build runs this as prerender.mjs, which the workspace holds as prerender.mts */
if (isMain(import.meta.url)) main().then(() => process.exit(0), (e) => { console.error("[prerender] " + (e.message || e)); process.exit(1) })   /* exit: the renderer's content watcher would hold the process open */
