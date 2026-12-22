/*
 * The article read-aloud settings (openspec: article-tts): the site's optional speech provider, checked when the site
 * is read, and the article's own `tts` field. The browser is told the provider's model and voices only; the function
 * is told its address and the name of its key as well, never the key. The in-browser voice's list (tts.browser), and
 * an article's or a book's own lists for either voice.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ttsOf, ttsServerOf, ttsBrowserOf } from './site.mjs'
import { COLLECTIONS } from './models/core/collections.mjs'
import { allowListsOf } from './tts-allowed.mjs'
import { OWN_VOICES } from '../modules/tts/build/index.mjs'

const provider = (over: Record<string, unknown> = {}) => ({ tts: { provider: { enabled: true, defaultVoice: 'b', voices: ['a', 'b'], ...over } } })

test('no provider, or one not enabled, is no provider', () => {
  assert.equal(ttsOf({}).provider, null)
  assert.equal(ttsOf(provider({ enabled: false })).provider, null)
  assert.deepEqual(ttsServerOf({}), { provider: null })
})

test('the browser gets the model and voices, never the address or the key name', () => {
  const p = ttsOf(provider({ apiKeyEnv: 'SPEECH_KEY', endpoint: 'https://speech.example.test/v1' })).provider
  assert.deepEqual(p, { enabled: true, model: 'gpt-4o-mini-tts', defaultVoice: 'b', voices: ['a', 'b'], entries: [{ id: 'a' }, { id: 'b' }], authenticatedOnly: false })
})

test('the function gets the address and the key name, defaulted', () => {
  const p: any = ttsServerOf(provider({ authenticatedOnly: true })).provider
  assert.equal(p.endpoint, 'https://api.openai.com/v1')
  assert.equal(p.apiKeyEnv, 'OPENAI_API_KEY')
  assert.equal(p.authenticatedOnly, true)
  assert.equal((ttsServerOf(provider({ endpoint: 'https://speech.example.test/v1/' })).provider as any).endpoint, 'https://speech.example.test/v1')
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
  const vd = (b: any) => ({ engine: b.engine, voices: b.voices, defaultVoice: b.defaultVoice })
  assert.deepEqual(vd(ttsBrowserOf({})), { engine: 'supertonic', voices: OWN_VOICES, defaultVoice: 'M5' })
  assert.deepEqual(vd(ttsOf({}).browser), { engine: 'supertonic', voices: OWN_VOICES, defaultVoice: 'M5' })
  assert.deepEqual(vd(ttsBrowserOf({ tts: { browser: { voices: ['F2', 'M1'] } } })), { engine: 'supertonic', voices: ['F2', 'M1'], defaultVoice: 'F2' })
  assert.deepEqual(vd(ttsBrowserOf({ tts: { browser: { voices: ['F2', 'M1'], defaultVoice: 'M1' } } })), { engine: 'supertonic', voices: ['F2', 'M1'], defaultVoice: 'M1' })
  /* the kit's own voices are marked with their gender */
  assert.deepEqual(ttsBrowserOf({ tts: { browser: { voices: ['F2'] } } }).entries, [{ id: 'F2', gender: 'female' }])
  assert.throws(() => ttsBrowserOf({ tts: { browser: { voices: ['F2', 'alloy'] } } }), /supertonic has no voice alloy/)
  assert.throws(() => ttsBrowserOf({ tts: { browser: { voices: ['F2'], defaultVoice: 'M1' } } }), /defaultVoice/)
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
})

test("the allow-list carries an item's own provider voices, and none where it names none", async () => {
  const lists = await allowListsOf({ articles: [
    { id: 'own', tts: { provider: { voices: ['marin', 'marin', 'cedar'] } }, body: 'Some words to read.' },
    { id: 'plain', tts: { voices: ['nova'] }, body: 'Other words to read.' },
    { id: 'site', tts: true, body: 'More words to read.' },
  ] })
  assert.deepEqual(lists.articles.own.voices, ['marin', 'cedar'])
  assert.deepEqual(lists.articles.plain.voices, ['nova'])
  assert.equal(lists.articles.site.voices, undefined)
  assert.equal(lists.articles.site.parts.length, 1)
})

test("a book's allow-list holds every page it can be read in, as the reader cuts it, and no other words", async () => {
  const { bookChapters, chapterSpeech } = await import('../src/lib/speech.js')
  const { recordingParts, partKey } = await import('../modules/tts/build/index.mjs')
  const raw = '# One\n\nThe first chapter.\n\n# Two\n\nThe second chapter.'
  const lists = await allowListsOf({
    books: [{ slug: 'b', raw, introduction: 'The thesis.' }, { slug: 'withheld', raw, fullText: false }, { slug: 'off', raw, published: false }],
    companions: [{ book: 'b', chapters: [{ title: 'One', summaryMd: 'In short, one.' }] }, { book: 'withheld', chapters: [{ title: 'Two', summaryMd: 'In short, two.' }] }],
  })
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

test('an item that turns the provider off has no allow-list', async () => {
  const lists = await allowListsOf({ articles: [{ id: 'off', tts: { services: { provider: false } }, body: 'Words.' }, { id: 'on', tts: true, body: 'Words.' }], books: [{ slug: 'quiet', raw: '# One\n\nText.', tts: { services: { provider: false } } }] })
  assert.equal(lists.articles.off, undefined)
  assert.ok(lists.articles.on)
  assert.equal(lists.books?.quiet, undefined)
})
