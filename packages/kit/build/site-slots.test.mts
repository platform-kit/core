/* THE PLACES A SITE FILLS (openspec: scored-quizzes-belong-to-sites): what a site adds of its own beside the kit's,
   each read from its config or its schema and refused where it is malformed. Run from a site's root. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { fieldsOf, audienceOf, recordOf } from './site.mjs'
import { siteHooks } from './modules/backend.mjs'
import { registry } from './models/index.mjs'

const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown) => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg) } }
const throws = (f: () => unknown) => { try { f(); return false } catch { return true } }
const rejects = async (f: () => Promise<unknown>) => { try { await f(); return false } catch { return true } }

/* fields of the site's own on a kit collection */
ok('fields: a list of frontmatter names per collection', JSON.stringify(fieldsOf({ fields: { companions: ['mood', 'level-two'] } })) === '{"companions":["mood","level-two"]}')
ok('fields: none when the config says none', JSON.stringify(fieldsOf({})) === '{}')
ok('fields: a name that is not one is refused', throws(() => fieldsOf({ fields: { companions: ['a b'] } })))
ok('fields: a value that is not a list is refused', throws(() => fieldsOf({ fields: { companions: 'mood' } })))

/* audience rules of the site's own */
ok('audience: the rules and their module', JSON.stringify(audienceOf({ funnels: { audience: { rules: ['plan-tier'], module: './a.js' } } })) === '{"rules":["plan-tier"],"module":"./a.js"}')
ok('audience: none by default', JSON.stringify(audienceOf({})) === '{"rules":[],"module":null}')
ok('audience: a key that is not lowercase words joined by dashes is refused', throws(() => audienceOf({ funnels: { audience: { rules: ['Plan Tier'], module: './a.js' } } })))
ok('audience: rules with no module to describe them are refused', throws(() => audienceOf({ funnels: { audience: { rules: ['plan-tier'] } } })))

/* recording a whole run */
ok('recording: off unless set', recordOf({}) === null)
ok('recording: the kinds a reader may choose', JSON.stringify(recordOf({ recording: { runs: { kinds: ['voice'] } } })?.kinds) === '["voice"]')
ok('recording: a kind that is not voice or video is refused', throws(() => recordOf({ recording: { runs: { kinds: ['audio'] } } })))

/* the functions a site may declare again: only those marked */
const sql = '-- site hook\nCREATE OR REPLACE FUNCTION "public"."site_a"() RETURNS int AS $$ select 1 $$;\nCREATE OR REPLACE FUNCTION "public"."kit_b"() RETURNS int AS $$ select 1 $$;\n'
ok('site hooks: a marked function is one, an unmarked one is not', [...siteHooks(sql)].join() === 'site_a')
const kitSql = ['modules/funnels/schema/60-emails.sql', 'supabase/schemas/30-analytics.sql'].map((f) => fs.readFileSync(path.join(KIT, f), 'utf8')).join('\n')
ok('site hooks: the kit marks site_last_active, site_audience_rule and site_series', [...siteHooks(kitSql)].sort().join() === 'site_audience_rule,site_last_active,site_series')

/* a model of the site's that extends one of the kit's */
const check = () => null
const models = await registry(process.cwd(), { siteModels: [{ extends: 'companions', fields: { mood: z.string().optional() }, checks: [check] }] })
const companions = models.find((m: any) => m.key === 'companions')
ok('extends: the field joins the model', !!companions && 'mood' in companions.fields.shape)
ok('extends: the check runs after the model\'s own', !!companions && companions.checks[companions.checks.length - 1] === check)
ok('extends: no new model is made', models.filter((m: any) => m.key === 'companions').length === 1)
ok('extends: a model that does not exist is refused', await rejects(() => registry(process.cwd(), { siteModels: [{ extends: 'nothing-here', fields: {} }] })))
ok('extends: a field the model already has is refused', await rejects(() => registry(process.cwd(), { siteModels: [{ extends: 'companions', fields: { book: z.string() } }] })))

/* the /app shell, loaded when drawn and never while #site/app is read */
globalThis.__veliteStarted = true
const { shellSource } = await import('../vite/index.mjs')
const src = shellSource('./src/Shell.vue')
ok('app.shell: loaded through defineAsyncComponent', /defineAsyncComponent\(\(\) => import\("\.\/src\/Shell\.vue"\)\)/.test(src))
ok('app.shell: never imported statically', !/^import \w+ from "\.\/src\/Shell\.vue"/m.test(src))
ok('app.shell: none without one', shellSource(null) === 'export const shell = null\n')

console.log(`site slots: ${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
