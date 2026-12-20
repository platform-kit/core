#!/usr/bin/env node
/*
 * The share images: one 1200 × 675 PNG per page that has a card, photographed
 * from the built app's own /__share routes (src/pages/SharePage.vue) and written
 * under dist/share/, where src/lib/seo.js points each page's og:image:
 *
 *   dist/share/default.png          the default landing page's opening — the
 *                                   image for every page that sets none of its own
 *   dist/share/articles/<id>.png    an article's title over its cover or gradient
 *   dist/share/books/<slug>.png     a book's cover, author and title
 *   dist/icons/icon-<n>.png         the favicon at every size index.html links
 *                                   (the mark on the light-mode gradient)
 *
 * build/prerender.mjs runs this first, on the same browser and preview server it
 * uses for the routes, so `npm run build` makes the pictures before it bakes the
 * pages that reference them. Run on its own (`node build/share-images.mjs`) it
 * serves dist itself. SHARE_IMAGES=0 skips it; a page or book with its own
 * `share` field is still photographed (the file is cheap) but not referenced.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { articles, books } from './content-node.mjs'
import { context as browserContext } from './browser.mjs'   /* one timeout for every browser here: build/browser.mjs */
import { isMain } from './is-main.mjs'

export const WIDTH = 1200, HEIGHT = 675
/* the favicon sizes: the two the tab uses, Android's, Apple's touch icon, and a large one */
export const ICON_SIZES = [16, 32, 48, 180, 192, 512]
const log = (m: string) => console.log('[share] ' + m)

/* how many cards in a row may fail before the step stops trying: a page that cannot open will not open for the next */
export const GIVE_UP = 3
const OPEN = 20_000, SETTLE = 10_000

/*
 * A CARD IS READY WHEN IT IS DRAWN, not when its page's network is silent: the app also calls the backend (an
 * analytics setting, a visit), and one such call that hangs kept 'networkidle' from ever coming, 30 seconds a card. So
 * what the picture is made of is waited for (the site's own files, and any image, font or stylesheet wherever it is)
 * and a call to anywhere else is not. A card still missing while such a call is open is given a little longer, since a
 * record can come from the backend. False: there is no such card.
 */
export async function openCard(page: any, origin: string, route: string, { open = OPEN, settle = SETTLE }: { open?: number, settle?: number } = {}) {
  const parts = new Set<any>(), calls = new Set<any>()
  let changed = Date.now()
  const own = (r: any) => r.url().startsWith(origin + '/') || /^(?:image|font|stylesheet)$/.test(r.resourceType())
  const start = (r: any) => { if (own(r)) { parts.add(r); changed = Date.now() } else calls.add(r) }
  const end = (r: any) => { if (parts.delete(r)) changed = Date.now(); calls.delete(r) }
  page.on('request', start); page.on('requestfinished', end); page.on('requestfailed', end)
  try {
    await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: open })
    const until = Date.now() + settle
    while ((parts.size || Date.now() - changed < 500) && Date.now() < until) await page.waitForTimeout(50)
    await page.waitForSelector('[data-share] > *', { timeout: open })
    const missing = async () => !!(await page.$('[data-share] > .sh-missing'))
    if (await missing() && calls.size) {
      await page.waitForSelector('[data-share] > *:not(.sh-missing)', { timeout: 5000 }).catch(() => {})
      if (await missing()) throw new Error('the card was not drawn: the backend did not answer')
    }
    if (await missing()) return false
    await page.evaluate(() => document.fonts && document.fonts.ready)
    await page.waitForTimeout(250)   /* the blobs, the glow and the images settle */
    return true
  } finally { page.off('request', start); page.off('requestfinished', end); page.off('requestfailed', end) }
}

/* every card the build photographs: the route to open and the file to write */
export function shareTargets() {
  const out = [{ route: '/__share/default', file: 'default.png' }]
  for (const a of articles || []) out.push({ route: '/__share/articles/' + a.id, file: 'articles/' + a.id + '.png' })
  for (const b of books || []) if (b.published !== false && (b.slug || b.id)) out.push({ route: '/__share/books/' + (b.slug || b.id), file: 'books/' + (b.slug || b.id) + '.png' })
  return out
}

/* photograph every card into <dist>/share and every icon size into <dist>/icons; returns the failures, and whether the
   step gave up (GIVE_UP failures in a row) */
export async function renderShareImages({ browser, origin, dist }: any) {
  const failures: string[] = []
  let row = 0
  const fail = (what: string, e: any) => { failures.push(what + ': ' + String(e.message || e).split('\n')[0]); row++ }
  /* the icons: one context per size, so each is drawn at its own pixel size rather than scaled */
  let icons = 0
  for (const size of ICON_SIZES) {
    if (row >= GIVE_UP) break
    const ictx = await browserContext(browser, { viewport: { width: size, height: size }, deviceScaleFactor: 1, colorScheme: 'light' })
    const ipage = await ictx.newPage()
    try {
      if (!(await openCard(ipage, origin, '/__share/icon?size=' + size))) throw new Error('the icon was not drawn')
      const out = path.join(dist, 'icons', 'icon-' + size + '.png')
      await fs.mkdir(path.dirname(out), { recursive: true })
      await ipage.screenshot({ path: out, clip: { x: 0, y: 0, width: size, height: size }, omitBackground: false })
      icons++; row = 0
    } catch (e: any) { fail('icon ' + size, e) }
    await ictx.close()
  }
  log(`${icons} of ${ICON_SIZES.length} icons written`)

  const ctx = await browserContext(browser, { viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: 'light' })
  const page = await ctx.newPage()
  let n = 0
  for (const t of shareTargets()) {
    if (row >= GIVE_UP) break
    try {
      if (!(await openCard(page, origin, t.route))) { failures.push(t.route + ': there is no such card'); row = 0; continue }
      const out = path.join(dist, 'share', t.file)
      await fs.mkdir(path.dirname(out), { recursive: true })
      await page.screenshot({ path: out, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } })
      n++; row = 0
    } catch (e: any) { fail(t.route, e) }
  }
  await ctx.close()
  log(`${n} of ${shareTargets().length} images written`)
  if (failures.length) log('failed:\n  ' + failures.join('\n  '))
  const gaveUp = row >= GIVE_UP
  if (gaveUp) log(`gave up after ${GIVE_UP} failures in a row: the rest are not tried in this build`)
  return { failures, gaveUp }
}

/*
 * EVERY BAKED PAGE'S PICTURE IS A FILE (openspec: host-rules). A page names its picture at the share-image function,
 * <functions>/share-image/<kind>/<id>.png (src/lib/seo.ts), or at /share/<kind>/<id>.png on a site with no backend —
 * whatever it is: a landing page, a product, a person. The cards photographed first are only the default's, the
 * articles' and the books'. So after the pages are baked, every picture a baked page names is made a file of the build
 * — photographed from its card where it is not one yet — and the page is rewritten to name that file; a page whose card
 * cannot be drawn names the default picture. A crawler reading a baked page gets a static file, and a page made after
 * the build names the function, which draws it on request: no host needs a rule for pictures. Where the default picture
 * itself was not drawn there is no file to name, so the page keeps the address it was baked with.
 */
/* every picture a page names: the address as written, and the file under dist/share it is */
export const sharePicturesIn = (html: string) => {
  const out = new Map<string, string>()
  for (const m of html.matchAll(/content="([^"]*?\/(?:share|share-image)\/([^"?#]+\.png))"/g)) if (!m[1].includes('/share/default.png')) out.set(m[1], m[2])
  return [...out].map(([raw, file]) => ({ raw, file }))
}

export async function completeShareImages({ browser, origin, dist, files, base = '', gaveUp = false }: { browser: any, origin: string, dist: string, files: string[], base?: string, gaveUp?: boolean }) {
  const pages = new Map<string, string>()
  for (const f of files) pages.set(f, await fs.readFile(f, 'utf8'))
  const wanted = new Set<string>()
  for (const html of pages.values()) for (const p of sharePicturesIn(html)) wanted.add(p.file)
  const missing: string[] = []
  for (const f of wanted) { try { await fs.access(path.join(dist, 'share', f)) } catch { missing.push(f) } }
  const failed = new Set<string>()
  let drawn = 0, row = gaveUp ? GIVE_UP : 0   /* the first round gave up: this one does not start */
  if (missing.length) {
    const ctx = await browserContext(browser, { viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: 'light' })
    const page = await ctx.newPage()
    for (const f of missing) {
      if (row >= GIVE_UP) { failed.add(f); continue }
      try {
        if (!(await openCard(page, origin, '/__share/' + f.replace(/\.png$/, '')))) { failed.add(f); row = 0; continue }
        const out = path.join(dist, 'share', f)
        await fs.mkdir(path.dirname(out), { recursive: true })
        await page.screenshot({ path: out, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } })
        drawn++; row = 0
      } catch { failed.add(f); row++ }
    }
    await ctx.close()
  }
  /* each baked page names the file: the one drawn, or the default where its card could not be */
  const root = String(base || '').replace(/\/+$/, '')
  const fallback = await fs.access(path.join(dist, 'share', 'default.png')).then(() => true, () => false)
  for (const [f, html] of pages) {
    let out = html
    for (const p of sharePicturesIn(html)) if (fallback || !failed.has(p.file)) out = out.split(p.raw).join(root + '/share/' + (failed.has(p.file) ? 'default.png' : p.file))
    if (out !== html) await fs.writeFile(f, out)
  }
  log(`${drawn} more card(s) drawn for the baked pages${failed.size ? ', ' + failed.size + (fallback ? ' pointed at the default: ' : ' left at the address that draws them on request: ') + [...failed].join(' ') : ''}`)
  return { drawn, defaulted: [...failed] }
}

/* standalone: serve dist and photograph */
async function main() {
  if (process.env.SHARE_IMAGES === '0') { log('skipped (SHARE_IMAGES=0)'); return }
  const dist = path.resolve('dist')
  try { await fs.access(path.join(dist, 'index.html')) } catch { throw new Error('dist/index.html missing — run vite build first') }
  const { chromium } = await import('playwright')
  const { preview } = await import('vite')
  const PORT = 4181
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
  const server = await preview({ root: process.cwd(), preview: { port: PORT, host: '127.0.0.1', open: false, strictPort: true }, logLevel: 'silent' })
  try { await renderShareImages({ browser, origin: 'http://127.0.0.1:' + PORT, dist }) }
  finally { await browser.close(); await server.close() }
}

if (isMain(import.meta.url)) {
  main().catch((e) => { console.error('[share] ' + (e.message || e)); process.exit(1) })
}
