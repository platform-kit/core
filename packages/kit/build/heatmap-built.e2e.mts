/*
 * HEATMAPS AND BUG REPORTS ON A BUILT SITE, IN A BROWSER (openspec: analytics, bug-reporting). Run in a site's folder
 * against its end-to-end stack:
 *   platformkit test --e2e --only <site> --run <this file>
 *
 * The home page is put under a running A/B test (in the run's own copy of the site, put back afterwards), the site is
 * built as a deploy builds it, its page copies are uploaded by the deploy's own step, and the result is opened:
 *
 *   · a visitor shown each variant clicks; every click is stored with the page's version and that variant
 *   · an error on the page is stored with a replay
 *   · the admin's Heatmaps tab draws the copy, offers both variants with their counts, and draws each with its clicks
 *   · the admin's Bugs tab lists the error, fetches its replay when asked, and plays it
 *   · built again as a site whose content is rows, its copies are uploaded and a visitor's click is drawn the same way
 *
 * It builds twice, so it is run when heatmaps, the prerender or the bug replay change and is not part of the suite.
 * A picture of each state is left in node_modules/.cache/platformkit/e2e/heatmap-built, in the run's container (--keep).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { context as browserContext } from './browser.mjs'
import { requireStack, notHere, leave } from './test-stack.mjs'
import { uploadSnapshots, VERSIONS_FILE } from './heatmap-snapshots.mjs'
import { hostEnv } from './rehearse.mjs'
import { loadSite } from './site.mjs'
import { workspaceRoot } from './sites.mjs'

const NAME = 'heatmaps and bug reports on a built site'
const stack: any = requireStack(NAME)
const site = process.cwd(), dist = path.join(site, 'dist')
const conf: any = await loadSite(site)
const pages = path.join(site, 'content', 'pages'), homeFile = path.join(pages, 'home.md')
const home = fs.existsSync(homeFile) ? fs.readFileSync(homeFile, 'utf8') : ''
const cta = (/^ {6}cta: (.+)$/m.exec(home) || [])[1]
if (!((conf.analytics && conf.analytics.sources) || []).length || !cta) { notHere(NAME, 'no analytics source, or no home page with a button'); process.exit(0) }

const failures: string[] = []
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`  ${ok ? '✔' : '✖'} ${name}${detail !== '' ? ' — ' + detail : ''}`); if (!ok) failures.push(name) }
const shots = path.join(workspaceRoot(site), 'node_modules', '.cache', 'platformkit', 'e2e', 'heatmap-built')
const shoot = async (page: any, name: string) => { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, name), await page.screenshot()) }

/* the test: the home page against a copy of it whose first button says something else */
const CTA: Record<string, string> = { a: cta, b: 'Open the second door' }
const added: Record<string, string> = {
  [path.join(pages, 'home-b.md')]: home.replace(`      cta: ${cta}`, () => `      cta: ${CTA.b}`),
  [path.join(site, 'content', 'experiments', 'home-door.md')]: `---\ntitle: The home page's door\nkind: page\nactive: true\ngoal: /content\nends: ${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}\nvariants:\n  - { key: a, item: home, weight: 1 }\n  - { key: b, item: home-b, weight: 1 }\n---\n\nA running test for the built-site check.\n`,
}
/* a site that registers admin models of its own must keep its content in rows, so the build from files is made without them */
const configFile = ['platformkit.config.ts', 'platformkit.config.js'].map((f) => path.join(site, f)).find((f) => fs.existsSync(f)) as string
const config = fs.readFileSync(configFile, 'utf8')
/* the build is given the run's stack and nothing else of this process's settings, as the rehearsal gives it */
const build = (env: Record<string, string>) => {
  const at = Date.now()
  const r = spawnSync('npx', ['platformkit', 'build'], { cwd: site, encoding: 'utf8', maxBuffer: 1 << 28, env: hostEnv(process.env, {
    SUPABASE_URL: stack.api, VITE_SUPABASE_URL: stack.api, VITE_SUPABASE_ANON_KEY: stack.anon, SUPABASE_SERVICE_ROLE_KEY: stack.service, SUPABASE_DB_URL: stack.db,
    VITE_APP_URL: 'https://built.example.test', SHARE_IMAGES: '0', NODE_OPTIONS: process.env.NODE_OPTIONS, PLATFORMKIT_E2E_IN_CONTAINER: process.env.PLATFORMKIT_E2E_IN_CONTAINER, SUPABASE_SERVICES_HOSTNAME: process.env.SUPABASE_SERVICES_HOSTNAME, ...env,
  }) })
  const out = (r.stdout || '') + (r.stderr || '')
  for (const l of out.split('\n')) if (/heatmaps:|could not be baked|routes written/.test(l)) console.log('  build: ' + l.trim())
  if (r.status !== 0) { console.log(out.split('\n').slice(-40).join('\n')); throw new Error(`the build exited ${r.status}`) }
  console.log(`  built in ${Math.round((Date.now() - at) / 1000)}s`)
}

/* the built files as a host serves them: the file, the address's index.html, else the app's shell */
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
const server = http.createServer((q, s) => {
  const p = path.join(dist, path.normalize(decodeURIComponent(new URL(q.url || '/', 'http://x').pathname)))
  const file = [p, path.join(p, 'index.html'), path.join(dist, 'shell.html')].find((f) => f.startsWith(dist) && fs.existsSync(f) && fs.statSync(f).isFile())
  if (!file) { s.writeHead(404); s.end(); return }
  s.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(file).pipe(s)
})
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://localhost:${(server.address() as any).port}`

const client = createClient(stack.api, stack.anon, { auth: { persistSession: false, autoRefreshToken: false } }) as any
const { data: auth, error: refused } = await client.auth.signInWithPassword({ email: 'admin@example.com', password: 'password123' })
if (refused) throw refused
const until = async <T,>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 45000) => { const end = Date.now() + ms; let v = await read(); while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 300)); v = await read() } return v }

/* posthog-js records nothing from a browser that says it is automated; the visitors here stand for people. The name is the
   browser's own (--user-agent) and not the context's: a context's is gone by the time a page is left, and what is sent then
   (how far down the visit got) would be dropped */
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'] })
const person = async () => {
  const ctx = await browserContext(browser, { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); Object.defineProperty(navigator, 'userAgentData', { get: () => undefined }) })
  return ctx
}
const adminPage = async () => {
  const ctx = await person()
  await ctx.addInitScript(([k, v]: string[]) => { try { localStorage.setItem(k, v) } catch { /* private */ } }, [`sb-${new URL(stack.api).hostname.split('.')[0]}-auth-token`, JSON.stringify(auth.session)])
  const page = await ctx.newPage()
  const asked: string[] = []
  page.on('request', (q: any) => asked.push(q.url()))
  await page.goto(origin + '/admin/analytics/', { waitUntil: 'load' })
  return { ctx, page, asked, tab: (name: string) => page.locator('button,a').filter({ hasText: new RegExp(`^\\s*${name}`) }).first().click() }
}
const CLICKS: Record<string, number> = { a: 3, b: 2 }
const boom = 'built-site check ' + Date.now()

try {
  for (const [f, text] of Object.entries(added)) fs.writeFileSync(f, text)
  fs.writeFileSync(configFile, config.replace(/^(\s*admin: \{.*?),\s*models: '[^']+'/m, '$1'))
  build({ CONTENT_STORE: 'git' })
  fs.writeFileSync(configFile, config)
  const version = JSON.parse(fs.readFileSync(path.join(dist, VERSIONS_FILE), 'utf8'))['/']
  check('the built home page has a version under the test', !!version?.v && version.t === 'home-door', JSON.stringify(version))
  const up = await uploadSnapshots({ url: stack.api, key: stack.service, dist })
  check('its page copies are uploaded', up.uploaded > 0 && !up.failed, JSON.stringify(up))
  const again = await uploadSnapshots({ url: stack.api, key: stack.service, dist, log: () => {} })
  check('uploading the same build again adds nothing', again.uploaded === 0 && again.kept > 0 && !again.failed, JSON.stringify(again))

  /* visitors until each variant has been dealt, as a visitor is: by chance */
  const seen = new Set<string>()
  for (let i = 0; i < 40 && seen.size < 2; i++) {
    const ctx = await person(), page = await ctx.newPage()
    await page.goto(origin + '/', { waitUntil: 'load' })
    const dealt = await until<string>(() => page.evaluate(() => { for (const k of Object.keys(localStorage)) { const m = /home-door[\\"]+:\s*\{[\\"]+variant[\\"]+:\s*[\\"]+(\w+)/.exec(localStorage.getItem(k) || ''); if (m) return m[1] } return '' }), (v) => !!v, 10000)
    if (!dealt) { check('a visitor is dealt a variant', false); await ctx.close(); break }
    if (seen.has(dealt)) { await ctx.close(); continue }
    seen.add(dealt)
    /* a click counts as sent once the door has taken a batch after it */
    await page.waitForFunction(() => (window as any).posthog?.__loaded, null, { timeout: 30000 })
    /* the link is pressed and not followed, so one visit can press it several times */
    await page.evaluate(() => addEventListener('click', (e) => e.preventDefault(), true))
    const link = page.locator('#app a, #app button').filter({ hasText: CTA[dealt] }).first()
    check(`a visitor dealt ${dealt} sees its button`, await link.isVisible(), CTA[dealt])
    if (dealt === 'a') check("and not the other's", (await page.locator('#app a, #app button').filter({ hasText: CTA.b }).count()) === 0)
    const box = await link.boundingBox()
    /* apart enough not to be taken for one double click or a rage click */
    for (let n = 0; n < CLICKS[dealt]; n++) { await link.click({ position: { x: box!.width * 0.8, y: box!.height / 2 } }); await page.waitForTimeout(1200) }
    if (dealt === 'a') {
      await page.mouse.wheel(0, 600); await page.waitForTimeout(800)
      const reported = page.waitForResponse((r: any) => /record_bug_report/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 }).catch(() => null)
      await page.evaluate((m: string) => { setTimeout(() => { throw new Error(m) }, 0) }, boom)
      await reported
    }
    await page.goto('about:blank'); await page.waitForTimeout(1000)   /* the visit ends: what is queued, and how far down it got, are sent */
    await ctx.close()
  }
  check('both variants were dealt', seen.size === 2, [...seen].join(', '))

  const groups = async () => ((await client.rpc('admin_heatmaps', { p_days: 1, p_path_prefix: '%' })).data || []).filter((g: any) => g.path === '/' && g.version === version.v)
  const total = (gs: any[], k: string, of = 'total') => gs.filter((g) => g.variant === k).reduce((n, g) => n + (g[of] || 0), 0)
  const stored: any[] = await until(groups, (gs: any[]) => ['a', 'b'].every((k) => total(gs, k) >= CLICKS[k] && total(gs, k, 'views') > 0))
  for (const k of ['a', 'b']) check(`the clicks on ${k} are stored with the version and the variant`, total(stored, k) === CLICKS[k], total(stored, k))
  const bug: any = await until(async () => ((await client.rpc('admin_bug_reports', { p_days: 1, p_limit: 1000 })).data || []).find((r: any) => r.message.includes(boom)), (r) => !!r)
  check('the error is stored with a replay', !!bug && bug.replay === true, bug ? `hits ${bug.hits}` : 'not stored')

  {
    const { ctx, page, asked, tab } = await adminPage()
    const faults: string[] = []
    page.on('pageerror', (e: Error) => faults.push(e.message))
    await tab('Heatmaps')
    const frame = page.frameLocator('.an-hm-iframe')
    await page.locator('.an-hm-iframe').waitFor()
    const picks = page.locator('[aria-label="Variant"] button')
    await picks.nth(1).waitFor()
    const offered = (await picks.allInnerTexts()).map((t: string) => t.replace(/\s+/g, ' ').trim()).join(' | ')
    check('both variants are offered with their counts', /^a 3 \| b 2$/i.test(offered), offered)
    for (const k of ['b', 'a']) {
      await picks.filter({ hasText: new RegExp(`^\\s*${k}`, 'i') }).click()
      const drawn = await until(() => page.locator('.an-hm-iframe').evaluate((f: any, text: string) => {
        const d = f.contentDocument
        if (!d || !d.body) return { link: false, heat: false, badge: '', styles: 0 }   /* the frame is being replaced */
        const link = [...d.querySelectorAll('#app a, #app button')].find((e: any) => e.textContent.includes(text)) as any
        const heat = [...d.querySelectorAll('[data-pk-heat] img')] as any[], badge = [...d.querySelectorAll('[data-pk-heat] span')].map((e: any) => e.textContent).join(',')
        return { link: !!link && link.getBoundingClientRect().width > 0, heat: heat.length > 0 && heat.every((i) => i.complete && i.naturalWidth > 0), badge, styles: d.querySelectorAll('style').length }
      }, CTA[k]), (v: any) => v.link && v.heat && v.badge === String(CLICKS[k]), 30000)
      check(`${k} is drawn as ${k} with its heat and its count`, drawn.link && drawn.heat && drawn.badge === String(CLICKS[k]), JSON.stringify(drawn))
      const top = (await page.locator('.an-hm-list li').first().innerText()).replace(/\s+/g, ' ')
      check('its most-clicked element is its own button', top.includes(CTA[k]), top)
      check(`no click on ${k} goes unplaced`, (await page.locator('.an-hm-unmatched').count()) === 0)
      await shoot(page, `heatmap-${k}.png`)
    }
    await page.getByRole('tab', { name: /^Scroll/ }).click()
    const views = (await page.locator('.an-hm-total').innerText()).trim()
    check('the scroll map has a view', /^[1-9]/.test(views), views)
    await frame.locator('[data-pk-heat]').waitFor({ state: 'attached' }); await shoot(page, 'heatmap-scroll.png')

    await tab('Bugs')
    await page.getByText(boom).first().click()
    check('the replay is not fetched before it is asked for', !asked.some((u) => /admin_bug_replay/.test(u)))
    await page.getByText('Load replay').first().click()
    await page.locator('.rr-player').first().waitFor()
    await page.locator('.rr-controller__btns button').first().click()
    const played = await until<string>(() => page.evaluate(() => ((document.querySelector('.rr-player iframe') as any)?.contentDocument?.body?.innerText || '') as string), (t) => t.includes(CTA.a), 30000)
    check('the replay plays the page the visitor saw', played.includes(CTA.a), `${played.length} letters`)
    await page.locator('.rr-player').first().scrollIntoViewIfNeeded(); await shoot(page, 'replay.png')
    check('the admin raised no error', !faults.length, faults[0] || '')
    await ctx.close()
  }

  fs.rmSync(path.join(dist, VERSIONS_FILE), { force: true })
  build({ CONTENT_STORE: 'cloud' })
  {
    const own = JSON.parse(fs.readFileSync(path.join(dist, VERSIONS_FILE), 'utf8'))['/']
    check('a site whose content is rows names the version of its home page', !!own?.v, JSON.stringify(own))
    const sent = await uploadSnapshots({ url: stack.api, key: stack.service, dist })
    check('and its page copies are uploaded', !sent.failed && sent.uploaded + sent.kept > 0, JSON.stringify(sent))
    const visit = await person(), home = await visit.newPage()
    await home.goto(origin + '/', { waitUntil: 'load' })
    await home.waitForFunction(() => (window as any).posthog?.__loaded, null, { timeout: 30000 })
    await home.evaluate(() => addEventListener('click', (e) => e.preventDefault(), true))
    await home.locator('#app a, #app button').filter({ hasText: CTA.a }).first().click()
    await home.waitForTimeout(1200); await home.goto('about:blank'); await home.waitForTimeout(1000); await visit.close()
    const found = await until(async () => ((await client.rpc('admin_heatmaps', { p_days: 1, p_path_prefix: '%' })).data || []).filter((g: any) => g.path === '/' && g.version === own.v && g.total > 0), (g: any[]) => g.length > 0)
    check('a click there is stored with that version', found.length > 0)
    /* a newer click that carries no version: it has no page to be drawn on, so the tab must not open on it */
    const service = createClient(stack.api, stack.service, { auth: { persistSession: false } }) as any
    const { error: unkept } = await service.from('events').insert({ type: '$autocapture', path: '/', session_id: crypto.randomUUID(), anon_id: crypto.randomUUID(), occurred_at: new Date().toISOString(), props: { $elements_chain: 'a:text="x"' } })
    if (unkept) throw new Error(unkept.message)
    const { ctx, page, tab } = await adminPage()
    await tab('Heatmaps')
    await page.locator('.an-hm-iframe').waitFor()
    const listed = await page.locator('.an-hm-bar select').nth(1).evaluate((s: any) => ({ open: s.value, names: [...s.options].map((o: any) => o.text) }))
    check('the tab opens on the newest version it can draw, with the clicks that carry none listed last', listed.open === own.v && listed.names.at(-1) === 'No page version', JSON.stringify(listed))
    const drawn = await until<any>(() => page.locator('.an-hm-iframe').evaluate((f: any) => {
      const d = f.contentDocument, heat = d ? [...d.querySelectorAll('[data-pk-heat] img')] as any[] : []
      return { page: !!d?.querySelector('#app'), heat: heat.length > 0 && heat.every((i) => i.complete && i.naturalWidth > 0), top: document.querySelector('.an-hm-list li')?.textContent || '' }
    }), (v) => v.page && v.heat && v.top.includes(CTA.a), 30000)
    check('and the Heatmaps tab draws it on the copy', drawn.page && drawn.heat && drawn.top.includes(CTA.a), JSON.stringify(drawn))
    await shoot(page, 'heatmap-rows.png')
    await ctx.close()
  }
} catch (e: any) { check('the run finished', false, String(e?.stack || e).slice(0, 1500)) } finally {
  fs.writeFileSync(configFile, config)
  for (const f of Object.keys(added)) fs.rmSync(f, { force: true })
  await browser.close(); server.close()
}
if (failures.length) { console.log(`\n${failures.length} failed`); leave(1) }
console.log('\nall passed')
process.exit(0)
