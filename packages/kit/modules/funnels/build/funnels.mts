/*
 * The funnels, the blasts and the policy, compiled: content/funnels/*.md and content/blasts/*.md
 * (build/funnel-io.mjs is the grammar) with every step's and blast's markdown rendered to
 * email html (_shared/emails/markdown.js) and its audience turned into the query's rules
 * (_shared/emails/rules.js; a book's slug widened to its skus by the catalog), written as
 * supabase/functions/_shared/emails/funnels.json for the funnels-run and email-blast functions.
 * A funnel's chat steps (`channel: chat`) are not emails: they are compiled apart as prompts —
 * into funnels.json's `prompts` for the support function (the line a thread opens with) and into
 * .velite/support-prompts.json for the widget (the line, its triggers, the funnel's audience) —
 * and never counted among a funnel's steps, so the runner and a member's place in the funnel
 * know nothing of them. The policy's two desk clocks go to the browser as .velite/desk-policy.json,
 * which is how the staff's one list says what a support thread is owed.
 * Run by deploy before `functions deploy`, by the admin on every save, and by hand:
 *
 *   node build/funnels.mjs            compile
 *   node build/funnels.mjs --check    compile, and list what each funnel and blast is
 *   node build/funnels.mjs --key      give every step and blast written by hand its id first
 *
 * A step with no subject, an `after` that is not a span, a chat step whose `when` has no trigger
 * it understands, an audience rule that is not one of rules.js's, or a design that is not
 * compiled fails the build.
 */
/* NOTHING HERE OPENS A DISK AT IMPORT. The admin's pipe reaches this module — an Edge Function
   compiles it where the deployment cannot rebuild — and the pipe's guard refuses a `node:fs` import
   for exactly that reason. What writes files is the script at the foot, which loads fs when it runs. */
import { asStore } from '../../../build/store/index.mjs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { funnelNames, blastNames, sessionNames, readFunnel, readBlast, readPolicy, keyAll, goalOk } from './funnel-io.mjs'
import { mdToEmailHtml, mdToText } from '../../../supabase/functions/_shared/emails/markdown.js'
import { normalizeRules, normalizePolicy, days, RULE_KEYS } from '../../../supabase/functions/_shared/emails/rules.js'
import { parseWhen, splitChoices } from '../../../src/lib/support/when.js'
import { isMain } from '../../../build/is-main.mjs'

const ROOT = process.cwd()
export const OUT = 'supabase/functions/_shared/emails/funnels.json'
export const PROMPTS_OUT = '.velite/support-prompts.json'
/* the funnels' shape for the admin's analytics page (names, steps, goals, audiences — never a body): the database holds
   the log and knows nothing of a funnel's steps, so the page brings them */
export const INDEX_OUT = '.velite/funnels-index.json'
/* the desk's own clocks, for the staff's one list in the browser: the same two numbers the
   escalation keeps, and nothing else of the policy, which is marketing's and the server's */
export const DESK_OUT = '.velite/desk-policy.json'
/* the words as sent, hashed: the log keeps it beside the id, so a changed email is told apart in the numbers */
const version = (...parts: any[]) => createHash('sha1').update(parts.join('\n')).digest('hex').slice(0, 12)

/* a book's slug → its skus, from the catalog the functions read */
/* THE TWO ARTEFACTS IT LEANS ON — the catalog (a book's slug widened to its skus) and the compiled
   designs (a step's design must exist) — are handed in where the caller has them, and read off the
   disk where it does not. In an Edge Function there is no disk: the publish passes both. */
function skusOfFn(offers: {}|null) {
  const o = offers || {}
  return (slug: any) => Object.values(o).filter((x: any) => x.book === slug || x.sku === slug).map((x: any) => x.sku)
}
const designsOf = (designs: any) => designs || {}

/* the script's own write-if-changed: inline, because anything this module names — even in a
   dynamic import — is assembled into the pipe, and the pipe may not reach a disk */
async function writer() {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
  return (at: any, text: string|NodeJS.ArrayBufferView<ArrayBufferLike>) => {
    try { if (readFileSync(at, 'utf8') === text) return false } catch { /* not there yet */ }
    mkdirSync(dirname(at), { recursive: true })
    writeFileSync(at, text)
    return true
  }
}

/*
 * `only` compiles one record as given — { kind: 'funnel', name, data, steps } or { kind: 'blast', name, data, body } —
 * instead of every file: what a model's check asks before a save or a publish lets the record through, so a funnel
 * the compile would refuse is refused there, in either mode, never published and then only logged. `faults`
 * collects what the compile found instead of printing it. Asked for the artefact alone (`write: false`, a cloud
 * publish) with no collector, a compile that found faults throws, so the row the functions read keeps the last good
 * artefact rather than taking a broken one — the build refuses the same faults by its exit code.
 */
export async function compileFunnels({ check = false, store, offers = null, designs = null, write = true, only = null, faults = null, siteRules = null }: any = {}) {
  const at = store || ROOT
  const skusOf = skusOfFn(offers)
  const compiledDesigns = designsOf(designs)
  /* where the caller has no list of designs — an Edge Function, which cannot run mjml — the check is
     skipped rather than failed: a step naming a design that exists would otherwise refuse the whole
     compile for a reason the compiler could not actually see. */
  const knowsDesigns = Object.keys(compiledDesigns).length > 0
  const designOk = (dn: string) => !knowsDesigns || !!compiledDesigns[dn]
  const errors: any = []
  const err = (m: string) => errors.push(m)
  /* a session type nobody declared would be a rule matching nobody, silently. Where the caller's store
     lists no sessions at all, the check is skipped rather than failed, as the designs' is above. */
  const sessionTypes = (await sessionNames(at)).map((n: string) => n.replace(/\.md$/, ''))
  /* the site's own rules (`site:`), against the ones its config names (funnels.audience.rules) — where the caller knows them */
  const ownRules = (own: any, where: string) => {
    if (own == null) return
    if (typeof own !== 'object' || Array.isArray(own)) return err(`${where}: site is a set of the site's own rules, not "${own}"`)
    if (siteRules) for (const k of Object.keys(own)) if (!siteRules.includes(k)) err(`${where}: site rule "${k}" is not one the site declares (funnels.audience.rules)${siteRules.length ? ' — ' + siteRules.join(', ') : ''}`)
  }
  const rulesOf = (audience: any, where: string) => {
    ownRules((audience || {}).site, where)
    for (const k of Object.keys(audience || {})) if (!RULE_KEYS.includes(k)) err(`${where}: audience rule "${k}" is not one of ${RULE_KEYS.join(', ')}`)
    /* the excepted: the same rules, checked the same way, and no exclude inside it (openspec: funnel-audience-exclude) */
    const ex = (audience || {}).exclude
    if (ex != null && (typeof ex !== 'object' || Array.isArray(ex))) err(`${where}: exclude is a set of audience rules, not "${ex}"`)
    else if (ex) for (const k of Object.keys(ex)) { if (k === 'exclude') err(`${where}: an exclude cannot hold another exclude`); else if (!RULE_KEYS.includes(k)) err(`${where}: exclude rule "${k}" is not one of ${RULE_KEYS.filter((x) => x !== 'exclude').join(', ')}`) }
    if (ex && typeof ex === 'object' && !Array.isArray(ex)) ownRules(ex.site, `${where} (exclude)`)
    for (const t of sessionTypes.length ? normalizeRules({ 'session-type': (audience || {})['session-type'] }).session_type || [] : []) if (!sessionTypes.includes(t)) err(`${where}: session-type "${t}" is not a session (content/sessions/${t}.md)`)
    return normalizeRules(audience, { skusOf })
  }
  const funnels: any = {}
  const prompts: any = {}          /* for the function: id → the line */
  const browserPrompts = []   /* for the widget: the published funnels' prompts with their triggers and audience */
  for (const name of (only ? (only.kind === 'funnel' ? [only.name] : []) : await funnelNames(at))) {
    const f: Awaited<ReturnType<typeof readFunnel>> = only ? { name, data: only.data || {}, steps: only.steps || [] } : await readFunnel(at, name)
    const where = `content/funnels/${name}.md`
    const design = String(f.data.design || 'campaign')
    if (!designOk(design)) err(`${where}: design "${design}" is not compiled (admin → Emails)`)
    const cooldown = days(f.data.cooldown ?? '1d')
    if (cooldown == null) err(`${where}: cooldown "${f.data.cooldown}" is not a span (3d, 1w, 12h)`)
    const rules = rulesOf(f.data.audience, where)
    if (!goalOk(f.data.goal)) err(`${where}: goal "${f.data.goal}" is not a path on the site (it begins with /)`)
    const published = f.data.published !== false
    const chat = f.steps.filter((s) => s.channel === 'chat')
    for (const s of chat) {
      const i = f.steps.indexOf(s)
      if (!s.id) { err(`${where}: step ${i + 1} "${s.title}" has no id — node build/funnels.mjs --key gives it one`); continue }
      const { when, errors: werr } = parseWhen(s.when)
      for (const e of werr) err(`${where}: step ${i + 1} "${s.title}" — when: ${e}`)
      if (!Object.keys(when).length) err(`${where}: step ${i + 1} "${s.title}" is a chat prompt with no trigger (when: on-site 30s, on-page /store/**)`)
      const { text: md, choices } = splitChoices(s.body)
      if (!md.trim()) err(`${where}: step ${i + 1} "${s.title}" has no line to say`)
      const keys: any = []; const walk = (l: any) => { for (const c of l) { keys.push(c.key); walk(c.children) } }; walk(choices)
      if (new Set(keys).size !== keys.length) err(`${where}: step ${i + 1} "${s.title}" has two choices with the same words under one parent`)
      const text = mdToText(md)
      const image = String(s.image || '').trim()
      if (image && !/^(https?:\/\/|\/)/.test(image)) err(`${where}: step ${i + 1} "${s.title}" — image must be a url or a /uploads path`)
      prompts[s.id] = { id: s.id, funnel: name, title: s.title, text, image, choices, default: !!when.default, version: version(s.body, s.when, image) }
      if (published) browserPrompts.push({ id: s.id, funnel: name, title: s.title, text, teaser: String(s.teaser || '').trim(), image, choices, default: !!when.default, when, rules })
    }
    const steps = f.steps.filter((s) => s.channel !== 'chat').map((s, i) => {
      if (!s.id) err(`${where}: step ${i + 1} "${s.title}" has no id — node build/funnels.mjs --key gives it one`)
      const after = days(s.after)
      if (after == null) err(`${where}: step ${i + 1} "${s.title}" — after "${s.after}" is not a span`)
      if (!s.subject) err(`${where}: step ${i + 1} "${s.title}" has no subject`)
      if (!s.body.trim()) err(`${where}: step ${i + 1} "${s.title}" has no body`)
      return { id: s.id, title: s.title, after: after ?? 0, subject: s.subject, html: mdToEmailHtml(s.body), text: mdToText(s.body), version: version(s.subject, s.body) }
    })
    if (!steps.length && !chat.length) err(`${where}: no steps (a "# " heading each)`)
    const order = f.steps.filter((s) => s.id).map((s) => (s.channel === 'chat' ? { id: s.id, title: s.title, channel: 'chat', text: (prompts[s.id] || {}).text || '' } : { id: s.id, title: s.title, channel: 'email', after: days(s.after) ?? 0, subject: s.subject }))
    /* one funnel at a time, by rank (lower first, 100 when absent); a parallel one runs beside the queue (openspec: funnel-priority) */
    const priority = f.data.priority == null || f.data.priority === '' ? 100 : Number(f.data.priority)
    if (!Number.isInteger(priority) || priority < 1) err(`${where}: priority "${f.data.priority}" is not a whole number from 1`)
    const parallel = f.data.parallel === true || f.data.parallel === 'true'
    /* who leaves for good: a subscription to these tiers (or any), or one of these events, after entering (openspec: funnel-exit) */
    const exitOf = (e: any) => {
      if (e == null || e === '') return null
      if (typeof e !== 'object' || Array.isArray(e)) { err(`${where}: exit is a set of rules (subscribed, events), not "${e}"`); return null }
      for (const k of Object.keys(e)) if (!['subscribed', 'events'].includes(k)) err(`${where}: exit rule "${k}" is not one of subscribed, events`)
      const list = (v: any) => (Array.isArray(v) ? v : v == null || v === '' ? [] : String(v).split(/[,\s]+/)).map((x: any) => String(x).trim()).filter(Boolean)
      const subscribed = list(e.subscribed), events = list(e.events)
      return subscribed.length || events.length ? { subscribed, events } : null
    }
    const exit = exitOf(f.data.exit)
    funnels[name] = { title: String(f.data.title || name), published, design, cooldown: cooldown ?? 1, priority: Number.isInteger(priority) && priority >= 1 ? priority : 100, parallel, exit, rules, goal: String(f.data.goal || '') || null, steps, order }
    if (check) console.log(`funnel ${name}: ${steps.length} email${steps.length === 1 ? '' : 's'}${chat.length ? `, ${chat.length} chat prompt${chat.length === 1 ? '' : 's'}` : ''}, ${published ? 'on' : 'off'}`)
  }
  const blasts: any = {}
  for (const name of (only ? (only.kind === 'blast' ? [only.name] : []) : await blastNames(at))) {
    const b: Awaited<ReturnType<typeof readBlast>> = only ? { name, data: only.data || {}, body: only.body || '' } : await readBlast(at, name)
    const where = `content/blasts/${name}.md`
    const design = String(b.data.design || 'campaign')
    if (!designOk(design)) err(`${where}: design "${design}" is not compiled (admin → Emails)`)
    if (!b.data.subject) err(`${where}: no subject`)
    if (!/^[0-9a-f-]{36}$/i.test(String(b.data.id || ''))) err(`${where}: no id — node build/funnels.mjs --key gives it one`)
    if (!goalOk(b.data.goal)) err(`${where}: goal "${b.data.goal}" is not a path on the site (it begins with /)`)
    blasts[name] = { id: String(b.data.id || '').toLowerCase(), version: version(b.data.subject, b.body), title: String(b.data.title || name), subject: String(b.data.subject || ''), design, respectCooldown: b.data['respect-cooldown'] !== false, status: b.data.status === 'sent' ? 'sent' : 'draft', sentAt: b.data.sent_at || null, sent: Number(b.data.sent) || 0, rules: rulesOf(b.data.audience, where), goal: String(b.data.goal || '') || null, html: mdToEmailHtml(b.body), text: mdToText(b.body) }
    if (check) console.log(`blast ${name}: ${blasts[name].status}${blasts[name].sent ? ', sent to ' + blasts[name].sent : ''}`)
  }
  const policy = normalizePolicy(await readPolicy(at))
  if (faults) { faults.push(...errors); return null }
  if (errors.length && !write) throw new Error('funnels: ' + errors.join('; '))
  if (errors.length) { console.error('✖ funnels:\n  ' + errors.join('\n  ')); process.exitCode = 1 }
  const out = { policy, funnels: Object.fromEntries(Object.entries(funnels).map(([k, { order, ...f }]: any) => [k, f])), blasts, prompts }
  if (!write) return out   /* the caller wanted the artefact, not the files (cloud mode: it goes to a row) */
  const { mkdirSync } = await import('node:fs')
  const writeIfChanged = await writer()
  mkdirSync(dirname(join(ROOT, OUT)), { recursive: true })   /* a site's functions directory, before phase 3 assembles it */
  writeIfChanged(join(ROOT, OUT), JSON.stringify(out, null, 2) + '\n')
  mkdirSync(join(ROOT, '.velite'), { recursive: true })
  writeIfChanged(join(ROOT, PROMPTS_OUT), JSON.stringify(browserPrompts, null, 2) + '\n')
  writeIfChanged(join(ROOT, DESK_OUT), JSON.stringify({ wait: policy['support-wait'], presence: policy['support-presence'] }, null, 2) + '\n')
  const index = {
    funnels: Object.entries(funnels).map(([name, f]) => ({ name, title: (f as any).title, published: (f as any).published, goal: (f as any).goal, rules: (f as any).rules, cooldown: (f as any).cooldown, steps: (f as any).order })),
    blasts: Object.entries(blasts).map(([name, b]) => ({ name, id: (b as any).id, title: (b as any).title, subject: (b as any).subject, goal: (b as any).goal, rules: (b as any).rules, status: (b as any).status, sentAt: (b as any).sentAt, sent: (b as any).sent })),
  }
  writeIfChanged(join(ROOT, INDEX_OUT), JSON.stringify(index, null, 2) + '\n')
  console.log(`${OUT} ← ${Object.keys(funnels).length} funnel(s), ${Object.keys(blasts).length} blast(s), ${Object.keys(prompts).length} chat prompt(s), the policy; ${PROMPTS_OUT} ← the published prompts; ${DESK_OUT} ← the desk's clocks`)
  return out
}
/* what only a machine has: the two artefacts on disk, read here and handed to the compile */
async function fromDisk() {
  const { readFileSync } = await import('node:fs')
  const read = (at: string) => { try { return JSON.parse(readFileSync(join(ROOT, at), 'utf8')) } catch (e) { return null } }
  return { offers: (read('supabase/functions/_shared/catalog.json') || {}).offers || null, designs: read('supabase/functions/_shared/emails/compiled.json') }
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--key')) { const n = await keyAll(ROOT); console.log(`${n} email${n === 1 ? '' : 's'} given an id`) }
  await compileFunnels({ check: process.argv.includes('--check'), ...(await fromDisk()) })
}

/* A MODEL'S CHECK: the record compiled on its own, before a save or a publish lets it through — so what the compile
   refuses is refused at the door in both modes (in cloud mode a publish's compile only logs, and the record would
   already be live). Steps not yet keyed are keyed for the check, as the write keys them; the sessions and designs
   are read from the caller's store, rows or files alike. */
export function recordCheck(kind: 'funnel' | 'blast') {
  return async (rec: any, ctx: any) => {
    const { keyed } = await import('./funnel-io.mjs')
    const name = String(rec.name ?? ctx.name ?? '')
    const data = kind === 'blast' ? { ...(rec.data || {}), id: keyed((rec.data || {}).id) } : rec.data || {}
    const only = kind === 'funnel'
      ? { kind, name, data, steps: ((rec.parsed || {}).steps || []).map((s: any) => ({ ...s, id: keyed(s.id) })) }
      : { kind, name, data, body: rec.content || '' }
    /* a funnel with no steps is the grammar's to refuse, in its own words, when it is written */
    if (kind === 'funnel' && !(only as any).steps.length) return []
    const faults: string[] = []
    await compileFunnels({ store: ctx.store, write: false, only, faults })
    const strip = new RegExp('^content/(funnels|blasts)/' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.md: ')
    return faults.map((m) => ({ path: /audience|session-type/.test(m) ? 'audience' : '', message: m.replace(strip, '') }))
  }
}
