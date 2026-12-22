/*
 * In-browser speech engines and voice entries (openspec: article-tts; lib/engines.ts, lib/voices.ts): a site registers
 * its own engines, an item names one, an engine this browser cannot run gives way to the kit's own; a voice is a name
 * or an entry, cloned from a clip only by an engine that clones; everything wrong is refused at build with the voice
 * named.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { voiceEntry, voiceEntries, voiceFaults, OWN_VOICES } from '../lib/voices.ts'
import { enginesOf, browserOf, browserChoiceFor, itemSpeechFaults, OWN_ENGINE, enginesUsed, modelSources, modelsFolder, voiceClips, clipPath, clipSources } from '../lib/engines.ts'
import { mirrorEngineModels, mirrorVoiceClips, clipsOf } from '../build/engine-models.mts'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CLIP = 'https://example.test/clips/one.wav'
const CLONER = { module: './src/tts/cloner.ts', credit: 'Maker', clones: true, files: ['some-runtime/dist/run.mjs'] }
const FIXED = { module: './src/tts/fixed.ts', voices: [{ id: 'ada', gender: 'female', country: 'gb' }, 'bo'], defaultVoice: 'bo' }

test('a voice is a name or an entry, its marks checked', () => {
  assert.deepEqual(voiceEntry('alloy'), { id: 'alloy' })
  assert.deepEqual(voiceEntry({ id: 'x', label: 'Ex', credit: 'Maker', sample: CLIP, gender: 'male', country: 'gb-sct' }), { id: 'x', label: 'Ex', credit: 'Maker', sample: CLIP, gender: 'male', country: 'GB-SCT' })
  assert.deepEqual(voiceEntries(['a', { id: 'a', label: 'again' }, 'b']).map((e) => e.id), ['a', 'b'])
  assert.deepEqual(voiceFaults(['a', { id: 'b', gender: 'robot' }, { id: 'c', country: 'Scotland' }, { id: 'd', sample: 'clip.wav' }, 'a', 7], 'w').map((f) => f.replace(/^w: /, '')), [
    "b's gender is female, male or neutral",
    "c's country is a two-letter code, like GB, or a part of one, like GB-SCT",
    "d's sample is an http(s) URL to an audio clip",
    'a is listed twice',
    '7 is not a voice (a name, or { id, label?, credit?, sample?, gender?, country? })',
  ])
})

test('a site registers engines: a key, a module, voices with the default on the list; a clip only where it clones', () => {
  const { engines, server } = enginesOf({ cloner: CLONER, fixed: FIXED })
  assert.deepEqual(engines.fixed, { key: 'fixed', clones: false, voices: [{ id: 'ada', gender: 'female', country: 'GB' }, { id: 'bo' }], defaultVoice: 'bo' })
  assert.equal(engines.cloner.credit, 'Maker')
  /* the module and the files are the build's, never the browser's */
  assert.deepEqual(server.cloner, { module: './src/tts/cloner.ts', files: ['some-runtime/dist/run.mjs'] })
  assert.equal((engines.cloner as any).module, undefined)
  assert.throws(() => enginesOf({ Bad: FIXED }), /lowercase/)
  assert.throws(() => enginesOf({ [OWN_ENGINE]: FIXED }), /the kit's own engine/)
  assert.throws(() => enginesOf({ x: { voices: ['a'] } }), /module/)
  assert.throws(() => enginesOf({ x: { module: 'm.ts' } }), /names the voices it has/)
  assert.throws(() => enginesOf({ x: { module: 'm.ts', voices: [{ id: 'a', sample: CLIP }] } }), /a has a sample, and x does not clone/)
  assert.throws(() => enginesOf({ x: { ...FIXED, defaultVoice: 'zed' } }), /defaultVoice/)
  assert.throws(() => enginesOf({ x: { ...CLONER, files: ['../secrets'] } }), /files/)
})

test('the site\'s browser settings name a registered engine, in voices it can speak', () => {
  const { engines } = enginesOf({ cloner: CLONER, fixed: FIXED })
  assert.deepEqual(browserOf({}, engines).voices, OWN_VOICES)
  assert.equal(browserOf({ engine: 'fixed' }, engines).defaultVoice, 'bo')
  assert.throws(() => browserOf({ engine: 'nope' }, engines), /nope is not one of tts.engines/)
  assert.throws(() => browserOf({ voices: [{ id: 'mine', sample: CLIP }] }, engines), /mine has a sample, and supertonic does not clone/)
  assert.throws(() => browserOf({ engine: 'fixed', voices: ['cy'] }, engines), /fixed has no voice cy/)
  assert.deepEqual(browserOf({ engine: 'cloner', voices: [{ id: 'mine', sample: CLIP }] }, engines).voices, ['mine'])
})

test('which engine reads an item: the item\'s, else the site\'s, else the kit\'s; the kit\'s where that one cannot run', () => {
  const { engines } = enginesOf({ cloner: CLONER, fixed: FIXED })
  const tts = { browser: browserOf({}, engines), engines }
  assert.equal(browserChoiceFor(tts, null).engine, OWN_ENGINE)
  const fixed = browserChoiceFor(tts, { engine: 'fixed' })
  assert.deepEqual([fixed.engine, fixed.voices, fixed.defaultVoice], ['fixed', ['ada', 'bo'], 'bo'])
  /* the item's own clones, credited with the engine's credit unless they name their own */
  const clones = browserChoiceFor(tts, { engine: 'cloner', voice: 'two', voices: [{ id: 'one', sample: CLIP, gender: 'female' }, { id: 'two', sample: CLIP, credit: 'Someone' }] })
  assert.deepEqual([clones.engine, clones.voices, clones.defaultVoice], ['cloner', ['one', 'two'], 'two'])
  assert.deepEqual(clones.entries.map((e) => e.credit), ['Maker', 'Someone'])
  /* could not run here: the kit's own, in the kit's voices — the item's clones are not offered to an engine that cannot clone */
  const down = browserChoiceFor(tts, { engine: 'cloner', voices: [{ id: 'one', sample: CLIP }] }, { cloner: true })
  assert.deepEqual([down.engine, down.voices], [OWN_ENGINE, OWN_VOICES])
  /* an engine that only clones, given no clip, is no choice */
  assert.equal(browserChoiceFor(tts, { engine: 'cloner' }).engine, OWN_ENGINE)
  /* an unregistered engine is not chosen */
  assert.equal(browserChoiceFor(tts, { engine: 'gone' }).engine, OWN_ENGINE)
  /* the site's default engine, with the site's list */
  const siteFixed = { browser: browserOf({ engine: 'fixed', voices: ['ada'] }, engines), engines }
  assert.deepEqual(browserChoiceFor(siteFixed, null).voices, ['ada'])
  assert.deepEqual(browserChoiceFor(siteFixed, null).entries, [{ id: 'ada', gender: 'female', country: 'GB' }])
})

test('an item\'s in-browser voice is checked at build against the site\'s engines, naming the item and the voice', () => {
  const { engines } = enginesOf({ cloner: CLONER, fixed: FIXED })
  assert.deepEqual(itemSpeechFaults(true, engines, 'articles/a'), [])
  assert.deepEqual(itemSpeechFaults({ browser: { engine: 'cloner', voices: [{ id: 'one', sample: CLIP }] } }, engines, 'articles/a'), [])
  assert.match(itemSpeechFaults({ browser: { engine: 'gone' } }, engines, 'articles/a')[0], /articles\/a: tts.browser.engine gone/)
  assert.match(itemSpeechFaults({ browser: { voices: [{ id: 'one', sample: CLIP }] } }, engines, 'books/b')[0], /books\/b: .*one has a sample, and supertonic does not clone/)
  assert.match(itemSpeechFaults({ browser: { engine: 'cloner', voices: ['plain'] } }, engines, 'articles/a')[0], /cloner has no voice plain \(give it a sample/)
})

const MODELS = { base: 'https://models.example.test/repo/resolve/abc123/onnx/', files: ['bundle.json', 'main.onnx'] }

test('an engine may list its model files: checked, and given a folder of the site\'s copy named for the address', () => {
  const { server, engines } = enginesOf({ cloner: { ...CLONER, models: MODELS } })
  assert.deepEqual(server.cloner.models, { ...MODELS, folder: modelsFolder('cloner', MODELS.base) })
  assert.match(server.cloner.models!.folder, /^engines\/cloner\/[0-9a-f]{12}$/)
  /* a new address (a new revision) is a new folder; the same address, the same folder, in node and the browser alike */
  assert.notEqual(modelsFolder('cloner', MODELS.base.replace('abc123', 'def456')), server.cloner.models!.folder)
  assert.equal(modelsFolder('cloner', MODELS.base), server.cloner.models!.folder)
  /* nothing about the files reaches what the browser chooses from */
  assert.equal('models' in engines.cloner, false)
  const bad = (models: unknown) => assert.throws(() => enginesOf({ cloner: { ...CLONER, models } }), /tts\.engines\.cloner\.models/)
  bad('x')
  bad({ base: 'http://models.example.test/', files: ['a'] })
  bad({ base: 'https://models.example.test/no-slash', files: ['a'] })
  bad({ base: MODELS.base, files: [] })
  bad({ base: MODELS.base, files: ['../secret'] })
  bad({ base: MODELS.base, files: ['/abs'] })
  bad({ base: MODELS.base, files: ['a', 'a'] })
})

test('model files are fetched from the origin first, then from the site\'s copy where the site has a backend', () => {
  const m = { ...MODELS, folder: modelsFolder('cloner', MODELS.base) }
  assert.deepEqual(modelSources(m, 'https://stack.example.test/'), [MODELS.base, `https://stack.example.test/storage/v1/object/public/models/${m.folder}/`])
  assert.deepEqual(modelSources(m, ''), [MODELS.base])
})

test('the engines the content uses: every book\'s, and each read-aloud article\'s own or else the site\'s', () => {
  const { engines } = enginesOf({ cloner: CLONER, fixed: FIXED })
  assert.deepEqual(enginesUsed({ books: [{ slug: 'b' }], articles: [{ tts: true }, { tts: false }] }, OWN_ENGINE, engines), [OWN_ENGINE])
  assert.deepEqual(enginesUsed({ books: [], articles: [{ tts: { browser: { engine: 'cloner' } } }] }, OWN_ENGINE, engines), ['cloner'])
  assert.deepEqual(enginesUsed({ books: [{ tts: { browser: { engine: 'fixed' } } }], articles: [{ tts: true }] }, 'cloner', engines), ['cloner', 'fixed'])
  /* an article without read-aloud uses nothing; a site with no content uses nothing */
  assert.deepEqual(enginesUsed({ articles: [{ title: 'quiet' }] }, 'cloner', engines), [])
  /* an engine nobody registered is the site's */
  assert.deepEqual(enginesUsed({ articles: [{ tts: { browser: { engine: 'gone' } } }] }, 'cloner', engines), ['cloner'])
})

test('the deploy copies each model file once, insert-only, from the origin to the site\'s models bucket', async () => {
  const { server } = enginesOf({ cloner: { ...CLONER, models: MODELS } })
  const folder = server.cloner.models!.folder
  const calls: string[] = []
  const stored = new Set([`${folder}/bundle.json`])
  const fake = (async (url: string, init: any = {}) => {
    const method = init.method || 'GET'
    calls.push(method + ' ' + url)
    if (method === 'HEAD') { const at = url.split('/public/models/')[1]; return new Response(null, { status: stored.has(at) ? 200 : 400 }) }
    if (method === 'GET') return new Response(new Uint8Array([1, 2, 3]))
    if (method === 'POST') {
      assert.equal(init.headers['x-upsert'], 'false')
      assert.equal(init.headers.Authorization, 'Bearer service')
      stored.add(url.split('/object/models/')[1]); return new Response('{}')
    }
    return new Response(null, { status: 500 })
  }) as typeof fetch
  const logs: string[] = []
  const r = await mirrorEngineModels({ url: 'https://stack.example.test', key: 'service', engines: server, fetch: fake, log: (m) => logs.push(m) })
  assert.deepEqual(r, { uploaded: 1, present: 1, refused: 0 })
  assert.deepEqual(calls.filter((c) => !c.startsWith('HEAD')), [`GET ${MODELS.base}main.onnx`, `POST https://stack.example.test/storage/v1/object/models/${folder}/main.onnx`])
  /* again: everything is there, nothing fetched or sent */
  calls.length = 0
  assert.deepEqual(await mirrorEngineModels({ url: 'https://stack.example.test', key: 'service', engines: server, fetch: fake }), { uploaded: 0, present: 2, refused: 0 })
  assert.equal(calls.every((c) => c.startsWith('HEAD')), true)
})

test('a file the bucket refuses is reported and the rest go on; no stack or key copies nothing', async () => {
  const { server } = enginesOf({ cloner: { ...CLONER, models: MODELS } })
  const fake = (async (url: string, init: any = {}) => {
    const method = init.method || 'GET'
    if (method === 'HEAD') return new Response(null, { status: 400 })
    if (method === 'GET') return new Response(new Uint8Array([1]))
    return url.endsWith('main.onnx') ? new Response('Payload too large', { status: 413 }) : new Response('{}')
  }) as typeof fetch
  const logs: string[] = []
  assert.deepEqual(await mirrorEngineModels({ url: 'https://stack.example.test', key: 'k', engines: server, fetch: fake, log: (m) => logs.push(m) }), { uploaded: 1, present: 0, refused: 1 })
  assert.ok(logs.some((l) => /main\.onnx.*not copied — 413/.test(l)))
  assert.deepEqual(await mirrorEngineModels({ url: '', key: 'k', engines: server, fetch: fake }), { uploaded: 0, present: 0, refused: 0 })
})

test('a transfer that stalls is cut off and reported, and the rest go on', async () => {
  const { server } = enginesOf({ cloner: { ...CLONER, models: MODELS } })
  const stalled = (signal: AbortSignal) => new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
  const fake = (async (url: string, init: any = {}) => {
    const method = init.method || 'GET'
    if (method === 'HEAD') return new Response(null, { status: 400 })
    if (method === 'GET' && url.endsWith('main.onnx')) return { ok: true, status: 200, arrayBuffer: () => stalled(init.signal) } as any   /* begun, and never finished */
    return method === 'GET' ? new Response(new Uint8Array([1])) : new Response('{}')
  }) as typeof fetch
  const logs: string[] = [], hold = setTimeout(() => {}, 5000)   /* the limit's own timer does not keep the process */
  assert.deepEqual(await mirrorEngineModels({ url: 'https://stack.example.test', key: 'k', engines: server, fetch: fake, log: (m) => logs.push(m), limit: 50 }), { uploaded: 1, present: 0, refused: 1 })
  clearTimeout(hold)
  assert.ok(logs.some((l) => /main\.onnx did not arrive in time/.test(l)))
})

const CLIP_URL = 'https://clips.example.test/voices/anna.wav'
test('a voice clip\'s copy is named by its address, keeps its extension, and is the fallback to the clip\'s own address', () => {
  assert.match(clipPath(CLIP_URL), /^clips\/[0-9a-f]{16}\.wav$/)
  assert.equal(clipPath(CLIP_URL), clipPath(CLIP_URL))
  assert.notEqual(clipPath(CLIP_URL), clipPath('https://clips.example.test/voices/sam.wav'))
  assert.match(clipPath('https://clips.example.test/clip?id=3'), /^clips\/[0-9a-f]{16}$/)
  assert.deepEqual(clipSources(CLIP_URL, 'https://stack.example.test/'), [CLIP_URL, `https://stack.example.test/storage/v1/object/public/models/${clipPath(CLIP_URL)}`])
  assert.deepEqual(clipSources(CLIP_URL, ''), [CLIP_URL])
})

test('the clips the site can be read in: the site\'s list, each engine\'s voices and the content\'s, each once', () => {
  const sam = 'https://clips.example.test/voices/sam.wav', ivy = 'https://clips.example.test/voices/ivy.wav'
  const tts = { browser: { engine: 'cloner', voices: [{ id: 'anna', sample: CLIP_URL }] }, engines: { cloner: { voices: [{ id: 'anna', sample: CLIP_URL }, { id: 'sam', sample: sam }] }, fixed: { voices: ['one'] } } }
  const content = { books: [{ tts: { browser: { voices: [{ id: 'ivy', sample: ivy }] } } }], articles: [{ tts: true }, { tts: { browser: { voices: ['anna'] } } }] }
  assert.deepEqual(voiceClips(tts, content), [CLIP_URL, ivy, sam].sort())
  assert.deepEqual(voiceClips(undefined, {}), [])
  /* the deploy reads the content build's list, with the config's own beside it */
  const root = mkdtempSync(path.join(tmpdir(), 'pk-clips-'))
  try {
    assert.deepEqual(clipsOf(root, { tts }), [CLIP_URL, sam].sort())
    mkdirSync(path.join(root, '.velite'))
    writeFileSync(path.join(root, '.velite', 'tts-engines.json'), JSON.stringify({ used: ['cloner'], clips: [ivy] }))
    assert.deepEqual(clipsOf(root, { tts }), [CLIP_URL, ivy, sam].sort())
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('the deploy copies each voice clip once, insert-only, from its address to the site\'s models bucket', async () => {
  const stored = new Set<string>()
  const calls: string[] = []
  const fake = (async (url: string, init: any = {}) => {
    const method = init.method || 'GET'
    calls.push(method + ' ' + url)
    if (method === 'HEAD') return new Response(null, { status: stored.has(url.split('/public/models/')[1]) ? 200 : 400 })
    if (method === 'GET') return url === CLIP_URL ? new Response(new Uint8Array([7, 7])) : new Response(null, { status: 404 })
    assert.equal(init.headers['x-upsert'], 'false')
    stored.add(url.split('/object/models/')[1]); return new Response('{}')
  }) as typeof fetch
  const logs: string[] = []
  const gone = 'https://clips.example.test/voices/gone.wav'
  assert.deepEqual(await mirrorVoiceClips({ url: 'https://stack.example.test', key: 'service', clips: [CLIP_URL, gone], fetch: fake, log: (m) => logs.push(m) }), { uploaded: 1, present: 0, refused: 1 })
  assert.ok(stored.has(clipPath(CLIP_URL)))
  assert.ok(logs.some((l) => l.includes(gone) && /404/.test(l)))
  calls.length = 0
  assert.deepEqual(await mirrorVoiceClips({ url: 'https://stack.example.test', key: 'service', clips: [CLIP_URL], fetch: fake }), { uploaded: 0, present: 1, refused: 0 })
  assert.equal(calls.every((c) => c.startsWith('HEAD')), true)
  assert.deepEqual(await mirrorVoiceClips({ url: '', key: 'service', clips: [CLIP_URL], fetch: fake }), { uploaded: 0, present: 0, refused: 0 })
})

/* a deploy's check refuses a step whose variable is unset, so a step asking for the address under another name stops a
   deploy that has it */
test('every build step asks for the database address by the name a deploy sets', async () => {
  const { STEPS } = await import('../../../build/steps/index.mts')
  assert.ok(STEPS.some((s: any) => s.key === 'tts-engine-models'))
  assert.deepEqual(STEPS.filter((s: any) => s.needs?.env?.includes('SUPABASE_URL')).map((s: any) => s.key), [])
})

/* ─── services on for the whole site, or for one item ─── */
import { servicesFor } from '../lib/engines.ts'
const svcEngines = enginesOf({
  pocket: { module: './p.ts', voices: [{ id: 'anna' }] },
  other: { module: './o.ts', voices: [{ id: 'bo' }], enabled: true },
}).engines
const svc = (over: Record<string, unknown> = {}) => ({ provider: { enabled: true }, engines: svcEngines, browser: { engine: OWN_ENGINE }, ...over }) as any

test('the services an item has: the site switches, then the item turns them on or off for itself', () => {
  /* nothing set on the item: the provider, the site's default (here the kit's) first, then the engines on site-wide */
  assert.deepEqual(servicesFor(svc(), true), { provider: true, engines: [OWN_ENGINE, 'other'] })
  /* an engine off site-wide, on for one item; the provider off for it */
  assert.deepEqual(servicesFor(svc(), { services: { pocket: true, provider: false } }), { provider: false, engines: [OWN_ENGINE, 'pocket', 'other'] })
  /* an engine on site-wide, off for one item; the kit's off for it */
  assert.deepEqual(servicesFor(svc(), { services: { other: false, [OWN_ENGINE]: false } }), { provider: true, engines: [] })
  /* the engine an item names reads first; the site's default before its others */
  assert.deepEqual(servicesFor(svc({ browser: { engine: 'pocket' } }), { browser: { engine: 'other' } }), { provider: true, engines: ['other', 'pocket', OWN_ENGINE] })
  /* the kit's own off site-wide; no provider at all */
  assert.deepEqual(servicesFor(svc({ provider: undefined, browser: { engine: OWN_ENGINE, enabled: false } }), true), { provider: false, engines: ['other'] })
})

test("an item's services are checked: a service the site does not have, or not a switch, is refused", () => {
  assert.deepEqual(itemSpeechFaults({ services: { pocket: true, provider: false } }, svcEngines, 'articles/a'), [])
  assert.match(itemSpeechFaults({ services: { kyoto: true } }, svcEngines, 'articles/a')[0], /tts\.services\.kyoto is not a service/)
  assert.match(itemSpeechFaults({ services: { pocket: 'yes' } }, svcEngines, 'articles/a')[0], /true or false/)
  assert.throws(() => enginesOf({ x: { module: './x.ts', voices: [{ id: 'v' }], enabled: 'on' } }), /enabled: true or false/)
})

test('the warm-up fetches the engine each item is read in first, not every engine on for it', () => {
  assert.deepEqual(enginesUsed({ articles: [{ tts: { services: { pocket: true } } }, { tts: { browser: { engine: 'pocket' } } }], books: [{}] }, OWN_ENGINE, svcEngines), [OWN_ENGINE, 'pocket'].sort())
})
