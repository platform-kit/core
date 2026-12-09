/*
 * DEV FOLLOWS THE SAME RULES (openspec: serve-with-nginx): `platformkit dev` applies the merged rule list the build
 * writes to dist/_redirects — the kit's rules for the enabled modules and the site's own, the site's winning — as
 * nginx and a static host do: a file first, then each rule (a proxy to the local stack, a path, a redirect), a missing
 * file with an extension as 404, every other address to the app. The list is read again when a _redirects changes.
 *
 * Dev builds no pages, so a path rule goes on to Vite; `platformkit build` then `platformkit serve` shows prebuilt HTML.
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import type { Plugin } from 'vite'

export type Rule = { source: string; to: string; status: number; comment?: string }

/* the rule an address falls under, the fallback aside: an exact source, or a trailing /* by its prefix */
export function matchRule(rules: Rule[], pathname: string) {
  for (const rule of rules) {
    if (rule.source === '/*') continue
    if (rule.source.endsWith('/*')) {
      const prefix = rule.source.slice(0, -1)
      if (pathname.startsWith(prefix)) return { rule, splat: pathname.slice(prefix.length) }
    } else if (pathname === rule.source) return { rule, splat: '' }
  }
  return null
}

/* a file with an extension that is not a page: what nginx answers 404 for when the build did not write it */
export const isFileAddress = (pathname: string) => /\.[A-Za-z0-9]+$/.test(pathname) && !/\.html?$/.test(pathname)

function proxy(req: http.IncomingMessage, res: http.ServerResponse, target: string) {
  const u = new URL(target)
  const headers: any = { ...req.headers, host: u.host, 'x-forwarded-host': req.headers.host || '', 'x-forwarded-proto': 'http' }
  const up = (u.protocol === 'https:' ? https : http).request(u, { method: req.method, headers }, (r) => { res.writeHead(r.statusCode || 502, r.headers); r.pipe(res) })
  up.on('error', (e) => { if (!res.headersSent) { res.statusCode = 502; res.end('platformkit dev: ' + target + ' did not answer — ' + e.message) } })
  req.pipe(up)
}

export function servedRulesDev({ root, publicDir, load, backend }: { root: string; publicDir: string; load: () => Promise<Rule[]>; backend: () => string }): Plugin {
  let rules: Rule[] = []
  const refresh = async () => { try { rules = await load() } catch (e: any) { console.warn('platformkit dev: the rules could not be read — ' + e.message) } }
  return {
    name: 'platformkit:served-rules',
    apply: 'serve',
    async configureServer(server) {
      await refresh()
      server.watcher.on('change', (f: string) => { if (path.basename(f) === '_redirects') refresh() })
      server.middlewares.use((req: any, res: any, next: any) => {
        const url = new URL(req.url || '/', 'http://dev')
        let pathname = url.pathname
        try { pathname = decodeURIComponent(pathname) } catch { /* as it came */ }
        req.__platformkitPath = pathname
        /* a file first, as on every host */
        if (fs.existsSync(path.join(publicDir, pathname)) && fs.statSync(path.join(publicDir, pathname)).isFile()) return next()
        const m = matchRule(rules, pathname)
        if (!m) return next()
        if (m.rule.to.startsWith('$SUPABASE_URL') && !backend()) { res.statusCode = 502; return res.end('platformkit dev: ' + m.rule.source + ' reaches the backend, and VITE_SUPABASE_URL is not set') }
        const dest = m.rule.to.split('$SUPABASE_URL').join(backend().replace(/\/+$/, '')).replace(':splat', m.splat)
        if (m.rule.status === 301 || m.rule.status === 302) { res.statusCode = m.rule.status; res.setHeader('Location', dest + url.search); return res.end() }
        if (/^https?:\/\//.test(dest)) return proxy(req, res, dest + url.search)
        req.url = dest + url.search
        return next()
      })
      /* after Vite's own files and its fallback to the app: a file address that reached the fallback is missing */
      return () => {
        server.middlewares.use((req: any, res: any, next: any) => {
          if (String(req.url || '').startsWith('/index.html') && isFileAddress(req.__platformkitPath || '')) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.end('Not found') }
          next()
        })
      }
    },
  }
}
