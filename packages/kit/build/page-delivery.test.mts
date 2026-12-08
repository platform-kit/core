/*
 * EACH PAGE CARRIES ONLY ITS OWN DATA (openspec: page-delivery).
 *
 *   · a large collection reaches the app as a light index, each record whole in its own module (vite/entry-split.mts)
 *   · what a server render's queries answered goes into the page, safe inside a <script>, and the browser's client
 *     starts from it without asking again (src/lib/page-data.ts)
 *   · a face is '' until the drawing has arrived, and drawn after it, never on the page's path (src/lib/avatar.ts)
 *
 * The whole journey — built pages, the take-over, the A/B variant before paint, a published edit without a rebuild —
 * is checked in a browser against a production build on the end-to-end stack.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { entrySplit, SPLIT } from '../vite/entry-split.mjs'
import { QueryClient } from '@tanstack/vue-query'
import { makeQueryClient, pageData, startFromPage, PAGE_DATA_ID } from '../src/lib/page-data.js'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-split-'))
  const velite = path.join(root, '.velite')
  fs.mkdirSync(velite)
  fs.writeFileSync(path.join(velite, 'books.json'), JSON.stringify([
    { slug: 'quiet-room', title: 'The Quiet Room', raw: '# One\n\nThe whole text.', introduction: 'Before the first chapter.', chapters: 2 },
    { slug: 'field-guide', title: 'The Field Guide', raw: '# Two', chapters: 1 },
  ]))
  fs.writeFileSync(path.join(velite, 'companions.json'), JSON.stringify([
    { book: 'quiet-room', insight: 'Stay.', chapters: [{ title: 'One', essence: ['sit'], summaryMd: 'A long summary', quiz: [{ q: 'Why?' }] }, { title: 'Two', essence: [], summaryMd: 'Another', quiz: [] }] },
  ]))
  fs.writeFileSync(path.join(velite, 'index.js'), '')
  return { root, velite }
}
const moduleValue = (code: string) => JSON.parse(JSON.parse(/JSON\.parse\(("(?:[^"\\]|\\.)*")\)/.exec(code)![1]))

test('a split collection reaches the app as a light index, each record whole in a module of its own', () => {
  const { root, velite } = fixture()
  const p: any = entrySplit(root)
  const ctx = { addWatchFile() {} }
  const index = path.join(velite, 'index.js')
  /* the index's own import, and the alias as Vite has already resolved it, both reach the light collection */
  assert.equal(p.resolveId('./books.json', index), '\0pk-light/books')
  assert.equal(p.resolveId('#content/companions.json', 'any.ts'), '\0pk-light/companions')
  assert.equal(p.resolveId(path.join(velite, 'books.json'), 'any.ts'), '\0pk-light/books', 'and the path the alias has already made of #content/books.json')
  assert.equal(p.resolveId('./articles.json', index), null, 'a collection that is not split is left alone')
  assert.equal(p.resolveId('#content/full', 'any.ts'), '\0pk-full-index')

  const books = moduleValue(p.load.call(ctx, '\0pk-light/books'))
  assert.deepEqual(books[0], { slug: 'quiet-room', title: 'The Quiet Room', chapters: 2, rawChars: 22, __light: true }, 'no text, no introduction; the length stays')
  const comps = moduleValue(p.load.call(ctx, '\0pk-light/companions'))
  assert.deepEqual(comps[0].chapters, [{ title: 'One', essence: ['sit'], hasQuiz: true }, { title: 'Two', essence: [], hasQuiz: false }], 'a chapter keeps its title, essence and whether it has a quiz')

  const idx = p.load.call(ctx, '\0pk-full-index')
  assert.match(idx, /"books": \{"quiet-room": \(\) => import\("virtual:pk-full\/books\/quiet-room"\), "field-guide": \(\) => import\("virtual:pk-full\/books\/field-guide"\)\}/)
  assert.equal(p.resolveId('virtual:pk-full/books/quiet-room'), '\0pk-full/books/quiet-room')
  const whole = moduleValue(p.load.call(ctx, '\0pk-full/books/quiet-room'))
  assert.equal(whole.raw, '# One\n\nThe whole text.')
  assert.equal(whole.introduction, 'Before the first chapter.')
  assert.equal(whole.__light, undefined, 'the record whole is not marked light')
  assert.deepEqual(Object.keys(SPLIT).sort(), ['books', 'companions'])
  fs.rmSync(root, { recursive: true, force: true })
})

test('what a render asked for goes into the page safely, and the browser starts from it without asking again', async () => {
  const server = makeQueryClient()
  await server.prefetchQuery({ queryKey: ['entry', 'books', 'quiet-room', 0], queryFn: async () => ({ slug: 'quiet-room', raw: '</script><script>alert(1)</script>' }) })
  const data = pageData(server)
  assert.ok(data && !data.includes('</script>'), 'a closing tag in the data cannot end the element it is written in')
  const empty = makeQueryClient()
  assert.equal(pageData(empty), '', 'a page that asked for nothing carries nothing')
  empty.clear()

  const was = (globalThis as any).document
  ;(globalThis as any).document = { getElementById: (id: string) => (id === PAGE_DATA_ID ? { textContent: data } : null) }
  try {
    const browser: QueryClient = makeQueryClient()
    startFromPage(browser)
    let asked = 0
    const got: any = await browser.fetchQuery({ queryKey: ['entry', 'books', 'quiet-room', 0], queryFn: async () => { asked++; return null } })
    assert.equal(got.raw, '</script><script>alert(1)</script>', 'the data arrives as it was')
    assert.equal(asked, 0, 'and is not fetched again')
    browser.clear()
  } finally { (globalThis as any).document = was; server.clear() }
})

test('a face waits for its drawing, off the page\'s path, and is drawn once it has arrived', async () => {
  const { avatarUrl, faceOf, avatarsReady } = await import('../src/lib/avatar.js')
  assert.equal(faceOf({ avatar: '/me.png' }), '/me.png', 'a chosen picture needs no drawing')
  assert.equal(avatarUrl('someone'), '', 'nothing is drawn before the drawing is in')
  await avatarsReady()
  assert.match(avatarUrl('someone'), /^data:image\/svg\+xml;utf8,/)
  assert.equal(avatarUrl('someone'), avatarUrl('someone'), 'the same seed, the same face')
})

test('nothing takes the content whole: the live layer and the content models are given only the collections they name', () => {
  const { root, velite } = fixture()
  fs.writeFileSync(path.join(velite, 'index.js'), [
    `export { default as books } from './books.json' with { type: 'json' }`,
    `export { default as models } from './models.json' with { type: 'json' }`,
    `export { default as models_recipes } from './models_recipes.json' with { type: 'json' }`,
  ].join('\n'))
  const p: any = entrySplit(root)
  const ctx = { addWatchFile() {} }
  assert.equal(p.resolveId('virtual:pk-content/loaders'), '\0virtual:pk-content/loaders')
  const loaders = p.load.call(ctx, '\0virtual:pk-content/loaders')
  assert.match(loaders, /"books": \(\) => import\("#content\/books\.json"\)/, 'each collection by the same id the app imports it by')
  assert.match(loaders, /"models_recipes": \(\) => import\("#content\/models_recipes\.json"\)/)
  const models = p.load.call(ctx, '\0virtual:pk-content/models')
  assert.match(models, /import m0 from "#content\/models\.json"/)
  assert.doesNotMatch(models, /books/, 'the content models alone, not every collection')
  fs.rmSync(root, { recursive: true, force: true })
})

test('each page carries the interface words of the code it runs: a scope travels with its reader', async () => {
  const { scopesIn, stringsSplit } = await import('../vite/strings-split.mjs')
  /* however the compiler leaves the call */
  assert.deepEqual(scopesIn(`const a = us('checkout').main; ug("avatar", "main"); $setup.us("library"); _unref(us)('store'); us2("concepts")`), ['checkout', 'avatar', 'library', 'store', 'concepts'])
  assert.deepEqual(scopesIn(`focus(x); status('a'); plus("b")`), [], 'another function ending in us is not a scope read')

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-strings-'))
  fs.mkdirSync(path.join(root, '.velite'))
  fs.writeFileSync(path.join(root, '.velite', 'ui.json'), JSON.stringify([{ scope: 'checkout', groups: { main: { pay: 'Pay now' } } }]))
  const themeDir = path.join(root, 'theme-strings')
  fs.mkdirSync(themeDir)
  fs.writeFileSync(path.join(themeDir, 'checkout.md'), '---\nscope: checkout\n---\n\n## main\n\n### main\n\npay: Pay\nback: Back\n')
  fs.mkdirSync(path.join(root, 'content', 'strings', 'en'), { recursive: true })
  const catalog = path.join(root, 'content', 'strings', 'en', 'site.md')
  fs.writeFileSync(catalog, '---\nnav:\n  home: Home\n---\nA note.\n')
  const [scopes, imports]: any[] = stringsSplit(root, themeDir)
  const ctx = { addWatchFile() {} }
  assert.equal(scopes.resolveId('virtual:pk-strings/checkout'), '\0pk-strings/checkout')
  const mod = await scopes.load.call(ctx, '\0pk-strings/checkout')
  assert.match(mod, /addScope\("checkout", \{"main":\{"pay":"Pay now"\}\}, /, 'the site\'s words for the scope')
  assert.match(mod, /"main":\{"main":\{"pay":"Pay","back":"Back"\}\}/, 'and the theme\'s under them')
  const cat = await scopes.load.call(ctx, catalog + '?pk-catalog')
  assert.deepEqual(JSON.parse(cat.replace(/^export default /, '')), { nav: { home: 'Home' }, _body: 'A note.' }, 'a catalog is read at build time')

  const out = imports.transform(`import { us } from 'x'\nconst W = us('checkout')`, '/src/Pay.vue')
  assert.ok(out.code.startsWith('import "virtual:pk-strings/checkout";'), 'the reader is given its scope')
  assert.equal(out.code.split('\n').length, 2, 'on the first line, so the lines stay where they were')
  assert.equal(imports.transform(`const x = 1`, '/src/a.ts'), null)
  assert.equal(imports.transform(`us('a')`, '/node_modules/pkg/a.js'), null, 'a package is left alone')
  assert.match(String(imports.transform(`us('auth')`, '/site/node_modules/platformkit/theme/src/components/AuthModal.vue')?.code), /virtual:pk-strings\/auth/, 'the kit installed from npm is scanned like the workspace kit')
  fs.rmSync(root, { recursive: true, force: true })
})

test('a scope is the site\'s words over the theme\'s, and one read before it is loaded is said out loud', async () => {
  const S: any = await import('../src/lib/strings.js')
  S.addScope('pd-test', { main: { pay: 'Pay now' } }, { main: { pay: 'Pay', back: 'Back' } })
  assert.deepEqual(S.ug('pd-test', 'main'), { pay: 'Pay now', back: 'Back' })
  const said: string[] = []
  const was = console.error
  console.error = (m: string) => { said.push(String(m)) }
  try { S.us('pd-never-loaded'); S.us('pd-never-loaded') } finally { console.error = was }
  assert.equal(said.length, 1, 'once')
  assert.match(said[0], /pd-never-loaded was read before its words were loaded/)
})

test('every interface-word read in the kit names its scope as written, so the build can give it the words', () => {
  const kit = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  const dirs = ['src', 'theme/src', 'modules'].map((d) => path.join(kit, d))
  const bad: string[] = []
  const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name)
    if (f.isDirectory()) { if (f.name !== 'node_modules' && !f.name.startsWith('.')) walk(p); continue }
    if (!/\.(ts|vue|js|mjs|mts)$/.test(f.name) || /\.test\./.test(f.name)) continue
    const src = fs.readFileSync(p, 'utf8')
    for (const m of src.matchAll(/\b(?:us|ug)\(\s*([^'"\s)])/g)) {
      const line = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index))
      if (/function (us|ug)\b/.test(line)) continue
      bad.push(path.relative(kit, p) + ': ' + line.trim().slice(0, 100))
    }
  } }
  for (const d of dirs) if (fs.existsSync(d)) walk(d)
  assert.deepEqual(bad, [], 'a scope named by a variable cannot be found by the build')
})

test('a build fails when content rides in the chunks every page loads', async () => {
  const { startupContent } = await import('../vite/entry-split.mjs')
  const velite = '/site/.velite'
  const bundle: any = {
    'app.js': { type: 'chunk', fileName: 'app.js', isEntry: true, imports: ['shared.js'], modules: { '/site/src/app.ts': { renderedLength: 900 } } },
    'shared.js': { type: 'chunk', fileName: 'shared.js', imports: [], modules: { '/site/.velite/pages.json': { renderedLength: 2000 }, '\0pk-light/books': { renderedLength: 3000 } } },
    'reader.js': { type: 'chunk', fileName: 'reader.js', imports: [], modules: { '/site/.velite/books.json': { renderedLength: 900000 } } },
  }
  assert.deepEqual(startupContent(bundle, velite), [], 'small files and light indexes at startup, whole records in a lazy chunk: nothing to report')
  bundle['shared.js'].modules['/site/.velite/books.json'] = { renderedLength: 1000 }
  bundle['shared.js'].modules['/site/.velite/articles.json'] = { renderedLength: 70000 }
  bundle['shared.js'].modules['\0pk-light/companions'] = { renderedLength: 80000 }
  const found = startupContent(bundle, velite).map((f: any) => f.module).sort()
  assert.deepEqual(found, ['articles', 'books', 'companions'], 'a split collection whole at any size, and any content file past the limit')
})

test('a changed site fetches only the collections that changed', async () => {
  const { collectionVersions, contentVersion, changedCollections } = await import('../supabase/functions/_shared/content-version.ts')
  const rows = [{ collection: 'articles', path: 'a' }, { collection: 'books', path: 'b' }, { collection: 'articles', path: 'c' }]
  const v = await collectionVersions(rows)
  assert.deepEqual(Object.keys(v), ['articles', 'books'])
  assert.equal(v.books, await contentVersion([rows[1]]), "a collection's digest is the digest of its own rows")
  assert.deepEqual(changedCollections(v, { ...v, articles: 'other' }), ['articles'])
  assert.deepEqual(changedCollections(v, { books: v.books, pages: 'new' }), ['articles', 'pages'], 'a collection gone or new counts as changed')
  assert.equal(changedCollections({}, v), null, 'a build that recorded no collections fetches everything')
  assert.equal(changedCollections(v, undefined), null, 'an answer without collections fetches everything')
})
