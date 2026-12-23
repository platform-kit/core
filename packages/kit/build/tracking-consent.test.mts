/*
 * THE CONSENT ANSWER IN A BROWSER, against the served demo (openspec: tracking-consent, meta-conversion-tracking). A
 * headless browser with a fixed time zone opens the site while tracking is set up, and every request to Meta's hosts is
 * recorded (and answered here: nothing leaves the machine). An opt-in visitor (Europe/Berlin) sees the banner and no Meta
 * request until Accept; Decline loads nothing and the banner does not come back. An opt-out visitor (America/Los_Angeles)
 * sees no banner, the footer link, and the Pixel — until "Don't share", after which no later page asks Meta for anything.
 * A browser sending Global Privacy Control (America/New_York) loads nothing, reports no to the door, and the choices page
 * says its signal is honoured. The tracking settings the stack had are put back.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/build/tracking-consent.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere, leave } from './test-stack.mjs'
import { launch, context as browserContext, WAIT } from './browser.mjs'

const S: any = requireStack('tracking-consent')
if (!(await moduleOn('social-publishing'))) { notHere('tracking-consent', 'no module using advertising tags is on'); process.exit(0) }
if (!S.app) { console.log('  ✖ the run has no served app (PLATFORMKIT_TEST_APP_URL)'); leave(1) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nTHE CONSENT ANSWER IN A BROWSER\n')

const META = /(^|\.)(facebook\.(net|com)|fbcdn\.net)$/
const PIXEL = '1234567890'
const { data: before } = await db.from('social_tracking_settings').select('*').eq('id', true).maybeSingle()
let secret: string | null = null
const browser = await launch()
const settle = (page: any) => page.waitForTimeout(2500)

/* a visitor: a fresh browser at a time zone, with Meta's hosts recorded and answered here */
async function visitor(timezoneId: string, opts: { gpc?: boolean } = {}) {
  const ctx = await browserContext(browser, { timezoneId, viewport: { width: 1280, height: 900 } })
  const meta: string[] = [], consents: any[] = []
  if (opts.gpc) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true }) })
  await ctx.route('**/*', async (route: any) => {
    const u = new URL(route.request().url())
    if (META.test(u.hostname)) { meta.push(u.href); return route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* Meta, answered by the test */' }) }
    if (/\/ingest$/.test(u.pathname) && route.request().method() === 'POST') { try { const b = JSON.parse(route.request().postData() || '{}'); if (b.consent) consents.push(b.consent) } catch { /* not JSON */ } }
    return route.continue()
  })
  const page = await ctx.newPage()
  return { ctx, page, meta, consents }
}
const banner = (page: any) => page.locator('.consent')
/* a page, drawn: the app mounted, and the Pixel's door answered or the module's config read from the session */
const open = async (page: any, path: string) => {
  await page.goto(S.app.replace(/\/$/, '') + path, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#app header, #app main, #app .lpsec', { timeout: WAIT })
  await settle(page)
}

try {
  const { data: sid, error } = await db.rpc('social_vault_put', { p_secret: 'EAAconsenttest' + 'x'.repeat(30), p_name: `tracking-consent-test-${Date.now()}`, p_description: 'tracking-consent fixture' })
  if (error) throw new Error('vault: ' + error.message)
  secret = sid
  await db.from('social_tracking_settings').delete().eq('id', true)
  const { error: ie } = await db.from('social_tracking_settings').insert({ id: true, pixel_id: PIXEL, token_secret_id: secret })
  if (ie) throw new Error('settings: ' + ie.message)

  /* the dev server compiles a page the first time it is asked for: asked once here, before any visitor is timed */
  { const w = await visitor('UTC'); await open(w.page, '/'); await open(w.page, '/content'); await open(w.page, '/privacy-choices'); await w.ctx.close() }

  /* ---- an opt-in visitor: asked, nothing before Accept ---- */
  {
    const v = await visitor('Europe/Berlin')
    await open(v.page, '/')
    await banner(v.page).waitFor({ state: 'visible', timeout: 20000 }).catch(() => { /* asserted below */ })
    ok('Europe/Berlin: the banner shows', await banner(v.page).isVisible(), await v.page.content().then((h: string) => h.length))
    ok('and no Meta script or request is made before an answer', v.meta.length === 0, v.meta)
    const [a, d] = [v.page.locator('.consent-btn').nth(0), v.page.locator('.consent-btn').nth(1)]
    const [sa, sd] = await Promise.all([a.boundingBox(), d.boundingBox()])
    const [wa, wd] = await Promise.all([a.evaluate((e: any) => getComputedStyle(e).fontWeight), d.evaluate((e: any) => getComputedStyle(e).fontWeight)])
    ok('Accept and Decline are the same size and weight', sa && sd && Math.abs(sa.width - sd.width) < 1 && Math.abs(sa.height - sd.height) < 1 && wa === wd, { sa, sd, wa, wd })
    await a.click(); await settle(v.page)
    ok('after Accept the Pixel loads', v.meta.some((u) => /connect\.facebook\.net\/.*fbevents\.js/.test(u)), v.meta)
    ok('the banner is gone', !(await banner(v.page).isVisible()))
    ok('the answer is reported to the door as a banner yes', v.consents.some((c) => c.answer === 'yes' && c.how === 'banner' && c.region === 'opt-in'), v.consents)
    await open(v.page, '/content')
    ok('and does not come back on a later page', !(await banner(v.page).isVisible()))
    await v.ctx.close()
  }
  {
    const v = await visitor('Europe/Berlin')
    await open(v.page, '/')
    await v.page.locator('.consent-btn').nth(1).click(); await settle(v.page)
    ok('after Decline nothing loads', v.meta.length === 0, v.meta)
    await open(v.page, '/content')
    ok('the banner does not return on later pages', !(await banner(v.page).isVisible()))
    ok('and still nothing of Meta\'s is asked for', v.meta.length === 0, v.meta)
    ok('the no is reported', v.consents.some((c) => c.answer === 'no' && c.how === 'banner'), v.consents)
    await v.ctx.close()
  }

  /* ---- an opt-out visitor: offered a way out ---- */
  {
    const v = await visitor('America/Los_Angeles')
    await open(v.page, '/')
    ok('America/Los_Angeles: no banner', !(await banner(v.page).isVisible()))
    const link = v.page.locator('a[href="/privacy-choices"], a[href="/privacy-choices/"]').first()
    ok('the footer carries "Do not share my personal information"', (await link.count()) > 0 && /Do not share my personal information/.test(await link.innerText()), await link.count())
    ok('the Pixel loads for them', v.meta.some((u) => /fbevents\.js/.test(u)), v.meta)
    await open(v.page, '/privacy-choices')
    await v.page.getByRole('button', { name: 'Don\'t share' }).click()
    await v.page.waitForTimeout(500)
    ok('the choices page says they are not sharing', /not sharing/.test(await v.page.locator('.pc-state').innerText()))
    v.meta.length = 0
    await open(v.page, '/')
    await open(v.page, '/content')
    ok('after "Don\'t share", no later page asks Meta for anything', v.meta.length === 0, v.meta)
    ok('the opt-out is reported, from the link', v.consents.some((c) => c.answer === 'no' && c.how === 'link' && c.region === 'opt-out'), v.consents)
    await v.ctx.close()
  }

  /* ---- Global Privacy Control ---- */
  {
    const v = await visitor('America/New_York', { gpc: true })
    await open(v.page, '/')
    ok('GPC: no banner', !(await banner(v.page).isVisible()))
    ok('and no advertising tag loads', v.meta.length === 0, v.meta)
    ok('the door is told no, from the signal — so nothing is kept or sent server-side', v.consents.some((c) => c.answer === 'no' && c.how === 'gpc') && !v.consents.some((c) => c.answer === 'yes'), v.consents)
    await open(v.page, '/privacy-choices')
    ok('the choices page says the browser\'s signal is honoured', /Global Privacy Control/.test(await v.page.locator('.pc-state').innerText()))
    ok('and offers no way round it', (await v.page.getByRole('button', { name: 'Share again' }).count()) === 0)
    ok('still nothing of Meta\'s', v.meta.length === 0, v.meta)
    await v.ctx.close()
  }

  /* ---- not set up: nothing at all ---- */
  {
    await db.from('social_tracking_settings').update({ token_secret_id: null }).eq('id', true)
    const v = await visitor('Europe/Berlin')
    await open(v.page, '/')
    ok('with tracking not set up: no banner, no footer link, no request', !(await banner(v.page).isVisible()) && (await v.page.locator('a[href="/privacy-choices"], a[href="/privacy-choices/"]').count()) === 0 && v.meta.length === 0, v.meta)
    await v.ctx.close()
  }
} finally {
  await browser.close()
  await db.from('social_tracking_settings').delete().eq('id', true)
  if (before) await db.from('social_tracking_settings').insert(before)
  if (secret) await db.rpc('social_vault_delete', { p_secret_id: secret })
}

console.log(`   tracking-consent: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
