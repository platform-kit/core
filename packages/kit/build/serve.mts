/*
 * platformkit serve [--dist <folder>] [--port <n>] (openspec: serve-with-nginx): the build, served by nginx exactly as
 * production serves it — the configuration made from the build's own dist/_redirects. A platform runs it as its start
 * command, with the port in PORT; a developer runs it after `platformkit build` to see the production result. nginx is
 * the one on the path, else the pinned one (Linux), else the official image in Docker (a developer's machine).
 *
 * --write-config <file> [--root <dir>] writes the configuration alone and exits: the image's (build/nginx-docker.mts),
 * with the port left as ${PORT} for the official image to fill when it starts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { findNginx, startNginx, servedRules, nginxConfig } from './nginx.mjs'
import { servedHeaders } from './headers.mjs'
import { fillRedirects, PLACEHOLDER } from './rewrites.mjs'

const args = process.argv.slice(2)
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const dist = path.resolve(opt('--dist') || 'dist')
const port = Number(opt('--port') || process.env.PORT || 8080)
const out = opt('--write-config')
if (out) {
  try {
    const address = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
    const rules = servedRules(dist).map((r) => ({ ...r, to: fillRedirects(r.to, address) }))
    if (rules.some((r) => r.to.startsWith(PLACEHOLDER))) throw new Error('the rules reach the backend, and neither SUPABASE_URL nor VITE_SUPABASE_URL is set')
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
    fs.writeFileSync(out, nginxConfig({ rules, root: opt('--root') || dist, backend: '', port: '${PORT}', headers: servedHeaders(dist) }))
    console.log('› nginx configuration written to ' + out)
    process.exit(0)
  } catch (e: any) { console.error('✖ ' + e.message); process.exit(1) }
}
try {
  const nginx = await findNginx(process.cwd())
  const s = startNginx({ dist, port, nginx })
  console.log(`› serving ${path.relative(process.cwd(), dist) || '.'} at ${s.url} (nginx ${nginx.kind === 'docker' ? 'in Docker' : nginx.kind === 'pinned' ? 'pinned in .platformkit/bin' : 'on the path'})`)
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { s.stop(); process.exit(0) })
  s.child.on('exit', (code: number | null) => process.exit(code ?? 0))
} catch (e: any) { console.error('✖ ' + e.message); process.exit(1) }
