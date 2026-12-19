/*
 * EVERY FUNCTION STARTS HERE (openspec: two-factor-auth). `serve(handler)` is Deno.serve with one thing round it: the
 * request's own context — which function this is, and what the caller check found about the person calling — so the
 * two places that decide what a caller may do (getUser in lib.ts, rolesOf in roles.ts) read the same answer for the
 * same request, and a function cannot forget to ask. A request refused for want of two-step sign-in leaves here as
 * one answer, 403 `two_factor_required`, whichever function it reached; one whose caller could not be checked, as 503
 * `sign_in_unchecked` with Retry-After.
 *
 * Small on purpose: three functions import nothing else of the shared code, and this must not bring a client with it.
 * `build/serve-everywhere.test.mts` refuses a function that calls Deno.serve itself.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { cors as CORS } from './cors.ts'
import { pauseAnswer, type Webhook } from './maintenance.ts'
export type { Webhook } from './maintenance.ts'

type ErrorReport = { req: Request, fn: string, error: unknown }
type ErrorReporter = (report: ErrorReport) => Promise<void> | void
let reportUnhandled: ErrorReporter | null = null
export const setErrorReporter = (reporter: ErrorReporter | null) => { reportUnhandled = reporter }

/* every function request is recorded as a $function_request event through the same analytics door
   the browser uses — fire-and-forget, never masks the original response or failure */
async function reportFunctionRequest(req: Request, fn: string, status: number, durationMs: number) {
  if (fn === 'ingest') return   /* it runs in this wrapper too: reporting its own requests would never end */
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!url || !key) return
    const route = new URL(req.url).pathname
    const nil = '00000000-0000-0000-0000-000000000000'
    const body = JSON.stringify({
      batch: [{
        type: '$function_request',
        session_id: nil,
        anon_id: nil,
        path: route,
        props: {
          function: fn,
          method: req.method,
          status,
          duration_ms: durationMs,
        },
        occurred_at: new Date().toISOString(),
      }]
    })
    await fetch(`${url.replace(/\/+$/, '')}/functions/v1/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body,
    }).catch(() => { /* never masks the original failure */ })
  } catch { /* never masks the original failure */ }
}

export type RequestContext = {
  fn: string
  /* people whose staff roles wait for the second step on this request (a requirement covering them reaches the admin) */
  staffHeld: Set<string>
}
const store = new AsyncLocalStorage<RequestContext>()
export const requestContext = (): RequestContext | undefined => store.getStore()

/* what the caller check ends a request with; serve() answers it, so a function that catches its own errors lets it through */
export class CallerRefusal extends Error {
  status: number
  code: string
  retryAfter?: number
  constructor(message: string, status: number, code: string, retryAfter?: number) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter }
}
export class TwoFactorRequired extends CallerRefusal {
  constructor() { super('Two-step sign-in is required for this.', 403, 'two_factor_required') }
}
/* who is calling could not be read (caller.ts): neither signed in nor signed out, so ask again */
export class CallerUnknown extends CallerRefusal {
  constructor() { super('The sign-in could not be checked. Try again.', 503, 'sign_in_unchecked', 2) }
}

/* the function a request reached: /functions/v1/<name>/… through the platform's gateway, /<name>/… inside the runtime */
export function functionName(req: Request): string {
  const parts = new URL(req.url).pathname.split('/').filter(Boolean)
  const v1 = parts.indexOf('v1')
  return (v1 > 0 && parts[v1 - 1] === 'functions' ? parts[v1 + 1] : parts[0]) || ''
}

/*
 * `webhook`: a function that receives a webhook says who sends it and whether they retry a 5xx (openspec:
 * maintenance-mode). While the deploy changes the backend, a sender that retries is answered 503 and comes back; one
 * that does not is let through, so its event is not lost. `retries` may decide per request, for a function with
 * several senders. build/maintenance.test.mts refuses a webhook function without it.
 */
export function serve(handler: (req: any, info?: any) => Response | Promise<Response>, opts: { webhook?: Webhook } = {}) {
  return Deno.serve((req: Request, info: unknown) => store.run({ fn: functionName(req), staffHeld: new Set() }, async () => {
    const started = Date.now()
    const paused = await pauseAnswer(req, opts.webhook)
    if (paused) { await reportFunctionRequest(req, functionName(req), 503, Date.now() - started); return paused }
    let status = 500
    try {
      const answer = await handler(req, info)
      status = answer.status
      return answer
    } catch (e) {
      if (e instanceof CallerRefusal) {
        status = e.status
        return new Response(JSON.stringify({ error: e.message, code: e.code }), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...(e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {}) } })
      }
      try { await reportUnhandled?.({ req, fn: functionName(req), error: e }) } catch { /* bug capture never masks the original failure */ }
      throw e
    }
    finally { await reportFunctionRequest(req, functionName(req), status, Date.now() - started) }
  }))
}
