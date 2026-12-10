/* Serving a site with nginx (openspec: serve-with-nginx). Under Node: the output _redirects — the kit's rules merged
   with a site's own, the site's winning — and the configuration generated from it. Then the configuration itself, run
   by the official nginx image in Docker over a stand-in build, with a stand-in backend: a prebuilt page at its clean
   address with no redirect, an address the build did not write as the shell, a missing file as 404, /v1/ and a site's
   proxy rule reaching the backend, the port from PORT. Skipped when Docker is down;
   NGINX_TEST=0 skips it. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { parseRedirects } from './rewrites.mjs'
import { outputRules, outputRedirects, nginxConfig, startNginx, checkServed, freePort } from './nginx.mjs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

const note = (m: string) => console.log('nginx: ' + m)
if (process.env.NGINX_TEST === '0') { note('skipped (NGINX_TEST=0)'); process.exit(0) }
let pass = 0, fail = 0
const ok = async (name: string, fn: any) => { try { await fn(); pass++ } catch (e: any) { fail++; console.log('  FAIL ' + name + '\n    ' + String(e?.message || e).split('\n').join('\n    ')) } }

const KIT = parseRedirects(`/api/forms/*  $SUPABASE_URL/functions/v1/forms-api/:splat  200
/v1/*  $SUPABASE_URL/functions/v1/:splat  200
/*  /index.html  200
`)
const SITE = parseRedirects(`# the site's own
/api/forms/*  $SUPABASE_URL/functions/v1/site-forms/:splat  200
/api/tool/*  $SUPABASE_URL/functions/v1/tool/:splat  200
`)

await ok('a site without its own rules gets the kit\'s, ending with the shell', () => {
  const r = outputRules(KIT, [], {}, { apis: true })
  assert.deepEqual(r.map((x: any) => x.source), ['/api/forms/*', '/v1/*', '/*'])
  assert.equal(r.at(-1)!.to, '/shell.html')
})
await ok('a site rule that names a kit rule\'s address replaces it', () => {
  const r = outputRules(KIT, SITE, {}, { apis: true })
  assert.equal(r.find((x: any) => x.source === '/api/forms/*')!.to, '$SUPABASE_URL/functions/v1/site-forms/:splat')
  assert.ok(r.some((x: any) => x.source === '/api/tool/*'))
  assert.equal(r.at(-1)!.source, '/*')
})
await ok('the output file is Netlify\'s format with the backend filled in', () => {
  const t = outputRedirects(outputRules(KIT, SITE, {}, { apis: true }), 'https://abc.example.co')
  assert.match(t, /^\/api\/forms\/\* https:\/\/abc\.example\.co\/functions\/v1\/site-forms\/:splat 200$/m)
  assert.match(t, /^\/\* \/shell\.html 200$/m)
  assert.doesNotMatch(t, /\$SUPABASE_URL/)
})
const conf = (port = 8080) => nginxConfig({ rules: outputRules(KIT, SITE, {}, { apis: true }), root: '/srv/site', backend: 'http://backend:9000', port })
await ok('the configuration serves the file, else the folder\'s page, else the shell, and never redirects', () => {
  const c = conf()
  assert.match(c, /try_files \$uri \$uri\/index\.html \/shell\.html;/)
  assert.match(c, /absolute_redirect off;/)
  assert.match(c, /port_in_redirect off;/)
  assert.match(c, /listen 8080;/)
})
await ok('the configuration names no hosting vendor', () => assert.doesNotMatch(conf(), /render|netlify|vercel|fly\.io|railway|heroku|digitalocean/i))
await ok('a rule nginx cannot express stops it, naming the rule', () => {
  assert.throws(() => nginxConfig({ rules: [...KIT.slice(0, 2), { source: '/old/:id', to: '/new/:id', status: 301, comment: '' }, { ...KIT[2], to: '/shell.html' }], root: '/x', backend: 'http://b', port: 80 }), /\/old\/:id/)
})

await ok('a redirect rule is a redirect', () => {
  const c = nginxConfig({ rules: [{ source: '/old/*', to: '/new/:splat', status: 301, comment: '' }, KIT[2]].map((r: any) => r.source === '/*' ? { ...r, to: '/shell.html' } : r), root: '/x', backend: 'http://b', port: 80 })
  assert.match(c, /rewrite \^\/old\/\(\.\*\)\$ \/new\/\$1 permanent;/)
})

/* the configuration run by nginx */
const docker = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0
if (!docker) { note(`${pass} passed${fail ? ', ' + fail + ' failed' : ''} — the served result skipped (Docker is not running)`); process.exit(fail ? 1 : 0) }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-nginx-'))
const site = path.join(dir, 'site'); fs.mkdirSync(path.join(site, 'pricing'), { recursive: true }); fs.mkdirSync(path.join(site, 'assets'))
fs.writeFileSync(path.join(site, 'index.html'), '<html data-prerendered>home</html>')
fs.writeFileSync(path.join(site, 'pricing', 'index.html'), '<html data-prerendered>pricing</html>')
fs.writeFileSync(path.join(site, 'shell.html'), '<html>shell</html>')
fs.writeFileSync(path.join(site, 'assets', 'app-abc123.js'), 'js')
fs.writeFileSync(path.join(dir, 'backend.mjs'), `import('node:http').then(h=>h.createServer((q,s)=>{s.setHeader('content-type','text/plain');s.end('backend '+q.url+' host='+q.headers.host)}).listen(9000))`)
const net = 'pk-nginx-' + process.pid
const run = (args: string[]) => spawnSync('docker', args, { encoding: 'utf8' })
const PORT = 8181
fs.writeFileSync(path.join(dir, 'nginx.conf'), nginxConfig({ rules: outputRules(KIT, SITE, {}, { apis: true }), root: '/srv/site', backend: 'http://backend:9000', port: PORT }))
try {
  run(['network', 'create', net])
  const b = run(['run', '-d', '--rm', '--name', net + '-backend', '--network', net, '--network-alias', 'backend', '-v', dir + ':/w:ro', 'node:22-bookworm-slim', 'node', '/w/backend.mjs'])
  const n = run(['run', '-d', '--rm', '--name', net + '-nginx', '--network', net, '-p', '127.0.0.1::' + PORT, '-v', site + ':/srv/site:ro', '-v', path.join(dir, 'nginx.conf') + ':/etc/nginx/nginx.conf:ro', 'nginx:1.30'])
  if (b.status || n.status) throw new Error('docker run: ' + b.stderr + n.stderr)
  const hostPort = run(['port', net + '-nginx', String(PORT)]).stdout.trim().split(':').pop()
  const base = 'http://127.0.0.1:' + hostPort
  const get = async (p: string) => { for (let i = 0; ; i++) { try { const r = await fetch(base + p, { redirect: 'manual' }); return { status: r.status, type: r.headers.get('content-type') || '', cache: r.headers.get('cache-control') || '', body: await r.text() } } catch (e) { if (i > 40) throw e; await new Promise((s) => setTimeout(s, 250)) } } }
  /* the stand-in backend up before the checks (nginx answers 502 until it listens) */
  for (let i = 0; i < 80 && (await get('/v1/ready')).status === 502; i++) await new Promise((s) => setTimeout(s, 250))
  await ok('a prebuilt page at its clean address, with no redirect', async () => { const r = await get('/pricing'); assert.equal(r.status, 200); assert.match(r.type, /text\/html/); assert.match(r.body, /data-prerendered>pricing/) })
  await ok('the home page', async () => { const r = await get('/'); assert.equal(r.status, 200); assert.match(r.body, /home/) })
  await ok('an address the build did not write is the shell', async () => { const r = await get('/community/post/abc'); assert.equal(r.status, 200); assert.match(r.body, /shell/) })
  await ok('a missing file is 404, never the shell', async () => { const r = await get('/assets/none.js'); assert.equal(r.status, 404); assert.doesNotMatch(r.body, /shell/) })
  await ok('a hashed file is kept for a year', async () => { const r = await get('/assets/app-abc123.js'); assert.equal(r.status, 200); assert.match(r.cache, /immutable/) })
  await ok('a page is revalidated', async () => { const r = await get('/pricing'); assert.match(r.cache, /max-age=0, must-revalidate/) })
  await ok('/v1/ reaches the backend, with its host', async () => { const r = await get('/v1/hello?x=1'); assert.equal(r.status, 200); assert.match(r.body, /^backend \/functions\/v1\/hello\?x=1 host=backend:9000$/) })
  await ok('the site\'s rule replaces the kit\'s in nginx', async () => { const r = await get('/api/forms/a'); assert.match(r.body, /^backend \/functions\/v1\/site-forms\/a /) })
  await ok('a site\'s own new rule', async () => { const r = await get('/api/tool/z'); assert.match(r.body, /^backend \/functions\/v1\/tool\/z /) })
  await ok('a prebuilt file wins over a rule', async () => { fs.mkdirSync(path.join(site, 'api', 'tool'), { recursive: true }); fs.writeFileSync(path.join(site, 'api', 'tool', 'file.json'), '{"file":1}'); const r = await get('/api/tool/file.json'); assert.match(r.body, /"file":1/) })
  await ok('nginx listens on the port it was given', async () => assert.ok(Number(hostPort) > 0))
} finally {
  run(['rm', '-f', net + '-nginx', net + '-backend']); run(['network', 'rm', net]); fs.rmSync(dir, { recursive: true, force: true })
}

/* the check, over a build served by platformkit serve's own runner (Docker here: this machine has no nginx) */
{
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-serve-')), dist = path.join(d, 'dist')
  fs.mkdirSync(path.join(dist, 'pricing'), { recursive: true })
  fs.writeFileSync(path.join(dist, 'index.html'), '<html data-prerendered>home</html>')
  fs.writeFileSync(path.join(dist, 'pricing', 'index.html'), '<html data-prerendered>pricing</html>')
  fs.writeFileSync(path.join(dist, 'shell.html'), '<html>shell</html>')
  const api = http.createServer((q, s) => { s.end('functions ' + q.url) }); await new Promise<void>((r) => api.listen(0, '127.0.0.1', () => r()))
  const apiPort = (api.address() as any).port
  fs.writeFileSync(path.join(dist, '_redirects'), outputRedirects(outputRules(KIT, [], {}, { apis: true }), 'http://127.0.0.1:' + apiPort))
  const port = await freePort()
  const s = startNginx({ dist, port, nginx: { kind: 'docker' }, project: d, stdio: 'ignore' })
  try {
    await ok('the check passes a build served as production serves it', async () => assert.deepEqual(await checkServed(s.url, dist, { wait: 60000 }), []))
    await ok('the check names a backend that cannot be reached', async () => {
      await new Promise((r) => api.close(r))
      const faults = await checkServed(s.url, dist)
      assert.ok(faults.some((f: string) => f.startsWith('/v1/ did not reach the backend')), faults.join('; '))
    })
  } finally { s.stop(); api.close(); fs.rmSync(d, { recursive: true, force: true }) }
}

/* THE NOT-FOUND PAGE THROUGH THE SERVED RESULT, over a real build: the demo's dist (platformkit build in sites/demo), served
   as production serves it and opened in a browser at an address that is no page. Skipped, with a note, where that site
   has not been built. */
{
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
  const dist = path.join(repo, 'sites', 'demo', 'dist')
  if (!fs.existsSync(path.join(dist, 'shell.html')) || !fs.existsSync(path.join(dist, '_redirects'))) note('the not-found page over a real build: skipped — build sites/demo first (platformkit build)')
  else {
    const port = await freePort()
    /* a stand-in backend: nginx resolves a proxy's host as it starts, and the page never reaches it (below) */
    const api = http.createServer((q, s) => { s.statusCode = 503; s.end() }); await new Promise<void>((r) => api.listen(0, '127.0.0.1', () => r()))
    const backend = 'http://127.0.0.1:' + (api.address() as any).port
    const s = startNginx({ dist, port, nginx: { kind: 'docker' }, project: fs.mkdtempSync(path.join(os.tmpdir(), 'pk-nf-')), stdio: 'ignore', env: { ...process.env, SUPABASE_URL: backend, VITE_SUPABASE_URL: backend } })
    try {
      for (let i = 0; i < 100; i++) { try { await fetch(s.url + '/'); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
      const { chromium } = await import('playwright')
      const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
      try {
        const p = await b.newPage()
        /* the page alone: nothing leaves it — not the backend the build was made against, not /v1/ through nginx */
        await p.route('**/*', (route) => { const u = new URL(route.request().url()); return u.origin === s.url && !u.pathname.startsWith('/v1/') ? route.continue() : route.abort() })
        const r = await p.goto(s.url + '/no/such/page', { waitUntil: 'networkidle', timeout: 60000 })
        await p.waitForSelector('h1', { timeout: 30000 })
        await ok('a wrong address on the served site: answered with the app', () => assert.equal(r && r.status(), 200))
        await ok('…which shows the not-found page at that address', async () => {
          assert.match(String(await p.locator('h1').first().textContent()), /not the page you.re looking for/i)
          assert.equal(new URL(p.url()).pathname, '/no/such/page')
        })
        await ok('…and tells search engines not to index it', async () => assert.match(String(await p.locator('meta[name="robots"]').getAttribute('content')), /noindex/))
      } finally { await b.close() }
    } finally { s.stop(); api.close() }
  }
}

/* the pinned nginx, installed without root into a plain Linux runtime that has none, on both architectures */
{
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
  for (const platform of ['linux/amd64', 'linux/arm64']) {
    const r = spawnSync('docker', ['run', '--rm', '--platform', platform, '--user', 'node', '-v', repo + ':/repo:ro', '-w', '/repo', 'node:22-bookworm-slim',
      'node', '--import', './packages/kit/build/workspace-ts.mjs', 'packages/kit/build/nginx-install.fixture.mts'], { encoding: 'utf8', timeout: 400000 })
    const line = (r.stdout || '').split('\n').find((l) => l.startsWith('RESULT ')) || ''
    const out = line ? JSON.parse(line.slice(7)) : { error: (r.stderr || '').slice(-400) }
    await ok(platform + ': the pinned nginx is installed and serves the build', () => { assert.equal(out.error, undefined, out.error); assert.equal(out.kind, 'pinned'); assert.notEqual(out.user, 0); assert.deepEqual(out.faults, []) })
    await ok(platform + ': a download that does not match its checksum installs nothing', () => { assert.match(out.bad || '', /does not match its recorded checksum/); assert.equal(out.badEmpty, true) })
  }
}

note(`${pass} passed${fail ? ', ' + fail + ' failed' : ''}`)
process.exit(fail ? 1 : 0)
