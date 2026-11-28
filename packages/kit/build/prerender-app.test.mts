/*
 * The app's own pages as files (build/prerender-app.mjs): which links are addresses worth a file, and the shell
 * carrying a page's own head.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressOf, shellWithHead, appSeeds } from './prerender-app.mjs'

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
