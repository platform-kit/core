/*
 * A DEPLOY, REHEARSED ON THIS MACHINE (openspec: test-environment). A host does things no workspace does: it installs
 * the site on its own, compiles the kit's TypeScript and runs the JavaScript from node_modules, and knows only the settings
 * somebody gave it. A fault in any of those passes every test and shows first on the host. This does the same here:
 *
 *   platformkit rehearse [--keep] [--slow]
 *
 * --slow: the functions' data and the build reach the backend over a connection that is failing: every read of the rows
 * takes SLOW_READ, and a call to a function is never answered. A build has to finish all the same.
 *
 * inside the end-to-end run's container, against a stack the run built for the site (build/e2e.mjs, which runs this file
 * in place of the suite):
 *
 *   1. a copy of the site outside the workspace: its own files, no settings file, nothing built;
 *   2. its packages installed from the registry, and the kit installed from source by the kit's own command, run from a copy
 *      under node_modules as `npx` runs it — so nothing of the workspace can stand in for what a host would lack;
 *   3. the deploy's settings check, told only which settings a host is told to have (known(), below);
 *   4. the functions assembled, their data made, and each one's upload measured against what the server takes;
 *   5. the whole build, its content read from the stack's rows where the site keeps it there;
 *   6. the steps after the build, against the stack.
 *
 * The first failure stops it, named. It is a command of its own and not an option of `deploy`: an option mistyped, or
 * given to a kit that does not know it, would deploy.
 *
 * What only a host shows: the hosted project's auth settings (the step runs dry: it speaks to the host's own API), offers
 * sent to a payment provider (no key is given), the schema planned against a database with a history, and the host itself.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMain } from './is-main.mjs'

type Env = Record<string, string | undefined>

/* ---- the pieces, each checked by rehearse.test.mts ---- */

/* what a build, a cache or a machine leaves in a site, and the settings files: none of it reaches a host */
const LEFT = /(^|\/)(node_modules|dist|\.velite|\.platformkit|\.vite|\.content-collections|\.git)(\/|$)/
export function isSiteFile(rel: string) {
  if (LEFT.test(rel)) return false
  if (/(^|\/)\.env(\..+)?$/.test(rel) && !rel.endsWith('.env.example')) return false
  /* supabase/ is assembled from the kit and the site; only its config is the site's own */
  return !(rel.startsWith('supabase/') && rel !== 'supabase/config.toml')
}

/* the names a settings example lists, the commented ones left out: those it says a site may do without */
export const namesIn = (example: string) => [...example.matchAll(/^\s*([A-Z_][A-Z0-9_]*)\s*=/gm)].map((m) => m[1])

/* what a process gets: a path, a home, and the rehearsal's own settings. Nothing is passed through, so a setting this
   machine happens to have never hides one a host would be missing */
export function hostEnv(from: Env, settings: Env): Record<string, string> {
  const env: Env = { PATH: from.PATH, HOME: from.HOME, CI: '1', PLAYWRIGHT_BROWSERS_PATH: from.PLAYWRIGHT_BROWSERS_PATH, PLAYWRIGHT_CHROMIUM_PATH: from.PLAYWRIGHT_CHROMIUM_PATH, ...settings }
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => !!e[1]))
}

/* the settings a build step asks for that no host was told to set: not in the site's example, not asked for by the
   deploy's own rules, not declared by a module. `asked` is the last two: what the check finds missing with nothing set and no
   step counted, and every module's own list */
export function unknownSettings(steps: { title: string; env: string[] }[], example: string[], asked: string[]) {
  const known = new Set([...example, ...asked])
  return steps.flatMap((s) => s.env.filter((k) => !known.has(k)).map((k) => `${k} — ${s.title} asks for it, and neither the deploy's own settings nor the site's .env.example names it`))
}

/* the backend as a bad connection leaves it: a proxy before it, in a process of its own (the stages below hold this one).
   Answers the proxy's address and how to end it */
export const SLOW_READ = 3000
export async function slowBackend(api: string, delay = SLOW_READ): Promise<{ url: string, stop: () => void }> {
  const code = `
    import http from 'node:http'
    const to = new URL(${JSON.stringify(api)})
    http.createServer((q, s) => {
      if (q.url.startsWith('/functions/v1/')) { q.resume(); return }   /* taken, and never answered */
      setTimeout(() => {
        const r = http.request({ host: to.hostname, port: to.port || 80, method: q.method, path: q.url, headers: { ...q.headers, host: to.host } }, (a) => { s.writeHead(a.statusCode, a.headers); a.pipe(s) })
        r.on('error', () => s.destroy()); q.pipe(r)
      }, q.url.startsWith('/rest/v1/') ? ${delay} : 0)
    }).listen(0, '127.0.0.1', function () { console.log(this.address().port) })`
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] })
  const port = await new Promise<string>((ok, no) => { p.stdout.once('data', (d) => ok(String(d).trim())); p.once('exit', () => no(new Error('the slow backend did not start'))) })
  return { url: 'http://127.0.0.1:' + port, stop: () => { p.kill() } }
}

/* ---- the run ---- */
/* on the output and not the error stream: the end-to-end run prints the one, and keeps the other in its log */
const die = (m: string): never => { console.log(`\n✖ rehearsal: ${m}\n`); process.exit(1) }

/* from the command line: the end-to-end run with this file in place of the suite, for the site it was asked in */
async function launch(args: string[]) {
  const { sites, workspaceRoot } = await import('./sites.mjs')
  const root = workspaceRoot(process.cwd())
  const here = fs.realpathSync(process.cwd())
  const site = sites(root).find((s: any) => s.fetched !== false && fs.realpathSync(s.directory) === here)
  if (!site) die(`${here} is not a site of this workspace (platformkit sites lists them)`)
  const e2e = fileURLToPath(import.meta.url).replace(/rehearse(\.m[jt]s)$/, 'e2e$1')
  /* the container is told only which script to run, so --slow is a script of its own */
  const script = args.includes('--slow') ? fileURLToPath(import.meta.url).replace(/rehearse(\.m[jt]s)$/, 'rehearse-slow$1') : fileURLToPath(import.meta.url)
  const r = spawnSync(process.execPath, [e2e, '--only', (site as any).name, '--run', script, ...args.filter((a) => a === '--keep')], { stdio: 'inherit', env: process.env })
  process.exit(r.status ?? 1)
}

export async function rehearse({ slow = false } = {}) {
  const given = process.env
  const { notTheTestStack } = await import('./test-guard.mjs')
  const api = String(given.PLATFORMKIT_TEST_API_URL || ''), db = String(given.PLATFORMKIT_TEST_DB_URL || '')
  for (const [url, what] of [[api, 'stack'], [db, 'database']]) { const why = notTheTestStack(url, { what }); if (why) die(why) }

  const { sites: _s, workspaceRoot } = await import('./sites.mjs')
  const workspace = workspaceRoot(process.cwd()), source = process.cwd()
  /* outside the workspace, so a package the site does not declare is missing here as it would be on a host */
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'platformkit-rehearsal-'))
  const site = path.join(base, 'site'), core = path.join(base, 'npx', 'node_modules', 'platformkit-core')
  const at = Date.now()
  const stage = (m: string) => console.log(`\n▸ ${m} (${Math.round((Date.now() - at) / 1000)}s in)`)
  let settings: Env = {}
  const run = (what: string, cmd: string, args: string[], opts: { env?: Env; quiet?: boolean } = {}) => {
    const r = spawnSync(cmd, args, { cwd: site, env: hostEnv(given, { ...settings, ...opts.env }), encoding: 'utf8', stdio: opts.quiet ? 'pipe' : 'inherit', maxBuffer: 1 << 28 })
    if (r.status !== 0) die(`${what} failed${r.status === null ? '' : ` (exit ${r.status})`}${opts.quiet ? ':\n' + `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').slice(-25).join('\n') : ' — its output is above'}`)
    return r.stdout || ''
  }

  stage('a clean copy of the site, and its packages from the registry')
  fs.cpSync(source, site, { recursive: true, filter: (f) => { const rel = path.relative(source, f).split(path.sep).join('/'); return !rel || isSiteFile(rel) || rel === 'supabase' } })
  const manifest = JSON.parse(fs.readFileSync(path.join(site, 'package.json'), 'utf8'))
  /* the kit comes from this checkout, not from where the site pins it */
  for (const k of ['dependencies', 'devDependencies']) if (manifest[k]) delete manifest[k].platformkit
  fs.writeFileSync(path.join(site, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
  run('installing the site\'s packages', 'npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'])

  stage('the kit, compiled and installed from source')
  fs.mkdirSync(path.join(core, 'packages'), { recursive: true })
  fs.mkdirSync(path.join(core, 'sites'))
  fs.copyFileSync(path.join(workspace, 'package.json'), path.join(core, 'package.json'))
  fs.cpSync(path.join(workspace, 'packages', 'kit'), path.join(core, 'packages', 'kit'), { recursive: true, filter: (f) => path.basename(f) !== 'node_modules' })
  run('installing the kit', process.execPath, [path.join(core, 'packages', 'kit', 'bin', 'platformkit.mjs'), 'steps'])
  const kit = (f: string) => path.join(site, 'node_modules', 'platformkit', 'build', f)
  if (!fs.existsSync(kit('steps.mjs'))) die('the kit was not installed in the site as JavaScript')

  stage('the settings')
  /* read by the installed kit in a process of its own, as the deploy reads them */
  const probe = `
    const u = (f) => import(${JSON.stringify(pathToFileURL(kit('')).href + '/')} + f)
    const { surfaces, checkDeploy, unmetFor } = await u('deploy-checks.mjs')
    const { loadSteps, needsOf, moduleSet } = await u('steps.mjs')
    const { loadSite, deploymentShape, contentStoreMode } = await u('site.mjs')
    const site = await loadSite(), s = surfaces('.'); s.network = site.network || {}
    const shape = deploymentShape(site, {}), env = { CONTENT_STORE: contentStoreMode(shape) }
    const steps = needsOf(await loadSteps(site), site, env, shape), modules = await moduleSet(site)
    const unmet = await unmetFor(site, site.modules)
    const bare = checkDeploy(env, s, site.modules, [], shape, unmet, modules, site)
    const here = checkDeploy(env, s, site.modules, steps.map((n) => ({ ...n, env: [] })), shape, unmet, modules, site)
    console.log('@@' + JSON.stringify({ store: env.CONTENT_STORE, asked: [...bare.missing.map((m) => m.key), ...[...modules.values()].flatMap((m) => m.owns?.env || [])], wrong: here.wrong,
      steps: steps.map((n) => ({ key: n.step.key, title: n.step.title, env: n.env })) }))`
  const read = JSON.parse(run('the settings check', process.execPath, ['--input-type=module', '-e', probe], { quiet: true }).split('@@')[1])
  const example = path.join(site, '.env.example')
  const unknown = unknownSettings(read.steps, fs.existsSync(example) ? namesIn(fs.readFileSync(example, 'utf8')) : [], read.asked)
  if (unknown.length) die('a host would refuse this deploy for settings nobody told it to have:\n  ' + unknown.join('\n  '))
  if (read.wrong.length) die('the deploy\'s check refuses the site:\n  ' + read.wrong.join('\n  '))
  console.log(`✔ the build steps ask for nothing a host was not told to set (${read.steps.length} steps)`)

  settings = {
    VITE_SUPABASE_URL: api, VITE_SUPABASE_ANON_KEY: given.PLATFORMKIT_TEST_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: given.PLATFORMKIT_TEST_SERVICE_ROLE_KEY,
    SUPABASE_DB_URL: db, VITE_APP_URL: 'https://rehearsal.example.test', CONTENT_STORE: read.store,
  }

  const bad = slow ? await slowBackend(api) : null
  if (bad) { settings.VITE_SUPABASE_URL = bad.url; console.log(`› the backend is slow: ${SLOW_READ / 1000}s a read, and no function answers`) }

  stage('the functions')
  run('assembling the functions', process.execPath, [kit('assemble.mjs')])
  run('the functions\' data', process.execPath, [kit('functions-data.mjs')])
  const { over, mb } = await import('./function-uploads.mjs')
  const functions = path.join(site, 'supabase', 'functions')
  const heavy = over(functions)
  if (heavy.length) die('too large to upload:\n  ' + heavy.map((f) => `${f.name} ${mb(f.bytes)}`).join('\n  '))
  console.log('✔ every function is within the upload limit')

  stage('the build')
  run('the build', process.execPath, [path.join(site, 'node_modules', 'platformkit', 'bin', 'platformkit.mjs'), 'build'])
  if (!fs.existsSync(path.join(site, 'dist', 'index.html'))) die('the build left no dist/index.html')

  if (bad) { bad.stop(); settings.VITE_SUPABASE_URL = api }

  stage('the steps after the build')
  for (const s of read.steps.filter((x: any) => x.key === 'auth-config')) run(s.title, process.execPath, [kit('auth-config.mjs'), '--dry'], { quiet: true })
  run('a step after the build', process.execPath, ['--input-type=module', '-e', `
    const { runPhase, loadSteps } = await import(${JSON.stringify(pathToFileURL(kit('steps.mjs')).href)})
    const { loadSite } = await import(${JSON.stringify(pathToFileURL(kit('site.mjs')).href)})
    const site = await loadSite()
    const only = (await loadSteps(site)).filter((s) => s.phase === 'after' && s.key !== 'auth-config').map((s) => s.key)
    await runPhase('after', { site, only })`])

  fs.rmSync(base, { recursive: true, force: true })
  console.log(`\n✔ the deploy rehearsed: installed, compiled, checked, built and its steps run in ${Math.round((Date.now() - at) / 1000)}s`)
}

if (isMain(import.meta.url)) {
  if (process.env.PLATFORMKIT_E2E === '1') await rehearse()
  else await launch(process.argv.slice(2))
}
