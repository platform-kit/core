/*
 * A SITE'S PRODUCTION BUILD LEAVES NO ADDRESS EMPTY. Run in a site's folder against its end-to-end stack:
 *   platformkit test --e2e --only <site> --run packages/kit/build/site-build-pages.e2e.mjs
 * It builds the site as its deploy does (CONTENT_STORE=cloud: the rows exported first, then the content, the bundle and
 * the site steps, the prerender among them) and then requires every address in the sitemap to have a non-empty page.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const site = process.cwd()
const build = spawnSync('npx', ['platformkit', 'build'], { cwd: site, env: { ...process.env, CONTENT_STORE: 'cloud', RENDER_API_KEY: '', NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=6144'].filter(Boolean).join(' ') }, encoding: 'utf8' })
const out = (build.stdout || '') + (build.stderr || '')
/* the whole build log, kept beside the run's own (node_modules/.cache/platformkit/e2e) for a failure the excerpt does not explain */
try { const dir = path.join(site, '..', '..', '..', 'node_modules', '.cache', 'platformkit', 'e2e'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, path.basename(site) + '.build.log'), out) } catch {}
for (const line of out.split('\n')) if (/prerender|routes? |every route|could not be baked|content-export/i.test(line)) console.log('  build: ' + line.trim())
if (build.status !== 0) { console.log(out.split('\n').slice(-40).join('\n')); console.error(`FAIL  the build exited ${build.status}`); process.exit(1) }

const dist = path.join(site, 'dist')
const sitemap = path.join(dist, 'sitemap.xml')
if (!fs.existsSync(sitemap)) { console.log(out.split('\n').slice(-40).join('\n')); console.error('FAIL  no sitemap.xml: the site has no public address to list its pages'); process.exit(1) }
const routes = [...fs.readFileSync(sitemap, 'utf8').matchAll(/<loc>[^<]*?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/')
const fileOf = (r) => (r === '/' ? path.join(dist, 'index.html') : path.join(dist, r.replace(/^\//, ''), 'index.html'))
const sizeOf = (f) => { try { return fs.statSync(f).size } catch { return -1 } }
const empty = routes.filter((r) => sizeOf(fileOf(r)) <= 0)
for (const r of routes.filter((x) => /\/content\/articles\//.test(x))) console.log(`  ${r}: ${sizeOf(fileOf(r))} bytes${/data-prerendered=/.test(fs.readFileSync(fileOf(r), 'utf8')) ? ', baked' : ', shell'}`)
if (empty.length) { console.error(`FAIL  ${empty.length} of ${routes.length} addresses have no page:\n  ` + empty.join('\n  ')); process.exit(1) }
console.log(`PASS  every one of ${routes.length} addresses in the sitemap has a page`)
