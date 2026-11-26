#!/usr/bin/env node
/*
 * A HOST'S OWN FILE, written from the site's rules (deploy/_redirects, build/rewrites.mjs) and the pages the build baked
 * (build/prerender.mjs) — only where the site asks for it. HOST_CONFIG names the hosts, comma-separated; none by default:
 *
 *   netlify   dist/_redirects — the rules with the project's address filled. Netlify serves a baked page at its own
 *             address by itself (/pricing from dist/pricing/index.html), so it needs no rule per page.
 *   render    render.yaml at the site's root — a Blueprint whose static site carries the rules as routes: one rewrite per
 *             baked page (/pricing → /pricing/index.html), then the site's rules, then the app's fallback. Render serves a
 *             file only at its exact path, so without the first a baked page answered at its address with the fallback —
 *             the home page — and was reached only with a trailing slash. Render reads a Blueprint from the repository,
 *             so the file is committed; a render.yaml already there keeps everything but its static site's routes.
 *
 * The rules proxy to the project at HOST_SUPABASE_URL — the address the HOST reaches, which a render.yaml written on a
 * laptop must name (the laptop's VITE_SUPABASE_URL is its own stack) — falling back to VITE_SUPABASE_URL. The pages are the
 * ones dist/ holds baked; with none baked yet (render.yaml written without a build), the ones the build bakes
 * (publicRoutes, build/routes.mjs).
 *
 * Both point the app's fallback at dist/shell.html, the app before any page was baked into it (prerender keeps it), so
 * an address with no baked page of its own shows the app starting, never the home page's markup.
 *
 *   node build/host-config.mjs     (the host-config build step, after the pages)
 *   platformkit host-config --stage  (the site's pre-commit hook, platformkit hooks): where the site's .env asks for render,
 *                                    render.yaml written from the site's content and staged when it changed — a committed
 *                                    file is kept current by the commit, never by somebody remembering
 */
import { execFileSync } from 'node:child_process'
import { loadEnv } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { siteRulesAt, mergedText, fillRedirects, PLACEHOLDER } from './rewrites.mjs'
import { isMain } from './is-main.mjs'

export const HOSTS = ['netlify', 'render']
type Rule = { source: string; to: string; status: number; comment: string }
type Route = { type: 'rewrite'; source: string; destination: string }

/* which hosts HOST_CONFIG names — none unless it names some; a name it does not know refuses */
export function hostsOf(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env) {
  const asked = String(env.HOST_CONFIG || '').split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
  const odd = asked.filter((h) => !HOSTS.includes(h))
  if (odd.length) throw new Error(`HOST_CONFIG: ${odd.join(', ')} is not a host this writes for — the choices are ${HOSTS.join(', ')}`)
  return [...new Set(asked)]
}

const isFallback = (r: Rule) => r.source === '/*' && /^\/index\.html$/.test(r.to)
/* the app's fallback at the shell where the build kept one */
export const withShell = (rules: Rule[], shell: boolean) => rules.map((r) => (shell && isFallback(r) ? { ...r, to: '/shell.html' } : r))

/* dist/_redirects: Netlify's own format, the address filled */
export const netlifyFile = (rules: Rule[], url: string) => fillRedirects(mergedText(rules), url)

/* render.yaml's routes, in the order Render tries them: each baked page, the site's rules (Netlify's :splat is Render's *),
   the fallback last */
export function renderRoutes(rules: Rule[], baked: string[], url: string): Route[] {
  const fill = (to: string) => fillRedirects(to, url).replace(/:splat$/, '*')
  const pages = [...baked].sort().filter((r) => r !== '/').map((r) => ({ type: 'rewrite' as const, source: r, destination: r + '/index.html' }))
  const own = rules.filter((r) => !isFallback(r) && r.status === 200).map((r) => ({ type: 'rewrite' as const, source: r.source, destination: fill(r.to) }))
  const fallback = rules.filter(isFallback).map((r) => ({ type: 'rewrite' as const, source: '/*', destination: r.to }))
  return [...pages, ...own, ...fallback]
}

/* the Blueprint: an existing render.yaml keeps every field but its static site's routes; with none, one static site */
export function renderYaml(existing: string | null, routes: Route[], { name, buildCommand }: { name: string; buildCommand: string }) {
  const doc: any = existing ? YAML.parse(existing) || {} : {}
  doc.services = Array.isArray(doc.services) ? doc.services : []
  let svc = doc.services.find((s: any) => s && s.type === 'web' && s.runtime === 'static')
  if (!svc) { svc = { type: 'web', name, runtime: 'static', buildCommand, staticPublishPath: './dist' }; doc.services.push(svc) }
  svc.routes = routes
  const head = '# The static site\'s routes are written by the build (packages/kit/build/host-config.mjs, HOST_CONFIG=render) from the\n# site\'s rules and the pages it baked; every other field is yours. Commit it: Render reads the Blueprint from the repository.\n'
  return head + YAML.stringify(doc, { lineWidth: 0 })
}

/* the pages the build baked: every dist/<route>/index.html */
export function bakedRoutes(dist: string) {
  const out: string[] = []
  const walk = (dir: string, at: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'assets') continue
      const sub = path.join(dir, e.name), route = at + '/' + e.name
      if (fs.existsSync(path.join(sub, 'index.html'))) out.push(route)
      walk(sub, route)
    }
  }
  if (fs.existsSync(dist)) walk(dist, '')
  return out.sort()
}

/* render.yaml for the site in cwd; its pages from content (the ones the build bakes) when asked, else the ones dist/ holds */
export async function writeRenderYaml(cwd: string, env: NodeJS.ProcessEnv, { fromContent = false }: { fromContent?: boolean } = {}) {
  const url = env.HOST_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  if (!url) throw new Error('HOST_CONFIG=render: neither HOST_SUPABASE_URL nor VITE_SUPABASE_URL is set — the rules proxy to the project and need its address')
  const own = await siteRulesAt(cwd, env)
  const file = path.join(cwd, 'render.yaml')
  let pages = fromContent ? [] : bakedRoutes(path.join(cwd, 'dist'))
  if (!pages.length) pages = (await import('./routes.mjs')).publicRoutes()
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  const text = renderYaml(before, renderRoutes(withShell(own, true), pages, url), { name: path.basename(cwd), buildCommand: env.RENDER_BUILD_COMMAND || 'npm run build' })
  if (text !== before) fs.writeFileSync(file, text)
  return { file, changed: text !== before }
}

export async function writeHostConfig(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env) {
  const hosts = hostsOf(env)
  if (!hosts.length) return { hosts, written: [] as string[] }
  const dist = path.join(cwd, 'dist')
  const url = env.HOST_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
  if (!url) throw new Error('HOST_CONFIG: neither HOST_SUPABASE_URL nor VITE_SUPABASE_URL is set — the rules proxy to the project and need its address')
  const own = await siteRulesAt(cwd, env)
  /* Netlify's file is written into this build's dist/, so it names the shell where this build kept one; render.yaml is
     committed and read beside a build on Render's own machine, where the build always keeps one (prerender) */
  const rules = withShell(own, fs.existsSync(path.join(dist, 'shell.html')))
  const written: string[] = []
  if (hosts.includes('netlify')) {
    if (!fs.existsSync(dist)) throw new Error('HOST_CONFIG=netlify: dist/ is missing — run the build first')
    fs.writeFileSync(path.join(dist, '_redirects'), netlifyFile(rules, url)); written.push('dist/_redirects')
  }
  if (hosts.includes('render')) { await writeRenderYaml(cwd, env); written.push('render.yaml') }
  return { hosts, written }
}

if (isMain(import.meta.url) && process.argv.includes('--stage')) {
  /* THE PRE-COMMIT HOOK: the site's own .env decides, as it does for dev; nothing unless it names render */
  try {
    const cwd = process.cwd()
    const env = { ...loadEnv('', cwd, ''), ...process.env }
    if (hostsOf(env).includes('render')) {
      const { changed } = await writeRenderYaml(cwd, env, { fromContent: true })
      if (changed) { execFileSync('git', ['add', 'render.yaml'], { cwd, stdio: 'inherit' }); console.log('✔ host-config: render.yaml regenerated and staged') }
    }
  } catch (e: any) { console.error('✖ host-config: ' + (e.message || e) + '\n  render.yaml could not be regenerated, so the commit is stopped; HOST_CONFIG in the site\'s .env asks for it'); process.exitCode = 1 }
} else if (isMain(import.meta.url)) {
  try {
    const { hosts, written } = await writeHostConfig()
    console.log(hosts.length ? `✔ host-config: ${written.join(', ')} (${hosts.join(', ')})` : '✔ host-config: none (HOST_CONFIG names no host)')
  } catch (e: any) { console.error('✖ host-config: ' + (e.message || e)); process.exitCode = 1 }
}

export { PLACEHOLDER }
