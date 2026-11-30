/*
 * TWO-STEP SIGN-IN, the rules every side reads alike (openspec: two-factor-auth): whether an address or a server
 * function falls under a requirement, and whether a requirement reaches the admin. Pure — no environment, no
 * imports — so the browser's gate (modules/two-factor), the functions' caller check (lib.ts) and the tests all ask
 * the same thing. The database answers who a requirement covers (two_factor_requirements_for); this answers where.
 *
 * A pattern is an address (`/admin`, `/admin/*`), a function's name (`payouts`, `social-*`), or `*` for all of them.
 * `/admin/*` is `/admin` and everything under it; a trailing `*` otherwise is a prefix; anything else is exact.
 * A requirement naming neither addresses nor functions applies everywhere the person is signed in.
 */
export type Requirement = { routes: string[]; functions: string[] }

export const ROUTE_PATTERN = /^(\*|\/[A-Za-z0-9._~\-/]*\*?)$/
export const FUNCTION_PATTERN = /^(\*|[a-z0-9][a-z0-9-]*\*?)$/

export function matches(pattern: string, value: string): boolean {
  const p = String(pattern || '').trim(), v = String(value || '')
  if (!p) return false
  if (p === '*') return true
  if (p.endsWith('/*')) { const base = p.slice(0, -2); return v === base || v.startsWith(base + '/') }
  if (p.endsWith('*')) return v.startsWith(p.slice(0, -1))
  return v === p || (p.length > 1 && v === p.replace(/\/+$/, ''))
}

const list = (x: unknown): string[] => (Array.isArray(x) ? x.map(String).filter(Boolean) : [])
export const requirementsOf = (raw: unknown): Requirement[] =>
  (Array.isArray(raw) ? raw : []).map((r: any) => ({ routes: list(r?.routes), functions: list(r?.functions) }))

export const everywhere = (r: Requirement) => !r.routes.length && !r.functions.length
/* does any requirement covering this person apply to the address they are on */
export const routeRequired = (reqs: Requirement[], path: string) => reqs.some((r) => everywhere(r) || r.routes.some((p) => matches(p, path)))
/* … or to the server function they are calling */
export const functionRequired = (reqs: Requirement[], fn: string) => reqs.some((r) => everywhere(r) || r.functions.some((p) => matches(p, fn)))
/* … or to the admin, which also makes their staff powers wait for the second step */
export const coversAdmin = (reqs: Requirement[]) => reqs.some((r) => everywhere(r) || r.routes.some((p) => matches(p, '/admin')))

/* the assurance level a session's access token carries: aal2 once the second step is passed; no claim is aal1 */
export function aalOf(token: string | null | undefined): 'aal1' | 'aal2' {
  try {
    const part = String(token || '').split('.')[1]
    if (!part) return 'aal1'
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')))
    return json?.aal === 'aal2' ? 'aal2' : 'aal1'
  } catch { return 'aal1' }
}
