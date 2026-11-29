/*
 * A FUNNEL THAT FOLLOWS ONE KIND OF SESSION, PUBLISHED IN CLOUD MODE — content in rows, nothing that rebuilds.
 *
 * In cloud mode a funnel never reaches a file: it is a row of `content`, a publish compiles it over the rows store
 * into `public.compiled`, and `funnels-run` reads that row over the file it shipped with. So `session-type`
 * (openspec: funnel-session-types) has to survive that path: the build's check that the type exists must read the
 * session from rows, and the compiled audience must carry the type — a compile that dropped it would send a
 * follow-up meant for one kind of session to whoever had any session at all.
 *
 * And a funnel the compile refuses must be refused AT THE PUBLISH: over rows the publish-time compile can only log,
 * by which time the record is live, so the funnels model checks the record first and the publish never happens.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/session-type-cloud.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('session-type-cloud')
if (!(await moduleOn('funnels')) || !(await moduleOn('sessions'))) { notHere('session-type-cloud', 'the funnels or the sessions module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nA SESSION-TYPE FUNNEL, PUBLISHED IN CLOUD MODE\n')

const SITE = process.cwd()
const { rowsStore } = await import('../../../build/store/rows.mjs')
const { collectionOf } = await import('../../../build/store/index.mjs')
const { registry, byKey, publish } = await import('../../../build/models/index.mjs')
const { loadSite } = await import('../../../build/site.mjs')
const store = rowsStore({ client: db })
const models = await registry(SITE, { site: await loadSite(SITE) })
const funnelsModel = byKey(models, 'funnels')
if (!funnelsModel) { console.log('session-type-cloud: no funnels model on this site'); process.exit(1) }

const STAMP = Date.now().toString(36)
const TYPE = `probe-intro-${STAMP}`, FUNNEL = `probe-after-${STAMP}`
const SESSION_FILE = `content/sessions/${TYPE}.md`, FUNNEL_FILE = `content/funnels/${FUNNEL}.md`
const uuid = () => crypto.randomUUID()
const funnelText = (type: string) => `---
title: Probe after the call
design: campaign
cooldown: 2d
audience:
  since-session: 1h+
  session-type: [${type}]
  subscription: [none]
---

# A probe
id: ${uuid()}
after: 0d
subject: A probe

A probe.
`

const { data: before } = await db.from('compiled').select('data').eq('path', 'funnels').maybeSingle()
const compiledFunnel = async () => ((await db.from('compiled').select('data').eq('path', 'funnels').maybeSingle()).data?.data?.funnels || {})[FUNNEL]
const errors: string[] = []
const realError = console.error
console.error = (...a: any[]) => { errors.push(a.join(' ')); realError(...a) }

try {
  /* the session type, live as a row: what a cloud admin publishes from Booking types */
  await store.write(SESSION_FILE, `---\ntitle: Probe intro\nduration: 20\nrequires: anyone\n---\nA probe.\n`, { ...collectionOf(SESSION_FILE), data: { title: 'Probe intro' }, live: true })

  /* the funnel saved as a draft, then published the way the admin's Publish does */
  await store.write(FUNNEL_FILE, funnelText(TYPE), { ...collectionOf(FUNNEL_FILE), data: { title: 'Probe after the call' } })
  ok('the draft is not compiled before it is published', !(await compiledFunnel()))
  await publish(funnelsModel, FUNNEL, SITE, { store })
  const f = await compiledFunnel()
  ok('the publish compiled the funnel into public.compiled', !!f, 'no row for it')
  ok('its audience carries the session type', JSON.stringify(f?.rules?.session_type) === JSON.stringify([TYPE]), f?.rules)
  ok('and the span beside it', f?.rules?.since_session?.min > 0, f?.rules)
  ok('a type that is a row is accepted', !errors.some((e) => e.includes(TYPE)), errors.join(' | '))

  /* a misspelt type: the publish is refused, and what is live stays as it was */
  const liveBefore = await store.readLive(FUNNEL_FILE)
  await store.write(FUNNEL_FILE, funnelText(TYPE + '-typo'), { ...collectionOf(FUNNEL_FILE), data: { title: 'Probe after the call' } })
  let refused: any = null
  try { await publish(funnelsModel, FUNNEL, SITE, { store }) } catch (e: any) { refused = e }
  const said = JSON.stringify(refused?.extra ?? refused?.message ?? '')
  ok('a funnel naming a type with no session is refused at the publish', refused?.code === 422, refused ? `${refused.code} ${said}` : 'it was published')
  ok('and says which type', said.includes(`${TYPE}-typo`), said)
  ok('the live funnel is the one published before', (await store.readLive(FUNNEL_FILE)) === liveBefore)
  ok('and the compiled funnel still names the real type', JSON.stringify((await compiledFunnel())?.rules?.session_type) === JSON.stringify([TYPE]))

  /* the same check holds a save, whatever the store: the model's write refuses before anything is written */
  const { write } = await import('../../../build/models/index.mjs')
  const { parseFunnel } = await import('../build/funnel-io.mjs')
  const bad = parseFunnel(funnelText(TYPE + '-typo'))
  let saveRefused: any = null
  try { await write(funnelsModel, FUNNEL, { data: bad.data, content: '', parsed: { steps: bad.steps } }, SITE, { store, check: false }) } catch (e: any) { saveRefused = e }
  ok('a save naming a type with no session is refused', saveRefused?.code === 422 && JSON.stringify(saveRefused.extra ?? '').includes(`${TYPE}-typo`), saveRefused ? `${saveRefused.code} ${JSON.stringify(saveRefused.extra ?? saveRefused.message)}` : 'it was saved')
} finally {
  console.error = realError
  process.exitCode = 0   /* the compile sets it on the typo it was asked to catch; the result is this test's */
  await db.from('content_drafts').delete().in('path', [SESSION_FILE, FUNNEL_FILE]).then(() => {}, () => {})
  await db.from('content').delete().in('path', [SESSION_FILE, FUNNEL_FILE])
  if (before) await db.from('compiled').upsert({ path: 'funnels', data: before.data }, { onConflict: 'path' })
  else await db.from('compiled').delete().eq('path', 'funnels')
}

console.log(`\nsession-type-cloud: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
