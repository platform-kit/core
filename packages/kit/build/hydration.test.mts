/*
 * EVERY WRITTEN PAGE IS TAKEN OVER AS WRITTEN (openspec: static-rendering). The site is built with Vue's mismatch details
 * on, every route is rendered by the server (build/prerender.mts) into a folder of its own, and each page is opened in a
 * browser: a hydration mismatch, a page error, or a page the app did not take over fails, naming the page and what
 * differed. A mismatch is a page the browser drew differently from the server — a class, a section, a whole page lost.
 *
 * Run from a site's root. Slow (a full build): it runs where the build's own checks run, not on every save.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build, preview } from 'vite'
import { launch, context } from './browser.mjs'

const ROOT = process.cwd()
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-hydration-'))
/* by the name the build's step runs it under (build/steps/prerender.mts: prerender.mjs), never the .mts: a guard that
   compared the two once made the step write nothing while this test, running the .mts, passed */
const PRERENDER = fileURLToPath(new URL('./prerender.mjs', import.meta.url))

try {
  await build({ root: ROOT, logLevel: 'warn', define: { __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'true' }, build: { outDir: OUT, emptyOutDir: true, minify: false } })
  const r = spawnSync(process.execPath, [PRERENDER], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, PRERENDER_DIST: OUT, SHARE_IMAGES: '0' } })
  assert.equal(r.status, 0, 'the server render ran')

  /* every page the render wrote, at the address it was written for */
  const files: string[] = []
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === 'index.html') files.push(p) } }
  walk(OUT)
  const routes = [...new Set(files.map((f) => (fs.readFileSync(f, 'utf8').match(/data-prerendered="([^"]*)"/) || [])[1]).filter(Boolean) as string[])].sort()
  assert.ok(routes.length > 0, 'the render wrote pages')

  const server: any = await preview({ root: ROOT, build: { outDir: OUT }, preview: { port: 0, host: '127.0.0.1', open: false }, logLevel: 'silent' })
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '')
  const browser = await launch()
  const bad: string[] = []
  try {
    const ctx = await context(browser, { viewport: { width: 1280, height: 900 } })
    for (const route of routes) {
      const page = await ctx.newPage()
      const found: string[] = []
      const pending: Promise<void>[] = []
      /* the warning names its nodes as handles: each is described (tag, class, its parent) so the failure says where */
      page.on('console', (m: any) => {
        const t = m.text()
        if (!/Hydration .*mismatch/i.test(t) || /completed/i.test(t)) return
        pending.push((async () => {
          const parts = await Promise.all(m.args().map((h: any) => h.evaluate((x: any) => {
            if (!x || typeof x !== 'object' || !('nodeType' in x)) return typeof x === 'string' ? x : ''
            const el = (n: any) => n ? n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).join('.') : '') : '?'
            if (x.nodeType === 1) return '<' + el(x) + '> in <' + el(x.parentElement) + '>'
            return (x.nodeType === 8 ? 'comment' : 'text ' + JSON.stringify(String(x.data).slice(0, 40))) + ' in <' + el(x.parentElement) + '>'
          }).catch(() => '')))
          found.push(parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').replace(/ Note: this mismatch.*$/, '').slice(0, 400))
        })())
      })
      page.on('pageerror', (e: any) => found.push('page error: ' + String(e.message).slice(0, 200)))
      /* with its trailing slash: the preview answers /x with the root index.html, a host answers it with x/index.html */
      await page.goto(origin + (route === '/' ? '/' : route + '/'), { waitUntil: 'networkidle' })
      await page.waitForTimeout(300)
      await Promise.all(pending)
      const taken = await page.evaluate(() => { const a: any = document.getElementById('app'); return !!(a && a.__vue_app__ && a.children.length) })
      if (!taken) found.push('the app did not take the page over')
      for (const f of new Set(found)) bad.push(`${route}: ${f}`)
      await page.close()
    }
    await ctx.close()
  } finally {
    await browser.close()
    await server.close()
  }
  assert.deepEqual(bad, [], `${bad.length} problem(s) taking written pages over:\n  ${bad.join('\n  ')}`)
  console.log(`hydration: ${routes.length} written pages taken over as written`)
} finally {
  fs.rmSync(OUT, { recursive: true, force: true })
}
process.exit(0)
