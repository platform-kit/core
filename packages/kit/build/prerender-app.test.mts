/*
 * The app's own pages as files (build/prerender-app.mjs): which links are addresses worth a file, and the shell
 * carrying a page's own head.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressOf, shellWithHead, appSeeds, keepAddress, variantChooser, variantSwap, EXPERIMENT_GUARD_ID, ensureEveryAddress } from './prerender-app.mjs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const O = 'http://127.0.0.1:4173'

test("a link is an address of this site, without its query, hash or trailing slash", () => {
  assert.equal(addressOf('/community/coaching/', O), '/community/coaching')
  assert.equal(addressOf('/checkout/x?pay=card#top', O), '/checkout/x')
  assert.equal(addressOf(O + '/courses', O), '/courses')
  assert.equal(addressOf('courses', O), '/courses')
  assert.equal(addressOf('/', O), '/')
})

test('other sites, mail links, the admin, the API, build pages and files are not followed', () => {
  for (const h of ['https://cal.com/x', 'mailto:a@b.c', '/admin', '/admin/courses', '/api/content/x', '/v1/fn', '/__share/x', '/embed/comments', '/share/a.png', '/assets/a.js', '/sitemap.xml'])
    assert.equal(addressOf(h, O), null, h)
  assert.equal(addressOf('/apply/x', O), '/apply/x')
})

test("the shell keeps its body and takes the page's head", () => {
  const shell = '<!doctype html><html><head><title>Site</title><script type="module" src="/assets/a.js"></script></head><body><div id="app"></div></body></html>'
  const out = shellWithHead(shell, '<title>Checkout · Site</title><script type="module" src="/assets/a.js"></script><meta property="og:title" content="Checkout">')
  assert.match(out, /<head><title>Checkout · Site<\/title>.*og:title.*<\/head><body><div id="app"><\/div><\/body>/)
  assert.ok(!out.includes('<title>Site</title>'))
  assert.throws(() => shellWithHead('<html></html>', ''), /no <head>/)
})

test("the seeds are the app's fixed pages and the community's address", () => {
  assert.deepEqual(appSeeds('/community'), ['/app', '/account', '/billing', '/checkout', '/courses', '/community'])
  assert.equal(appSeeds(undefined).at(-1), '/feed')
})

test('a page that failed to bake gets the shell, and a page already written is kept', async () => {
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'pk-keep-'))
  assert.equal(await keepAddress(dist, '/content/articles/a', '<shell>'), true)
  assert.equal(await fs.readFile(path.join(dist, 'content/articles/a/index.html'), 'utf8'), '<shell>')
  await fs.mkdir(path.join(dist, 'pricing'), { recursive: true }); await fs.writeFile(path.join(dist, 'pricing/index.html'), '<baked>')
  assert.equal(await keepAddress(dist, '/pricing', '<shell>'), false)
  assert.equal(await fs.readFile(path.join(dist, 'pricing/index.html'), 'utf8'), '<baked>')
  await fs.rm(dist, { recursive: true, force: true })
})

/* the two page scripts, run as the browser runs them while it reads the page: a fake localStorage and document */
function browserWith(store: Record<string, string>) {
  const attrs: Record<string, string> = {}, written: string[] = [], removed: string[] = []
  const app = { innerHTML: '<built>' }
  const templates: Record<string, { innerHTML: string }> = { 'pk-variant-b': { innerHTML: '<b-variant>' } }
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v }, getAttribute: (k: string) => attrs[k] ?? null },
    write: (h: string) => { written.push(h) },
    getElementById: (id: string) => id === 'app' ? app : templates[id] || (id === EXPERIMENT_GUARD_ID && written.length ? { remove: () => removed.push(id) } : null),
  }
  const localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v } }
  const run = (tag: string) => new Function('document', 'localStorage', tag.replace(/^<script>|<\/script>$/g, ''))(document, localStorage)
  return { attrs, written, removed, app, run }
}
const TEST = { id: 'home', shown: 'a', variants: [{ key: 'a', weight: 0 }, { key: 'b', weight: 1 }] }

test('a new visitor is dealt a variant before the first paint, kept where decide() reads it, and shown at once', () => {
  const store: Record<string, string> = {}
  const b = browserWith(store)
  b.run(variantChooser(TEST))
  assert.equal(JSON.parse(store['dl.exp.v1']).home.variant, 'b', 'dealt by weight, kept alone where there is no mirror yet')
  assert.equal(b.attrs['data-pk-variant'], 'b')
  assert.match(b.written.join(''), new RegExp('<style id="' + EXPERIMENT_GUARD_ID + '">#app\\{visibility:hidden\\}</style>'))
  b.run(variantSwap())
  assert.equal(b.app.innerHTML, '<b-variant>', 'its markup is in place')
  assert.deepEqual(b.removed, [EXPERIMENT_GUARD_ID], 'and shown, with no timer')
  assert.doesNotMatch(variantChooser(TEST) + variantSwap(), /setTimeout/)
})

test('a returning visitor keeps their variant, read from the store mirror; the built one is left untouched', () => {
  const store: Record<string, string> = { 'dl.kv': JSON.stringify({ 'dl.theme': 'dark', 'dl.exp.v1': JSON.stringify({ home: { variant: 'a', at: 1 } }) }) }
  const b = browserWith(store)
  b.run(variantChooser(TEST)); b.run(variantSwap())
  assert.equal(b.attrs['data-pk-variant'], undefined)
  assert.equal(b.written.length, 0, 'nothing hidden')
  assert.equal(b.app.innerHTML, '<built>')
  assert.equal(JSON.parse(store['dl.kv'])['dl.theme'], 'dark', 'the mirror is left as it was')
})

test('every route ends with a page: a missing or empty one gets the shell, a baked one is kept', async () => {
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'pk-every-'))
  await fs.writeFile(path.join(dist, 'index.html'), '<home>')
  await fs.mkdir(path.join(dist, 'content/articles/empty'), { recursive: true }); await fs.writeFile(path.join(dist, 'content/articles/empty/index.html'), '')
  const r = await ensureEveryAddress(dist, ['/', '/content/articles/empty', '/content/articles/never-baked'], '<shell>')
  assert.deepEqual(r, { shelled: ['/content/articles/empty', '/content/articles/never-baked'], missing: [] })
  assert.equal(await fs.readFile(path.join(dist, 'index.html'), 'utf8'), '<home>')
  assert.equal(await fs.readFile(path.join(dist, 'content/articles/never-baked/index.html'), 'utf8'), '<shell>')
  await fs.rm(dist, { recursive: true, force: true })
})
