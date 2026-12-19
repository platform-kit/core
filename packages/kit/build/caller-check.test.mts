/*
 * THE CALLER CHECK (openspec: two-factor-auth): no answer is never "signed out", nor "no second step needed". The
 * answers are read by _shared/caller.ts; serve() turns the one it throws into 503. The sign-ins against a real auth
 * service are two-factor-db's.
 *
 *   node --import=./build/workspace-ts.mjs build/caller-check.test.mts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { authAnswer, mustRead, policyReader } from '../supabase/functions/_shared/caller.ts'
import { CallerUnknown } from '../supabase/functions/_shared/serve.ts'

console.error = () => {}
const KIT = fileURLToPath(new URL('..', import.meta.url))
const yes = { data: { user: { id: 'u1' } }, error: null }
const no = (status?: number) => ({ data: { user: null }, error: { message: 'x', status } })
const asked = (...answers: any[]) => { const f = async () => { f.n++; const a = answers[Math.min(f.n, answers.length) - 1]; if (a instanceof Error) throw a; return a }; f.n = 0; return f }

test('a good sign-in is asked once', async () => {
  const ask = asked(yes)
  assert.deepEqual(await authAnswer(ask), yes.data)
  assert.equal(ask.n, 1)
})

test('a refused token is nobody, asked once', async () => {
  for (const s of [400, 401, 403, 404]) { const ask = asked(no(s)); assert.equal(await authAnswer(ask), null); assert.equal(ask.n, 1) }
})

test('no answer is asked once more, and the second answer stands', async () => {
  for (const first of [no(0), no(), no(429), no(500), no(503), new Error('connection refused')]) {
    assert.deepEqual(await authAnswer(asked(first, yes)), yes.data)
    assert.equal(await authAnswer(asked(first, no(403))), null)
  }
})

test('no answer twice is CallerUnknown, never nobody', async () => {
  for (const s of [no(0), no(), no(429), no(500), new Error('connection refused')]) {
    const ask = asked(s)
    await assert.rejects(authAnswer(ask), CallerUnknown)
    assert.equal(ask.n, 2)
  }
})

test('a read the second step depends on: an error is never an empty answer', async () => {
  assert.equal(await mustRead(asked({ data: null, error: null }), 'x'), null)
  await assert.rejects(mustRead(asked({ data: null, error: { message: 'down' } }), 'x'), CallerUnknown)
})

test('a service that never answers does not hold the request', async () => {
  const never = () => new Promise<any>(() => {})
  await assert.rejects(authAnswer(never, 20), CallerUnknown)
  await assert.rejects(mustRead(never, 'x', 20), CallerUnknown)
  const slow = () => new Promise<any>((r) => setTimeout(() => r(yes), 60))
  assert.deepEqual(await authAnswer(slow, Infinity), yes.data, 'no limit: the answer is waited for')
})

test('a policy that could not be read is not remembered as off', async () => {
  let t = 0
  const down = { data: null, error: { message: 'down' } }, row = { data: { key: 'two_factor_policy' }, error: null }
  const ask = asked(down, down, row)
  const on = policyReader(ask, () => t)
  await assert.rejects(on(), CallerUnknown)
  assert.equal(await on(), true, 'the next request reads it again')
  t = 29999; await on(); assert.equal(ask.n, 3, 'an answer is kept half a minute')
  t = 30000; await on(); assert.equal(ask.n, 4)
})

test('every function asks who is calling through the shared check', () => {
  const bad: string[] = []
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name)
      if (d.isDirectory()) walk(p)
      else if (/\.ts$/.test(d.name)) fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (/\.auth\.getUser\(/.test(l) && !/authAnswer\(/.test(l)) bad.push(`${path.relative(KIT, p)}:${i + 1}`) })
    }
  }
  walk(path.join(KIT, 'supabase/functions'))
  for (const m of fs.readdirSync(path.join(KIT, 'modules'))) walk(path.join(KIT, 'modules', m, 'functions'))
  assert.deepEqual(bad, [])
})

/* a sign-out is the one place an answer does not matter: the session goes either way */
test('a kept session is refreshed, and a password tried, through the shared check', () => {
  for (const f of ['matrix', 'atproto']) {
    let fn = ''
    const bad: string[] = []
    for (const l of fs.readFileSync(path.join(KIT, `supabase/functions/_shared/${f}/session.ts`), 'utf8').split('\n')) {
      fn = /^(?:export )?async function (\w+)/.exec(l)?.[1] ?? fn
      if (/\.auth\.(refreshSession|signInWithPassword)\(/.test(l) && !/authAnswer\(/.test(l) && !['logout', 'deleteSession'].includes(fn)) bad.push(`${f}: ${fn}`)
    }
    assert.deepEqual(bad, [])
  }
})
