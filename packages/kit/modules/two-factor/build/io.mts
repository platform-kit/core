/*
 * THE TWO-STEP SIGN-IN POLICY as a file, compiled, and as the row the database reads (openspec: two-factor-auth).
 *
 * `content/two-factor.md` is the site's answer to two questions — who may turn two-step sign-in on for themselves, and
 * who must use it where:
 *
 *   ---
 *   offer: everyone                 # everyone · nobody · an audience rule, or a list of them (any admits)
 *   require:
 *     - who: { role: [admin, support] }    # an audience rule or a list of them; none is everyone signed in
 *       routes: [/admin/*]           # addresses on this site; `/admin/*` is /admin and all under it
 *       functions: [payouts]         # server functions by name; `social-*` is a prefix; `*` is all
 *   ---
 *
 * A requirement naming neither routes nor functions applies everywhere the person is signed in. The audience rules are
 * the grammar every audience on the site is written in (role, tier, paid, bought with a window, booked, enrolled,
 * entitlement) and are compiled by the same function, so a tier no membership declares or an offer the site does not
 * sell stops the build instead of matching nobody. No file: offered to everyone, required of nobody.
 *
 * Store-based and disk-free, like the provider policy, because three callers need it and only one has a machine: the
 * push script (a checkout), the admin's model, and the admin's Edge Function (rows). The projection is one app_settings
 * row, 'two_factor_policy', which no browser reads — two_factor_standing() answers for the person asking.
 */
import matter from 'gray-matter'
import { asStore } from '../../../build/store/index.mjs'
import { buildFill, catalogOf } from '../../../build/spaces.mjs'
import { ROUTE_PATTERN, FUNCTION_PATTERN } from '../../../supabase/functions/_shared/two-factor.js'

export const POLICY_AT = 'content/two-factor.md'
export const DEFAULT_POLICY = { offer: 'everyone', require: [] as any[] }
export type Compiled = { offer: 'everyone' | 'nobody' | any[]; require: Array<{ who: any[]; routes: string[]; functions: string[] }> }

const list = (v: unknown): string[] => (v == null || v === '' ? [] : (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean))
const isRule = (v: unknown) => !!v && typeof v === 'object'

/* the file's frontmatter → the policy, checked and compiled; every fault named where it was written */
export function compilePolicy(data: any, { catalog = null as { offers: any; sessions?: any } | null } = {}) {
  const faults: string[] = []
  const d = data && typeof data === 'object' ? data : {}
  for (const k of Object.keys(d)) if (!['offer', 'require'].includes(k)) faults.push(`two-factor: "${k}" is not one of offer, require`)
  const cat = catalogOf('', catalog)
  const fill = (raw: any, where: string) => {
    const built = buildFill(raw, {
      bad: (m: string) => faults.push(`two-factor.${m}`),
      where: (i: number) => (Array.isArray(raw) && raw.length > 1 ? `${where}[${i + 1}]` : where),
      keyOf: cat.keyOf, tierOk: (t: string) => !cat.sells || cat.tiers.has(t),
      sessionOk: (s: string) => !cat.books || cat.sessions.has(s), sells: cat.sells, books: cat.books,
    })
    return (Array.isArray(built) ? built : [built]).filter((r: any) => r && Object.keys(r).length)
  }

  let offer: Compiled['offer'] = 'everyone'
  if (d.offer === undefined || d.offer === null || d.offer === '' || d.offer === 'everyone') offer = 'everyone'
  else if (d.offer === 'nobody' || d.offer === false) offer = 'nobody'
  else if (isRule(d.offer)) offer = fill(d.offer, 'offer')
  else faults.push(`two-factor.offer: "${d.offer}" is everyone, nobody, or an audience rule`)

  const require: Compiled['require'] = []
  const reqs = d.require == null ? [] : Array.isArray(d.require) ? d.require : [d.require]
  reqs.forEach((r: any, i: number) => {
    const at = `require[${i + 1}]`
    if (!r || typeof r !== 'object' || Array.isArray(r)) { faults.push(`two-factor.${at}: a requirement is { who, routes, functions }`); return }
    for (const k of Object.keys(r)) if (!['who', 'routes', 'functions'].includes(k)) faults.push(`two-factor.${at}: "${k}" is not one of who, routes, functions`)
    const routes = list(r.routes), functions = list(r.functions)
    for (const p of routes) if (!ROUTE_PATTERN.test(p)) faults.push(`two-factor.${at}.routes: "${p}" is an address on this site, like /admin or /admin/*`)
    for (const p of functions) if (!FUNCTION_PATTERN.test(p)) faults.push(`two-factor.${at}.functions: "${p}" is a server function's name, like payouts or social-*`)
    require.push({ who: r.who == null || (Array.isArray(r.who) && !r.who.length) ? [] : fill(r.who, `${at}.who`), routes, functions })
  })
  return { policy: { offer, require } as Compiled, faults }
}

/* the file as the store holds it, or nothing where the site keeps none */
export async function readPolicy(store: any) {
  const st = asStore(store)
  try { return { data: matter(await st.read(POLICY_AT)).data || {} } }
  catch { return { data: null } }
}

/* the compiled policy into the one row the database reads; a site with no file gets the default written, so a policy
   removed from the repository stops being enforced rather than lingering */
export async function projectTwoFactor({ policy, db }: { policy: Compiled; db: any }) {
  const { error } = await db.from('app_settings').upsert({ key: 'two_factor_policy', value: JSON.stringify(policy), updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw new Error('two-factor: ' + error.message)
  return policy
}

/* the file as written back from the admin's form */
export function serialisePolicy(d: { offer: any; require: any[] }) {
  const y = matter.stringify('', { offer: d.offer ?? 'everyone', ...(d.require && d.require.length ? { require: d.require } : {}) })
  return y.trimEnd() + '\n'
}
