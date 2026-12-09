/* run inside a plain Linux container by nginx.test.mts: install the pinned nginx into a fresh project, serve a stand-in
   build with it, check it; then a download that does not match its checksum installs nothing */
import fs from 'node:fs'
import path from 'node:path'
import { installNginx, startNginx, checkServed, freePort, PINNED } from './nginx.mjs'
const project = fs.mkdtempSync('/tmp/project-'), dist = path.join(project, 'dist')
fs.mkdirSync(path.join(dist, 'pricing'), { recursive: true })
fs.writeFileSync(path.join(dist, 'index.html'), '<html data-prerendered>home</html>')
fs.writeFileSync(path.join(dist, 'pricing', 'index.html'), '<html data-prerendered>pricing</html>')
fs.writeFileSync(path.join(dist, 'shell.html'), '<html>shell</html>')
fs.writeFileSync(path.join(dist, '_redirects'), '/* /shell.html 200\n')
const out: any = { user: process.getuid?.() }
try {
  const n = await installNginx(project, { log: () => {} })
  out.kind = n.kind
  const port = await freePort()
  const s = startNginx({ dist, port, nginx: n, project, stdio: 'ignore' })
  try { out.faults = await checkServed(s.url, dist) } finally { s.stop() }
} catch (e: any) { out.error = e.message }
const bad = fs.mkdtempSync('/tmp/bad-')
try { await installNginx(bad, { log: () => {}, fetcher: (async () => new Response('not the package')) as any }); out.bad = 'installed' }
catch (e: any) { out.bad = e.message; out.badEmpty = !fs.existsSync(path.join(bad, '.platformkit', 'bin', 'nginx')) }
out.arches = Object.keys(PINNED)
console.log('RESULT ' + JSON.stringify(out))
