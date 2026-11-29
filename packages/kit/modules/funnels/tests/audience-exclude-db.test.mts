/*
 * AN AUDIENCE CAN LEAVE PEOPLE OUT — against the database's own audience function (openspec: funnel-audience-exclude).
 *
 * The people who run a site take its quiz and buy to test it, and would get its sales sequences like anyone. `exclude`
 * is the same rules read the other way: whoever matches every one of them is left out. Pinned on the seed's admin and
 * a member: an audience of everyone excluding the admin role holds the member and not the admin; an exclude of two
 * rules leaves out only someone matching both; and an empty exclude leaves out no one.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/audience-exclude-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('audience-exclude-db')
if (!(await moduleOn('funnels'))) { notHere('audience-exclude-db', 'the funnels module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(detail) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nAN AUDIENCE CAN LEAVE PEOPLE OUT\n')

const idOf = async (email: string) => (await db.from('profiles').select('id').eq('email', email).maybeSingle()).data?.id as string
const admin = await idOf('admin@example.com'), member = await idOf('member@example.com')
if (!admin || !member) { console.log('audience-exclude-db: the seed\'s admin@ or member@ is missing'); process.exit(1) }
const match = async (uid: string, rules: Record<string, unknown>) => {
  const { data, error } = await db.rpc('email_audience_match', { uid, rules })
  if (error) throw new Error('email_audience_match: ' + error.message)
  return data === true
}

const everyone = {}
ok('with no exclude, both are in', (await match(admin, everyone)) && (await match(member, everyone)))
const noStaff = { exclude: { role: ['admin'] } }
ok('excluding the admin role leaves the admin out', !(await match(admin, noStaff)))
ok('and keeps the member in', await match(member, noStaff))
const both = { exclude: { role: ['admin'], subscription: ['tier-9'] } }
ok('an exclude of two rules leaves out only someone matching both', await match(admin, both))
ok('an empty exclude leaves out no one', await match(admin, { exclude: {} }))
const { data: counted } = await db.rpc('email_audience', { rules: noStaff })
ok('the audience list leaves the admin out too', Array.isArray(counted) && !counted.some((p: any) => p.user_id === admin) && counted.some((p: any) => p.user_id === member))

console.log(`\naudience-exclude-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
