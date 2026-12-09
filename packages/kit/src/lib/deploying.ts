/*
 * WHILE THE BACKEND CHANGES (openspec: maintenance-mode). During a deploy's backend step every function answers
 * 503 { error: 'deploying' } with Retry-After, before its own code runs (supabase/functions/_shared/maintenance.ts),
 * so sending the same request again is safe. `deployingFetch` is the fetch the Supabase client is made with, and the
 * one the few direct calls to the functions use: a `deploying` answer is sent again every Retry-After seconds for up
 * to 3 minutes, with a toast saying the site is updating; when it goes through the toast goes and the caller gets
 * the answer as if nothing had happened; when the time runs out the caller gets the 503, and shows its usual error.
 * Words: theme/src/content/ui/pages.md, site-update.
 */
import { us } from './strings.js'
import { toast, hide, current } from './toast.js'

export const WAIT_MS = 3 * 60_000
const DEFAULT_RETRY_S = 15

/* only the functions are paused: anything else is answered as it is */
const PUBLIC = (() => { try { return String(import.meta.env.VITE_PUBLIC_FUNCTIONS_URL || '').replace(/\/+$/, '') } catch { return '' } })()
const toFunctions = (u: string) => /\/functions\/v1\//.test(u) || (!!PUBLIC && u.startsWith(PUBLIC + '/'))

async function isDeploying(res: Response) {
  if (res.status !== 503) return false
  try { return (await res.clone().json())?.error === 'deploying' } catch { return false }
}

/* one toast however many calls are waiting; it goes when the last of them does */
let waiting = 0
let shown: any = null
function tell() {
  if (waiting++ > 0) return
  const L = (us('pages')['site-update'] || {}).updating || {}
  toast({ kind: 'note', title: L.title, body: L.body, dismiss: '', ms: 0 })
  shown = current.value
}
function untell() {
  if (--waiting > 0) return
  if (shown && current.value === shown) hide()
  shown = null
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function makeDeployingFetch(base: typeof fetch = (...a) => fetch(...a), opts: { waitMs?: number, now?: () => number, sleep?: (ms: number) => Promise<unknown>, quiet?: boolean } = {}): typeof fetch {
  const waitMs = opts.waitMs ?? WAIT_MS
  const now = opts.now ?? (() => Date.now())
  const pause = opts.sleep ?? sleep
  return async (input: any, init?: any) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || ''
    if (!toFunctions(u)) return base(input, init)
    /* a Request can be sent once: keep a copy to send again */
    const again = () => (input instanceof Request ? input.clone() : input)
    const first = input instanceof Request ? input.clone() : null
    let res = await base(first ?? input, init)
    if (!(await isDeploying(res))) return res
    const until = now() + waitMs
    const quiet = !!opts.quiet
    if (!quiet) tell()
    try {
      while (await isDeploying(res)) {
        const s = Number(res.headers.get('Retry-After')) || DEFAULT_RETRY_S
        if (now() + s * 1000 > until) return res
        await pause(s * 1000)
        res = await base(again(), init)
      }
      return res
    } finally { if (!quiet) untell() }
  }
}

export const deployingFetch = makeDeployingFetch()
