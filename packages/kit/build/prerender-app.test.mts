/*
 * The app's own pages as files (build/prerender-app.mjs): which links are addresses worth a file, and the shell
 * carrying a page's own head.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressOf, shellWithHead, appSeeds, keepAddress, experimentGuard, EXPERIMENT_GUARD_ID, ensureEveryAddress } from './prerender-app.mjs'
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

test('the A/B guard hides the baked page until the app draws, and lifts itself after three seconds', () => {
  const g = experimentGuard()
  assert.match(g, new RegExp('<style id="' + EXPERIMENT_GUARD_ID + '">#app\\{visibility:hidden\\}</style>'))
  assert.match(g, /setTimeout\(function\(\)\{var s=document\.getElementById\('pk-exp-hide'\);if\(s\)s\.remove\(\)\},3000\)/)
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
