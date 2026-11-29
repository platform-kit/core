/*
 * AN AUDIENCE FOLLOWS ONE KIND OF SESSION — against the database's own audience function.
 *
 * `since-session` said "had a coaching session" and nothing about which: a sequence written for the end of a free
 * intro call reached whoever had last sat a paid session or a members' group call. `session-type` narrows it to the
 * named types (openspec: funnel-session-types). And a finished call used to fall OUT of the rule the moment it was
 * marked ended, since only accepted bookings counted — so "two hours after the call" matched nobody whose call was
 * recorded as over. What is pinned here is both: only the named type counts, and a call that ended still counts,
 * from its end, unless it was missed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/session-type-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('session-type-db')
if (!(await moduleOn('funnels')) || !(await moduleOn('sessions'))) { notHere('session-type-db', 'the funnels or the sessions module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const service: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nAN AUDIENCE FOLLOWS ONE KIND OF SESSION\n')

const { data: me } = await service.from('profiles').select('id, email').eq('email', 'free@example.com').maybeSingle()
if (!me) { console.log('session-type-db: the seed\'s free@example.com is missing'); process.exit(1) }
const STAMP = Date.now().toString(36)
const INTRO = `probe-intro-${STAMP}`, PAID = `probe-paid-${STAMP}`
const H = 36e5
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * H).toISOString()
const uids: string[] = []
const book = async (fields: Record<string, unknown>) => {
  const uid = `probe-${STAMP}-${uids.length}`
  uids.push(uid)
  const { error } = await service.from('bookings').insert({ uid, user_id: me.id, email: me.email, provider: 'native', status: 'accepted', ...fields })
  if (error) throw new Error('booking: ' + error.message)
  return uid
}
const matches = async (rules: Record<string, unknown>) => {
  const { data, error } = await service.rpc('email_audience_match', { uid: me.id, rules })
  if (error) throw new Error('email_audience_match: ' + error.message)
  return data === true
}
const twoHoursAfter = (types: string[]) => ({ since_session: { min: 2 / 24 }, session_type: types })

try {
  /* a paid session, over three hours ago: it counts for its own type and for no other */
  await book({ type: PAID, event: PAID, start_at: at(4.5), end_at: at(3) })
  ok('a session of another type does not count', !(await matches(twoHoursAfter([INTRO]))))
  ok('a session of the named type does', await matches(twoHoursAfter([PAID])))
  ok('session-type alone is "has had one of these"', await matches({ session_type: [PAID] }) && !(await matches({ session_type: [INTRO] })))

  /* the intro call, marked ended — what cal.com's MEETING_ENDED and the site's own room both write */
  const intro = await book({ type: INTRO, event: INTRO, status: 'ended', start_at: at(3.5), end_at: at(3) })
  ok('a call marked ended still counts', await matches(twoHoursAfter([INTRO])))
  ok('measured from its end: three hours ago is not within one hour', !(await matches({ since_session: { max: 1 / 24 }, session_type: [INTRO] })))
  await service.from('bookings').update({ end_at: at(1) }).eq('uid', intro)
  ok('and an end one hour ago is not two hours ago, though it started earlier', !(await matches(twoHoursAfter([INTRO]))))
  await service.from('bookings').update({ end_at: at(3) }).eq('uid', intro)

  /* missed: a no-show never counts */
  await service.from('bookings').update({ no_show: true }).eq('uid', intro)
  ok('a missed call does not count', !(await matches(twoHoursAfter([INTRO]))))
  ok('and with none, a missed call is "never had one"', await matches({ since_session: { none: true }, session_type: [INTRO] }))

  /* a row mirrored before bookings carried a type: its event names it */
  await book({ type: null, event: INTRO, status: 'ended', start_at: at(3.5), end_at: at(3) })
  ok('a booking with only its event counts for that type', await matches(twoHoursAfter([INTRO])))

  /* a session not yet over does not count */
  await service.from('bookings').delete().in('uid', uids)
  await book({ type: INTRO, event: INTRO, start_at: at(0.1), end_at: new Date(Date.now() + H).toISOString() })
  ok('a call still going does not count yet', !(await matches({ session_type: [INTRO] })))

  /* without session-type the rule is what it was: any session */
  await book({ type: PAID, event: PAID, start_at: at(4.5), end_at: at(3) })
  ok('since-session alone still counts any type', await matches({ since_session: { min: 2 / 24 } }))
} finally {
  await service.from('bookings').delete().in('uid', uids)
}

console.log(`\nsession-type-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
