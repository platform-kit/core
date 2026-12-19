/*
 * The order the in-browser voices' files come down in, and who gives way to whom (openspec: article-tts; lib/warmer.ts):
 * the page's voice first; a voice a reader pressed play on stops any other's download and never starts its own twice.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWarmer, warmOrder, type Progress } from '../lib/warmer.ts'

const settle = () => new Promise((r) => setTimeout(r, 0))
/* downloads the test finishes by hand; a stopped one rejects, as fetch does, unless its engine ignores the signal */
function downloads({ deaf = [] as string[] } = {}) {
  const log: string[] = []
  const open: Record<string, { end: () => void, at: (p: Progress) => void }> = {}
  const warmer = createWarmer((key, signal, onProgress) => new Promise<void>((resolve, reject) => {
    log.push('start ' + key)
    open[key] = { end: resolve, at: onProgress }
    signal.addEventListener('abort', () => { log.push('stop ' + key); if (!deaf.includes(key)) reject(new Error('aborted')) })
  }))
  return { log, open, warmer }
}

test('the order: the site\'s choice, the others its content uses, then the kit\'s where only a conversation speaks with it', () => {
  assert.deepEqual(warmOrder(['other', 'own'], 'own', 'own', true), ['own', 'other'])
  assert.deepEqual(warmOrder(['other'], 'own', 'own', true), ['other', 'own'])
  assert.deepEqual(warmOrder(['other'], 'own', 'own', false), ['other'])
  assert.deepEqual(warmOrder([], 'own', 'own', false), [])
})

test('the voice the page is read in comes down first, and one at a time', async () => {
  const { log, open, warmer } = downloads()
  warmer.want('page')
  assert.deepEqual(log, [], 'nothing before the warm-up begins')
  warmer.begin(['own', 'page'])
  await settle()
  assert.deepEqual(log, ['start page'])
  open.page.end(); await settle()
  assert.deepEqual(log, ['start page', 'start own'])
})

test('a page opened mid-download puts its voice in front; the stopped one is taken up again after', async () => {
  const { log, open, warmer } = downloads()
  warmer.begin(['own', 'page'])
  warmer.want('page'); await settle()
  assert.deepEqual(log, ['start own', 'stop own', 'start page'])
  open.page.end(); await settle()
  assert.equal(log.at(-1), 'start own')
  /* a voice already here does not interrupt anything */
  warmer.want('page'); await settle()
  assert.equal(log.at(-1), 'start own')
})

test('play stops another voice\'s download, and nothing else comes down until the voice is ready', async () => {
  const { log, warmer } = downloads()
  warmer.begin(['own', 'page'])
  await warmer.read('page')
  await settle()
  assert.deepEqual(log, ['start own', 'stop own'])
  warmer.loaded('page'); await settle()
  assert.deepEqual(log, ['start own', 'stop own', 'start own'], 'the page\'s voice was loaded by its engine: not fetched again')
})

test('play waits for the same voice\'s download already under way, hearing how far it is', async () => {
  const { log, open, warmer } = downloads()
  warmer.begin(['page', 'own'])
  await settle()
  open.page.at({ done: 1, total: 4 })
  const heard: number[] = []
  let may = false
  const reading = warmer.read('page', (p) => heard.push(p.done)).then(() => { may = true })
  open.page.at({ done: 3, total: 4 }); await settle()
  assert.deepEqual([heard, may], [[1, 3], false])
  open.page.end(); await reading; await settle()
  assert.deepEqual(log, ['start page'], 'fetched once, and the next waits for the engine to be ready')
  warmer.loaded('page'); await settle()
  assert.equal(log.at(-1), 'start own')
})

test('play before the warm-up begins holds it; a load that failed is warmed again later', async () => {
  const { log, warmer } = downloads()
  await warmer.read('page')
  warmer.begin(['page', 'own']); await settle()
  assert.deepEqual(log, [])
  warmer.loaded('page', false); await settle()
  assert.deepEqual(log, ['start page'])
})

test('an engine that cannot be stopped does not keep a reader waiting', async () => {
  const { log, open, warmer } = downloads({ deaf: ['own'] })
  warmer.begin(['own', 'page'])
  await warmer.read('page')
  warmer.loaded('page'); await settle()
  assert.deepEqual(log, ['start own', 'stop own'], 'its own files are not fetched twice at once')
  open.own.end(); await settle()
  assert.equal(log.at(-1), 'start own')
})
