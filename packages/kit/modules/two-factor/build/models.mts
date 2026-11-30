/*
 * THE TWO-STEP SIGN-IN POLICY in the admin (openspec: two-factor-auth): one record, `content/two-factor.md`, edited as
 * controls and never as YAML. Who it is offered to is a choice of three; who must use it is a list of requirements,
 * each a set of ways in ticked from a list (the same vocabulary a team's membership is ticked from, with the site's own
 * membership tiers beside it) and the addresses and server functions it applies to, typed as patterns.
 *
 * A rule the admin has no word for — several conditions at once, written in the file by hand — is shown as itself and
 * kept exactly as it was (teams-io's fillWays / waysFill), so an editor can never flatten it.
 */
import { z } from 'zod/v4'
import matter from 'gray-matter'
import { fileURLToPath } from 'node:url'
import { fillWays, waysFill, TEAM_WAYS } from '../../../build/teams-io.mjs'
import { compilePolicy, readPolicy, projectTwoFactor, serialisePolicy, DEFAULT_POLICY } from './io.mjs'

const PUSH = fileURLToPath(new URL('./push.mjs', import.meta.url))

const WORD: Record<string, string> = {
  'role:admin': 'Administrators',
  'role:staff': 'Everyone on the staff',
  'role:provider': 'People who give appointments',
  'role:coach': 'Coaches',
  'role:support': 'The support desk',
  'role:editor': 'Editors',
  'role:analyst': 'Analysts',
  'entitlement:subscribed': 'Everyone with a live membership',
}
const OFFER = [
  { value: 'everyone', label: 'Anyone may turn it on' },
  { value: 'some', label: 'Chosen people may turn it on' },
  { value: 'nobody', label: 'Only where it is required' },
]

/* the file → the form: the offer as one of three and its ways; each requirement's who as ways */
function toForm(d: any) {
  const offer = d.offer == null || d.offer === 'everyone' ? 'everyone' : d.offer === 'nobody' || d.offer === false ? 'nobody' : 'some'
  const require = (Array.isArray(d.require) ? d.require : d.require ? [d.require] : []).map((r: any) => ({
    who: r && r.who != null ? fillWays(r.who) : [],
    routes: Array.isArray(r?.routes) ? r.routes.map(String) : r?.routes ? [String(r.routes)] : [],
    functions: Array.isArray(r?.functions) ? r.functions.map(String) : r?.functions ? [String(r.functions)] : [],
  }))
  return { offer, offerWho: offer === 'some' ? fillWays(d.offer) : [], require }
}
/* the form → the file, in the shape it is read in */
function toFile(d: any) {
  const offer = d.offer === 'some' ? waysFill(d.offerWho || []) : d.offer === 'nobody' ? 'nobody' : 'everyone'
  const require = (d.require || []).map((r: any) => {
    const who = waysFill(r.who || [])
    const named = Array.isArray(who) ? who.length > 0 : Object.keys(who).length > 0
    return { ...(named ? { who } : {}), ...(r.routes?.length ? { routes: r.routes } : {}), ...(r.functions?.length ? { functions: r.functions } : {}) }
  })
  return { offer, require }
}

const model = {
  key: 'two-factor', name: 'Two-step sign-in', dir: 'content', single: 'two-factor', title: 'offer', module: 'two-factor',
  body: false, creates: true,
  grammar: {
    parse: (text: any) => ({ data: toForm(matter(String(text || '')).data || {}), content: '' }),
    serialise: (rec: any) => serialisePolicy(toFile(rec.data || {})),
  },
  prepare: (rec: any) => { rec.data = { ...toForm(DEFAULT_POLICY), ...(rec.data || {}) }; return rec },
  fields: z.object({
    offer: z.enum(['everyone', 'some', 'nobody']).meta({ label: 'Who may turn it on', widget: 'select', options: 'two-factor-offer', help: 'shown in their account; anybody a requirement covers is offered it whatever this says' }).optional(),
    offerWho: z.array(z.string()).meta({ label: 'The people who may turn it on', widget: 'multiselect', options: 'two-factor-ways', shown: { field: 'offer', is: 'is', value: 'some' } }).optional(),
    require: z.array(z.record(z.string(), z.any())).meta({
      label: 'Where it is required', widget: 'rows', kind: 'list', of: 'group',
      help: 'each requirement: who it covers, and the addresses and server functions it applies to. Name neither and it applies everywhere they are signed in. One that covers an address under /admin also holds their staff powers until they pass the second step.',
      fields: [
        { key: 'who', label: 'Who', kind: 'tags', options: 'two-factor-ways', help: 'none: everyone signed in' },
        { key: 'routes', label: 'Addresses', kind: 'tags', help: '/admin, /admin/* (and all under it), /app/*' },
        { key: 'functions', label: 'Server functions', kind: 'tags', help: 'payouts, social-* (a prefix), * (all)' },
      ],
    }).optional(),
  }),
  checks: [
    (rec: any) => {
      const d = rec.data || {}
      const out: Array<{ path: string; message: string }> = []
      if (d.offer === 'some' && !(d.offerWho || []).length) out.push({ path: 'offerWho', message: 'choose who it is offered to, or offer it to everyone or nobody' })
      for (const f of compilePolicy(toFile(d)).faults) out.push({ path: 'require', message: f.replace(/^two-factor\./, '') })
      return out
    },
  ],
  /* over a checkout a write is the file, so the script compiles it against the site's catalogue and projects it; over
     rows a write is a draft, and the projection runs on publish (below) */
  after: async (rec: any, ctx: any) => { if (!(ctx.store && ctx.store.kind === 'rows')) await ctx.script(PUSH).catch((e: { message: string }) => console.warn('two-factor: not projected — ' + e.message)) },
  projected: async (ctx: any) => {
    const db = ctx.store && ctx.store.kind === 'rows' ? ctx.store.client : null
    if (!db) return
    const { data } = await readPolicy(ctx.store)
    const { policy, faults } = compilePolicy(data ?? DEFAULT_POLICY)
    if (faults.length) throw new Error('two-factor: ' + faults.join('; '))
    await projectTwoFactor({ policy, db })
  },
  options: {
    'two-factor-offer': () => OFFER,
    'two-factor-ways': async (ctx: any) => {
      const out = Object.keys(TEAM_WAYS).map((value) => ({ value, label: WORD[value] || value }))
      for (const k of await ctx.store.list('content/store/products', { ext: 'md' }).catch(() => [])) {
        const d = matter(await ctx.store.read('content/store/products/' + String(k).replace(/\.md$/, '') + '.md')).data || {}
        if (d.kind === 'membership' && d.tier && !out.some((o) => o.value === 'tier:' + d.tier)) out.push({ value: 'tier:' + d.tier, label: 'Members on ' + (d.title || d.tier) })
      }
      return out
    },
  },
}

/* the module's content models (openspec: modules-as-packages) */
export default [model]
