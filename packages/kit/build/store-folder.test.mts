/*
 * Content kept in rows, read by a build (openspec: cloud-content): a folder is one request however many files it holds,
 * answered as the store's own `read` and `list` answer; and a store that does not answer is named, not waited on.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { folderOf } from './store/index.mts'
import { rowsStore, withLimit } from './store/rows.mts'
import { readSpaces } from './spaces-io.mts'
import { readTeams } from './teams-io.mts'

const ROWS = [
  { path: 'content/spaces/lounge.md', text: '---\nname: Lounge\n---\n', content_drafts: null },
  { path: 'content/spaces/lounge/talk.md', text: '---\nname: Talk\norder: 2\n---\n', content_drafts: null },
  { path: 'content/spaces/lounge/news.md', text: '---\nname: Old\norder: 1\n---\n', content_drafts: [{ text: '---\nname: News\norder: 1\n---\n', deleted: false }] },
  { path: 'content/spaces/lounge/gone.md', text: '---\nname: Gone\n---\n', content_drafts: [{ text: null, deleted: true }] },
  { path: 'content/teams/one.md', text: '---\nname: One\n---\n', content_drafts: null },
]
const client = () => {
  const asked: string[] = []
  const from = () => ({ select: () => ({ like: (_: string, like: string) => ({ is: async () => { asked.push(like); return { data: ROWS.filter((r) => r.path.startsWith(like.slice(0, -1))), error: null } } }) }) })
  return { asked, from, storage: {} }
}

test('a declaration of several files is one request', async () => {
  const c = client()
  const spaces = await readSpaces(rowsStore({ client: c }))
  assert.deepEqual(spaces.map((s: any) => [s.slug, s.channels.map((x: any) => x.data.name)]), [['lounge', ['News', 'Talk']]], 'the draft is read, a draft removal is not')
  assert.deepEqual(c.asked, ['content/spaces/%'])
  assert.deepEqual((await readTeams(rowsStore({ client: c }))).map((t: any) => t.slug), ['one'])
  assert.equal(c.asked.length, 2)
})

test('a folder read whole lists as the store does', async () => {
  const st = await folderOf(rowsStore({ client: client() }), 'content/spaces')
  assert.deepEqual(await st.list('content/spaces'), ['lounge'])
  assert.deepEqual(await st.list('content/spaces', { deep: true }), ['lounge', 'lounge/news', 'lounge/talk'])
  assert.equal(await st.read('content/spaces/none.md'), null)
})

test('a store that does not answer is named; a file is given its time', async () => {
  const never = ((_: any, init: any) => new Promise((ok, no) => { if (!init?.signal) return ok(new Response('file')); init.signal.addEventListener('abort', () => no(init.signal.reason)) })) as typeof fetch
  const hold = setTimeout(() => {}, 5000)   /* the limit's own timer does not keep the process */
  await assert.rejects(withLimit(never, 50)('https://db.example.test/rest/v1/content'), /content store at db\.example\.test did not answer within 0\.05 seconds/)
  clearTimeout(hold)
  assert.equal(await (await withLimit(never, 50)('https://db.example.test/storage/v1/object/a')).text(), 'file')
})
