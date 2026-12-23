/*
 * The read-aloud services (openspec: article-tts, lib/services.ts): one list, cloud and in-browser, each with one
 * switch for the site; an item turns any on or off, names its own first and its own voices; a voice is its service and
 * its name together. The settings of before (tts.provider, tts.engines, tts.browser) read into the same list.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OWN_VOICES } from '../lib/voices.ts'
import { OWN_ENGINE } from '../lib/engines.ts'
import { readServices, publicTts, cloudServers, servicesFor, serviceChoice, itemServiceFaults, enginesUsed, voiceKey, splitVoiceKey } from '../lib/services.ts'

const CLIP = 'https://example.test/clips/one.wav'
const CLONER = { module: './src/tts/cloner.ts', credit: 'Maker', clones: true }
const FIXED = { module: './src/tts/fixed.ts', voices: [{ id: 'ada', gender: 'female', country: 'gb' }, 'bo'], defaultVoice: 'bo' }
const keys = (list: { key: string }[]) => list.map((s) => s.key)

/* ---- the new shape ---- */
const SITE = {
  default: 'voicecloud',
  services: {
    voicecloud: { kind: 'cloud', api: 'realtime', model: 'model-b', voices: [{ id: 'anna', gender: 'female' }, 'ben'], defaultVoice: 'anna', credit: 'Cloud Co' },
    plaincloud: { kind: 'cloud', model: 'model-a', voices: ['anna', 'cy'], enabled: false, apiKeyEnv: 'PLAIN_KEY', endpoint: 'https://plain.example.test/v1/' },
    fixed: { kind: 'browser', ...FIXED },
    cloner: { kind: 'browser', ...CLONER, enabled: false },
    [OWN_ENGINE]: { voices: ['M5', 'F1'] },
  },
}

test('one list of services: each its kind, its voices and one switch, on unless it says false; the default first', () => {
  const t = publicTts(SITE)
  assert.equal(t.default, 'voicecloud')
  assert.deepEqual(keys(t.services), ['voicecloud', 'plaincloud', 'fixed', 'cloner', OWN_ENGINE])
  assert.deepEqual(t.services.map((s) => s.enabled), [true, false, true, false, true])
  const cloud = t.services[0]
  assert.deepEqual([cloud.kind, cloud.api, cloud.model, cloud.defaultVoice], ['cloud', 'realtime', 'model-b', 'anna'])
  /* the service's credit on every voice that names none */
  assert.deepEqual(cloud.voices.map((v) => v.credit), ['Cloud Co', 'Cloud Co'])
  /* a cloud service reached as speech unless it says realtime */
  assert.equal(t.services[1].api, 'speech')
  /* the kit's own engine, in the voices the site offers of it */
  assert.deepEqual(t.services[4].voices.map((v) => v.id), ['M5', 'F1'])
})

test('the model is the site\'s to name; a cloud service that names none is refused', () => {
  assert.throws(() => publicTts({ services: { c: { kind: 'cloud', voices: ['a'] } } }), /tts\.services\.c\.model/)
  assert.throws(() => publicTts({ services: { c: { kind: 'cloud', model: 'm', api: 'socket', voices: ['a'] } } }), /api: speech .* or realtime/)
  assert.throws(() => publicTts({ services: { c: { kind: 'robot' } } }), /kind: cloud .* or browser/)
  assert.throws(() => publicTts({ services: { c: { kind: 'cloud', model: 'm', voices: ['a'], defaultVoice: 'z' } } }), /defaultVoice among them/)
  assert.throws(() => publicTts({ default: 'nope', services: {} }), /tts\.default: nope is not one of the site's services/)
  assert.throws(() => publicTts({ services: { voices: { kind: 'cloud', model: 'm', voices: ['a'] } } }), /give the service another key/)
})

test('the speech function knows every cloud service, on or off site-wide, with its endpoint and key; never the labels', () => {
  const c = cloudServers(SITE)
  assert.deepEqual(Object.keys(c), ['voicecloud', 'plaincloud'])
  assert.deepEqual([c.voicecloud.api, c.voicecloud.endpoint, c.voicecloud.apiKeyEnv, c.voicecloud.voices], ['realtime', 'https://api.openai.com/v1', 'OPENAI_API_KEY', ['anna', 'ben']])
  assert.deepEqual([c.plaincloud.endpoint, c.plaincloud.apiKeyEnv, c.plaincloud.enabled], ['https://plain.example.test/v1', 'PLAIN_KEY', false])
  assert.throws(() => cloudServers({ services: { c: { kind: 'cloud', model: 'm', voices: ['a'], endpoint: 'ftp://x' } } }), /endpoint: expected an http/)
  assert.throws(() => cloudServers({ services: { c: { kind: 'cloud', model: 'm', voices: ['a'], adapter: '../x.ts' } } }), /adapter: a \.ts module/)
})

test('on for the site, on or off for one item: the item\'s own first, then the site\'s default, then the site\'s order', () => {
  const t = publicTts(SITE)
  assert.deepEqual(keys(servicesFor(t, true)), ['voicecloud', 'fixed', OWN_ENGINE])
  /* a service off site-wide, on for one item; one on site-wide, off for it */
  assert.deepEqual(keys(servicesFor(t, { services: { plaincloud: true, cloner: true, voicecloud: false } })), ['plaincloud', 'fixed', 'cloner', OWN_ENGINE])
  /* the item's own first: on for it, even where it is off site-wide */
  assert.deepEqual(keys(servicesFor(t, { default: 'cloner' })), ['cloner', 'voicecloud', 'fixed', OWN_ENGINE])
  /* a service the site does not have is never on */
  assert.deepEqual(keys(servicesFor(t, { services: { gone: true } })), ['voicecloud', 'fixed', OWN_ENGINE])
})

test('an item\'s own voices for any service, under that service\'s key; else the service\'s', () => {
  const t = publicTts(SITE)
  const cloud = t.services[0], fixed = t.services[2]
  assert.deepEqual(serviceChoice(cloud, true, t.services).voices, ['anna', 'ben'])
  const own = serviceChoice(cloud, { voicecloud: { voice: 'ben', voices: ['ben'] } }, t.services)
  assert.deepEqual([own.voices, own.defaultVoice], [['ben'], 'ben'])
  assert.deepEqual(own.entries.map((e) => e.credit), ['Cloud Co'])
  /* a browser engine speaks only its own voices: one it does not have is dropped */
  assert.deepEqual(serviceChoice(fixed, { fixed: { voices: ['ada', 'zed'] } }, t.services).voices, ['ada'])
})

test('two services with a voice of the same name are told apart, invisibly: the service and the name together', () => {
  const a = voiceKey('voicecloud', 'anna'), b = voiceKey('plaincloud', 'anna')
  assert.notEqual(a, b)
  assert.deepEqual(splitVoiceKey(a), { service: 'voicecloud', voice: 'anna' })
  assert.deepEqual(splitVoiceKey(b), { service: 'plaincloud', voice: 'anna' })
})

test('an item\'s settings are checked at build: a service the site does not have, a switch that is not one, a voice an engine cannot speak', () => {
  const t = publicTts(SITE)
  assert.deepEqual(itemServiceFaults({ services: { plaincloud: true }, default: 'fixed', fixed: { voices: ['ada'] } }, t, 'articles/a'), [])
  assert.match(itemServiceFaults({ services: { kyoto: true } }, t, 'articles/a')[0], /articles\/a: tts\.services\.kyoto is not a service/)
  assert.match(itemServiceFaults({ services: { fixed: 'yes' } }, t, 'articles/a')[0], /true or false/)
  assert.match(itemServiceFaults({ default: 'gone' }, t, 'books/b')[0], /tts\.default gone/)
  assert.match(itemServiceFaults({ fixed: { voices: ['zed'] } }, t, 'books/b')[0], /fixed has no voice zed/)
  assert.match(itemServiceFaults({ kyoto: { voices: ['a'] } }, t, 'books/b')[0], /tts\.kyoto is not a service/)
  assert.match(itemServiceFaults({ cloner: { voices: [{ id: 'one', sample: CLIP }] }, [OWN_ENGINE]: { voices: [{ id: 'one', sample: CLIP }] } }, t, 'books/b')[0], /one has a sample, and supertonic does not clone/)
})

/* ---- the settings of before ---- */
const LEGACY = {
  provider: { enabled: true, model: 'old-model', voices: ['alloy', 'nova'], defaultVoice: 'alloy' },
  engines: { pocket: { module: './p.ts', voices: [{ id: 'anna' }] }, other: { module: './o.ts', voices: [{ id: 'bo' }], enabled: true } },
  browser: { engine: OWN_ENGINE },
}

test('the settings of before read into the same list: the provider is the cloud service `provider`, read first', () => {
  const r = readServices(LEGACY)
  assert.deepEqual(Object.keys(r.clouds), ['provider'])
  assert.equal(r.default, 'provider')
  const t = publicTts(LEGACY)
  assert.deepEqual(keys(t.services), ['provider', OWN_ENGINE, 'pocket', 'other'])
  assert.deepEqual([t.services[0].api, t.services[0].model], ['speech', 'old-model'])
  /* a provider configured before the model had to be named keeps the model it had */
  assert.equal(publicTts({ provider: { enabled: true, voices: ['a'], defaultVoice: 'a' } }).services[0].model, 'gpt-4o-mini-tts')
  /* a provider switched off is no service */
  assert.deepEqual(keys(publicTts({ provider: { enabled: false } }).services), [OWN_ENGINE])
  /* an engine is on where it said enabled: true or was tts.browser.engine; the kit's own unless tts.browser.enabled is false */
  assert.deepEqual(keys(servicesFor(t, true)), ['provider', OWN_ENGINE, 'other'])
  assert.deepEqual(keys(servicesFor(publicTts({ ...LEGACY, browser: { engine: 'pocket' } }), true)), ['provider', 'pocket', 'other', OWN_ENGINE])
  assert.deepEqual(keys(servicesFor(publicTts({ ...LEGACY, provider: undefined, browser: { enabled: false } }), true)), ['other'])
  /* the server shape, as tts-speak had it */
  assert.deepEqual(cloudServers(LEGACY).provider.endpoint, 'https://api.openai.com/v1')
})

test('an item\'s settings of before: tts.services.provider, the engine it names, the provider\'s and the engine\'s voices', () => {
  const t = publicTts({ ...LEGACY, browser: { engine: 'pocket' } })
  assert.deepEqual(keys(servicesFor(t, { services: { pocket: false, provider: false } })), ['other', OWN_ENGINE])
  /* the engine the item names reads before the site's engines and after the cloud: as it always did */
  assert.deepEqual(keys(servicesFor(t, { browser: { engine: 'other' } })), ['provider', 'other', 'pocket', OWN_ENGINE])
  const provider = t.services.find((s) => s.key === 'provider')!
  assert.deepEqual(serviceChoice(provider, { provider: { voices: ['nova'] } }, t.services).voices, ['nova'])
  /* an article's plain voice and voices are the provider's */
  assert.deepEqual(serviceChoice(provider, { voice: 'nova', voices: ['alloy', 'nova'] }, t.services).defaultVoice, 'nova')
  /* the site's browser voices are the voices it offers of the engine it named */
  const own = publicTts({ browser: { voices: ['F1'] } }).services.find((s) => s.key === OWN_ENGINE)!
  assert.deepEqual(own.voices.map((v) => v.id), ['F1'])
  assert.deepEqual(publicTts({}).services[0].voices.map((v) => v.id), OWN_VOICES)
  assert.throws(() => publicTts({ engines: { fixed: FIXED }, browser: { engine: 'nope' } }), /nope is not one of tts.engines/)
  assert.throws(() => publicTts({ engines: { fixed: FIXED }, browser: { engine: 'fixed', voices: ['cy'] } }), /fixed has no voice cy/)
})

test('the warm-up fetches the engine each item is read in first, not every engine on for it', () => {
  const t = publicTts(LEGACY)
  assert.deepEqual(enginesUsed({ articles: [{ tts: { services: { pocket: true } } }, { tts: { browser: { engine: 'pocket' } } }, { title: 'quiet' }], books: [{}] }, t), [OWN_ENGINE, 'pocket'].sort())
  assert.deepEqual(enginesUsed({ articles: [{ tts: { default: 'other' } }] }, t), ['other'])
})
