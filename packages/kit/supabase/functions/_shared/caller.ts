/*
 * WHO IS CALLING, WHEN THE ANSWER MAY NOT COME (openspec: two-factor-auth). Asking the auth service or the database has
 * three outcomes, not two: yes, no, and no answer. No answer is never read as "signed out", nor as "no second step is
 * needed": it is asked once more, and then the request ends through serve() as 503 (CallerUnknown).
 *
 * Pure: what is asked is handed in, so build/caller-check.test.mts holds it without a stack.
 */
import { CallerUnknown } from './serve.ts'

type Answer = { data: unknown, error: unknown }
const AGAIN_MS = 150
/* how long one asking may take: a service that is down may otherwise hold the request for most of a minute */
const LIMIT_MS = 4000
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function within<A>(answer: PromiseLike<A>, ms: number): Promise<A> {
  if (!Number.isFinite(ms)) return await answer
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`no answer in ${ms} ms`)), ms) })
  try { return await Promise.race([answer, late]) } finally { clearTimeout(timer) }
}

/* ask, and once more when no answer came; `settled` says which answers are answers */
async function askTwice<A extends Answer>(ask: () => PromiseLike<A>, settled: (a: A) => boolean, what: string, limit: number): Promise<A> {
  let last: unknown
  for (let turn = 0; turn < 2; turn++) {
    if (turn) await pause(AGAIN_MS)
    try {
      const a = await within(ask(), limit)
      if (settled(a)) return a
      last = a.error
    } catch (e) { last = e }
  }
  console.error(`caller check: ${what} could not be read:`, last)
  throw new CallerUnknown()
}

/* the auth service said no about the token itself: a 4xx, but not "too slow" or "too many" */
export const refused = (error: unknown) => {
  const s = Number((error as { status?: unknown } | null)?.status)
  return s >= 400 && s < 500 && s !== 408 && s !== 429
}

/* what the auth service answers about a token, or null when it refuses it; no answer throws CallerUnknown. An asking that
   changes something there (a refresh, which replaces the token) passes no limit: its answer must not be dropped. */
export async function authAnswer<A extends Answer>(ask: () => PromiseLike<A>, limit = LIMIT_MS): Promise<A['data'] | null> {
  const a = await askTwice(ask, (r) => !r.error || refused(r.error), 'the sign-in', limit)
  return a.error ? null : a.data
}

/* a row or a function's answer the check depends on; an error throws CallerUnknown */
export async function mustRead<A extends Answer>(ask: () => PromiseLike<A>, what: string, limit = LIMIT_MS): Promise<A['data']> {
  return (await askTwice(ask, (r) => !r.error, what, limit)).data
}

/* is the two-step policy there: read at most twice a minute, and only an answer is remembered */
export function policyReader(ask: () => PromiseLike<Answer>, now: () => number = Date.now) {
  let at = -Infinity, on = false
  return async () => {
    if (now() - at < 30000) return on
    on = !!(await mustRead(ask, 'the two-step policy'))
    at = now()
    return on
  }
}
