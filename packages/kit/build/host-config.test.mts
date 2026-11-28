/*
 * The host's rules (build/host-config.mjs, openspec: host-rules): the site's rules, each enabled module's addresses made
 * after the build to the shell, the host's fallback last; Netlify's file; Render's routes; and Render's API called with
 * the whole list, a refusal failing the build.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostsOf, hostHere, shellRoutesOf, hostRules, netlifyFile, renderRoutes, syncRender } from './host-config.mjs'
import { resolveModules } from './site.mjs'
import { readManifest } from './modules/manifest.mjs'

const RULES = [
  { source: '/api/content/*', to: '$SUPABASE_URL/functions/v1/content/:splat', status: 200, comment: 'the content API' },
  { source: '/v1/*', to: '$SUPABASE_URL/functions/v1/:splat', status: 200, comment: '' },
  { source: '/share/*', to: '$SUPABASE_URL/functions/v1/share-image?path=:splat', status: 200, comment: '' },
  { source: '/*', to: '/index.html', status: 200, comment: 'the app' },
]
const URL = 'https://abc.supabase.co'
const MODS = new Map<string, any>([
  ['store', { key: 'store', shellRoutes: ['/cart/*'] }],
  ['network', { key: 'network', shellRoutes: ['{community}/post/*', '/p/*'] }],
  ['docs', { key: 'docs', shellRoutes: [] }],
])

test('the hosts: HOST_CONFIG names them, Render wherever its key is set, an unknown name refuses', () => {
  assert.deepEqual(hostsOf({}), [])
  assert.deepEqual(hostsOf({ HOST_CONFIG: 'Netlify' }), ['netlify'])
  assert.deepEqual(hostsOf({ RENDER_API_KEY: 'k' }), ['render'])
  assert.deepEqual(hostsOf({ HOST_CONFIG: 'render', RENDER_API_KEY: 'k' }), ['render'])
  assert.throws(() => hostsOf({ HOST_CONFIG: 'vercel' }), /not a host this writes for/)
})

test('every build lists the rules for the host it runs on: the one HOST_CONFIG names, else Netlify on Netlify, else Render', () => {
  assert.equal(hostHere({ HOST_CONFIG: 'netlify' }), 'netlify')
  assert.equal(hostHere({ NETLIFY: 'true' }), 'netlify')
  assert.equal(hostHere({ RENDER: 'true' }), 'render')
  assert.equal(hostHere({}), 'render')
})

test("a module's addresses made after the build come with it, {community} filled, and go with it", () => {
  assert.deepEqual(shellRoutesOf(MODS, {}, '/community'), ['/cart/*', '/community/post/*', '/p/*'])
  assert.deepEqual(shellRoutesOf(MODS, { store: false }, '/community/'), ['/community/post/*', '/p/*'])
  assert.deepEqual(shellRoutesOf(MODS, { network: false }), ['/cart/*'])
})

test('a manifest refuses a shellRoutes pattern that is not an address pattern', () => {
  const base = { key: 'x', what: 'x', static: true, git: true, cloud: true }
  assert.deepEqual(readManifest({ ...base, shellRoutes: ['/x/*', '{community}/y/*'] }).manifest!.shellRoutes, ['/x/*', '{community}/y/*'])
  assert.match(readManifest({ ...base, shellRoutes: ['x/*'] }).faults.join(), /shellRoutes/)
  assert.match(readManifest({ ...base, shellRoutes: ['/x'] }).faults.join(), /shellRoutes/)
})

test("the site's own pages need /v1 alone; an outside tool's API shape only where the site serves it; /share never", () => {
  const own = RULES
  assert.deepEqual(hostRules(own, ['/p/*'], 'render').map((r) => r.source), ['/v1/*', '/p/*', '/*'])
  assert.deepEqual(hostRules(own, ['/p/*'], 'render', { apis: true }).map((r) => r.source), ['/api/content/*', '/v1/*', '/p/*', '/*'])
})

test("the order: the site's rules, the shell's addresses, the host's fallback last", () => {
  const render = hostRules(RULES, ['/spaces/*', '/p/*'], 'render', { apis: true })
  assert.deepEqual(render.map((r) => r.source), ['/api/content/*', '/v1/*', '/spaces/*', '/p/*', '/*'])
  assert.equal(render[2].to, '/shell.html')
  assert.equal(render.at(-1)!.to, '/*/index.html')
  assert.equal(hostRules(RULES, [], 'netlify').at(-1)!.to, '/shell.html')
  assert.equal(hostRules(RULES, ['/v1/*'], 'render').filter((r) => r.source === '/v1/*').length, 1)
})

test("Netlify's file and Render's routes carry the address and each host's wildcard", () => {
  const text = netlifyFile(hostRules(RULES, ['/p/*'], 'netlify', { apis: true }), URL)
  assert.match(text, /\/api\/content\/\* https:\/\/abc\.supabase\.co\/functions\/v1\/content\/:splat 200/)
  assert.match(text, /\/p\/\* \/shell\.html 200\n.*\n?\/\* \/shell\.html 200\n$/)
  const routes = renderRoutes(hostRules(RULES, ['/p/*'], 'render', { apis: true }), URL)
  assert.equal(routes[0].destination, 'https://abc.supabase.co/functions/v1/content/*')
  assert.equal(routes[1].destination, 'https://abc.supabase.co/functions/v1/*')
  assert.deepEqual(routes.at(-1), { type: 'rewrite', source: '/*', destination: '/*/index.html' })
})

test("Render's API gets the whole list in order, and a refusal fails with Render's answer", async () => {
  const routes = renderRoutes(hostRules(RULES, ['/p/*'], 'render', { apis: true }), URL)
  const calls: any[] = []
  const ok: any = async (url: string, init: any) => { calls.push({ url, init }); return { ok: true, status: 200, text: async () => '[]' } }
  assert.equal(await syncRender(routes, { key: 'rnd_k', service: 'srv-1', fetcher: ok }), routes.length)
  assert.equal(calls[0].url, 'https://api.render.com/v1/services/srv-1/routes')
  assert.equal(calls[0].init.method, 'PUT')
  assert.equal(calls[0].init.headers.authorization, 'Bearer rnd_k')
  assert.deepEqual(JSON.parse(calls[0].init.body), routes)
  const no: any = async () => ({ ok: false, status: 401, text: async () => 'unauthorized' })
  await assert.rejects(syncRender(routes, { key: 'bad', service: 'srv-1', fetcher: no }), /Render refused the rules \(401\): unauthorized/)
  await assert.rejects(syncRender(routes, { key: 'k', service: '', fetcher: ok }), /RENDER_SERVICE_ID/)
})

test("the kit's modules declare their addresses: spaces, the network's posts and people, courses' certificates, the store's carts", () => {
  const shell = shellRoutesOf(resolveModules(), {}, '/community')
  for (const s of ['/spaces/*', '/community/post/*', '/p/*', '/certificates/*', '/cart/*']) assert.ok(shell.includes(s), s + ' in ' + shell.join(' '))
})

test('the pictures a baked page names: the function\'s address or the file\'s, whole or from the root, the default left alone', async () => {
  const { sharePicturesIn } = await import('./share-images.mjs')
  const html = '<meta property="og:image" content="https://x.net/v1/share-image/pages/pricing.png"><meta name="twitter:image" content="https://abc.supabase.co/functions/v1/share-image/pages/pricing.png"><meta property="og:image" content="/share/books/a.png"><meta content="https://x.net/share/default.png"><meta content="/img/a.png">'
  assert.deepEqual(sharePicturesIn(html), [
    { raw: 'https://x.net/v1/share-image/pages/pricing.png', file: 'pages/pricing.png' },
    { raw: 'https://abc.supabase.co/functions/v1/share-image/pages/pricing.png', file: 'pages/pricing.png' },
    { raw: '/share/books/a.png', file: 'books/a.png' },
  ])
})
