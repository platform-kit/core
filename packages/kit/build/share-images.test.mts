/*
 * The share pictures when the backend does not answer (openspec: deploy): a card is photographed once it is drawn,
 * whatever its page still waits for elsewhere; a run of failures ends the step; a page is left a picture that exists.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer, type Server } from 'node:http'
import { GIVE_UP, completeShareImages, openCard } from './share-images.mts'
import { context, launch } from './browser.mts'

const listen = (s: Server) => new Promise<string>((ok) => { s.listen(0, '127.0.0.1', () => ok('http://127.0.0.1:' + (s.address() as any).port)) })
const close = (s: Server) => { s.closeAllConnections(); s.close() }

test('a card is ready when it is drawn, though a call to the backend never ends', async () => {
  const backend = createServer(() => { /* taken, never answered */ })
  const b = await listen(backend)
  const site = createServer((q, s) => {
    const card = q.url!.endsWith('/none') ? '<div class="sh-missing">none</div>' : q.url!.endsWith('/late') ? '<div class="sh-missing">late</div>' : '<div class="card">drawn</div>'
    s.setHeader('content-type', 'text/html')
    s.end(`<div data-share>${card}</div>${q.url!.endsWith('/none') ? '' : `<script>fetch('${b}/functions/v1/x').catch(() => {})</script>`}`)
  })
  const origin = await listen(site)
  const browser = await launch()
  try {
    const page = await (await context(browser)).newPage()
    const at = Date.now()
    assert.equal(await openCard(page, origin, '/__share/drawn'), true)
    assert.ok(Date.now() - at < 5000, 'not held by the open call')
    assert.equal(await openCard(page, origin, '/__share/none'), false, 'no such card')
    await assert.rejects(openCard(page, origin, '/__share/late'), /backend did not answer/)
  } finally { await browser.close(); close(site); close(backend) }
})

/* a browser whose every page refuses to open */
const broken = (opened: string[]) => ({ newContext: async () => ({ setDefaultTimeout() {}, setDefaultNavigationTimeout() {}, close: async () => {},
  newPage: async () => ({ on() {}, off() {}, goto: async (u: string) => { opened.push(u); throw new Error('no') } }) }) })
const site = async (withDefault: boolean) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-share-'))
  if (withDefault) { fs.mkdirSync(path.join(dist, 'share')); fs.writeFileSync(path.join(dist, 'share', 'default.png'), 'x') }
  const files = Array.from({ length: 6 }, (_, i) => path.join(dist, i + '.html'))
  files.forEach((f, i) => fs.writeFileSync(f, `<meta content="https://api.example.test/functions/v1/share-image/pages/${i}.png">`))
  return { dist, files }
}

test('a run of failures ends the step, and a step given up is not started again', async () => {
  for (const [gaveUp, tries] of [[false, GIVE_UP], [true, 0]] as const) {
    const { dist, files } = await site(true), opened: string[] = []
    const r = await completeShareImages({ browser: broken(opened), origin: 'http://x', dist, files, base: 'https://example.test', gaveUp })
    assert.equal(opened.length, tries)
    assert.equal(r.defaulted.length, 6)
    assert.equal(fs.readFileSync(files[5], 'utf8'), '<meta content="https://example.test/share/default.png">')
    fs.rmSync(dist, { recursive: true })
  }
})

test('with no default picture drawn, a page keeps the address that draws its picture on request', async () => {
  const { dist, files } = await site(false)
  await completeShareImages({ browser: broken([]), origin: 'http://x', dist, files, base: 'https://example.test', gaveUp: true })
  assert.match(fs.readFileSync(files[0], 'utf8'), /functions\/v1\/share-image\/pages\/0\.png/)
  fs.rmSync(dist, { recursive: true })
})
