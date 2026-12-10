/*
 * SERVING A SITE WITH NGINX (openspec: serve-with-nginx). One rule file and one configuration, the same for every site:
 *
 *   outputRules     the kit's rules (deploy/_redirects) for the enabled modules, merged with the site's own _redirects
 *                   (siteRules: a site rule naming a kit rule's address replaces it), ending with the app: /* /shell.html
 *   outputRedirects that list in Netlify's format with the backend's address filled in — dist/_redirects, which a host
 *                   that reads the format can use as it is
 *   nginxConfig     the configuration nginx runs, generated from the same list: a file first, always (a rule applies
 *                   only where no file answers, as in Netlify's format), then the folder's page, then the app; files
 *                   with an extension that are not there answer 404; nothing redirects unless a rule says so.
 *
 * No address of a page is listed anywhere: the configuration does not depend on what a build wrote. No hosting vendor
 * is named: a platform runs `platformkit serve`, or the image, and gives the port in PORT.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { PLACEHOLDER, siteRules, fillRedirects, mergedText, parseRedirects } from './rewrites.mjs'
import { hostRules } from './host-config.mjs'
import { kitHeaders, servedHeaders, headersAt, headersText, headersFor, nginxAddHeaders, nginxHeaderLocations, type HeaderRule } from './headers.mjs'

export type Rule = { source: string; to: string; status: number; comment: string }

export const outputRules = (defaultRules: Rule[], localRules: Rule[] = [], modules = {}, { apis = false } = {}): Rule[] =>
  hostRules(siteRules(defaultRules, localRules, modules), { apis })

export const outputRedirects = (rules: Rule[], backend: string) => fillRedirects(mergedText(rules), backend)

/* the types nginx answers with, so the configuration needs no mime.types beside it */
const TYPES: Record<string, string> = {
  'text/html': 'html htm', 'text/css': 'css', 'text/plain': 'txt', 'text/xml': 'xml', 'application/javascript': 'js mjs',
  'application/json': 'json map webmanifest', 'application/wasm': 'wasm', 'application/pdf': 'pdf', 'image/svg+xml': 'svg',
  'image/png': 'png', 'image/jpeg': 'jpg jpeg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
  'image/x-icon': 'ico', 'font/woff': 'woff', 'font/woff2': 'woff2', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'application/rss+xml': 'rss', 'application/atom+xml': 'atom',
}

const re = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/* one rule as nginx: [the location, the named location behind it] */
function locationFor(r: Rule, i: number, backend: string): string[] {
  const named = /\/:[a-z]/i.test(r.source) || /\/:[a-z]/i.test(r.to.replace(/:splat/g, ''))
  const splat = r.source.endsWith('/*')
  if (named || (r.source.includes('*') && !splat)) throw new Error(`_redirects: nginx cannot say "${r.source} ${r.to} ${r.status}" — a rule's address is one path or a prefix ending in /*, and its destination may use :splat`)
  const prefix = splat ? r.source.slice(0, -1) : r.source
  const match = splat ? `^~ ${prefix}` : `= ${prefix}`
  const from = splat ? `^${re(prefix)}(.*)$` : `^${re(prefix)}$`
  const dest = (to: string) => to.replace(/:splat/g, '$1')
  const head = r.comment ? [`    # ${r.comment.replace(/\n/g, ' ')}`] : []
  if (r.status === 301 || r.status === 302) {
    return [...head, `    location ${match} { try_files $uri @r${i}; }`, `    location @r${i} { rewrite ${from} ${fillRedirects(dest(r.to), backend)} ${r.status === 301 ? 'permanent' : 'redirect'}; }`]
  }
  if (r.status !== 200) throw new Error(`_redirects: nginx cannot say "${r.source} ${r.to} ${r.status}" — a rule is a rewrite (200) or a redirect (301, 302)`)
  const absolute = /^https?:\/\//.test(r.to)
  if (r.to.startsWith(PLACEHOLDER) || absolute) {
    const url = absolute ? new URL(r.to.replace(/:splat/g, 'x')) : new URL(backend.replace(/\/+$/, '') || 'http://backend.invalid')
    const rest = absolute ? r.to.slice(url.origin.length) : r.to.slice(PLACEHOLDER.length)
    return [...head, `    location ${match} { try_files $uri @r${i}; }`, `    location @r${i} {`,
      `      rewrite ${from} ${dest(rest)} break;`,
      `      proxy_pass ${url.protocol}//${url.host};`, '      include proxy.conf;', '    }']
  }
  if (r.to.startsWith('/') && !splat) return [...head, `    location ${match} { try_files $uri ${r.to} =404; }`]
  if (r.to.startsWith('/')) return [...head, `    location ${match} { try_files $uri @r${i}; }`, `    location @r${i} { rewrite ${from} ${dest(r.to)} last; }`]
  throw new Error(`_redirects: nginx cannot say "${r.source} ${r.to} ${r.status}" — a destination is a path of the build or the backend (${PLACEHOLDER}/…)`)
}

export const PROXY_CONF = `proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_ssl_server_name on;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-Host $host;
proxy_buffering off;
proxy_read_timeout 120s;
`

/* The whole configuration. `temp` puts every path nginx writes under one folder (a runtime where only the project is
   writable); the image leaves it unset. The proxy settings are inlined unless `include` asks for proxy.conf beside it. */
/* headers: the merged response headers (build/headers.mts); the kit's defaults when not given */
export function nginxConfig({ rules, root, backend, port = 80, temp = '', headers = kitHeaders() }: { rules: Rule[]; root: string; backend: string; port?: number | string; temp?: string; headers?: HeaderRule[] }) {
  const pages = nginxAddHeaders(headersFor(headers, '/'))
  const fallback = rules.at(-1)
  if (!fallback || fallback.source !== '/*' || fallback.to !== '/shell.html') throw new Error('_redirects: the last rule must be the app, "/* /shell.html 200"')
  const own = rules.slice(0, -1).flatMap((r, i) => locationFor(r, i, backend))
  const temps = temp ? ['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'].map((t) => `  ${t}_temp_path ${temp}/${t};`) : []
  const text = `# generated by platformkit (build/nginx.mts) from _redirects — never edited by hand
worker_processes auto;
error_log stderr;
events { worker_connections 1024; }
http {
  types {
${Object.entries(TYPES).map(([t, e]) => `    ${t} ${e};`).join('\n')}
  }
  default_type application/octet-stream;
  charset utf-8;
  sendfile on;
  server_tokens off;
  access_log off;   # a platform logs requests at its own router; /dev/stdout cannot be opened when the output is not a terminal
  gzip on;
  gzip_types text/css text/plain text/xml application/javascript application/json application/wasm image/svg+xml application/rss+xml;
${temps.join('\n')}
  server {
    listen ${port};
    root ${root};
    index index.html;
    absolute_redirect off;
    port_in_redirect off;

    # the response headers of _headers, each path its own (build/headers.mts): the hashed files kept a year, the worker never
${nginxHeaderLocations(headers).join('\n')}

    # the rules of _redirects, in its order; a file the build wrote answers first
${own.join('\n')}

    # any other file: kept, asked again; not there, 404 — never the app
    location ~ \\.[A-Za-z0-9]+$ { ${pages} try_files $uri =404; }
    # every other address: the file, the folder's page, else the app
    location / { ${pages} try_files $uri $uri/index.html /shell.html; }
  }
}
`
  return text.replace(/include proxy\.conf;/g, PROXY_CONF.trim().split('\n').join('\n      '))
}

/* ------------------------------------------------------------------------------------------------------------------
 * FINDING NGINX. In this order: nginx on the path; on Linux, the pinned official nginx in the project (installed when
 * missing); otherwise, where Docker runs, the official image. The pinned files are nginx.org's Debian package and
 * Debian's OpenSSL 3, unpacked without root into .platformkit/bin/nginx and checked against the SHA-256 recorded here.
 * A file no longer in the archive's pool is fetched from the archive's snapshot service, by its SHA-1. */
export const NGINX_VERSION = '1.30.8'
export const IMAGE = 'nginx:1.30'
export const PINNED: Record<string, { file: string; urls: string[]; sha256: string }[]> = {
  amd64: [
    { file: 'nginx_1.30.8-1~bookworm_amd64.deb', urls: ['https://nginx.org/packages/debian/pool/nginx/n/nginx/nginx_1.30.8-1~bookworm_amd64.deb'], sha256: '9d7ec21b0cd3a7e83c64bbafa5db455f155c56f1913b14a3f2561f5e50899817' },
    { file: 'libssl3_3.0.20-1~deb12u2_amd64.deb', urls: ['https://deb.debian.org/debian/pool/main/o/openssl/libssl3_3.0.20-1~deb12u2_amd64.deb', 'https://snapshot.debian.org/file/284281e265adcb7aad5f0d465ab391f7336da132'], sha256: '89be24b41bff568ee6e7caf5680a3d808e80315ed92e407056ce0fa7a5bda025' },
  ],
  arm64: [
    { file: 'nginx_1.30.8-1~bookworm_arm64.deb', urls: ['https://nginx.org/packages/debian/pool/nginx/n/nginx/nginx_1.30.8-1~bookworm_arm64.deb'], sha256: '68c0e2cfc5c4aa6517ce0af23211699c16ab06fa219b176453c96fba9f479110' },
    { file: 'libssl3_3.0.20-1~deb12u2_arm64.deb', urls: ['https://deb.debian.org/debian/pool/main/o/openssl/libssl3_3.0.20-1~deb12u2_arm64.deb', 'https://snapshot.debian.org/file/c6d08474c5ff4869f292c10d2d419b9dca08e921'], sha256: 'a256e03cc3abd7243ac5c6ee91a9deb56478221ef0d3c2b0748551e13140c0bf' },
  ],
}
export type Nginx = { kind: 'path' | 'pinned'; bin: string; env: NodeJS.ProcessEnv } | { kind: 'docker' }

/* the kit's own folder in a site: never committed, whatever the site's .gitignore says (a .gitignore of `*` inside it) */
export function ownDir(project: string, ...parts: string[]) {
  const base = path.join(project, '.platformkit')
  fs.mkdirSync(base, { recursive: true })
  const ignore = path.join(base, '.gitignore')
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# made by platformkit: nothing here is committed\n*\n')
  return path.join(base, ...parts)
}
const installDir = (project: string) => path.join(project, '.platformkit', 'bin', 'nginx')
const archOf = () => ({ x64: 'amd64', arm64: 'arm64' } as Record<string, string>)[process.arch]
const libDir = (root: string) => { const l = path.join(root, 'usr', 'lib'); const t = fs.existsSync(l) ? fs.readdirSync(l).find((x) => x.endsWith('-linux-gnu')) : ''; return t ? path.join(l, t) : l }
const pinnedAt = (project: string): Nginx | null => {
  const root = installDir(project), bin = path.join(root, 'usr', 'sbin', 'nginx')
  return fs.existsSync(bin) ? { kind: 'pinned', bin, env: { ...process.env, LD_LIBRARY_PATH: libDir(root) } } : null
}
const onPath = () => spawnSync('nginx', ['-v'], { stdio: 'ignore' }).status === 0
export const dockerRuns = () => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0

/* glibc 2.34 or later: what the bookworm packages were built against */
export function glibcOk() {
  const out = spawnSync('ldd', ['--version'], { encoding: 'utf8' })
  const m = /(\d+)\.(\d+)/.exec((out.stdout || '') + (out.stderr || ''))
  return !!m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 34))
}

export async function installNginx(project: string, { fetcher = fetch, log = console.log }: { fetcher?: typeof fetch; log?: (m: string) => void } = {}): Promise<Nginx> {
  const arch = archOf()
  if (process.platform !== 'linux' || !arch) throw new Error('nginx: no nginx on the path, and the pinned nginx is for Linux on x64 or arm64 — install nginx, or use --docker')
  if (!glibcOk()) throw new Error('nginx: the pinned nginx needs glibc 2.34 or later (Debian 12, Ubuntu 22.04 and later) — install nginx, or use --docker')
  if (spawnSync('dpkg-deb', ['--version'], { stdio: 'ignore' }).status !== 0) throw new Error('nginx: unpacking the pinned nginx needs dpkg-deb (every Debian-based runtime has it) — install nginx, or use --docker')
  ownDir(project)
  const root = installDir(project), work = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-nginx-'))
  try {
    const unpacked = path.join(work, 'root')
    for (const p of PINNED[arch]) {
      let body: Buffer | null = null, last = ''
      for (const url of p.urls) {
        try { const r = await fetcher(url); if (!r.ok) { last = url + ' answered ' + r.status; continue } body = Buffer.from(await r.arrayBuffer()); break } catch (e: any) { last = url + ': ' + e.message }
      }
      if (!body) throw new Error('nginx: ' + p.file + ' could not be fetched (' + last + ')')
      const sum = crypto.createHash('sha256').update(body).digest('hex')
      if (sum !== p.sha256) throw new Error('nginx: ' + p.file + ' does not match its recorded checksum (' + sum + ') — nothing was installed')
      const deb = path.join(work, p.file); fs.writeFileSync(deb, body)
      const x = spawnSync('dpkg-deb', ['-x', deb, unpacked], { encoding: 'utf8' })
      if (x.status !== 0) throw new Error('nginx: ' + p.file + ' could not be unpacked: ' + x.stderr)
    }
    fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(path.dirname(root), { recursive: true }); fs.renameSync(unpacked, root)
  } finally { fs.rmSync(work, { recursive: true, force: true }) }
  const n = pinnedAt(project)
  if (!n || n.kind === 'docker' || spawnSync(n.bin, ['-v'], { env: n.env, stdio: 'ignore' }).status !== 0) throw new Error('nginx: the pinned nginx was unpacked but does not run here — install nginx, or use --docker')
  log('nginx ' + NGINX_VERSION + ' placed in ' + path.relative(project, root))
  return n
}

export async function findNginx(project: string, { install = true, docker = true } = {}): Promise<Nginx> {
  if (onPath()) return { kind: 'path', bin: 'nginx', env: process.env }
  const pinned = pinnedAt(project)
  if (pinned) return pinned
  if (process.platform === 'linux' && install) return installNginx(project)
  if (docker && dockerRuns()) return { kind: 'docker' }
  throw new Error('nginx: none on the path and Docker is not running — install nginx (for example with your package manager) or start Docker')
}

/* ------------------------------------------------------------------------------------------------------------------
 * RUNNING IT over a build: the configuration made from the build's own _redirects (dist/_redirects), nginx in the
 * foreground. In Docker the build and the configuration are mounted into the official image, and an address on this
 * machine (the local stack) is reached as host.docker.internal. */
export const freePort = () => new Promise<number>((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => resolve(p)) }) })

export function servedRules(dist: string): Rule[] {
  const f = path.join(dist, '_redirects')
  if (!fs.existsSync(f)) throw new Error('nginx: ' + f + ' is missing — the build writes it (platformkit build)')
  return parseRedirects(fs.readFileSync(f, 'utf8'))
}

export function startNginx({ dist, port, nginx, project = process.cwd(), stdio = 'inherit', env = process.env }: { dist: string; port: number; nginx: Nginx; project?: string; stdio?: any; env?: NodeJS.ProcessEnv }) {
  const unfilled = servedRules(dist)
  const address = env.SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  if (!address && unfilled.some((r) => r.to.startsWith(PLACEHOLDER))) throw new Error('nginx: the rules reach the backend at ' + PLACEHOLDER + ', and neither SUPABASE_URL nor VITE_SUPABASE_URL is set')
  const rules = unfilled.map((r) => ({ ...r, to: fillRedirects(r.to, address) }))
  const run = ownDir(project, 'nginx-run', String(port)); fs.mkdirSync(run, { recursive: true })
  if (nginx.kind === 'docker') {
    const local = (r: Rule) => ({ ...r, to: r.to.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/])/, '$1host.docker.internal') })
    fs.writeFileSync(path.join(run, 'nginx.conf'), nginxConfig({ rules: rules.map(local), root: '/srv/site', backend: '', port: 8080, headers: servedHeaders(dist) }))
    const name = 'platformkit-serve-' + port
    spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' })
    const child = spawn('docker', ['run', '--rm', '--name', name, '-p', '127.0.0.1:' + port + ':8080', '--add-host', 'host.docker.internal:host-gateway',
      '-v', path.resolve(dist) + ':/srv/site:ro', '-v', path.join(run, 'nginx.conf') + ':/etc/nginx/nginx.conf:ro', IMAGE], { stdio })
    return { child, url: 'http://127.0.0.1:' + port, stop: () => { spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' }) } }
  }
  for (const d of ['logs', 'tmp']) fs.mkdirSync(path.join(run, d), { recursive: true })
  const conf = path.join(run, 'nginx.conf')
  fs.writeFileSync(conf, nginxConfig({ rules, root: path.resolve(dist), backend: '', port, temp: path.join(run, 'tmp'), headers: servedHeaders(dist) }))
  const args = ['-p', run, '-e', 'stderr', '-c', conf, '-g', 'daemon off; pid ' + path.join(run, 'nginx.pid') + ';']
  const test = spawnSync(nginx.bin, [...args.slice(0, 6), '-t', '-g', 'pid ' + path.join(run, 'nginx.pid') + ';'], { env: nginx.env, encoding: 'utf8' })
  if (test.status !== 0) throw new Error('nginx: the configuration was refused:\n' + test.stderr)
  const child = spawn(nginx.bin, args, { env: nginx.env, stdio })
  return { child, url: 'http://127.0.0.1:' + port, stop: () => { try { child.kill('SIGQUIT') } catch {} } }
}

/* ------------------------------------------------------------------------------------------------------------------
 * THE CHECK: the served build asked what production will be asked. Every answer that is not the one required is a
 * fault, named with the address and the answer; an empty list is a pass. */
export async function checkServed(url: string, dist: string, { backend = true, wait = 20000 } = {}) {
  const faults: string[] = []
  const get = async (p: string) => { const r = await fetch(url + p, { redirect: 'manual' }); return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() } }
  const until = Date.now() + wait
  for (;;) { try { await get('/'); break } catch (e) { if (Date.now() > until) throw new Error('nginx: nothing answered at ' + url); await new Promise((s) => setTimeout(s, 200)) } }
  const shell = fs.readFileSync(path.join(dist, 'shell.html'), 'utf8')
  const home = await get('/')
  if (home.status !== 200 || !/text\/html/.test(home.type)) faults.push('/ answered ' + home.status + ' ' + home.type)
  const page = fs.readdirSync(dist, { withFileTypes: true }).find((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_') && d.name !== 'assets' && fs.existsSync(path.join(dist, d.name, 'index.html')))
  if (page) {
    const r = await get('/' + page.name)
    const own = fs.readFileSync(path.join(dist, page.name, 'index.html'), 'utf8')
    if (r.status !== 200) faults.push('/' + page.name + ' answered ' + r.status + (r.status >= 300 && r.status < 400 ? ' (a redirect)' : ''))
    else if (r.body !== own) faults.push('/' + page.name + ' did not answer with the page the build wrote')
  }
  const nowhere = await get('/__platformkit-check/no-such-page')
  if (nowhere.status !== 200 || nowhere.body !== shell) faults.push('an address the build did not write answered ' + nowhere.status + (nowhere.body === shell ? '' : ', not the app shell'))
  const missing = await get('/assets/__platformkit-check.js')
  if (missing.status !== 404) faults.push('a missing file answered ' + missing.status + ', not 404')
  if (backend && servedRules(dist).some((r) => r.source === '/v1/*')) {
    const v1 = await get('/v1/')
    if (v1.status === 502 || v1.status === 504 || v1.body === shell) faults.push('/v1/ did not reach the backend (' + v1.status + ')')
  }
  return faults
}

/* ------------------------------------------------------------------------------------------------------------------
 * THE BUILD'S RULE FILE: dist/_redirects, the site's merged rules with the backend's address filled in — what
 * `platformkit serve` and the deploy's check read. A site with no backend has the app's fallback alone. Where
 * HOST_CONFIG names netlify, the host-config step has written that host's own file and this leaves it. */
/* THE MERGED RULE LIST for the site at cwd, unfilled: what the build writes and what dev applies (vite/served-rules.mts) */
export async function siteServedRules(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): Promise<Rule[]> {
  const { siteRulesAt } = await import('./rewrites.mjs')
  const { loadSite, deploymentShape } = await import('./site.mjs')
  const config: any = await loadSite(cwd)
  const backend = deploymentShape(config, env).backend !== false
  return backend
    ? hostRules(await siteRulesAt(cwd, env), { apis: !!(config.deployment && config.deployment.apis) })
    : [{ source: '/*', to: '/shell.html', status: 200, comment: 'the app' }]
}

export async function writeServedRules(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env) {
  const { hostsOf } = await import('./host-config.mjs')
  const dist = path.join(cwd, 'dist')
  if (!fs.existsSync(dist)) throw new Error('nginx: dist/ is missing — run the build first')
  /* the response headers (build/headers.mts) for every host: Netlify and Cloudflare Pages read dist/_headers themselves,
     `serve` and the nginx image make their locations from it */
  const headers = headersAt(cwd)
  fs.writeFileSync(path.join(dist, '_headers'), headersText(headers))
  if (hostsOf(env).includes('netlify')) return null
  const url = env.HOST_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  const rules = await siteServedRules(cwd, env)
  nginxConfig({ rules, root: '/', backend: url || 'http://backend.invalid', headers })   /* a rule nginx cannot say stops the build here, naming it */
  /* the backend's address filled in where the build knows it; else the rules keep $SUPABASE_URL and `serve` fills it from its environment */
  fs.writeFileSync(path.join(dist, '_redirects'), url ? outputRedirects(rules, url) : mergedText(rules))
  return path.join(dist, '_redirects')
}
