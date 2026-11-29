/*
 * WHAT EACH EDGE FUNCTION UPLOADS, measured the way the Supabase CLI decides it (openspec: function-upload-budget).
 *
 * Without Docker — a host such as Render — `supabase functions deploy` bundles on Supabase's servers, and those
 * refuse a function over 5 MB with a 413 that names no function ("Function source code exceeds the maximum
 * deployment size"). What is uploaded is not what Deno would load: the CLI walks the entrypoint with one regular
 * expression over every file it reaches, comments and JSON included (supabase/cli pkg/function/deno.go,
 * `importPathPattern`), following every quoted path after the word import or export that begins ./, ../ or / and has
 * an extension. This module walks the same way, so the number is the CLI's, and the deploy refuses — naming the
 * function and its size — before Supabase does. The budget sits under the 5 MB, since the server's count runs above
 * the files' own bytes (projects were refused at 4.64 and 4.73 MB of source).
 */
import fs from 'node:fs'
import path from 'node:path'

export const BUDGET = 4_400_000
const PATTERN = /(?:import|export)\s+(?:type\s+)?(?:{[^{}]+}|.*?)\s*(?:from)?\s*['"](.*?)['"]|import\(\s*['"](.*?)['"]\)/gi

/* the files the CLI would upload for one entrypoint, with their sizes */
export function uploadOf(entry: string): { files: Map<string, number>; bytes: number } {
  const files = new Map<string, number>()
  const queue = [path.resolve(entry)]
  while (queue.length) {
    const cur = queue.pop() as string
    if (files.has(cur)) continue
    let text: string
    try { text = fs.readFileSync(cur, 'utf8') } catch { continue }   /* the CLI warns and goes on */
    files.set(cur, Buffer.byteLength(text))
    for (const m of text.matchAll(PATTERN)) {
      const mod = (m[1] || m[2] || '').trim()
      if (!path.extname(mod)) continue
      if (mod.startsWith('./') || mod.startsWith('../')) queue.push(path.normalize(path.join(path.dirname(cur), mod)))
      else if (mod.startsWith('/')) queue.push(path.normalize(mod))
    }
  }
  let bytes = 0
  for (const n of files.values()) bytes += n
  return { files, bytes }
}

/* every function under a functions directory: its upload, largest first */
export function uploads(functionsDir: string): Array<{ name: string; bytes: number; largest: Array<[string, number]> }> {
  const out = []
  for (const d of fs.readdirSync(functionsDir, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_')) continue
    const entry = ['index.ts', 'index.mts', 'index.js'].map((f) => path.join(functionsDir, d.name, f)).find((f) => fs.existsSync(f))
    if (!entry) continue
    const { files, bytes } = uploadOf(entry)
    const largest = [...files].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n]) => [path.relative(functionsDir, f), n] as [string, number])
    out.push({ name: d.name, bytes, largest })
  }
  return out.sort((a, b) => b.bytes - a.bytes)
}

export const over = (functionsDir: string, budget = BUDGET) => uploads(functionsDir).filter((u) => u.bytes > budget)
export const mb = (n: number) => (n / 1_000_000).toFixed(2) + ' MB'
