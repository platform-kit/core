/*
 * A PRICING CARD READS ITS OFFER (openspec: store-pricing).
 *
 * An offer is described once, in its own file; a rung that names it takes every word it does not
 * write itself from there, a shared offer-less rung is written once in the storefront, and nothing is
 * generated from any other field of the offer.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveRung } from '../src/lib/pricing-rungs.js'

const WORDS = { 'pricing-per-month': '/ month', 'pricing-per-week': '/ week', 'pricing-per-once': '/ once' }
const group = { sku: 'group', title: 'Group', subtitle: 'With a coach.', features: ['Weekly call', 'Chat within 48 hours'], cta: 'Apply', price: 500, period: 'monthly', billing: 'subscription', 'chat-hours': 72 } as any
const trial = { sku: 'trial', title: 'Trial', subtitle: 'Once.', features: ['One call'], cta: 'Book', price: 555, billing: 'once' }

test('a page lists an offer by its sku alone: the card is the offer\'s words and price', () => {
  const r = resolveRung({ sku: 'group', featured: true }, [group], {}, WORDS)
  assert.equal(r.name, 'Group')
  assert.equal(r.tagline, 'With a coach.')
  assert.deepEqual(r.features, ['Weekly call', 'Chat within 48 hours'])
  assert.equal(r.cta, 'Apply')
  assert.equal(r.price, '$500')
  assert.equal(r.per, '/ month')
  assert.equal(r.featured, true)
})

test('an offer\'s words change in one place, and every rung naming it follows', () => {
  const edited = { ...group, features: ['Two calls a week'] }
  for (const page of [{ sku: 'group' }, { sku: 'group', featured: true }]) assert.deepEqual(resolveRung(page, [edited], {}, WORDS).features, ['Two calls a week'])
})

test('a word the page writes wins, and the rest still comes from the offer', () => {
  const r = resolveRung({ sku: 'group', tagline: 'Our own line.', price: '$450' }, [group], {}, WORDS)
  assert.equal(r.tagline, 'Our own line.')
  assert.equal(r.name, 'Group')
  assert.equal(r.price, '$450')
})

test('an offer priced by its terms gets no plain price filled in', () => {
  const r = resolveRung({ sku: 'group' }, [group], {}, WORDS, true)
  assert.equal(r.price, undefined)
  assert.equal(r.name, 'Group')
})

test('a one-off offer is priced once', () => {
  const r = resolveRung({ sku: 'trial', href: '/book' }, [trial], {}, WORDS)
  assert.equal(r.price, '$555')
  assert.equal(r.per, '/ once')
  assert.equal(r.href, '/book')
})

test('a shared offer-less rung is written once in the storefront and named by use', () => {
  const named = { free: { name: 'Free', price: '$0', per: 'forever', features: ['The quiz'], cta: 'Take the quiz', href: '/app' } }
  const r = resolveRung({ use: 'free', wide: true }, [], named, WORDS)
  assert.equal(r.name, 'Free')
  assert.deepEqual(r.features, ['The quiz'])
  assert.equal(r.wide, true)
  assert.equal(r.use, undefined)
  assert.equal(resolveRung({ use: 'missing' }, [], named, WORDS), null)
})

test('nothing is generated from any other field of the offer', () => {
  const quiet = { ...group, features: ['Weekly call'] }
  const r = resolveRung({ sku: 'group' }, [quiet], {}, WORDS)
  assert.deepEqual(r.features, ['Weekly call'])
  assert.ok(!JSON.stringify(r.features).includes('72'))
})

test('a rung that names no offer is as the page wrote it', () => {
  const r = resolveRung({ name: 'Custom', price: '$9', features: ['One'] }, [group], {}, WORDS)
  assert.deepEqual(r, { name: 'Custom', price: '$9', features: ['One'] })
})
