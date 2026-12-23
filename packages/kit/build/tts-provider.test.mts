/*
 * The read-aloud settings (openspec: article-tts) as the build reads them: the site's services, here in the settings
 * of before (tts.provider, tts.browser) that still work, and an item's own `tts` field. The browser is told a cloud
 * service's model, api and voices only; the function is told its address and the name of its key as well, never the
 * key. The allow-list names each cloud service on for the item.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ttsOf, ttsServerOf, ttsAdaptersOf } from './site.mjs'
import { COLLECTIONS } from './models/core/collections.mjs'
import { allowListsOf } from './tts-allowed.mjs'
import { OWN_VOICES } from '../modules/tts/build/index.mjs'

const provider = (over: Record<string, unknown> = {}) => ({ tts: { provider: { enabled: true, defaultVoice: 'b', voices: ['a', 'b'], ...over } } })
const cloudOf = (c: any) => ttsOf(c).services.find((s: any) => s.kind === 'cloud')

test('no provider, or one not enabled, is no cloud service', () => {
  assert.equal(cloudOf({}), undefined)
  assert.equal(cloudOf(provider({ enabled: false })), undefined)
  assert.deepEqual(ttsServerOf({}).services, {})
})

test('the browser gets each cloud service\'s model, api and voices, never the address or the key name', () => {
  const p = cloudOf(provider({ apiKeyEnv: 'SPEECH_KEY', endpoint: 'https://speech.example.test/v1' }))
  assert.deepEqual(p, { key: 'provider', kind: 'cloud', enabled: true, api: 'speech', model: 'gpt-4o-mini-tts', voices: [{ id: 'a' }, { id: 'b' }], defaultVoice: 'b', authenticatedOnly: false })
  assert.ok(!JSON.stringify(ttsOf(provider({ apiKeyEnv: 'SPEECH_KEY' }))).includes('SPEECH_KEY'))
})

test('the function gets the address and the key name, defaulted', () => {
  const p: any = ttsServerOf(provider({ authenticatedOnly: true })).services.provider
  assert.equal(p.endpoint, 'https://api.openai.com/v1')
  assert.equal(p.apiKeyEnv, 'OPENAI_API_KEY')
  assert.equal(p.authenticatedOnly, true)
  assert.equal((ttsServerOf(provider({ endpoint: 'https://speech.example.test/v1/' })).services.provider as any).endpoint, 'https://speech.example.test/v1')
  /* a service of the new shape, reached as realtime, with the model the site names */
  const rt: any = ttsServerOf({ tts: { services: { live: { kind: 'cloud', api: 'realtime', model: 'a-model', voices: ['marin'] } } } })
  assert.deepEqual([rt.default, rt.services.live.api, rt.services.live.model], ['live', 'realtime', 'a-model'])
})

test('a service\'s own adapter is the function\'s, by service, a module in the site\'s functions folder', () => {
  assert.deepEqual(ttsAdaptersOf(provider({ adapter: './_shared/my-speech.ts' })), { provider: '_shared/my-speech.ts' })
  assert.deepEqual(ttsAdaptersOf(provider()), {})
})

test('the default voice must be one of the voices', () => {
  assert.throws(() => ttsOf(provider({ defaultVoice: 'c' })), /defaultVoice/)
  assert.throws(() => ttsOf(provider({ voices: [] })), /defaultVoice/)
})

test('the address and the key name are checked', () => {
  assert.throws(() => ttsServerOf(provider({ endpoint: 'speech.example.test' })), /endpoint/)
  assert.throws(() => ttsServerOf(provider({ apiKeyEnv: 'sk-live-not-a-name' })), /apiKeyEnv/)
})

test("an article's tts field is a switch or a choice of voices", () => {
  const fields = COLLECTIONS.articles.fields
  const ok = (tts: unknown) => fields.safeParse({ title: 'T', tts }).success
  assert.ok(ok(true))
  assert.ok(ok(false))
  assert.ok(ok({ voice: 'a', voices: ['a', 'b'] }))
  assert.ok(fields.safeParse({ title: 'T' }).success)
  assert.ok(!ok('yes'))
  assert.ok(!ok({ voices: 'a' }))
})

test('the in-browser voice: every voice the engine has, unless the site names its own', () => {
  const own = (c: any) => { const s = ttsOf(c).services.find((x: any) => x.key === 'supertonic')!; return { voices: s.voices.map((v: any) => v.id), defaultVoice: s.defaultVoice } }
  assert.deepEqual(own({}), { voices: OWN_VOICES, defaultVoice: 'M5' })
  assert.deepEqual(own({ tts: { browser: { voices: ['F2', 'M1'] } } }), { voices: ['F2', 'M1'], defaultVoice: 'F2' })
  assert.deepEqual(own({ tts: { browser: { voices: ['F2', 'M1'], defaultVoice: 'M1' } } }), { voices: ['F2', 'M1'], defaultVoice: 'M1' })
  /* the kit's own voices are marked with their gender */
  assert.deepEqual(ttsOf({ tts: { browser: { voices: ['F2'] } } }).services[0].voices, [{ id: 'F2', gender: 'female' }])
  assert.throws(() => ttsOf({ tts: { browser: { voices: ['F2', 'alloy'] } } }), /supertonic has no voice alloy/)
  assert.throws(() => ttsOf({ tts: { browser: { voices: ['F2'], defaultVoice: 'M1' } } }), /defaultVoice/)
})

test("an article's or a book's tts field names, for either voice, its starting voice and its own list", () => {
  const article = COLLECTIONS.articles.fields, book = COLLECTIONS.books.fields
  const both = { provider: { voice: 'marin', voices: ['marin', 'cedar'] }, browser: { voice: 'F1', voices: ['F1', 'M2'] } }
  assert.ok(article.safeParse({ title: 'T', tts: both }).success)
  assert.ok(book.safeParse({ title: 'T', tts: { browser: { voices: ['F1'] } } }).success)
  assert.ok(!book.safeParse({ title: 'T', tts: { browser: { voices: 'F1' } } }).success)
  /* an engine, and voices as entries: a clip, a credit, a gender and a country */
  const clone = { id: 'charles', label: 'Charles', credit: 'Maker', sample: 'https://example.test/c.wav', gender: 'male', country: 'GB-ENG' }
  assert.ok(article.safeParse({ title: 'T', tts: { browser: { engine: 'cloner', voice: 'charles', voices: [clone] } } }).success)
  assert.ok(book.safeParse({ title: 'T', tts: { browser: { engine: 'cloner', voices: [clone, 'F1'] } } }).success)
  assert.ok(!article.safeParse({ title: 'T', tts: { browser: { voices: [{ ...clone, gender: 'robot' }] } } }).success)
  assert.ok(!article.safeParse({ title: 'T', tts: { browser: { voices: [{ ...clone, sample: 'not a url' }] } } }).success)
  /* the services it turns on or off, the one it is read in first, and a service's own voices under its key */
  assert.ok(book.safeParse({ title: 'T', tts: { services: { live: true, provider: false }, default: 'live', live: { voice: 'marin', voices: ['marin'] } } }).success)
  assert.ok(!book.safeParse({ title: 'T', tts: { services: { live: 'yes' } } }).success)
})

const SITE = ttsOf(provider())
test("the allow-list names each cloud service on for the item, with its own voices for it, and none where it names none", async () => {
  const lists = await allowListsOf({ articles: [
    { id: 'own', tts: { provider: { voices: ['marin', 'marin', 'cedar'] } }, body: 'Some words to read.' },
    { id: 'plain', tts: { voices: ['nova'] }, body: 'Other words to read.' },
    { id: 'site', tts: true, body: 'More words to read.' },
  ] }, SITE)
  assert.deepEqual(lists.articles.own.services, { provider: ['marin', 'cedar'] })
  assert.deepEqual(lists.articles.plain.services, { provider: ['nova'] })
  assert.deepEqual(lists.articles.site.services, { provider: [] })
  assert.equal(lists.articles.site.parts.length, 1)
  /* several cloud services: only those on for the item */
  const two = ttsOf({ tts: { services: { one: { kind: 'cloud', model: 'm', voices: ['a'] }, two: { kind: 'cloud', model: 'm', voices: ['b'], enabled: false } } } })
  const l2 = await allowListsOf({ articles: [{ id: 'x', tts: true, body: 'Words.' }, { id: 'y', tts: { services: { two: true, one: false }, two: { voices: ['b'] } }, body: 'Words.' }] }, two)
  assert.deepEqual(l2.articles.x.services, { one: [] })
  assert.deepEqual(l2.articles.y.services, { two: ['b'] })
})

test("a book's allow-list holds every page it can be read in, as the reader cuts it, and no other words", async () => {
  const { bookChapters, chapterSpeech } = await import('../src/lib/speech.js')
  const { recordingParts, partKey } = await import('../modules/tts/build/index.mjs')
  const raw = '# One\n\nThe first chapter.\n\n# Two\n\nThe second chapter.'
  const lists = await allowListsOf({
    books: [{ slug: 'b', raw, introduction: 'The thesis.' }, { slug: 'withheld', raw, fullText: false }, { slug: 'off', raw, published: false }],
    companions: [{ book: 'b', chapters: [{ title: 'One', summaryMd: 'In short, one.' }] }, { book: 'withheld', chapters: [{ title: 'Two', summaryMd: 'In short, two.' }] }],
  }, SITE)
  const keysOf = async (t: string) => Promise.all(recordingParts(t).map(partKey))
  const [one, two] = bookChapters(raw)
  const expected = [
    ...await keysOf(chapterSpeech({ intro: true, md: 'The thesis.' })),
    ...await keysOf(chapterSpeech(one)), ...await keysOf(chapterSpeech(one, 'In short, one.')), ...await keysOf(chapterSpeech(two)),
  ]
  assert.deepEqual(lists.books.b.parts, [...new Set(expected)])
  /* the text withheld: only its summaries; unpublished: nothing */
  assert.deepEqual(lists.books.withheld.parts, await keysOf(chapterSpeech(two, 'In short, two.')))
  assert.equal(lists.books.off, undefined)
  assert.ok(!lists.books.b.parts.includes((await keysOf('Words the book does not hold.'))[0]))
})

test('an item that turns every cloud service off has no allow-list', async () => {
  const lists = await allowListsOf({ articles: [{ id: 'off', tts: { services: { provider: false } }, body: 'Words.' }, { id: 'on', tts: true, body: 'Words.' }], books: [{ slug: 'quiet', raw: '# One\n\nText.', tts: { services: { provider: false } } }] }, SITE)
  assert.equal(lists.articles.off, undefined)
  assert.ok(lists.articles.on)
  assert.equal(lists.books?.quiet, undefined)
})
