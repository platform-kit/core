/*
 * AN OFFER SOLD ONCE PER PERSON, AS THE CATALOGUE COMPILES IT (openspec: offer-once-per-person).
 *
 * The limit is carried onto the offer only where a file set it, so an unmarked offer compiles to the record it had
 * before; a subscription is held rather than bought again, so marking one is refused, as is anything but true or
 * false. The server's refusals are offer-once-checkout.test.mts, on a stack.
 */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asStore } from './store/index.mjs'
import { compileCatalog } from './catalog.mjs'

let pass = 0
const t = async (name: string, fn: () => Promise<void> | void) => { await fn(); pass++; console.log('  ok  ' + name) }

async function catalogOf(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'once-'))
  const dir = join(root, 'content/store/products')
  await mkdir(dir, { recursive: true })
  for (const [name, body] of Object.entries(files)) await writeFile(join(dir, name + '.md'), `---\n${body.trim()}\n---\nBody\n`)
  try { return await compileCatalog({ store: asStore(root), root }) } finally { await rm(root, { recursive: true, force: true }) }
}
const refused = async (files: Record<string, string>, re: RegExp) =>
  assert.rejects(() => catalogOf(files), (e: any) => { assert.match(e.message, re); return true })

const SESSION = `
title: A first session
sku: first-session
key: f1a5e551
kind: session
billing: once
price: 50`

console.log('\nAN OFFER SOLD ONCE PER PERSON\n')

await t('a file that marks it carries the limit onto the offer', async () => {
  const { offers } = await catalogOf({ first: SESSION + '\nonce: true' })
  assert.equal(offers['first-session'].once, true)
})

await t('an unmarked offer compiles to the record it had before', async () => {
  const { offers: plain } = await catalogOf({ first: SESSION })
  const { offers: off } = await catalogOf({ first: SESSION + '\nonce: false' })
  assert.equal('once' in plain['first-session'], false)
  assert.deepEqual(off['first-session'], plain['first-session'])
})

await t('a subscription marked once is refused, naming the file and the field', () =>
  refused({ member: `
title: Membership
sku: member
key: 0ce0ce01
kind: membership
tier: tier-1
rank: 1
billing: subscription
period: monthly
price: 10
once: true` }, /member\.md: once is for something bought once/))

await t('anything but true or false is refused', () =>
  refused({ first: SESSION + '\nonce: "yes"' }, /first\.md: once "yes" — write true or false/))

console.log(`\n${pass} passed`)
