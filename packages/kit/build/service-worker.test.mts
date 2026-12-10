/*
 * THE SERVICE WORKER (openspec: caching): each worker scenario of openspec/changes/cache-and-service-worker/specs/caching/
 * spec.md, on stand-in builds in a temporary folder — the core found from the shell and the entry, two builds differing
 * in one chunk, a file too large to keep, the backend and other origins never matched, a waiting worker taking the next
 * navigation, and the worker that removes itself. The generated sw.js is checked to parse.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { coreFiles, manifestOf, writeServiceWorker, workboxOptions, isNavigation, isHashedFile, isImage, REMOVER } from './service-worker.mjs'
import { makeTakeOver } from '../src/lib/sw-takeover.js'
import { serviceWorkerOf } from './site.mjs'

let pass = 0, fail = 0
const ok = async (name: string, fn: () => unknown) => { try { await fn(); pass++ } catch (e: any) { fail++; console.log('  FAIL ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    ')) } }

/* a stand-in build: the shell names the entry, a preload, a style and a font; the entry preloads a route chunk, which
   imports a helper; a lazy chunk nobody preloads; util's name is the one thing two builds may change */
function build(util = 'util-u1', big = false) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-sw-'))
  const w = (f: string, s: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s) }
  w('shell.html', '<!doctype html><link rel="preload" href="/_fonts/f1.woff2" as="font"><script type="module" src="/assets/index-a1.js"></script><link rel="modulepreload" href="/assets/vendor-v1.js"><link rel="stylesheet" href="/assets/app-c1.css"><div id="app"></div>')
  w('assets/index-a1.js', `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/route-r1.js","assets/app-c1.css"${big ? ',"assets/huge-h1.js"' : ''}])))=>i.map(i=>d[i]);\nimport{a}from"./vendor-v1.js";import("./lazy-l1.js")`)
  w('assets/vendor-v1.js', 'export const a=1')
  w('assets/route-r1.js', `import"./${util}.js";export default 1`)
  w(`assets/${util}.js`, 'export const u=' + JSON.stringify(util))
  w('assets/lazy-l1.js', 'export default 2')
  w('assets/app-c1.css', 'body{}')
  w('_fonts/f1.woff2', 'font')
  w('index.html', '<!doctype html>home')
  if (big) w('assets/huge-h1.js', Buffer.alloc(28 * 1024 * 1024, 32))
  return d
}

await ok('the core: the shell\'s files, what the entry preloads, their static imports; never a lazy chunk', () => {
  const core = coreFiles(build())
  assert.deepEqual(core, ['_fonts/f1.woff2', 'assets/app-c1.css', 'assets/index-a1.js', 'assets/route-r1.js', 'assets/util-u1.js', 'assets/vendor-v1.js'])
})

await ok('a deploy that changes one file: the manifests differ in that entry alone', async () => {
  const a = await manifestOf(build('util-u1')), b = await manifestOf(build('util-u2'))
  const key = (e: any) => e.url + ' ' + e.revision
  const onlyA = a.filter((e) => !b.some((x) => key(x) === key(e))).map((e) => e.url)
  const onlyB = b.filter((e) => !a.some((x) => key(x) === key(e))).map((e) => e.url)
  assert.deepEqual(onlyA, ['assets/util-u1.js'])
  assert.deepEqual(onlyB, ['assets/util-u2.js'])
  assert.ok(a.filter((e) => e.url.startsWith('assets/') || e.url.startsWith('_fonts/')).every((e) => e.revision === null), 'a hashed name carries no revision')
  assert.ok(typeof a.find((e) => e.url === 'shell.html')!.revision === 'string', 'the shell carries its content hash')
})

await ok('large files: a 28 MB file under /assets/ is not in the manifest', async () => {
  const d = build('util-u1', true)
  assert.ok(coreFiles(d).includes('assets/huge-h1.js'), 'the entry preloads it')
  const m = await manifestOf(d)
  assert.ok(!m.some((e) => e.url === 'assets/huge-h1.js'))
})

await ok('the backend is never cached: /v1, a POST, another origin', () => {
  const req = (href: string, mode = 'cors', destination = '', sameOrigin = true) => ({ url: new URL(href), request: { mode, destination }, sameOrigin })
  const all = [isNavigation, isHashedFile, isImage]
  for (const r of [req('https://s.test/v1/x'), req('https://s.test/v1/x', 'navigate'), req('https://s.test/api/forms/a', 'cors', 'image'),
    req('https://s.test/xrpc/x'), req('https://s.test/.well-known/x', 'navigate'), req('https://cdn.other/assets/a.js', 'cors', 'script', false),
    req('https://cdn.other/p.png', 'no-cors', 'image', false), req('https://cdn.other/', 'navigate', 'document', false)])
    assert.ok(all.every((m) => !m(r)), r.url.href + ' ' + r.request.mode + ' matched a route that caches')
  /* every route is a GET route: Workbox's default, never set otherwise */
  assert.ok(workboxOptions('/x', []).runtimeCaching.every((r: any) => r.method === undefined || r.method === 'GET'))
  /* and what is cached is what should be */
  assert.ok(isNavigation(req('https://s.test/pricing/', 'navigate', 'document')))
  assert.ok(isHashedFile(req('https://s.test/assets/lazy-l1.js', 'cors', 'script')))
  assert.ok(isImage(req('https://s.test/img/a.webp', 'no-cors', 'image')))
})

await ok('the generated worker: written, parses, precaches the core and names its routes', async () => {
  const d = build()
  const r = await writeServiceWorker(d, { log: () => {} })
  assert.equal(r.count, 7)   /* the six core files and the shell */
  const sw = fs.readFileSync(path.join(d, 'sw.js'), 'utf8')
  assert.equal(spawnSync(process.execPath, ['--check', path.join(d, 'sw.js')]).status, 0, 'sw.js parses')
  for (const s of ['assets/util-u1.js', 'shell.html', 'pk-pages', 'pk-assets', 'pk-images', 'SKIP_WAITING', 'networkTimeoutSeconds', '/shell.html']) assert.ok(sw.includes(s), 'sw.js names ' + s)
  assert.ok(!sw.includes('lazy-l1'), 'a lazy chunk is not precached')
  assert.ok(!/importScripts\(/.test(sw), 'the runtime is inlined: one file, no second request')
})

await ok('a tab open across a deploy: the next navigation activates the waiting worker and loads the address in full', async () => {
  const loads: string[] = []
  let activated = 0
  let waiting: any = null
  const take = makeTakeOver({ waiting: () => waiting, load: (a) => loads.push(a), timeout: 50 })
  assert.equal(take('/a/'), false, 'none waiting: the app draws the address')
  waiting = { activate: async () => { activated++ } }
  assert.equal(take('/b/'), true, 'one waiting: the navigation is taken')
  await new Promise((r) => setTimeout(r, 80))
  assert.equal(activated, 1)
  assert.deepEqual(loads, ['/b/'], 'loaded once, in full, at the address asked for')
  /* a worker that never answers: the address still loads, once */
  const loads2: string[] = []
  const stuck = makeTakeOver({ waiting: () => ({ activate: () => new Promise<void>(() => {}) }), load: (a) => loads2.push(a), timeout: 20 })
  stuck('/c/'); await new Promise((r) => setTimeout(r, 50))
  assert.deepEqual(loads2, ['/c/'])
})

await ok('turned off: sw.js clears the caches and unregisters, and nothing is precached', async () => {
  const d = build()
  const r = await writeServiceWorker(d, { enabled: false, log: () => {} })
  assert.equal(r.count, 0)
  const sw = fs.readFileSync(path.join(d, 'sw.js'), 'utf8')
  assert.equal(sw, REMOVER)
  assert.match(sw, /caches\.delete/)
  assert.match(sw, /registration\.unregister\(\)/)
  assert.ok(!/precache/i.test(sw))
  assert.equal(spawnSync(process.execPath, ['--check', path.join(d, 'sw.js')]).status, 0)
})

await ok('serviceWorker: true, false or absent; anything else refused', () => {
  assert.equal(serviceWorkerOf({}), true)
  assert.equal(serviceWorkerOf({ serviceWorker: true }), true)
  assert.equal(serviceWorkerOf({ serviceWorker: false }), false)
  assert.throws(() => serviceWorkerOf({ serviceWorker: 'off' }), /serviceWorker: "off" is not a setting/)
})

console.log(`service-worker: ${pass} passed${fail ? ', ' + fail + ' failed' : ''}`)
process.exit(fail ? 1 : 0)
