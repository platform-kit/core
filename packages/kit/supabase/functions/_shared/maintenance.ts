/*
 * THE PAUSE WHILE THE BACKEND CHANGES (openspec: maintenance-mode). The deploy writes `maintenance.json` in the
 * private `deploy` bucket before its backend step, rewrites its `at` before each part and writes `deploying: false`
 * when the step ends (build/maintenance.mts). serve() asks `pauseAnswer` before a function's own code runs:
 *
 *   - the file is read with the service key (never through the CDN) and kept 5 seconds per instance;
 *   - a file that cannot be read, says `deploying: false`, or was last refreshed more than 10 minutes ago pauses nothing;
 *   - a call signed with the service key (the deploy's own calls) goes through;
 *   - a webhook whose sender does not retry goes through: its event would otherwise be lost;
 *   - everything else is answered 503, Retry-After 15, { error: 'deploying' }, with the CORS headers.
 *
 * Imports nothing but the CORS list: serve.ts must not bring a client with it.
 */
import { cors } from './cors.ts'

export const BUCKET = 'deploy'
export const OBJECT = 'maintenance.json'
export const KEEP_MS = 5_000
export const STALE_MS = 10 * 60_000
export const RETRY_AFTER = 15

/* what a webhook function says about the one who calls it (serve(handler, { webhook })) */
export type Webhook = { sender: string, retries: boolean | ((req: Request) => boolean) }
export type State = { deploying?: boolean, build?: string, at?: string } | null
type Deps = { env: (k: string) => string | undefined, fetch: typeof fetch, now: () => number }

const defaults = (): Deps => ({
  env: (k) => (globalThis as any).Deno?.env.get(k),
  fetch: (...a) => fetch(...a),
  now: () => Date.now(),
})

/* paused when the file says so and was refreshed within the last 10 minutes */
export function isPaused(state: State, now: number): boolean {
  if (!state || state.deploying !== true) return false
  const at = Date.parse(String(state.at || ''))
  return Number.isFinite(at) && now - at <= STALE_MS
}

let kept: { until: number, state: State } | null = null
export const forget = () => { kept = null }

export async function readState(d: Deps = defaults()): Promise<State> {
  const now = d.now()
  if (kept && kept.until > now) return kept.state
  let state: State = null
  try {
    const base = String(d.env('SUPABASE_URL') || '').replace(/\/+$/, '')
    const key = d.env('SUPABASE_SERVICE_ROLE_KEY') || ''
    if (base && key) {
      const res = await d.fetch(`${base}/storage/v1/object/authenticated/${BUCKET}/${OBJECT}`, {
        headers: { Authorization: `Bearer ${key}`, apikey: key, 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(2000),
      })
      state = res.ok ? await res.json() : null
    }
  } catch { state = null }
  kept = { until: now + KEEP_MS, state }
  return state
}

/* the service key, in either of its forms: the key itself, a JWT whose role is service_role, or an sb_secret_ key.
   Nothing is granted here: a call let through still meets the function's own checks. */
export function isServiceCall(req: Request, serviceKey: string | undefined): boolean {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('apikey') || ''
  if (!token) return false
  if (serviceKey && token === serviceKey) return true
  if (token.startsWith('sb_secret_')) return true
  const part = token.split('.')[1]
  if (!part) return false
  try { return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role' } catch { return false }
}

const retries = (w: Webhook, req: Request) => {
  try { return typeof w.retries === 'function' ? w.retries(req) === true : w.retries === true } catch { return false }
}

/* null lets the call through; a Response is the pause */
export async function pauseAnswer(req: Request, webhook: Webhook | undefined, deps?: Partial<Deps>): Promise<Response | null> {
  if (req.method === 'OPTIONS') return null
  const d = { ...defaults(), ...deps }
  if (webhook && !retries(webhook, req)) return null
  if (isServiceCall(req, d.env('SUPABASE_SERVICE_ROLE_KEY'))) return null
  if (!isPaused(await readState(d), d.now())) return null
  return new Response(JSON.stringify({ error: 'deploying' }), {
    status: 503,
    headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(RETRY_AFTER), 'Access-Control-Expose-Headers': 'Retry-After' },
  })
}
