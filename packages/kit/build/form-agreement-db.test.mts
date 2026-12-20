/*
 * AN AGREEMENT IS RECORDED WITH WHAT WAS AGREED — against the served `form` function (openspec: form-agreement-field).
 *
 * A probe form with an agreement field is written where the function reads the forms (its own row of public.content where
 * the site's content is rows, the `forms` row of public.compiled where it is files), and a guest answers it. Pinned: an answer that is not agreed is
 * refused; an agreed one is stored as agreed, with the text the form holds — not anything the browser sent — its
 * SHA-256 fingerprint and the time. The row the stack had is put back, and the probe's response removed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/build/form-agreement-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { createHash, randomUUID } from 'node:crypto'
import { requireStack } from './test-stack.mjs'
import { parseForm, fieldContract } from '../src/lib/forms/parse.js'
import type { Database } from '../supabase/functions/_shared/database.types.js'

const S: any = requireStack('form-agreement-db')
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nAN AGREEMENT IS RECORDED WITH WHAT WAS AGREED\n')

const SLUG = `probe-agreement-${Date.now().toString(36)}`
const TEXT = '## The agreement\n\nWe work together for three months.'
const SOURCE = `#! page = form-slides\n\n::: [#terms]\n${TEXT}\n:::\n\nterms* = AgreementInput(| question = The agreement | text = terms | agree = I agree)\n`, ROW = `content/forms/${SLUG}.md`
const model = parseForm(SOURCE)
if (model.errors.length) { console.log('form-agreement-db: the probe form does not parse —', model.errors); process.exit(1) }
const { data: before } = await db.from('compiled').select('data').eq('path', 'forms').maybeSingle()
const forms = { ...(before?.data ?? {}), [SLUG]: { title: 'Probe', fields: fieldContract(model), kit: model.kit, settings: { page: model.settings.page }, api: {} } }
const anon = randomUUID()
const post = async (value: string) => {
  const fd = new FormData(); fd.set('_form', SLUG); fd.set('_slide', '0'); fd.set('_end', 'true'); fd.set('terms', value)
  const r = await fetch(`${S.functions}/form`, { method: 'POST', headers: { 'x-form-anon': anon, apikey: S.anon }, body: fd, signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: await r.json().catch(() => null) }
}

try {
  const { error } = await db.from('compiled').upsert({ path: 'forms', data: forms }, { onConflict: 'path' })
  if (error) throw new Error('compiled: ' + error.message)
  const { error: unwritten } = await db.from('content').insert({ path: ROW, text: SOURCE, pending: false, published_at: new Date().toISOString() })
  if (unwritten) throw new Error('content: ' + unwritten.message)
  /* the function re-reads its forms within a few seconds: asked again until it has this one */
  let no = await post('false')
  for (let i = 0; i < 12 && no.body?.code === 'form'; i++) { await new Promise((r) => setTimeout(r, 1000)); no = await post('false') }
  ok('an answer that is not agreed is refused', no.status === 400 && no.body?.code === 'agreement', no)
  const yes = await post('true')
  ok('an agreed answer is taken', yes.status === 200 && yes.body?.response_id, yes)
  const { data: a } = await db.from('form_answers').select('value').eq('response_id', yes.body?.response_id).eq('field', 'terms').maybeSingle()
  const v = a?.value || {}
  ok('it is stored as agreed', v.agreed === true, v)
  ok('with the text the form holds', v.text === TEXT, v.text)
  ok('its SHA-256 fingerprint', v.version === 'sha256:' + createHash('sha256').update(TEXT).digest('hex'), v.version)
  ok('and the time', !Number.isNaN(Date.parse(v.agreed_at)), v.agreed_at)
} finally {
  await db.from('form_responses').delete().eq('form', SLUG)
  await db.from('content').delete().eq('path', ROW)
  if (before) await db.from('compiled').upsert({ path: 'forms', data: before.data }, { onConflict: 'path' })
  else await db.from('compiled').delete().eq('path', 'forms')
}

console.log(`\nform-agreement-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
