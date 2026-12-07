/*
 * THE APP'S OWN PAGES AS FILES (build/prerender.mjs). The public pages are baked whole from the content list
 * (publicRoutes); every other address the app draws — the community and its places, the courses and their lessons,
 * checkout, the account, the diagnostics — is found by following the links the app itself draws, from the baked pages
 * and the seeds below, and gets dist/<address>/index.html: the app's shell with that page's own head (title,
 * description, canonical, share card). A host that serves only files at their exact address (Render) then answers each
 * of these addresses with a page of its own.
 *
 * Each is baked whole, body and head, as an anonymous visitor gets it: a crawler reads the course catalogue, a lesson's
 * outline or a checkout's offer with no script, and a page that is somebody's own (the inbox, billing) is baked as the
 * sign-in prompt a stranger is shown. A browser holding a session keeps that guest page hidden until the app has drawn
 * the member's own (memberGuard, below). An address the app sends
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
 * NO FLASH OF THE GUEST'S PAGE FOR A MEMBER. Every baked page is what an anonymous visitor gets. A browser holding a
 * Supabase session (its `sb-<project>-auth-token` key) hides #app before the first paint, and the app lifts it once it
 * knows who is signed in and has drawn their page (app.ts, on authSettled); after three seconds it is lifted regardless,
 * so a failed script never leaves a blank page. Crawlers and guests hold no session and see the baked page at once.
 */
export const MEMBER_GUARD_ID = 'pk-member-hide'
export const memberGuard = () =>
  `<script>try{if(Object.keys(localStorage).some(function(k){return /^sb-.+-auth-token$/.test(k)})){document.write('<style id="${MEMBER_GUARD_ID}">#app{visibility:hidden}</style>');setTimeout(function(){var s=document.getElementById('${MEMBER_GUARD_ID}');if(s)s.remove()},3000)}}catch(e){}</script>`

/*
 * THE READER'S THEME BEFORE THE FIRST PAINT. A written page paints before any module runs, so the choice main.ts applies
 * would arrive after a dark reader had seen the page light. The same read, from the store's synchronous mirror
 * (src/lib/store.ts, 'dl.kv') or the key it was kept under before, runs first in <head>.
 */
export const themeScript = () =>
  `<script>try{var t=JSON.parse(localStorage.getItem('dl.kv')||'{}')['dl.theme']||localStorage.getItem('dl.theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}</script>`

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

const attr = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const text = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')

/* THE PAGE AS A FILE: the shell with the page's markup in #app, its own head, and the guards. Built from the shell
   every time, so nothing of one page reaches the next. */
export function pageFile(shell: string, route: string, out: { html: string; title: string; head: string; look: string; teleports?: string }) {
  let doc = shell.replace(/<html([^>]*)>/i, (_m, a) => {
    const kept = String(a).replace(/\s(data-prerendered|data-look)="[^"]*"/g, '')
    return `<html${kept} data-prerendered="${attr(route)}"${out.look ? ` data-look="${attr(out.look)}"` : ''}>`
  })
  /* the reader's saved theme, first thing in <head>, before anything paints (prerender-app.mts) */
  doc = doc.replace(/<head([^>]*)>/i, (_m, h) => `<head${h}>\n    ${themeScript()}`)
  if (out.title) doc = doc.replace(/<title>[\s\S]*?<\/title>/i, `<title>${text(out.title)}</title>`)
  if (out.head) {
    /* the page's own description, canonical and share card in place of the shell's defaults */
    doc = doc.replace(/[ \t]*<meta\s+(?:name|property)="(?:description|robots|og:[^"]+|twitter:[^"]+)"[^>]*>\s*\n?/gi, '')
      .replace(/[ \t]*<link\s+rel="canonical"[^>]*>\s*\n?/gi, '')
  }
  /* a page under a running A/B test stays hidden until the app has drawn the visitor's own variant; a browser with a
     session holds the guest's page hidden until the app has drawn the member's own (prerender-app.mts) */
  const guards = (out.html.includes('data-experiment') ? experimentGuard() : '') + memberGuard()
  doc = doc.replace(/<\/head>/i, `    ${out.head}\n    ${guards}\n  </head>`)
  if (!/<div id="app"><\/div>/.test(doc)) throw new Error('the shell has no empty <div id="app"></div>')
  doc = doc.replace('<div id="app"></div>', () => `<div id="app">${out.html}</div>`)
  /* what the page teleported to <body>, as the body's very first child: the browser takes a body teleport over from
     body.firstChild, so with #app first it would take #app for the teleport and remove the page (Vue's SSR guide) */
  return out.teleports ? doc.replace(/<body([^>]*)>\s*/i, (_m, a) => `<body${a}>${out.teleports}`) : doc
}

/* the links a rendered page draws: followed for the app's own pages */
export const linksIn = (html: string) => [...html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
