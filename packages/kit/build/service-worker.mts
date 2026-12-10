/*
 * THE SERVICE WORKER (openspec: caching). The build writes dist/sw.js with Workbox, so a returning reader's browser
 * answers the app's own files from its cache and asks the network only for what a deploy changed.
 *
 *   precache  the app's core — the scripts and styles the shell loads, every file the entry preloads, the static imports
 *             of those, and the fonts; shell.html too, the offline page. Each entry has a revision: none for a hashed
 *             file under /assets/ or /_fonts/ (its name is its version), its content hash otherwise. An install fetches
 *             only entries whose URL or revision is new; an activation deletes the ones no longer listed.
 *   runtime   other hashed files: from the cache once fetched (a route's own chunk, the first time it is opened);
 *             navigations: the network first, the cached copy after three seconds or offline, else the shell;
 *             images: from the cache, refreshed behind, at most a hundred for seven days.
 *   never     /v1/, /api/, /xrpc/, /.well-known/, another origin, anything but a GET, a file over 2 MB.
 *
 * The worker never takes over a page that is open: it waits, and the app activates it at the next navigation with a
 * full load (src/lib/sw-register.ts), so no page runs the files of two builds.
 *
 * serviceWorker: false (platformkit.config.js) writes a worker that deletes the caches it made and unregisters itself.
 */
import fs from 'node:fs'
import path from 'node:path'

export const SW_FILE = 'sw.js'
export const MAX_BYTES = 2 * 1024 * 1024
export const CACHES = { pages: 'pk-pages', assets: 'pk-assets', images: 'pk-images' }

/* --- the core ---------------------------------------------------------------------------------------------------- */
const OWN = /^\/?((?:assets|_fonts)\/[^"'?#\s)]+)/
const own = (u: string) => { const m = u.match(OWN); return m ? m[1] : null }

/* the files the shell names: its scripts, its preloads, its styles, its fonts */
export function shellFiles(html: string): { entries: string[]; files: string[] } {
  const entries: string[] = [], files: string[] = []
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) { const f = own(m[1]); if (f) { entries.push(f); files.push(f) } }
  for (const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"/g)) { const f = own(m[1]); if (f) files.push(f) }
  return { entries: [...new Set(entries)], files: [...new Set(files)] }
}

/* a chunk's static imports, as files of the build ("./x.js" beside it) */
export function staticImports(code: string, file: string): string[] {
  const dir = path.posix.dirname(file)
  const out: string[] = []
  for (const m of code.matchAll(/(?:\bimport\s*|\bfrom\s*)["'](\.{1,2}\/[^"']+)["']/g)) out.push(path.posix.normalize(path.posix.join(dir, m[1])))
  return out
}

/* the files the entry preloads with the app (vite's __vite__mapDeps list) */
export function preloaded(code: string): string[] {
  const m = code.match(/__vite__mapDeps\s*=[\s\S]*?m\.f\s*=\s*\[([^\]]*)\]/)
  return m ? [...m[1].matchAll(/["']((?:assets|_fonts)\/[^"']+)["']/g)].map((x) => x[1]) : []
}

/* THE CORE: the shell's files, what the entry preloads, and every static import of those, followed through */
export function coreFiles(dist: string): string[] {
  const shell = path.join(dist, 'shell.html')
  if (!fs.existsSync(shell)) throw new Error('service worker: dist/shell.html is missing — the app has no shell to start from')
  const { entries, files } = shellFiles(fs.readFileSync(shell, 'utf8'))
  const read = (f: string) => { try { return fs.readFileSync(path.join(dist, f), 'utf8') } catch { return '' } }
  const seen = new Set<string>()
  const queue = [...files, ...entries.flatMap((e) => preloaded(read(e)))]
  while (queue.length) {
    const f = queue.shift()!
    if (seen.has(f) || !fs.existsSync(path.join(dist, f))) continue
    seen.add(f)
    if (f.endsWith('.js')) queue.push(...staticImports(read(f), f))
  }
  return [...seen].sort()
}

/* --- the routes: plain functions, written into sw.js as they are (no closures; Workbox hands sameOrigin) ---------- */
export function isNavigation({ request, url, sameOrigin }: any) {
  return sameOrigin && request.mode === 'navigate' && !/^\/(v1|api|xrpc|\.well-known)(\/|$)/.test(url.pathname)
}
export function isHashedFile({ request, url, sameOrigin }: any) {
  return sameOrigin && request.mode !== 'navigate' && /^\/(assets|_fonts)\//.test(url.pathname)
}
export function isImage({ request, url, sameOrigin }: any) {
  return sameOrigin && request.destination === 'image' && !/^\/(v1|api|xrpc|\.well-known|assets|_fonts)(\/|$)/.test(url.pathname)
}
/* a response over 2 MB is passed on, never kept */
export const notLarge = {
  /* one expression: Workbox writes a plugin's code onto one line */
  cacheWillUpdate: async ({ response }: any) => (Number(response.headers.get('content-length') || 0) > 2 * 1024 * 1024 ? null : response),
}

export function workboxOptions(dist: string, core: string[]) {
  const keep = new Set(core)
  return {
    swDest: path.join(dist, SW_FILE),
    globDirectory: dist,
    globPatterns: ['assets/**/*.{js,css}', '_fonts/**/*.{woff2,woff}', 'shell.html'],
    manifestTransforms: [async (entries: any[]) => ({ manifest: entries.filter((e) => e.url === 'shell.html' || keep.has(e.url)), warnings: [] })],
    dontCacheBustURLsMatching: /^(assets|_fonts)\//,
    maximumFileSizeToCacheInBytes: MAX_BYTES,
    cleanupOutdatedCaches: true,
    skipWaiting: false,
    clientsClaim: false,
    navigationPreload: true,
    inlineWorkboxRuntime: true,
    sourcemap: false,
    mode: 'production',
    runtimeCaching: [
      { urlPattern: isNavigation, handler: 'NetworkFirst', options: { cacheName: CACHES.pages, networkTimeoutSeconds: 3, expiration: { maxEntries: 50 }, cacheableResponse: { statuses: [200] }, precacheFallback: { fallbackURL: '/shell.html' } } },
      { urlPattern: isHashedFile, handler: 'CacheFirst', options: { cacheName: CACHES.assets, expiration: { maxEntries: 400, maxAgeSeconds: 365 * 24 * 60 * 60 }, cacheableResponse: { statuses: [200] }, plugins: [notLarge] } },
      { urlPattern: isImage, handler: 'StaleWhileRevalidate', options: { cacheName: CACHES.images, expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 }, cacheableResponse: { statuses: [0, 200] }, plugins: [notLarge] } },
    ],
  }
}

/* the worker a site that turned it off ships: the caches it made deleted, itself unregistered; the page is left as it is */
export const REMOVER = `/* platformkit: serviceWorker is off — this worker clears what an earlier one kept and removes itself */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (/^(workbox-|pk-)/.test(key)) await caches.delete(key)
  await self.registration.unregister()
})()))
`

/* the precache list alone, as the worker would hold it: { url, revision } */
export async function manifestOf(dist: string) {
  const o: any = workboxOptions(dist, coreFiles(dist))
  const { getManifest } = await import('workbox-build')
  const res: any = await getManifest({ globDirectory: o.globDirectory, globPatterns: o.globPatterns, manifestTransforms: o.manifestTransforms, dontCacheBustURLsMatching: o.dontCacheBustURLsMatching, maximumFileSizeToCacheInBytes: o.maximumFileSizeToCacheInBytes })
  return res.manifestEntries as { url: string; revision: string | null }[]
}

export async function writeServiceWorker(dist: string, { enabled = true, log = console.log }: { enabled?: boolean; log?: (m: string) => void } = {}) {
  const dest = path.join(dist, SW_FILE)
  if (!enabled) { fs.writeFileSync(dest, REMOVER); log('› service worker: off — dist/sw.js removes an earlier one'); return { count: 0, size: 0, core: [] as string[] } }
  const core = coreFiles(dist)
  const { generateSW } = await import('workbox-build')
  const res: any = await generateSW(workboxOptions(dist, core) as any)
  /* Workbox warns of every large file its glob passes; only a core file left out is news (it loads from the network) */
  for (const w of res.warnings || []) if (core.some((f) => String(w).includes(f))) log('⚠ service worker: ' + w)
  log(`› service worker: dist/sw.js precaches ${res.count} files (${Math.round(res.size / 1024)} KB)`)
  return { count: res.count, size: res.size, core }
}
