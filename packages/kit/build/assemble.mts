/*
 * The site's supabase/ tree, assembled from two owners — the kit's data layer (packages/kit/supabase: the
 * declared schema under schemas/, the data script, every function with its _shared, the seed's shape) and
 * the site's own (platformkit.config.js `data`: `schemas`, `rows`, `functions`, `seed` — ./db/{schemas,
 * data.sql,functions,seed.sql} by default). The database is a DECLARATION, never a history: supabase/schemas/
 * holds the kit's files as they are, then the site's under schemas/site/, and `db reset` applies them in that
 * order, then data.sql (the kit's rows and the site's, every statement idempotent), then the seed —
 * the CLI's own reset, through `[db.seed] sql_paths`, which the assembler writes into the site's config.toml.
 * A database already holding data is brought to the declaration by a plan (plan.mjs), never by a migration:
 * supabase/migrations/ is not assembled, not read, and a site that still has one is told so. The kit's
 * functions and the site's side by side, `_shared` the kit's; the seed the kit's shape followed by the
 * site's rows. Files, never cross-package imports: Deno sees one directory.
 *
 * The assembled tree is GENERATED, NEVER COMMITTED: dev, migrate, test and deploy each assemble it
 * before they use it, so a site repository holds its db/ and supabase/config.toml and ignores the rest.
 * A committed copy only records the kit it was assembled from, and drifts from the next one. `--check`
 * refuses a tree that differs from what its sources assemble to, and what no assembly fixes — a file
 * neither owner declared, a migrations folder, an unresolved import — so nothing is edited in supabase/
 * by hand; `platformkit test` assembles first, so there it catches only those. What the build writes into the tree —
 * the catalog, the compiled emails, the funnels, the strings — is the site's and is left alone.
 * A site that declares no backend (deployment.backend: false) has no data layer: the assembler does
 * nothing for it, and neither does the deploy, so no supabase/ tree is ever written or checked.
 *
 * A MODULE SWITCHED OFF IS NOT IN THE TREE. Of the kit's own data layer only what is the site's is copied: core, the
 * modules that are on, and the glue between modules that are all on — schema files, rows, seed and functions, each
 * owned as build/modules/backend.mts says (openspec: module-switch-removes-backend). The glue loads after every
 * module's file, from schemas/glue/.
 *
 * Run: node packages/kit/build/assemble.mjs [--check] [--off <key>,<key>] [--out <dir>]
 *
 * `--off` assembles as though those modules were switched off, and `--out` writes the tree somewhere other than the
 * site's supabase/ — together, a look at what a site would serve without a module, its own tree left alone (the
 * modules-off check assembles every module off in turn this way).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { stripTypeScriptTypes } from 'node:module'
import { loadSite, deploymentShape, pipeSiteConfigSource, ttsServerOf, ttsAdaptersOf } from './site.mjs'
import { moduleSet } from './steps.mjs'
import { backendFor, glueOwners, kitBackend, siteHooks } from './modules/backend.mjs'
import { MODULES as KIT_MODULES } from './modules/kit.mjs'
import { MODULE_DIRS, KIT_MODULES_DIR, folderBackend, kitEmailDesigns } from './modules/folders.mjs'
import { assertNoManualCron, cronSql } from './cron.mjs'
import { twoFactorToml } from '../modules/two-factor/build/config.mjs'
import { accessOf, accessSql, communityAccessOf } from './network-access.mjs'
import { closure, PIPE_ROOTS, PIPE_SKIP, sourceOf , jsImports } from './pipe-closure.mjs'
import {
  HYPERSWITCH_PAYMENT_PROVIDER_REGISTRATION,
  paymentProviderConfigurationOf,
  paymentProviderIdOf,
  paymentProviderRegistrySource,
  STRIPE_PAYMENT_PROVIDER_REGISTRATION,
} from './payment-provider-registry.mjs'

/* a refusal is one line, never a stack */
process.on('uncaughtException', (e) => { console.error('✖ ' + (e.message || e)); process.exit(1) })
const KIT = fileURLToPath(new URL('../supabase/', import.meta.url))
const ROOT = process.cwd()
const arg = (name: string): string | null => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null }
const site = await loadSite(ROOT)
/* --off: the same site, with those modules switched off */
const c = arg('--off') ? { ...site, modules: { ...(site.modules || {}), ...Object.fromEntries((arg('--off') as any).split(',').filter(Boolean).map((k: any) => [k, false])) } } : site
/*
 * A SITE THAT HAS SAID IT HAS NO BACKEND HAS NO DATA LAYER TO ASSEMBLE.
 *
 * `deployment: { backend: false }` is the static shape: a checkout, a build, a static host, no
 * Supabase anywhere. The deploy already knew this (`assemble: backend` in deployPlan); dev and
 * `npm test` did not, so running either in sites/docs or sites/brochure wrote a 6 MB supabase/
 * tree — a declared schema, every Edge Function, a config.toml naming ports — for a database that
 * site has declared it does not have. The decision belongs here, once, so all three agree, and
 * --check passes for such a site rather than demanding a tree it should never hold.
 */
if (deploymentShape(c).backend === false) {
  console.log('supabase/: nothing to assemble — this site declares no backend (deployment.backend: false)')
  process.exit(0)
}
const D = { schemas: 'db/schemas', rows: 'db/data.sql', functions: 'db/functions', seed: 'db/seed.sql', ...(c.data || {}) }
if (D.migrations) throw new Error('assemble: data.migrations is gone — a site declares its schema in db/schemas/*.sql (data.schemas) and its rows in db/data.sql (data.rows); a database is brought to the declaration by `platformkit migrate --plan`, never by a migration')
const OUT_ARG = arg('--out')
const OUT = OUT_ARG ? path.resolve(OUT_ARG) : path.join(ROOT, 'supabase')
const MANIFEST = path.join(OUT, '.assembled.json')
/* the build's own files in the functions tree, never assembled and never removed — and never
   committed either: build/functions-data.mjs makes every one of them, and steps.test.mjs holds
   the two lists together, so a file added here that nothing makes fails the suite */
export const BUILT_PATHS = [
  'functions/_shared/catalog.json', 'functions/_shared/content/index.json',
  'functions/_shared/analytics.json', 'functions/_shared/cloud.json', 'functions/_shared/webhooks.json',
  'functions/_shared/bots.json', 'functions/_shared/commands.json',
  'functions/_shared/spaces.json', 'functions/_shared/teams.json', 'functions/_shared/forms.json',
  'functions/_shared/emails/compiled.json', 'functions/_shared/emails/funnels.json',
  'functions/_shared/emails/strings.json', 'functions/cal-webhook/strings.json',
]
export const BUILT = /^functions\/(_shared\/catalog\.json|_shared\/content\/index\.json|_shared\/analytics\.json|_shared\/cloud\.json|_shared\/webhooks\.json|_shared\/(bots|commands)\.json|_shared\/(spaces|teams)\.json|_shared\/forms\.json|_shared\/emails\/(compiled|funnels|strings)\.json|cal-webhook\/strings\.json)$/
/* what db reset applies, in order: the declaration (the kit's files, then the site's), the rows, the seed */
export const SEED_PATHS = ['./schemas/*.sql', './schemas/glue/*.sql', './schemas/site/*.sql', './data.sql', './seed.sql']

const walk = (d: string): string[] => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : []
const sha = (buf: string|NodeJS.ArrayBufferView<ArrayBufferLike>|NonSharedBuffer) => createHash('sha1').update(buf).digest('hex').slice(0, 12)
const rel = (base: string, f: string) => path.relative(base, f).split(path.sep).join('/')

/* what the tree should hold: published path → { from, content } */
const plan = new Map()
/* a file of the kit as the functions get it: the file, or — where the kit keeps it as TypeScript — its source with the
   types stripped, under the name its importers use (openspec: typescript-throughout) */
const readKit = (abs: string) => { const src = sourceOf(abs) || abs; return /\.m?ts$/.test(src) && !/\.m?ts$/.test(abs) ? Buffer.from(stripTypeScriptTypes(fs.readFileSync(src, 'utf8'), { mode: 'strip' })) : fs.readFileSync(src) }
const put = (to: string, from: string) => { if (plan.has(to)) throw new Error(`assemble: ${to} comes from both ${plan.get(to).from} and ${from}`); plan.set(to, { from, content: readKit(from) }) }
/* what of the kit's data layer is this site's: core, the modules it has on, the glue between them */
const modules = await moduleSet(c)
const backend = backendFor(modules, c.modules || {}, KIT)
plan.set('functions/_shared/tts-config.ts', { from: 'platformkit.config.js', content: Buffer.from(`export default ${JSON.stringify(ttsServerOf(c))}\n`) })
/* the site's own module folders that are on (src/modules/<key>/), each the site's as db/ is: its schema with the
   site's schema, its functions with the site's functions, its rows and seed after the site's (openspec: modules-as-packages) */
const siteFolders = [...MODULE_DIRS].filter(([k, d]) => !d.startsWith(KIT_MODULES_DIR) && d.startsWith(path.resolve(ROOT) + path.sep) && backend.on(k)).map(([k, d]) => { const b = folderBackend(d, k)
  /* what a site's module adds for another is there only while that one is on too, as the kit's own glue is */
  const both = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([n]) => (glueOwners(n) || []).every((x) => backend.on(x))))
  return { key: k, ...b, glue: both(b.glue), rows: both(b.rows), seed: both(b.seed) } })
/* the declaration: the kit's schema files by name, the glue under glue/, the site's under site/ */
const kitSchemas = backend.schema.map((f) => backend.sources.schema[f])
const kitGlue = backend.glue.map((f) => backend.sources.glue[f])
/* each under the name it is assembled as: a module's glue is <a>+<b>.sql, whatever its file is called */
const siteFiles: Array<[string, string]> = [...walk(path.resolve(ROOT, D.schemas)).filter((f: string) => f.endsWith('.sql')).sort().map((f): [string, string] => [path.basename(f), f]), ...siteFolders.flatMap((m) => [...Object.entries(m.schema), ...Object.entries(m.glue)])]
const siteSchemas = siteFiles.map(([, f]) => f)
backend.schema.forEach((f, i) => put('schemas/' + f, kitSchemas[i]))
backend.glue.forEach((f, i) => put('schemas/glue/' + f, kitGlue[i]))
for (const [n, f] of siteFiles) put('schemas/site/' + n, f)
/*
 * A SITE'S SCHEMA REDEFINES NO KIT FUNCTION. The site's files load after the kit's, so a function of the same name in
 * both is replaced without a word — whichever loads last wins, and the kit's own callers then run the site's version.
 * When the kit took the member card's three readings in, a site still carrying its own copies would have been exactly
 * that. A function the site needs is named for the site; one the kit has is the kit's.
 *
 * The one exception is a SITE HOOK: a function the kit declares for a site to declare again, marked `-- site hook` on
 * the line above it. It answers nothing until then (openspec: scored-quizzes-belong-to-sites).
 */
{
  const FN = /create\s+(?:or\s+replace\s+)?function\s+(?:"?public"?\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi
  const namesIn = (files: string[]) => { const m = new Map(); for (const f of files) for (const x of fs.readFileSync(f, 'utf8').matchAll(FN)) m.set(x[1].toLowerCase(), f); return m }
  /* every function the kit declares, a module's that is off among them: switched on, it would be replaced */
  const kitFns = namesIn([...new Set([...walk(path.join(KIT, 'schemas')).filter((f: string) => f.endsWith('.sql')), ...Object.values(kitBackend(KIT).sources.schema), ...Object.values(kitBackend(KIT).sources.glue)])])
  const hooks = siteHooks([...new Set(kitFns.values())].map((f: any) => fs.readFileSync(f, 'utf8')).join('\n'))
  const clash = [...namesIn(siteSchemas)].filter(([n]) => kitFns.has(n) && !hooks.has(n))
  if (clash.length) {
    console.error('✖ the site\'s schema redefines functions the kit already has — the site\'s file would replace the kit\'s without a word:\n  ' + clash.map(([n, f]) => `public.${n} in ${rel(ROOT, f)} (the kit's is in ${path.basename(kitFns.get(n))})`).join('\n  ') + '\n  Remove the site\'s copy, or give the site\'s function a name of its own.')
    process.exit(1)
  }
}
/* the rows: the kit's data script and the rows of each module that is on, then the site's */
const kitRows = [fs.readFileSync(path.join(KIT, 'data.sql'), 'utf8').trimEnd(),
  ...backend.rows.map((f) => `-- the ${f.replace(/\.sql$/, '')} rows\n` + fs.readFileSync(backend.sources.rows[f], 'utf8').trimEnd())].join('\n\n') + '\n'
const siteRowsFile = path.resolve(ROOT, D.rows)
const siteRows = [fs.existsSync(siteRowsFile) ? fs.readFileSync(siteRowsFile, 'utf8').trimEnd() : '', ...siteFolders.flatMap((m) => Object.entries(m.rows).map(([n, src]) => `-- the ${n.replace(/\.sql$/, '')} rows\n` + fs.readFileSync(src, 'utf8').trimEnd()))].filter(Boolean).join('\n\n')
assertNoManualCron(kitRows, 'packages/kit/supabase/data.sql')
assertNoManualCron(siteRows, D.rows)
const rows = kitRows.trimEnd() + (siteRows.trim() ? '\n\n-- the site\'s rows (' + D.rows + ')\n' + siteRows.trimEnd() : '')
/* who takes part in the network, from the config (network.access): a fault refuses the assembly */
const access = accessOf(c, ROOT)
if (access.faults.length) throw new Error(access.faults.join('\n'))
/* who enters each place of the community (community.access, places[].access): the same */
const places = communityAccessOf(c, ROOT)
if (places.faults.length) throw new Error(places.faults.join('\n'))
plan.set('data.sql', {
  /* the cron block is last: it is derived from the manifests, and manifests.test holds data.sql to end with it */
  from: 'the kit\'s data.sql + ' + D.rows + ' + network.access + community.access + enabled module cron declarations',
  content: Buffer.from(rows + accessSql(c.modules && c.modules.network === false ? null : access.rules, places.rules) + cronSql(modules, c.modules || {}) + '\n'),
})
/* functions: the kit's shared tree and the functions that are this site's, then the site's own (a site function of the
   kit's name is refused) */
const kitFunctions = new Set(['_shared', ...backend.functions])
/* a packed kit also holds the JavaScript compile.mjs emits beside a module Node reads: Deno reads the source, so the emitted copy stays behind */
const emitted = (f: string) => /(\.d\.m?ts|\.m?js)$/.test(f) && fs.existsSync(f.replace(/(\.d)?\.(m?)[jt]s$/, '.$2ts')) && f !== f.replace(/(\.d)?\.(m?)[jt]s$/, '.$2ts')
for (const f of walk(path.join(KIT, 'functions'))) { const r = rel(path.join(KIT, 'functions'), f); if (kitFunctions.has(r.split('/')[0]) && !emitted(f)) put('functions/' + r, f) }
/* a module folder's functions under their own names, and its shared code under _shared/<module>/ (openspec: modules-as-packages) */
/* Module names are rewritten to relative paths below; their deno.json keeps only the imports it declares itself. */
const ownerOf = (name: string) => [...MODULE_DIRS].find(([, d]) => backend.sources.functions[name].startsWith(d + path.sep))?.[0]
for (const name of backend.functions) {
  const src = backend.sources.functions[name]
  if (src.startsWith(path.join(KIT, 'functions') + path.sep)) continue
  const key = ownerOf(name)
  if (!key) throw new Error(`assemble: function ${name} is in no module folder`)
  for (const f of walk(src)) if (!emitted(f) && path.basename(f) !== 'deno.json') put('functions/' + name + '/' + rel(src, f), f)
  const own = fs.existsSync(path.join(src, 'deno.json')) ? JSON.parse(fs.readFileSync(path.join(src, 'deno.json'), 'utf8')) : {}
  plan.set('functions/' + name + '/deno.json', { from: path.join(src, 'deno.json'), content: Buffer.from(JSON.stringify(own, null, 2) + '\n') })
}
for (const [key, src] of Object.entries(backend.shared)) for (const f of walk(src)) if (!emitted(f)) put('functions/_shared/' + key + '/' + rel(src, f), f)
const siteFn = path.resolve(ROOT, D.functions)
for (const f of walk(siteFn)) { const r = rel(siteFn, f); if (path.basename(r) === '.gitkeep') continue; put('functions/' + r, f) }
/* THE CLOUD SERVICES' OWN SPEECH ADAPTERS (tts.services.<key>.adapter, or tts.provider.adapter;
   modules/tts/functions/tts-speak/openai.ts): modules in the site's functions folder, which tts-speak imports by service
   as @pk/core/tts-adapters.ts. A service with none speaks through the kit's adapter for its api */
{
  const named = Object.entries(ttsAdaptersOf(c))
  for (const [key, file] of named) if (!plan.has('functions/' + file)) throw new Error(`assemble: the speech adapter of ${key}, ${file}, is not in the site's functions folder (${D.functions}/${file})`)
  const lines = named.map(([, file], i) => `import a${i} from './${path.posix.relative('_shared', file)}'\n`).join('')
  plan.set('functions/_shared/tts-adapters.ts', { from: 'platformkit.config.js', content: Buffer.from(`${lines}export default { ${named.map(([key], i) => `${JSON.stringify(key)}: a${i}`).join(', ')} }\n`) })
}
for (const m of siteFolders) {
  for (const [name, src] of Object.entries(m.functions)) for (const f of walk(src)) put('functions/' + name + '/' + rel(src, f), f)
  if (m.shared) for (const f of walk(m.shared)) put('functions/_shared/' + m.key + '/' + rel(m.shared, f), f)
}
plan.set('functions/_shared/payment-provider.d.ts', {
  from: 'the published server-side payment provider contract',
  content: Buffer.from(fs.readFileSync(path.join(KIT, '..', 'src', 'payment-provider.d.ts'))),
})
{
  const selectedProvider = paymentProviderIdOf(c)
  const registrations = [
    STRIPE_PAYMENT_PROVIDER_REGISTRATION,
    ...(selectedProvider === 'hyperswitch' ? [HYPERSWITCH_PAYMENT_PROVIDER_REGISTRATION] : []),
    ...[...modules.values()]
    .filter((module) => c.modules?.[module.key] !== false)
    .flatMap((module) => module.paymentProviders),
  ]
  for (const registration of registrations) {
    const adapterPath = `functions/_shared/${registration.adapter}`
    if (!plan.has(adapterPath)) throw new Error(`assemble: payment provider "${registration.id}" adapter is missing from ${D.functions}/_shared/${registration.adapter}`)
  }
  plan.set('functions/_shared/payment-provider-registry.ts', {
    from: 'the enabled site module payment-provider registrations',
    content: Buffer.from(paymentProviderRegistrySource(
      registrations,
      selectedProvider,
      paymentProviderConfigurationOf(c),
      { typescript: true },
    )),
  })
}
/* The content pipe, for the admin and agent functions: shared modules are copied under one
   `_shared/pipe/` tree with their relative imports intact. A function's deno.json import map is
   scoped to its own directory and does not resolve bare imports from this shared tree, so those
   imports are rewritten to the explicit npm:/jsr: targets declared by the consuming functions. */
/* THE PIPE IS ONE DEFINITION, and it is build/pipe-closure.mjs — the roots, the skip list and the
   walk. It was two for a while: this file kept its own copy, and a module added to the skip list
   there went on being copied into the function from here. Never re-declare either list. */
const KIT_PKG = path.resolve(KIT, '..')
/* every function's map, a module's that is off among them: the shared tree is the same whichever functions are served */
const pipeImportMaps = [...plan, ...walk(path.join(KIT, 'functions')).filter((f: string) => path.basename(f) === 'deno.json')
    .map((f: any) => ['functions/' + rel(path.join(KIT, 'functions'), f), { content: fs.readFileSync(f) }])
    .filter(([name]: any) => !plan.has(name))]
  .filter(([name]) => /^functions\/[^/]+\/deno\.json$/.test(name))
  .flatMap(([file, { content }]) => {
    const imports = JSON.parse(content.toString()).imports || {}
    return Object.entries(imports).map(([key, target]) => ({ file, key, target }))
  })
const sharedSpecifier = (specifier: string, importer: string, { lenient = false, only = null as string | null } = {}) => {
  if (/^(?:\.{1,2}\/|\/|npm:|jsr:|node:|https?:|data:)/.test(specifier)) return specifier
  /* a module's names for shared code (openspec: modules-as-packages): @pk/core/ is the kit's _shared, @pk/<key>/ a module's own */
  const pk = /^@pk\/([a-z][a-z0-9-]*)\/(.+)$/.exec(specifier)
  if (pk) { let r = path.posix.relative(path.posix.dirname(importer), 'functions/_shared/' + (pk[1] === 'core' ? '' : pk[1] + '/') + pk[2]); if (!r.startsWith('.')) r = './' + r; return r }
  const matches = pipeImportMaps.filter(({ file }) => !only || file === only).filter(({ key }) => specifier === key || specifier.startsWith(key.endsWith('/') ? key : key + '/'))
  if (!matches.length && lenient) return specifier
  if (!matches.length) throw new Error(`assemble: shared Edge module ${importer} imports "${specifier}" but no function deno.json maps it`)
  const longest = Math.max(...matches.map(({ key }) => key.length))
  const resolved = new Set(matches.filter(({ key }) => key.length === longest).map(({ file, key, target }) => {
    if (typeof target !== 'string') throw new Error(`assemble: invalid Deno import map target for "${key}" in ${file}`)
    const suffix = specifier.slice(key.length)
    if (/^(?:npm|jsr|node):/.test(target)) return target + suffix
    if (target.startsWith('./') || target.startsWith('../')) {
      const mapped = path.posix.normalize(path.posix.join(path.posix.dirname(file), target, suffix))
      let relative = path.posix.relative(path.posix.dirname(importer), mapped)
      if (!relative.startsWith('.')) relative = './' + relative
      return relative
    }
    return target + suffix
  }))
  if (resolved.size !== 1) throw new Error(`assemble: functions declare conflicting Deno import maps for shared import "${specifier}" in ${importer}`)
  return [...resolved][0]
}
const sharedStaticImportPattern = /^(\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?)(['"])([^'"]+)\2/gm
const sharedDynamicImportPattern = /(\bimport\s*\(\s*)(['"])([^'"]+)\2/g
for (const [r, abs] of closure(KIT_PKG, PIPE_ROOTS, PIPE_SKIP)) {
  const target = 'functions/_shared/pipe/' + r
  /* a module the kit keeps as TypeScript is copied as the JavaScript its importers name */
  plan.set(target, { from: abs, content: /\.m?ts$/.test(abs) ? Buffer.from(jsImports(stripTypeScriptTypes(fs.readFileSync(abs, 'utf8'), { mode: 'strip' }))) : fs.readFileSync(abs) })
}
/* THE MODULE LIST, RESOLVED. The kit's list reads module folders from disk, which a function cannot: the pipe gets the
   list as data, each manifest with its keys in one order, so a module moving into its folder changes nothing here
   (openspec: modules-as-packages) */
if (plan.has('functions/_shared/pipe/build/modules/kit.mjs')) {
  const sorted = (v: any): any => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v
  plan.set('functions/_shared/pipe/build/modules/kit.mjs', { from: 'build/modules/kit.mjs, resolved', content: Buffer.from('/* the kit\'s modules, resolved by the assembler from build/modules/kit.mts and the module folders */\nexport const MODULES = ' + JSON.stringify(sorted(KIT_MODULES), null, 1) + '\n') })
}

/* THE PRINT FUNCTION'S OWN. print-render sets a book where there is no machine, and the three
   things it needs are already written and already pure: the typesetter (which never touched a
   filesystem, and is the reason that function is small), the run planner, and the wasm driver
   behind the compiler seam. They are copied flat, under their own names, because nothing else in
   the functions imports them and a print/ folder says what they are for. They are print's build files
   (modules/print/build/), bundled from there. */
const PRINT_MODULES = {
  'typeset.js': 'modules/print/build/typeset.mjs',
  'plan-pieces.js': 'modules/print/build/plan-pieces.mjs',
  'wasm-compiler.js': 'modules/print/build/typeset/wasm-compiler.js',
  /* NOT compiler.js: the seam names both drivers as literal specifiers, one of them the native
     binary's, and nothing in the functions asks it which driver to use — the function always wants
     wasm and says so. Its one pure part is readback.js. */
  'readback.js': 'modules/print/build/typeset/readback.js',
  'picture.js': 'modules/print/build/picture.js',
  'cover-source.js': 'modules/print/build/cover-source.mjs',
  'provider.js': 'modules/print/build/provider.mjs',
  'edition.js': 'modules/print/build/edition.mjs',
  'index-io.js': 'modules/print/build/index-io.mjs',
  'epub.js': 'modules/print/build/epub.mjs',
}
for (const [name, r] of Object.entries(PRINT_MODULES)) {
  const abs = path.join(KIT_PKG, r)
  if (!sourceOf(abs)) continue
  /* the typesetter reaches one module of the kit's src; the copy reaches the copy beside it */
  /* they are copied flat under .js names, so an import of one by another is brought to its copy */
  const text = readKit(abs).toString('utf8').replace(/from '(\.\.\/)+src\/lib\/speech\.js'/g, "from './speech.js'")
    .replace(/from '\.\/([a-z-]+)\.mjs'/g, "from './$1.js'")
  plan.set('functions/_shared/print/' + name, { from: abs, content: Buffer.from(text) })
}
{
  const speech = path.join(KIT_PKG, 'src/lib/speech.js')
  if (sourceOf(speech)) put('functions/_shared/print/speech.js', speech)
}
/* AND THE TEMPLATES, compiled in rather than fetched: book.typ and cover.typ are a few tens of
   kilobytes, they change when the code changes, and a function holding a template that did not
   match its own code would set a book nobody could explain. The TYPE is the other way — large,
   almost never changed — and is fetched from the bucket once per worker. */
{
  const dir = path.join(KIT_PKG, 'modules/print/build')
  const t: Record<string, string> = {}
  if (fs.existsSync(dir)) for (const n of fs.readdirSync(dir).sort()) if (n.endsWith('.typ')) t[n] = fs.readFileSync(path.join(dir, n), 'utf8')
  if (Object.keys(t).length) plan.set('functions/_shared/print/templates.json', { from: dir, content: Buffer.from(JSON.stringify(t, null, 2) + '\n') })
}
/* THE AGENT LOOP'S OWN DECISION, where the worker can reach it. It is pure — no imports at all —
   and it is tested under Node from src/lib, so the copy here is the same file rather than a second
   version of the same reasoning, which is the thing that always drifts. */
put('functions/_shared/agents/loop.js', path.resolve(KIT_PKG, 'src/lib/agents/loop.js'))
/* and what a line SAYS, for the same reason: the worker builds the transcript a bot is given, and
   there must not be a second opinion about what a platform line or a voice note reads as. */
put('functions/_shared/agents/model.js', path.resolve(KIT_PKG, 'src/lib/spaces/model.js'))
put('functions/_shared/chat/markup.js', path.resolve(KIT_PKG, 'src/lib/chat/markup.js'))
/* model.js re-exports a few of the chat's own helpers, so that file comes too — both are pure */
put('functions/_shared/chat/model.js', path.resolve(KIT_PKG, 'src/lib/chat/model.js'))
/* and the recurrence rules, for the same reason: the worker asks what a schedule owes it, and
   there must not be a second copy of what "every third Friday" means. */
plan.set('functions/_shared/recurrence.js', { from: 'src/lib/recurrence.js', content: readKit(path.resolve(KIT_PKG, 'src/lib/recurrence.js')) })
/* the share card's fit rule: SharePage sizes the card with it in the bundle and the share-image
   function sizes the same card with it here, so a long title is stepped down the same way in both */
plan.set('functions/_shared/share-card.js', { from: 'src/lib/share-card.js', content: readKit(path.resolve(KIT_PKG, 'src/lib/share-card.js')) })
plan.set('functions/_shared/pipe/site.js', { from: 'platformkit.config.js', content: Buffer.from(pipeSiteConfigSource(c)) })
if (c.admin && c.admin.models) {
  const siteBase = ROOT, entry = rel(ROOT, path.resolve(ROOT, c.admin.models))
  for (const [r, abs] of closure(siteBase, [entry], /^(node_modules|packages)\//)) {
    const depth = r.split('/').length - 1
    const up = '../'.repeat(depth + 1)   /* from pipe/site/<r> back to pipe/ */
    /* a site's TypeScript is stripped as the kit's is, and its imports of it named as the copies are */
    const raw = fs.readFileSync(abs, 'utf8')
    const text = jsImports(/\.m?ts$/.test(abs) ? stripTypeScriptTypes(raw, { mode: 'strip' }) : raw).replace(/from 'platformkit\/(build|src)\//g, `from '${up}$1/`).replace(/import\('platformkit\/(build|src)\//g, `import('${up}$1/`)
    plan.set('functions/_shared/pipe/site/' + r, { from: abs, content: Buffer.from(text) })
  }
  plan.set('functions/_shared/pipe/site/index.js', { from: c.admin.models, content: Buffer.from(`export { models } from './${entry}'\n`) })
} else plan.set('functions/_shared/pipe/site/index.js', { from: 'platformkit.config.js', content: Buffer.from('export const models = []\n') })
/* AND THE REST OF THE SHARED TREE, for the same reason: `_shared/api/richtext.js` and `_shared/emails/markdown.js`
   import `marked` bare (Node reads them too, through node_modules), and no function's deno.json reaches them, so every
   function that imported either failed to boot — content, storefront-api, agent-run, admin, providers. Outside the
   pipe a bare import no function maps is left as written: only Node and the browser read such a module. */
for (const [target, entry] of plan) {
  if (!target.startsWith('functions/_shared/') || !/\.(?:[cm]?js|m?ts)$/.test(target)) continue
  const lenient = !target.startsWith('functions/_shared/pipe/')
  const rewrite = (_: any, prefix: any, quote: any, specifier: string) => `${prefix}${quote}${sharedSpecifier(specifier, target, { lenient })}${quote}`
  const content = entry.content.toString('utf8')
    .replace(sharedStaticImportPattern, rewrite)
    .replace(sharedDynamicImportPattern, rewrite)
  plan.set(target, { ...entry, content: Buffer.from(content) })
}
/* AND EVERY FUNCTION'S OWN FILES, through its own deno.json: the local runtime applies no function's import map at all
   (images failed on its own `@cf-wasm/photon/others`, which its deno.json maps), and a written-out npm: target needs
   none — so what boots does not depend on how a runtime reads deno.json, here or deployed. */
for (const [target, entry] of plan) {
  const fn = /^functions\/([^/_][^/]*)\/.+\.(?:[cm]?js|m?ts)$/.exec(target)?.[1]
  if (!fn || !plan.has(`functions/${fn}/deno.json`)) continue
  const rewrite = (_: any, prefix: any, quote: any, specifier: string) => `${prefix}${quote}${sharedSpecifier(specifier, target, { lenient: true, only: `functions/${fn}/deno.json` })}${quote}`
  const content = entry.content.toString('utf8')
    .replace(sharedStaticImportPattern, rewrite)
    .replace(sharedDynamicImportPattern, rewrite)
  plan.set(target, { ...entry, content: Buffer.from(content) })
}
/* the theme's default strings, by scope, for the pipe's words in the function (the theme's manifest is not there to read) */
{
  const { loadTheme } = await import('./theme.mjs'); const { readScopes } = await import('./strings-io.mjs')
  const theme = await loadTheme(c)
  const scopes = readScopes(theme.stringDirs)
  const out: any = {}; for (const [k, v] of Object.entries(scopes)) out[k] = { groups: (v as any).groups }
  plan.set('functions/_shared/pipe/theme-strings.json', { from: theme.strings, content: Buffer.from(JSON.stringify(out) + '\n') })
}
/* the theme's default SKILLS, for the pipe: a bot in an Edge Function has no package directory to
   read them from, and a site's skill of the same name replaces one whole. Same arrangement as the
   theme's strings above, and for the same reason. */
{
  const { loadTheme } = await import('./theme.mjs')
  const theme = await loadTheme(c)
  const out: Record<string, string> = {}
  try { for (const f of fs.readdirSync(theme.skills).filter((x) => x.endsWith('.md'))) out[f.slice(0, -3)] = fs.readFileSync(path.join(theme.skills, f), 'utf8') } catch { /* a theme with none */ }
  plan.set('functions/_shared/pipe/theme-skills.json', { from: theme.skills, content: Buffer.from(JSON.stringify(out) + '\n') })
}

/* the theme's BRAND for the pipe: the three faces its looks set (--fd, --f, --m) and the site's
   mark as flat SVG. Both are code rather than content — they cannot change on a publish — and the
   Edge Function has no stylesheet and no Vue to read them from, so they are bundled here the way
   the theme's strings and skills are. The share-image function sets the card in them. */
{
  const { fontsOf, markOf } = await import('./fonts.mjs')
  const { accentOf } = await import('./fonts.mjs')
  const out = { fonts: await fontsOf(c.root), mark: await markOf(c.root, { size: 26, stroke: '__STROKE__' }), accent: await accentOf(c.root) }
  plan.set('functions/_shared/pipe/theme-brand.json', { from: 'src/looks + components/SiteMark.vue', content: Buffer.from(JSON.stringify(out) + '\n') })
}

/*
 * THE ENRICHMENT'S BRIEFS, for the pipe. The six stage prompts are the SITE's — its voice, never
 * the kit's — and `enrichment.briefs` names them by a path under the site. On a machine the script
 * resolves that path; a function resolves nothing by path and has no site directory to resolve it
 * against, so they are compiled to text here, exactly as the theme's strings and the bots' skills
 * are and for exactly the same reason.
 *
 * They are code, not content: a publish cannot change them, and a stage prompt that changed without
 * a deploy would quietly make every cached result stale. So this is the right place, and the cache
 * keys that include the prompt version stay honest.
 */
{
  const out: Record<string, string> = {}
  const named = c.enrichment && c.enrichment.briefs
  if (named) {
    try {
      const m = await import(pathToFileURL(path.resolve(c.root, named)).href)
      for (const k of ['UNDERSTAND', 'INTRODUCE', 'EXTRACT', 'WRITE', 'AUDIT', 'BOOK_LINES']) if (typeof m[k] === 'string') out[k] = m[k]
    } catch (e: any) { console.warn('  ! the enrichment briefs (' + named + ') could not be read — a cloud run would have no voice to write in: ' + e.message) }
  }
  /*
   * WRITTEN EVEN WHEN IT IS EMPTY. agent-run imports this file by a literal specifier, and the edge
   * runtime resolves every literal specifier it sees — so a site that names no briefs (the demo, any
   * site with no books) would get a functions tree that does not boot, not one function that fails.
   * An empty object is the honest answer and the job refuses on it with a line saying why.
   */
  plan.set('functions/_shared/pipe/enrichment-briefs.json', { from: named || 'platformkit.config.js (enrichment.briefs names none)', content: Buffer.from(JSON.stringify(out, null, 1) + '\n') })
}

/* THE KIT'S OWN EMAIL DESIGNS, for the pipe: a site's `content/emails/<kind>.json` overrides one
   whole, and where it has none the kit's is what the build compiles. In an Edge Function there is no
   package directory to fall back to, so they are bundled here — the same arrangement the theme's
   strings have, and for the same reason. */
{
  const out: any = {}
  /* the kit's own and each module folder's, by kind, in the order the kinds sort */
  const designs = kitEmailDesigns()
  for (const kind of Object.keys(designs).sort()) out[kind] = JSON.parse(fs.readFileSync(designs[kind], 'utf8'))
  plan.set('functions/_shared/pipe/kit-designs.json', { from: 'packages/kit/content/emails', content: Buffer.from(JSON.stringify(out) + '\n') })
}

/* the seed: the kit's shape, the site's rows */
const kitSeed = [fs.readFileSync(path.join(KIT, 'seed.sql'), 'utf8').trimEnd(),
  ...backend.seed.map((f) => `-- the ${f.replace(/\.sql$/, '')} seed\n` + fs.readFileSync(backend.sources.seed[f], 'utf8').trimEnd())].join('\n\n')
const siteSeedFile = path.resolve(ROOT, D.seed)
const siteSeed = [fs.existsSync(siteSeedFile) ? fs.readFileSync(siteSeedFile, 'utf8').trimEnd() : '', ...siteFolders.flatMap((m) => Object.entries(m.seed).map(([n, src]) => `-- the ${n.replace(/\.sql$/, '')} seed\n` + fs.readFileSync(src, 'utf8').trimEnd()))].filter(Boolean).join('\n\n')
plan.set('seed.sql', { from: 'the kit\'s seed.sql + ' + D.seed, content: Buffer.from(kitSeed.trimEnd() + '\n\n' + siteSeed.trimEnd() + '\n') })

/* a config.toml for a site that has none: the kit's template with the site's id, name and port base (data.ports, 54320 by default);
   once written it is the site's own and never touched again but for the seed's paths (emails.mjs writes its block into it) */
const cfg = path.join(OUT, 'config.toml')
/* --explain <path>: where one file of the tree comes from, for dev's watcher when somebody edits the tree by hand */
if (arg('--explain')) {
  const entry = plan.get(arg('--explain'))
  const from = entry && typeof entry.from === 'string' ? entry.from : null
  console.log(from ? (path.isAbsolute(from) ? path.relative(ROOT, from) : from) : '')
  process.exit(0)
}
/* authenticator apps follow the two-factor module (its build/config.mts) */
const TWO_FACTOR_ON = !c.modules || c.modules['two-factor'] !== false
const check = process.argv.includes('--check')
if (!fs.existsSync(cfg) && !check) {
  const base = Number(D.ports || 54320)
  const id = (c.name || 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const toml = twoFactorToml(fs.readFileSync(path.join(KIT, 'config.toml.template'), 'utf8').replace(/\{\{project_id\}\}/g, id).replace(/\{\{name\}\}/g, c.name || 'Site').replace(/\{\{p\+(\d+)\}\}/g, (m, n) => String(base + Number(n))), TWO_FACTOR_ON)
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(cfg, toml); console.log(`supabase/config.toml written for ${id} on ports ${base}…`)
}
/* [db.seed] sql_paths names what a reset applies: the one line of the site's config the assembler owns */
const seedLine = `sql_paths = [${SEED_PATHS.map((p) => JSON.stringify(p)).join(', ')}]`
const withSeed = (toml: string) => {
  const m = /\[db\.seed\]([\s\S]*?)(?=\n\[|$)/.exec(toml)
  if (!m) throw new Error('assemble: supabase/config.toml has no [db.seed] section — add one (enabled = true, sql_paths) so db reset applies the declaration')
  const block = m[1].replace(/^\s*enabled\s*=.*$/m, 'enabled = true').replace(/^\s*sql_paths\s*=.*$/m, seedLine)
  const fixed = /^\s*sql_paths\s*=/m.test(block) ? block : block.replace(/\s*$/, '\n' + seedLine + '\n')
  return toml.slice(0, m.index) + '[db.seed]' + fixed + toml.slice(m.index + m[0].length)
}

const current = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { assembled: [], sha: {} }
/*
 * EVERY RELATIVE IMPORT IN THE ASSEMBLED TREE MUST RESOLVE — and this is checked over the plan, not
 * the disk, so a tree that would not boot is never written.
 *
 * The edge runtime reads every literal specifier it can see, in a guarded branch or a driver map it
 * will never take, and a specifier naming a file that is not there is not that function failing:
 * it is the WHOLE RUNTIME refusing to boot, which arrives as every call to every function answering
 * `name resolution failed`. That reads exactly like a stack that is not up, and it has now cost two
 * afternoons — once because a module was skipped that a literal dynamic import still named, and once
 * because a function imported a pure helper out of the Typst seam, whose driver map names a 44 MB
 * native binary that is rightly not copied.
 *
 * The assembler is where this belongs: it is what decides which files the tree holds.
 */
const SPEC_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g
function unresolved(plan: Map<any,any>) {
  const bad = []
  for (const [k, v] of plan) {
    if (!/^functions\/.*\.(m?js|m?ts)$/.test(k)) continue
    let text; try { text = v.content.toString('utf8') } catch { continue }
    for (const m of text.matchAll(SPEC_RE)) {
      const spec = m[1] || m[2]
      if (!spec || !spec.startsWith('.')) continue
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(k), spec.split('?')[0]))
      if (plan.has(to) || BUILT.test(to)) continue
      /* a directory import, and an extensionless one, are what Deno does not do anyway */
      bad.push(`${k} → ${spec}`)
    }
  }
  return bad
}

/*
 * THE FUNCTIONS THE GATEWAY MUST LET THROUGH WITHOUT A SUPABASE JWT — a webhook, a Matrix or atproto client, a page's
 * own form — are named by the kit's template (`verify_jwt = false`). A site's config.toml is its own and is written
 * once, so a function added to the kit after it was written was never let through: the gateway answered 401 to every
 * Matrix client and to every payment provider's webhook, before the function ever ran. Each one the tree serves is
 * kept in the site's file here, as [db.seed] is; a section the site wrote itself is left as it is.
 */
const PUBLIC_FUNCTIONS = [...fs.readFileSync(path.join(KIT, 'config.toml.template'), 'utf8').matchAll(/^\[functions\.([a-z0-9-]+)\]\s*\nverify_jwt = false/gm)].map((m) => m[1])
/* AND THE OTHER WAY: the CLI refuses to start a stack whose config names a function that is not in the tree, so the
   section the kit added for one of its own functions goes when the site stops serving it — a module switched off. Only
   the kit's own form is taken back; a section the site wrote with anything else in it is the site's. */
/* every function the kit has, a module folder's among them (openspec: modules-as-packages) */
const KIT_FUNCTIONS = new Set(kitBackend(KIT).functions)
function withPublicFunctions(toml: string) {
  const missing = PUBLIC_FUNCTIONS.filter((fn) => plan.has(`functions/${fn}/index.ts`) && !new RegExp(`^\\[functions\\.${fn}\\]`, 'm').test(toml))
  const unserved = [...toml.matchAll(/^\[functions\.([a-z0-9-]+)\]\nverify_jwt = false[^\n]*\n/gm)].map((m) => m[1]).filter((fn) => KIT_FUNCTIONS.has(fn) && !plan.has(`functions/${fn}/index.ts`))
  let out = toml
  for (const fn of unserved) out = out.replace(new RegExp(`\\n?\\[functions\\.${fn}\\]\\nverify_jwt = false[^\\n]*\\n`), '\n')
  out = out.replace(/\n{3,}/g, '\n\n')
  return { toml: missing.length ? out.trimEnd() + '\n' + missing.map((fn) => `\n[functions.${fn}]\nverify_jwt = false\n`).join('') : out, missing, unserved }
}

const manifest = { assembled: [...plan.keys()].sort(), sha: Object.fromEntries([...plan].map(([k, v]) => [k, sha(v.content)])) }
const migrations = walk(path.join(OUT, 'migrations')).filter((f: string) => f.endsWith('.sql'))

if (check) {
  const bad = []
  for (const [k, v] of plan) { const f = path.join(OUT, k); if (!fs.existsSync(f)) bad.push(`missing ${k}`); else if (sha(fs.readFileSync(f)) !== sha(v.content)) bad.push(`differs ${k} (from ${rel(ROOT, v.from) || v.from})`) }
  for (const k of ['schemas', 'functions']) for (const f of walk(path.join(OUT, k))) { const r = rel(OUT, f); if (!plan.has(r) && !BUILT.test(r) && path.basename(r) !== '.gitkeep') bad.push(`stray ${r} — not from the kit or the site's db/`) }
  for (const u of unresolved(plan)) bad.push(`unresolved ${u} — the edge runtime resolves every literal specifier it sees, so this is the whole runtime refusing to boot, not one function failing`)
  if (migrations.length) bad.push(`supabase/migrations/ holds ${migrations.length} file(s) — nothing reads a migration now: the declaration is supabase/schemas/, and git keeps the history; delete the folder`)
  if (fs.existsSync(cfg) && withSeed(fs.readFileSync(cfg, 'utf8')) !== fs.readFileSync(cfg, 'utf8')) bad.push('config.toml: [db.seed] does not name the declaration, the rows and the seed')
  if (fs.existsSync(cfg) && twoFactorToml(fs.readFileSync(cfg, 'utf8'), TWO_FACTOR_ON) !== fs.readFileSync(cfg, 'utf8')) bad.push('config.toml: [auth.mfa.totp] does not follow the two-factor module')
  if (fs.existsSync(cfg)) for (const fn of withPublicFunctions(fs.readFileSync(cfg, 'utf8')).unserved) bad.push(`config.toml: [functions.${fn}] names a function this site does not serve — the CLI refuses to start the stack`)
  if (fs.existsSync(cfg)) for (const fn of withPublicFunctions(fs.readFileSync(cfg, 'utf8')).missing) bad.push(`config.toml: [functions.${fn}] verify_jwt = false is missing — the gateway refuses its callers before it runs`)
  for (const d of fs.existsSync(path.join(OUT, 'functions')) ? fs.readdirSync(path.join(OUT, 'functions')) : []) { const dir = path.join(OUT, 'functions', d); if (fs.statSync(dir).isDirectory() && !walk(dir).length) bad.push(`stray functions/${d}/ — an empty directory a removed function left`) }
  if (bad.length) { console.error('✖ supabase/ is not what its sources assemble to — run node packages/kit/build/assemble.mjs; the tree is generated, never edited or committed:\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log(`✔ supabase/ assembled: ${kitSchemas.length} kit + ${kitGlue.length} glue + ${siteSchemas.length} site schema file(s)${backend.off.length ? ` (off: ${backend.off.join(', ')})` : ''}, the rows, ${new Set([...plan.keys()].filter((k) => k.startsWith('functions/')).map((k) => k.split('/')[1])).size} function dir(s), the seed`)
  process.exit(0)
}
{
  const u = unresolved(plan)
  if (u.length) { console.error('✖ this tree would not boot — a relative import names a file the plan does not hold:\n  ' + u.join('\n  ')); process.exit(1) }
}
/* write: every planned file, then remove what a previous assembly wrote and this one did not (the migrations it once copied among them) */
let wrote = 0
for (const [k, v] of plan) { const f = path.join(OUT, k); fs.mkdirSync(path.dirname(f), { recursive: true }); if (!fs.existsSync(f) || !fs.readFileSync(f).equals(v.content)) { fs.writeFileSync(f, v.content); wrote++ } }
for (const k of current.assembled || []) if (!plan.has(k) && !BUILT.test(k)) { const f = path.join(OUT, k); if (fs.existsSync(f)) { fs.unlinkSync(f); console.log('  removed ' + k) } }
/* and the directories a removed function leaves empty: the runtime serves a directory as a function, and the run's
   coverage gate counted one (wp-json) that had not existed for a month */
for (const d of fs.existsSync(path.join(OUT, 'functions')) ? fs.readdirSync(path.join(OUT, 'functions')) : []) { const dir = path.join(OUT, 'functions', d); if (fs.statSync(dir).isDirectory() && !walk(dir).length) { fs.rmSync(dir, { recursive: true }); console.log('  removed functions/' + d + '/ (empty)') } }
const migDir = path.join(OUT, 'migrations')
if (fs.existsSync(migDir) && !walk(migDir).length) fs.rmSync(migDir, { recursive: true })
if (walk(migDir).length) console.warn(`  ! supabase/migrations/ still holds ${walk(migDir).length} file(s) nothing reads — delete the folder (git keeps the history); --check refuses it`)
{ const t = fs.readFileSync(cfg, 'utf8'); const u = withSeed(t); if (u !== t) { fs.writeFileSync(cfg, u); console.log('  config.toml: [db.seed] names the declaration, the rows and the seed') } }
{ const t = fs.readFileSync(cfg, 'utf8'); const u = twoFactorToml(t, TWO_FACTOR_ON); if (u !== t) { fs.writeFileSync(cfg, u); console.log('  config.toml: [auth.mfa.totp] follows the two-factor module (' + (TWO_FACTOR_ON ? 'on' : 'off') + ')') } }
{ const { toml, missing, unserved } = withPublicFunctions(fs.readFileSync(cfg, 'utf8')); if (missing.length || unserved.length) { fs.writeFileSync(cfg, toml); if (missing.length) console.log(`  config.toml: the gateway lets ${missing.join(', ')} through without a Supabase JWT, as the kit's template does`); if (unserved.length) console.log(`  config.toml: ${unserved.join(', ')} taken out — this site does not serve them`) } }
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
console.log(`supabase/ ← the kit's data layer + ${D.schemas}, ${D.rows}, ${D.functions}, ${D.seed}: ${plan.size} file(s), ${wrote} written`)
