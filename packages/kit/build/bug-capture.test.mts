/*
 * BUG CAPTURE IN THE BROWSER (openspec: posthog-js-capture): a report carries a replay that can be played, an error is
 * counted once however often capture is started, and a site with no analytics source loads no posthog-js. The theme's
 * own capture runs here, bundled, with rrweb, posthog-js and the backend client stood in for.
 *
 *   node --import=./build/workspace-ts.mjs build/bug-capture.test.mts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const CAPTURE = fileURLToPath(new URL('../theme/src/lib/posthog-capture.ts', import.meta.url))
const STAND_INS: Record<string, string> = {
  'posthog-js': 'globalThis.__t.loaded = true; export default { init: (k, o) => { globalThis.__t.init = o }, capture: (e, p, o) => { const t = globalThis.__t; const sent = e === "page_scroll" ? { event: e, properties: p } : t.init.before_send({ event: e, properties: { ...p }, timestamp: o && o.timestamp }); if (sent) t.captured.push({ e, at: sent.timestamp, ...sent.properties }) }, captureException: (e, p) => { globalThis.__t.exceptions.push(p) }, startSessionRecording() {} }',
  rrweb: 'export const EventType = { Meta: 4 }; export const record = (o) => { globalThis.__t.record = o; return () => {} }',
  '#site/analytics': 'export const sources = globalThis.__t.sources',
  'platformkit/lib/supabase-env.js': 'export const configured = globalThis.__t.backend; export const getSupabase = async () => ({ rpc: async (n, a) => { globalThis.__t.reports.push(a); return {} } })',
  'platformkit/lib/experiments.js': 'export const assignedVariant = () => ""',
  'platformkit/lib/heatmap-keys.js': 'export const actionableOf = (e) => e; export const placeOf = (e) => (e.isConnected ? e.place : "")',
}
const bundled = await build({
  entryPoints: [CAPTURE], bundle: true, write: false, format: 'iife', globalName: 'capture', logLevel: 'silent',
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.VITE_SUPABASE_URL': '""' },
  plugins: [{ name: 'stand-ins', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in STAND_INS ? { path: a.path, namespace: 'stand-in' } : undefined))
    b.onLoad({ filter: /.*/, namespace: 'stand-in' }, (a) => ({ contents: STAND_INS[a.path], loader: 'js' }))
  } }],
})
const settle = () => new Promise((r) => setTimeout(r, 20))

async function page(sources: unknown[], backend = true, app: any = null, answer: () => Promise<any> = async () => ({})) {
  const heard: Record<string, Array<(e: any) => void>> = {}
  const t: any = { sources, backend, reports: [], exceptions: [], captured: [], ticks: [], loaded: false, record: null, init: null }
  const w: any = {
    __t: t, URLSearchParams, console, setTimeout, clearTimeout, setInterval: (f: () => void) => { t.ticks.push(f); return 0 }, innerHeight: 900,
    location: { pathname: '/a', search: '', href: 'http://x/a' },
    document: { readyState: 'complete', visibilityState: 'visible', getElementById: () => app },
    requestIdleCallback: (f: () => void) => setTimeout(f, 0), requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
    addEventListener: (n: string, f: (e: any) => void) => { (heard[n] ??= []).push(f) },
    fetch: async () => ({ ok: true, json: answer }),
  }
  w.window = w
  vm.runInNewContext(bundled.outputFiles[0].text + '\nglobalThis.capture = capture', w)
  w.capture.startBugCapture()
  w.capture.startBugCapture()
  await settle()
  const fail = async (message = 'broke') => { for (const f of heard.error || []) f({ message, error: Object.assign(new Error(message), { stack: 'at a' }) }); await settle() }
  const tell = (name: string) => { for (const f of heard[name] || []) f({}) }
  return { t, fail, tell, w }
}
const META = 4, FULL = 2, STEP = 3
/* rrweb's order: a page's size, its whole picture, then the steps after it; a checkout starts that again */
const emit = (t: any, type: number, checkout = false) => t.record.emit({ type, timestamp: 0, data: {} }, checkout)
const picture = (t: any, checkout = false) => { emit(t, META, checkout); emit(t, FULL, checkout) }
/* copied out of the page's own realm, so it compares */
const events = (r: any) => r.p_payload.replay && Array.from(r.p_payload.replay.events)
const SOURCE = [{ key: 'pk_1' }]

test('the parts of PostHog the site does not serve are never asked for', async () => {
  const { t } = await page(SOURCE)
  for (const part of ['disable_session_recording', 'disable_surveys', 'disable_product_tours', 'disable_conversations']) assert.equal(t.init[part], true, part)
})

test('how far down a visit got is kept when the page is redrawn under the reader', async () => {
  /* a block of the page; one no longer in it measures as nothing, as a browser answers for it */
  const block = (place: string, top: number): any => ({ place, isConnected: true, getBoundingClientRect() { return this.isConnected ? { top, height: 400 } : { top: 0, height: 0 } } })
  const draw = () => [block('first', 0), block('second', 500), block('third', 1200)]
  let blocks = draw()
  const { t, tell } = await page(SOURCE, true, { querySelectorAll: () => blocks })
  const look = () => { for (const f of t.ticks) f() }
  look()
  for (const b of blocks) b.isConnected = false
  blocks = draw()
  look()
  tell('pagehide')
  await settle()
  const sent = t.captured.filter((c: any) => c.e === 'page_scroll')
  assert.equal(sent.length, 1, 'the visit is sent')
  assert.equal(sent[0].block, 'second', 'the deepest block that came into view')
  assert.equal(sent[0].part, 1)
})

test('a click made before the page version is known waits for it, as of when and where it was made', async () => {
  let arrive = (_: any) => {}
  const { t, w } = await page(SOURCE, true, null, () => new Promise((r) => { arrive = r }))
  const click = (at: string) => { const sent = t.init.before_send({ event: '$autocapture', properties: { $elements_chain: 'a' }, timestamp: at }); if (sent) t.captured.push({ e: 'now', ...sent.properties }) }
  click('09:00')
  assert.equal(t.captured.length, 0, 'not sent yet')
  w.location.pathname = '/b'
  arrive({ '/a': { v: 'one' }, '/b': { v: 'two' } })
  await settle()
  assert.equal(t.captured.length, 1, 'sent once')
  assert.equal(t.captured[0].page_version, 'one', 'the page it was made on, not the one gone to since')
  assert.equal(t.captured[0].at, '09:00')
  assert.equal(t.captured[0].$elements_chain, 'a')
  assert.ok(!('page_held' in t.captured[0]), 'the mark it was held under is not stored')
  click('09:01')
  assert.equal(t.captured[1].page_version, 'two', 'a later click goes at once')
})

test('a reader who leaves before the version arrives still has the click sent', async () => {
  const { t, tell } = await page(SOURCE, true, null, () => new Promise(() => {}))
  t.init.before_send({ event: '$autocapture', properties: {}, timestamp: '09:00' })
  tell('pagehide')
  await settle()
  assert.equal(t.captured.filter((c: any) => c.e === '$autocapture').length, 1)
})

test('an error is reported once, though both entry files start the capture', async () => {
  const { t, fail } = await page(SOURCE)
  await fail()
  assert.equal(t.reports.length, 1)
  assert.equal(t.exceptions.length, 1)
})

test('a report carries the replay, whole picture first', async () => {
  const { t, fail } = await page(SOURCE)
  assert.ok(t.record, 'the recorder is started')
  picture(t); for (let i = 0; i < 5; i++) emit(t, STEP)
  await fail()
  assert.deepEqual(events(t.reports[0])!.map((e: any) => e.type), [META, FULL, STEP, STEP, STEP, STEP, STEP])
})

test('a long visit keeps the latest stretch, and it can still be played from its start', async () => {
  const { t, fail } = await page(SOURCE)
  const every = t.record.checkoutEveryNth
  assert.ok(every > 0, 'rrweb is asked for a fresh picture now and then')
  for (let c = 0; c < 6; c++) { picture(t, c > 0); for (let i = 0; i < every; i++) emit(t, STEP) }
  await fail()
  const sent: any[] = events(t.reports[0])
  assert.equal(sent[0].type, META); assert.equal(sent[1].type, FULL)
  assert.ok(sent.length <= 2 * (every + 2), `bounded: ${sent.length}`)
})

test('a replay is sent once for an error, never in the analytics event, and never as an empty one', async () => {
  const { t, fail } = await page(SOURCE)
  await fail('early')
  assert.equal('replay' in t.reports[0].p_payload, false, 'nothing recorded yet')
  picture(t); emit(t, STEP)
  await fail('late'); await fail('late')
  assert.ok(events(t.reports[1]))
  assert.equal('replay' in t.reports[2].p_payload, false, 'the repeat counts a hit and leaves the stored replay')
  assert.ok(t.exceptions.every((p: any) => !('replay' in p)), 'the door refuses a row that size')
})

test('what a reader types is masked', async () => {
  const { t } = await page(SOURCE)
  assert.equal(t.record.maskAllInputs, true)
})

test('posthog-js records no session of its own', async () => {
  const { t } = await page(SOURCE)
  assert.equal(t.init.disable_session_recording, true)
})

test('a site with no backend records nothing', async () => {
  const { t } = await page([], false)
  assert.equal(t.record, null)
})

test('a site with no analytics source loads no posthog-js, and still reports its errors', async () => {
  const { t, fail } = await page([])
  await fail()
  assert.equal(t.loaded, false)
  assert.equal(t.reports.length, 1)
})
