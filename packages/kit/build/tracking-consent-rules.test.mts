/*
 * THE CONSENT RULES, under Node (openspec: tracking-consent): the region from a country header, else the browser's time
 * zone; who is asked first; the one answer, with Global Privacy Control as an opt-out; how an answer was given; Meta's
 * click id. The browser's flow — banner, footer link, the Pixel loading or not — is tracking-consent.test.mts.
 *
 *   node --import=./build/workspace-ts.mjs build/tracking-consent-rules.test.mts
 */
import assert from 'node:assert/strict'
import { regionOf, asks, answerOf, howOf, fbcOf, OPT_IN_COUNTRIES } from '../src/lib/consent-rules.js'

/* ---- the region ---- */
assert.equal(regionOf({ timeZone: 'Europe/Berlin' }), 'opt-in', 'a German time zone is asked first')
assert.equal(regionOf({ timeZone: 'Europe/London' }), 'opt-in', 'the UK is asked first')
assert.equal(regionOf({ timeZone: 'Europe/Zurich' }), 'opt-in', 'Switzerland is asked first')
assert.equal(regionOf({ timeZone: 'Atlantic/Canary' }), 'opt-in', 'the Canaries are Spain')
assert.equal(regionOf({ timeZone: 'Atlantic/Reykjavik' }), 'opt-in', 'Iceland is in the EEA')
assert.equal(regionOf({ timeZone: 'Europe/Istanbul' }), 'opt-out', 'Türkiye is not')
assert.equal(regionOf({ timeZone: 'Europe/Moscow' }), 'opt-out', 'Russia is not')
assert.equal(regionOf({ timeZone: 'America/Los_Angeles' }), 'opt-out', 'California is offered a way out')
assert.equal(regionOf({ timeZone: 'America/New_York' }), 'opt-out')
assert.equal(regionOf({ timeZone: 'Asia/Tokyo' }), 'opt-out')
assert.equal(regionOf({ timeZone: '' }), 'opt-in', 'a region that cannot be told is asked')
assert.equal(regionOf({ timeZone: 'UTC' }), 'opt-in', 'UTC says nothing of where: asked')
assert.equal(regionOf({}), 'opt-in')
/* the host's country header wins over the time zone, both ways */
assert.equal(regionOf({ country: 'FR', timeZone: 'America/New_York' }), 'opt-in', 'a French header over a New York zone')
assert.equal(regionOf({ country: 'us', timeZone: 'Europe/Berlin' }), 'opt-out', 'a US header over a Berlin zone, any case')
assert.equal(regionOf({ country: 'XX', timeZone: 'America/Chicago' }), 'opt-out', 'an unknown-country header falls back to the zone')
assert.equal(regionOf({ country: 'T1', timeZone: 'Europe/Paris' }), 'opt-in', 'Tor\'s header falls back to the zone')
assert.equal(OPT_IN_COUNTRIES.size, 32, 'the 27 EU states, Iceland, Liechtenstein, Norway, the UK and Switzerland')

/* ---- who is asked first ---- */
assert.equal(asks('by-region', 'opt-in'), true)
assert.equal(asks('by-region', 'opt-out'), false)
assert.equal(asks('opt-in', 'opt-out'), true, 'a site that asks everybody asks everybody')

/* ---- the one answer ---- */
const A = (mode: any, region: any, choice: any, gpc = false) => answerOf({ mode, region, choice, gpc })
assert.equal(A('by-region', 'opt-in', null), false, 'asked first and not yet answered: no')
assert.equal(A('by-region', 'opt-in', 'yes'), true, 'accepted: yes')
assert.equal(A('by-region', 'opt-in', 'no'), false, 'declined: no')
assert.equal(A('by-region', 'opt-out', null), true, 'offered a way out and not taken it: yes')
assert.equal(A('by-region', 'opt-out', 'no'), false, 'opted out: no')
assert.equal(A('opt-in', 'opt-out', null), false, 'a site that asks everybody: no until asked')
assert.equal(A('by-region', 'opt-out', null, true), false, 'Global Privacy Control is an opt-out')
assert.equal(A('by-region', 'opt-in', 'yes', true), false, 'and wins over an earlier yes')

/* ---- how it was given, as the server keeps it ---- */
assert.equal(howOf({ choice: 'yes', how: 'banner', gpc: false }), 'banner')
assert.equal(howOf({ choice: 'no', how: 'link', gpc: false }), 'link')
assert.equal(howOf({ choice: null, how: null, gpc: false }), 'region')
assert.equal(howOf({ choice: 'yes', how: 'banner', gpc: true }), 'gpc')

/* ---- Meta's click id, as its _fbc cookie writes it ---- */
assert.equal(fbcOf('IwAR2abc_DEF-1.x', 1764000000000), 'fb.1.1764000000000.IwAR2abc_DEF-1.x')
assert.equal(fbcOf('<script>'), null, 'nothing but a click id')

console.log('✔ tracking-consent-rules: regions, the answer, GPC, how, the click id')
