/*
 * THE APP'S OWN PAGES AS FILES (build/prerender.mjs). The public pages are baked whole from the content list
 * (publicRoutes); every other address the app draws — the community and its places, the courses and their lessons,
 * checkout, the account, the diagnostics — is found by following the links the app itself draws, from the baked pages
 * and the seeds below, and gets dist/<address>/index.html: the app's shell with that page's own head (title,
 * description, canonical, share card). Every host serves that file at the address's slash form, the one every link
 * gives (src/lib/address.ts), so each of these addresses answers with a page of its own.
 *
 * Each is baked whole, body and head, as an anonymous visitor gets it: a crawler reads the course catalogue, a lesson's
 * outline or a checkout's offer with no script, and a page that is somebody's own (the inbox, billing) is baked as the
 * sign-in prompt a stranger is shown. A browser holding a session keeps that guest page hidden until the app has drawn
 * the member's own (memberGuard, below). An address the app sends
 * elsewhere (an old address, a place the visitor may not open) gets the plain shell, so the app starts there and
 * forwards. Addresses made after the build — a post, a member's own page — reach the app through the host's one
 * catch-all, /* to the shell (build/host-config.mjs).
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
 * A PAGE THAT FAILED TO BAKE STILL ANSWERS AT ITS OWN ADDRESS. The host's catch-all would serve the shell there anyway;
 * the file makes it so on a host whose rules were set by hand and never changed. It is the shell, and the app draws the
 * page in the browser. A file already there is kept. Returns whether it wrote.
 */
export async function keepAddress(dist: string, route: string, shell: string): Promise<boolean> {
  const out = route === '/' ? path.join(dist, 'index.html') : path.join(dist, route.replace(/^\//, ''), 'index.html')
  try { await fs.access(out); return false } catch { /* not there: write the shell */ }
  await fs.mkdir(path.dirname(out), { recursive: true })
  await fs.writeFile(out, shell)
  return true
}

/*
 * THE VISITOR'S VARIANT BEFORE THE FIRST PAINT, WITH NOTHING TO WAIT FOR. A page under a running A/B test is written
 * with every variant: the first in #app (what search engines read), each other one in a <template> after it. A script
 * in <head> reads the visitor's variant, or deals one by the test's weights, and keeps it where the experiments module
 * reads it (lib/experiments.ts decide(): the key dl.exp.v1, in the store's mirror dl.kv, or alone where there is no
 * mirror yet, which the store lifts on its first run). When it is not the one in #app, the script hides #app, and a
 * second script, directly after #app, puts that variant's markup in place and shows it, while the page is still being
 * read. Both run before anything paints; the app then takes over the variant it finds, which is the one it draws.
 */
export const EXPERIMENT_GUARD_ID = 'pk-exp-hide'
type Test = { id: string; shown: string; variants: Array<{ key: string; weight: number }> }
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')
export const variantChooser = (test: Test) =>
  `<script>(function(){try{var T=${scriptJson(test)},K='dl.exp.v1',M='dl.kv',ls=localStorage,raw=ls.getItem(M),mir=raw?JSON.parse(raw):null,a={};` +
  `try{a=JSON.parse((mir?mir[K]:ls.getItem(K))||'null')||{}}catch(e){}` +
  `var c=a[T.id]&&a[T.id].variant,ok=T.variants.some(function(v){return v.key===c});` +
  `if(!ok){var tot=0;T.variants.forEach(function(v){tot+=v.weight>0?v.weight:0});c=T.variants[0].key;` +
  `if(tot){var r=Math.random()*tot;for(var i=0;i<T.variants.length;i++){r-=T.variants[i].weight>0?T.variants[i].weight:0;if(r<=0){c=T.variants[i].key;break}}if(r>0)c=T.variants[T.variants.length-1].key}` +
  `a[T.id]={variant:c,at:Date.now()};var s=JSON.stringify(a);if(mir){mir[K]=s;ls.setItem(M,JSON.stringify(mir))}else ls.setItem(K,s)}` +
  `if(c!==T.shown){document.documentElement.setAttribute('data-pk-variant',c);document.write('<style id="${EXPERIMENT_GUARD_ID}">#app{visibility:hidden}</style>')}}catch(e){}})()</script>`
export const variantSwap = () =>
  `<script>(function(){var c=document.documentElement.getAttribute('data-pk-variant');if(!c)return;var t=document.getElementById('pk-variant-'+c),a=document.getElementById('app');if(t&&a)a.innerHTML=t.innerHTML;var s=document.getElementById('${EXPERIMENT_GUARD_ID}');if(s)s.remove()})()</script>`

/*
 * NO FLASH OF THE GUEST'S PAGE FOR A MEMBER. Every baked page is what an anonymous visitor gets. A browser holding a
 * Supabase session (its `sb-<project>-auth-token` key) hides #app before the first paint, and the app lifts it once it
 * knows who is signed in and has drawn their page (app.ts, on authSettled). A member never sees the guest's page: it is
 * lifted early only when the app cannot come (a script that fails to load, an error before the app is up), and after
 * thirty seconds as the last resort for an app that hangs without failing. Crawlers and guests hold no session and see
 * the baked page at once.
 */
export const MEMBER_GUARD_ID = 'pk-member-hide'
/* with no session stored the visitor is a guest before anything runs: <html data-guest> lets the header that waits for
   the session (atlas.css, .settling) be in place at the first paint, since the guest's header is the one written */
export const memberGuard = () =>
  `<script>try{if(Object.keys(localStorage).some(function(k){return /^sb-.+-auth-token$/.test(k)})){document.write('<style id="${MEMBER_GUARD_ID}">#app{visibility:hidden}</style>');var lift=function(){var s=document.getElementById('${MEMBER_GUARD_ID}');if(s)s.remove()};addEventListener('error',function(e){var t=e&&e.target;if((t&&t.tagName==='SCRIPT')||(e instanceof ErrorEvent&&!(document.getElementById('app')||{}).__vue_app__))lift()},true);addEventListener('unhandledrejection',function(){if(!(document.getElementById('app')||{}).__vue_app__)lift()});setTimeout(lift,30000)}else document.documentElement.setAttribute('data-guest','')}catch(e){}</script>`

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
/*
 * THE STYLES A PAGE DRAWS WITH, in its head. The shell links only the app's own stylesheets; a page's components live in
 * chunks loaded by the app, so without this the page's HTML would be painted unstyled until the app had loaded them. The
 * build's module map (dist/.vite/ssr-manifest.json, build.ssrManifest) names the files of every module the server render
 * drew; each stylesheet the shell does not already link is linked, in the order drawn, and the browser paints nothing
 * before they are in.
 */
export function stylesOf(manifest: Record<string, string[]>, modules: Iterable<string>, shell: string) {
  const seen = new Set<string>()
  const links: string[] = []
  for (const m of modules) for (const file of manifest[m] || []) {
    if (!file.endsWith('.css') || seen.has(file)) continue
    seen.add(file)
    if (shell.includes(`href="${file}"`)) continue
    links.push(`<link rel="stylesheet" crossorigin href="${attr(file)}">`)
  }
  return links.join('\n    ')
}

export function pageFile(shell: string, route: string, out: { html: string; title: string; head: string; look: string; teleports?: string; data?: string; styles?: string }, ab?: { test: Test; variants: Record<string, string> }) {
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
  /* a page under a running A/B test deals the visitor's variant before the first paint; a browser with a session holds
     the guest's page hidden until the app has drawn the member's own (prerender-app.mts) */
  const guards = (ab ? variantChooser(ab.test) : '') + memberGuard()
  doc = doc.replace(/<\/head>/i, `    ${out.styles ? out.styles + '\n    ' : ''}${out.head}\n    ${guards}\n  </head>`)
  if (!/<div id="app"><\/div>/.test(doc)) throw new Error('the shell has no empty <div id="app"></div>')
  const others = ab ? Object.entries(ab.variants).map(([k, html]) => `<template id="pk-variant-${attr(k)}">${html}</template>`).join('') + variantSwap() : ''
  /* the page's data, read by the app before it takes the page over (lib/page-data.ts) */
  const data = out.data ? `<script id="pk-data" type="application/json">${out.data}</script>` : ''
  doc = doc.replace('<div id="app"></div>', () => `<div id="app">${out.html}</div>${others}${data}`)
  /* what the page teleported to <body>, as the body's very first child: the browser takes a body teleport over from
     body.firstChild, so with #app first it would take #app for the teleport and remove the page (Vue's SSR guide) */
  return out.teleports ? doc.replace(/<body([^>]*)>\s*/i, (_m, a) => `<body${a}>${out.teleports}`) : doc
}

/* the links a rendered page draws: followed for the app's own pages */
export const linksIn = (html: string) => [...html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
