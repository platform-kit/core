/*
 * EVERY EDGE FUNCTION FITS WHAT SUPABASE'S SERVERS WILL BUNDLE (openspec: function-upload-budget).
 *
 * The walk is pinned on a fixture to the CLI's own rules — a comment naming a file uploads it, a type import
 * uploads it, an import with options after the path does not — and then every function the site under test
 * assembles is measured against the budget, so a change that grows one past it fails here and not at a deploy.
 *
 *   node --import ./packages/kit/build/workspace-ts.mjs packages/kit/build/function-uploads.test.mts   (from a site)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { uploadOf, uploads, BUDGET, mb } from './function-uploads.mjs'

let pass = 0, fail = 0
const ok = (name: string, cond: unknown, detail = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + name + (detail ? ' — ' + detail : '')) } }
console.log('\nEVERY EDGE FUNCTION FITS WHAT SUPABASE WILL BUNDLE\n')

/* the walk, on a fixture */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-uploads-'))
const w = (f: string, s: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s) }
w('fn/index.ts', "import { a } from '../_shared/a.ts'\nimport type { T } from '../_shared/types.ts'\n/* we export the rows to './commented.json' */\nconst m = await import('../_shared/lazy.ts')\nconst j = await import('../_shared/opts.json', { with: { type: 'json' } })\nimport x from 'npm:left-out@1'\n")
w('_shared/a.ts', "export { b } from './b.ts'\nexport const a = 1\n")
w('_shared/b.ts', 'export const b = 2\n')
w('_shared/types.ts', 'export type T = 1\n')
w('fn/commented.json', '{}')
w('_shared/lazy.ts', 'export const l = 1\n')
w('_shared/opts.json', '{}')
const got = [...uploadOf(path.join(dir, 'fn/index.ts')).files.keys()].map((f) => path.relative(dir, f)).sort()
ok('a re-export is followed', got.includes('_shared/b.ts'), got.join(', '))
ok('a type import is uploaded, as the CLI does', got.includes('_shared/types.ts'))
ok('a path named in a comment after "export" is uploaded, as the CLI does', got.includes('fn/commented.json'))
ok('a plain dynamic import is uploaded', got.includes('_shared/lazy.ts'))
ok('a dynamic import with options after the path is not, as the CLI does not', !got.includes('_shared/opts.json'))
ok('a package is not a file', !got.some((f) => f.includes('left-out')))
fs.rmSync(dir, { recursive: true, force: true })

/* the site's own functions */
const fns = path.join(process.cwd(), 'supabase', 'functions')
if (!fs.existsSync(fns)) console.log('  — no supabase/functions here (a site with no backend): only the walk was checked')
else {
  const all = uploads(fns)
  ok('there are functions to measure', all.length > 0)
  for (const u of all) ok(`${u.name} uploads ${mb(u.bytes)}, within ${mb(BUDGET)}`, u.bytes <= BUDGET, u.largest.map(([f, n]) => `${f} ${mb(n)}`).join(', '))
  if (all[0]) console.log(`  largest: ${all[0].name} ${mb(all[0].bytes)} of ${mb(BUDGET)}`)
}

console.log(`\nfunction-uploads: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
