/*
 * A PAGE NEVER WAITS ON A READER'S OWN DATA (openspec: page-delivery).
 *
 *   · a reader's query a page awaits (pageQuery) holds the page at most GRACE_MS; a later answer fills its place
 *   · an answer in within the grace is drawn with the page, once, never a placeholder first
 *   · an answer seen earlier in the visit is drawn at once
 *   · a screen's own load (firstLoad) is waited for at most GRACE_MS, and says whether it is still pending
 *   · a query started before the click (prefetchReader) is drawn without waiting again
 *
 * Real components under a real <Suspense>, drawn by Vue's own renderer into plain objects (no DOM is needed to know
 * when a page resolves and what it drew). The backend is a function answering after a set delay.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, defineComponent, h, Suspense, nextTick } from '@vue/runtime-core'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { makeQueryClient, pageQuery, firstLoad, prefetchReader, setPageClient, GRACE_MS } from '../src/lib/page-data.js'

/* the browser's path in page-data.ts (the server waits whole) */
;(globalThis as any).window ??= globalThis

type N = { tag: string; text: string; children: N[]; parent: N | null }
const node = (tag: string, text = ''): N => ({ tag, text, children: [], parent: null })
const { createApp } = createRenderer<N, N>({
  createElement: (tag) => node(tag),
  createText: (text) => node('#text', text),
  createComment: (text) => node('#comment', text),
  setText: (n, text) => { n.text = text },
  setElementText: (n, text) => { n.children = [node('#text', text)] },
  insert: (child, parent, anchor) => {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
    const i = anchor ? parent.children.indexOf(anchor) : -1
    if (i < 0) parent.children.push(child); else parent.children.splice(i, 0, child)
    child.parent = parent
  },
  remove: (child) => { if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1); child.parent = null },
  parentNode: (n) => n.parent,
  nextSibling: (n) => { const p = n.parent; if (!p) return null; return p.children[p.children.indexOf(n) + 1] || null },
  patchProp: () => {},
})
const textOf = (n: N): string => (n.tag === '#text' ? n.text : n.tag === '#comment' ? '' : n.children.map(textOf).join(''))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const backend = (answer: unknown, delay: number) => { let asked = 0; return { fn: async () => { asked++; await sleep(delay); return answer }, asked: () => asked } }

/* each test's client, emptied at the end: a cached answer's clean-up timer would keep the process running */
const clients: ReturnType<typeof makeQueryClient>[] = []
const newClient = () => { const c = makeQueryClient(); clients.push(c); return c }
test.after(() => { for (const c of clients) c.clear() })

/* a page whose setup awaits the reader's query, under <Suspense>: when it resolves, and what it drew */
function mountPage(client: ReturnType<typeof makeQueryClient>, key: string, fn: () => Promise<unknown>) {
  const Page = defineComponent({
    async setup() {
      const q = await pageQuery({ queryKey: ['reader', key], queryFn: fn })
      return () => h('p', q.isPending.value ? 'placeholder' : String(q.data.value))
    },
  })
  const root = node('root')
  const started = Date.now()
  let resolvedAt = -1
  const app = createApp({ render: () => h(Suspense, { onResolve: () => { resolvedAt = Date.now() - started } }, { default: () => h(Page) }) })
  app.use(VueQueryPlugin, { queryClient: client })
  app.mount(root)
  return { root, resolvedAt: () => resolvedAt, unmount: () => app.unmount() }
}
const until = async (ok: () => boolean, ms = 4000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await sleep(10); return ok() }

test('a slow backend holds the page no longer than the grace window; the answer fills its placeholder', async () => {
  const api = backend('three courses', 2000)
  const page = mountPage(newClient(), 'slow', api.fn)
  assert.ok(await until(() => page.resolvedAt() >= 0, 1500), 'the page resolved while the backend was still answering')
  assert.ok(page.resolvedAt() >= GRACE_MS - 20 && page.resolvedAt() < GRACE_MS + 250, `resolved after ${page.resolvedAt()} ms, the grace is ${GRACE_MS}`)
  assert.equal(textOf(page.root), 'placeholder', 'the part holds its place while the answer is on its way')
  assert.ok(await until(() => textOf(page.root) === 'three courses'), 'the answer fills the place when it arrives')
  page.unmount()
})

test('an answer within the grace is drawn with the page, once, never a placeholder first', async () => {
  const api = backend('two orders', 40)
  const page = mountPage(newClient(), 'fast', api.fn)
  assert.ok(await until(() => page.resolvedAt() >= 0, 1000))
  await nextTick()
  assert.equal(textOf(page.root), 'two orders')
  assert.ok(page.resolvedAt() < GRACE_MS, `resolved after ${page.resolvedAt()} ms, before the grace ran out`)
  page.unmount()
})

test('an answer seen earlier in the visit is drawn at once on a return', async () => {
  const client = newClient()
  const api = backend('a booking', 150)
  const first = mountPage(client, 'seen', api.fn)
  assert.ok(await until(() => textOf(first.root) === 'a booking'))
  first.unmount()
  const back = mountPage(client, 'seen', api.fn)
  assert.ok(await until(() => back.resolvedAt() >= 0, 500))
  await nextTick()
  assert.ok(back.resolvedAt() < 50, `the return resolved after ${back.resolvedAt()} ms`)
  assert.equal(textOf(back.root), 'a booking')
  assert.equal(api.asked(), 1, 'a fresh answer is not asked for again')
  back.unmount()
})

test('a query started before the click is drawn without waiting again', async () => {
  const client = newClient()
  setPageClient(client)
  const api = backend('the library', 120)
  prefetchReader({ queryKey: ['reader', 'prefetched'], queryFn: api.fn })
  await sleep(200)
  const page = mountPage(client, 'prefetched', api.fn)
  assert.ok(await until(() => page.resolvedAt() >= 0, 500))
  await nextTick()
  assert.ok(page.resolvedAt() < 50, `resolved after ${page.resolvedAt()} ms`)
  assert.equal(textOf(page.root), 'the library')
  assert.equal(api.asked(), 1)
  page.unmount()
})

test("a screen's own load is waited for at most the grace window, and says when it is done", async () => {
  let loaded = false
  const started = Date.now()
  const pending = await firstLoad(async () => { await sleep(1000); loaded = true })
  const waited = Date.now() - started
  assert.ok(waited >= GRACE_MS - 20 && waited < GRACE_MS + 150, `waited ${waited} ms`)
  assert.equal(pending.value, true, 'still pending when the page is shown')
  assert.ok(await until(() => !pending.value, 2000))
  assert.equal(loaded, true)
  const quick = await firstLoad(async () => { await sleep(20) })
  assert.equal(quick.value, false, 'a quick load is done before the page is shown')
})
