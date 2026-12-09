/*
 * Dev follows the same rules (openspec: serve-with-nginx): a real Vite dev server with the kit's rules plugin
 * (vite/served-rules.mts), a stand-in backend, and a rule list as the build would write it. A rule reaches the backend
 * as the served site would, a missing file answers 404 and never the app, a file wins over a rule, a redirect redirects,
 * and every other address gets the app. `--without` runs the same requests with no plugin, to show what it changes.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createServer } from 'vite'
import { servedRulesDev, matchRule } from '../vite/served-rules.mjs'
import { freePort } from './nginx.mjs'

const WITHOUT = process.argv.includes('--without')
let n = 0, bad = 0
const t = async (name: string, fn: () => Promise<void> | void) => { n++; try { await fn(); console.log('  ✓ ' + name) } catch (e: any) { bad++; console.log('  ✖ ' + name + '\n    ' + String(e.message || e).split('\n').slice(0, 6).join('\n    ')) } }

/* the backend: answers with what it was asked */
const backendPort = await freePort()
const backend = http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ backend: true, url: req.url, host: req.headers.host })) })
await new Promise<void>((r) => backend.listen(backendPort, '127.0.0.1', () => r()))

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-dev-rules-'))
fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>the app</title><div id="app"></div>')
fs.mkdirSync(path.join(root, 'public', 'api', 'tool'), { recursive: true })
fs.writeFileSync(path.join(root, 'public', 'api', 'tool', 'static.json'), '{"file":true}')
fs.writeFileSync(path.join(root, 'public', 'robots.txt'), 'User-agent: *')

/* as the build's merged list: the site's rule first, a kit proxy, a redirect, the app */
const RULES = [
  { source: '/api/tool/*', to: '$SUPABASE_URL/functions/v1/site-tool/:splat', status: 200 },
  { source: '/v1/*', to: '$SUPABASE_URL/functions/v1/:splat', status: 200 },
  { source: '/old-pricing', to: '/pricing', status: 301 },
  { source: '/*', to: '/shell.html', status: 200 },
]

const port = await freePort()
const server = await createServer({
  root, configFile: false, logLevel: 'silent', appType: 'spa',
  server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  plugins: WITHOUT ? [] : [servedRulesDev({ root, publicDir: path.join(root, 'public'), load: async () => RULES, backend: () => 'http://127.0.0.1:' + backendPort })],
})
await server.listen()
const base = 'http://127.0.0.1:' + port
const get = (p: string, accept = '*/*') => fetch(base + p, { redirect: 'manual', headers: { accept } })

await t('the matcher: a splat by its prefix, an exact source, never the fallback', () => {
  assert.equal(matchRule(RULES, '/api/tool/a/b')!.splat, 'a/b')
  assert.equal(matchRule(RULES, '/old-pricing')!.rule.status, 301)
  assert.equal(matchRule(RULES, '/anything'), null)
})
await t('a rule in dev: /api/tool/x reaches the function on the stack, as the served site would', async () => {
  const r = await get('/api/tool/x?y=1')
  assert.equal(r.status, 200)
  const body = await r.json()
  assert.equal(body.url, '/functions/v1/site-tool/x?y=1'); assert.equal(body.host, '127.0.0.1:' + backendPort)
})
await t('the backend\'s own address: /v1/… is proxied too', async () => {
  assert.equal((await (await get('/v1/reader-content')).json()).url, '/functions/v1/reader-content')
})
await t('a file wins over a rule', async () => {
  assert.equal(await (await get('/api/tool/static.json')).text(), '{"file":true}')
})
await t('a missing file in dev: 404, never the app', async () => {
  const r = await get('/assets/none.js')
  assert.equal(r.status, 404); assert.doesNotMatch(await r.text(), /the app/)
})
await t('a redirect rule redirects', async () => {
  const r = await get('/old-pricing')
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/pricing')
})
await t('any other address gets the app', async () => {
  const r = await get('/community/post/abc', 'text/html')
  assert.equal(r.status, 200); assert.match(await r.text(), /the app/)
})
await t('a file of the site is served as ever', async () => {
  assert.equal(await (await get('/robots.txt')).text(), 'User-agent: *')
})

await server.close(); backend.close(); fs.rmSync(root, { recursive: true, force: true })
console.log(`\nnginx-dev${WITHOUT ? ' (without the plugin)' : ''}: ${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
