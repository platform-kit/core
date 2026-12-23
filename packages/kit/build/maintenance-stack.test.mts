/*
 * MAINTENANCE MODE ON A REAL STACK AND IN A BROWSER (openspec: maintenance-mode). The file the deploy keeps is written
 * into the stack's own `deploy` bucket, as the deploy writes it, and the functions — every one started through serve()
 * — are called as a visitor, as the deploy, and as two webhook senders. Then a visitor submits the demo's newsletter
 * form while the functions are paused: the toast says the site is updating, the form goes through when the pause
 * ends, once, and the visitor sees its usual ending. Last, the site is built and served as files: a page of the live
 * build regains focus and is offered nothing; once /build.json names a later build, it is offered a reload.
 *
 *   npx platformkit test --e2e --only demo --run <absolute path>/packages/kit/build/maintenance-stack.test.mts
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { requireStack, served, notHere } from './test-stack.mjs'
import { launch, context as browserContext, WAIT } from './browser.mjs'

const S: any = requireStack('maintenance-stack')
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) { pass++; console.log('  ✔ ' + msg) } else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
const KEEP = 5_500   /* each function instance keeps the file 5 seconds */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const put = async (state: object) => {
  const { error } = await db.storage.from('deploy').upload('maintenance.json', new Blob([JSON.stringify(state)], { type: 'application/json' }), { upsert: true, cacheControl: 'no-cache', contentType: 'application/json' })
  if (error) throw new Error('the maintenance file was not written: ' + error.message)
}
const pause = () => put({ deploying: true, build: 'e2e', at: new Date().toISOString() })
const end = () => put({ deploying: false, build: 'e2e', at: new Date().toISOString() })
const call = async (fn: string, bearer: string, body: unknown = {}, headers: Record<string, string> = {}) => {
  const r = await fetch(`${S.functions}/${fn}`, { method: 'POST', headers: { apikey: S.anon, authorization: 'Bearer ' + bearer, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const text = await r.text(); let data: any = null; try { data = JSON.parse(text) } catch { /* not json */ }
  return { status: r.status, data, retry: r.headers.get('retry-after'), origin: r.headers.get('access-control-allow-origin') }
}
const deploying = (r: { status: number, data: any }) => r.status === 503 && r.data?.error === 'deploying'

console.log('\nMAINTENANCE MODE\n')
try {
  /* ---- the pause, as the functions answer it ---- */
  await pause(); await wait(KEEP)
  const visitor = await call('form', S.anon, { action: 'load', form: 'newsletter' })
  ok('a call during the backend step is answered 503 deploying', deploying(visitor), visitor)
  ok('… with Retry-After and the CORS headers', visitor.retry === '15' && visitor.origin === '*', visitor)
  const deploy = await call('form', S.service, { action: 'load', form: 'newsletter' })
  ok("the deploy's own call (the service key) goes through", !deploying(deploy), deploy)
  if (served('payment-provider-webhook')) {
    const r = await call('payment-provider-webhook', S.anon, {}, { 'stripe-signature': 't=1,v1=x' })
    ok('a webhook whose sender retries (the payment provider) is paused', deploying(r), r)
  } else notHere('a webhook whose sender retries', 'payments are off')
  if (served('cal-webhook')) {
    const r = await call('cal-webhook', S.anon, { triggerEvent: 'PING' })
    ok('a webhook whose sender does not retry (Cal.com) is handled', !deploying(r), r)
  } else notHere('a webhook whose sender does not retry', 'scheduling is off')

  await end(); await wait(KEEP)
  const after = await call('form', S.anon, { action: 'load', form: 'newsletter' })
  ok('after the backend step every call goes through', !deploying(after), after)

  await put({ deploying: true, build: 'e2e', at: new Date(Date.now() - 11 * 60_000).toISOString() }); await wait(KEEP)
  const dead = await call('form', S.anon, { action: 'load', form: 'newsletter' })
  ok('a deploy that died (not refreshed for 10 minutes) pauses nothing', !deploying(dead), dead)

  await db.storage.from('deploy').remove(['maintenance.json']); await wait(KEEP)
  const none = await call('form', S.anon, { action: 'load', form: 'newsletter' })
  ok('no file (MAINTENANCE_MODE=0, or unreadable) pauses nothing', !deploying(none), none)

  /* ---- a visitor's form during the pause ---- */
  if (!S.app) { console.log('  ✖ the run has no served app (PLATFORMKIT_TEST_APP_URL)'); fail++ }
  else {
    const browser = await launch()
    try {
      /* the visitor's form is the demo's newsletter form: a site without one has no form to send during the pause */
      if (none.status === 404 && none.data?.code === 'form') notHere("a visitor's form during the pause", 'the site has no newsletter form')
      else {
        const ctx = await browserContext(browser, { viewport: { width: 1280, height: 900 } })
        const page = await ctx.newPage()
        const since = new Date().toISOString()
        await page.goto(S.app.replace(/\/$/, '') + '/to/newsletter', { waitUntil: 'domcontentloaded' })
        await page.getByRole('button', { name: /subscribe/i }).first().click({ timeout: WAIT })
        const email = `maintenance-${Date.now()}@example.com`
        await page.locator('input[type=email]').first().fill(email, { timeout: WAIT })
        await pause(); await wait(KEEP)
        await page.locator('input[type=email]').first().press('Enter')
        const told = await page.getByText('Updating the site').first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
        ok('the toast says the site is updating', told, await page.locator('body').innerText().catch(() => ''))
        await end()
        const done = await page.getByText(/You.re on the list/).first().waitFor({ timeout: 90_000 }).then(() => true, () => false)
        ok('the form goes through when the pause ends, and the visitor sees its ending', done, await page.locator('body').innerText().catch(() => ''))
        const gone = await page.getByText('Updating the site').first().waitFor({ state: 'hidden', timeout: 10_000 }).then(() => true, () => false)
        ok('… and the toast is gone', gone)
        const { data: rows } = await db.from('form_responses').select('id, completed_at').eq('form', 'newsletter').gte('started_at', since).not('completed_at', 'is', null)
        ok('the form was sent once', (rows || []).length === 1, rows)
        await ctx.close()
      }

      /* ---- the reload offer, on the site built and served as files ---- */
      const site = process.cwd(), dist = path.join(site, 'dist')
      const b = spawnSync('npx', ['platformkit', 'build'], { cwd: site, encoding: 'utf8', maxBuffer: 1 << 28,
        env: { ...process.env, PLATFORMKIT_BUILD_ID: 'e2e-built', RENDER_API_KEY: '', NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=8192'].filter(Boolean).join(' ') } })
      if (b.status !== 0) { ok('the site builds', false, ((b.stdout || '') + (b.stderr || '')).split('\n').slice(-30).join('\n')) }
      else {
        const written = JSON.parse(fs.readFileSync(path.join(dist, 'build.json'), 'utf8'))
        ok('every build writes /build.json with its ID', written.build === 'e2e-built', written)
        const file = (p: string) => { try { const f = path.join(dist, p); return fs.statSync(f).isFile() ? f : null } catch { return null } }
        const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
        const server = http.createServer((req, res) => {
          const p = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname)
          const f = file(p) || file(path.join(p, 'index.html')) || (path.extname(p) ? null : file('/shell.html'))
          if (!f) { res.writeHead(404); res.end(); return }
          res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(fs.readFileSync(f))
        })
        const origin: string = await new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${(server.address() as any).port}`)))
        try {
          const c2 = await browserContext(browser, { viewport: { width: 1280, height: 900 } })
          const logouts: string[] = []
          c2.on('request', (r: any) => { if (/\/auth\/v1\/logout/.test(r.url())) logouts.push(r.url()) })
          const p2 = await c2.newPage()
          await p2.clock.install()
          await p2.goto(origin + '/', { waitUntil: 'domcontentloaded' })
          await p2.waitForSelector('#app header, #app main, #app .lpsec', { timeout: WAIT })
          await p2.evaluate(() => window.dispatchEvent(new Event('focus')))
          await p2.waitForTimeout(1500)
          ok('a page of the live build regains focus: no toast', !(await p2.getByText('This site was updated').count()))
          fs.writeFileSync(path.join(dist, 'build.json'), JSON.stringify({ build: 'e2e-later' }))
          await p2.clock.fastForward(61_000)
          await p2.evaluate(() => window.dispatchEvent(new Event('focus')))
          const offered = await p2.getByText('This site was updated').first().waitFor({ timeout: 15_000 }).then(() => true, () => false)
          ok('a page built before the live build regains focus: "This site was updated"', offered)
          ok('… with a Reload button', (await p2.getByRole('button', { name: 'Reload' }).count()) === 1)
          await p2.getByRole('button', { name: 'Reload' }).click()
          await p2.waitForLoadState('domcontentloaded')
          ok('… which reloads the page and signs nobody out', logouts.length === 0, logouts)
          await c2.close()
        } finally { server.close(); fs.writeFileSync(path.join(dist, 'build.json'), JSON.stringify(written)) }
      }
    } finally { await browser.close() }
  }
} catch (e: any) {
  fail++; console.log('  FAIL  ' + (e?.stack || e))
} finally {
  await db.storage.from('deploy').remove(['maintenance.json']).catch(() => {})
}
console.log(`\nmaintenance-stack: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
