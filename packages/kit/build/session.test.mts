/*
 * THE SESSION (openspec: session): each scenario of openspec/changes/session-api/specs/session/spec.md, driven on the
 * machinery (src/lib/session-core.ts) with a storage of its own and a backend that counts what it is asked. The tabs are
 * two sessions on one storage, the browser's 'storage' event played by the storage itself.
 */
import assert from 'node:assert/strict'
import { createSession, STORAGE_KEY, storedSession, type SessionOptions } from '../src/lib/session-core.js'
import { authOf, durationOf } from './site.mjs'

let pass = 0, fail = 0
const ok = async (name: string, fn: () => unknown) => { try { await fn(); pass++ } catch (e: any) { fail++; console.log('  FAIL ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    ')) } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const HOUR = 60 * 60 * 1000

/* localStorage, and the event another tab would hear when it changes */
class Store {
  m = new Map<string, string>()
  tabs: ((e: { key: string | null; newValue: string | null }) => void)[] = []
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, String(v)); for (const t of this.tabs) t({ key: k, newValue: String(v) }) }
  removeItem(k: string) { this.m.delete(k); for (const t of this.tabs) t({ key: k, newValue: null }) }
  clear() { this.m.clear() }
}

/* a backend whose answers can be changed, counting every read */
function backend(answers: Record<string, unknown>) {
  const asked: string[] = []
  return { asked, answers, fetchOf: (name: string) => async ({ userId }: { userId: string }) => { asked.push(`${userId}:${name}`); return structuredClone(answers[name]) } }
}

function session(store: Store | null, b: ReturnType<typeof backend>, o: Partial<SessionOptions> = {}, tab = false) {
  const s = createSession({
    storage: store as any, maxAge: 24 * HOUR, staleTime: 5 * 60 * 1000, client: async () => null, ...o,
    listen: tab && store ? (fn) => { store.tabs.push(fn); return () => {} } : undefined,
  })
  for (const name of Object.keys(b.answers)) s.define(name, b.fetchOf(name) as any)
  return s
}
const settled = (s: ReturnType<typeof createSession>) => new Promise<void>((done) => {
  const t = setInterval(() => { if (s.status.value !== 'loading') { clearInterval(t); done() } }, 5)
})
const saved = (store: Store) => JSON.parse(store.getItem(STORAGE_KEY) || 'null')
const KIT = { profile: { roles: ['admin'], email_verified_at: '2026-12-01' }, face: { id: 'u1', avatar: 'a' }, entitlements: { class: 'subscribed', tiers: [] } }

/* a member who signed in before: one visit fetches and saves */
async function visited(store: Store, answers: Record<string, unknown> = KIT) {
  const b = backend(answers)
  const first = session(store, b)
  await first.begin({ id: 'u1' })
  await settled(first)
  await sleep(400)   /* the persister writes on a 250ms throttle */
  first.dispose()
  return b
}

await ok('a returning member: a fresh saved identity settles the session with no read', async () => {
  const store = new Store()
  await visited(store)
  const b = backend(KIT)
  const s = session(store, b)
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'authenticated')
  assert.deepEqual(s.values.value.profile, KIT.profile)
  await sleep(50)
  assert.deepEqual(b.asked, [], 'nothing was asked of the backend')
})

await ok('a stale identity: settles at once from what was saved, is refetched, and a changed answer replaces it', async () => {
  const store = new Store()
  await visited(store)
  const b = backend({ ...KIT, profile: { roles: ['editor'], email_verified_at: '2026-12-01' } })
  const s = session(store, b, { staleTime: 0 })
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'authenticated', 'settled from the saved identity')
  assert.deepEqual((s.values.value.profile as any).roles, ['admin'], 'the saved answer first')
  await sleep(100)
  assert.ok(b.asked.includes('u1:profile'), 'refetched behind the page')
  assert.deepEqual((s.values.value.profile as any).roles, ['editor'], 'the changed role replaced it')
})

await ok('nothing saved: the session settles only once the identity is fetched', async () => {
  const b = backend(KIT)
  const s = session(new Store(), b)
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'loading')
  await settled(s)
  assert.equal(s.status.value, 'authenticated')
  assert.deepEqual(b.asked.sort(), ['u1:entitlements', 'u1:face', 'u1:profile'])
})

await ok('past its maximum age: fetched before the session settles', async () => {
  const store = new Store()
  await visited(store)
  const b = backend(KIT)
  const s = session(store, b, { maxAge: 100, staleTime: 50 })
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'loading', 'the old identity was not used')
  await settled(s)
  assert.equal(b.asked.length, 3)
})

await ok('a site that shortens maxAge to 1h: a two-hour-old identity is fetched first', async () => {
  const store = new Store()
  await visited(store)
  const b = backend(KIT)
  const s = session(store, b, { maxAge: durationOf('1h', 'auth.session.maxAge'), staleTime: 0, now: () => Date.now() + 2 * HOUR })
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'loading')
  await settled(s)
  assert.equal(b.asked.length, 3)
})

await ok('another person: never answered from the first person\'s saved identity, and theirs is dropped', async () => {
  const store = new Store()
  await visited(store)
  const b = backend(KIT)
  const s = session(store, b)
  await s.begin({ id: 'u2' })
  assert.equal(s.status.value, 'loading')
  await settled(s)
  assert.deepEqual(b.asked.sort(), ['u2:entitlements', 'u2:face', 'u2:profile'])
  await sleep(400)
  const ids = (saved(store)?.clientState?.queries || []).map((q: any) => q.queryKey[1])
  assert.ok(!ids.includes('u1'), 'nothing of the first person stays saved')
})

await ok('sign-out: nothing of their identity remains saved', async () => {
  const store = new Store()
  await visited(store)
  const s = session(store, backend(KIT))
  await s.begin({ id: 'u1' })
  await s.end()
  await sleep(400)
  assert.equal(s.status.value, 'guest')
  const left = saved(store)?.clientState?.queries || []
  assert.equal(left.length, 0)
})

await ok('another tab: a refetched, changed identity reaches every open tab without a reload', async () => {
  const store = new Store()
  await visited(store)
  const one = session(store, backend(KIT), {}, true)
  const b2 = backend({ ...KIT, entitlements: { class: 'paid', tiers: [] } })
  const two = session(store, b2, {}, true)
  await one.begin({ id: 'u1' }); await two.begin({ id: 'u1' })
  assert.equal((one.values.value.entitlements as any).class, 'subscribed')
  await two.refresh('entitlements')
  await sleep(400)
  assert.equal((one.values.value.entitlements as any).class, 'paid', 'the first tab took the second\'s answer')
})

await ok('a module\'s field: saved and fresh, answered with no read', async () => {
  const store = new Store()
  await visited(store, { ...KIT, plan: { seats: 3 } })
  const b = backend({ ...KIT, plan: { seats: 3 } })
  const s = session(store, b)
  await s.begin({ id: 'u1' })
  assert.deepEqual(s.values.value.plan, { seats: 3 })
  await sleep(50)
  assert.deepEqual(b.asked, [])
})

await ok('a release that saves another shape: the old copy is thrown away', async () => {
  const store = new Store()
  await visited(store)
  const old = saved(store); old.buster = 'pk-session-0'; store.setItem(STORAGE_KEY, JSON.stringify(old))
  const b = backend(KIT)
  const s = session(store, b)
  await s.begin({ id: 'u1' })
  assert.equal(s.status.value, 'loading')
  await settled(s)
  assert.equal(b.asked.length, 3)
})

await ok('the server render: no storage, a guest, nothing kept', async () => {
  const s = session(null, backend(KIT))
  await s.begin(null)
  assert.equal(s.status.value, 'guest')
})

await ok('the stored session names the member, without Supabase', async () => {
  const store = new Store()
  store.setItem('sb-abc-auth-token', JSON.stringify({ access_token: 't', user: { id: 'u1' } }))
  assert.equal(storedSession(store as any).user.id, 'u1')
  assert.equal(storedSession(new Store() as any), null)
})

await ok('auth.session: durations, defaults and refusals', () => {
  assert.deepEqual(authOf({}), { session: { maxAge: 24 * HOUR, staleTime: 5 * 60 * 1000 } })
  assert.deepEqual(authOf({ auth: { session: { maxAge: '1h', staleTime: '90s' } } }), { session: { maxAge: HOUR, staleTime: 90 * 1000 } })
  assert.throws(() => authOf({ auth: { session: { maxAge: 'soon' } } }), /not a duration/)
  assert.throws(() => authOf({ auth: { session: { maxage: '1h' } } }), /not a setting/)
  assert.throws(() => authOf({ auth: { session: { maxAge: '1m', staleTime: '1h' } } }), /longer than maxAge/)
})

console.log(`session: ${pass} passed${fail ? ', ' + fail + ' failed' : ''}`)
process.exit(fail ? 1 : 0)
