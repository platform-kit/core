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
