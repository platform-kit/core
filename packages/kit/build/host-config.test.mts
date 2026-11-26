/*
 * A host's own file (build/host-config.mjs): none unless HOST_CONFIG names the host; Netlify's dist/_redirects with the
 * address filled; Render's routes in the order Render tries them — each baked page at its own address first, the site's
 * rules with Render's wildcard, the app's fallback at the shell last — and a render.yaml that keeps what it already says.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { hostsOf, withShell, netlifyFile, renderRoutes, renderYaml, bakedRoutes } from './host-config.mjs'

const RULES = [
  { source: '/api/content/*', to: '$SUPABASE_URL/functions/v1/content/:splat', status: 200, comment: 'the content API' },
  { source: '/api/events', to: '$SUPABASE_URL/functions/v1/ingest', status: 200, comment: '' },
  { source: '/*', to: '/index.html', status: 200, comment: 'the app' },
]
const URL = 'https://abc.supabase.co'

test('no host unless HOST_CONFIG names one; an unknown name refuses', () => {
  assert.deepEqual(hostsOf({}), [])
  assert.deepEqual(hostsOf({ HOST_CONFIG: '' }), [])
  assert.deepEqual(hostsOf({ HOST_CONFIG: 'render, Netlify' }), ['render', 'netlify'])
  assert.throws(() => hostsOf({ HOST_CONFIG: 'vercel' }), /not a host this writes for/)
})

test("the app's fallback is the shell where the build kept one, and index.html where it did not", () => {
  assert.equal(withShell(RULES, true).at(-1)!.to, '/shell.html')
  assert.equal(withShell(RULES, false).at(-1)!.to, '/index.html')
  assert.equal(withShell(RULES, true)[0].to, RULES[0].to)
})

test("Netlify's file is the rules with the address filled", () => {
  const text = netlifyFile(withShell(RULES, true), URL)
  assert.match(text, /\/api\/content\/\* https:\/\/abc\.supabase\.co\/functions\/v1\/content\/:splat 200/)
  assert.match(text, /\/\* \/shell\.html 200\n$/)
  assert.ok(!text.includes('$SUPABASE_URL'))
})

test("Render's routes: every baked page first, then the site's rules with Render's wildcard, the fallback last", () => {
  const routes = renderRoutes(withShell(RULES, true), ['/', '/content', '/pricing'], URL)
  assert.deepEqual(routes.map((r) => r.source), ['/content', '/pricing', '/api/content/*', '/api/events', '/*'])
  assert.equal(routes[1].destination, '/pricing/index.html')
  assert.equal(routes[2].destination, 'https://abc.supabase.co/functions/v1/content/*')
  assert.equal(routes[3].destination, 'https://abc.supabase.co/functions/v1/ingest')
  assert.equal(routes.at(-1)!.destination, '/shell.html')
  assert.ok(routes.every((r) => r.type === 'rewrite'))
})

test('a new render.yaml is one static site; an existing one keeps everything but its static site\'s routes', () => {
  const routes = renderRoutes(RULES, ['/pricing'], URL)
  const fresh = YAML.parse(renderYaml(null, routes, { name: 'site', buildCommand: 'npm run build' }))
  assert.deepEqual(fresh.services[0], { type: 'web', name: 'site', runtime: 'static', buildCommand: 'npm run build', staticPublishPath: './dist', routes })
  const mine = YAML.stringify({ services: [
    { type: 'web', name: 'api', runtime: 'node', startCommand: 'node x' },
    { type: 'web', name: 'dharmalab', runtime: 'static', buildCommand: 'npm ci && npm run build', staticPublishPath: './dist', headers: [{ path: '/*', name: 'X-Frame-Options', value: 'sameorigin' }], routes: [{ type: 'rewrite', source: '/old', destination: '/x' }] },
  ] })
  const kept = YAML.parse(renderYaml(mine, routes, { name: 'ignored', buildCommand: 'ignored' }))
  assert.equal(kept.services.length, 2)
  assert.deepEqual(kept.services[0], { type: 'web', name: 'api', runtime: 'node', startCommand: 'node x' })
  assert.equal(kept.services[1].buildCommand, 'npm ci && npm run build')
  assert.deepEqual(kept.services[1].headers, [{ path: '/*', name: 'X-Frame-Options', value: 'sameorigin' }])
  assert.deepEqual(kept.services[1].routes, routes)
})

test('the baked pages are every dist/<route>/index.html, nested ones included, assets left out', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-'))
  for (const f of ['index.html', 'pricing/index.html', 'content/books/x/index.html', 'assets/a/index.html', 'content/index.html']) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), '<html>')
  }
  assert.deepEqual(bakedRoutes(d), ['/content', '/content/books/x', '/pricing'])
  fs.rmSync(d, { recursive: true, force: true })
})
