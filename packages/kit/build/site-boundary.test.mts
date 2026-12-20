import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { workspaceRoot } from './sites.mjs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { siteTerms, find, checkTree, checkMessage, checkHistory, contentTerms, report } from './site-boundary.mjs'

const ROOT = workspaceRoot(process.cwd())

/* the scanner itself, on made-up words: a site named in a file or a message is found; with no site fetched there
   is nothing to refuse */
assert.equal(find('see Example-House.net', ['example-house'], 'f').length, 1, 'a name is found whatever its case')
assert.equal(find('line one\nexamplehouse here', ['examplehouse'], 'f')[0].where, 'f:2', 'a hit names its line')
assert.equal(checkMessage('Fix the examplehouse card\n# examplehouse in a comment', ['examplehouse']).length, 1, 'a message is checked, its comment lines are not')
assert.deepEqual(find('anything', [], 'f'), [], 'no site fetched: nothing to refuse')

/* the history, on a made-up workspace: a site's book title that one commit added and the next removed is found in
   that commit; a title a generic site also holds, and one the kit's files hold today, are not the site's */
{
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-history-'))
  const g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.example', ...a], { cwd: ws, encoding: 'utf8' })
  const put = (f: string, s: string) => { fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true }); fs.writeFileSync(path.join(ws, f), s) }
  try {
    g('init', '-q')
    put('.gitignore', 'sites/external/\n.velite/\n')
    put('sites/external/shop/.velite/books.json', JSON.stringify([{ title: 'The Lantern Almanac', slug: 'the-lantern-almanac' }, { title: 'Getting Started' }, { title: 'Reading Lists' }]))
    put('sites/demo/content/x.md', 'x\n'); put('sites/demo/.velite/books.json', JSON.stringify([{ title: 'Getting Started' }]))
    put('notes.md', 'Reading lists, as the kit says.\n'); g('add', '-A'); g('commit', '-qm', 'start')
    put('example.ts', "const book = 'The Lantern Almanac'\n"); g('add', '-A'); g('commit', '-qm', 'an example')
    put('example.ts', "const book = 'A Made-Up Title'\n"); g('add', '-A'); g('commit', '-qm', 'a neutral example')
    const terms = contentTerms(ws)
    assert.ok(terms.includes('the lantern almanac') && terms.includes('the-lantern-almanac'), 'a site book\'s title and slug are terms: ' + terms.join(', '))
    assert.ok(!terms.includes('getting started'), 'a title a generic site also holds is not')
    assert.ok(!terms.includes('reading lists'), 'nor one the kit\'s files hold today')
    const hits = checkHistory(ws, terms)
    assert.equal(new Set(hits.map((h) => h.where)).size, 1, 'the one commit that added it is found: ' + JSON.stringify(hits))
    assert.match(hits[0].where, /example\.ts$/)
    assert.deepEqual(checkHistory(ws, terms, 'HEAD~2'), [], 'history before it is clean')
  } finally { fs.rmSync(ws, { recursive: true, force: true }) }
}

/* the repository: no tracked file, path or link names a site fetched into sites/external. The names come from the
   sites themselves (build/site-boundary.mts), so this file names none */
const terms = siteTerms(ROOT)
const hits = checkTree(ROOT, terms)
assert.deepEqual(hits, [], terms.length ? report(hits, 'the repository') : '')
console.log(terms.length ? `site-boundary: no tracked file names any of the ${terms.length} fetched site(s)` : 'site-boundary: no site fetched, so there is nothing to refuse')

const workspace = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
assert.deepEqual(workspace.workspaces, [
  'packages/*',
  'sites/brochure',
  'sites/club',
  'sites/demo',
  'sites/docs',
], 'PlatformKit workspaces must contain packages and generic fixtures only')

for (const document of ['PURPOSE.md', 'FEATURES.md']) {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'docs', document)),
    true,
    `${document} must describe PlatformKit in the Core repository`,
  )
}

for (const document of ['TODO.md', 'SHEET.md', 'MODEL.md']) {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'docs', document)),
    false,
    `${document} is product documentation and belongs to its site repository`,
  )
}

