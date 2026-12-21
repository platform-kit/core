/*
 * NOTHING IS UNTESTED BY CONSTRUCTION (openspec: test-environment, "Nothing is untested by construction").
 *
 * Three rules, each one a way the suite used to go green over something nobody had run:
 *
 *   1. EVERY FUNCTION IS NAMED BY A TEST. A function under supabase/functions that no test calls is a function
 *      nothing has shown boots — five did not, behind a green suite, for want of an import.
 *   2. A TEST LEAVES EARLY ONLY THROUGH THE HELPER. A stack-backed test that exits before its end must do it by
 *      `skip()` (a failure in the end-to-end run) or after `notHere()` (a declared fact about the site), or for its
 *      own `<NAME>_TEST=0` switch. Any other early `process.exit` is a pass that checked nothing — storefront-api
 *      printed "2 passed (the shapes …)" and left, for as long as its function could not boot.
 *   2c. NO TEST REACHES A STACK THE GUARD HAS NOT VERIFIED (test-guard.mjs): only the end-to-end run's own, never a
 *      dev stack, whatever the environment names.
 *   2b. A TEST THAT REACHES A STACK TAKES IT FROM test-stack.mjs, and never from `supabase status` or a fixed port —
 *      the import is how the end-to-end run finds it, so one without it is never run there.
 *   3. EVERY CLAIM NAMES A TEST THAT RUNS. A specification's "Verified by" that names a test file names one that
 *      exists and is registered to run.
 *
 * The runner adds the fourth, at run time: every function was CALLED during the end-to-end run (build/e2e.mjs).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const KIT = path.resolve(HERE, '..')
const WORKSPACE = path.resolve(KIT, '../..')
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? '\n        ' + String(detail).split('\n').join('\n        ') : '')) } }

const tests = fs.readdirSync(HERE).filter((f) => /\.(test|integration)\.m[jt]s$/.test(f) && f !== 'test-coverage.test.mts')
const source = Object.fromEntries(tests.map((f) => [f, fs.readFileSync(path.join(HERE, f), 'utf8')]))

/* ─── 1. every function is named by a test ─── */
/* every function of the kit, a module folder's included, and every test that could name one: the kit's and each
   module folder's (openspec: modules-as-packages) */
const { kitBackend } = await import('./modules/backend.mjs')
const functions = kitBackend().functions
const MOD_ROOT = path.join(KIT, 'modules')
const moduleSources = Object.fromEntries((fs.existsSync(MOD_ROOT) ? fs.readdirSync(MOD_ROOT) : []).flatMap((m) => { const d = path.join(MOD_ROOT, m, 'tests'); return fs.existsSync(d) ? fs.readdirSync(d).filter((x) => /\.(test|integration)\.m[jt]s$/.test(x)).map((x) => [`modules/${m}/tests/${x}`, fs.readFileSync(path.join(d, x), 'utf8')]) : [] }))
/* over HTTP, or the function's own handler imported and called */
const callsFunctions = /functions\/v1|FUNCTIONS_URL|\bFN\b|\.functions\b|from '[^']*\/functions\/[\w-]+\/handler\.ts'/
const namedBy = (fn: string) => Object.entries({ ...source, ...moduleSources }).filter(([, s]) => callsFunctions.test(s) && new RegExp(`functions/v1/${fn}\\b|['"\`/]${fn}['"\`?/]`).test(s)).map(([f]) => f)
const untested = functions.filter((fn) => !namedBy(fn).length)
ok(`every function is named by a test (${functions.length - untested.length} of ${functions.length})`, !untested.length, untested.join(', '))

/* ─── 2. a stack test leaves early only through the helper ─── */
const STACK = /from '\.\/test-stack\.mjs'|supabaseUrl\(\)|localStack\(\)|supabase status|statusOf\(|stackOf\(|requireStack\(|PLATFORMKIT_TEST_API_URL/
/* an exit with failure hides nothing; only an exit that can come out as a pass is held to the helper */
const allowed = (line: string, before: string) => /_TEST === '0'|notHere\(/.test(line) || /notHere\(/.test(before) || /process\.exit\(\s*[1-9]\d*\s*\)/.test(line)
const early = []
for (const [f, s] of Object.entries(source)) {
  if (!STACK.test(s)) continue
  const lines = s.split('\n')
  const exits = lines.map((l, i): [string, number] => [l, i]).filter(([l]) => /process\.exit\(/.test(l) && !/^\s*(\/\/|\*)/.test(l))
  for (const [l, i] of exits.slice(0, -1)) if (!allowed(l, lines[i - 1] || '')) early.push(`${f}:${i + 1}  ${(l as any).trim().slice(0, 110)}`)
}
ok('no stack test leaves early with a pass except through skip() or notHere()', !early.length, `${early.length} early exit(s):\n` + early.slice(0, 40).join('\n') + (early.length > 40 ? `\n… and ${early.length - 40} more` : ''))

/* and every Deno test is one test.mjs runs (DENO_TESTS) — two ran nowhere before */
{
  const runnerText = fs.readFileSync(path.join(HERE, 'test.mts'), 'utf8')
  const listed = new Set([...(/DENO_TESTS = \[([^\]]*)\]/.exec(runnerText)?.[1] || '').matchAll(/'([^']+)'/g)].map((m) => m[1]))
  const deno = fs.readdirSync(HERE).filter((f) => /\.test\.ts$/.test(f))
  /* or driven by a wrapper test.mjs registers (the live integrations: stripe-testmode.integration.mjs runs its .test.ts) */
  const runs = new Set([...runnerText.matchAll(/\['([\w.-]+\.(?:test|integration)\.m[jt]s)'/g)].map((m) => m[1]))
  const wrapped = (f: string) => fs.readdirSync(HERE).some((w) => /\.(test|integration)\.m[jt]s$/.test(w) && runs.has(w) && fs.readFileSync(path.join(HERE, w), 'utf8').includes(f))
  const unrun = deno.filter((f) => !listed.has(f) && !wrapped(f))
  ok('every Deno test is run by test.mjs', !unrun.length, unrun.join(', '))
}

/* ─── 2b. a test that reaches a stack says so, and names no fixed one ───
   The run finds its tests by their import of build/test-stack.mjs. A test that talks to a database, a function or
   the stack's API without it is never given the run's stack: it ran in `npm test` against whatever answered on the
   dev ports, and passed on nothing when nothing did (print-cloud, for as long as it existed). */
const REACHES = /createClient\(|from 'pg'|new pg\.|functions\/v1\/|supabase status|'status', '-o'|process\.env\.SUPABASE_URL|:5432\d\b/
/* tests that name such things as DATA — an address in an assertion, an env given to a child, a container's own
   database — and reach no stack of the site's; each with why */
const NOT_A_STACK: any = {
  'serve-reports.test.mts': 'a stand-in environment, and a fetch of its own that reaches nothing',
  'assets.test.mts': 'storage addresses as strings to parse',
  'content-refresh.test.mts': 'an env handed to a function it imports',
  'share-cloud.test.mts': 'a container\'s environment',
  'sites-host.test.mts': 'nginx templates and their env',
  'check.test.mts': 'a webhook address in a stand-in Stripe answer',
  'host-config.test.mts': 'rule files and host routes naming the functions\' paths',
  'nginx.test.mts': 'rule files naming the functions\' paths, and a stand-in backend',
  'nginx-dev.test.mts': 'rules naming the functions\' paths, proxied to a stand-in backend',
  'maintenance.test.mts': 'serve() and the deploy\'s file with fetch stood in for: a stand-in storage address, no stack',
  'site-module.test.mts': 'a webhook path in a registration',
  'site-payment-provider.test.mts': 'a webhook path in a registration',
  'cron-registration.test.mts': 'a throwaway Postgres container of its own',
  'schema.test.mts': 'a throwaway database of its own, run by the end-to-end run (E2E_ALSO)',
  'db-types.test.mts': 'a throwaway database of its own, run by the end-to-end run (E2E_ALSO)',
  'modules-off-db.test.mts': 'a throwaway database of its own, run by the end-to-end run (E2E_ALSO)',
  'rehearse.test.mts': 'a stand-in backend of its own, behind the rehearsal\'s slow connection',
  'share-images.test.mts': 'a stand-in site and a backend that never answers, both its own',
  'claude-hooks.test.mts': 'the assistant hooks fed commands as text: the addresses in it are what a hook must refuse, and none is reached',
  'e2e-runner.test.mts': 'runs the runner itself, which builds the stacks (CI\'s e2e job)',
}
/* the mark test.mjs finds stack tests by (STACK_SOURCE): the helper, or the storage helpers that read the run's SUPABASE_URL */
const marked = (s: string) => /from '\.\/test-stack\.mjs'|supabaseUrl\(\)|localStack\(\)/.test(s)
const unmarked = Object.entries(source).filter(([f, s]) => REACHES.test(s) && !marked(s) && !NOT_A_STACK[f]).map(([f]) => f)
ok('every test that reaches a stack takes it from test-stack.mjs', !unmarked.length, unmarked.join(', '))
const staleNot = Object.keys(NOT_A_STACK).filter((f) => !source[f] || marked(source[f]))
ok('no test is excused as reaching no stack when it is gone or takes one', !staleNot.length, staleNot.join(', '))
/* a fallback to the dev ports (the stack's 543xx, the app's 5173) is a test that runs against whatever is there when the run's stack is not given */
const FIXED = /(\|\||\?\?)\s*['"`][^'"`]*(127\.0\.0\.1|localhost):(5\d{4}|5173)\b|supabase status|'status', '-o'/
const fixed = Object.entries(source).filter(([f, s]) => marked(s)).flatMap(([f, s]) => s.split('\n').map((l, i): [string, number] => [l, i]).filter(([l]) => FIXED.test(l) && !/^\s*(\/\/|\*)/.test(l)).map(([l, i]) => `${f}:${i + 1}  ${(l as any).trim().slice(0, 110)}`))
ok('no stack test reads `supabase status` or falls back to a fixed port', !fixed.length, fixed.join('\n'))

/* every browser launch honours PLAYWRIGHT_CHROMIUM_PATH (or goes through browser.mjs, which does): a machine where
   Playwright's own build is not installed names its own, and a launch that ignores it fails there — six did */
{
  const launches = fs.readdirSync(HERE).filter((f) => /\.m?[jt]s$/.test(f) && !/\.d\.m?ts$/.test(f) && !/^browser\.m[jt]s$/.test(f)).flatMap((f) => fs.readFileSync(path.join(HERE, f), 'utf8').split('\n').map((l, i): [string, string, number] => [f, l, i]).filter(([, l]) => /chromium\.launch\(/.test(l) && !/PLAYWRIGHT_CHROMIUM_PATH|executablePath: exe\b|\{ executablePath \}/.test(l)).map(([f, l, i]) => `${f}:${i + 1}  ${(l as any).trim().slice(0, 100)}`))
  ok('every browser launch honours PLAYWRIGHT_CHROMIUM_PATH', !launches.length, launches.join('\n'))
}

/* ─── 2c. no test reaches a stack the guard has not verified ───
   stackOf() and the storage helpers refuse anything but the end-to-end run's own stack (test-guard.mjs). The one
   unverified reader, runStackFrom, is the helper's own test's, to check the shape: any other test using it would
   be holding an address nothing has checked. */
const unverified = Object.entries(source).filter(([f, s]) => f !== 'test-stack.test.mts' && /runStackFrom\(/.test(s)).map(([f]) => f)
ok('no test but the helper\'s own reads the run\'s stack unverified', !unverified.length, unverified.join(', '))

/* ─── 3. every claim names a test that runs ─── */
const runner = fs.readFileSync(path.join(HERE, 'test.mts'), 'utf8')
/* a module folder's tests are found by the runner itself (modules/<key>/tests/), so each is registered by being there */
const MODULES_ROOT = path.join(HERE, '..', 'modules')
const moduleTestFiles = fs.existsSync(MODULES_ROOT) ? fs.readdirSync(MODULES_ROOT).flatMap((m) => { const d = path.join(MODULES_ROOT, m, 'tests'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.test\.m[jt]s$/.test(f)).map((f) => path.join(d, f)) : [] }) : []
const testExists = (name: string) => fs.existsSync(path.join(HERE, name)) || moduleTestFiles.some((f) => path.basename(f) === name)
const registered = new Set([...runner.matchAll(/\['([\w.-]+\.(?:test|integration)\.m[jt]s)'/g)].map((m) => m[1]).concat(['cloud-lane.test.mts', 'static-site.test.mts', 'e2e-runner.test.mts'], moduleTestFiles.map((f) => path.basename(f))))
const specFiles: any = []
const walk = (d: any) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory() && e.name !== 'archive') walk(p); else if (e.name === 'spec.md') specFiles.push(p) } }
walk(path.join(WORKSPACE, 'openspec'))
const claims: any = []
/* KNOWN GAPS: a claim the code does not back and no test can — said here, each with why and what decides it, and
   printed on every run so it is never forgotten. Nothing goes here to make the check pass; it goes here because
   the remedy is a decision rather than a test. */
const KNOWN_GAPS: any = {
}
/* a change still being done is a plan — the tests it names are still to be written, and are listed as owed; once every
   one of its tasks is ticked it says it is done, and its claims count like the specs' */
const finished = (f: string) => { const m = /openspec\/changes\/([^/]+)\//.exec(f.split(path.sep).join('/')); if (!m) return true; const t = path.join(WORKSPACE, 'openspec', 'changes', m[1], 'tasks.md'); if (!fs.existsSync(t)) return false; const s = fs.readFileSync(t, 'utf8'); return /^\s*- \[x\]/m.test(s) && !/^\s*- \[ \]/m.test(s) }
const owed: string[] = []
for (const f of specFiles.filter((x: string) => !finished(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/^Verified by:([^\n]*)$/gm)) for (const t of m[1].matchAll(/`(?:node )?(?:packages\/kit\/)?(?:build\/|modules\/[\w-]+\/tests\/)?([\w.-]+\.(?:test|integration)\.m[jt]s)`/g)) if (!testExists(t[1])) owed.push(`${path.relative(WORKSPACE, f)}: ${t[1]}`)
for (const o of [...new Set(owed)]) console.log('  · owed by a change still being done: ' + o)
for (const f of specFiles.filter(finished)) {
  const text = fs.readFileSync(f, 'utf8')
  for (const m of text.matchAll(/^Verified by:([^\n]*)$/gm)) for (const t of m[1].matchAll(/`(?:node )?(?:packages\/kit\/)?(?:build\/|modules\/[\w-]+\/tests\/)?([\w.-]+\.(?:test|integration)\.m[jt]s)`/g)) {
    const name = t[1]
    if (!testExists(name)) claims.push(`${path.relative(WORKSPACE, f)}: ${name} does not exist`)
    else if (!registered.has(name)) claims.push(`${path.relative(WORKSPACE, f)}: ${name} is not registered to run (test.mjs)`)
  }
}
const gaps = [...new Set<string>(claims)].filter((c) => KNOWN_GAPS[c])
for (const g of gaps) console.log('  ⚠ known gap: ' + g + ' — ' + KNOWN_GAPS[g])
const open = [...new Set<string>(claims)].filter((c) => !KNOWN_GAPS[c])
ok('every "Verified by" names a test that exists and is registered to run', !open.length, open.join('\n'))
ok('no known gap is listed that has since been closed', Object.keys(KNOWN_GAPS).every((k) => claims.includes(k)), Object.keys(KNOWN_GAPS).filter((k) => !claims.includes(k)).join('\n'))

console.log(fail ? `test-coverage: ${fail} failed, ${pass} passed` : `test-coverage: all ${pass} checks passed`)
process.exit(fail ? 1 : 0)
