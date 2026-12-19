/*
 * WHAT serve() REPORTS (openspec: posthog-js-capture). Every function's request is posted to the analytics function as
 * one `$function_request` event. The analytics function starts through the same wrapper, so its own requests are never
 * posted: each would be another request to it, without end.
 *
 *   node --import=./build/workspace-ts.mjs build/serve-reports.test.mts
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const HOST = 'http://functions.test'
const posted: any[] = []
let handle: (req: Request, info?: unknown) => Promise<Response> = async () => new Response()
;(globalThis as any).Deno = {
  env: { get: (k: string) => ({ SUPABASE_URL: HOST, SUPABASE_SERVICE_ROLE_KEY: 'service' } as Record<string, string>)[k] },
  serve: (h: typeof handle) => { handle = h },
}
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  if (!String(url).endsWith('/functions/v1/ingest')) return new Response('', { status: 404 })
  posted.push(JSON.parse(String(init?.body)).batch[0])
  return new Response('{}')
}) as typeof fetch

const { serve } = await import('../supabase/functions/_shared/serve.ts')
const call = async (path: string, handler: () => Response | Promise<Response> = () => new Response('ok')) => {
  posted.length = 0
  serve(handler)
  return handle(new Request(HOST + path, { method: 'POST' }))
}

test('a function\'s request is reported once, with its name', async () => {
  assert.equal(await (await call('/functions/v1/reader-content')).text(), 'ok')
  assert.equal(posted.length, 1)
  assert.equal(posted[0].type, '$function_request')
  assert.equal(posted[0].props.function, 'reader-content')
})

test('a function that fails is still reported', async () => {
  await assert.rejects(call('/reader-content', () => { throw new Error('broken') }))
  assert.equal(posted.length, 1)
  assert.equal(posted[0].props.status, 500)
})

test('the analytics function\'s own requests are never reported, at any of its addresses, answered or failed', async () => {
  for (const path of ['/ingest', '/functions/v1/ingest', '/ingest/batch/', '/functions/v1/ingest/e/']) {
    assert.equal((await call(path)).status, 200)
    assert.equal(posted.length, 0, path)
  }
  await assert.rejects(call('/ingest', () => { throw new Error('broken') }))
  assert.equal(posted.length, 0)
})
