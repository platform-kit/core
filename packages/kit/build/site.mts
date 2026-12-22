/* The site as the kit reads it: platformkit.config.js in the site's root (cwd), with defaults filled.
   No Vite here — the build scripts, the Node-side #site modules and the Vite plugin all read this. */
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { DEPLOYMENT_DEFAULTS, modeOf } from './modes.mjs'
import { MODULES } from './modules/kit.mjs'
import { readManifests, fillsOf } from './modules/manifest.mjs'
import { inModule } from './modules/folders.mjs'
import { inferenceOf } from './inference-config.mjs'
import { paymentProviderPublicSettingsOf } from './payment-provider-registry.mjs'
import { KINDS } from '../modules/courses/build/index.mjs'
import { enginesOf, browserOf, voiceEntries, voiceFaults } from '../modules/tts/build/index.mjs'
import { siteFile } from './site-file.mjs'

/*
 * THE RESOLVED MODULE SET. The manifests are the kit's own for now; a site's own module joins them
 * here (see the change's task 4.1) and nothing downstream changes when it does — which is the whole
 * point of resolving them in ONE place rather than each caller doing the dance itself.
 *
 * `keys` is what makes a typo catchable. `modules.stor !== false` reads `undefined !== false` and
 * switches a module ON, silently, which is the quietest way a switch can lie. A reader that knows
 * the declared set can refuse a name nobody declares, and that is why the keys travel to the
 * browser beside the config.
 */
export function resolveModules(root = process.cwd()) {
  const { modules, faults } = readManifests(MODULES.map((m) => ({ manifest: m, where: 'the kit' })))
  if (faults.length) throw new Error('the module manifests are malformed:\n  ' + faults.join('\n  '))
  return modules
}

export async function loadSite(root = process.cwd()) {
  /* the query defeats the module cache, so a restart reads the file as it is now */
  const mod = await import(/* @vite-ignore */ pathToFileURL(siteFile(root)).href + '?t=' + Date.now())
  const c = mod.default || mod
  captionRenderersOf(c, root)
  authOf(c)   /* refused here, not when the browser first asks */
  serviceWorkerOf(c)
  const manifests = resolveModules(root)
  return { root, ...c, manifests, moduleKeys: [...manifests.keys()], looks: c.looks || {}, modules: c.modules || {}, deployment: deploymentOf(c), defaultLook: c.defaultLook || Object.keys(c.looks || {})[0] || 'classic', languages: c.languages || ['en'] }
}

/*
 * THE SESSION'S LIMITS (openspec: session). A signed-in person's identity is kept in the browser and used at once while it
 * is younger than maxAge, refetched behind the page once it is older than staleTime (src/lib/session.ts). Each is
 * milliseconds or a duration — '90s', '5m', '24h', '7d'. Anything else is refused here, when the config is read.
 */
export const SESSION_DEFAULTS = { maxAge: 24 * 60 * 60 * 1000, staleTime: 5 * 60 * 1000 }
const UNIT: Record<string, number> = { ms: 1, s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 }
export function durationOf(v: unknown, at: string): number {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v
  const m = typeof v === 'string' ? v.trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/) : null
  if (!m) throw new Error(`${at}: ${JSON.stringify(v)} is not a duration — give milliseconds or a number with ms, s, m, h or d ('24h')`)
  return Number(m[1]) * UNIT[m[2]]
}
export function authOf(c: any) {
  const s = (c && c.auth && c.auth.session) || {}
  if (typeof s !== 'object' || Array.isArray(s)) throw new Error('auth.session must be { maxAge?, staleTime? }')
  const odd = Object.keys(s).filter((k) => !(k in SESSION_DEFAULTS))
  if (odd.length) throw new Error(`auth.session: ${odd.join(', ')} is not a setting — the settings are maxAge and staleTime`)
  const maxAge = s.maxAge === undefined ? SESSION_DEFAULTS.maxAge : durationOf(s.maxAge, 'auth.session.maxAge')
  const staleTime = s.staleTime === undefined ? SESSION_DEFAULTS.staleTime : durationOf(s.staleTime, 'auth.session.staleTime')
  if (staleTime > maxAge) throw new Error('auth.session: staleTime is longer than maxAge — an identity would be thrown away before it was ever refreshed')
  return { session: { maxAge, staleTime } }
}

/* THE SERVICE WORKER (openspec: caching, build/service-worker.mts): on unless the site sets serviceWorker: false */
export function serviceWorkerOf(c: any): boolean {
  const v = c && c.serviceWorker
  if (v === undefined) return true
  if (typeof v !== 'boolean') throw new Error(`serviceWorker: ${JSON.stringify(v)} is not a setting — give true or false (false ships a worker that removes an earlier one)`)
  return v
}

export function captionRenderersOf(c: any, root = c?.root || process.cwd()): Record<string, string> {
  const renderers = c?.media?.captionRenderers ?? {}
  if (!renderers || typeof renderers !== 'object' || Array.isArray(renderers)) {
    throw new Error('media.captionRenderers must map renderer keys to site component paths')
  }
  const out: Record<string, string> = {}
  for (const [key, component] of Object.entries(renderers)) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(key)) throw new Error(`media.captionRenderers key "${key}" must be a lowercase kebab-case name`)
    if (typeof component !== 'string' || !component.trim() || path.isAbsolute(component)) {
      throw new Error(`media.captionRenderers.${key} must be a site-relative .vue component path`)
    }
    const resolved = path.resolve(root, component)
    const relative = path.relative(root, resolved)
    if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
      throw new Error(`media.captionRenderers.${key} must stay inside the site root`)
    }
    if (path.extname(resolved) !== '.vue' || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new Error(`media.captionRenderers.${key} → ${component} is not an existing .vue file`)
    }
    out[key] = component
  }
  return out
}

/*
 * WHICH OF THE THREE SHAPES THIS SITE IS (build/modes.mjs says what each shape carries).
 *
 * Three fields, not one `mode` word, because two of them have an owner other than this file:
 * `content` is overridden per run (CONTENT_STORE=cloud npm run dev is how cloud mode is tested at
 * all) and `repo` must be settable by an administrator at runtime — the config is code, changing it
 * needs a deploy, and a cloud-only deployment is defined by never deploying again, so its operator
 * has no checkout to edit. Every field defaults to what a site already did, so a site that says
 * nothing is the site it was.
 */
/*
 * WHAT THE STORE IS REGISTERED WITH. `store.suppliers` and `store.kinds` in
 * platformkit.config.js, each a module path the site owns. A shop that adds neither says
 * nothing and gets the kit’s — which is every shop until one needs a bindery.
 */
export const storeOf = (c: any) => ({ suppliers: ((c.store || {}).suppliers) || null, kinds: ((c.store || {}).kinds) || null })

export const deploymentOf = (c: any) => ({ ...DEPLOYMENT_DEFAULTS, ...(c.deployment || {}) })

export const usageOf = (c: any) => {
  const autoTopUp = c.usage?.autoTopUp
  if (autoTopUp != null && (!autoTopUp || typeof autoTopUp !== 'object' || Array.isArray(autoTopUp))) {
    throw new Error('usage.autoTopUp must be a group of fields')
  }
  const packKeys = autoTopUp?.packKeys == null ? [] : autoTopUp.packKeys
  if (!Array.isArray(packKeys) || packKeys.some((key) => typeof key !== 'string' || !/^[0-9a-f]{8}$/.test(key))) {
    throw new Error('usage.autoTopUp.packKeys must be stable eight-character offer keys')
  }
  if (new Set(packKeys).size !== packKeys.length) throw new Error('usage.autoTopUp.packKeys cannot repeat an offer key')
  const operationsSource = c.usage?.operations ?? {}
  if (!operationsSource || typeof operationsSource !== 'object' || Array.isArray(operationsSource)) {
    throw new Error('usage.operations must map stable operation IDs to billing policies')
  }
  const operations: any = {}
  for (const [id, policy] of Object.entries(operationsSource)) {
    if (!/^[a-z][a-z0-9_.:-]{0,95}$/.test(id)) throw new Error(`usage.operations key "${id}" must be a stable operation ID`)
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      throw new Error(`usage.operations.${id} must be a group of fields`)
    }
    if ((policy as any).mode === 'site-funded') {
      if ((policy as any).offerKey != null) throw new Error(`usage.operations.${id}: site-funded policy cannot name an offer`)
      if ((policy as any).markup != null) throw new Error(`usage.operations.${id}: site-funded policy cannot set reader markup`)
    } else if ((policy as any).mode === 'offer') {
      if (typeof (policy as any).offerKey !== 'string' || !/^[0-9a-f]{8}$/.test((policy as any).offerKey)) {
        throw new Error(`usage.operations.${id}.offerKey must be a stable eight-character offer key`)
      }
    } else {
      throw new Error(`usage.operations.${id}.mode must be site-funded or offer`)
    }
    const normalized: any = { mode: (policy as any).mode, ...((policy as any).offerKey ? { offerKey: (policy as any).offerKey } : {}) }
    if ((policy as any).markup != null) {
      const markup = Number((policy as any).markup)
      if (!Number.isFinite(markup) || markup <= 0 || Math.round(markup * 1_000_000) < 1 ||
          !Number.isSafeInteger(Math.round(markup * 1_000_000))) {
        throw new Error(`usage.operations.${id}.markup must be a positive multiplier`)
      }
      normalized.markup_micros = Math.round(markup * 1_000_000)
    }
    operations[id] = normalized
  }
  return {
    autoTopUp: { enabled: autoTopUp?.enabled === true, packKeys: [...packKeys] },
    ...(Object.keys(operations).length ? { operations } : {}),
  }
}

export { inferenceOf }

/*
 * THE ONE PLACE THE SHAPE IS ANSWERED. Nothing else may read CONTENT_STORE, cloud.json or a key to
 * decide it for itself: a shape worked out in five places is a shape that disagrees with itself in
 * four of them, which is the whole reason build/modes.mjs exists.
 *
 * The declaration is the truth and the environment fills in what it is allowed to: CONTENT_STORE
 * chooses the store for this run, and `repo` may be answered by the administrator's settings, which
 * a caller with a database passes in. A stray backend key beside `backend: false` is a mistake and
 * not an override — the checks refuse it rather than quietly deploying a shape nobody asked for.
 */
export function deploymentShape(site: any, env = process.env, settings: any = null) {
  const d = site && site.deployment ? site.deployment : DEPLOYMENT_DEFAULTS
  const content = env.CONTENT_STORE === 'cloud' ? 'rows' : env.CONTENT_STORE ? 'files' : d.content
  /* an administrator may take the repository out of the cycle, or put it back, with no checkout */
  const repo = settings && typeof settings.repo === 'boolean' ? settings.repo : d.repo
  const backend = d.backend !== false
  if (!backend && content === 'rows') {
    throw new Error('A static deployment cannot use row-backed content. Set deployment.backend: true to deploy Supabase.')
  }
  return { backend, content, repo: backend ? repo : false, mode: modeOf({ backend, repo }) }
}

export const contentStoreMode = (shape: any) => shape.content === 'rows' ? 'cloud' : 'git'

export function assertAdminCmsShape(site: any, shape: any) {
  if (site?.admin?.models && shape.backend && shape.content !== 'rows') {
    throw new Error('This site registers admin models, but this deployment resolves content to files. Use deployment.content: "rows" or CONTENT_STORE=cloud.')
  }
}

/* the contracts a site's modules fill (platformkit.config.js funnels.audience.module, recommendations.module): each name with its default as source */
/* a site's own audience rules (openspec: scored-quizzes-belong-to-sites): `rules`, each { key, label, hint } with `options: () => [[value, name]]`
   or a `component` of its own, and `interests: () => [[topic, name]]`, the topics an audience may name. The keys are
   named in the config too (funnels.audience.rules), so a compile under Node can check an audience without the module. */
export const AUDIENCE = { rules: '[]', interests: '() => []' }
export const audienceOf = (c: any) => {
  const a = (c && c.funnels && c.funnels.audience) || {}
  const rules = (Array.isArray(a.rules) ? a.rules : []).map(String)
  const odd = rules.filter((k: string) => !/^[a-z][a-z0-9-]*$/.test(k))
  if (odd.length) throw new Error(`funnels.audience.rules: ${odd.join(', ')} — a rule's key is lowercase words joined by dashes`)
  if (rules.length && !a.module) throw new Error('funnels.audience: rules need the module that describes them (funnels.audience.module)')
  return { rules, module: a.module || null }
}
/*
 * `invites` is whether the site can EARN recommendations for somebody who has none — a diagnostic
 * to take, a survey, anything that would fill the lane other than waiting for them to read more.
 *
 * It decides whether Recommended For You is offered while it is empty. The kit's answer is no: an
 * empty lane behind a control promising one reads as broken rather than as not earned yet. A site
 * that can earn them says so, and then the empty view is not empty — it carries the invitation.
 */
/*
 * `signals` is WHAT A SITE KNOWS ABOUT THIS READER, and never a finished list. It answers
 * `{ has, text, themeTags, prescribed }` — words to rank against, tags that matter to them, and
 * hrefs to put at the top — and the kit merges it with what the reader's own history says
 * (lib/interests.js, over my_interests) before ranking anything.
 *
 * It replaced `recommendedBooks`, which handed back a finished lane, and a finished lane is what
 * makes composition impossible: two of them cannot be merged without one winning, so a site that
 * registered one silently took the whole view and the kit's own half of it — everything the reader
 * had read and bought — counted for nothing. `readerProfile` went the same way: it existed only
 * because the ranking needed a sentence about the reader and the kit had none to write. It writes
 * its own now (lib/rank.js, profileText), out of the reader's own tags.
 */
/* `weights` is the same knowledge as topic slugs, each with a score, for choosing an ad (lib/ads.ts); it may be a promise.
   `load` starts whatever the site reads its readers from, and `revision` is a ref that moves when that changes, so a
   page opened before it landed is drawn again. */
export const RECOMMENDATIONS = { signals: '() => null', weights: '() => ({})', load: '() => {}', revision: '{ value: 0 }', invites: '() => false', hubBooks: '() => null' }
/* the member card's private-half panels, under Node: none (the card is drawn in a browser). In the app they are the
   kit's Working, Read and Bought where their modules are on, then the site's own (vite's #site/member, src/lib/member-panels.js). */
export const MEMBER = { panels: '[]' }
/* optional staff Desk sources registered by the site */
export const DESK = { sources: '[]' }
/*
 * THE SITE'S OWN PERMISSION RULES, run after the kit's. One export, `rules(identity, { can, cannot })`,
 * over @casl/ability's builder — so a site adds a rule, narrows one, or revokes one without editing
 * the kit. A site that registers none gets the kit's rules and nothing else, which is every site
 * today. The default is a function that adds nothing, so the ability is built the same way either
 * way and no caller asks whether there is one.
 */
export const PERMISSIONS = { rules: '() => {}' }
export const deskSourcesOf = (c: any) => ({ sources: ((c.spaces || {}).deskSources) || null })
/* THE SOCIAL NETWORK'S DECLARATION (platformkit.config.js `network`): whether the site federates —
   offers its members a public, portable identity on the wider atproto network — and where it reads
   the world outside from and asks to be crawled by. Off unless said: a site is a private network
   until it decides otherwise. */
/* HOW THE COMMUNITY IS LAID OUT — the owner's choice, never the features': `chat` (the default) is the
   spaces area as it always was, the network's Feed and Notifications in its column where both are on;
   `social` is the social-network layout, every community feature in its middle column. Which features
   exist stays the modules'; what anybody may read or do is the same in both. */
/* forYou: Explore as a For You grid of photo and video posts — off unless the site turns it on.
   hide: what this site does not use, taken out of view only (nothing stored or allowed changes):
   following, saved, drafts, tickets. Nothing by default; a name it does not know refuses the build. */
const COMMUNITY_HIDE = ['following', 'saved', 'drafts', 'tickets']
/* order: the menu entries the site wants in another order, by word (home, explore, events, coaching, inbox, notifications,
   saved, drafts, my-tickets) or a place's key; the ones it names swap into each other's slots, the rest stay where the kit
   puts them. A word it does not know refuses the build. */
const COMMUNITY_WORDS = ['home', 'explore', 'events', 'coaching', 'inbox', 'notifications', 'saved', 'drafts', 'my-tickets']
export const communityOf = (c: any) => {
  const m = c.community || {}
  const hide = Array.isArray(m.hide) ? m.hide.map(String) : []
  const odd = hide.filter((h: string) => !COMMUNITY_HIDE.includes(h))
  if (odd.length) throw new Error(`community.hide: ${odd.map((h: string) => '"' + h + '"').join(', ')} is not something a site can hide — the choices are ${COMMUNITY_HIDE.join(', ')}`)
  const places = [...kitPlacesOf(c), ...placesOf(m.places)]
  const order = m.order == null ? [] : Array.isArray(m.order) ? m.order.map(String) : null
  if (order === null) throw new Error('community.order: a list of menu entries, such as [\'inbox\', \'courses\', \'coaching\']')
  const unknown = order.filter((k: string) => !COMMUNITY_WORDS.includes(k) && !places.some((p: any) => p.key === k))
  if (unknown.length) throw new Error(`community.order: ${unknown.map((k: string) => '"' + k + '"').join(', ')} is not a menu entry — the kit's are ${COMMUNITY_WORDS.join(', ')}, and the places are ${places.map((p: any) => p.key).join(', ') || 'none'}`)
  const home = homeCardsOf(c)
  return { layout: m.layout === 'social' ? 'social' : 'chat', forYou: m.forYou === true, hide: [...new Set(hide)], places, order, homeCards: home, path: pathOf(m.path),
    /* members choose which spaces reach their Home (Pin to Home) — off: every space they are in does */
    pinning: m.pinning === true,
    /* the places that carry an entry rule (community.access, places[].access): their keys alone — the
       rules themselves are compiled into the database (network-access.mjs), which alone answers whether
       THIS reader enters */
    gated: gatedOf(m) }
}
const GATED_PLACES = ['events', 'messages', 'notifications']
function gatedOf(m: any) {
  const a = m.access && typeof m.access === 'object' && !Array.isArray(m.access) ? m.access : {}
  const odd = Object.keys(a).filter((k) => !GATED_PLACES.includes(k))
  if (odd.length) throw new Error(`community.access: ${odd.map((k) => '"' + k + '"').join(', ')} is not a place a rule can be set on — the choices are ${GATED_PLACES.join(', ')} (Home is network.access; a registered place carries its own access)`)
  return [...Object.keys(a).filter((k) => a[k] != null), ...(Array.isArray(m.places) ? m.places.filter((p: { access: null }) => p && p.access != null).map((p: any) => String(p.key)) : [])]
}
/*
 * A PLACE IN THE COMMUNITY, by registration (openspec: community-places-by-registration): a row of the
 * social navigation's first section after the kit's own, its page at /feed/<key> (and under it), and the
 * old addresses it takes over. { key, word, icon, component, wide?, scroll?, shows?, claims? }:
 *   word     a key of ## rail in the spaces strings (a site adds it in its own spaces.md)
 *   scroll   'frame' (the default): the place fills the window under the header and scrolls inside, as a room
 *            does, its composer pinned; 'page': the place is a page to read, so it grows the page and the
 *            navigation stays beside it as it scrolls
 *   shows    'signed-in' (the default) or 'everyone'
 *   claims   addresses that forward to it, with what follows them; '!/x' keeps one out
 * A key the community already uses, or an address two places claim, is refused here.
 */
/* THE COMMUNITY'S BASE ADDRESS (community.path): /feed unless the site names its own — one segment,
   and not one the site already answers on */
const TAKEN_PATHS = ['/app', '/content', '/admin', '/store', '/spaces', '/a', '/c', '/form', '/to', '/book', '/cart', '/support', '/embed', '/api', '/docs', '/account', '/v1']
export function pathOf(v: string|null) {
  if (v == null || v === '') return '/feed'
  const p = String(v)
  if (!/^\/[a-z][a-z0-9-]*$/.test(p)) throw new Error(`community.path: "${p}" is one segment from the root, like /community`)
  if (TAKEN_PATHS.includes(p)) throw new Error(`community.path: "${p}" is an address the site already answers on`)
  return p
}
export const COMMUNITY_RESERVED = ['net', 'net-explore', 'net-notes', 'index', 'events', 'coaching', 'dms', 'messages', 'mentions', 'threads',
  'saved', 'drafts', 'my-tickets', 'unreads', 'discover', 'people', 'keeping', 'channel', 'post', 'explore', 'notifications',
  'support', 'tickets', 'clients', 'comments', 'social-comments', 'social-dms', 'social-messages', 'work', 'courses']
/* the kit's own claims, so a site's cannot take them (Coaching's, where coaching lives in the community) */
const KIT_CLAIMS = ['/app/coaching', '/courses']
export function placesOf(list: any) {
  if (list == null) return []
  if (!Array.isArray(list)) throw new Error('community.places: a list of places — { key, word, icon, component }')
  const seen = new Set<string>(), claimed = new Map(KIT_CLAIMS.map((c) => [c, 'coaching']))
  return list.map((x, i) => {
    const at = `community.places[${i}]`
    if (!x || typeof x !== 'object') throw new Error(`${at}: a place is { key, word, icon, component }`)
    const key = String(x.key || '')
    if (!/^[a-z][a-z0-9-]*$/.test(key)) throw new Error(`${at}: key "${key}" is a lower-case slug`)
    if (COMMUNITY_RESERVED.includes(key)) throw new Error(`${at}: "${key}" is a place the community already has`)
    if (seen.has(key)) throw new Error(`${at}: "${key}" is registered twice`)
    seen.add(key)
    if (!x.component || typeof x.component !== 'string') throw new Error(`${at}: component is the path of the place's page (./src/….vue)`)
    const claims = (x.claims || []).map(String)
    for (const c of claims) {
      const bare = c.replace(/^!/, '')
      if (!bare.startsWith('/')) throw new Error(`${at}: a claim is an address, "${c}" is not`)
      if (c.startsWith('!')) continue
      if (claimed.has(bare)) throw new Error(`${at}: "${bare}" is claimed by "${claimed.get(bare)}" already`)
      claimed.set(bare, key)
    }
    if (x.scroll != null && x.scroll !== 'frame' && x.scroll !== 'page') throw new Error(`${at}: scroll is 'frame' or 'page', not "${x.scroll}"`)
    return { key, word: String(x.word || key), icon: String(x.icon || 'star'), component: x.component, wide: x.wide === true,
      scroll: x.scroll === 'page' ? 'page' : 'frame',
      shows: x.shows === 'everyone' ? 'everyone' : 'signed-in', claims }
  })
}
/*
 * WHERE THE COURSES LIVE (openspec: courses): on pages of their own at /courses, always, and — where the site has a
 * community (the spaces and the network) — in it as well, as Events are: a Courses row of its navigation with the same
 * library, course and player at <community>/courses, the way Circle puts a course beside the conversation. Nothing is
 * forwarded either way; a certificate keeps its public address. There is nothing to choose, so `courses.where`, which
 * once chose between the two, is refused by name rather than quietly ignored.
 */
export const coursesOf = (c: any) => {
  const m = c.courses || {}
  if (m.where != null) throw new Error('courses.where: removed — courses have their own pages at /courses and, where the community is on, a Courses place in it as well; take the key out')
  const on = (k: string) => (c.modules || {})[k] !== false
  return { place: on('courses') && on('spaces') && on('network') }
}
/*
 * THE SITE'S OWN LESSON KINDS (openspec: courses). `courses.kinds` names each: `{ <name>: { component, check?, progress?,
 * label?, icon? } }`. `component` plays it in the player (a .vue file the site owns); `check` is a module whose default
 * export is handed a lesson's ref at build time and answers what is wrong with it (a word, a list, or nothing);
 * `progress` is a module, run in the browser, whose default export answers the reader's measure for the lesson's section
 * (0–100, or null for nothing yet). A name is a lower-case word or words joined by hyphens, and never one of the kit's.
 */
export const courseKindsOf = (c: any) => {
  const m = (c.courses || {}).kinds || {}
  if (typeof m !== 'object' || Array.isArray(m)) throw new Error('courses.kinds: an object naming each kind — { <name>: { component, check?, progress? } }')
  const out: any = {}
  for (const [name, k] of Object.entries(m)) {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`courses.kinds: "${name}" is not a kind's name — lower-case words joined by hyphens`)
    if (KINDS.includes(name)) throw new Error(`courses.kinds: "${name}" is the kit's own kind; name the site's something else`)
    if (!k || typeof (k as any).component !== 'string' || !(k as any).component) throw new Error(`courses.kinds.${name}: names no component to play it`)
    out[name] = { component: (k as any).component, check: (k as any).check ? String((k as any).check) : null, progress: (k as any).progress ? String((k as any).progress) : null, label: (k as any).label ? String((k as any).label) : null, icon: (k as any).icon ? String((k as any).icon) : null }
  }
  return out
}
/*
 * THE CARDS ON THE COMMUNITY'S HOME (openspec: community-home), where content/community.md home.overview is on: each
 * module's fill of spaces' home slot, then the site's own community.homeCards — { key, component, order?, full? } — in order. A
 * site card is ordered 20 unless it says, between the kit's Course (10) and Coaching (30); a key already in use, or a
 * card with no component, refuses the build.
 */
/* the theme's own cards (Coaching, Reading), drawn by CommunityHome itself: a site card may not take their keys */
const HOME_KIT_CARDS = ['coaching', 'reading']
export function homeCardsOf(c: any) {
  const kit = fillsOf(resolveModules(), c.modules || {}, 'spaces:home').map(({ module, with: _w, ...x }: any) => ({ key: String(x.key), order: Number(x.order) || 50, full: x.full === true, component: inModule(module, x.component) }))
  const list = (c.community || {}).homeCards
  if (list == null) return kit.sort((a: any, b: any) => a.order - b.order)
  if (!Array.isArray(list)) throw new Error('community.homeCards: a list of cards — { key, component, order? }')
  const seen = new Set<string>([...kit.map((x: any) => x.key), ...HOME_KIT_CARDS])
  const own = list.map((x: any, i: number) => {
    const at = `community.homeCards[${i}]`
    if (!x || typeof x !== 'object') throw new Error(`${at}: a card is { key, component, order? }`)
    const key = String(x.key || '')
    if (!/^[a-z][a-z0-9-]*$/.test(key)) throw new Error(`${at}: key "${key}" is a lower-case slug`)
    if (seen.has(key)) throw new Error(`${at}: "${key}" is a card Home already has`)
    seen.add(key)
    if (!x.component || typeof x.component !== 'string') throw new Error(`${at}: component is the path of the card (./src/….vue)`)
    if (x.order != null && !Number.isFinite(Number(x.order))) throw new Error(`${at}: order is a number`)
    if (x.full != null && typeof x.full !== 'boolean') throw new Error(`${at}: full is true or false — whether the card takes the page's width`)
    return { key, order: x.order == null ? 20 : Number(x.order), full: x.full === true, component: x.component }
  })
  return [...kit, ...own].sort((a: any, b: any) => a.order - b.order)
}
/* the kit's own places in the community, before the site's: Courses, where the community is there to hold it */
function kitPlacesOf(c: any) {
  coursesOf(c)
  /* every place a module adds to the community (spaces' place slot; openspec: modules-as-packages) */
  return fillsOf(resolveModules(), c.modules || {}, 'spaces:place').map(({ module, with: _w, ...p }: any) => ({ ...p, component: inModule(module, p.component) }))
}
export const networkOf = (c: any) => {
  const n = c.network || {}
  return {
    federate: n.federate === true,
    /* other apps — Bluesky's, any atproto client — signing in to read and post: off unless the site
       owner turns it on, so a community stays on its own website by default */
    apps: n.apps === true,
    /* who takes part, where the site sells it or limits it: which grants exist and the offer that
       sells them. Whether THIS reader is admitted is the database's answer (network_admitted), never this */
    access: n.access && typeof n.access === 'object' ? { read: !!n.access.read, write: !!n.access.write, join: n.access.join ? String(n.access.join) : null, plans: n.access.plans ? String(n.access.plans) : null } : null,
    appview: String(n.appview || 'https://api.bsky.app').replace(/\/+$/, ''),
    relay: String(n.relay || 'https://bsky.network').replace(/\/+$/, ''),
    /* 'none': the network stays, reached from the site's own links and the community, and the header draws no button for it */
    link: n.link === 'none' ? 'none' : 'always',
  }
}
/* RECORDING A RUN (recording.runs; openspec: recorded-rounds): the kinds a reader may choose, none unless said, and
   how long a recording is kept — { days, afterMembership }, both whole days; keep omitted is until its owner deletes it */
export const keepOf = (k: any, where: string) => {
  if (k == null) return null
  const n = (v: any, name: string) => { if (v == null) return null; const x = Number(v); if (!Number.isInteger(x) || x < 1) throw new Error(`${where}.keep.${name}: a whole number of days, at least 1`); return x }
  if (typeof k !== 'object') throw new Error(`${where}.keep: { days, afterMembership }`)
  const days = n(k.days, 'days'); if (days == null) throw new Error(`${where}.keep: needs days`)
  return { days, afterMembership: n(k.afterMembership, 'afterMembership') }
}
export const recordOf = (c: any) => {
  const r = (c.recording || {}).runs
  if (!r) return null
  const kinds = (Array.isArray(r.kinds) ? r.kinds : []).map(String)
  const odd = kinds.filter((k: string) => k !== 'voice' && k !== 'video')
  if (odd.length) throw new Error(`recording.runs.kinds: ${odd.join(', ')} — the kinds are voice and video`)
  return kinds.length ? { kinds, keep: keepOf(r.keep, 'recording.runs') } : null
}
/* A SITE'S OWN FIELDS ON THE KIT'S CONTENT (fields: { companions: ['mood'] }; openspec: scored-quizzes-belong-to-sites):
   frontmatter names a file of a kit collection may carry beside the kit's, kept by the build and by cloud mode's adapter
   alike. What each may hold is checked by the site's rules (its collections module) and edited through its models. */
export function fieldsOf(c: any): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [k, v] of Object.entries((c && c.fields) || {})) {
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !/^[A-Za-z][\w-]*$/.test(x))) throw new Error(`fields.${k}: a list of frontmatter names`)
    out[k] = v as string[]
  }
  return out
}
/* THE ARTICLES' ADDRESS (articles.path): the segment after /content, 'articles' unless the site names its own —
   one lowercase word, and not another library kind's (openspec: articles-address-segment) */
export function articlesOf(c: any) {
  const v = c.articles && c.articles.path
  if (v == null || v === '') return { path: 'articles' }
  const p = String(v)
  if (!/^[a-z][a-z0-9-]*$/.test(p)) throw new Error(`articles.path: "${p}" is one lowercase word, like media`)
  if (['books', 'wiki', 'docs'].includes(p)) throw new Error(`articles.path: "${p}" is another library kind's address`)
  return { path: p }
}
/* the in-browser voices (openspec: article-tts): the site's own engines (tts.engines; modules/tts/lib/engines.ts), and
   the browser settings — which engine reads by default and its voices, the engine's own where the site names none. A
   voice an engine cannot speak is refused with the voice named, and the default must be on the list */
export const ttsBrowserOf = (c: any) => browserOf(c?.tts?.browser, enginesOf(c?.tts?.engines).engines)
/* the site's engines as the browser knows them before loading one (no module paths, no files) */
export const ttsEnginesOf = (c: any) => enginesOf(c?.tts?.engines).engines
/* and as the build serves them: each engine's module and the files it needs from the site's own origin */
export const ttsEngineModulesOf = (c: any) => enginesOf(c?.tts?.engines).server
export const ttsOf = (c: any) => {
  const browser = ttsBrowserOf(c)
  const engines = ttsEnginesOf(c)
  const provider = c?.tts?.provider
  if (!provider || provider.enabled !== true) return { provider: null, browser, engines }
  /* a voice is a name or an entry (modules/tts/lib/voices.ts): the function checks names; the picker shows the entries */
  const faults = voiceFaults(provider.voices, 'tts.provider.voices')
  if (faults.length) throw new Error(faults.join('\n'))
  const entries = voiceEntries(provider.voices)
  const voices = entries.map((e: any) => e.id)
  const defaultVoice = String(provider.defaultVoice || '')
  if (!voices.length || !defaultVoice || !voices.includes(defaultVoice)) throw new Error('tts.provider: enabled providers need a defaultVoice included in voices')
  return { provider: { enabled: true, model: String(provider.model || 'gpt-4o-mini-tts'), defaultVoice, voices, entries, authenticatedOnly: provider.authenticatedOnly === true }, browser, engines }
}
/* the site's own speech adapter, as a path in its functions folder (a TypeScript module whose default export speaks a part:
   modules/tts/functions/tts-speak/openai.ts), or null for the kit's OpenAI-compatible one */
export const ttsAdapterOf = (c: any) => {
  const a = c?.tts?.provider?.adapter
  if (a == null || a === '' || !c?.tts?.provider?.enabled) return null
  const p = String(a).replace(/^\.\//, '')
  if (!/^[\w-]+(\/[\w.-]+)*\.ts$/.test(p) || p.includes('..')) throw new Error('tts.provider.adapter: a .ts module in the site\'s functions folder, like _shared/my-speech.ts')
  return p
}
export const ttsServerOf = (c: any) => {
  const safe = ttsOf(c)
  if (!safe.provider) return { provider: null }
  const provider = c.tts.provider
  const endpoint = String(provider.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const apiKeyEnv = String(provider.apiKeyEnv || 'OPENAI_API_KEY')
  if (!/^https?:\/\//.test(endpoint)) throw new Error('tts.provider.endpoint: expected an http or https URL')
  if (!/^[A-Z][A-Z0-9_]*$/.test(apiKeyEnv)) throw new Error('tts.provider.apiKeyEnv: expected an environment-variable name')
  const { entries: _shown, ...p } = safe.provider as any
  return { provider: { ...p, endpoint, apiKeyEnv } }
}
/* what the browser may know: no paths */
export const publicSite = (c: any) => ({ name: c.name, theme: c.theme, modules: c.modules, deployment: deploymentOf(c), looks: Object.keys(c.looks), defaultLook: c.defaultLook, languages: c.languages, api: apiOf(c), spaces: spacesOf(c), coaching: coachingOf(c), courses: coursesOf(c), network: networkOf(c), record: recordOf(c), fields: fieldsOf(c), community: communityOf(c), articles: articlesOf(c), payments: paymentProviderPublicSettingsOf(c), tracking: trackingOf(c), tts: ttsOf(c), auth: authOf(c), serviceWorker: serviceWorkerOf(c) })
/* whether a visitor is asked before an advertising tag loads by their region, or everybody is (openspec: tracking-consent) */
export const trackingOf = (c: any) => ({ consent: c && c.tracking && c.tracking.consent === 'opt-in' ? 'opt-in' : 'by-region' })
/* how the community shows in the site's header. A site whose community is the point of it wants the
   word — "Community", "Forum", "The Guild" — and a site where it is one thing among many wants the
   icon back. The WORD itself is never here: it is nav.spaces in the strings, like every other visible
   string, so the config says only which of the two, and a site changes the word by changing the string.
   Either way the button carries one number — what is waiting (waitingOf), not three counts. */
/* WHERE A MEMBER TALKS TO A COACH. The same conversation, the same tables, the same policies — the
   only question is which surface a business puts it in, and running both is worse than either: two
   inboxes for one thread, two badges for one unread line, and a member who answers in the wrong one.
   'app' is the sheet's own Chat tab (the kit's default, and the only answer for a site with no
   community); 'spaces' moves it into the community surface beside everything else the person is
   already reading, and takes the tab, the header's chat button and the route with it. Nothing about
   WHO may write to a coach changes either way: that is the entitlement, and it is checked in RLS. */
/* THE FACE A PERSON HAS WHEN THEY HAVE NOT CHOSEN ONE. Two letters in a coloured square is what
   every product does before it has thought about it, and a directory of them reads as a spreadsheet.
   DiceBear draws a face from the person's own id — the same face every time, on every device, with
   nothing fetched from anybody's CDN — and the kit ships one collection: notionists-neutral, which
   is human without being cute and reads on cream and on navy alike. A site names another, or passes
   the collection's own options, and gets that instead. The licence metadata DiceBear writes into
   each SVG is the attribution its collections ask for, so it is never stripped. */
export const avatarsOf = (c: any) => ({
  /* patchwork, not a face: see lib/avatar.js. A site may name another, and answers for it. */
  style: String((c.avatars && c.avatars.style) || 'patchwork'),
  /* the framing and the grounds the kit draws them on: the styles frame themselves, so nothing is scaled, and the six pastels are DiceBear's own — a person
     gets the same one every time, which is what makes a wall of faces scannable from further away
     than a face is legible. A site passing its own options replaces these outright. */
  options: (c.avatars && c.avatars.options) || { backgroundColor: ['b6e3f4', 'c0aede', 'd1d4f9', 'ffd5dc', 'ffdfbf', 'c7f0d8'] },
})
/* THE HEADER A SITE SHIPS AS CODE — the middle of three layers (the theme's own by rule, this,
   then content/site.md, which an administrator edits). Normalised into the one item shape
   lib/nav.js resolves, so the three layers are the same thing and only their source differs.
   `cta` was a record of its own beside `links` and stays readable as one: a site that wrote
   { links, cta } gets its call to action as the last item, marked. Nothing here decides a
   default: an unset nav stays unset, and the layout picks the layer — the lesson from spacesOf,
   which answered 'icon' for a site that had said nothing and hid a real default two layers up. */
export const navOf = (c: any) => {
  const n = c.nav || {}
  const links = Array.isArray(n.links) ? n.links.map((l: any) => ({
    key: l.key, label: l.label, href: l.href, icon: l.icon, prefix: !!l.prefix, see: l.see, cta: false,
  })) : null
  if (!n.cta) return links
  /* the call to action carries two of everything — where it goes signed out and in, and a label for
     each — which no other item needs; it is kept whole beside the links rather than flattened. */
  return links
}
/* the call to action, as a site wrote it: { href, hrefIn?, key, keyIn?, prefix? } or nothing */
export const ctaOf = (c: any) => ((c.nav && c.nav.cta) || null)
/* WHERE COACHING LIVES (openspec: coaching-in-one-place): the results sheet ('app', the default) or
   the community ('spaces') — the chat and the booking together, one switch. `chat` is its former name,
   from when it moved the chat alone, and is read as the same setting. */
export const coachingOf = (c: any) => {
  const m = c.coaching || {}
  return { where: (m.where || m.chat) === 'spaces' ? 'spaces' : 'app', requireAuthToBook: m.requireAuthToBook !== false }
}
export const pipeSiteConfigSource = (c: any) => `/* what the site's config says, for the pipe's copy in the function (the #site import) */
export const modules = ${JSON.stringify(c.modules || {})}
export const name = ${JSON.stringify(c.name || '')}
export const languages = ${JSON.stringify(c.languages || ['en'])}
export const theme = ${JSON.stringify(c.theme || '')}
export const api = ${JSON.stringify(c.api || {})}
export const network = ${JSON.stringify(c.network || {})}
export const coaching = ${JSON.stringify(coachingOf(c))}
export const usage = ${JSON.stringify(usageOf(c))}
export const inference = ${JSON.stringify(inferenceOf(c))}
export const tts = ${JSON.stringify(ttsOf(c))}
/* only the articles' address segment (src/lib/articles-path.ts reads it from the default export) */
export const articles = ${JSON.stringify(c.articles && c.articles.path ? { path: c.articles.path } : {})}
export default { modules, name, languages, theme, api, network, coaching, usage, inference, tts, articles }
`
/* WHAT THE SITE SAID, and nothing invented. This used to answer 'icon' for a site that had said
   nothing, which is a default decided in the wrong place: whether the word or the icon is right
   depends on WHO the link is for, and that depends on whether there is a room a visitor could
   walk into — which this file cannot see and the layout can. An unset key stays unset.
   The second half is the link itself: 'always' (the default — a site with a community shows the
   way into it) or 'members', which keeps it to somebody already in a room. It was the other way
   round until a site with a community was found to be hiding it from everyone who had not
   joined one, so the only people who could find the way in were the people already inside. */
export const spacesOf = (c: any) => ({
  nav: (c.spaces && (c.spaces.nav === 'word' || c.spaces.nav === 'icon')) ? c.spaces.nav : undefined,
  /* 'none': the community stays, reached from the site's own links (a footer, a page), and the header draws no way in */
  link: (c.spaces && (c.spaces.link === 'members' || c.spaces.link === 'none')) ? c.spaces.link : 'always',
})
/* the content API's public settings: the space id (the site's slug unless the config says) and whether Delivery is public */
export const apiOf = (c: any) => ({ space: String((c.api && c.api.space) || String(c.name || 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')), public: !(c.api && c.api.public === false) })
