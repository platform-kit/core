/*
 * PostHog capture for the theme's own pages.
 *
 * posthog-js is already a dependency (it is the kit's PostHog-compatible analytics door's
 * official client). The theme loads it after first paint — never blocking the page — pointed at
 * the site's own origin as `api_host`, with the site's registered browser source key. Autocapture,
 * page views and exception events then come from posthog-js itself, through the same `/api/events`
 * door the drop-in script and every other PostHog SDK use. A site with no source loads none of it.
 *
 * The replay on a bug report is not posthog-js's: it only sends recordings away as it makes them,
 * and has no way to hand back the last moments (lib/bug-replay.ts keeps those).
 *
 * `startBugCapture()` starts both and hooks the page's unhandled errors and rejections.
 * `reportBug()` is the manual door (`window.reportPlatformKitBug`). Both write through
 * posthog-js's `captureException` (an `$exception` event through the door) and through the
 * existing `record_bug_report` RPC chain — one capture, two records, both first-party.
 *
 * Where posthog-js or the recorder is blocked, reports still send, without what it would have added.
 */
import { startReplay, takeReplay } from './bug-replay.js'
import { sources as siteSources } from '#site/analytics'
import { assignedVariant } from 'platformkit/lib/experiments.js'
import { actionableOf, placeOf } from 'platformkit/lib/heatmap-keys.js'

declare const __PK_KIT_VERSION__: string | undefined
declare const __PK_SITE_VERSION__: string | undefined
declare const __PK_COMMIT_SHA__: string | undefined

const trim = (s: unknown, n = 4000) => String(s ?? '').slice(0, n)
const hash = (parts: Array<string | null | undefined>) => {
  let x = 0x811c9dc5
  const text = parts.filter(Boolean).join('|')
  for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0 }
  return x.toString(16).padStart(8, '0')
}
const buildMeta = () => ({
  kitVersion: typeof __PK_KIT_VERSION__ !== 'undefined' ? __PK_KIT_VERSION__ : null,
  siteVersion: typeof __PK_SITE_VERSION__ !== 'undefined' ? __PK_SITE_VERSION__ : null,
  commitSha: typeof __PK_COMMIT_SHA__ !== 'undefined' ? __PK_COMMIT_SHA__ : null,
})

/* the site's own browser source key — the same key the drop-in script embeds at build time */
const sourceKeyOf = () => {
  try {
    const s = (siteSources || []).find((x: any) => x.key)
    return s?.key || ''
  } catch { return '' }
}

declare global {
  interface Window {
    posthog?: any
  }
}

/* ---- posthog-js, loaded after first paint ---- */
let ph: any = null
let phReady = false
let phOff = false   /* no analytics source: nothing is loaded, so nothing waits for it */
let phPending: Array<(ph: any) => void> = []

const loadPostHog = async () => {
  if (phReady) return ph
  try {
    const mod = await import('posthog-js')
    ph = mod.posthog || mod.default || mod
    window.posthog = ph
  } catch (e) { console.error("posthog-js load failed:", e) }
  phReady = true
  for (const fn of phPending) try { fn(ph) } catch { /* none */ }
  phPending = []
  return ph
}

const phRun = (fn: (ph: any) => void) => {
  if (phOff) return
  if (phReady) { try { fn(ph) } catch { /* none */ } }
  else phPending.push(fn)
}

/* ---- send chain: RPC first, edge function fallback, direct fetch last ---- */
import { configured, getSupabase } from 'platformkit/lib/supabase-env.js'

async function send(payload: any) {
  try {
    const supabase = await getSupabase()
    const rpc = await (supabase as any).rpc('record_bug_report', {
      p_fingerprint: payload.fingerprint,
      p_source: payload.source || 'browser',
      p_message: payload.message,
      p_stack: payload.stack || null,
      p_function: null,
      p_route: payload.route || location.pathname,
      p_payload: payload.payload || {},
    })
    if (!rpc?.error) return true
    const { error } = await supabase.functions.invoke('bug-report', { body: payload })
    if (!error) return true
  } catch { /* fall through to direct fetch */ }
  try {
    const r = await fetch('/v1/bug-report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true,
    })
    return r.ok
  } catch { return false }
}

/* ---- reporting ---- */
const modalWanted = () => {
  try { return new URLSearchParams(location.search).get('bug') === '1' } catch { return false }
}

export function reportBug(message: unknown, extra: Record<string, unknown> = {}) {
  const msg = trim(message, 2000)
  if (!msg) return
  const fingerprint = hash([msg, location.pathname, trim(extra?.['name'], 120), trim(extra?.['stack'], 1000).split('\n').slice(0, 3).join('\n')])
  const replay = takeReplay(fingerprint)
  const payload = {
    name: trim(extra?.['name'], 200),
    href: location.href,
    ...extra,
    ...buildMeta(),
    ...(replay ? { replay } : {}),
  }
  void send({
    source: 'browser',
    fingerprint,
    route: location.pathname,
    message: msg,
    stack: trim(extra?.['stack'], 12000),
    payload,
  })
  /* posthog-js's own exception capture: an $exception event through the door, without the replay (the door refuses a row that size) */
  phRun((p: any) => {
    try { p.captureException(new Error(msg), { ...extra, ...buildMeta() }) } catch { /* never breaks the page */ }
  })
  if (modalWanted()) showModal(msg, trim(extra?.['stack'], 12000), payload)
}

/* main.ts and app.ts both start it, whichever a page runs first: once, or every error is reported twice */
let capturing = false
export function startBugCapture() {
  if (capturing) return
  capturing = true
  if (configured) startReplay()   /* with no backend a report has nowhere to go */
  const key = sourceKeyOf()
  if (key) startPostHog(key)
  else phOff = true
  watchErrors()
}

function startPostHog(key: string) {
  void loadPostHog()
  loadPageVersions()
  watchClicks()
  watchScroll()
  phRun((p: any) => {
    try {
      const functionsBase = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1'
      p.init(key, {
        api_host: functionsBase + '/ingest',
        autocapture: true,
        capture_pageview: true,
        capture_pageleave: true,
        persistence: 'localStorage+cookie',
        debug: false,
        /* the parts of PostHog this site's door does not serve: never asked for, so no page reports a failed request */
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        /* heatmaps: each click names the page version it happened on and the visitor's variant there */
        before_send: (event: any) => {
          if (!event || event.event !== '$autocapture') return event
          const props = event.properties || (event.properties = {})
          if (props.page_held) { delete props.page_held; return event }
          Object.assign(props, heatmapLabel(), clickSpot())
          const coming = !props.page_version && versionsComing()
          if (!coming) return event
          holdClick(p, event, coming)
          return null
        },
      })
    } catch { /* blocked */ }
  })
}

function watchErrors() {
  const onErr = (message: string, payload: Record<string, unknown>) => {
    const fallbackStack = [
      trim(payload.stack, 12000),
      payload.filename ? `at ${payload.filename}:${payload.line || '?'}:${payload.column || '?'}` : '',
      payload.name ? `error type: ${payload.name}` : '',
    ].filter(Boolean).join('\n')
    reportBug(message, { ...payload, stack: fallbackStack })
  }
  addEventListener('error', (event: ErrorEvent) => {
    const error = event.error as Error | undefined
    onErr(error?.message || event.message || 'Script error', {
      name: error?.name || 'Error', stack: error?.stack || '', filename: event.filename || '', line: event.lineno || null, column: event.colno || null,
    })
  })
  addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason
    if (reason instanceof Error) return onErr(reason.message, { name: reason.name, stack: reason.stack || '' })
    onErr(trim(reason, 2000), { name: 'UnhandledRejection' })
  })
  ;(window as any).reportPlatformKitBug = (message: string, details?: Record<string, unknown>) => {
    reportBug(message, { ...(details || {}), name: 'ManualReport', stack: trim(details?.stack, 12000) })
  }
}

/* ---- heatmaps: the page version and variant a click carries (build/heatmap-snapshots.mts writes the map) ---- */
let pageVersions: Record<string, { v: string; t?: string }> | null = null
/* the answer being waited for, when one is: a click made meanwhile waits for it (holdClick) */
let asking: Promise<void> | null = null
const waitFor = (answer: Promise<void>) => { const mine: Promise<void> = answer.then(() => { if (asking === mine) asking = null }); asking = mine }
let versionsComing = (): Promise<void> | null => asking
/* A CLICK MADE BEFORE THE PAGE'S VERSION IS KNOWN is sent once it is, as of when it was made and for the page it was made
   on; a reader who leaves first sends it without one */
const held = new Set<() => void>()
function holdClick(p: any, event: any, coming: Promise<void>) {
  const path = location.pathname
  const go = () => {
    if (!held.delete(go)) return
    p.capture(event.event, { ...event.properties, ...heatmapLabel(path), page_held: true }, { timestamp: event.timestamp, transport: 'sendBeacon' })
  }
  held.add(go)
  coming.then(go)
}
const loadPageVersions = () => {
  if (pageVersions) return
  pageVersions = {}
  addEventListener('pagehide', () => { for (const go of [...held]) go() })
  if (import.meta.env.DEV) { devPageVersions(); return }
  waitFor(fetch('/page-versions.json').then((r) => (r.ok ? r.json() : {})).then((m) => { pageVersions = m || {} }).catch(() => { /* no copies: clicks carry no version */ }))
}
/* the dev server renders a page's version when it is asked for (build/heatmap-snapshots.mts, devHeatmaps): each page
   the reader is on is asked for once, and again after a saved file has changed what the server would render */
function devPageVersions() {
  let asked = ''
  const ask = () => {
    const p = location.pathname
    if (p === asked) return
    asked = p
    waitFor(fetch('/page-versions.json?path=' + encodeURIComponent(p)).then((r) => (r.ok ? r.json() : {})).then((m) => { Object.assign(pageVersions || (pageVersions = {}), m || {}) }).catch(() => { /* none: clicks carry no version */ }))
  }
  ask()
  versionsComing = () => { ask(); return asking }
  setInterval(ask, 1000)
  if (import.meta.hot) import.meta.hot.on('vite:afterUpdate', () => { pageVersions = {}; asked = ''; ask() })
}
const heatmapLabel = (path = location.pathname): Record<string, string> => {
  const p = path.replace(/\/+$/, '') || '/'
  const hit = pageVersions && (pageVersions[p] || pageVersions[p + '/'])
  if (!hit) return {}
  return hit.t ? { page_version: hit.v, page_variant: assignedVariant(hit.t) } : { page_version: hit.v }
}

/* WHERE IN ITS ELEMENT a click landed, as a share of the element's width and height (spot_x, spot_y: 0 at the left
   or top, 1 at the right or bottom). The heatmap draws it at that share of the element wherever the element is laid
   out, so it holds at any width. The element is the one the click is about (actionableOf, the rule the heatmap
   matches by); a click from the keyboard has no point and gets none. */
let lastClick: { target: Element; x: number; y: number; pointer: boolean } | null = null
function watchClicks() {
  addEventListener('click', (e: MouseEvent) => {
    if (e.target instanceof Element) lastClick = { target: e.target, x: e.clientX, y: e.clientY, pointer: e.detail > 0 }
  }, { capture: true, passive: true })
}
const clickSpot = (): Record<string, number> => {
  const c = lastClick
  lastClick = null
  if (!c || !c.pointer) return {}
  const r = actionableOf(c.target).getBoundingClientRect()
  if (!r.width || !r.height) return {}
  const share = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000
  return { spot_x: share((c.x - r.left) / r.width), spot_y: share((c.y - r.top) / r.height) }
}

/* HOW FAR DOWN each page view got, for the heatmap's scroll map: the deepest block of the page that came into view,
   named by its place under the app's root (lib/heatmap-keys.ts), and how much of it (part, 0–1). A place, not a
   pixel depth, so the map is drawn on the page as laid out at any width. Sent once per page view, as a page_scroll
   event, when the reader moves to another page or leaves. Its listeners are added before posthog-js starts, so on
   leaving they run first and the event is queued before posthog-js sends what it holds. */
const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,figure,img,video,iframe,table,form,section,article,header,footer,aside'
function watchScroll() {
  let path = location.pathname, deepest = -1, place = '', part = 0, blocks: Element[] = [], listed = 0, sent = false
  const list = () => {
    const root = document.getElementById('app')
    blocks = root ? Array.from(root.querySelectorAll(BLOCKS)) : []
    listed = Date.now()
  }
  const measure = () => {
    /* a block the page has redrawn since measures as nothing, so one that has left the page has the list made again */
    if (Date.now() - listed > 2000 || blocks.some((b) => !b.isConnected)) list()
    const bottom = innerHeight
    /* the last block (in page order) whose top is above the bottom of the window */
    let lo = 0, hi = blocks.length - 1, at = -1
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (blocks[mid].getBoundingClientRect().top < bottom) { at = mid; lo = mid + 1 } else hi = mid - 1 }
    if (at < 0) return
    const r = blocks[at].getBoundingClientRect()
    const seen = r.height ? Math.min(1, Math.max(0, (bottom - r.top) / r.height)) : 1
    if (at > deepest || (at === deepest && seen > part)) { deepest = at; part = seen; place = placeOf(blocks[at]) }
  }
  /* once per page view: when the window is hidden (the last moment a phone gives), else when the reader moves on */
  const send = () => {
    if (sent || !place) return
    sent = true
    const props = { block: place, part: Math.round(part * 100) / 100, ...heatmapLabel(path) }
    phRun((p: any) => p.capture('page_scroll', props, { transport: 'sendBeacon' }))
  }
  const next = () => { send(); path = location.pathname; deepest = -1; place = ''; part = 0; listed = 0; sent = false }
  let queued = false
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; measure() }) } }, { passive: true })
  setInterval(() => { if (location.pathname !== path) next(); else measure() }, 1000)
  addEventListener('pagehide', send)
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { measure(); send() } })
}

/* ---- modal (opt-in via ?bug=1) ---- */
let open = false
function showModal(message: string, stack: string, basePayload: Record<string, unknown>) {
  if (open) return
  open = true
  const wrap = document.createElement('div')
  wrap.id = 'pk-bug-modal'
  const mobile = window.innerWidth <= 700
  wrap.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.56);display:flex;align-items:${mobile ? 'flex-end' : 'center'};justify-content:center;padding:${mobile ? '8px' : '16px'}`
  const card = document.createElement('div')
  card.style.cssText = `width:${mobile ? '100%' : 'min(700px,100%)'};max-height:${mobile ? '96vh' : '90vh'};overflow:auto;background:#101114;color:#f2f4f8;border:1px solid #2a2e39;border-radius:${mobile ? '12px 12px 0 0' : '14px'};padding:${mobile ? '14px' : '18px'};font:14px system-ui;box-shadow:0 20px 60px rgba(0,0,0,.45)`
  const details = trim(stack || [
    basePayload.filename ? `file: ${basePayload.filename}` : '',
    basePayload.line ? `line: ${basePayload.line}` : '',
    basePayload.column ? `column: ${basePayload.column}` : '',
    basePayload.name ? `type: ${basePayload.name}` : '',
  ].filter(Boolean).join('\n'), 12000)
  card.innerHTML = `
    <h2 style="margin:0 0 8px 0;font-size:20px;">Something went wrong</h2>
    <p style="margin:0 0 6px 0;opacity:.95;">You can send a bug report now. We automatically include technical details.</p>
    <p style="margin:0 0 12px 0;opacity:.75;font-size:12px;">What happened: <b>${trim(message, 260)}</b></p>
    <div style="margin:0 0 10px 0;padding:8px 10px;background:#171922;border:1px solid #2a2e39;border-radius:8px;white-space:pre-wrap;word-break:break-word;">${trim(message, 1000)}</div>
    <label style="display:block;margin:0 0 6px 0;font-weight:600;">What were you doing when this happened?</label>
    <textarea id="pk-bug-notes" rows="4" style="width:100%;box-sizing:border-box;background:#0d0f14;color:#f2f4f8;border:1px solid #2a2e39;border-radius:8px;padding:8px;"></textarea>
    <p id="pk-bug-state" style="margin:10px 0 0 0;min-height:18px;opacity:.85;font-size:12px;"></p>
    <details style="margin:10px 0;"><summary style="cursor:pointer;">Technical details</summary><pre style="white-space:pre-wrap;word-break:break-word;opacity:.85;max-height:${mobile ? '160px' : '260px'};overflow:auto;">${details || '(details unavailable)'}</pre></details>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-direction:${mobile ? 'column-reverse' : 'row'};">
      <button id="pk-bug-dismiss" style="padding:10px 12px;border-radius:8px;border:1px solid #2a2e39;background:#11151f;color:#f2f4f8;${mobile ? 'width:100%;' : ''}">Dismiss</button>
      <button id="pk-bug-send" style="padding:10px 12px;border-radius:8px;border:0;background:#2b6cf5;color:#fff;${mobile ? 'width:100%;' : ''}">Send report</button>
    </div>`
  wrap.appendChild(card)
  document.body.appendChild(wrap)

  const close = () => { open = false; wrap.remove() }
  ;(card.querySelector('#pk-bug-dismiss') as HTMLButtonElement).onclick = close
  ;(card.querySelector('#pk-bug-send') as HTMLButtonElement).onclick = async () => {
    const sendBtn = card.querySelector('#pk-bug-send') as HTMLButtonElement
    const state = card.querySelector('#pk-bug-state') as HTMLParagraphElement
    const notes = trim((card.querySelector('#pk-bug-notes') as HTMLTextAreaElement).value || '', 4000)
    sendBtn.disabled = true
    sendBtn.textContent = 'Sending…'
    state.textContent = 'Sending report…'
    const ok = await send({
      source: 'browser',
      fingerprint: hash([message, location.pathname, trim(basePayload.name, 120), stack.split('\n').slice(0, 3).join('\n')]),
      route: location.pathname,
      message,
      stack,
      payload: { ...basePayload, notes, href: location.href, sentAt: new Date().toISOString() },
    })
    if (ok) {
      state.textContent = 'Thanks — your report was sent.'
      setTimeout(close, 800)
      return
    }
    sendBtn.disabled = false
    sendBtn.textContent = 'Send report'
    state.textContent = 'Could not send report. Please copy technical details and try again.'
  }
}
