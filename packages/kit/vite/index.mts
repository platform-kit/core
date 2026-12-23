/*
 * The kit's Vite plugin — how a site runs: `platformkit()` in the site's vite.config.js is the whole
 * config. It reads platformkit.config.js from the site's root (cwd), runs velite over the site's
 * content, then the kit's post-steps (the search embedding, the sales report, the funnels' prompts),
 * mounts the admin's content API in dev, serves the uploads, and answers the modules a site is
 * reached through (each written to .platformkit/site/ too, so the dev server's dependency scan sees
 * the site's own imports — see site() below):
 *
 *   #site         the config, serialisable parts only (name, modules, looks' names, languages …)
 *   #site/looks   imports every look's css; exports LOOKS (names) and DEFAULT_LOOK
 *   #site/landing exports SKINS_BY_LOOK — each look's skins module, by look — and the site's SECTIONS, SECTION_SCHEMAS, STAGES (the hero's visuals) and STAGE_SCHEMAS
 *   #site/app     exports tabs — the site's own /app tabs, their components imported
 *   #site/routes  exports routes — the site's own pages, their components imported
 *   #site/nav     exports links and cta — the header's, or null for the theme's default
 *   #site/analytics exports panels — the site's own panels on the admin's content analytics
 *   #site/audience the site's own audience rules and topics, for the audience editor (AUDIENCE)
 *   #site/recommendations the site's recommendation scorer: the reader's profile, its books, its signals (RECOMMENDATIONS)
 *   #site/permissions   the site's own permission rules, run after the kit's (PERMISSIONS)
 *   #site/admin   exports sections — the site's own admin sections, their components imported
 *   #site/courses exports kinds — the site's own lesson kinds (courses.kinds), each its label, icon, component and progress measure
 *   #site/content/* the site's content directory (a raw file, print.json say); #content/* its .velite
 *
 * Overrides: a site replaces any theme component by name (platformkit.config.js `overrides`): every
 * import that lands on the theme's <Name>.vue is answered with the site's file, wherever it is written
 * — except from the override itself, which gets the original, so a site can wrap as well as replace.
 *
 * Aliases: #content → the site's .velite; @ → the theme's src (the shadcn-vue layer imports by @/).
 */
import fs from 'node:fs'
import { templateTransform, pageLinksImport } from './page-links.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { gatesOf } from '../src/lib/member-panels.js'
import { allModuleDirs } from '../build/modules/folders.mjs'
import { loadSite, publicSite, communityOf, courseKindsOf, avatarsOf, captionRenderersOf, AUDIENCE, audienceOf, RECOMMENDATIONS, PERMISSIONS, DESK, deskSourcesOf, navOf, ctaOf, ttsEngineModulesOf } from '../build/site.mjs'
import { loadTheme, resolveOverrides } from '../build/theme.mjs'
export { loadSite, publicSite, loadTheme, resolveOverrides }
import vue from '@vitejs/plugin-vue'
import wasmPlugin from 'vite-plugin-wasm'
import { adminServer } from '../build/admin-server.mjs'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import { tailwindConfig } from './tailwind.config.js'
import { resolveSiteHomeHead } from '../src/lib/seo-head.js'
import { loadEnv } from 'vite'
import { siteFile } from '../build/site-file.mjs'
import { entrySplit, contentCheck, devPayloads } from './entry-split.mjs'
import { stringsSplit } from './strings-split.mjs'
import { servedRulesDev } from './served-rules.mjs'
const builtContent = (root: string) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', '.cache', 'platformkit', 'content-version.json'), 'utf8')) || {} } catch { return {} } }
import type { Plugin } from 'vite'

/* the package's types have no "type": "module", so under NodeNext its default import reads as the CommonJS namespace;
   its ESM entry (exports/import.mjs) hands back the function itself */
const wasm = wasmPlugin as unknown as () => Plugin

/* one dev server's content run, seen by every instance of the plugin in the process */
declare global {
  var __veliteStarted: boolean | undefined
  var __prepareReady: boolean | undefined
}

/*
 * THE SOCIAL NETWORK'S DOORS, IN DEVELOPMENT. An atproto client asks /xrpc/<method> at the ROOT of
 * the host it was given and resolves a handle at that host's /.well-known — so the site's own
 * address must answer them, as the host's rewrites do in production (deploy/_redirects). The dev
 * server proxies the same three paths to the atproto function, telling it the host it was asked on.
 */
function networkProxy(c: any, mode: string) {
  if ((c.modules || {}).network === false) return undefined
  const env = loadEnv(mode || 'development', c.root, '')
  const target = String(process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  if (!target) return undefined
  const door = { target, changeOrigin: true, xfwd: true, rewrite: (p: string) => '/functions/v1/atproto' + p }
  return { '/xrpc': door, '/.well-known/atproto-did': door, '/.well-known/did.json': door }
}


/*
 * THE PAGE TABLE (openspec: modules-as-packages): core's pages and every enabled module's, in order. A page with
 * `with` needs that module on too. Two pages at one order are refused here, core's included.
 */
export async function pageTable(c: any, modules: Map<string, any>) {
  const { CORE_PAGES } = await import('../build/modules/core-pages.mjs')
  const { isOn } = await import('../build/modules/manifest.mjs')
  const on = (k: string) => modules.has(k) && isOn(k, c.modules || {})
  const rows: any[] = CORE_PAGES.map((p: any) => ({ ...p, module: 'core', dir: null }))
  for (const m of modules.values()) if (on(m.key)) for (const p of m.pages || []) if (!p.with || on(p.with)) rows.push({ ...p, module: m.key })
  rows.sort((a, b) => a.order - b.order)
  for (let i = 1; i < rows.length; i++) if (rows[i].order === rows[i - 1].order) throw new Error(`pages ${rows[i - 1].module}:${rows[i - 1].name} and ${rows[i].module}:${rows[i].name} are both at order ${rows[i].order}`)
  return rows
}

function site(c: any, theme: any, keys: string[] = [], pages: any[] = [], modules: Map<string, any> = new Map()): Plugin {
  const overrides = resolveOverrides(c, theme)
  const overrideFiles = new Set(Object.values(overrides))
  /* a virtual id must not hold a '#': the browser would read it as a fragment */
  const V = Object.fromEntries(['site', 'site/looks', 'site/landing', 'site/landing-schemas', 'site/app', 'site/routes', 'site/nav', 'site/analytics', 'site/audience', 'site/recommendations', 'site/admin', 'site/courses', 'site/member', 'site/permissions', 'site/desk', 'site/media-renderers', 'site/strings-default', 'site/page-tests', 'site/pages', 'site/admin-screens', 'site/share-records', 'site/tts-engines'].map((k) => ['#' + k, '\0platformkit:' + k.replace('/', '-')]))
  const abs = (p: string) => path.resolve(c.root, p)
  const J = JSON.stringify
  /* where the generated modules are written (see writeFiles below), and how one imports a site's file from there:
     relatively, because Vite's dependency scan takes an import whose specifier is already its resolved path for an
     external one and follows it no further */
  const dir = path.join(c.root, '.platformkit', 'site')
  /* a site's file, relative to the generated module; a package path (the kit's own place) as it is */
  const from = (p: string) => { if (/^platformkit\//.test(p)) return p; const r = path.relative(dir, path.resolve(c.root, p)).split(path.sep).join('/'); return r.startsWith('.') ? r : './' + r }
  /* a contract module: every name the kit and the theme may import, from the site's module when it exports it, else the default */
  const contract = (mod: any, names: any) => (mod ? `import * as M from ${J(from(mod))}\n` : '') + Object.entries(names).map(([k, d]) => `export const ${k} = ${mod ? `M.${k} !== undefined ? M.${k} : (${d})` : d}`).join('\n') + '\n'
  /* what each virtual module is: the code its id is answered with, generated from the config */
  const generate = async (id: string) => {
    if (id === V['#site/admin-screens']) {
      /* the admin's screens other modules add (core's admin-screen slot): each fetched when it is first opened */
      const { fillsOf } = await import('../build/modules/manifest.mjs')
      const { inModule } = await import('../build/modules/folders.mjs')
      const fills = fillsOf(modules, c.modules || {}, 'core:admin-screen')
      const rail = fillsOf(modules, c.modules || {}, 'core:admin-rail').map(({ with: _w, ...x }: any) => x)
      return `import { defineAsyncComponent } from 'vue'\nexport const SCREENS = {\n` + fills.map((x: any) => `  ${J(x.key)}: defineAsyncComponent(() => import(${J(from(inModule(x.module, String(x.component))))})),\n`).join('') + '}\n'
        + `/* the rail sections modules add (core's admin-rail slot) */\nexport const SECTIONS = ${J(rail)}\n`
        + `/* the screens handed the rest of the admin path (path), and the ones drawn over the whole admin rather than in the dashboards' frame (bare) */\nexport const PATHED = ${J(fills.filter((x: any) => x.path).map((x: any) => x.key))}\nexport const BARE = ${J(fills.filter((x: any) => x.bare).map((x: any) => x.key))}\n`
    }
    if (id === V['#site/share-records']) {
      /* the records modules draw share cards for (core's share-record slot): a kind and the loader that answers an id with
         { title, description, image }, each fetched only when its card is photographed */
      const { fillsOf } = await import('../build/modules/manifest.mjs')
      const { inModule } = await import('../build/modules/folders.mjs')
      const fills = fillsOf(modules, c.modules || {}, 'core:share-record')
      const at = (x: any) => { const [file, fn] = String(x.load).split('#'); return `() => import(${J(from(inModule(x.module, file)))}).then((m) => m[${J(fn || 'default')}])` }
      return 'export const SHARE_RECORDS = {\n' + fills.map((x: any) => `  ${J(x.key)}: ${at(x)},\n`).join('') + '}\n'
    }
    if (id === V['#site/page-tests'] || id === V['#site/pages']) {
      const { MODULE_DIRS } = await import('../build/modules/folders.mjs')
      const rel = (file: string) => { const r = path.relative(dir, file).split(path.sep).join('/'); return r.startsWith('.') ? r : './' + r }
      const fileOf = (p: any) => p.page.startsWith('theme:') ? path.join(theme.src, p.page.slice(6)) : path.join(MODULE_DIRS.get(p.module) as string, p.page)
      const spec = (p: any) => { const s = p.test.slice(0, p.test.lastIndexOf('#')); return s.startsWith('./') ? rel(path.join(MODULE_DIRS.get(p.module) as string, s)) : s }
      const fn = (p: any) => p.test.slice(p.test.lastIndexOf('#') + 1)
      if (id === V['#site/page-tests']) {
        const imports = pages.map((p, i) => p.path ? `const t${i} = (r) => r === ${J(p.path)} || r.startsWith(${J(p.path + '/')})` : `import { ${fn(p)} as t${i} } from ${J(spec(p))}`).sort((a, b) => Number(a.startsWith('const')) - Number(b.startsWith('const'))).join('\n')
        return imports + '\n/* every page this site shows, in the order they are tried: the first whose test holds is shown */\nexport const PAGE_TESTS = [\n' +
          pages.map((p, i) => `  { name: ${J(p.name)}, order: ${p.order}, module: ${J(p.module)}, test: t${i}, keyBy: ${J(p.keyBy || null)}, props: ${J(p.props || {})} }`).join(',\n') + '\n]\n'
      }
      const lines = [`import { defineAsyncComponent } from 'vue'`, `import { PAGE_TESTS } from '#site/page-tests'`, `import { CMS } from 'platformkit/lib/router.js'`]
      const comps: string[] = []
      const eager = new Map<string, string>()
      pages.forEach((p, i) => {
        if (p.page === 'theme:site-route') { comps.push('null'); return }
        const file = rel(fileOf(p))
        if (p.eager) { if (!eager.has(file)) { eager.set(file, 'E' + eager.size); lines.push(`import E${eager.size - 1} from ${J(file)}`) } comps.push(eager.get(file) as string) }
        else if (p.cmsOnly) comps.push(`CMS ? defineAsyncComponent(() => import(${J(file)})) : null`)
        else comps.push(`defineAsyncComponent(() => import(${J(file)}))`)
      })
      return lines.join('\n') + '\n/* the page table: each page with its component, fetched when it is first shown unless it is eager */\nconst COMPONENTS = [' + comps.join(', ') + ']\nexport const PAGES = PAGE_TESTS.map((p, i) => ({ ...p, component: COMPONENTS[i] }))\n'
    }
    if (id === V['#site']) return `export default ${JSON.stringify(publicSite(c))}\nexport const tts = ${JSON.stringify(publicSite(c).tts)}\n/* the community's registered places, each page fetched when it is first opened */\nexport const places = [${communityOf(c).places.map((x) => `{ ...${J({ ...x, component: undefined })}, load: () => import(${J(from(x.component))}) }`).join(', ')}]\n/* the cards on the community's Home (openspec: community-home), each fetched when Home first draws it */\nexport const homeCards = [${communityOf(c).homeCards.map((x) => `{ ...${J({ ...x, component: undefined })}, load: () => import(${J(from(x.component))}) }`).join(', ')}]\nexport const modules = ${JSON.stringify(c.modules)}\nexport const moduleKeys = ${JSON.stringify(keys)}\nexport const api = ${JSON.stringify(publicSite(c).api)}\n`
    if (id === V['#site/media-renderers']) {
      const renderers = captionRenderersOf(c, c.root)
      return `import { defineAsyncComponent } from 'vue'\nexport const CAPTION_RENDERERS = {\n` +
        Object.entries(renderers).map(([key, component]) => `  ${J(key)}: defineAsyncComponent(() => import(${J(from(component))})),\n`).join('') +
        `}\nexport const CAPTION_RENDERER_KEYS = ${J(Object.keys(renderers))}\n`
    }
    if (id === V['#site/looks']) {
      /*
       * A SITE THAT REGISTERS NO LOOK WEARS THE THEME'S.
       *
       * This used to import `c.looks` and nothing else, so a site with none imported no palette
       * at all: `data-look` was still stamped, every `var(--x)` fell through to an undefined
       * custom property, and the landing's button resolved its text and its background to the
       * same value. sites/brochure had that fault for months and escaped notice only by having
       * no landing page.
       *
       * `LOOKS` still reports what the SITE declared, so a site with none offers no look
       * switcher — the theme's default is what it wears, not a choice it presents.
       */
      if (!Object.keys(c.looks).length && theme && theme.look && theme.look.css) {
        const css = path.resolve(theme.src, theme.look.css)
        return `import ${J(from(css))}\nexport const LOOKS = []\nexport const DEFAULT_LOOK = ${J(theme.look.name)}\n`
      }
      const names = Object.keys(c.looks)
      return names.map((n) => `import ${J(from(c.looks[n].css))}`).join('\n') + `\nexport const LOOKS = ${JSON.stringify(names)}\nexport const DEFAULT_LOOK = ${JSON.stringify(c.defaultLook)}\n`
    }
    if (id === V['#site/landing']) {
      const withSkins = Object.entries(c.looks).filter(([, l]) => (l as any).skins)
      /* and the site's own landing section types: `sections`, a module exporting SECTIONS (name → component), and `schemas`, one exporting
         SECTION_SCHEMAS (name → schema entry) with no component in it, so the admin server can read it under Node */
      const L = c.landing || {}
      const sec = L.sections ? `import { SECTIONS as SS } from ${J(from(L.sections))}\nexport const SECTIONS = SS\n` : 'export const SECTIONS = {}\n'
      /* and the site's stages for the hero's visual: `stages`, a module exporting STAGES (key → component); their schemas are STAGE_SCHEMAS in `schemas` */
      const stg = L.stages ? `import { STAGES as ST } from ${J(from(L.stages))}\nexport const STAGES = ST\n` : 'export const STAGES = {}\n'
      return withSkins.map(([n, l], i) => `import { SKINS as s${i} } from ${J(from((l as any).skins))}`).join('\n') + `\nexport const SKINS_BY_LOOK = { ${withSkins.map(([n], i) => `${J(n)}: s${i}`).join(', ')} }\n` + sec + stg
    }
    /* the schemas apart (#site/landing-schemas): they are the page builder's and the admin server's, and a schema module
       runs its validators' library when it is imported, so with the sections it would be in the code of every page */
    if (id === V['#site/landing-schemas']) {
      const L = c.landing || {}
      return L.schemas ? `import * as SC from ${J(from(L.schemas))}\nexport const SECTION_SCHEMAS = SC.SECTION_SCHEMAS || {}\nexport const STAGE_SCHEMAS = SC.STAGE_SCHEMAS || {}\n` : 'export const SECTION_SCHEMAS = {}\nexport const STAGE_SCHEMAS = {}\n'
    }
    if (id === V['#site/app']) {
      /* the site's own /app tabs: a module (app.tabs: './src/….js') exporting `tabs` — each { key, module?, component, start?, props?, on?, first?, label?, card? } —
         and optionally `answered`; or, for tabs with no code of their own, the list inline: [{ key, label, card?, module?, component: './src/….vue' }].
         `app.shell` is the component the page mounts round the sheet (the theme's AppShell unless given). It is loaded when the page
         draws it, never while this module is read: a shell renders the sheet, which reads this module, so one imported here would be
         read before it exists */
      const tabs = (c.app && c.app.tabs) || []
      const shell = shellSource(c.app && c.app.shell ? from(c.app.shell) : null)
      if (typeof tabs === 'string') return `import * as M from ${J(from(tabs))}\nexport const tabs = M.tabs || []\nexport const answered = M.answered || null\n` + shell
      return tabs.map((t: any, i: any) => `import T${i} from ${J(from(t.component))}`).join('\n') + `\nexport const tabs = [${tabs.map((t: any, i: any) => `{ ...${J({ key: t.key, label: t.label, card: t.card, module: t.module })}, component: T${i} }`).join(', ')}]\nexport const answered = null\n` + shell
    }
    if (id === V['#site/routes']) {
      /*
       * the site's own pages: { path, component: './src/….vue', prefix?: true (the path and
       * everything under it), prerender?: false, module?: 'x' }
       *
       * `module` is what makes a route a MODULE'S rather than merely the site's: a route whose
       * module is off is dropped here, so it is not in the bundle at all and the router never
       * learns of it — the same timing as the kit's own KINDS_ON, and stronger than a runtime
       * guard, which would ship the component and then decline to show it.
       *
       * A route naming a module nobody declares is refused rather than silently answered, for
       * the reason `moduleOn` throws: `modules.stor !== false` is TRUE, so a typo here would
       * make the route unconditional, which is the opposite of what was written.
       */
      const strange = (c.routes || []).filter((r: { module: any }) => r.module && !keys.includes(r.module))
      if (strange.length) throw new Error('a route is gated on a module no manifest declares: ' + strange.map((r: any) => `${r.path} → ${r.module}`).join(', '))
      const routes = (c.routes || []).filter((r: { module: string|number }) => !r.module || (c.modules || {})[r.module] !== false)
      /* each its own chunk, as every page is: fetched before the page is drawn (theme/src/lib/page-code.ts), never part of
         what every other page loads */
      return `import { defineAsyncComponent } from 'vue'\n` + routes.map((r: any, i: any) => `const R${i} = defineAsyncComponent(() => import(${J(from(r.component))}))`).join('\n') + `\nexport const routes = [${routes.map((r: any, i: any) => `{ ...${J({ path: r.path, prefix: !!r.prefix })}, component: R${i} }`).join(', ')}]\n`
    }
    if (id === V['#site/nav']) {
      /* THE MIDDLE LAYER. The header has three — the theme's own by rule, this, and a nav in
         content/site.md that an administrator edits — and the most specific that EXISTS is the
         whole list, never a merge. This module answers only what the config said, normalised into
         the one item shape lib/nav.js resolves; null means the config said nothing, which is a
         different thing from an empty header and is why nothing is defaulted here. */
      return `export const links = ${J(navOf(c))}\nexport const cta = ${J(ctaOf(c))}\n`
    }
    if (id === V['#site/analytics']) {
      /* panels added to the admin's analytics: { key, component, on?, label? } — on 'content' (unless said) in the content analytics, with a tab of its own where it has a label, on 'dashboard'
         on the dashboard's Content tab, handed the days and the audience it is showing; and `metrics`, the site's own daily figures
         (its site_series function) by key and label, offered beside the kit's on Explore */
      const panels = (c.analytics && c.analytics.panels) || []
      /* the site's own events (a key, a label, goal, value) and its sources — names for the dashboard's
         source filter, keys so the theme can init posthog-js against its own door (the same key the
         drop-in script embeds at build time; exposing it here is the same boundary the script already crosses) */
      const metrics = ((c.analytics && c.analytics.metrics) || []).map((m: any) => ({ key: String(m.key || ''), label: String(m.label || m.key || '') })).filter((m: any) => m.key)
      const events = ((c.analytics && c.analytics.events) || []).map((e: any) => ({ key: String(e.key || ''), label: String(e.label || e.key || ''), goal: !!e.goal, value: e.value ? String(e.value) : null })).filter((e: any) => e.key)
      const sources = ((c.analytics && c.analytics.sources) || []).map((s: any) => ({ name: String(s.name || ''), key: String(s.key || '') })).filter((s: any) => s.name)
      return panels.map((t: any, i: any) => `import P${i} from ${J(from(t.component))}`).join('\n') + `\nexport const panels = [${panels.map((t: any, i: any) => `{ key: ${J(t.key)}, on: ${J(t.on || 'content')}, label: ${J(t.label || null)}, component: P${i} }`).join(', ')}]\nexport const metrics = ${J(metrics)}\nexport const events = ${J(events)}\nexport const sources = ${J(sources)}\n`
    }
    if (id === V['#site/admin']) {
      /* the site's own admin sections: a module exporting `sections` — each { sec, key, label, icon?, module?, title?, lead?, component } */
      const m = c.admin && c.admin.sections
      return m ? `import * as M from ${J(from(m))}\nexport const sections = M.sections || []\n` : 'export const sections = []\n'
    }
    if (id === V['#site/courses']) {
      /* the site's own lesson kinds: each component fetched when a lesson of it is first opened (load), each progress measure (a
         module whose default export answers the reader's measure for the lesson's section) with it; none with the module off */
      const kinds = c.modules.courses === false ? [] : Object.entries(courseKindsOf(c))
      return kinds.map(([, k], i) => ((k as any).progress ? `import * as P${i} from ${J(from((k as any).progress))}\n` : '')).join('')
        + `export const kinds = { ${kinds.map(([n, k], i) => `${J(n)}: { label: ${J((k as any).label)}, icon: ${J((k as any).icon)}, load: () => import(${J(from((k as any).component))}), progress: ${(k as any).progress ? `P${i}.default || null` : 'null'} }`).join(', ')} }\n`
    }
    /* the site's own in-browser speech engines (tts.engines; modules/tts/lib/engines.ts): each module fetched when a reader
       first hears it, none with the tts module off */
    if (id === V['#site/tts-engines']) {
      const mods = c.modules.tts === false ? {} : ttsEngineModulesOf(c)
      const models = Object.fromEntries(Object.entries(mods).filter(([, m]) => m.models).map(([k, m]) => [k, m.models]))
      return `export const engines = { ${Object.entries(mods).map(([k, m]) => `${J(k)}: () => import(${J(from(m.module))})`).join(', ')} }\nexport const models = ${J(models)}\n`
    }
    if (id === V['#site/audience']) return contract(c.modules.funnels !== false && audienceOf(c).module, AUDIENCE)
    if (id === V['#site/recommendations']) return contract(c.modules.recommendations && c.recommendations && c.recommendations.module, RECOMMENDATIONS)
    /* the site's own permission rules, run after the kit's (build/permissions.js) */
    if (id === V['#site/permissions']) return contract(c.permissions, PERMISSIONS)
    /* THE MEMBER CARD'S PRIVATE HALF: the kit's panels whose module the site has on (Read with a library,
       Bought with the store), then the site's own module, if it names one (spaces.member), turning
       kit panels off, adding its own and setting the order */
    if (id === V['#site/member']) {
      const site = c.modules.spaces && c.spaces && c.spaces.member
      /* the panels other modules add through spaces' member-card slot, each from its module's folder (openspec: modules-as-packages) */
      const { fillsOf } = await import('../build/modules/manifest.mjs')
      const { inModule } = await import('../build/modules/folders.mjs')
      const fills = fillsOf(modules, c.modules || {}, 'spaces:member-card')
      /* a fill names its component and where its title's words are: { scope, group, mine, theirs } in the module's strings */
      const panel = (x: any, i: number) => { const w = x.words; return `{ key: ${J(x.key)}, title: ({ mine }) => us(${J(w.scope)})[${J(w.group)}].main[mine ? ${J(w.mine)} : ${J(w.theirs)}], component: F${i} }` }
      return `import { kitPanels } from 'platformkit/theme/components/spaces/panels/index.js'\nimport { arrange } from 'platformkit/lib/member-panels.js'\nimport { us } from 'platformkit/lib/content.js'\n`
        + fills.map((x: any, i: number) => `import F${i} from ${J(from(inModule(x.module, String(x.component))))}\n`).join('')
        + (site ? `import * as M from ${J(from(site))}\n` : 'const M = {}\n')
        + `export const panels = arrange([...kitPanels${fills.map((x: any, i: number) => ', ' + panel(x, i)).join('')}], ${JSON.stringify(gatesOf(c))}, M)\n`
    }
    if (id === V['#site/desk']) return contract(deskSourcesOf(c).sources, DESK)
    /*
     * THE THEME'S OWN WORDS, as the fallback under every string the app reads.
     *
     * The site's `content/app/ui/*.md` is merged over the theme's at BUILD time and the result is
     * the `ui` collection — so a key neither file has, or a key the theme gained since the last
     * compile, resolves to nothing at all. On a label that is the whole of a control, nothing is a
     * control zero pixels wide, which is how the face designer came to sit behind a button nobody
     * could see. Shipping the theme's defaults as data gives `us()` something to fall back to
     * without a single English word in a component.
     */
    if (id === V['#site/strings-default']) {
      const { readScopes } = await import('platformkit/build/strings-io.mjs')
      const scopes = readScopes(theme.stringDirs)
      const out: any = {}
      for (const [k, v] of Object.entries(scopes)) out[k] = (v as any).groups
      return `export const groups = ${JSON.stringify(out)}\n`
    }
    return null
  }
  /*
   * EVERY MODULE THAT IMPORTS THE SITE'S CODE IS A REAL FILE, in .platformkit/site/.
   *
   * Vite pre-bundles a site's packages by scanning its imports when the dev server starts, and the
   * scan stops at a virtual id by design. Answered virtually, everything behind #site/admin,
   * #site/routes and the rest — the site's own code — was unseen, so a package only the site
   * imports (an admin field's editor extensions, say) was found on the first visit to its page and
   * bundled then, mid-request: a reload at best, and at worst a dev server serving 504s for a
   * bundle it never finished. Written out, the scan follows them like any other file, and what it
   * finds is exactly what this site has switched on, because the code is the same code: a route
   * whose module is off is no more in the scan than in the bundle.
   *
   * The files are a function of the config alone, so they are written when the config is read,
   * and a change to it is already a restart. Each is still answered from here by load(), so what
   * is served never waits on the disk. Not under node_modules: the scan takes anything there for
   * a package. #site/strings-default stays virtual — it imports nothing for the scan to find.
   */
  const asFile: any = {}, byFile: any = {}
  const writeFiles = async () => {
    fs.mkdirSync(dir, { recursive: true })
    /* the folder ignores itself, so it is never committed whichever repository the site lives in */
    const ignore = path.join(dir, '..', '.gitignore')
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n')
    for (const [k, v] of Object.entries(V)) {
      if (k === '#site/strings-default') continue
      const file = path.join(dir, v.slice('\0platformkit:'.length) + '.js'), code = await generate(v)
      if (code === null) continue
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== code) fs.writeFileSync(file, code)
      asFile[k] = file; byFile[file] = v
    }
  }
  return {
    name: 'platformkit-site',
    enforce: 'pre',   /* before vite:resolve, which would answer #site from a package's imports map (the Node side) */
    async configResolved() { await writeFiles() },
    /* a change to platformkit.config.js is a restart, as a change to vite.config.js is: the config is read once.
       A content model's record (content/models/<key>.md) is read at velite's config time too — the collections
       are declared from it — so a model saved in the builder, added or removed touches velite.config.js, and
       velite, which watches its own config, starts over with the new collections; the site's #content follows */
    configureServer(server: any) {
      const cfg = siteFile(abs('.')), vcfg = siteFile(abs('.'), 'velite.config')
      const modelsDir = abs('content/models')
      const isModel = (f: string) => f.startsWith(modelsDir + path.sep) && f.endsWith('.md') && !f.slice(modelsDir.length + 1).includes(path.sep)
      server.watcher.add(cfg)
      /* a module's manifest is config too: its pages, slots and fills are composed when the server starts (openspec: modules-as-packages) */
      const manifests = allModuleDirs(abs('.')).map((d) => path.join(d, 'module.ts')).filter((f) => fs.existsSync(f))
      server.watcher.add(manifests)
      const changed = (f: string) => {
        if (f === cfg) { server.config.logger.info('platformkit.config.js changed, restarting server...', { timestamp: true }); server.restart(); return }
        if (manifests.includes(f)) { server.config.logger.info('a module manifest changed, restarting server...', { timestamp: true }); server.restart(); return }
        if (isModel(f) && fs.existsSync(vcfg)) { server.config.logger.info('a content model changed, velite starts over...', { timestamp: true }); const now = new Date(); fs.utimesSync(vcfg, now, now) }
      }
      server.watcher.on('change', changed); server.watcher.on('add', changed); server.watcher.on('unlink', changed)
    },
    async resolveId(id: any, importer: any, opts: any) {
      if (V[id]) return asFile[id] || V[id]
      /* an import of a theme component a site overrides: answered with the site's file */
      /* no importer, or the page as importer: the dev server serving a module by its url, which must stay itself */
      if (!importer || importer.endsWith('.html') || !id.endsWith('.vue') || !overrides[path.basename(id, '.vue')]) return null
      const name = path.basename(id, '.vue'), own = overrides[name]
      if (overrideFiles.has(importer.split('?')[0])) return null   /* the override wrapping the original */
      const r = await (this as any).resolve(id, importer, { ...opts, skipSelf: true })
      if (!r) return null
      const file = r.id.split('?')[0]
      return file === theme.components[name] ? own : null
    },
    load(id: any) {
      const v = byFile[id.split('?')[0]] || id
      return Object.values(V).includes(v) ? generate(v) : null
    },
  }
}

/* velite over the site's content, then the build steps of the prepare phase (build/steps/: the search index, the
   sales report, the funnels — and a site's own); in dev, a prepare step whose inputs match a changed file runs again
   once velite has rebuilt what it reads */
async function prepare(c: any, changed: any = null, dev = false) {
  const { runPhase } = await import('../build/steps.mjs')
  await runPhase('prepare', { site: c, changed, dev, log: (m: string) => console.log('  ' + m) })
}
async function refresh(c: any, changed: unknown[] | null = null, projectLocal = true) {
  const { refreshContent } = await import('../build/content-refresh.mjs')
  await refreshContent({
    site: c, changed, projectLocal,
    log: (m: string) => console.log('  ' + m),
  })
}
function velite(c: any): Plugin {
  let command = 'build'
  return {
    name: 'platformkit-velite',
    apply: () => true,
    configResolved(cfg: any) { command = cfg.command },
    async buildStart() {
      if (globalThis.__veliteStarted) return
      /* ALREADY DONE, IN ANOTHER PROCESS. `platformkit build` compiles the content and runs the
         prepare steps itself before it calls vite, so this would be the second time in one build:
         velite cleaning and rewriting what it just wrote, and the prepare steps — the search
         index's two hundred and thirteen embeddings among them — paid for twice. The flag on
         globalThis cannot see across a process boundary; this is the same fact, told across one. */
      if (process.env.PLATFORMKIT_CONTENT_DONE === '1') { globalThis.__veliteStarted = true; globalThis.__prepareReady = true; return }
      globalThis.__veliteStarted = true
      /* CONTENT_ENGINE=collections runs Content Collections over the same collection definitions
         instead (build/collections.mjs). velite otherwise, which is the default and the tested path. */
      /* WHICHEVER ENGINE COMPILES THIS SITE'S CONTENT: velite by default, Content Collections with
         CONTENT_ENGINE=collections, or the site's own module when it registers content.engine
         (build/collections.mjs holds the seam and both of the kit's engines). */
      const { engineFor } = await import('../build/collections.mjs')
      const eng = await engineFor(c.root)
      if (eng.name !== 'velite') {
        await eng.build({ root: c.root, log: (m: string) => console.log('  ' + m) })
        await prepare(c, null, command === 'serve')
        globalThis.__prepareReady = true
        return
      }
      const { build } = await import('velite')
      /* CLEAN ON A BUILD, NEVER IN DEV. velite's clean wipes BOTH .velite and its assets output —
         which is public/static, the directory the dev server is serving the covers out of. Vite keeps
         a set of the public files it knows about and maintains it from the watcher; a directory
         removed and rewritten underneath it loses most of that set, and from then on ten of eleven
         covers answer with the SPA shell instead of a picture. The cart's thumbnails were the place
         it showed. Nothing needs cleaning in dev anyway: every file is rewritten in place, and a
         stale one costs a few kilobytes on a disk nobody ships. */
      await build({ watch: command === 'serve', clean: command !== 'serve' })
      await prepare(c, null, command === 'serve')
      globalThis.__prepareReady = true   /* the watcher below waits for this first run; velite's clean and first write fire it otherwise */
    },
    /* velite's watcher rebuilds on a content change — and on a change to velite.config.js it starts
       over with a clean .velite, which drops the post-steps' files; when its index is written again
       and the search index is gone, the post-steps run again */
    configureServer(server: any) {
      /* THE COVERS, READ FROM THE DISK IN DEV. A build run beside the dev server (`platformkit build`) cleans
         public/static and writes it again; vite's own set of public files loses them on the way, and every cover
         then answers 404 until the server restarts. A file that is in public/static is served from there, as it is now. */
      const STATIC = path.join(c.root, 'public', 'static')
      const TYPES: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.pdf': 'application/pdf' }
      server.middlewares.use((req: any, res: any, next: any) => {
        const url = (req.url || '').split('?')[0]
        if (!url.startsWith('/static/') || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
        let file: string
        try { file = path.join(STATIC, decodeURIComponent(url.slice('/static/'.length))) } catch { return next() }
        if (!file.startsWith(STATIC + path.sep)) return next()
        let st: any
        try { st = fs.statSync(file) } catch { return next() }
        if (!st.isFile()) return next()
        res.statusCode = 200
        res.setHeader('content-type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream')
        res.setHeader('content-length', String(st.size))
        res.setHeader('cache-control', 'no-cache')
        if (req.method === 'HEAD') return res.end()
        fs.createReadStream(file).pipe(res)
      })
      server.middlewares.use(async (req: any, res: any, next: any) => {
        if ((req.url || '').split('?')[0] !== '/__platformkit/site-meta') return next()
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        try {
          const readCollection = (name: string, fallback: any) => {
            try { return JSON.parse(fs.readFileSync(path.join(c.root, '.velite', name + '.json'), 'utf8')) }
            catch (error: any) { if (error.code === 'ENOENT') return fallback; throw error }
          }
          const rawSite = readCollection('site', {})
          const site = Array.isArray(rawSite) ? rawSite[0] : rawSite
          const head = resolveSiteHomeHead({
            site: site || {},
            pages: readCollection('pages', []),
            ui: readCollection('ui', []),
            modules: c.modules,
          })
          const projectName = typeof c.dev?.projectName === 'string' ? c.dev.projectName.trim() : ''
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify({ ...head, projectName }))
        } catch (error: any) {
          server.config.logger.error(`site directory metadata: ${error.message}`, { timestamp: true })
          res.statusCode = 503
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify({ error: 'metadata-unavailable' }))
        }
      })
      /* THE DROP-IN SCRIPTS, from dist/ when they have been built, each at the address the product
         it answers uses — so a snippet copied out of somebody else's docs works against the dev
         server with one line changed, which is the whole point of answering a shape people have.
           /analytics.js, /static/array.js   the analytics script (build/analytics-sdk.mjs)
           /packs/js/sdk.js                  the support widget, at Chatwoot's (modules/support/build/support-sdk.mjs)
           /packs/js/comments.js             the comment thread, at Disqus's (build/comments-sdk.mjs) */
      const PACKS: any = {
        '/analytics.js': 'dist/analytics.js',
        '/static/array.js': 'dist/analytics.js',
        '/packs/js/sdk.js': 'dist/packs/js/sdk.js',
        '/packs/js/comments.js': 'dist/packs/js/comments.js',
      }
      server.middlewares.use((req: any, res: any, next: any) => {
        const u = (req.url || '').split('?')[0]
        if (!PACKS[u]) return next()
        /* the end-to-end run builds its own (PLATFORMKIT_DIST), against its own stack, and serves those */
        const f = path.resolve(c.root, process.env.PLATFORMKIT_DIST ? PACKS[u].replace(/^dist\//, process.env.PLATFORMKIT_DIST.replace(/\/$/, '') + '/') : PACKS[u])
        if (!fs.existsSync(f)) return next()
        /* an embed is read from another origin by design: that is what an embed is */
        res.setHeader('access-control-allow-origin', '*')
        res.setHeader('content-type', 'application/javascript; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(fs.readFileSync(f))
      })
      /* a content model's JSON, at the address the build writes it to (dist/data/models/<key>.json) */
      if (c.modules.models !== false) server.middlewares.use(async (req: any, res: any, next: any) => {
        const m = /^\/data\/models\/([a-z0-9-]+)\.json$/.exec((req.url || '').split('?')[0])
        if (!m) return next()
        const { publishedModels } = await import('../build/model-io.mjs'); const { jsonFor } = await import('../build/models.mjs')
        const out = jsonFor(c.root, (await publishedModels(c.root)).find((x: any) => x.key === m[1]))
        if (!out) return next()
        res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out, null, 2) + '\n')
      })
      const index = path.resolve(c.root, '.velite/index.js'), search = path.resolve(c.root, '.velite/search.json')
      const content = path.resolve(c.root, 'content') + path.sep
      /* content changes refresh every matching compile and local projection step; once velite has written its index
         again (it rewrites .velite/index.js at the end of a rebuild of a collection's file), or, for a file no
         collection reads (a funnel, a form), a moment after the last change */
      let pending = new Set(), timer: any = null
      const flush = async () => {
        clearTimeout(timer); timer = null
        if (!globalThis.__prepareReady || !pending.size) return
        const list = [...pending]; pending = new Set()
        try { await refresh(c, list) } catch (e: any) { server.config.logger.error(String(e && e.message || e), { timestamp: true }) }
      }
      const changed = (f: string) => { if (!f.startsWith(content)) return; pending.add(path.relative(c.root, f)); clearTimeout(timer); timer = setTimeout(flush, 2500) }
      const settled = async (f: string) => {
        if (f !== index || !globalThis.__prepareReady) return
        if (!fs.existsSync(search)) {
          const list = [...pending]
          pending = new Set<string>()
          clearTimeout(timer)
          try { await refresh(c, list.length ? list : null, false) } catch (e: any) { server.config.logger.error(String(e && e.message || e), { timestamp: true }) }
          return
        }
        await flush()
      }
      for (const ev of ['change', 'add', 'unlink']) server.watcher.on(ev, changed)
      server.watcher.on('change', settled); server.watcher.on('add', settled)
    },
  }
}

/* uploads through the admin live in content/uploads and are referenced as /uploads/<file>: dev serves them, a build copies them */
/*
 * THE SITE'S TYPEFACES, INTO THE HEAD.
 *
 * The three tokens every `font-family` in the theme reads used to get their values from a
 * stylesheet, and the Google Fonts link was written by hand into each site's index.html. Two places
 * that had to agree, and when they did not the page named a family it never loaded and fell back to
 * Georgia looking almost right.
 *
 * Both come from `content/site.md` now. The link goes in before the site's own stylesheets so the
 * face is on its way while the CSS parses, and the token block goes in the head rather than a
 * stylesheet so it is set before anything paints — a face that arrives after first paint is a
 * reflow the reader watches happen.
 *
 * A family the kit does not serve stops the build naming it. Quietly falling back would leave
 * somebody staring at a page that did not change.
 */
/*
 * A SITE ENGINE'S FILES, FROM THE SITE'S OWN ORIGIN (tts.engines.<key>.files; modules/tts/lib/engines.ts). An engine
 * whose library loads files by address at run time (a runtime's .mjs and .wasm, say) lists them, each a file in an
 * installed package; they are served flat at /_tts/<key>/<file name> — by the dev server, and copied there in the build —
 * and the engine is told that folder. No public CDN is asked for what the site can serve itself.
 */
export const ENGINE_FILES = '/_tts/'
/* the voice picker's country flags (theme VoicePicker.vue): one small module per country, each fetched only when a voice
   that names that country is shown (country-flag-icons, MIT) */
/* dependencies the theme imports only lazily: vite's optimizer would discover them on first use */
const LATE_DEPS = ['rrweb', 'rrweb-player']
const FLAGS_DIR = path.join(path.dirname(createRequire(import.meta.url).resolve('country-flag-icons/package.json')), 'string', '3x2')
function engineFiles(c: any): Plugin {
  let outDir = 'dist'
  /* a package's file, found up the node_modules folders from the site (a package's exports map may not list it) */
  const fileOf = (spec: string) => {
    for (let d = path.resolve(c.root); ; d = path.dirname(d)) {
      const at = path.join(d, 'node_modules', spec)
      if (fs.existsSync(at)) return at
      if (path.dirname(d) === d) return null
    }
  }
  const table = () => {
    const out = new Map<string, string>()
    if (!c.modules || c.modules.tts === false) return out
    for (const [key, m] of Object.entries(ttsEngineModulesOf(c))) for (const spec of (m as any).files) {
      const at = fileOf(spec)
      if (!at) throw new Error(`tts.engines.${key}.files: ${spec} is not installed`)
      out.set(ENGINE_FILES + key + '/' + path.basename(spec), at)
    }
    return out
  }
  const TYPES: Record<string, string> = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.onnx': 'application/octet-stream', '.bin': 'application/octet-stream' }
  return {
    name: 'platformkit-tts-engine-files',
    configResolved(config: any) { outDir = path.resolve(config.root, config.build.outDir) },
    configureServer(server: any) {
      const files = table()
      server.middlewares.use((req: any, res: any, next: any) => {
        const at = req.url && files.get(req.url.split('?')[0])
        if (!at) return next()
        res.setHeader('content-type', TYPES[path.extname(at)] || 'application/octet-stream')
        res.setHeader('cache-control', 'public, max-age=3600')
        fs.createReadStream(at).pipe(res)
      })
    },
    writeBundle() {
      for (const [url, at] of table()) { const to = path.join(outDir, url); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(at, to) }
    },
  }
}

function fonts(root: string|undefined): Plugin {
  let head = ''
  /* the faces served from the site's own origin, preloaded, so the type never swaps on load (build/font-host.mjs) */
  let host: any = null, families: string[] = [], outDir = 'dist'
  return {
    name: 'platformkit-fonts',
    enforce: 'pre',
    configResolved(config: any) { outDir = path.resolve(config.root, config.build.outDir) },
    configureServer(server: any) {
      server.middlewares.use(async (req: any, res: any, next: any) => {
        if (!host || !req.url || !req.url.startsWith('/_fonts/')) return next()
        const at = host.file(req.url.slice('/_fonts/'.length).split('?')[0])
        if (!at || !fs.existsSync(at)) return next()
        res.setHeader('content-type', 'font/woff2'); res.setHeader('cache-control', 'public, max-age=31536000, immutable')
        fs.createReadStream(at).pipe(res)
      })
    },
    writeBundle() { if (host) host.copyTo(outDir) },
    async buildStart() {
      const { fontHost } = await import('../build/font-host.mjs')
      const { resolveFonts } = await import('../build/typefaces.mjs')
      host = fontHost(path.join(root || process.cwd(), 'node_modules', '.cache', 'platformkit-fonts'))
      const { linkFor, tokensFor, faultsIn } = await import('../build/typefaces.mjs')
      const { readSiteFonts } = await import('../build/site-fonts.mjs')
      const chosen = readSiteFonts(root)
      const faults = faultsIn(chosen)
      if (faults.length) (this as any).error('content/site.md names a typeface the kit does not serve:\n  ' + faults.join('\n  '))
      head = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${linkFor(chosen)}"><style>${tokensFor(chosen)}</style>`
      const r = resolveFonts(chosen)
      families = [r.heading.name, r.body.name, r.mono.name]
    },
    transformIndexHtml: {
      order: 'pre',
      handler: async (html: any) => {
        const withHead = head ? html.replace('</head>', head + '</head>') : html
        return host ? host.transform(withHead, families) : withHead
      },
    },
  }
}

/*
 * HEATMAPS ON THE DEV SERVER (openspec: heatmap-build-mode-scope). A built site's pages carry a version (prerender.mts)
 * that every click is labelled with, so the admin can draw the clicks on the page they were made on. The dev server
 * builds nothing ahead, so it does it one page at a time (build/heatmap-snapshots.mts, devHeatmaps): saving any file
 * marks every page out of date, and /page-versions.json?path=<page> renders that page when it is next asked for,
 * answers its version and keeps its copy in the local stack's bucket. On for a site that reports events, as in a build.
 * A remote stack is never written to from a dev server.
 */
function heatmapsDev(c: any): Plugin {
  return {
    name: 'platformkit-heatmaps-dev', apply: 'serve' as const,
    async configureServer(server: any) {
      if (!((c.analytics && c.analytics.sources) || []).length) return
      const { devHeatmaps, VERSIONS_FILE } = await import('../build/heatmap-snapshots.mjs')
      const { supabaseUrl, serviceKey, isLocalSupabaseUrl } = await import('../build/supabase-env.mjs')
      const url = supabaseUrl()
      const local = !!url && isLocalSupabaseUrl(url)
      const hm = devHeatmaps({ server, url: local ? url : '', key: local ? serviceKey() : '', log: (m: string) => server.config.logger.warn('[heatmaps] ' + m) })
      for (const e of ['change', 'add', 'unlink']) server.watcher.on(e, () => hm.stale())
      server.middlewares.use(async (req: any, res: any, next: any) => {
        if (!req.url || !req.url.startsWith('/' + VERSIONS_FILE)) return next()
        const page = new URL(req.url, 'http://x').searchParams.get('path') || ''
        const hit = page.startsWith('/') ? await hm.versionFor(page, 'http://' + (req.headers.host || 'localhost')) : null
        res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify(hit ? { [page.replace(/\/+$/, '') || '/']: hit } : {}))
      })
    },
  }
}

/*
 * READ-ALOUD'S ALLOW-LIST ON THE DEV SERVER (openspec: article-tts). The speech function records only the parts the
 * content build listed (build/tts-allowed.mts); the content build writes the list each time it runs, and this sends it
 * to the local stack's bucket then, so an edited article can be read aloud as soon as it is saved. A remote stack is
 * never written to from a dev server. On for a site with a cloud read-aloud service.
 */
function ttsAllowedDev(c: any): Plugin {
  return {
    name: 'platformkit-tts-allowed-dev', apply: 'serve' as const,
    async configureServer(server: any) {
      const { cloudServers } = await import('../modules/tts/build/index.mjs')
      if (!Object.keys(cloudServers(c.tts)).length) return
      const { uploadAllowLists, ALLOWED_FILE } = await import('../build/tts-allowed.mjs')
      const { supabaseUrl, serviceKey, isLocalSupabaseUrl } = await import('../build/supabase-env.mjs')
      const url = supabaseUrl()
      if (!url || !isLocalSupabaseUrl(url)) return
      const file = path.resolve(c.root, ALLOWED_FILE)
      const log = (m: string) => server.config.logger.info('[read-aloud] ' + m.replace(/^› /, ''))
      let timer: any = null
      const send = () => { clearTimeout(timer); timer = setTimeout(() => { void uploadAllowLists({ url, key: serviceKey(), root: c.root, log }).catch(() => {}) }, 300) }
      server.watcher.add(file)
      for (const e of ['change', 'add']) server.watcher.on(e, (f: string) => { if (path.resolve(f) === file) send() })
      send()
    },
  }
}

/*
 * A SITE ENGINE'S MODEL FILES ON THE DEV SERVER (openspec: article-tts). The deploy copies each engine's model files
 * and the voice clips into the site's models bucket (modules/tts/build/engine-models.mts); the dev server does the
 * same to the local stack once it is up, in the background, so the browser's fallback can be tried locally. A remote stack is never
 * written to from a dev server; a file already there is left alone.
 */
function ttsEngineModelsDev(c: any): Plugin {
  return {
    name: 'platformkit-tts-engine-models-dev', apply: 'serve' as const,
    async configureServer(server: any) {
      if (c.modules.tts === false) return
      const { mirrorEngineModels, enginesWithModels, mirrorVoiceClips, clipsOf } = await import('../modules/tts/build/index.mjs')
      const engines = enginesWithModels(c)
      const root = c.root || server.config.root || process.cwd()
      if (!Object.keys(engines).length && !clipsOf(root, c).length) return
      const { supabaseUrl, serviceKey, isLocalSupabaseUrl } = await import('../build/supabase-env.mjs')
      const url = supabaseUrl()
      if (!url || !isLocalSupabaseUrl(url)) return
      const log = (m: string) => server.config.logger.info('[read-aloud] ' + m.replace(/^› read-aloud: /, ''))
      /* the clips read when it runs: the content build has written its list by then */
      setTimeout(() => {
        void (async () => {
          await mirrorEngineModels({ url, key: serviceKey(), engines, log })
          await mirrorVoiceClips({ url, key: serviceKey(), clips: clipsOf(root, c), log })
        })().catch(() => {})
      }, 5000)
    },
  }
}

/*
 * THE APP'S STYLESHEETS IN THE PAGE, before anything paints.
 *
 * The theme's entry (main.ts) loads the content first and then the app with a dynamic import, so Vite links only the
 * entry's own CSS in index.html and leaves the app's (its whole look) to be fetched by script once the app is asked
 * for. A prerendered page then painted its markup bare, with no styles, until the JavaScript arrived: on a slow
 * connection a visitor saw the raw page first. So the build links, in the page head, the CSS of every chunk the
 * entry starts at load: its own, and that of each chunk it imports, statically or with a dynamic import, and theirs
 * in turn. A route's own chunk is not reached this way (the router loads it later), so its CSS still arrives with it.
 * Vite's loader finds a stylesheet already linked and does not fetch it twice.
 */
function appStylesheets(): Plugin {
  let base = '/'
  return {
    name: 'platformkit-app-stylesheets', apply: 'build' as const,
    configResolved(cfg: any) { base = cfg.base || '/' },
    transformIndexHtml: {
      order: 'post',
      handler: (html: string, ctx: any) => {
        const bundle = ctx && ctx.bundle, entry = ctx && ctx.chunk
        if (!bundle || !entry) return html
        const css = new Set<string>(), seen = new Set<string>()
        const walk = (name: string, viaDynamic: boolean) => {
          if (seen.has(name)) return
          seen.add(name)
          const c: any = bundle[name]
          if (!c || c.type !== 'chunk') return
          for (const f of (c.viteMetadata && c.viteMetadata.importedCss) || []) css.add(f)
          for (const i of c.imports || []) walk(i, viaDynamic)
          /* only the entry's own dynamic imports: the app, loaded at start. A dynamic import inside the app is a
             route or a lazy part, loaded when it is needed */
          if (!viaDynamic) for (const i of c.dynamicImports || []) walk(i, true)
        }
        walk(entry.fileName, false)
        const linked = new Set([...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => m[1].replace(/^\//, '')))
        const tags = [...css].filter((f) => !linked.has(f)).map((f) => `<link rel="stylesheet" crossorigin href="${base}${f}">`)
        return tags.length ? html.replace('</head>', tags.join('') + '</head>') : html
      },
    },
  }
}

/*
 * THE BUILD'S ID (openspec: maintenance-mode). One per build, shared by every vite build of it and by the deploy that
 * started it (PLATFORMKIT_BUILD_ID, which the deploy sets and the maintenance file names): in the bundle as
 * __PK_BUILD__, and in dist/build.json, which a page open since an earlier build fetches to learn it is out of date
 * (src/lib/build-check.ts). The server answers it without the cache (build/nginx.mts: every file with an extension).
 */
export const BUILD_ID = (process.env.PLATFORMKIT_BUILD_ID ||= `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`)
const readVersion = (file: string) => { try { return String(JSON.parse(fs.readFileSync(file, 'utf8'))?.version || '') } catch { return '' } }
const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const KIT_VERSION = readVersion(path.join(KIT_ROOT, 'package.json'))
const SITE_VERSION = readVersion(path.resolve(process.cwd(), 'package.json'))
const COMMIT_SHA = ['PLATFORMKIT_COMMIT', 'RENDER_GIT_COMMIT', 'GITHUB_SHA', 'VERCEL_GIT_COMMIT_SHA', 'SOURCE_COMMIT', 'CF_PAGES_COMMIT_SHA'].map((k) => process.env[k] || '').find(Boolean) || ''
function buildId(): Plugin {
  let outDir = '', ssr = false
  return {
    name: 'platformkit-build-id',
    config: () => ({ define: {
      __PK_BUILD__: JSON.stringify(BUILD_ID),
      __PK_KIT_VERSION__: JSON.stringify(KIT_VERSION),
      __PK_SITE_VERSION__: JSON.stringify(SITE_VERSION),
      __PK_COMMIT_SHA__: JSON.stringify(COMMIT_SHA),
    } }),
    configResolved(r: any) { outDir = path.resolve(r.root, r.build.outDir); ssr = !!r.build.ssr },
    async closeBundle() {
      if (ssr || !outDir) return
      const { promises: fs } = await import('node:fs')
      await fs.mkdir(outDir, { recursive: true })
      await fs.writeFile(path.join(outDir, 'build.json'), JSON.stringify({ build: BUILD_ID }) + '\n')
    },
  }
}

function uploads(): Plugin {
  return {
    name: 'platformkit-uploads', apply: 'build' as const,
    async closeBundle() {
      const { promises: fs } = await import('node:fs')
      try { await fs.cp(path.resolve('content/uploads'), path.resolve('dist/uploads'), { recursive: true }) } catch (e: any) { if (e.code !== 'ENOENT') throw e }
    },
  }
}

/*
 * `content: false` LEAVES THE CONTENT PIPELINE OUT, for a build that is not the site's.
 *
 * The snippet builds (the support widget, the form embed) are steps of the SITE phase: they run
 * after the prepare phase has already put velite's output and everything derived from it in place,
 * and each is its own node process, so the guard inside the velite plugin — a flag on globalThis —
 * cannot see that the work is done. Left to itself each one rebuilt the whole pipeline: velite, the
 * tokens, the sales report, the funnels, the bots, and the search index with its two hundred and
 * thirteen embeddings. Three times per build, for a bundle that only ever READS what the first run
 * wrote.
 */
export async function platformkit(opts: any = {}): Promise<Plugin[]> {
  const c = opts.config || await loadSite(opts.root)   /* a config given (a test) or the site's file */
/*
 * THE MODULES THE BROWSER IS ALLOWED TO ASK ABOUT — the kit's AND any the site registers.
 *
 * `loadSite` resolves the kit's alone, on purpose: it is assembled into the functions' pipe, and an
 * Edge Function importing a site's manifest file — a path that does not exist inside the function —
 * would throw for no reason at all. The plugin has no such problem. It runs in Node at build time,
 * in the site's own tree, so it is where the full set is resolved and handed to the browser.
 *
 * Without this, a site's own module would be a module the build knew about and `moduleOn` refused.
 */
  let keys = c.moduleKeys || []
  try {
    const { moduleSet } = await import('../build/steps.mjs')
    keys = [...(await moduleSet(c)).keys()]
  } catch (e: any) {
    /* a broken registration is refused where the person who wrote it is looking — the build — and
       not here, where the message would arrive as a mysterious missing module in the browser */
    throw new Error('the site\'s own module manifests could not be resolved: ' + (e && e.message ? e.message : e))
  }
  const theme = await loadTheme(c)
  const moduleMap = await (await import('../build/steps.mjs')).moduleSet(c)
  const pages = await pageTable(c, moduleMap)
  const withContent = opts.content !== false
  return [
    /*
     * THE KIT'S TYPESCRIPT BY THE NAME A SITE HAS (openspec: typescript-throughout). Every import of a kit module names
     * the .js (.mjs) a site's node_modules holds; in the workspace the file is the .ts (.mts) source, and Vite maps the
     * one to the other only for an importer that is TypeScript itself. This does it for every importer — a component,
     * the theme's JavaScript, a site's own — as build/workspace-ts.mjs does for Node.
     */
    {
      name: 'platformkit-typescript-names',
      enforce: 'pre',
      async resolveId(source: any, importer: any, options: any) {
        if (!/\.m?js(\?.*)?$/.test(source) || source.startsWith('\0')) return null
        const found = await (this as any).resolve(source, importer, { ...options, skipSelf: true })
        if (found && !found.external && fs.existsSync(found.id.split('?')[0])) return found
        const [bare, query = ''] = source.split(/(?=\?)/)
        const ts = await (this as any).resolve(bare.replace(/\.(m?)js$/, '.$1ts') + query, importer, { ...options, skipSelf: true })
        return ts && fs.existsSync(ts.id.split('?')[0]) ? ts : found
      },
    },
    {
      name: 'platformkit',
      config: (_cfg: any, env: any) => ({
        /* pusher-js is the email editor's optional peer for its cloud tier, reached by a dynamic import the store never takes */
        build: {
          target: 'esnext',
          /* the voice's runtime is a 26 MB wasm and is meant to be: the advice to code-split it is
             five lines of every build log, about a chunk that is already a dynamic import. What a
             bundle's size is gets reported once, by the build, as its own line */
          chunkSizeWarningLimit: 100 * 1024,
          /* which files each module ends up in: a built page links the styles of every component it draws, so it is never
             shown before they are in (build/prerender-app.mts, stylesOf). The app's build only: a library build after it
             (the form embed, the support widget) writes into the same dist and would replace the map with its own */
          ...(_cfg.build && _cfg.build.lib ? {} : { ssrManifest: true }),
          rollupOptions: {
            external: ['pusher-js'],
            /* zod's own source carries a @__PURE__ comment rollup cannot read where it sits, and says
               so — eight paragraphs of it, every build, about a file nobody here can edit. Its code is
               dropped and every other warning is passed on, because a warning we can act on is the
               only reason to read a build log at all. */
            onwarn(w: any, warn: any) { if (w.code !== 'INVALID_ANNOTATION') warn(w) },
          },
        },
        esbuild: { target: 'esnext' },
        /*
         * TWO LIBRARIES THAT FIND THEIR OWN FILES AT RUN TIME, and must not be pre-bundled.
         *
         * onnxruntime-web resolves its runtime files itself. The Matrix crypto library resolves its
         * `.wasm` against its own `import.meta.url`: pre-bundled, that is a path under
         * `node_modules/.vite/deps`, which the dev server answers with HTML — and
         * `instantiateStreaming` refuses it as the wrong MIME type with nothing else to show that
         * anything went wrong. Served as it is, the same address is the real file and arrives as
         * `application/wasm`. A deep import of the file instead is refused: the package's exports
         * map has only one entry.
         */
        /* the packages only a lazy import reaches (the bug report's recorder, the replay's player) are bundled at start:
           found mid-session, vite bundles its dependencies again and every open page's modules answer 504 until a reload */
        optimizeDeps: { include: LATE_DEPS.map((d) => { try { createRequire(path.join(c.root, 'package.json')).resolve(d); return d } catch { return 'platformkit > ' + d } }), esbuildOptions: { target: 'esnext' }, exclude: ['onnxruntime-web', '@matrix-org/matrix-sdk-crypto-wasm', '@myriaddreamin/typst-ts-web-compiler'] },
        /* the in-browser voice runs in a module worker whose runtime is a dynamic import */
        worker: { format: 'es' },
        /* IN_BROWSER_TTS, LOCKDOWN_MODE and CONTENT_STORE are the client flags read by name */
        envPrefix: ['VITE_', 'IN_BROWSER_TTS', 'LOCKDOWN_MODE', 'CONTENT_STORE'],
        /* the version of the content the build was made from (build/content-export.mts): a browser fetches the live rows
           only when the site's content is at another (src/lib/content-live.ts); none in a build without one */
        define: { __PK_CONTENT_VERSION__: JSON.stringify(builtContent(c.root).version || ''), __PK_CONTENT_COLLECTIONS__: JSON.stringify(builtContent(c.root).collections || {}) },
        /* the print compiler's Deno specifier (modules/print/build/typeset/wasm-compiler.js), which the browser's half shares: here it is the
           package itself, pinned to the same version */
        resolve: { alias: { '#content': path.resolve(c.root, '.velite'), '#site/content': path.resolve(c.root, 'content'), '@': theme.src, 'npm:@myriaddreamin/typst-ts-web-compiler@0.7.0': '@myriaddreamin/typst-ts-web-compiler', '#flags': FLAGS_DIR } },
        /* Tailwind over the theme's sources and the site's, utilities only (the kit's tailwind.config.js); a site needs no postcss config */
        css: { postcss: { plugins: [tailwindcss(tailwindConfig(c, theme)), autoprefixer()] } },
        server: { host: '0.0.0.0', proxy: networkProxy(c, env && env.mode) },   /* the port is the CLI's (dev.mjs holds one strictly) */
        preview: { host: '0.0.0.0' },
      }),
    },
    fonts(c.root),
    engineFiles(c),
    buildId(),
    site(c, theme, keys, pages, moduleMap),
    ...(withContent ? [velite(c)] : []),
    /* every collection a file of data the query layer fetches, and the build fails a page whose code imports one (vite/entry-split.mts) */
    entrySplit(c.root),
    contentCheck(c.root),
    devPayloads(),
    ...stringsSplit(c.root, theme.stringDirs),
    adminServer(),
    uploads(),
    /* dev applies the rules the build writes to dist/_redirects (vite/served-rules.mts): a proxy, a path, a redirect, a missing file as 404 */
    servedRulesDev({
      root: c.root,
      publicDir: path.join(c.root, 'public'),
      load: async () => (await import('../build/nginx.mjs')).siteServedRules(c.root, { ...loadEnv('development', c.root, ''), ...process.env }),
      backend: () => String(process.env.VITE_SUPABASE_URL || loadEnv('development', c.root, '').VITE_SUPABASE_URL || ''),
    }),
    appStylesheets(),
    heatmapsDev(c),
    ttsAllowedDev(c),
    ttsEngineModelsDev(c),
    wasm(),
    /* the .schema and .expr blocks are white-space:pre; the player (Video.js) is custom elements, named
       one by one as its docs ask, since a prefix rule would hide a misspelled Vue component */
    /* every link a template draws in its slash form, the same in the browser's build and the server render (vite/page-links.mts) */
    vue({ template: { compilerOptions: { whitespace: 'preserve', isCustomElement: (tag) => VIDEOJS_TAGS.has(tag), nodeTransforms: [templateTransform] } } }),
    pageLinksImport(),
  ]
}
/* the Video.js elements the theme's player (components/media/MediaPlayer.vue) writes in its template */
const VIDEOJS_TAGS = new Set(['video-player', 'video-skin', 'audio-player', 'audio-skin', 'youtube-video', 'vimeo-video'])
/* the #site/app module's `shell` (app.shell): loaded when the page draws it, never while the module is read, because a shell renders
   the sheet, which reads the module */
export const shellSource = (spec: string | null) => spec ? `import { defineAsyncComponent } from 'vue'\nexport const shell = defineAsyncComponent(() => import(${JSON.stringify(spec)}))\n` : 'export const shell = null\n'

export default platformkit
