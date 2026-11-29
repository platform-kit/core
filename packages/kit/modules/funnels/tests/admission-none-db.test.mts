/*
 * AN AUDIENCE OF PEOPLE WHO HAVE NEVER APPLIED — against the database's own audience function.
 *
 * A site sells a program behind an application, and wants one sequence for everybody who has not applied yet and
 * another for everybody who has. Without `admission: none` the first could only be "everybody", so an applicant got
 * both (openspec: funnel-admission-none). What is pinned: no application matches none; applying leaves it; and none
 * narrowed by abandoned-offer looks only at those offers.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/admission-none-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('admission-none-db')
if (!(await moduleOn('funnels'))) { notHere('admission-none-db', 'the funnels module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const service: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nAN AUDIENCE OF PEOPLE WHO HAVE NEVER APPLIED\n')

const { data: me } = await service.from('profiles').select('id').eq('email', 'free@example.com').maybeSingle()
if (!me) { console.log('admission-none-db: the seed\'s free@example.com is missing'); process.exit(1) }
const matches = async (rules: Record<string, unknown>) => {
  const { data, error } = await service.rpc('email_audience_match', { uid: me.id, rules })
  if (error) throw new Error('email_audience_match: ' + error.message)
  return data === true
}
const STAMP = Date.now().toString(36)
const SKU = `probe-program-${STAMP}`, OTHER = `probe-other-${STAMP}`
/* the seed's own applications for this person, set aside and put back, so the test starts from none */
const { data: had } = await service.from('admissions').select('*').eq('user_id', me.id)
const ids: string[] = []

try {
  if (had && had.length) await service.from('admissions').delete().eq('user_id', me.id)
  ok('no application matches none', await matches({ admission: ['none'] }))
  ok('and does not match applied', !(await matches({ admission: ['applied'] })))

  const { data: a, error } = await service.from('admissions').insert({ user_id: me.id, sku: SKU, status: 'applied' }).select('id').single()
  if (error) throw new Error('admission: ' + error.message)
  ids.push(a.id)
  ok('an applicant no longer matches none', !(await matches({ admission: ['none'] })))
  ok('and matches applied', await matches({ admission: ['applied'] }))
  ok('none or applied matches them', await matches({ admission: ['none', 'applied'] }))
  ok('none narrowed to another offer still matches them', await matches({ admission: ['none'], abandoned_offer: [OTHER] }))
  ok('none narrowed to the offer they applied for does not', !(await matches({ admission: ['none'], abandoned_offer: [SKU] })))
} finally {
  if (ids.length) await service.from('admissions').delete().in('id', ids)
  if (had && had.length) await service.from('admissions').insert(had)
}

console.log(`\nadmission-none-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
