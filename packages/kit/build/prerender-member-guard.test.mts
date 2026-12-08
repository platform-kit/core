/*
 * A baked page is the guest's (build/prerender-app.mts): a browser holding a session keeps it hidden until the app
 * lifts the guard, never on a timer while the app is still coming, and at once when its script fails to load; a crawler
 * or a guest sees it at once.
 */
import assert from 'node:assert/strict'
import { launch, context } from './browser.mjs'
import { memberGuard, MEMBER_GUARD_ID } from './prerender-app.mjs'

const baked = `<!doctype html><html><head>${memberGuard()}</head><body><div id="app"><h1>Courses</h1></div></body></html>`
const browser = await launch()
try {
  const ctx = await context(browser)
  await ctx.route('http://site.test/**', (r: import('playwright').Route) => r.fulfill({ contentType: 'text/html', body: baked }))
  const page = await ctx.newPage()
  const shown = () => page.evaluate(() => getComputedStyle(document.getElementById('app')!).visibility)

  await page.goto('http://site.test/courses')
  assert.equal(await shown(), 'visible', 'a guest sees the baked page at once')

  await page.evaluate(() => localStorage.setItem('sb-abc123-auth-token', '{}'))
  await page.goto('http://site.test/courses')
  assert.equal(await shown(), 'hidden', 'a member does not see the guest page')
  assert.ok(await page.evaluate((id: string) => !!document.getElementById(id), MEMBER_GUARD_ID))
  await page.waitForTimeout(4000)
  assert.equal(await shown(), 'hidden', 'still hidden while the app is coming: the guest page is never shown to a member')

  /* the app's script cannot be had: the page is shown rather than left blank */
  const failing = baked.replace('</body>', '<script type="module" src="/missing.js"></script></body>')
  await ctx.route('http://site.test/fails', (r: import('playwright').Route) => r.fulfill({ contentType: 'text/html', body: failing }))
  await ctx.route('http://site.test/missing.js', (r: import('playwright').Route) => r.fulfill({ status: 404, body: '' }))
  await page.goto('http://site.test/fails')
  await page.waitForTimeout(300)
  assert.equal(await shown(), 'visible', 'shown at once when the app cannot load')

  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('dl.kv', '{}') })
  await page.goto('http://site.test/courses')
  assert.equal(await shown(), 'visible', 'other stored keys are not a session')
  await ctx.close()
  console.log('prerender-member-guard: guests and crawlers see the page, members wait for their own')
} finally {
  await browser.close()
}
