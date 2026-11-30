/*
 * THE TWO-STEP SIGN-IN POLICY, under Node (openspec: two-factor-auth): the file compiled — the default, offers, the three
 * site shapes, every refused rule named — the patterns matched as the browser and the functions match them, a session's
 * assurance read from its token, and the local config switching authenticator apps on with the module. The served flow
 * is two-factor-db's; the screens are two-factor's.
 *
 *   node --import=./build/workspace-ts.mjs modules/two-factor/tests/two-factor-policy.test.mts
 */
import assert from 'node:assert/strict'
import { compilePolicy, serialisePolicy, DEFAULT_POLICY } from '../build/io.mjs'
import { matches, routeRequired, functionRequired, coversAdmin, requirementsOf, aalOf, ROUTE_PATTERN, FUNCTION_PATTERN } from '../../../supabase/functions/_shared/two-factor.js'
import { twoFactorToml } from '../build/config.mjs'
import matter from 'gray-matter'

const catalog = { offers: { 'inner-circle': { key: 'inner-circle', kind: 'membership', tier: 'inner' }, 'mentorship': { key: 'mentorship', kind: 'product' } }, sessions: [{ slug: 'intro-call' }] }
const C = (data: any) => compilePolicy(data, { catalog })

/* ---- the default: offered to everyone, required of nobody ---- */
assert.deepEqual(C(null).policy, { offer: 'everyone', require: [] })
assert.deepEqual(C(DEFAULT_POLICY).policy, { offer: 'everyone', require: [] })
assert.deepEqual(C({}).faults, [])

/* ---- the three sites ---- */
assert.deepEqual(C({ offer: 'nobody' }).policy, { offer: 'nobody', require: [] }, 'a site that offers nobody')
const admins = C({ offer: 'nobody', require: [{ who: { role: 'admin' }, routes: ['/admin/*'] }] })
assert.deepEqual(admins.faults, [])
assert.deepEqual(admins.policy.require, [{ who: [{ role: ['admin'] }], routes: ['/admin/*'], functions: [] }], 'administrators, at /admin/* only')
assert.deepEqual(C({ offer: 'everyone' }).policy, { offer: 'everyone', require: [] }, 'optional for everyone')

/* ---- the audience grammar, as every audience on the site writes it ---- */
const mixed = C({ offer: [{ tier: 'inner' }, { bought: 'mentorship' }], require: [{ who: [{ role: ['admin', 'support'] }, { booking: 'intro-call' }], functions: ['payouts', 'social-*'] }] })
assert.deepEqual(mixed.faults, [])
assert.deepEqual(mixed.policy.offer, [{ tier: 'inner' }, { product: 'mentorship' }], 'bought is written as the offer\'s key')
assert.deepEqual(mixed.policy.require[0].who, [{ role: ['admin', 'support'] }, { booking: 'intro-call' }])
assert.deepEqual(C({ require: [{ routes: ['/app/*'] }] }).policy.require[0].who, [], 'no who: everyone signed in')

/* ---- refused, and named where it was written ---- */
const has = (r: any, re: RegExp) => r.faults.some((f: string) => re.test(f))
assert.ok(has(C({ require: [{ who: { tier: 'outer' }, routes: ['/admin/*'] }] }), /require\[1\]\.who.*outer/), 'a tier no membership declares')
assert.ok(has(C({ offer: { bought: 'nothing-sold' } }), /offer.*nothing-sold/), 'an offer the site does not sell')
assert.ok(has(C({ require: [{ who: { booking: 'no-such-call' } }] }), /no-such-call/), 'a booking type the site lacks')
assert.ok(has(C({ require: [{ routes: ['admin'] }] }), /routes: "admin" is an address/), 'an address without its slash')
assert.ok(has(C({ require: [{ functions: ['Payouts!'] }] }), /functions: "Payouts!" is a server function/), 'a function name that is not one')
assert.ok(has(C({ offer: 'sometimes' }), /offer: "sometimes"/))
assert.ok(has(C({ require: [{ where: ['/admin'] }] }), /"where" is not one of who, routes, functions/))
assert.ok(has(C({ often: true }), /"often" is not one of offer, require/))

/* ---- the file written back from the admin's form reads as the same policy ---- */
const back = matter(serialisePolicy({ offer: 'nobody', require: [{ who: { role: ['admin'] }, routes: ['/admin/*'] }] })).data
assert.deepEqual(C(back).policy, admins.policy)

/* ---- patterns, as the browser and the functions read them ---- */
assert.ok(matches('/admin/*', '/admin') && matches('/admin/*', '/admin/people/x') && !matches('/admin/*', '/administer'), '/admin/* is /admin and under it, not a prefix of a word')
assert.ok(matches('/admin', '/admin') && !matches('/admin', '/admin/people'), 'an address alone is exact')
assert.ok(matches('/app*', '/app') && matches('/app*', '/appointments'), 'a bare trailing * is a prefix')
assert.ok(matches('*', '/anything') && matches('social-*', 'social-promote') && !matches('social-*', 'support'))
assert.ok(ROUTE_PATTERN.test('/admin/*') && !ROUTE_PATTERN.test('admin') && FUNCTION_PATTERN.test('social-*') && !FUNCTION_PATTERN.test('Social'))
const reqs = requirementsOf([{ routes: ['/admin/*'], functions: [] }, { routes: [], functions: ['payouts'] }])
assert.ok(routeRequired(reqs, '/admin/people') && !routeRequired(reqs, '/content'), 'a page under the admin, and not a page outside it')
assert.ok(functionRequired(reqs, 'payouts') && !functionRequired(reqs, 'ingest'))
assert.ok(coversAdmin(reqs) && !coversAdmin(requirementsOf([{ routes: ['/app/*'], functions: [] }])), 'the admin, and only a requirement reaching it')
assert.ok(routeRequired(requirementsOf([{}]), '/anywhere') && functionRequired(requirementsOf([{}]), 'any') && coversAdmin(requirementsOf([{}])), 'neither routes nor functions: everywhere')

/* ---- a session's assurance, from its token ---- */
const tok = (claims: any) => 'h.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.s'
assert.equal(aalOf(tok({ aal: 'aal2' })), 'aal2')
assert.equal(aalOf(tok({ aal: 'aal1' })), 'aal1')
assert.equal(aalOf(tok({})), 'aal1', 'no claim is aal1')
assert.equal(aalOf('not a token'), 'aal1')

/* ---- the local stack's sign-in enrols authenticator apps while the module is on ---- */
const tpl = '[auth.mfa.totp]\nenroll_enabled = false\nverify_enabled = false\n'
assert.match(twoFactorToml(tpl, true), /enroll_enabled = true\nverify_enabled = true/)
assert.equal(twoFactorToml(tpl, false), tpl, 'off: the template stands')
assert.match(twoFactorToml(twoFactorToml(tpl, true), false), /enroll_enabled = false\nverify_enabled = false/, 'switched off again: off again')
assert.equal(twoFactorToml('[auth.mfa.totp]\nenroll_enabled = true\nverify_enabled = true\n\n[auth.mfa.phone]\nenroll_enabled = false\n', true).match(/enroll_enabled = true/g)?.length, 1, 'only the authenticator block')

console.log('✔ two-factor-policy: the default, the three sites, the grammar, refusals, patterns, assurance, the config')
