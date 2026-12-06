/*
 * THE APP'S OWN PAGES AS FILES (build/prerender.mjs). The public pages are baked whole from the content list
 * (publicRoutes); every other address the app draws — the community and its places, the courses and their lessons,
 * checkout, the account, the diagnostics — is found by following the links the app itself draws, from the baked pages
 * and the seeds below, and gets dist/<address>/index.html: the app's shell with that page's own head (title,
 * description, canonical, share card). A host that serves only files at their exact address (Render) then answers each
 * of these addresses with a page of its own.
 *
 * Only the head is baked, never the body: what these pages show depends on who is signed in, and a body drawn for
 * the build's anonymous visitor would show a member the guest's page until the app started. An address the app sends
 * elsewhere (an old address, a place the visitor may not open) gets the plain shell, so the app starts there and
 * forwards; with no file it would answer with nothing. Addresses made after the build —
 * a post, a member's own page — still reach the app through the host's fallback.
 */

/* where following stops: the dev and build-only pages, the API and the backend's rooms, files */
const NEVER = [/^\/admin(\/|$)/, /^\/__/, /^\/api(\/|$)/, /^\/v1(\/|$)/, /^\/embed(\/|$)/, /^\/share(\/|$)/, /^\/assets(\/|$)/, /\.[a-z0-9]+$/i]

/* an address worth a file: a path of this site, without its query, hash or trailing slash */
import fs from 'node:fs/promises'
import path from 'node:path'

export function addressOf(href: string, origin: string): string | null {
  let u: URL
  try { u = new URL(href, origin + '/') } catch { return null }
  if (u.origin !== origin || !/^https?:$/.test(u.protocol)) return null
  const p = u.pathname.replace(/\/+$/, '') || '/'
  return NEVER.some((x) => x.test(p)) ? null : p
}

/* the shell with the page's own head in place of its own */
export function shellWithHead(shell: string, head: string) {
  if (!/<head[^>]*>[\s\S]*<\/head>/i.test(shell)) throw new Error('the shell has no <head>')
  return shell.replace(/(<head[^>]*>)[\s\S]*(<\/head>)/i, (_m, open, close) => open + head + close)
}

/* the addresses every app has whether or not a baked page links to them; the rest are followed */
export function appSeeds(communityPath: string | undefined) {
  return ['/app', '/account', '/billing', '/checkout', '/courses', communityPath || '/feed']
}

/*
 * A PAGE THAT FAILED TO BAKE STILL ANSWERS. On Render a file is served only at its exact address and the fallback
 * rewrites /x to /x/index.html, so an address the build knows but could not bake would answer with an empty page.
 * It gets the shell instead, and the app draws it in the browser. A file already there is kept. Returns whether it wrote.
 */
export async function keepAddress(dist: string, route: string, shell: string): Promise<boolean> {
  const out = route === '/' ? path.join(dist, 'index.html') : path.join(dist, route.replace(/^\//, ''), 'index.html')
  try { await fs.access(out); return false } catch { /* not there: write the shell */ }
  await fs.mkdir(path.dirname(out), { recursive: true })
  await fs.writeFile(out, shell)
  return true
}

/*
 * NO FLASH OF THE OTHER VARIANT. A page under a running A/B test is baked with whichever variant the build's browser
 * was dealt; a visitor dealt the other one would see the baked one, then the app's swap. The baked copy is kept (search
 * engines read it) but hidden until the app has drawn this visitor's variant (LandingPage removes the style), and shown
 * regardless after three seconds, so a failed script never leaves a blank page.
 */
export const EXPERIMENT_GUARD_ID = 'pk-exp-hide'
export const experimentGuard = () =>
  `<style id="${EXPERIMENT_GUARD_ID}">#app{visibility:hidden}</style><script>setTimeout(function(){var s=document.getElementById('${EXPERIMENT_GUARD_ID}');if(s)s.remove()},3000)</script>`

/*
 * THE BUILD'S PROMISE: every address it knows has a page. Run last, whatever happened before it (a page that failed,
 * a prerender skipped or without a browser): each route's index.html must exist and hold something; a missing or empty
 * one gets the shell. Returns the addresses that got the shell and those that still have no page, which fail the build.
 */
export async function ensureEveryAddress(dist: string, routes: string[], shell: string): Promise<{ shelled: string[]; missing: string[] }> {
  const fileOf = (r: string) => r === '/' ? path.join(dist, 'index.html') : path.join(dist, r.replace(/^\//, ''), 'index.html')
  const size = async (f: string) => { try { return (await fs.stat(f)).size } catch { return -1 } }
  const shelled: string[] = [], missing: string[] = []
  for (const r of routes) {
    const f = fileOf(r)
    if ((await size(f)) > 0) continue
    try { await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, shell); shelled.push(r) } catch { /* checked below */ }
    if ((await size(f)) <= 0) missing.push(r)
  }
  return { shelled, missing }
}
