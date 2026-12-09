/*
 * The content export in two halves (openspec: serve-with-nginx, "content read during the build"): a deploy builds
 * first and changes the backend last, so the build's half (toDatabase: false) writes the published rows out as files
 * and changes nothing in the database or the bucket, and the backend step's half (toFiles: false) brings the rows to
 * the checkout and touches no file. Against the end-to-end run's stack: `platformkit test --e2e --run content-export.test.mts`.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { requireStack } from './test-stack.mjs'
import { gitStore } from './store/index.mjs'

const stack: any = requireStack('content-export')
const { rowsStore } = await import('./store/rows.mjs')
const { exportRows } = await import('./content-export.mjs')
const rows = rowsStore({ url: stack.api, key: stack.service, by: 'content-export.test' })

let n = 0, bad = 0
const t = async (name: string, fn: () => Promise<void>) => { n++; try { await fn(); console.log('  ✓ ' + name) } catch (e: any) { bad++; console.log('  ✖ ' + name + '\n    ' + String(e.message || e).split('\n').slice(0, 6).join('\n    ')) } }

const U = 'content/probe-halves'
const L = { collection: 'articles', live: true }
async function scene() {
  await rows.client.from('content').delete().like('path', U + '/%')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halves-'))
  const g = gitStore(dir)
  /* a published edit with no file yet, a pushed row whose file moved on, a pushed row whose file went, a file with no row */
  await rows.write(U + '/new.md', '---\ntitle: New\n---\n', { ...L, slug: 'new' })
  await rows.write(U + '/moved-on.md', '---\ntitle: Row\n---\n', { ...L, slug: 'moved-on', pending: false }); await g.write(U + '/moved-on.md', '---\ntitle: File\n---\n')
  await rows.write(U + '/orphan.md', 'x', { ...L, slug: 'orphan', pending: false })
  await g.write(U + '/fresh.md', '---\ntitle: Fresh\n---\n')
  return { dir, g }
}
const rowsNow = async () => ((await rows.client.from('content').select('path, text, pending').like('path', U + '/%').order('path')).data || [])

await t('the build\'s half writes the files and leaves the database as it was', async () => {
  const { dir, g } = await scene()
  const before = await rowsNow()
  const out = await exportRows(dir, rows, { under: U, mode: 'git', toDatabase: false })
  assert.deepEqual(await rowsNow(), before, 'no row was written, brought to a file or removed')
  assert.equal(await g.read(U + '/new.md'), '---\ntitle: New\n---\n', 'the published row is a file for the build')
  /* the report still says what the whole export would do */
  assert.deepEqual(out.updated, [U + '/moved-on.md']); assert.deepEqual(out.inserted, [U + '/fresh.md']); assert.deepEqual(out.removedRows, [U + '/orphan.md'])
  fs.rmSync(dir, { recursive: true, force: true })
})

await t('the backend step\'s half brings the rows to the checkout and touches no file', async () => {
  const { dir, g } = await scene()
  const out = await exportRows(dir, rows, { under: U, mode: 'git', toFiles: false })
  assert.deepEqual(out.written, [U + '/new.md'])
  assert.equal(await g.read(U + '/new.md'), null, 'no file was written')
  assert.equal((await rows.row(U + '/moved-on.md')).text, '---\ntitle: File\n---\n', 'the row is brought to the newer file')
  assert.equal((await rows.row(U + '/fresh.md')).text, '---\ntitle: Fresh\n---\n', 'a file with no row is made one')
  assert.equal(await rows.row(U + '/orphan.md'), null, 'a row whose file went is removed')
  fs.rmSync(dir, { recursive: true, force: true })
})

await t('the two halves together are the whole export', async () => {
  const { dir } = await scene()
  await exportRows(dir, rows, { under: U, mode: 'git', toDatabase: false })
  await exportRows(dir, rows, { under: U, mode: 'git', toFiles: false })
  const again = await exportRows(dir, rows, { under: U, mode: 'git' })
  assert.equal(Object.values(again).flat().length, 0, 'nothing is left for a whole run to do')
  fs.rmSync(dir, { recursive: true, force: true })
})

await rows.client.from('content').delete().like('path', U + '/%')
console.log(`\ncontent-export: ${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
