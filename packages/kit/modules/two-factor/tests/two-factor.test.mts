/*
 * TWO-STEP SIGN-IN IN A BROWSER, against the served demo (openspec: two-factor-auth). A site that requires it of
 * administrators at /admin/*: an administrator with a password alone reads the library freely and meets the setup screen
 * at the admin; with an app, every page asks for the code (they turned it on), and the code — computed here from the
 * secret, as a phone would — lets them through. A member, whom nothing covers, turns it on from their account page by
 * reading the key off the screen. The policy the stack had is put back, and every app this test made is removed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/two-factor/tests/two-factor.test.mts
 */
import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere, leave } from '../../../build/test-stack.mjs'
import { launch, context as browserContext, WAIT } from '../../../build/browser.mjs'

const S: any = requireStack('two-factor')
if (!(await moduleOn('two-factor'))) { notHere('two-factor', 'the two-factor module is off'); process.exit(0) }
if (!S.app) { console.log('  ✖ the run has no served app (PLATFORMKIT_TEST_APP_URL)'); leave(1) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nTWO-STEP SIGN-IN IN A BROWSER\n')

function base32(s: string) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''; const out: number[] = []
  for (const c of s.replace(/[=\s]+/g, '').toUpperCase()) { const v = A.indexOf(c); if (v >= 0) bits += v.toString(2).padStart(5, '0') }
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret: string) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', base32(secret)).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0')
}
async function signIn(email: string) {
  const c = createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(email + ': ' + (error?.message ?? 'no session'))
  return { c, id: data.user.id, session: data.session }
}
const clear = async (userId: string) => { for (const f of ((await db.auth.admin.mfa.listFactors({ userId })).data?.factors ?? [])) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId }) }

/* the session the app keeps, put where the app looks for it, before the page loads: signing in through the form is
   another test's (headless sign-in is slow to settle) */
const browser = await launch()
const KEY = `sb-${new URL(S.api).hostname.split('.')[0]}-auth-token`
async function pageAs(session: any, size = { width: 1280, height: 900 }) {
  const ctx = await browserContext(browser, { viewport: size })
  await ctx.addInitScript(([k, v]: [string, string]) => { try { if (!sessionStorage.getItem('tf-seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('tf-seeded', '1') } } catch { /* none */ } }, [KEY, JSON.stringify(session)])
  const page = await ctx.newPage()
  return { ctx, page }
}
const open = async (page: any, path: string) => {
  await page.goto(S.app.replace(/\/$/, '') + path, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#app header, #app main, #app .lpsec, .tfg', { timeout: WAIT })
  await page.waitForTimeout(3000)
}
const gate = (page: any) => page.locator('.tfg')

const { data: before } = await db.from('app_settings').select('value').eq('key', 'two_factor_policy').maybeSingle()
const admin = await signIn('admin@example.com'), member = await signIn('member@example.com')

try {
  await clear(admin.id); await clear(member.id)
  await db.from('app_settings').upsert({ key: 'two_factor_policy', value: JSON.stringify({ offer: 'everyone', require: [{ who: [{ role: ['admin'] }], routes: ['/admin/*'], functions: [] }] }), updated_at: new Date().toISOString() }, { onConflict: 'key' })

  /* the dev server compiles each page the first time: asked once, before anybody is timed */
  { const { ctx, page } = await pageAs(member.session); await open(page, '/'); await open(page, '/account'); await ctx.close() }

  /* ---- an administrator, password alone, no app ---- */
  {
    const { ctx, page } = await pageAs((await signIn('admin@example.com')).session)
    await open(page, '/content')
    ok('outside what is required, nothing asks', !(await gate(page).isVisible()))
    await open(page, '/account')
    ok('their account page says it is required', /Required for your account/.test(await page.locator('.tfa').innerText().catch(() => '')))
    await open(page, '/admin')
    await gate(page).waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
    ok('the admin stands behind the setup screen', await gate(page).isVisible() && /needs two-step sign-in/.test(await gate(page).innerText()), await page.locator('body').innerText().then((t: string) => t.slice(0, 200)))
    ok('with the code to scan and the key to type', (await page.locator('.tfs-qr img').count()) === 1 && (await page.locator('.tfs-key code').innerText()).replace(/\s/g, '').length >= 16)
    /* set up from the screen itself, as they would */
    const key = (await page.locator('.tfs-key code').innerText()).replace(/\s/g, '')
    await page.locator('.tfg .tfc-input').fill(totp(key))
    await gate(page).waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
    ok('a code from the new app lets them into the admin', !(await gate(page).isVisible()))
    await ctx.close()
  }

  /* ---- the same administrator, signing in again: they turned it on, so every page asks ---- */
  {
    const again = await signIn('admin@example.com')
    const { data: f } = await again.c.auth.mfa.listFactors()
    const factor = f?.totp?.[0]
    ok('their app is kept', !!factor && factor.status === 'verified', f)
    const { ctx, page } = await pageAs(again.session)
    await open(page, '/content')
    ok('signed in with a password, the library asks for the code too', await gate(page).isVisible() && /Enter your code/.test(await gate(page).innerText()))
    await page.locator('.tfg .tfc-input').fill('000000')
    await page.waitForTimeout(2500)
    ok('a wrong code is refused, said plainly', /didn't work/.test(await gate(page).innerText()))
    ok('and the page behind it stays hidden', await gate(page).isVisible())
    await ctx.close()
  }

  /* ---- a member turns it on from their account page ---- */
  {
    const { ctx, page } = await pageAs(member.session)
    await open(page, '/account')
    const section = page.locator('.tfa')
    ok('the account page offers it', await section.isVisible() && /Turn on/.test(await section.innerText()))
    await section.getByRole('button', { name: 'Turn on' }).click()
    await page.locator('.tfa .tfs-key code').waitFor({ timeout: 20000 })
    const key = (await page.locator('.tfa .tfs-key code').innerText()).replace(/\s/g, '')
    await page.locator('.tfa .tfc-input').fill(totp(key))
    await page.locator('.tfa-on').waitFor({ timeout: 20000 }).catch(() => {})
    ok('confirmed with the first code, it is on', /On since/.test(await section.innerText()) && /Two-step sign-in is on/.test(await section.innerText()), await section.innerText())
    ok('with the app listed and a backup offered', (await page.locator('.tfa-apps li').count()) === 1 && /Add a backup app/.test(await section.innerText()))
    ok('nothing required of them, so they may remove it', /Remove/.test(await page.locator('.tfa-apps li').innerText()))
    await ctx.close()
  }
} finally {
  await browser.close()
  await clear(admin.id).catch(() => {}); await clear(member.id).catch(() => {})
  if (before) await db.from('app_settings').upsert({ key: 'two_factor_policy', value: before.value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  else await db.from('app_settings').delete().eq('key', 'two_factor_policy')
}

console.log(`   two-factor: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
