/*
 * HEATMAPS' PAGE COPIES (openspec: heatmap-build-mode-scope). A heatmap draws clicks on the page as it was, so every
 * version of every prerendered page is kept, with the styling files it used.
 *
 * The prerender (prerender.mts) gives each page a version — a hash of its rendered content alone, never its head,
 * scripts or stylesheet links, so a styling change keeps the version and its clicks stay together — writes the map
 * of address → version beside the pages (page-versions.json, read by the browser to label each click), and writes
 * beside dist/ a copy of each page (scripts removed) and the content-hashed files its styles use.
 *
 * The backend step (deploy.mts) uploads that folder to the private `heatmaps` bucket, insert-only: a file already
 * there is never replaced, so an unchanged page or stylesheet costs nothing and an old page keeps its old styling.
 * A build with no copies (cloud mode, PRERENDER=0) uploads nothing.
 *
 * THE DEV SERVER does the same one page at a time (devHeatmaps, used by vite/index.mts): saving a file only marks pages
 * out of date, and a page is rendered when it is next visited, by the dev server's own server renderer. Its version is
 * answered at /page-versions.json?path=<page>, and a version not seen before has its copy put in the LOCAL stack's
 * bucket, with the styles the dev server is serving inlined into one file. Never a remote stack: a dev server writes
 * nowhere but the machine it runs on.
 */
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const BUCKET = 'heatmaps'
export const VERSIONS_FILE = 'page-versions.json'
export const snapshotDir = (dist: string) => path.join(path.dirname(path.resolve(dist)), '.heatmap-pages')

const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

/* the page's version: its rendered content, every A/B variant included, nothing else */
export function pageVersion(html: string, variants: Record<string, string> = {}) {
  return sha([html, ...Object.keys(variants).sort().map((k) => k + '\u0000' + variants[k])].join('\u0001'))
}

/* the styling a page file links: its stylesheets, in order */
export const stylesheetsOf = (doc: string) =>
  [...doc.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => (/href=["']([^"']+)["']/i.exec(m[0]) || [])[1]).filter((h): h is string => !!h && h.startsWith('/'))

/* what a heatmap needs of the page file: the markup and its styles, no script, and which variant the markup shows */
export function snapshotOf(doc: string, info: { path: string; shown?: string }) {
  const meta = `<meta name="pk-heatmap" content="${JSON.stringify(info).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`
  return doc
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*rel=["']?(?:modulepreload|preload|prefetch)["']?[^>]*>/gi, '')
    .replace(/<head([^>]*)>/i, (_m, h) => `<head${h}>${meta}`)
}

/* the files a stylesheet itself names (fonts, images), as addresses under the site */
const urlsIn = (css: string, from: string) =>
  [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]).filter((u) => !/^(data:|https?:|#|%23)/i.test(u))   /* not an inline image, another site, or a reference inside the page (#id, or %23id inside an inline SVG) */
    .map((u) => (u.startsWith('/') ? u : path.posix.join(path.posix.dirname(from), u)).split(/[?#]/)[0])

/* one collector per build: pages by version and style set, and every styling file they need */
export function collector(dist: string) {
  const dir = snapshotDir(dist)
  const versions: Record<string, { v: string; t?: string }> = {}
  const assets = new Set<string>()
  let pages = 0
  return {
    async add(route: string, doc: string, out: { html: string }, ab?: { test: { id: string; shown: string }; variants: Record<string, string> }) {
      const v = pageVersion(out.html, ab?.variants)
      versions[route] = ab ? { v, t: ab.test.id } : { v }
      const sheets = stylesheetsOf(doc)
      for (const s of sheets) assets.add(s)
      const file = path.join(dir, 'pages', v, sha(sheets.join('\n')) + '.html')
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file, snapshotOf(doc, { path: route, shown: ab?.test.shown }))
      pages++
    },
    async finish() {
      await fs.writeFile(path.join(dist, VERSIONS_FILE), JSON.stringify(versions))
      /* each stylesheet, then what it names, copied under assets/ by its address (already content-hashed) */
      const queue = [...assets]
      const seen = new Set<string>()
      while (queue.length) {
        const a = queue.shift() as string
        if (seen.has(a)) continue
        seen.add(a)
        const src = path.join(dist, a.replace(/^\//, ''))
        let bytes: Buffer
        try { bytes = await fs.readFile(src) } catch { continue }
        const to = path.join(dir, 'assets', a.replace(/^\//, ''))
        await fs.mkdir(path.dirname(to), { recursive: true })
        await fs.writeFile(to, bytes)
        if (a.endsWith('.css')) for (const u of urlsIn(bytes.toString('utf8'), a)) queue.push(u)
      }
      return { pages, assets: seen.size, dir }
    },
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
}

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (d: string) => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) await walk(p); else out.push(p)
    }
  }
  await walk(dir)
  return out
}

/* one file into the bucket, never replacing one: 'kept' when the name is already there (the same name is the same content) */
export async function putFile(o: { url: string; key: string; fetch?: typeof fetch }, rel: string, body: Uint8Array | string): Promise<'uploaded' | 'kept' | 'failed'> {
  const base = `${o.url.replace(/\/+$/, '')}/storage/v1/object/${BUCKET}/`
  const res = await (o.fetch ?? fetch)(base + rel.split('/').map(encodeURIComponent).join('/'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${o.key}`, apikey: o.key, 'content-type': TYPES[path.extname(rel).toLowerCase()] || 'application/octet-stream', 'x-upsert': 'false' },
    body: body as any,
  })
  if (res.ok) return 'uploaded'
  if (res.status === 409 || /exists|duplicate/i.test(await res.text().catch(() => ''))) return 'kept'
  return 'failed'
}

/* the backend step's part: upload what this build kept, never replacing a file. Nothing to upload, nothing done. */
export async function uploadSnapshots(o: { url: string; key: string; dist: string; fetch?: typeof fetch; log?: (m: string) => void }) {
  const log = o.log ?? console.log
  const dir = snapshotDir(o.dist)
  let files: string[] = []
  try { files = await filesUnder(dir) } catch { /* no copies this build */ }
  if (!files.length || !o.url || !o.key) return { uploaded: 0, kept: 0, failed: 0 }
  let uploaded = 0, kept = 0, failed = 0
  const one = async (file: string) => {
    const r = await putFile(o, path.relative(dir, file).split(path.sep).join('/'), await fs.readFile(file))
    if (r === 'uploaded') uploaded++; else if (r === 'kept') kept++; else failed++
  }
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(one))
  log(`› heatmaps: ${uploaded} page file(s) uploaded, ${kept} already kept${failed ? `, ${failed} failed` : ''}`)
  return { uploaded, kept, failed }
}

/* ---- the dev server ---- */
type Rendered = { html: string; title: string; head: string; look: string; path: string; teleports: string; data?: string; tests?: Array<{ id: string; shown: string; variants: Array<{ key: string; weight: number }> }> }
type DevServer = {
  ssrLoadModule: (id: string) => Promise<any>
  transformIndexHtml: (url: string, html: string) => Promise<string>
  transformRequest: (url: string) => Promise<{ code: string } | null>
  moduleGraph: { getModuleByUrl: (url: string, ssr?: boolean) => Promise<{ url: string; importedModules: Set<{ url: string }> } | undefined> }
  config: { root: string }
}
const bare = (p: string) => p.replace(/\/+$/, '') || '/'

const STYLE = /\.(css|scss|sass|less|styl|pcss|postcss)(\?|$)|[?&]type=style/
/* every stylesheet the app can load, as one: its import tree walked from the page's entry script, every import (a
   route's own, loaded later, included), whatever a browser has or has not asked the dev server for yet */
async function devStyles(server: DevServer, shell: string) {
  const entries = [...shell.matchAll(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["']/gi)].map((m) => m[1]).filter((u) => u.startsWith('/') && !u.startsWith('/@vite/'))
  const seen = new Set<string>()
  const queue = [...entries]
  const urls: string[] = []
  while (queue.length && seen.size < 20000) {
    const u = queue.shift() as string
    if (seen.has(u) || /[?&](worker|sharedworker|url|raw)\b|\.wasm(\?|$)/.test(u)) continue
    seen.add(u)
    if (STYLE.test(u)) { if (!/[?&]inline\b/.test(u)) urls.push(u); continue }
    try { await server.transformRequest(u) } catch { continue }
    const mod = await server.moduleGraph.getModuleByUrl(u, false).catch(() => undefined)
    for (const m of (mod && mod.importedModules) || []) if (!seen.has(m.url)) queue.push(m.url)
  }
  urls.sort()
  let css = ''
  for (const u of urls) {
    try { const r = await server.transformRequest(u + (u.includes('?') ? '&' : '?') + 'direct'); if (r && r.code) css += r.code + '\n' } catch { /* a stylesheet that will not load is left out */ }
  }
  return css
}

/*
 * The dev server's heatmaps: one per server. `stale()` on any saved file; `versionFor(page, origin)` answers a page's
 * version, rendering it the first time it is asked for after a change, and keeping its copy when the version is new.
 */
export function devHeatmaps(o: { server: DevServer; url: string; key: string; fetch?: typeof fetch; log?: (m: string) => void }) {
  const known = new Map<string, Promise<{ v: string; t?: string } | null>>()
  let styles: Promise<string> | null = null   /* the app's stylesheets, gathered once per change */
  const put = new Set<string>()   /* bucket names already sent by this server */
  const log = o.log ?? ((m: string) => console.log(m))
  const send = async (rel: string, body: Uint8Array | string) => {
    if (put.has(rel)) return
    put.add(rel)
    if ((await putFile(o, rel, body)) === 'failed') { put.delete(rel); log('heatmaps: could not keep ' + rel) }
  }
  async function render(page: string, origin: string) {
    const mod = await o.server.ssrLoadModule('platformkit/theme/entry-server.ts')
    const out: Rendered = await mod.render(page)
    if (bare(out.path) !== bare(page)) return null   /* the app sends this address elsewhere: no page of its own */
    const test = out.tests && out.tests[0]
    const variants: Record<string, string> = {}
    if (test) for (const v of test.variants) if (v.key !== test.shown) variants[v.key] = (await mod.render(page, { variants: { [test.id]: v.key } })).html
    const v = pageVersion(out.html, variants)
    /* the version is answered now and its copy kept after: gathering the app's styles takes seconds, and a click made
       meanwhile would carry no version */
    if (o.url && o.key) void keep(page, origin, v, out, test, variants).catch((e) => log('heatmaps: no copy of ' + page + ' was kept: ' + String(e && e.message || e).split('\n')[0]))
    return test ? { v, t: test.id } : { v }
  }
  async function keep(page: string, origin: string, v: string, out: Rendered, test: NonNullable<Rendered['tests']>[number] | undefined, variants: Record<string, string>) {
    const raw = await fs.readFile(path.join(o.server.config.root, 'index.html'), 'utf8')
    const shell = await o.server.transformIndexHtml(page, raw)
    const css = await (styles ||= devStyles(o.server, shell))
    const cssFile = '/__dev/' + sha(css) + '.css'
    for (const u of [...new Set(urlsIn(css, cssFile))]) {
      try { const r = await (o.fetch ?? fetch)(origin + u); if (r.ok) await send('assets' + u, new Uint8Array(await r.arrayBuffer())) } catch { /* a font that will not load: the copy falls back */ }
    }
    await send('assets' + cssFile, css)
    const { pageFile } = await import('./prerender-app.mjs')
    const ab = test ? { test, variants } : undefined
    const doc = pageFile(shell, page, { ...out, styles: `<link rel="stylesheet" href="${cssFile}">` }, ab as any)
    await send(`pages/${v}/${sha(cssFile)}.html`, snapshotOf(doc, { path: page, shown: test && test.shown }))
  }
  return {
    stale() { known.clear(); styles = null },
    versionFor(page: string, origin: string) {
      const p = bare(page)
      if (!known.has(p)) known.set(p, render(p, origin).catch((e) => { log('heatmaps: ' + p + ' could not be rendered: ' + String(e && e.message || e).split('\n')[0]); known.delete(p); return null }))
      return known.get(p) as Promise<{ v: string; t?: string } | null>
    },
  }
}
