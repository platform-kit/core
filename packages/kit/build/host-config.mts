#!/usr/bin/env node
/*
 * THE HOST'S RULES, made from the site's modules and put on the host by the build (openspec: host-rules). Nobody types
 * them into a dashboard and no site commits them: each deploy sets them again, so they cannot fall behind the code.
 *
 * AS FEW AS THE SITE NEEDS. Its own pages need one rule to the backend: /v1/* (every function, on the site's domain:
 * the app's calls, its analytics, the links in mail); a page names its share picture at the share-image function on /v1,
 * and a baked page names the file the build drew. The
 * rest of deploy/_redirects gives outside software another product's API shape on the site's domain — Contentful's,
 * cal.com's, Typeform's, Chatwoot's, Shopify's, PostHog's, atproto's — and is the host's only where the site says it
 * serves them (deployment.apis: true in platformkit.config.js); nothing of the site's own needs one.
 *
 * The list, in the order a host that takes the first match applies it:
 *   1. the site's rules (deploy/_redirects, build/rewrites.mjs): /v1/*, and with deployment.apis the
 *      outside tools' rooms for the modules that are on, the project's address filled in;
 *   2. the app: /* → /shell.html, the same on every host (openspec: slash-addresses). A host serves a file before any
 *      rule, so a page the build wrote answers at its address, /pricing/ from dist/pricing/index.html, and that is the
 *      address every link, canonical and sitemap entry gives (src/lib/address.ts). Every address with no file — a
 *      post made after the build, a person's page, an address that is no page — reaches the app, which draws it, or
 *      the not-found page. No host is told a page's address, and no module lists its own.
 *
 * Where they go:
 *   netlify   HOST_CONFIG=netlify: dist/_redirects, written into the build
 *   render    RENDER_API_KEY in the service's environment: the service's rules replaced through Render's API
 *             (PUT /v1/services/{RENDER_SERVICE_ID}/routes — the whole list, in order; Render sets RENDER_SERVICE_ID)
 *
 * The rules proxy to HOST_SUPABASE_URL, else VITE_SUPABASE_URL.
 *
 *   node build/host-config.mjs                 (the host-config build step)
 *   platformkit host-config --print [render|netlify]   the list, for checking or for a host without an API
 */
import fs from 'node:fs'
import path from 'node:path'
import { siteRulesAt, mergedText, fillRedirects, PLACEHOLDER } from './rewrites.mjs'
import { loadSite } from './site.mjs'
import { isMain } from './is-main.mjs'
import { headersAt, syncRenderHeaders } from './headers.mjs'

export const HOSTS = ['netlify', 'render']
export const RENDER_API = 'https://api.render.com/v1'
type Rule = { source: string; to: string; status: number; comment: string }
type Route = { type: 'rewrite'; source: string; destination: string }

/* the hosts this build writes for: HOST_CONFIG's names, and render wherever Render's key is there to use */
export function hostsOf(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env) {
  const asked = String(env.HOST_CONFIG || '').split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
  const odd = asked.filter((h) => !HOSTS.includes(h))
  if (odd.length) throw new Error(`HOST_CONFIG: ${odd.join(', ')} is not a host this writes for — the choices are ${HOSTS.join(', ')}`)
  if (env.RENDER_API_KEY) asked.push('render')
  return [...new Set(asked)]
}

const isFallback = (r: Rule) => r.source === '/*'
/* the one rule the site's own pages need to the backend; every other rule of the file is an outside tool's API shape,
   but for /share/*, which no host needs: a page names its picture at the share-image function, on /v1 (src/lib/seo.ts),
   and a baked page names the file the build drew (build/share-images.mjs) — in every shape, cloud's included */
export const BASE = ['/v1/*']
const SHARE = '/share/*'
export const isOutside = (r: Rule) => !isFallback(r) && !BASE.includes(r.source) && r.source !== SHARE

/* THE APP, the last rule on every host: every address with no file of its own */
export const APP: Rule = { source: '/*', to: '/shell.html', status: 200, comment: 'the app: every address with no file of its own' }

/* the whole list, the same for every host: the site's rules, then the app */
export function hostRules(own: Rule[], { apis = false }: { apis?: boolean } = {}): Rule[] {
  return [...own.filter((r) => !isFallback(r) && r.source !== SHARE && (apis || !isOutside(r))), APP]
}

/* Netlify's own format, the address filled */
export const netlifyFile = (rules: Rule[], url: string) => fillRedirects(mergedText(rules), url)

/* Render's routes: Netlify's :splat is Render's * */
export const renderRoutes = (rules: Rule[], url: string): Route[] =>
  rules.filter((r) => r.status === 200).map((r) => ({ type: 'rewrite' as const, source: r.source, destination: fillRedirects(r.to, url).replace(/:splat/, '*') }))

/* the service's rules replaced by the list, in its order — Render deletes any rule the list lacks */
export async function syncRender(routes: Route[], { key, service, api = RENDER_API, fetcher = fetch }: { key: string; service: string; api?: string; fetcher?: typeof fetch }) {
  if (!key || !service) throw new Error('Render needs RENDER_API_KEY and RENDER_SERVICE_ID (Render sets the second on its own machines)')
  const res = await fetcher(`${api}/services/${encodeURIComponent(service)}/routes`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${key}`, accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(routes),
  })
  if (!res.ok) throw new Error(`Render refused the rules (${res.status}): ${(await res.text()).slice(0, 300)}`)
  return routes.length
}

/* the site in cwd: its list */
export async function rulesFor(cwd: string, env: NodeJS.ProcessEnv, { apis }: { apis?: boolean } = {}) {
  const config: any = await loadSite(cwd)
  const own = await siteRulesAt(cwd, env)
  return hostRules(own, { apis: apis ?? !!(config.deployment && config.deployment.apis) })
}

const addressOf = (env: NodeJS.ProcessEnv) => {
  const url = env.HOST_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  if (!url) throw new Error('neither HOST_SUPABASE_URL nor VITE_SUPABASE_URL is set — the rules proxy to the project and need its address')
  return url
}

export async function writeHostConfig(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch) {
  const hosts = hostsOf(env)
  const done: string[] = []
  if (!hosts.length) return { hosts, done }
  const url = addressOf(env)
  if (hosts.includes('netlify')) {
    const dist = path.join(cwd, 'dist')
    if (!fs.existsSync(dist)) throw new Error('HOST_CONFIG=netlify: dist/ is missing — run the build first')
    fs.writeFileSync(path.join(dist, '_redirects'), netlifyFile(await rulesFor(cwd, env), url)); done.push('dist/_redirects')
  }
  if (hosts.includes('render')) {
    const n = await syncRender(renderRoutes(await rulesFor(cwd, env), url), { key: env.RENDER_API_KEY || '', service: env.RENDER_SERVICE_ID || '', fetcher })
    done.push(`Render's ${n} rules`)
    /* the response headers too (build/headers.mts): a refusal is said, never fatal — the rules above are what the site
       needs to work, the headers what makes it fast */
    try {
      const h = await syncRenderHeaders(headersAt(cwd), { key: env.RENDER_API_KEY || '', service: env.RENDER_SERVICE_ID || '', api: RENDER_API, fetcher })
      done.push(`Render's ${h} headers`)
    } catch (e: any) { console.warn('⚠ host-config: the response headers were not set on Render — ' + (e.message || e)) }
  }
  return { hosts, done }
}

/* the host the build runs on: the one HOST_CONFIG names first, else the one whose machine this is (Render sets RENDER,
   Netlify NETLIFY), else Render's: the format the rules are listed in */
export const hostHere = (env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env) =>
  hostsOf(env)[0] || (env.NETLIFY ? 'netlify' : 'render')

/* THE RULES THE HOST NEEDS, as a person sets them: numbered, in order, each source and destination — and the outside
   tools' rules this site does not serve, named so somebody who wants one knows what it takes */
export async function rulesText(cwd: string, env: NodeJS.ProcessEnv, host: string) {
  const url = env.HOST_SUPABASE_URL || env.VITE_SUPABASE_URL || PLACEHOLDER
  const rules = await rulesFor(cwd, env)
  const lines = host === 'netlify'
    ? [netlifyFile(rules, url).trimEnd()]
    : renderRoutes(rules, url).map((r, i) => `${String(i + 1).padStart(2)}  ${r.source.padEnd(28)} ${r.destination}   (rewrite)`)
  const all = await rulesFor(cwd, env, { apis: true })
  const left = all.filter((r) => isOutside(r) && !rules.some((x) => x.source === r.source))
  if (left.length) lines.push('', `${left.length} more for outside tools' API shapes (deployment.apis: true), none needed by the site itself: ${left.map((r) => r.source).join(' ')}`)
  return lines.join('\n')
}

if (isMain(import.meta.url) && process.argv.includes('--print')) {
  try {
    console.log(await rulesText(process.cwd(), process.env, process.argv.find((a) => HOSTS.includes(a)) || 'render'))
  } catch (e: any) { console.error('✖ host-config: ' + (e.message || e)); process.exitCode = 1 }
} else if (isMain(import.meta.url)) {
  /* EVERY BUILD SAYS THE RULES the host needs, in the order the host applies them, and then sets them where it can */
  /* saying them never stops a build; setting them, where asked, does when it fails */
  try {
    const host = hostHere()
    const how = host === 'netlify' ? 'written to dist/_redirects with HOST_CONFIG=netlify'
      : process.env.RENDER_API_KEY ? 'set on the service through Render\'s API below'
      : 'set these in the host\'s Redirects/Rewrites, in this order (or set RENDER_API_KEY and each build sets them)'
    console.log(`\nThe host's rewrite rules (${host}) — ${how}:\n${await rulesText(process.cwd(), process.env, host)}\n`)
  } catch (e: any) { console.warn('⚠ host-config: the rules could not be listed — ' + (e.message || e)) }
  try {
    /* and the response headers, by path (build/headers.mts): dist/_headers on every host */
    const list = headersAt(process.cwd())
    console.log(`The response headers (deploy/_headers and the site's _headers):\n${list.map((r) => r.headers.map(([n, v]) => `    ${r.path.padEnd(24)} ${n}: ${v}`).join('\n')).join('\n')}\n`)
  } catch (e: any) { console.error('✖ host-config: ' + (e.message || e)); process.exitCode = 1 }
  try {
    const { hosts, done } = await writeHostConfig()
    if (hosts.length) console.log(`✔ host-config: ${done.join(', ')}`)
  } catch (e: any) { console.error('✖ host-config: ' + (e.message || e)); process.exitCode = 1 }
}

export { PLACEHOLDER }
