/*
 * THE BUGS LIST STAYS LIGHT (openspec: core-bug-reporting): it says which reports have a replay and never carries one,
 * holds to the number asked for, and one report's replay is handed over when it is asked for, to those who may see the
 * figures and nobody else.
 *
 *   platformkit test --e2e --run packages/kit/build/bug-reports-db.test.mts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { requireStack } from './test-stack.mjs'

const S: any = requireStack('bug-reports-db')
const client = () => createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } }) as any
const as = async (email: string) => { const c = client(); const { error } = await c.auth.signInWithPassword({ email, password: 'password123' }); if (error) throw error; return c }
const guest = client(), member = await as('member@example.com'), admin = await as('admin@example.com')
const events = [{ type: 4, timestamp: 1 }, { type: 2, timestamp: 2, data: { big: 'x'.repeat(200000) } }]
const mark = 'bug-reports-db ' + Date.now()
const report = async (n: number, payload: object) => { const { data, error } = await guest.rpc('record_bug_report', { p_fingerprint: `${mark} ${n}`, p_source: 'browser', p_message: `${mark} ${n}`, p_payload: payload }); if (error) throw error; return data as number }
const withReplay = await report(1, { siteVersion: '1.2.3', replay: { events } })
const without = await report(2, { siteVersion: '1.2.3' })
const odd = await report(3, { replay: 'not a replay' })
const list = async (limit = 1000) => { const { data, error } = await admin.rpc('admin_bug_reports', { p_days: 1, p_limit: limit }); if (error) throw error; return data as any[] }

test('the list says which reports have a replay and carries none', async () => {
  const rows = await list()
  const of = (id: number) => rows.find((r) => r.id === id)
  assert.equal(of(withReplay).replay, true)
  assert.equal(of(without).replay, false)
  assert.equal(of(odd).replay, false)
  assert.equal(of(withReplay).payload.siteVersion, '1.2.3', 'the rest of the report is there')
  assert.ok(!JSON.stringify(rows).includes('xxxxxxxxxx'))
})

test('a report sent to the function by a guest is on the list, and one with no message is refused', async () => {
  const send = (body: object) => fetch(S.functions + '/bug-report', { method: 'POST', headers: { apikey: S.anon, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const sent = await send({ fingerprint: mark + ' sent', message: mark + ' sent', source: 'browser', route: '/' })
  assert.equal(sent.status, 200, await sent.text())
  assert.ok((await list()).some((r) => r.message === mark + ' sent'))
  assert.equal((await send({ fingerprint: mark })).status, 400)
})

test('the list holds to the number asked for', async () => { assert.equal((await list(2)).length, 2) })

test('one replay is handed over when it is asked for', async () => {
  const { data, error } = await admin.rpc('admin_bug_replay', { p_id: withReplay })
  assert.ifError(error)
  assert.deepEqual(data, events)
  assert.equal((await admin.rpc('admin_bug_replay', { p_id: without })).data, null)
})

test('a guest and a member are handed nothing', async () => {
  assert.ok((await guest.rpc('admin_bug_replay', { p_id: withReplay })).error)
  const m = await member.rpc('admin_bug_replay', { p_id: withReplay })
  assert.ok(m.error || m.data === null)
})
