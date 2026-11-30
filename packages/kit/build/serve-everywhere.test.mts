/*
 * EVERY FUNCTION STARTS THROUGH serve() (openspec: two-factor-auth). The caller check that makes two-step sign-in hold on
 * the server — and the one answer, 403 two_factor_required, that a refused request leaves with — lives in
 * _shared/serve.ts and _shared/lib.ts; a function that called Deno.serve itself would step round both without a word.
 * So none may: every function folder's index.ts, the kit's and every module's, calls serve() exactly once and Deno.serve
 * never.
 *
 *   node --import=./build/workspace-ts.mjs build/serve-everywhere.test.mts
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = fileURLToPath(new URL('..', import.meta.url))
const entries: string[] = []
const fnDir = path.join(KIT, 'supabase/functions')
for (const d of fs.readdirSync(fnDir)) if (!d.startsWith('_') && fs.existsSync(path.join(fnDir, d, 'index.ts'))) entries.push(path.join(fnDir, d, 'index.ts'))
for (const m of fs.readdirSync(path.join(KIT, 'modules'))) {
  const dir = path.join(KIT, 'modules', m, 'functions')
  if (fs.existsSync(dir)) for (const d of fs.readdirSync(dir)) if (fs.existsSync(path.join(dir, d, 'index.ts'))) entries.push(path.join(dir, d, 'index.ts'))
}
const bad: string[] = []
for (const f of entries) {
  const s = fs.readFileSync(f, 'utf8')
  const rel = path.relative(KIT, f)
  /* an entry that is only another function's entry (a second address for the same function) is that one's */
  const only = s.replace(/\/\*[\s\S]*?\*\//g, '').trim()
  if (/^import '\.\.\/[a-z0-9-]+\/index\.ts';?$/.test(only)) continue
  if (/\bDeno\.serve\(/.test(s)) bad.push(`${rel}: calls Deno.serve itself — start it with serve() from _shared/serve.ts`)
  else if ((s.match(/^\s*serve\(/gm) || []).length !== 1) bad.push(`${rel}: starts serve() ${(s.match(/^\s*serve\(/gm) || []).length} times, not once`)
  else if (!/import \{ serve \} from '(\.\.\/_shared|@pk\/core)\/serve\.ts'/.test(s)) bad.push(`${rel}: serve() is not the shared one`)
}
if (bad.length) { console.log('✖ serve-everywhere:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log(`✔ serve-everywhere: ${entries.length} functions, every one started through serve()`)
