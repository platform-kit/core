/*
 * The image (openspec: serve-with-nginx, "An image carries no key"). The Dockerfile the kit writes is built for real,
 * with one stand-in: stage 1's base is a test image whose `npx` answers `playwright install`, `platformkit deploy` and
 * `platformkit serve --write-config` without the network — the deploy writes a page, and copies into the checkout
 * every key it was given, so a key that reached the shipped image would be found. Everything after the FROM line is
 * the generated file. Skipped when Docker is down (NGINX_TEST=0 skips it too).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dockerfileText, writeDockerFiles, deployKeys, MARKER, DOCKERIGNORE } from './nginx-docker.mjs'
import { nginxConfig, dockerRuns, freePort } from './nginx.mjs'

let n = 0, bad = 0
const t = async (name: string, fn: () => Promise<void> | void) => { n++; try { await fn(); console.log('  ✓ ' + name) } catch (e: any) { bad++; console.log('  ✖ ' + name + '\n    ' + String(e.message || e).split('\n').slice(0, 8).join('\n    ')) } }
const quiet = () => {}
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p))
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/* ------------------------------------------------ the files, and which ones are the site's own */
await t('the site\'s own Dockerfile and .dockerignore are left as they are', async () => {
  const d = tmp('own-docker-')
  fs.writeFileSync(path.join(d, 'Dockerfile'), 'FROM scratch\n'); fs.writeFileSync(path.join(d, '.dockerignore'), 'secret.txt\n')
  const r = await writeDockerFiles(d, { log: quiet, keys: ['A_KEY'] })
  assert.equal(r.written, false)
  assert.equal(fs.readFileSync(path.join(d, 'Dockerfile'), 'utf8'), 'FROM scratch\n')
  assert.equal(fs.readFileSync(path.join(d, '.dockerignore'), 'utf8'), 'secret.txt\n')
})
await t('a Dockerfile the kit wrote is refreshed with the keys of now', async () => {
  const d = tmp('kit-docker-')
  await writeDockerFiles(d, { log: quiet, keys: ['A_KEY'] })
  await writeDockerFiles(d, { log: quiet, keys: ['A_KEY', 'B_KEY'] })
  const text = fs.readFileSync(path.join(d, 'Dockerfile'), 'utf8')
  assert.ok(text.startsWith(MARKER) && /^ARG B_KEY$/m.test(text))
  assert.equal(fs.readFileSync(path.join(d, '.dockerignore'), 'utf8'), DOCKERIGNORE)
})

/* ------------------------------------------------ a module that needs a key */
await t('an enabled module that needs a key: the generated list declares it, and drops it with the module off', async () => {
  const { loadSite } = await import('./site.mjs')
  const { moduleSet } = await import('./steps.mjs')
  const site: any = await loadSite(path.join(REPO, 'sites', 'demo'))
  const base = await deployKeys(site.root, { ...site, modules: Object.fromEntries(Object.keys(site.modules || {}).map((k) => [k, false])) })
  const mod: any = [...(await moduleSet(site)).values()].find((m: any) => site.modules?.[m.key] !== false && (m.owns.env || []).some((k: string) => !base.includes(k)))
  assert.ok(mod, 'the demo enables a module with a key of its own')
  const key = mod.owns.env.find((k: string) => !base.includes(k))
  assert.ok((await deployKeys(site.root, site)).includes(key), key + ' is declared while ' + mod.key + ' is on')
  assert.ok(!(await deployKeys(site.root, { ...site, modules: { ...site.modules, [mod.key]: false } })).includes(key), key + ' goes with ' + mod.key)
  assert.match(dockerfileText(await deployKeys(site.root, site)), new RegExp('^ARG ' + key + '$', 'm'))
})

/* ------------------------------------------------ the image itself */
if (process.env.NGINX_TEST === '0' || !dockerRuns()) console.log('  ⚠ SKIPPED — the image: ' + (process.env.NGINX_TEST === '0' ? 'NGINX_TEST=0' : 'Docker is not running'))
else {
  const KEYS = ['PK_TEST_SECRET_A', 'PK_TEST_SECRET_B']
  const VALUES: Record<string, string> = { PK_TEST_SECRET_A: 'sk_value_' + Math.random().toString(36).slice(2), PK_TEST_SECRET_B: 'sk_value_' + Math.random().toString(36).slice(2) }
  const BASE = 'platformkit-test-build-base:local'
  const IMG = 'platformkit-test-image:' + process.pid
  const docker = (args: string[], opts: any = {}) => spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts })

  /* the stand-in base: node with an npx that does each command's part locally */
  const baseDir = tmp('pk-base-')
  fs.writeFileSync(path.join(baseDir, 'npx'), `#!/bin/sh
case "$*" in
  "playwright install"*) exit 0 ;;
  "platformkit deploy --nginx")
    for k in ${KEYS.join(' ')}; do v=$(printenv "$k"); [ -n "$v" ] || { echo "✖ deploy refused: $k is missing"; exit 1; }; echo "$k=$v" >> /app/deployed-with.txt; done
    mkdir -p dist && echo '<!doctype html><title>home</title>' > dist/index.html && echo '<!doctype html><title>shell</title>' > dist/shell.html ;;
  "platformkit serve --write-config "*) mkdir -p "$(dirname "$4")" && cp real.conf.template "$4" ;;
  *) echo "stand-in npx: $*"; exit 1 ;;
esac
`, { mode: 0o755 })
  fs.writeFileSync(path.join(baseDir, 'Dockerfile'), 'FROM node:22-bookworm-slim\nCOPY npx /usr/local/bin/npx\n')

  const site = tmp('pk-image-')
  fs.writeFileSync(path.join(site, 'package.json'), JSON.stringify({ name: 'image-fixture', private: true, version: '0.0.0' }))
  fs.writeFileSync(path.join(site, 'package-lock.json'), JSON.stringify({ name: 'image-fixture', version: '0.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'image-fixture', version: '0.0.0' } } }))
  fs.writeFileSync(path.join(site, '.env.production'), Object.entries(VALUES).map(([k, v]) => k + '=' + v).join('\n'))   /* a stray env file the .dockerignore keeps out */
  fs.writeFileSync(path.join(site, 'real.conf.template'), nginxConfig({ rules: [{ source: '/*', to: '/shell.html', status: 200, comment: 'the app' }], root: '/usr/share/nginx/html', backend: '', port: '${PORT}' }))
  await writeDockerFiles(site, { log: quiet, keys: KEYS })
  fs.writeFileSync(path.join(site, 'Dockerfile'), fs.readFileSync(path.join(site, 'Dockerfile'), 'utf8').replace(/^FROM node:22-bookworm AS build$/m, 'FROM ' + BASE + ' AS build'))

  const built = docker(['build', '-t', BASE, baseDir])
  if (built.status !== 0) throw new Error('the stand-in base did not build:\n' + built.stderr)
  const args = KEYS.flatMap((k) => ['--build-arg', k + '=' + VALUES[k]])

  await t('a key missing on the platform: the deploy names it and the image is not made', async () => {
    const r = docker(['build', '--no-cache', '--progress', 'plain', '--build-arg', 'PK_TEST_SECRET_A=' + VALUES.PK_TEST_SECRET_A, '-t', IMG + '-missing', site])
    assert.notEqual(r.status, 0, 'the build must fail')
    assert.match(r.stdout + r.stderr, /PK_TEST_SECRET_B is missing/)
  })

  await t('the shipped image: no key in its layers, history or environment; no Node and no source', async () => {
    const r = docker(['build', '--progress', 'plain', ...args, '-t', IMG, site])
    assert.equal(r.status, 0, 'the image built:\n' + r.stderr.split('\n').slice(-20).join('\n'))
    const tar = path.join(tmp('pk-save-'), 'image.tar')
    assert.equal(docker(['image', 'save', '-o', tar, IMG]).status, 0)
    const bytes = fs.readFileSync(tar)
    /* every layer is in the saved tar, uncompressed or gzip'd: both are searched */
    const zlib = await import('node:zlib')
    const texts = [bytes.toString('latin1')]
    const ex = tmp('pk-layers-')
    spawnSync('tar', ['-xf', tar, '-C', ex])
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
    for (const f of walk(ex)) { const b = fs.readFileSync(f); try { texts.push(zlib.gunzipSync(b).toString('latin1')) } catch { texts.push(b.toString('latin1')) } }
    const history = docker(['history', '--no-trunc', IMG]).stdout
    const inspect = docker(['image', 'inspect', IMG]).stdout
    for (const [k, v] of Object.entries(VALUES)) {
      assert.ok(!texts.some((x) => x.includes(v)), k + "'s value is in a layer")
      assert.ok(!history.includes(v) && !inspect.includes(v), k + "'s value is in the history or the environment")
    }
    const look = docker(['run', '--rm', '--entrypoint', 'sh', IMG, '-c', 'command -v node || echo no-node; ls /app 2>/dev/null || echo no-source; ls /usr/share/nginx/html'])
    assert.match(look.stdout, /no-node/); assert.match(look.stdout, /no-source/); assert.match(look.stdout, /index\.html/)
  })

  await t('the image listens on the platform\'s PORT and serves the build', async () => {
    const port = await freePort()
    const name = 'pk-image-run-' + process.pid
    docker(['run', '-d', '--rm', '--name', name, '-e', 'PORT=8123', '-p', '127.0.0.1:' + port + ':8123', IMG])
    try {
      let r: Response | null = null
      for (let i = 0; i < 50 && !r; i++) { try { r = await fetch('http://127.0.0.1:' + port + '/') } catch { await new Promise((s) => setTimeout(s, 200)) } }
      assert.ok(r, 'nothing answered on PORT')
      assert.equal(r!.status, 200); assert.match(await r!.text(), /<title>home<\/title>/)
      const other = await fetch('http://127.0.0.1:' + port + '/no/such/page')
      assert.match(await other.text(), /<title>shell<\/title>/)
    } finally { docker(['rm', '-f', name]) }
  })

  docker(['image', 'rm', '-f', IMG])
}

console.log(`\nnginx-docker: ${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
