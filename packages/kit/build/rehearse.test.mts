/*
 * The rehearsal's own rules (openspec: test-environment; build/rehearse.mts). The rehearsal itself runs in the end-to-end
 * container: `platformkit rehearse`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { hostEnv, isSiteFile, namesIn, slowBackend, unknownSettings } from './rehearse.mts'

test('the copy is the site\'s own files: nothing built, installed or assembled, and no settings', () => {
  for (const f of ['package.json', 'content/pages/home.md', '.env.example', 'supabase/config.toml', 'src/dist-notes.ts']) assert.equal(isSiteFile(f), true, f)
  for (const f of ['.env', '.env.production', '.env.local', 'node_modules/x/index.js', 'dist/index.html', '.velite/index.js', 'supabase/functions/admin/index.ts', '.git/config']) assert.equal(isSiteFile(f), false, f)
})

test('a step asking for a setting no host was told to have is named', () => {
  const example = namesIn('# the app\nVITE_SUPABASE_URL=\nSMTP_HOST=x\n# OPTIONAL_THING=\n')
  assert.deepEqual(example, ['VITE_SUPABASE_URL', 'SMTP_HOST'])
  const steps = [{ title: 'The files', env: ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL'] }, { title: 'The mail', env: ['SMTP_HOST'] }]
  const found = unknownSettings(steps, example, ['SUPABASE_SERVICE_ROLE_KEY'])
  assert.equal(found.length, 1)
  assert.match(found[0], /^SUPABASE_URL — The files asks for it/)
})

test('a process gets the rehearsal\'s settings and nothing this machine holds', () => {
  const env = hostEnv({ PATH: '/bin', HOME: '/root', SUPABASE_URL: 'http://x', STRIPE_SECRET_KEY: 'k', NODE_OPTIONS: '--import x' }, { VITE_SUPABASE_URL: 'http://stack' })
  assert.deepEqual(env, { PATH: '/bin', HOME: '/root', CI: '1', VITE_SUPABASE_URL: 'http://stack' })
})

test('a failing connection: a read of the rows is slow, a function never answers, the rest passes through', async () => {
  const real = createServer((q, s) => { s.setHeader('x-from', 'real'); s.end(q.method + ' ' + q.url) })
  await new Promise<void>((ok) => { real.listen(0, '127.0.0.1', ok) })
  const slow = await slowBackend('http://127.0.0.1:' + (real.address() as any).port, 300)
  try {
    const at = Date.now()
    const rows = await fetch(slow.url + '/rest/v1/content?a=1')
    assert.equal(await rows.text(), 'GET /rest/v1/content?a=1')
    assert.equal(rows.headers.get('x-from'), 'real')
    assert.ok(Date.now() - at >= 290)
    assert.equal(await (await fetch(slow.url + '/storage/v1/object/x')).text(), 'GET /storage/v1/object/x')
    await assert.rejects(fetch(slow.url + '/functions/v1/x', { signal: AbortSignal.timeout(400) }), /timeout/i)
  } finally { slow.stop(); real.closeAllConnections(); real.close() }
})

test('it refuses any stack but the run\'s own', () => {
  const r = spawnSync(process.execPath, ['--import', new URL('./workspace-ts.mjs', import.meta.url).href, fileURLToPath(new URL('./rehearse.mts', import.meta.url))], {
    encoding: 'utf8', env: { ...process.env, PLATFORMKIT_E2E: '1', PLATFORMKIT_TEST_API_URL: 'http://127.0.0.1:1', PLATFORMKIT_TEST_DB_URL: 'postgres://127.0.0.1:1/x' },
  })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /✖ rehearsal: .*port 1\b/)
})
