/*
 * THE RESPONSE HEADERS (openspec: caching): each header scenario of openspec/changes/cache-and-service-worker/specs/
 * caching/spec.md — the kit's list, a site's merged over it, a line that is no header refused, nginx's locations
 * answered per path, Render's entries sent in order — on the functions of build/headers.mts, with no host.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseHeaders, mergeHeaders, headersAt, headersText, headersFor, kitHeaders, nginxHeaderLocations, syncRenderHeaders } from './headers.mjs'
import { nginxConfig } from './nginx.mjs'

let pass = 0, fail = 0
const ok = async (name: string, fn: () => unknown) => { try { await fn(); pass++ } catch (e: any) { fail++; console.log('  FAIL ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    ')) } }
const cc = (list: any, url: string) => (headersFor(list, url).find(([n]) => n.toLowerCase() === 'cache-control') || [])[1]

const KIT = kitHeaders()

await ok('the defaults: hashed files a year, the worker and build.json never kept, a page revalidated', () => {
  assert.equal(cc(KIT, '/assets/index-abc.js'), 'public, max-age=31536000, immutable')
  assert.equal(cc(KIT, '/_fonts/x.woff2'), 'public, max-age=31536000, immutable')
  assert.equal(cc(KIT, '/sw.js'), 'no-cache')
  assert.equal(cc(KIT, '/build.json'), 'no-cache')
  assert.equal(cc(KIT, '/pricing/'), 'public, max-age=0, must-revalidate')
  assert.equal(KIT[KIT.length - 1].path, '/*')
})

await ok('a site adds and overrides', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-headers-'))
  fs.writeFileSync(path.join(dir, '_headers'), '# the site\n/images/*\n  Cache-Control: public, max-age=86400\n/*\n  cache-control: no-store\n')
  const list = headersAt(dir)
  assert.equal(cc(list, '/pricing/'), 'no-store')
  assert.equal(cc(list, '/images/a.png'), 'public, max-age=86400')
  assert.equal(cc(list, '/assets/a.js'), 'public, max-age=31536000, immutable')
  const paths = list.map((r) => r.path)
  assert.equal(paths[paths.length - 1], '/*')
  assert.ok(paths.indexOf('/images/*') > paths.indexOf('/assets/*'), 'the site\'s new path follows the kit\'s')
  assert.equal(list.find((r) => r.path === '/*')!.headers.filter(([n]) => n.toLowerCase() === 'cache-control').length, 1, 'one Cache-Control on /*, the site\'s')
  /* the text written to dist/_headers reads back as the same list */
  assert.deepEqual(parseHeaders(headersText(list)), list)
})

await ok('a line that is not a header stops the build, naming the file and the line', () => {
  assert.throws(() => parseHeaders('/a/*\n  Cache-Control public\n', '_headers'), /_headers:2/)
  assert.throws(() => parseHeaders('  X-Orphan: 1\n', '_headers'), /_headers:1/)
})

await ok('nginx: each path its headers, the pages the catch-all\'s', () => {
  const locs = nginxHeaderLocations(KIT).join('\n')
  assert.match(locs, /location \^~ \/assets\/ \{ add_header Cache-Control "public, max-age=31536000, immutable"; try_files \$uri =404; \}/)
  assert.match(locs, /location = \/sw\.js \{ add_header Cache-Control "no-cache";/)
  const conf = nginxConfig({ rules: [{ source: '/*', to: '/shell.html', status: 200, comment: '' }], root: '/srv', backend: '', port: 80 })
  assert.match(conf, /location \/ \{ add_header Cache-Control "public, max-age=0, must-revalidate"; try_files \$uri \$uri\/index\.html \/shell\.html; \}/)
  assert.ok(!/expires 1y/.test(conf))
  assert.ok(!/ always;/.test(conf), 'an error answer carries no header: a 404 under /assets/ is never kept a year')
})

await ok('Render: one entry per path and header, in order, to the service\'s headers', async () => {
  const sent: any[] = []
  const fetcher: any = async (url: string, init: any) => { sent.push({ url, init }); return new Response('[]', { status: 200 }) }
  const n = await syncRenderHeaders(KIT, { key: 'k', service: 'srv-1', api: 'https://render.invalid/v1', fetcher })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, 'https://render.invalid/v1/services/srv-1/headers')
  assert.equal(sent[0].init.method, 'PUT')
  const body = JSON.parse(sent[0].init.body)
  assert.equal(body.length, n)
  assert.deepEqual(body[0], { path: KIT[0].path, name: KIT[0].headers[0][0], value: KIT[0].headers[0][1] })
  assert.equal(body[body.length - 1].path, '/*')
  const refused: any = async () => new Response('no', { status: 404 })
  await assert.rejects(syncRenderHeaders(KIT, { key: 'k', service: 's', fetcher: refused }), /404/)
})

console.log(`headers: ${pass} passed${fail ? ', ' + fail + ' failed' : ''}`)
process.exit(fail ? 1 : 0)
