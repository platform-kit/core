/*
 * A SITE'S BUILT PAGES RUN, WITH THE KIT AS A WORKSPACE AND AS AN INSTALL. Run in a site's folder against its end-to-end
 * stack:
 *   platformkit test --e2e --only <site> --run packages/kit/build/site-pages-run.e2e.mts
 *
 * The site is built as its deploy builds it, served as files, and every page it wrote is opened in a browser: the app
 * must take the page over with no page error, no hydration mismatch and no interface string read before its words.
 * Then again with the kit as an installed kit has it: every TypeScript file of the kit with its compiled JavaScript
 * beside it. The two differ in which file a bare import reaches (an install's `./strings.js` is the compiled file, a
 * workspace's is the source), and a build once passed as a workspace and drew every production page blank.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import { chromium } from 'playwright'
import { context as browserContext } from './browser.mjs'

const site = process.cwd()
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(site, 'dist')

function build(label: string) {
  const r = spawnSync('npx', ['platformkit', 'build'], { cwd: site, encoding: 'utf8', maxBuffer: 1 << 28,
    env: { ...process.env, CONTENT_STORE: 'cloud', RENDER_API_KEY: '', NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=8192'].filter(Boolean).join(' ') } })
  if (r.status !== 0) { console.log(((r.stdout || '') + (r.stderr || '')).split('\n').slice(-40).join('\n')); throw new Error(`${label}: the build exited ${r.status}`) }
}

/* the built site as a static host serves it: the file, /x → /x/index.html, and the app's shell for an address with no file */
function serve(): Promise<{ origin: string; close: () => void }> {
  const file = (p: string) => { try { const f = path.join(dist, p); return fs.statSync(f).isFile() ? f : null } catch { return null } }
  const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname)
    const f = file(p) || file(path.join(p, 'index.html')) || (path.extname(p) ? null : file('/shell.html'))
    if (!f) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f))
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ origin: `http://127.0.0.1:${(server.address() as any).port}`, close: () => server.close() })))
}

async function pagesRun(label: string) {
  const pages: string[] = []
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory() && e.name !== 'assets' && !e.name.startsWith('_')) walk(p)
    else if (e.name === 'index.html') pages.push('/' + path.relative(dist, d).split(path.sep).join('/'))
  } }
  walk(dist)
  const { origin, close } = await serve()
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
  const bad: string[] = []
  try {
    for (const p of pages.map((x) => x.replace(/\/$/, '') || '/')) {
      const ctx = await browserContext(browser); const page = await ctx.newPage(); const msgs: string[] = []
      page.on('console', (m) => { if (/hydrat|mismatch|\[strings\]/i.test(m.text())) msgs.push(m.text().slice(0, 200)) })
      page.on('pageerror', (e) => msgs.push('page error: ' + String(e.message).slice(0, 200)))
      await page.goto(origin + p, { waitUntil: 'load' }).catch((e) => msgs.push('could not open: ' + e.message))
      const mounted = await page.waitForFunction(() => (document.getElementById('app') as any)?.__vue_app__, null, { timeout: 20000 }).then(() => true, () => false)
      await page.waitForTimeout(500)
      if (!mounted || msgs.length) bad.push(`${p}${mounted ? '' : ' (not taken over)'} ${msgs.join(' | ')}`)
      await ctx.close()
    }
  } finally { await browser.close(); close() }
  if (bad.length) { console.error(`FAIL  ${label}: ${bad.length} of ${pages.length} pages:\n  ` + bad.slice(0, 20).join('\n  ')); return false }
  console.log(`PASS  ${label}: every one of ${pages.length} pages runs`)
  return true
}

/* the kit as an install has it: each TypeScript file's JavaScript beside it (build/compile.mjs does the same with tsc) */
function compileBeside(): string[] {
  const made: string[] = []
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'functions' || e.name === 'fixtures' || e.name.startsWith('.')) continue
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.m?ts$/.test(e.name) && !/\.d\.m?ts$/.test(e.name)) {
      const out = p.replace(/\.mts$/, '.mjs').replace(/\.ts$/, '.js')
      if (fs.existsSync(out)) continue
      fs.writeFileSync(out, transformSync(fs.readFileSync(p, 'utf8'), { loader: 'ts', format: 'esm', target: 'esnext' }).code)
      made.push(out)
    }
  } }
  for (const d of ['src', 'vite', 'modules', 'build', 'theme/src', 'bin']) if (fs.existsSync(path.join(KIT, d))) walk(path.join(KIT, d))
  return made
}

let ok = true
build('as a workspace')
ok = (await pagesRun('as a workspace')) && ok
const made = compileBeside()
try {
  build('as an install')
  ok = (await pagesRun('as an install')) && ok
} finally { for (const f of made) fs.rmSync(f, { force: true }) }
process.exit(ok ? 0 : 1)
