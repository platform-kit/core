/*
 * THE READER'S STATE (openspec: platform-data): each scenario of openspec/changes/local-store-without-loro/specs/
 * platform-data/spec.md on the store itself (src/lib/store.ts, createStore), each device a store over a storage of its
 * own and a clock the test moves; the account's copy is the snapshot one device pushed. Then the kit's code and its
 * packages, read for loro-crdt.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from '../src/lib/store.js'

let pass = 0, fail = 0
const ok = async (name: string, fn: () => unknown) => { try { await fn(); pass++ } catch (e: any) { fail++; console.log('  FAIL ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    ')) } }

class Mem {
  m = new Map<string, string>()
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, String(v)) }
  removeItem(k: string) { this.m.delete(k) }
}
let clock = 1000
const device = (ls = new Mem()) => createStore(ls, { now: () => clock, delay: 0 })

await ok('two devices merged: the later change kept, the other key gained, the changed keys told', () => {
  const phone = device(), laptop = device()
  clock = 2000; phone.set('dl.place', '"ch1"'); phone.set('dl.only-phone', '"p"')
  const account = phone.snapshot()
  clock = 3000; laptop.set('dl.place', '"ch4"')
  const told: string[][] = []
  laptop.onReconcile((k) => told.push(k))
  const changed = laptop.merge(account)
  assert.equal(laptop.get('dl.place'), '"ch4"', 'the laptop changed it later')
  assert.equal(laptop.get('dl.only-phone'), '"p"')
  assert.deepEqual(changed, ['dl.only-phone'])
  assert.deepEqual(told, [['dl.only-phone']])
  /* and the other way: the phone takes the laptop's later value */
  phone.merge(laptop.snapshot())
  assert.equal(phone.get('dl.place'), '"ch4"')
})

await ok('a deletion is not undone by an older copy', () => {
  const a = device()
  clock = 4000; a.set('dl.mark', '"x"')
  const account = a.snapshot()
  clock = 5000; a.del('dl.mark')
  assert.deepEqual(a.merge(account), [])
  assert.equal(a.get('dl.mark'), null)
  /* and a deletion that is newer reaches the other device */
  const b = device()
  clock = 4500; b.set('dl.mark', '"x"')
  assert.deepEqual(b.merge(a.snapshot()), ['dl.mark'])
  assert.equal(b.get('dl.mark'), null)
})

await ok('a guest\'s state survives sign-in, and the copy pushed back holds it', () => {
  const account = device()
  clock = 6000; account.set('dl.book', '"old"'); account.set('dl.theme-old', '"y"')
  const theirs = account.snapshot()
  const guest = device()
  clock = 7000; guest.set('dl.book', '"read on as a guest"')
  guest.merge(theirs)
  assert.equal(guest.get('dl.book'), '"read on as a guest"')
  assert.equal(guest.get('dl.theme-old'), '"y"')
  const pushed = JSON.parse(guest.snapshot())
  assert.equal(pushed.kv['dl.book'], '"read on as a guest"')
  assert.equal(pushed.kv['dl.theme-old'], '"y"')
})

await ok('an old Loro copy changes nothing and is replaced at the next push', () => {
  const ls = new Mem()
  ls.setItem('dl.loro', 'bG9ybw==')
  const a = device(ls)
  assert.equal(ls.getItem('dl.loro'), null, 'the snapshot an earlier store kept is deleted')
  clock = 8000; a.set('dl.k', '"v"')
  for (const old of ['bG9ybyBzbmFwc2hvdCBieXRlcw==', '', '{"not":"ours"}', null]) assert.deepEqual(a.merge(old as any), [])
  assert.equal(a.get('dl.k'), '"v"')
  assert.equal(JSON.parse(a.snapshot()).v, 1, 'what is pushed is the store\'s own format')
})

await ok('the copy survives a reload; a value saved before times existed loses to any later change', () => {
  const ls = new Mem()
  ls.setItem('dl.kv', JSON.stringify({ 'dl.old': '"before"' }))
  const a = device(ls)
  assert.equal(a.get('dl.old'), '"before"')
  const other = device()
  clock = 9000; other.set('dl.old', '"after"')
  a.merge(other.snapshot())
  assert.equal(a.get('dl.old'), '"after"')
  a.flush()
  const again = device(ls)
  assert.equal(again.get('dl.old'), '"after"')
})

await ok('a sign-out forgets everything but the device\'s preferences, and the next account wins every key', () => {
  const a = device()
  clock = 10000; a.set('dl.theme', '"dark"'); a.set('dl.mine', '"1"'); a.del('dl.gone')
  a.reset()
  assert.equal(a.get('dl.mine'), null)
  assert.equal(a.get('dl.theme'), '"dark"')
  const next = device()
  clock = 500; next.set('dl.gone', '"theirs"')   /* older than anything the last person did here */
  a.merge(next.snapshot())
  assert.equal(a.get('dl.gone'), '"theirs"')
})

await ok('no WebAssembly store: nothing imports loro-crdt and the package is not a dependency', () => {
  const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(fs.readFileSync(path.join(KIT, 'package.json'), 'utf8'))
  for (const f of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) assert.ok(!pkg[f] || !('loro-crdt' in pkg[f]), f + ' names loro-crdt')
  const hits: string[] = []
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.tsbuild', 'dist', '.git'].includes(e.name)) continue
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(m?[jt]s|vue)$/.test(e.name) && !p.endsWith('local-store.test.mts') && /from\s*['"]loro-crdt|import\(\s*['"]loro-crdt/.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(KIT, p))
    }
  }
  for (const d of ['src', 'theme/src', 'modules', 'vite', 'build']) if (fs.existsSync(path.join(KIT, d))) walk(path.join(KIT, d))
  assert.deepEqual(hits, [])
})

console.log(`local-store: ${pass} passed${fail ? ', ' + fail + ' failed' : ''}`)
process.exit(fail ? 1 : 0)
