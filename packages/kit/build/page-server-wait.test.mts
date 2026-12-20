/*
 * A BACKEND THAT DOES NOT ANSWER CANNOT HOLD THE PAGES (openspec: page-delivery).
 *
 *   · a question several written pages ask is asked once (askOnce), and a failure is not kept as the answer
 *   · a question that is not answered leaves its page written with the placeholder, within the limit
 *   · after SERVER_WAIT.misses in a row nothing more is asked; an answer already in is still drawn
 *
 * Vue's own server renderer, with no window: the path the build takes. One process, in this order: giving up lasts.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, defineComponent, h, Suspense } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { makeQueryClient, pageQuery, briefly, askOnce, pageData, SERVER_WAIT } from '../src/lib/page-data.js'

SERVER_WAIT.ms = 80
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function write(setup: () => Promise<() => string>) {
  const client = makeQueryClient()
  const Page = defineComponent({ async setup() { const text = await setup(); return () => h('p', text()) } })
  const app = createSSRApp({ render: () => h(Suspense, null, { default: () => h(Page) }) })
  app.use(VueQueryPlugin, { queryClient: client })
  const at = Date.now()
  const html = await renderToString(app)
  const data = pageData(client)
  client.clear()
  return { html, data, ms: Date.now() - at }
}
const asking = (key: string, fn: () => Promise<unknown>) => write(async () => {
  const q = await pageQuery({ queryKey: [key], queryFn: () => askOnce(key, fn), retry: false })
  return () => (q.data.value === undefined ? 'placeholder' : String(q.data.value))
})

test('fifty pages with one question ask it once', async () => {
  let asked = 0
  for (let i = 0; i < 50; i++) {
    const p = await asking('outline', async () => { asked++; await sleep(5); return 'the outline' })
    assert.match(p.html, /the outline/)
  }
  assert.equal(asked, 1)
})

test('a failure is not kept: the next page asks again, and the failed one says nothing', async () => {
  let asked = 0
  const flaky = async () => { if (++asked === 1) throw new Error('down'); return 'up again' }
  const first = await asking('flaky', flaky)
  assert.match(first.html, /placeholder/)
  assert.equal(first.data, '', 'no answer is written into the page file')
  assert.match((await asking('flaky', flaky)).html, /up again/)
})

test('unanswered questions end at the limit, then nothing more is asked, and an answer already in is still drawn', async () => {
  const said: string[] = [], warn = console.warn
  console.warn = (m) => { said.push(String(m)) }
  try {
    for (let i = 0; i < SERVER_WAIT.misses; i++) {
      const p = await asking('silent-' + i, () => new Promise(() => {}))
      assert.match(p.html, /placeholder/)
      assert.ok(p.ms >= 70 && p.ms < 1000, `written after ${p.ms} ms`)
    }
    assert.equal(said.length, 1, 'giving up is said once')
    let asked = 0
    const p = await asking('never', async () => { asked++; return 'x' })
    assert.match(p.html, /placeholder/)
    assert.equal(asked, 0)
    let text = 'placeholder'
    await write(async () => { await briefly(askOnce('outline', async () => 'other').then((a) => { text = a })); return () => text })
    assert.equal(text, 'the outline')
  } finally { console.warn = warn }
})
