#!/usr/bin/env node
/*
 * Production deploy — the ONLY path that may touch the production Supabase project.
 *
 * It is deliberately separate from `npm run build` and `npm run dev`, and it
 * refuses to run unless every guardrail passes, so a stray `vite`/`dev` in this
 * repo can never link, push, or deploy to prod:
 *
 *   1. DEPLOY=1 (or CI=true) must be set — an explicit, intentional confirmation.
 *   2. VITE_SUPABASE_URL must be a real remote URL, never localhost/127.0.0.1
 *      (i.e. the production env must actually be loaded).
 *   3. SUPABASE_PROD_REF must be the 20-char production project ref (the allowlist),
 *      and the URL must contain it — no mismatched target.
 *
 * Production values live ONLY in the deploy environment (CI secrets) or a
 * gitignored .env.production that exists only there — never in the repo, never in
 * the dev .env. If any guard fails the script exits non-zero without running a
 * single supabase/vite command.
 */
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
/* the kit's own scripts, wherever the kit is installed; the site is cwd */
const KIT = (f: string) => JSON.stringify(fileURLToPath(new URL('./' + f, import.meta.url)))
import { readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs'

function loadEnvFile(path: any) {
  if (!existsSync(path)) return {}
  const out: any = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && !line.trimStart().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}

/* prod values come from .env.production (deploy env only) with real process.env
   winning; we never read the dev .env here */
const env = { ...loadEnvFile('.env.production'), ...process.env }

function die(msg: string) {
  console.error(`\n✖ deploy refused: ${msg}\n`)
  process.exit(1)
}

/*
 * WHAT A DEPLOY DOES IN EACH SHAPE, as one declaration both this script and its test read.
 *
 * The deploy was backend-first by construction: link, plan, functions, secrets, then build. Every
 * one of those is an operation against a database, and a site with none had nowhere to send any of
 * it — so the shape that the kit was written for could not be deployed at all.
 *
 * The decision is taken ONCE, here, rather than as a condition repeated at each step, because five
 * conditions are five places to get it wrong. And it is a value rather than a shape of control flow
 * so that build/modes.test.mjs can assert what each shape would run WITHOUT running a deploy — the
 * script reads this same object, so the two cannot drift.
 */
/* what deploymentShape answers: where the content lives, whether there is a backend, the repository a cloud site pushes to */
export type DeployShape = { backend: any; content: any; repo?: any; mode?: string }
export const deployPlan = (shape: DeployShape) => {
  const backend = !shape || shape.backend !== false
  return {
    targetGuards: backend,   /* the project url, its ref, the access token — all about a project */
    assemble: backend,       /* supabase/ from the kit's sources */
    link: backend,
    migrate: backend,        /* the plan from the declaration, through the shadow */
    contentExport: backend && shape && shape.content === 'rows',
    phases: backend ? ['prepare', 'functions'] : ['prepare'],
    functionsDeploy: backend,
    secrets: backend,
    after: backend,          /* auth settings, the offers to Stripe, the runner's address */
    build: true,             /* THE ONLY THING EVERY SHAPE DOES, and for a static site the whole of it */
    /* the site first, the backend last (build/deploy-order.mts): a failed build changes nothing */
    order: backend ? ['site', 'backend'] : ['site'],
  }
}

/* --nginx --docker: the Dockerfile and .dockerignore written or refreshed, and nothing deployed — the platform builds the
   image, and its stage 1 runs `platformkit deploy --nginx` (build/nginx-docker.mts) */
if (process.argv.includes('--docker')) {
  if (!process.argv.includes('--nginx')) die('--docker serves the site with nginx: run it as `platformkit deploy --nginx --docker`')
  const { writeDockerFiles } = await import('./nginx-docker.mjs')
  await writeDockerFiles(process.cwd())
  process.exit(0)
}

/* ---- guardrails ---- */
if (env.DEPLOY !== '1' && env.CI !== 'true') {
  die('set DEPLOY=1 (or run in CI) to confirm a production deploy. This guard is why `npm run dev` can never reach prod.')
}

/* A standalone site must have verifiable PlatformKit packages before touching production.
   Refuse before loading site state or running any production-facing command. */
try {
  const { assertPlatformKitForDeploy } = await import('./deploy-pins.mjs')
  const install = assertPlatformKitForDeploy(process.cwd())
  console.log(install.kind === 'release'
    ? `PlatformKit releases: ${install.packages.map(({ name, version }: any) => `${name}@${version}`).join(', ')}`
    : `PlatformKit source: ${install.source.ref ?? `package tree ${install.source.treeSha256}`}`)
} catch (error: any) {
  die(error.message)
}
/* what this install resolved: two deploys of one commit can hold different versions where nothing pins them */
{
  const versions = ['@supabase/supabase-js', 'vite', 'vue', 'playwright'].flatMap((name) => {
    try { return [`${name} ${JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version}`] } catch { return [] }
  })
  console.log(`installed: ${[`Node ${process.versions.node}`, ...versions].join(', ')}`)
}

/* THE SHAPE, BEFORE ANYTHING ELSE. The site's own declaration decides what this deploy is (three
   fields in platformkit.config.js, resolved against the environment by deploymentShape); everything
   below asks the plan rather than the environment. */
const { loadSite: _loadSite, deploymentShape, contentStoreMode, assertAdminCmsShape } = await import('./site.mjs')
const DEPLOY_SITE = await _loadSite()
const SHAPE = deploymentShape(DEPLOY_SITE, env)
try { assertAdminCmsShape(DEPLOY_SITE, SHAPE) } catch (error: any) { die(error.message) }
if (!env.CONTENT_STORE) env.CONTENT_STORE = contentStoreMode(SHAPE)
const PLAN = deployPlan(SHAPE)
console.log(`\n› a ${SHAPE.mode} deployment — backend ${SHAPE.backend ? 'yes' : 'no'}, content in ${SHAPE.content}, repository ${SHAPE.repo ? 'in' : 'out of'} the cycle`)
let DEPLOY_MODULES

const url = env.VITE_SUPABASE_URL || ''
/* the deploy's build ID (openspec: maintenance-mode): the site build inherits it (build.json, the bundle) and the
   maintenance file names it */
const BUILD_ID = process.env.PLATFORMKIT_BUILD_ID ||= `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`
if (PLAN.targetGuards && (!url || /localhost|127\.0\.0\.1/.test(url))) {
  die(`VITE_SUPABASE_URL is "${url || '(unset)'}" — local or empty. The production env is not loaded; aborting so dev never targets prod.`)
}
const prodRef = env.SUPABASE_PROD_REF || ''
if (PLAN.targetGuards && !/^[a-z0-9]{20}$/.test(prodRef)) {
  die('SUPABASE_PROD_REF must be the 20-char production project ref (the allowlisted target). Refusing without it.')
}
if (PLAN.targetGuards && !url.includes(prodRef)) {
  die(`VITE_SUPABASE_URL (${url}) does not contain the allowlisted project ref (${prodRef}). Refusing a mismatched target.`)
}
if (PLAN.targetGuards && !env.SUPABASE_ACCESS_TOKEN) {
  die('SUPABASE_ACCESS_TOKEN is unset. Create a Supabase personal access token and add it as a secret environment variable in the deploy service.')
}

/* ---- everything production needs, checked before a single command runs ----
   What the content switches on decides what must be set (build/deploy-checks.mjs): anything for
   sale needs its selected payment provider, a book in print needs a printer, a session needs cal.com, and the mail relay
   and the staff's push are always needed. A deploy without any of it is refused here, all of it
   named at once — nothing linked, pushed, built or deployed — rather than found one at a time
   from production. `node build/deploy-checks.mjs --env .env.production` gives the same report. */
{
  const { surfaces, checkDeploy, format } = await import('./deploy-checks.mjs')
  const s: any = surfaces('.')
  const site = DEPLOY_SITE
  s.network = site.network || {}
  const { loadSteps, needsOf, moduleSet } = await import('./steps.mjs')
  const { unmetRequirements } = await import('./modules/manifest.mjs')
  DEPLOY_MODULES = await moduleSet(site)
  const r = checkDeploy(
    env,
    s,
    site.modules,
    needsOf(await loadSteps(site), site, env, SHAPE),
    SHAPE,
    unmetRequirements(DEPLOY_MODULES, site.modules),
    DEPLOY_MODULES,
    site,
  )
  console.log(format(r, s))
  if (!r.ok) die('the production environment is incomplete (above); nothing was run')
}

/* each command says how long it took, so a slow one is named in the host's log */
const { took } = await import('./steps.mjs')
const STARTED = Date.now()
const run = (cmd: string, extra: Record<string, string> = {}) => {
  console.log(`› ${cmd}`)
  const at = Date.now()
  execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env, ...extra } })
  console.log(`  took ${took(at)}`)
}
const ARGS = process.argv.slice(2)
const NGINX = ARGS.includes('--nginx')

/* the functions' links point at the site: APP_URL from VITE_APP_URL when unset (the secrets carry it) */
if (!env.APP_URL && env.VITE_APP_URL) env.APP_URL = env.VITE_APP_URL
/* the server-only function secrets the backend step sets, worked out now so a misconfigured provider stops the deploy
   before anything is built or changed. SUPABASE_* values are injected by the platform and cannot be set as user secrets. */
const { SECRET_KEYS } = await import('./nginx-docker.mjs')   /* one list: the secrets set here are keys the image declares */
const {
  HYPERSWITCH_PAYMENT_PROVIDER_REGISTRATION,
  paymentProviderIdOf,
  STRIPE_PAYMENT_PROVIDER_REGISTRATION,
} = await import('./payment-provider-registry.mjs')
const selectedPaymentProvider = paymentProviderIdOf(DEPLOY_SITE)
const enabledModules = [...DEPLOY_MODULES.values()].filter((module) => DEPLOY_SITE.modules?.[module.key] !== false)
const providerRegistrations = [
  STRIPE_PAYMENT_PROVIDER_REGISTRATION,
  HYPERSWITCH_PAYMENT_PROVIDER_REGISTRATION,
  ...enabledModules.flatMap((module) => module.paymentProviders || []),
]
const selectedPaymentRegistration: any = providerRegistrations.find((provider) => provider.id === selectedPaymentProvider)
if (!selectedPaymentRegistration) die(`payment provider "${selectedPaymentProvider}" is not registered by an enabled site module`)
const stripeSecrets = new Set([
  ...STRIPE_PAYMENT_PROVIDER_REGISTRATION.secrets,
  'STRIPE_PUBLISHABLE_KEY',
])
const secretKeys = new Set([
  ...SECRET_KEYS,
  ...enabledModules.flatMap((module) => module.owns.env || []),
])
if (selectedPaymentProvider !== 'stripe') {
  for (const secret of stripeSecrets) secretKeys.delete(secret)
}
for (const secret of selectedPaymentRegistration.secrets) secretKeys.add(secret)
for (const secret of selectedPaymentRegistration.optionalSecrets ?? []) secretKeys.add(secret)
if (selectedPaymentProvider === 'stripe') {
  const { conditionalPaymentSecrets, surfaces } = await import('./deploy-checks.mjs')
  for (const secret of conditionalPaymentSecrets(selectedPaymentProvider, surfaces('.'))) secretKeys.add(secret)
}

/*
 * THE ORDER (build/deploy-order.mts): nginx, the site, the served site's check, and only then the backend, under the
 * deploy lock. Everything above changed nothing; nothing below the site build changes the backend until the build
 * and the check have passed.
 */
const { runDeploy, takeDeployLock, DeployStopped } = await import('./deploy-order.mjs')
const nginxKit = NGINX ? await import('./nginx.mjs') : null
let NGINX_BIN: any = null
const parts: any = {
  /* the site: supabase/ assembled from the kit's sources (local files only), then the build — the content read and
     never written back (content-export.mts --files-only, once: the build is told PLATFORMKIT_EXPORT=done), the prepare steps,
     the bundle, the site steps */
  site: async () => {
    if (PLAN.assemble) run(`node ${KIT('assemble.mjs')}`)
    /* with a backend, the content first (read, never written back), so the steps below read what the build will */
    if (PLAN.contentExport) run(`node ${KIT('content-export.mjs')} --files-only`)
    /* the steps that make what the functions carry and what the site reads — the functions' words, the email designs,
       the funnels; the printed books and their art, the catalog (build/steps/, by phase) — local files, pushed only by
       the backend step */
    {
      const { runPhase } = await import('./steps.mjs')
      const site = await (await import('./site.mjs')).loadSite()
      try { for (const p of PLAN.phases) await runPhase(p, { site, env, shape: SHAPE }) } catch (e: any) { die(e.message) }
    }
    /* every function's upload within the server-side bundler's limit, measured as the CLI walks it — a host with no Docker
       bundles on Supabase's servers, which refuse one over 5 MB with a 413 naming no function (build/function-uploads.mjs) */
    if (PLAN.functionsDeploy) {
      const { over, mb, BUDGET } = await import('./function-uploads.mjs')
      const big = over('supabase/functions')
      if (big.length) die(`${big.length} Edge Function(s) upload more than ${mb(BUDGET)}, which Supabase's server-side bundling refuses:\n${big.map((u) => `  ${u.name}: ${mb(u.bytes)} — largest ${u.largest.map(([f, n]) => `${f} ${mb(n)}`).join(', ')}`).join('\n')}\n  Narrow what it imports (the CLI uploads every file an import or export line names, comments included); nothing was deployed`)
    }
    /* the rows are already out as files (above): the build reads those and does not export them again */
    run('npm run build', PLAN.contentExport ? { PLATFORMKIT_EXPORT: 'done' } : {})
  },
}
if (NGINX && nginxKit) {
  parts.nginx = async () => { NGINX_BIN = await nginxKit.findNginx(process.cwd()); console.log(`› nginx: ${NGINX_BIN.kind === 'docker' ? 'the official image in Docker' : NGINX_BIN.kind === 'pinned' ? 'pinned in .platformkit/bin' : 'on the path'}`) }
  /* the served result asked what production will be asked (build/nginx.mts checkServed): the configuration is tested
     by nginx itself, then the requests on a free port */
  parts.check = async () => {
    const port = await nginxKit.freePort()
    const s = nginxKit.startNginx({ dist: 'dist', port, nginx: NGINX_BIN, stdio: 'ignore', env: { ...process.env, ...env } as any })
    try { return await nginxKit.checkServed(s.url, 'dist', { backend: SHAPE.backend !== false }) } finally { s.stop() }
  }
}
if (PLAN.order.includes('backend')) parts.backend = async () => {
  console.log(`\nChanging the backend of Supabase project ${prodRef} …\n`)
  if (PLAN.link) run(`npx supabase link --project-ref ${prodRef}`)
  /* every part below runs with the functions paused (build/maintenance.mts): the file is refreshed before each part
     and cleared when the step ends, so a stop inside it throws rather than exiting past the clearing */
  const stop = (m: string): never => { throw new DeployStopped(m) }
  const { withMaintenance } = await import('./maintenance.mjs')
  await withMaintenance({ url, key: env.SUPABASE_SERVICE_ROLE_KEY || '', build: BUILD_ID, env }, [
  async () => {
  /* the database, brought to the declaration by the plan (build/plan.mjs) — never a migration: the renames the
     declaration annotates, the diff from production to the declaration through the shadow database
     (PLATFORMKIT_SHADOW_DB_URL, reset to the declaration first; the box has no Docker), the kit's data script —
     printed whole, refused whole when a statement would lose data unless PLATFORMKIT_ALLOW_DESTRUCTIVE=1 is set
     for this run (and then said so), applied in order, each part in its own transaction */
  if (PLAN.migrate) {
    const { computePlan, applyPlan, printPlan } = await import('./plan.mjs')
    Object.assign(process.env, { PLATFORMKIT_SHADOW_DB_URL: env.PLATFORMKIT_SHADOW_DB_URL, SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN })
    console.log('› the plan against production')
    let plan: any
    try { plan = await computePlan({ root: process.cwd(), target: env.SUPABASE_DB_URL, shadowUrl: env.PLATFORMKIT_SHADOW_DB_URL, env }) }
    catch (e: any) {
      const net = /ENETUNREACH|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout/i.test(String(e.code || e.message))
      stop(`the plan could not be computed — ${e.message}${net ? '\n  (a connection failed: both urls must be the SESSION pooler — postgresql://postgres.<ref>:…@aws-0-<region>.pooler.supabase.com:5432/postgres — reachable from this box; the direct db.<ref>.supabase.co address is IPv6-only)' : ''}`)
    }
    const ok = printPlan(plan, env.SUPABASE_DB_URL)
    /* the line to set is the plan's own digest, printed above with the refusal: it names these
       statements and nothing a later deploy brings, so the allowance cannot be left behind */
    if (!ok) stop(`the plan would lose data (above) — set PLATFORMKIT_ALLOW_DESTRUCTIVE=${plan.verdict.digest} for this deploy, having read what it costs`)
    const risky = plan.verdict.hits.filter((h: { loses: string }) => h.loses !== 'nothing')
    if (risky.length) console.log(`! allowed by PLATFORMKIT_ALLOW_DESTRUCTIVE (${plan.verdict.allowance.kind}): the ${risky.length} statement(s) above that would lose data are applied on purpose`)
    console.log(plan.empty ? '› production matches the declaration; the data script runs' : '› applying the plan')
    try { await applyPlan(plan, env.SUPABASE_DB_URL) } catch (e: any) { stop(e.message) }
  }
  },
  async () => {
  /* cloud mode: the content's writes — the rows and the bucket brought to the checkout; the build read them and wrote nothing */
  if (PLAN.contentExport) run(`node ${KIT('content-export.mjs')} --database-only`)
  },
  async () => {
  /* heatmaps: the page copies this build kept, uploaded insert-only once the bucket exists (above); a build that kept
     none (cloud mode, no analytics source, PRERENDER=0) sends nothing (build/heatmap-snapshots.mts) */
  const { uploadSnapshots } = await import('./heatmap-snapshots.mjs')
  await uploadSnapshots({ url, key: env.SUPABASE_SERVICE_ROLE_KEY || '', dist: 'dist' })
  /* read-aloud: the speech function's allow-list this build wrote, each list replacing the one before; none written,
     nothing sent (build/tts-allowed.mts) */
  const { uploadAllowLists } = await import('./tts-allowed.mjs')
  await uploadAllowLists({ url, key: env.SUPABASE_SERVICE_ROLE_KEY || '', root: process.cwd() })
  },
  /* several at a time: one after another, sixty functions take four minutes. The CLI uploads in parallel only with
     --use-api (bundled on Supabase's servers, which is what a host with no Docker does anyway: the sizes are checked above) */
  async () => { if (PLAN.functionsDeploy) run('npx supabase functions deploy --use-api --jobs 6') },
  async () => {
  /* server-only function secrets, via a temp env-file so values never appear in a process listing */
  const secrets = PLAN.secrets ? [...secretKeys].filter((k) => env[k]).map((k) => `${k}=${env[k]}`).join('\n') : ''
  if (secrets) {
    const tmp = '.supabase-secrets.tmp'
    try {
      writeFileSync(tmp, secrets + '\n', { mode: 0o600 })
      run(`npx supabase secrets set --env-file ${tmp}`)
    } finally {
      rmSync(tmp, { force: true })
    }
  }
  },
  async () => {
  /* the steps that run once the functions are live: the auth settings, the offers pushed to Stripe, the funnels'
     runner told where it lives, the spoken books when TTS=1 (build/steps/, the `after` phase) */
  {
    const { runPhase } = await import('./steps.mjs')
    const site = await (await import('./site.mjs')).loadSite()
    try { if (PLAN.after) await runPhase('after', { site, env, shape: SHAPE }) } catch (e: any) { stop(e.message) }
  }
  },
  ])
}

try {
  await runDeploy(parts, { lock: PLAN.order.includes('backend') && env.SUPABASE_DB_URL ? () => takeDeployLock(env.SUPABASE_DB_URL) : null })
} catch (e: any) {
  if (e instanceof DeployStopped) die(e.message)
  die(e.message || String(e))
}

console.log(`\n✔ deploy complete in ${took(STARTED)}.\n`)
