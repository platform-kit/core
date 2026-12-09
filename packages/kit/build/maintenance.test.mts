/*
 * MAINTENANCE MODE (openspec: maintenance-mode). The pause every function meets in serve() while the deploy changes the
 * backend, the file the deploy keeps for it, and the webhook declarations that let a sender who never retries through.
 *
 *   node --import=./build/workspace-ts.mjs build/maintenance.test.mts
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = fileURLToPath(new URL('..', import.meta.url))
let failed = 0
const t = async (name: string, fn: () => unknown) => {
  try { await fn(); console.log(`  ✔ ${name}`) } catch (e: any) { failed++; console.log(`  ✖ ${name}\n      ${e?.message || e}`) }
}

/* serve() as the runtime starts it: Deno.serve stood in for, the handler it was given called directly */
const env: Record<string, string> = { SUPABASE_URL: 'http://stack.test', SUPABASE_SERVICE_ROLE_KEY: 'service-key' }
let handed: any = null
;(globalThis as any).Deno = { serve: (h: any) => { handed = h }, env: { get: (k: string) => env[k] } }
let file: any = null
let reads = 0
const realFetch = globalThis.fetch
globalThis.fetch = (async (url: any, init?: any) => {
  if (String(url).includes('/storage/v1/object/authenticated/deploy/maintenance.json')) {
    reads++
    if (file === 'broken') return new Response('nope', { status: 500 })
    return file ? new Response(JSON.stringify(file), { status: 200 }) : new Response('{}', { status: 404 })
  }
  return realFetch(url, init)
}) as any

const serveMod: any = await import('../supabase/functions/_shared/serve.ts')
const maintenance: any = await (async () => { try { return await import('../supabase/functions/_shared/maintenance.ts') } catch { return null } })()
const started = (opts?: any) => {
  let ran = 0
  serveMod.serve(async () => { ran++; return new Response('{"ok":true}', { status: 200 }) }, opts)
  const h = handed
  return { call: async (req: Request) => ({ res: await h(req, {}), ran }), get ran() { return ran } }
}
const call = (headers: Record<string, string> = {}, method = 'POST') =>
  new Request('http://stack.test/functions/v1/form', { method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'POST' ? '{}' : undefined })
const fresh = () => { maintenance?.forget?.(); reads = 0 }
const now = () => new Date().toISOString()

console.log('Functions pause while the backend changes')
await t('a call during the backend step: 503 deploying, Retry-After, CORS, its own code does not run', async () => {
  fresh(); file = { deploying: true, build: 'b2', at: now() }
  const fn = started()
  const r = await fn.call(call({ Authorization: 'Bearer a-visitor' }))
  assert.equal(r.res.status, 503)
  assert.deepEqual(await r.res.json(), { error: 'deploying' })
  assert.equal(r.res.headers.get('Retry-After'), '15')
  assert.equal(r.res.headers.get('Access-Control-Allow-Origin'), '*')
  assert.equal(fn.ran, 0)
})
await t("the deploy's own calls: the service key goes through", async () => {
  fresh(); file = { deploying: true, at: now() }
  const fn = started()
  assert.equal((await fn.call(call({ Authorization: 'Bearer service-key' }))).res.status, 200)
  const jwt = 'x.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.y'
  assert.equal((await fn.call(call({ Authorization: `Bearer ${jwt}` }))).res.status, 200)
  assert.equal(fn.ran, 2)
})
await t('after the backend step: every call goes through', async () => {
  fresh(); file = { deploying: false, at: now() }
  assert.equal((await started().call(call())).res.status, 200)
})
await t('turned off (no file written): every call goes through', async () => {
  fresh(); file = null
  assert.equal((await started().call(call())).res.status, 200)
})
await t('OPTIONS is answered as before', async () => {
  fresh(); file = { deploying: true, at: now() }
  const fn = started()
  assert.equal((await fn.call(call({}, 'OPTIONS'))).res.status, 200)
})
await t('the file is kept 5 seconds: two calls, one read', async () => {
  fresh(); file = { deploying: true, at: now() }
  const fn = started()
  await fn.call(call()); await fn.call(call())
  assert.equal(reads, 1)
})

console.log('Nothing stays paused')
await t('a deploy that dies: last refreshed more than 10 minutes ago, every call goes through', async () => {
  fresh(); file = { deploying: true, at: new Date(Date.now() - 11 * 60_000).toISOString() }
  assert.equal((await started().call(call())).res.status, 200)
})
await t('a slow but healthy deploy: refreshed 9 minutes ago, still paused', async () => {
  fresh(); file = { deploying: true, at: new Date(Date.now() - 9 * 60_000).toISOString() }
  assert.equal((await started().call(call())).res.status, 503)
})
await t('the file cannot be read: every call goes through', async () => {
  fresh(); file = 'broken'
  assert.equal((await started().call(call())).res.status, 200)
})

console.log('Webhooks are not lost')
await t('a sender that retries is paused', async () => {
  fresh(); file = { deploying: true, at: now() }
  assert.equal((await started({ webhook: { sender: 'Stripe', retries: true } }).call(call())).res.status, 503)
})
await t('a sender that does not retry is handled', async () => {
  fresh(); file = { deploying: true, at: now() }
  const fn = started({ webhook: { sender: 'Cal.com', retries: false } })
  assert.equal((await fn.call(call())).res.status, 200)
  assert.equal(fn.ran, 1)
})
await t('a sender decided per request (one function, several senders)', async () => {
  fresh(); file = { deploying: true, at: now() }
  const fn = started({ webhook: { sender: 'social', retries: (req: Request) => new URL(req.url).searchParams.get('provider') === 'instagram' } })
  const at = (p: string) => new Request(`http://stack.test/functions/v1/social-webhook?provider=${p}`, { method: 'POST', body: '{}' })
  assert.equal((await fn.call(at('instagram'))).res.status, 503)
  assert.equal((await fn.call(at('managed'))).res.status, 200)
})

/* every function that receives a webhook says who sends it and whether they retry */
await t('every webhook function declares its sender and whether it retries', () => {
  const dirs = [path.join(KIT, 'supabase/functions'), ...fs.readdirSync(path.join(KIT, 'modules')).map((m) => path.join(KIT, 'modules', m, 'functions'))]
  const bad: string[] = []
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue
    for (const d of fs.readdirSync(dir)) {
      const f = path.join(dir, d, 'index.ts')
      if (!/webhook/.test(d) || !fs.existsSync(f)) continue
      const s = fs.readFileSync(f, 'utf8')
      if (/^import '\.\.\/[a-z0-9-]+\/index\.ts';?\s*$/m.test(s.replace(/\/\*[\s\S]*?\*\//g, '').trim())) continue
      if (!/webhook:\s*\{\s*sender:\s*'[^']+',\s*retries:/.test(s)) bad.push(path.relative(KIT, f))
    }
  }
  assert.deepEqual(bad, [])
})

/* the deploy's half: written before the backend step, refreshed before each part, cleared at the end */
console.log("The deploy's file")
const deployMod: any = await (async () => { try { return await import('./maintenance.mts') } catch { return null } })()
const writes: any[] = []
const fakeFetch = (async (url: any, init: any) => { writes.push({ url: String(url), method: init.method, headers: init.headers, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }) }) as any
const opts = (extra: any = {}) => ({ url: 'https://p.example.co', key: 'service-key', build: 'b2', fetch: fakeFetch, log: () => {}, env: {}, ...extra })
await t('written before the step, refreshed before each part, cleared on success', async () => {
  writes.length = 0
  const seen: boolean[] = []
  await deployMod.withMaintenance(opts(), [async () => { seen.push(writes.at(-1).body.deploying) }, async () => { seen.push(writes.at(-1).body.deploying) }])
  assert.deepEqual(writes.map((w) => w.body.deploying), [true, true, false])
  assert.deepEqual(seen, [true, true])
  assert.match(writes[0].url, /\/storage\/v1\/object\/deploy\/maintenance\.json$/)
  assert.equal(writes[0].headers['cache-control'], 'no-cache')
  assert.equal(writes[0].headers['x-upsert'], 'true')
  assert.equal(writes[0].body.build, 'b2')
})
await t('cleared when a part fails, and the failure still stops the deploy', async () => {
  writes.length = 0
  await assert.rejects(deployMod.withMaintenance(opts(), [async () => { throw new Error('migration failed') }]), /migration failed/)
  assert.equal(writes.at(-1).body.deploying, false)
})
await t('MAINTENANCE_MODE=0 writes nothing', async () => {
  writes.length = 0
  let ran = 0
  await deployMod.withMaintenance(opts({ env: { MAINTENANCE_MODE: '0' } }), [async () => { ran++ }])
  assert.equal(writes.length, 0); assert.equal(ran, 1)
})
await t('a file that cannot be written does not stop the deploy (a first deploy has no bucket yet)', async () => {
  let ran = 0
  await deployMod.withMaintenance(opts({ fetch: (async () => new Response('no bucket', { status: 404 })) as any }), [async () => { ran++ }])
  assert.equal(ran, 1)
})

/* the site's half: a call answered `deploying` is sent again until it goes through, for up to 3 minutes */
console.log('The visitor is told and loses nothing')
const site: any = await import('../src/lib/deploying.ts')
const toastMod: any = await import('../src/lib/toast.ts')
const answers = (list: Array<number>) => {
  const sent: string[] = []
  const f = (async (input: any, init?: any) => {
    sent.push(String(init?.body ?? (input instanceof Request ? await input.text() : '')))
    const s = list.shift() ?? 200
    return s === 503
      ? new Response('{"error":"deploying"}', { status: 503, headers: { 'Retry-After': '15' } })
      : new Response('{"ok":true}', { status: s })
  }) as any
  return { f, sent }
}
const clock = () => { let t0 = 0; return { now: () => t0, sleep: async (ms: number) => { t0 += ms } } }
await t('an action during the pause: sent again once it ends, the toast shown meanwhile and gone after', async () => {
  const { f, sent } = answers([503, 503, 200])
  const c = clock()
  let toastSeen = false
  const sleep = async (ms: number) => { toastSeen ||= !!toastMod.current.value; await c.sleep(ms) }
  const res = await site.makeDeployingFetch(f, { now: c.now, sleep })('https://p.example.co/functions/v1/form', { method: 'POST', body: '{"a":1}' })
  assert.equal(res.status, 200)
  assert.deepEqual(sent, ['{"a":1}', '{"a":1}', '{"a":1}'])
  assert.ok(toastSeen, 'the toast was shown while waiting')
  assert.equal(toastMod.current.value, null)
})
await t('a pause longer than the wait: the caller gets the 503', async () => {
  const { f } = answers(Array(40).fill(503))
  const c = clock()
  const res = await site.makeDeployingFetch(f, { now: c.now, sleep: c.sleep })('https://p.example.co/functions/v1/form', { method: 'POST', body: '{}' })
  assert.equal(res.status, 503)
  assert.ok(c.now() <= 3 * 60_000)
})
await t('a Request is sent again whole', async () => {
  const { f, sent } = answers([503, 200])
  const c = clock()
  await site.makeDeployingFetch(f, { now: c.now, sleep: c.sleep, quiet: true })(new Request('https://p.example.co/functions/v1/ingest', { method: 'POST', body: 'batch' }))
  assert.deepEqual(sent, ['batch', 'batch'])
})
await t('anything but the functions is answered as it is', async () => {
  const { f, sent } = answers([503])
  const res = await site.makeDeployingFetch(f)('https://p.example.co/rest/v1/things')
  assert.equal(res.status, 503); assert.equal(sent.length, 1)
})

console.log('Old pages are offered a reload')
const bc: any = await import('../src/lib/build-check.ts')
const buildAt = (live: string) => (async () => new Response(JSON.stringify({ build: live }), { status: 200 })) as any
await t('a page opened before a deploy: offered a reload, once', async () => {
  let offers = 0; let t0 = 0
  const check = bc.makeBuildCheck({ own: 'b1', fetch: buildAt('b2'), now: () => t0, offer: () => { offers++ } })
  await check(); t0 += 120_000; await check()
  assert.equal(offers, 1)
})
await t('the current page: nothing offered', async () => {
  let offers = 0
  await bc.makeBuildCheck({ own: 'b2', fetch: buildAt('b2'), offer: () => { offers++ } })()
  assert.equal(offers, 0)
})
await t('at most once a minute', async () => {
  let reads = 0; let t0 = 0
  const check = bc.makeBuildCheck({ own: 'b2', fetch: (async () => { reads++; return new Response('{"build":"b2"}') }) as any, now: () => t0, offer: () => {} })
  await check(); t0 += 30_000; await check(); t0 += 31_000; await check()
  assert.equal(reads, 2)
})

globalThis.fetch = realFetch
if (failed) { console.log(`✖ maintenance: ${failed} failed`); process.exit(1) }
console.log('✔ maintenance')
