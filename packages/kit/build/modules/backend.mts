/*
 * WHAT A SWITCH TAKES AWAY ON THE SERVER (openspec: module-switch-removes-backend).
 *
 * Every schema file, every Edge Function, every file of rows and of seed under packages/kit/supabase is owned by
 * exactly one module, or by `core` — what every site has and nothing switches off: accounts, content, the ledger,
 * the admin, comments, analytics. A module's own are named in its manifest (`owns.schema`, `owns.functions`, in
 * kit.mjs); core's are named here. Whatever joins two modules is owned by both and is there only while both are on:
 *
 *   supabase/schemas/glue/<a>+<b>.sql   a trigger on the other's table, a key across the two, the reading of one
 *                                       module's tables that another module's function asks for. `core` may be one
 *                                       of the two — glue a module shares with every site — and the glue loads after
 *                                       every module's file, so what it declares again replaces the answer-nothing
 *                                       version the asking module declares for a site without the other.
 *   supabase/data/<owner>.sql           a module's rows (or a glue's, named <a>+<b>), after the kit's data.sql
 *   supabase/seed/<owner>.sql           a module's part of the local seed, after the kit's seed.sql
 *   GLUE_FUNCTIONS below                a function that needs two modules to have anything to serve
 *
 * `backendFor` is what `assemble` copies for a site: core, every module that is on, and every glue whose owners
 * are all on. `ownership` is what the manifests check holds the tree to: a file nobody owns, or two modules both
 * claim, is refused by name, so a module switched off can never leave something of itself behind.
 *
 * Switching a module off removes its behaviour, never its data: a database that holds a disabled module's tables
 * keeps them (plan.mjs reads `kitTables` for which tables those are), and `platformkit module drop <key>` is the one
 * way to remove them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOn, type Modules, type Switches } from './manifest.mjs'
import { kitFolderBackend, MODULE_DIRS, KIT_MODULES_DIR } from './folders.mjs'
/* the module folders are read when the kit's list is: imported here so the backend never sees a folder module half-loaded */
import './kit.mjs'

export const KIT_SUPABASE = fileURLToPath(new URL('../../supabase/', import.meta.url))

/* what every site has */
export const CORE: { schema: string[], functions: string[] } = {
  schema: [
    '10-foundation.sql', '12-compiled.sql', '12-content.sql', '13-search.sql', '14-audience.sql', '15-library.sql',
    '30-analytics.sql', '40-commerce.sql', '44-commitments.sql', '45-repricings.sql', '46-checkouts.sql', '47-admissions.sql', '87-api-rate.sql', '97-comments.sql', '98-achievements.sql', '99-reactions.sql',
  ],
  functions: [
    'admin', 'admissions', 'bug-report', 'confirm-checkout', 'content', 'create-checkout-session', 'images', 'ingest', 'media-captions', 'media-durations', 'payment-provider-webhook',
    'push-catalog', 'reader-content', 'share-image', 'stripe-webhook',
  ],
}

/* a function with nothing to serve unless every module named is on */
export const GLUE_FUNCTIONS: Record<string, string[]> = {
  /* the store served as Shopify's Storefront API: the store's offers, behind the api module's keys and its carts */
  'storefront-api': ['api', 'store'],
}

const sqlIn = (dir: string): string[] => fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : []
/* the owners a glue's name says, or null where it is not a glue's name */
export const glueOwners = (name: string): string[] | null => { const parts = name.replace(/\.sql$/, '').split('+'); return parts.length > 1 ? parts : null }

/* every file of the kit's backend, as names */
/* every file of the kit's backend, as names, with where each comes from: the old layout under supabase/, or a
   module's own folder (openspec: modules-as-packages). A name in both is refused: one file, one place. */
export type BackendKind = 'schema' | 'glue' | 'rows' | 'seed' | 'functions'
export interface BackendFiles { schema: string[], glue: string[], rows: string[], seed: string[], functions: string[], sources: Record<BackendKind, Record<string, string>>, shared: Record<string, string> }
export function kitBackend(kit = KIT_SUPABASE): BackendFiles {
  const fnDir = path.join(kit, 'functions')
  const old: Record<BackendKind, string[]> = {
    schema: sqlIn(path.join(kit, 'schemas')),
    glue: sqlIn(path.join(kit, 'schemas', 'glue')),
    rows: sqlIn(path.join(kit, 'data')),
    seed: sqlIn(path.join(kit, 'seed')),
    functions: fs.existsSync(fnDir) ? fs.readdirSync(fnDir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('_')).map((e) => e.name).sort() : [],
  }
  const at: Record<BackendKind, string> = { schema: path.join(kit, 'schemas'), glue: path.join(kit, 'schemas', 'glue'), rows: path.join(kit, 'data'), seed: path.join(kit, 'seed'), functions: fnDir }
  const folders = kitFolderBackend()
  const sources = { schema: {}, glue: {}, rows: {}, seed: {}, functions: {} } as Record<BackendKind, Record<string, string>>
  for (const kind of Object.keys(old) as BackendKind[]) {
    for (const n of old[kind]) sources[kind][n] = path.join(at[kind], n)
    for (const [n, src] of Object.entries(folders[kind])) {
      if (sources[kind][n]) throw new Error(`${kind} ${n} is in both ${sources[kind][n]} and ${src}: a moved file leaves the old layout`)
      sources[kind][n] = src
    }
  }
  const names = (k: BackendKind) => Object.keys(sources[k]).sort()
  return { schema: names('schema'), glue: names('glue'), rows: names('rows'), seed: names('seed'), functions: names('functions'), sources, shared: folders.sharedByModule }
}

/*
 * WHO OWNS WHAT, and every way that can be wrong: a file nobody claims, a file two claim, a glue or a rows file
 * naming a module nobody declares, a claim on a file that is not there. `modules` is the manifests as moduleSet
 * reads them (a Map of key → manifest).
 */
export function ownership(modules: Modules, kit = KIT_SUPABASE): { schema: Map<string, string[]>, functions: Map<string, string[]>, files: BackendFiles, faults: string[] } {
  const files = kitBackend(kit)
  const faults: string[] = []
  const known = (k: string) => k === 'core' || modules.has(k)
  const schema = new Map<string, string[]>(), functions = new Map<string, string[]>()
  const claim = (map: Map<string, string[]>, what: string, name: string, owner: string[]) => {
    if (map.has(name)) faults.push(`${what} ${name} is claimed by both ${map.get(name)!.join('+')} and ${owner.join('+')}`)
    else map.set(name, owner)
  }
  for (const f of CORE.schema) claim(schema, 'schema file', f, ['core'])
  for (const f of CORE.functions) claim(functions, 'function', f, ['core'])
  for (const [f, owners] of Object.entries(GLUE_FUNCTIONS)) claim(functions, 'function', f, owners)
  /* a site's own module brings its backend from its own folder, which the site assembles with its own schema: it claims nothing here */
  const sites = (k: string) => { const d = MODULE_DIRS.get(k); return !!d && !d.startsWith(KIT_MODULES_DIR) }
  for (const m of modules.values()) {
    if (sites(m.key)) continue
    for (const f of m.owns.schema || []) claim(schema, 'schema file', f, [m.key])
    for (const f of m.owns.functions || []) claim(functions, 'function', f, [m.key])
  }
  for (const f of files.schema) if (!schema.has(f)) faults.push(`schema file ${f} is owned by no module — name it in a manifest's owns.schema, or in CORE (build/modules/backend.mjs)`)
  for (const f of files.functions) if (!functions.has(f)) faults.push(`function ${f} is owned by no module — name it in a manifest's owns.functions, or in CORE (build/modules/backend.mjs)`)
  for (const [f, o] of schema) if (!files.schema.includes(f)) faults.push(`${o.join('+')} claims schema file ${f}, which is not in supabase/schemas/`)
  for (const [f, o] of functions) if (!files.functions.includes(f)) faults.push(`${o.join('+')} claims function ${f}, which is not in supabase/functions/`)
  for (const o of Object.values(GLUE_FUNCTIONS)) for (const k of o) if (!known(k)) faults.push(`GLUE_FUNCTIONS names \`${k}\`, which no manifest declares`)
  const named = (dir: string, f: string, { glue }: { glue: boolean }) => {
    const owners = glueOwners(f) || (glue ? null : [f.replace(/\.sql$/, '')])
    if (!owners) { faults.push(`${dir}/${f} is not named for the two (or more) modules it joins: <a>+<b>.sql`); return }
    for (const k of owners) if (!known(k)) faults.push(`${dir}/${f} names \`${k}\`, which no manifest declares`)
    if (owners.length > 1 && new Set(owners).size !== owners.length) faults.push(`${dir}/${f} names one module twice`)
    if (owners.length > 1 && owners.every((k) => k === 'core')) faults.push(`${dir}/${f} joins core to itself — it belongs in a core file`)
  }
  for (const f of files.glue) named('schemas/glue', f, { glue: true })
  for (const f of files.rows) named('data', f, { glue: false })
  for (const f of files.seed) named('seed', f, { glue: false })
  return { schema, functions, files, faults }
}

/*
 * WHAT A SITE'S SWITCHES ASSEMBLE: core, the modules that are on, the glue whose owners are all on. A module that
 * is on and requires one that is off has no consistent backend at all (its schema builds on the other's), so it is
 * refused here rather than written out half-made.
 */
export function backendFor(modules: Modules, switches: Switches = {}, kit = KIT_SUPABASE) {
  const own = ownership(modules, kit)
  if (own.faults.length) throw new Error('the backend has files no module owns, or owns twice:\n  ' + own.faults.join('\n  '))
  const on = (k: string): boolean => k === 'core' || (modules.has(k) && isOn(k, switches))
  for (const m of modules.values()) if (on(m.key)) for (const r of m.requires) if (!on(r.module)) {
    throw new Error(`the ${m.key} module is on and requires ${r.module}, which is off — ${r.why || `${m.key} cannot work without it`}. Switch ${r.module} on, or ${m.key} off.`)
  }
  const all = (owners: string[] | null | undefined): boolean => !!owners && owners.every(on)
  return {
    on,
    off: [...modules.keys()].filter((k) => !on(k)),
    schema: own.files.schema.filter((f) => all(own.schema.get(f))),
    glue: own.files.glue.filter((f) => all(glueOwners(f))),
    rows: own.files.rows.filter((f) => all(glueOwners(f) || [f.replace(/\.sql$/, '')])),
    seed: own.files.seed.filter((f) => all(glueOwners(f) || [f.replace(/\.sql$/, '')])),
    functions: own.files.functions.filter((f) => all(own.functions.get(f))),
    sources: own.files.sources,
    shared: Object.fromEntries(Object.entries(own.files.shared).filter(([k]) => on(k))),
  }
}

/* every schema file of the kit, wherever it lives (the old layout or a module's folder), as the name a reader knows it by —
   a glue file as glue/<a>+<b>.sql — and its path on disk */
export function kitSchemaFiles(kit = KIT_SUPABASE): Array<{ name: string, path: string }> {
  const b = kitBackend(kit)
  return [...b.schema.map((n) => ({ name: n, path: b.sources.schema[n] })), ...b.glue.map((n) => ({ name: 'glue/' + n, path: b.sources.glue[n] }))]
}

/* the functions a schema leaves for the site to declare again: marked `-- site hook` on the line above
   (openspec: scored-quizzes-belong-to-sites) */
export const siteHooks = (sql: string): Set<string> => new Set([...String(sql).matchAll(/^-- site hook\s*\nCREATE OR REPLACE FUNCTION "public"\."([a-z_][a-z0-9_]*)"/gm)].map((m) => m[1]))

/* the tables a schema file declares */
export const tablesIn = (sql: string): string[] => [...String(sql).matchAll(/CREATE TABLE (?:IF NOT EXISTS )?"?public"?\."?([a-z_][a-z0-9_]*)"?/gi)].map((m) => m[1])

/*
 * EVERY TABLE THE KIT DECLARES, by owner, whether or not a site has the module on: what a plan keeps rather than
 * drops when a module is switched off, and what `module drop` takes away.
 */
export function kitTables(modules: Modules, kit = KIT_SUPABASE): Map<string, string[]> {
  const own = ownership(modules, kit)
  const out = new Map<string, string[]>()
  const add = (owners: string[], file: string) => { for (const t of tablesIn(fs.readFileSync(file, 'utf8'))) out.set(t, owners) }
  for (const f of own.files.schema) add(own.schema.get(f) || [], own.files.sources.schema[f])
  for (const f of own.files.glue) add(glueOwners(f) || [], own.files.sources.glue[f])
  return out
}

/* the name of every table any kit schema or glue file declares, whatever a site has on */
export function kitDeclaredTables(kit = KIT_SUPABASE): Set<string> {
  const files = kitBackend(kit)
  return new Set([...files.schema.map((f) => files.sources.schema[f]), ...files.glue.map((f) => files.sources.glue[f])]
    .flatMap((f) => tablesIn(fs.readFileSync(f, 'utf8'))))
}
