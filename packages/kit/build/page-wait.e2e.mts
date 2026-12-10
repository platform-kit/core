/*
 * A PAGE NEVER WAITS ON A READER'S OWN DATA, IN A BROWSER (openspec: page-delivery). Run in a site's folder against its
 * end-to-end stack:
 *   platformkit test --e2e --only <site> --run packages/kit/build/page-wait.e2e.mts
 *
 * Opened on the run's own app (its dev server, PLATFORMKIT_TEST_APP_URL), so nothing is built for it; every call to the
 * backend's data and functions is held for two seconds. Then, in a browser:
 *
 *   · the backend client is fetched while the page sits idle, before any click
 *   · a signed-in member who opens the courses sees them within the grace window, with placeholders that are gone once
 *     the backend has answered, and the bar on the way
 *   · a signed-in member who opens the community sees it within the grace window, and it fills in once answered
 *
 * Each page is opened once first, so the dev server has compiled it and a timing measures the page, not the compiler.
 * build/page-wait.test.mts checks the same rules on the components alone.
 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { context as browserContext } from './browser.mjs'
import { requireStack, notHere, leave, skip } from './test-stack.mjs'
import { loadSite } from './site.mjs'

const NAME = "pages never wait on a reader's own data"
const stack = requireStack(NAME)
const site = process.cwd()
const HELD_MS = 2000
/* the grace window (300 ms) plus what a page change costs on the run's app once compiled: its code and data file */
const SHOWN_WITHIN_MS = 1500
const MEMBER = { email: 'member@example.com', password: 'password123' }

/* a module is on unless it says false (the same reading as the test runner and the router) */
const modules: Record<string, unknown> = (await loadSite(site)).modules || {}
if (modules.courses === false && modules.spaces === false) { notHere(NAME, 'neither courses nor the community is on'); process.exit(0) }
if (!stack.app) skip(NAME, 'the run gives no app address (PLATFORMKIT_TEST_APP_URL)')
const origin = stack.app as string
/* the backend client's own module (lib/supabase.ts), as the dev server serves it */
const CLIENT = /\/lib\/supabase\.(?:ts|js)(?:\?|$)/

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
const failures: string[] = []
const check = (name: string, ok: boolean, detail = '') => { console.log(`  ${ok ? '✔' : '✖'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failures.push(name) }

/* a page whose data and functions calls are held; sign-in (auth) answers at once, as the session is not the question */
/* lifted for one measurement: the same page with the backend answering at once, against which a held one is compared */
let holding = true
async function open(signedIn: boolean) {
  const ctx = await browserContext(browser, { viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  if (signedIn) {
    const res = await fetch(`${stack.api}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: stack.anon, 'content-type': 'application/json' }, body: JSON.stringify(MEMBER) })
    const session = await res.json()
    assert.ok(session && session.access_token, `the seeded member signs in (${res.status})`)
    const key = `sb-${new URL(stack.api).hostname.split('.')[0]}-auth-token`
    await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v) } catch { /* private */ } }, [key, JSON.stringify(session)])
  }
  /* every data and functions call is held, and noted, so a check can tell that the page really asked for something */
  const DATA = /\/(rest|functions)\/v1\//
  const held: { at: number; what: string }[] = []
  await ctx.route((u) => u.href.startsWith(stack.api) && DATA.test(u.pathname), async (route) => {
    held.push({ at: Date.now(), what: new URL(route.request().url()).pathname.replace(/^.*\/v1\//, '') })
    if (holding) await new Promise((ok) => setTimeout(ok, HELD_MS)); await route.continue().catch(() => {})
  })
  const page = await ctx.newPage()
  const scripts: string[] = []
  page.on('request', (q) => { if (q.resourceType() === 'script') scripts.push(q.url()) })
  return { ctx, page, scripts, held }
}

/* an in-app link pressed, as a reader presses one; then when `shown` first matches, and whether the bar ran meanwhile */
async function press(page: any, held: { at: number; what: string }[], href: string, shown: string, waiting: string) {
  await page.evaluate((h: string) => { const a = document.createElement('a'); a.href = h; a.id = 'pk-test-link'; a.textContent = 'go'; document.body.appendChild(a) }, href)
  /* from the pointer reaching the link: a link the pointer rests on starts its page's reads (lib/page-data.ts, prefetchReader) */
  /* the page it leaves: the address may become the one asked for, or where the site places it (a community's own) */
  const from = await page.evaluate(() => location.pathname)
  const asked = held.length
  await page.hover('#pk-test-link')
  const t0 = Date.now()
  await page.click('#pk-test-link')
  let bar = false, placeholder = false, ms = -1
  while (Date.now() - t0 < 8000) {
    const s = await page.evaluate(([a, b, p]: string[]) => ({ bar: !!document.querySelector('.route-loading'), shown: location.pathname !== p && !!document.querySelector(a), waiting: !!document.querySelector(b) }), [shown, waiting, from])
    bar ||= s.bar
    if (s.shown) { ms = Date.now() - t0; placeholder = s.waiting; break }
    await page.waitForTimeout(20)
  }
  /* the placeholders, looked for while the answer is still held: a part inside the page may draw a moment after it */
  while (ms >= 0 && !placeholder && Date.now() - t0 < HELD_MS - 200) {
    placeholder = await page.evaluate((b: string) => !!document.querySelector(b), waiting)
    if (!placeholder) await page.waitForTimeout(20)
  }
  /* not shown: say what the browser has instead, so a failure names its cause */
  if (ms < 0) console.log('     on screen instead:', JSON.stringify(await page.evaluate(() => ({ path: location.pathname, h1: ((document.querySelector('h1') || {}).textContent || '').trim().slice(0, 60), bar: !!document.querySelector('.route-loading'), link: !!document.getElementById('pk-test-link'), classes: [...new Set([...document.querySelectorAll('#app [class]')].slice(0, 40).map((e) => String(e.className).split(' ')[0]))].slice(0, 15) }))))
  /* what the page asked the backend for while it was held: from the hover until the placeholders were seen (the page's frame may draw first and ask after) */
  while (held.length <= asked && Date.now() - t0 < HELD_MS) await page.waitForTimeout(20)   /* the first held request, if the page asks after its frame */
  const reads = held.slice(asked).map((h) => h.what)
  return { ms, bar, placeholder, reads: [...new Set(reads)] }
}

try {
  /* 1. the client downloaded in idle time, before any click */
  {
    const { ctx, page, scripts } = await open(false)
    await page.goto(origin + '/', { waitUntil: 'load' })
    await page.waitForTimeout(4000)
    check('the backend client is downloaded while the first page sits idle', scripts.some((u) => CLIENT.test(u)), scripts.find((u) => CLIENT.test(u)) || 'not fetched')
    await ctx.close()
  }

  /* 1b. a member reloads a page with nothing of their account saved: held two seconds, the account reads must not hold
     the header or the first draw (auth.ts authShown). Measured against the same reload with the backend answering at
     once, because the dev server's own pace is no part of the question */
  {
    const { ctx, page } = await open(true)
    const path = modules.courses !== false ? '/courses/' : '/spaces/'
    await page.goto(origin + path, { waitUntil: 'load' }); await page.waitForTimeout(HELD_MS + 1000)   /* compiled once */
    const headerAfterReload = async () => {
      await page.evaluate(() => localStorage.removeItem('pk.session'))   /* the saved account answers (session-core.ts STORAGE_KEY) */
      const t0 = Date.now()
      await page.reload({ waitUntil: 'commit' })
      while (Date.now() - t0 < 10000) {
        if (await page.evaluate(() => !!document.querySelector('.sitehead-in .sitenav') && !document.querySelector('.sitehead-in.settling')).catch(() => false)) return Date.now() - t0
        await page.waitForTimeout(20)
      }
      return -1
    }
    holding = false
    await headerAfterReload(); const quick = await headerAfterReload()   /* the first one waits on the dev server compiling what the reload asks for */
    holding = true
    const held = await headerAfterReload()
    check(`the header does not wait for account reads that take ${HELD_MS} ms`, quick >= 0 && held >= 0 && held - quick < 1000, `${held} ms held, ${quick} ms answered at once`)
    await page.waitForTimeout(HELD_MS + 500)
    await ctx.close()
  }

  /* 2. a member opens the courses while the backend takes two seconds (a guest's courses ask the backend nothing) */
  if (modules.courses !== false) {
    const { ctx, page, held } = await open(true)
    await page.goto(origin + '/courses/', { waitUntil: 'load' }); await page.waitForTimeout(HELD_MS + 1000)   /* compiled once */
    await page.goto(origin + '/', { waitUntil: 'load' })
    await page.waitForSelector('.siteacct', { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(HELD_MS + 1000)
    const r = await press(page, held, '/courses/', '.crs', '.crs-ov-ghost, .crs-grid[aria-hidden="true"], .pk-wait')
    check('the courses asked the backend for the reader\'s data while it was held', r.reads.length > 0, r.reads.join(', ') || 'nothing')
    check(`the courses are shown within ${SHOWN_WITHIN_MS} ms while the backend takes ${HELD_MS}`, r.ms >= 0 && r.ms < SHOWN_WITHIN_MS, `${r.ms} ms`)
    check('they show placeholders while the answer is on its way', r.placeholder)
    await page.waitForTimeout(HELD_MS + 1500)
    check('the placeholders are gone once the backend has answered', !(await page.$('.crs-ov-ghost, .crs-grid[aria-hidden="true"], .pk-wait')))
    await ctx.close()
  } else console.log('  · courses are off on this site')

  /* 3. a member opens the community while the backend takes two seconds */
  if (modules.spaces !== false) {
    const { ctx, page, held } = await open(true)
    await page.goto(origin + '/spaces/', { waitUntil: 'load' }); await page.waitForTimeout(HELD_MS + 1000)   /* compiled once */
    await page.goto(origin + '/', { waitUntil: 'load' })
    await page.waitForSelector('.siteacct', { timeout: 15000 }).catch(() => {})
    check('the member is signed in', !!(await page.$('.siteacct')))
    await page.waitForTimeout(HELD_MS + 1000)
    const FEED_WAIT = '.cmh-skel, .pk-wait, .fd-skel-row'
    const r = await press(page, held, '/spaces/', '.sp-page', FEED_WAIT)
    check('the community asked the backend for the reader\'s data while it was held', r.reads.length > 0, r.reads.join(', ') || 'nothing')
    check(`the community is shown within ${SHOWN_WITHIN_MS} ms while the backend takes ${HELD_MS}`, r.ms >= 0 && r.ms < SHOWN_WITHIN_MS, `${r.ms} ms`)
    check('it shows placeholders while the answer is on its way', r.placeholder)
    await page.waitForTimeout(HELD_MS + 2500)
    check('it has filled in once the backend has answered', !(await page.$(FEED_WAIT + ', .cmh-body.cmh-wait')))
    await ctx.close()
  } else console.log('  · the community is off on this site')
} finally {
  await browser.close()
}
if (failures.length) { console.log(`\n${failures.length} failed`); leave(1) }
console.log('\nall passed')
