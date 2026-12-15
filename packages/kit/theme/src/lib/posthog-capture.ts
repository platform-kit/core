/*
 * PostHog capture for the theme's own pages.
 *
 * posthog-js is already a dependency (it is the kit's PostHog-compatible analytics door's
 * official client). The theme loads it after first paint — never blocking the page — pointed at
 * the site's own origin as `api_host`, with the site's registered browser source key. Session
 * recording, autocapture and exception capture then come from posthog-js itself, through the
 * same `/api/events` door the drop-in script and every other PostHog SDK use.
 *
 * `startBugCapture()` starts posthog-js and hooks the page's unhandled errors and rejections.
 * `reportBug()` is the manual door (`window.reportPlatformKitBug`). Both write through
 * posthog-js's `captureException` (an `$exception` event through the door) and through the
 * existing `record_bug_report` RPC chain — one capture, two records, both first-party.
 *
 * Where posthog-js is blocked or recording is off, reports still send without replay.
 */
import { EventType, type eventWithTime } from 'rrweb'
import { sources as siteSources } from '#site/analytics'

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
    const s = (siteSources || []).find((x: any) => x.hosts === '*' || (x.hosts || []).includes(location.hostname))
    return s?.key || ''
  } catch { return '' }
}

/* ---- posthog-js, loaded after first paint ---- */
let ph: any = null
let phReady = false
let phPending: Array<(ph: any) => void> = []

const loadPostHog = async () => {
  if (phReady) return ph
  try {
    const mod = await import('posthog-js')
    ph = mod.default || mod
  } catch { /* posthog-js unavailable; reports still send through the RPC chain */ }
  phReady = true
  for (const fn of phPending) try { fn(ph) } catch { /* none */ }
  phPending = []
  return ph
}

const phRun = (fn: (ph: any) => void) => {
  if (phReady) { try { fn(ph) } catch { /* none */ } }
  else phPending.push(fn)
}

/* ---- rolling replay buffer from posthog-js's session recording ---- */
const MAX_EVENTS = 300
let replayEvents: eventWithTime[] = []

const snapshotReplay = () => {
  /* posthog-js keeps its own recording buffer; ask it for the recent events */
  let events: eventWithTime[] = []
  try {
    const sr = ph?.sessionRecording
    if (sr && typeof sr.getEvents === 'function') events = sr.getEvents() || []
  } catch { /* none */ }
  const meaningful = events.filter((e) => e.type !== EventType.Meta)
  if (!meaningful.length) return null
  return { events: events.slice(-MAX_EVENTS) }
}

/* ---- send chain: RPC first, edge function fallback, direct fetch last ---- */
import { getSupabase } from 'platformkit/lib/supabase-env.js'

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
  const payload = {
    name: trim(extra?.['name'], 200),
    href: location.href,
    ...extra,
    ...buildMeta(),
    replay: snapshotReplay(),
  }
  void send({
    source: 'browser',
    fingerprint: hash([msg, location.pathname, trim(extra?.['name'], 120), trim(extra?.['stack'], 1000).split('\n').slice(0, 3).join('\n')]),
    route: location.pathname,
    message: msg,
    stack: trim(extra?.['stack'], 12000),
    payload,
  })
  /* posthog-js's own exception capture: an $exception event through the door */
  phRun((p: any) => {
    try { p.captureException(new Error(msg), { ...extra, ...buildMeta(), replay: snapshotReplay() }) } catch { /* never breaks the page */ }
  })
  if (modalWanted()) showModal(msg, trim(extra?.['stack'], 12000), payload)
}

export function startBugCapture() {
  void loadPostHog()
  phRun((p: any) => {
    try {
      const key = sourceKeyOf()
      if (!key) return
      p.init(key, {
        api_host: location.origin,
        autocapture: true,
        capture_pageview: true,
        capture_pageleave: true,
        persistence: 'localStorage+cookie',
        debug: false,
      })
      p.startSessionRecording()
    } catch { /* recording off or blocked */ }
  })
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
