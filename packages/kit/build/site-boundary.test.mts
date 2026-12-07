import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { workspaceRoot } from './sites.mjs'
import { siteTerms, find, checkTree, checkMessage, report } from './site-boundary.mjs'

const ROOT = workspaceRoot(process.cwd())

/* the scanner itself, on made-up words: a site named in a file or a message is found; with no site fetched there
   is nothing to refuse */
assert.equal(find('see Example-House.net', ['example-house'], 'f').length, 1, 'a name is found whatever its case')
assert.equal(find('line one\nexamplehouse here', ['examplehouse'], 'f')[0].where, 'f:2', 'a hit names its line')
assert.equal(checkMessage('Fix the examplehouse card\n# examplehouse in a comment', ['examplehouse']).length, 1, 'a message is checked, its comment lines are not')
assert.deepEqual(find('anything', [], 'f'), [], 'no site fetched: nothing to refuse')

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

