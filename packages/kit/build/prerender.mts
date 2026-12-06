#!/usr/bin/env node
/*
 * Static route generation. After `vite build`, serve dist, open every public
 * route in a headless browser, and write the rendered document to
 * dist/<route>/index.html — so a crawler (or a reader with a slow connection)
 * gets the page's real markup, title and meta tags, not an empty shell. The app
 * still boots on top and takes over. Also writes sitemap.xml and points
 * robots.txt at it when the site knows its public address (content/site.md).
 *
 * Photographs the share cards first (build/share-images.mjs) on the same
 * browser, so every page's og:image exists before the page is baked.
 *
 * Then the app's own pages (build/prerender-app.mjs): every address the app links to that the content list does not
 * name — the community, the courses, checkout, the account — written as the shell with that page's own head.
 *
 * Installs and drives Playwright's Chromium during the build. If it cannot
 * launch, it warns and leaves the SPA build as is;
 * PRERENDER=0 skips it on purpose, PRERENDER=strict makes a missing browser fail.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { preview } from 'vite'
import { publicRoutes } from './routes.mjs'
import { renderShareImages, completeShareImages } from './share-images.mjs'
import { site as SITE, forms as FORMS, products as PRODUCTS } from './content-node.mjs'
import { FORMS_ON } from './routes.mjs'
import { context as browserContext } from './browser.mjs'   /* one timeout for every browser here: build/browser.mjs */
import { preserveMutedMedia } from './prerender-media.mjs'
import { addressOf, appSeeds, keepAddress, experimentGuard, memberGuard, ensureEveryAddress } from './prerender-app.mjs'
import { loadSite } from './site.mjs'

const DIST = path.resolve('dist')
const S = Array.isArray(SITE) ? SITE[0] : SITE
const BASE = String((S && S.url) || process.env.SITE_URL || '').replace(/\/+$/, '')
const strict = process.env.PRERENDER === 'strict'
const log = (m: string) => console.log('[prerender] ' + m)

async function writeSitemap(routes: string[]) {
  if (!BASE) { log('no public address in content/site.md — sitemap skipped'); return }
  const today = new Date().toISOString().slice(0, 10)
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...routes.map((r: string) => `  <url><loc>${BASE}${r === '/' ? '/' : r}</loc><lastmod>${today}</lastmod></url>`), '</urlset>', ''].join('\n')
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

async function main() {
  try { await fs.access(path.join(DIST, 'index.html')) } catch { throw new Error('dist/index.html missing — run vite build first') }
  /* THE APP'S SHELL, kept before the home page is baked over index.html (and with nothing baked at all): what a host's catch-all serves for an address that
     has no page of its own (build/host-config.mjs). Pointed at index.html instead, every such address showed the home
     page's markup until the app started. Taken only from a shell — a rerun over a baked index.html keeps the first. */
  {
    const index = await fs.readFile(path.join(DIST, 'index.html'), 'utf8')
    if (!/data-prerendered=/.test(index)) await fs.writeFile(path.join(DIST, 'shell.html'), index)
    /* EVERY PAGE IS BAKED FROM THE SHELL. The preview answers an address with no file of its own with index.html, so while
       the home sat baked there every later page started from the home's markup and whatever its scripts had left on <html>
       (a theme's classes, inline styles) and was written with it. index.html is the shell until the run is done; the home
       is written last. */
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

  let chromium
  try { ;({ chromium } = await import('playwright')) } catch { if (strict) throw new Error('playwright missing'); log('playwright not installed — pages left as the SPA shell'); await settle(); return }
  let browser
  /* PLAYWRIGHT_CHROMIUM_PATH points at a browser when the bundled one is not installed (a dev machine) */
  try { browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined }) }
  catch (e: any) { if (strict) throw new Error('bundled Chromium unavailable: ' + (e.message || e)); log('bundled Chromium unavailable — pages left as the SPA shell'); await settle(); return }

  const server: any = await preview({ root: process.cwd(), preview: { port: 0, host: '127.0.0.1', open: false }, logLevel: 'silent' })
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '')
  /* the share images first: the pages baked below point their og:image at them */
  if (process.env.SHARE_IMAGES === '0') log('share images skipped (SHARE_IMAGES=0)')
  else { const bad = await renderShareImages({ browser, origin, dist: DIST }); if (bad.length && strict) { await browser.close(); await server.close(); process.exit(1) } }
  const ctx = await browserContext(browser, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) PlatformKitPrerender/1.0', viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const failures = []
  let home: string | null = null   /* the home's markup, written over index.html once every page is baked */
  const baked: string[] = []   /* every page file written, whose pictures are completed below */
  let n = 0
  const shell = await fs.readFile(path.join(DIST, 'shell.html'), 'utf8')
  /* the links each page draws, followed below for the app's own pages */
  const found = new Set<string>()
  /* THE PAGE AS A FILE: the anonymous visitor's whole page, body and head, so a crawler reads it with no script */
  const bakeHere = async (r: string) => {
    await page.evaluate((route: string) => { document.documentElement.setAttribute('data-prerendered', route) }, r)
    /* a page under a running A/B test stays hidden until the app has drawn the visitor's own variant (prerender-app.mts) */
    await page.evaluate((guard: string) => { if (document.querySelector('[data-experiment]')) document.head.insertAdjacentHTML('beforeend', guard) }, experimentGuard())
    /* a browser with a session holds the guest's page hidden until the app has drawn the member's own (prerender-app.mts) */
    await page.evaluate((guard: string) => { document.head.insertAdjacentHTML('beforeend', guard) }, memberGuard())
    /* muted is a DOM property, so preserve it in the HTML before the app boots again */
    await page.evaluate(preserveMutedMedia)
    return page.content()
  }
  const linksOn = async () => (await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') || ''))).forEach((h: string) => { const a = addressOf(h, origin); if (a) found.add(a) })
  for (const r of routes) {
    try {
      await page.goto(origin + r, { waitUntil: 'networkidle', timeout: 30000 })
      await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.children.length > 0 }, null, { timeout: 15000 })
      await page.waitForTimeout(150)   /* a tick for fonts and the head to settle */
      await linksOn()
      const html = await bakeHere(r)
      const doc = html.startsWith('<!') ? html : '<!doctype html>\n' + html
      if (r === '/') { home = doc; n++; continue }
      const out = path.join(DIST, r.replace(/^\//, ''), 'index.html')
      await fs.mkdir(path.dirname(out), { recursive: true })
      await fs.writeFile(out, doc)
      baked.push(out)
      n++
    } catch (e: any) {
      failures.push(r + ': ' + (e.message || e).split('\n')[0])
      /* never an empty answer: the shell, which draws the page in the browser (prerender-app.mts, keepAddress) */
      await keepAddress(DIST, r, shell).catch(() => {})
    }
  }
  log(`${n} of ${routes.length} routes written`)

  /* THE APP'S OWN PAGES: the seeds and every link found, followed breadth-first; an address the app keeps is written as
     the shell with its head, one it sends elsewhere is not a page */
  const conf: any = await loadSite()
  const base = (conf.community && conf.community.path) || '/feed'
  /* every place the kit's community can have — the Inbox's rows are linked only for a member, so a reload there needs its file too; a
     file for a place this site lacks is the shell the fallback would have served anyway */
  const places = ['coaching', 'courses', 'events', 'inbox', 'dms', 'coaching-chat', 'clients', 'comments', 'support', 'tickets', 'social-dms', 'social-comments', 'mentions', 'threads', 'saved', 'drafts', 'my-tickets', 'notifications', 'explore', ...((conf.community && conf.community.places) || []).map((p: any) => p.key)]
  /* each offer's own checkout: its Join is a button, not a link */
  const offers = (PRODUCTS || []).map((p: any) => p && p.sku).filter(Boolean).map((k: string) => '/checkout/' + encodeURIComponent(k))
  for (const a of [...appSeeds(base), ...places.map((k: string) => base + '/' + k), ...offers]) found.add(a)
  const done = new Set<string>(routes)
  const queue = [...found]
  let apps = 0
  const CAP = 2000
  while (queue.length && done.size < CAP + routes.length) {
    const r = queue.shift()!
    if (done.has(r)) continue
    done.add(r)
    try {
      await page.goto(origin + r, { waitUntil: 'networkidle', timeout: 30000 })
      await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.children.length > 0 }, null, { timeout: 15000 })
      await page.waitForTimeout(150)
      const here = (await page.evaluate(() => location.pathname)).replace(/\/+$/, '') || '/'
      const out = path.join(DIST, r.replace(/^\//, ''), 'index.html')
      let exists = true
      try { await fs.access(out) } catch { exists = false }
      /* SENT ELSEWHERE (an old address, a place this reader may not open): the plain shell, so the app starts there and
         forwards as it does now — with no file the address would answer with nothing; where it was sent is followed */
      if (here !== r) {
        const to = addressOf(here, origin); if (to && !done.has(to) && !queue.includes(to)) queue.push(to)
        if (!exists) { await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, shell); apps++ }
        continue
      }
      await linksOn()
      for (const a of found) if (!done.has(a) && !queue.includes(a)) queue.push(a)
      if (exists) continue
      const html = await bakeHere(r)
      await fs.mkdir(path.dirname(out), { recursive: true })
      await fs.writeFile(out, html.startsWith('<!') ? html : '<!doctype html>\n' + html)
      baked.push(out)
      apps++
    } catch (e: any) {
      failures.push(r + ': ' + (e.message || e).split('\n')[0])
      await keepAddress(DIST, r, shell).catch(() => {})
    }
  }
  if (home !== null) { await fs.writeFile(path.join(DIST, 'index.html'), home); baked.push(path.join(DIST, 'index.html')) }
  /* every picture a baked page names is a file: drawn from its card, else the default (build/share-images.mjs) */
  if (process.env.SHARE_IMAGES !== '0') await completeShareImages({ browser, origin, dist: DIST, files: baked, base: BASE })
  await browser.close()
  await server.close()
  log(`${apps} of the app's own pages written whole`)
  await settle()
  if (failures.length) {
    /* loud: each is served as the bare shell (no page head, no baked content) until the next build bakes it */
    console.warn(`[prerender] ${failures.length} page(s) could not be baked and are served as the app shell:\n  ` + failures.join('\n  '))
    if (strict) process.exit(1)
  }
}

main().catch((e) => { console.error('[prerender] ' + (e.message || e)); process.exit(1) })
