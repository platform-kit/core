/*
 * CONTENT IS DATA, NEVER CODE (openspec: page-delivery). A page gets its content through queries (src/lib/content-query.ts):
 * each collection velite writes is its own file of data, fetched when a query that reads it has no answer in hand, and no
 * module of the app imports one. This plugin gives the query layer the collections and the build the check.
 *
 *   virtual:pk-content/loaders   → { [collection]: () => import(collection) }: every file of .velite, each its own chunk, the
 *                                  same module the live layer changes in place (src/lib/content-live.ts)
 *   #content-manifest            → { pageRoutes, entryModels, sectionModels, formSlugs }: the names the content gives the
 *                                  app's structure (its addresses, the editor's choices), and nothing of the content itself
 *
 * A collection of one record (velite's `single`: the site's settings, the storefront's) is configuration, not content: the
 * app reads it where it needs it, as an app reads its config.
 *
 * Node (the build's scripts, the tests) reads .velite through build/content-node.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const LOADERS = 'virtual:pk-content/loaders', MANIFEST = '#content-manifest'
/* the resolved ids carry no #: in dev the id is a URL (/@id/...), and a # there would end it */
const idOf = (source: string) => '\0' + source.replace(/^#/, 'pk-')

/* the manifest's module, made from the files velite wrote (Node reads it the same way: build/content-manifest-node.mts) */
export function manifestOf(velite: string) {
  const read = (n: string) => { try { const d = JSON.parse(fs.readFileSync(path.join(velite, n + '.json'), 'utf8')); return Array.isArray(d) ? d : [] } catch { return [] } }
  const models = read('models')
  return {
    pageRoutes: read('pages').map((p: any) => p.route || '/'),
    entryModels: models.filter((m: any) => m && m.deliver && m.deliver.pages).map((m: any) => m.key),
    sectionModels: models.filter((m: any) => m && m.deliver && m.deliver.section).map((m: any) => m.key),
    formSlugs: read('forms').map((x: any) => x && x.slug).filter(Boolean),
  }
}
const manifestModule = (velite: string) => Object.entries(manifestOf(velite)).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)}`).join('\n')

export function entrySplit(root: string): Plugin {
  const velite = path.resolve(root, '.velite')
  return {
    name: 'platformkit-entry-split',
    enforce: 'pre',
    resolveId(source) {
      if (source === LOADERS || source === MANIFEST) return idOf(source)
      return null
    },
    load(id) {
      if (id === idOf(MANIFEST)) { for (const n of ['pages', 'models', 'forms']) this.addWatchFile(path.join(velite, n + '.json')); return manifestModule(velite) }
      if (id !== '\0' + LOADERS) return null
      this.addWatchFile(path.join(velite, 'index.js'))
      /* every file velite and the build's content steps wrote (the teachings index, the bots' lists…), by its name */
      const files = (() => { try { return fs.readdirSync(velite).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)) } catch { return [] } })()
      return `export default {${files.map((n) => `${JSON.stringify(n)}: () => import(${JSON.stringify('#content/' + n + '.json')}).then((m) => m.default)`).join(', ')}}`
    },
  }
}

/*
 * NO CONTENT IN A PAGE'S CODE. A list collection in a chunk of code is loaded by every page that chunk serves, whatever
 * the page shows — how a site's whole library once rode in the chunk every page loads. A collection may only be its own
 * chunk, fetched by the query layer; the build fails naming the collection, the chunk and the modules that import it.
 */
type Out = { type: string; fileName: string; imports?: string[]; modules?: Record<string, { renderedLength: number }> }
/* each list collection in code: inside a chunk of code, or its own chunk imported statically by one (fetched with that
   chunk whatever the page shows); a chunk fetched by the query layer's dynamic import is what a collection should be */
export function contentInCode(bundle: Record<string, Out>, velite: string, single: (name: string) => boolean) {
  const found: Array<{ collection: string; chunk: string }> = []
  const data = (id: string) => path.dirname(id) === velite && id.endsWith('.json')
  const content = (id: string) => { const name = path.basename(id, '.json'); return data(id) && !single(name) ? name : null }
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
  const idsOf = (c: Out) => Object.entries(c.modules || {}).filter(([, m]) => m.renderedLength).map(([id]) => id.split('?')[0].replace(/^\0/, ''))
  const dataChunk = new Map<string, string[]>()
  for (const c of chunks) { const ids = idsOf(c); if (ids.length && ids.every(data)) dataChunk.set(c.fileName, ids.map(content).filter(Boolean) as string[]) }
  for (const c of chunks) {
    if (dataChunk.has(c.fileName)) continue
    for (const id of idsOf(c)) { const n = content(id); if (n) found.push({ collection: n, chunk: c.fileName }) }
    for (const i of c.imports || []) for (const n of dataChunk.get(i) || []) found.push({ collection: n, chunk: c.fileName })
  }
  return found
}
export function contentCheck(root: string): Plugin {
  const velite = path.join(root, '.velite')
  const single = (name: string) => { try { const d = JSON.parse(fs.readFileSync(path.join(velite, name + '.json'), 'utf8')); return !!d && !Array.isArray(d) } catch { return false } }
  let off = false
  return {
    name: 'platformkit:content-is-data',
    apply: 'build',
    /* the site's pages only: the server render holds every collection, and a one-file library build (the form embed) inlines what it reads */
    configResolved(c) { off = !!c.build.ssr || !!c.build.lib },
    generateBundle(_o, bundle) {
      if (off) return
      const found = contentInCode(bundle as unknown as Record<string, Out>, velite, single)
      if (!found.length) return
      const by = (name: string) => [...this.getModuleIds()].filter((id) => id.split('?')[0] === path.join(velite, name + '.json'))
        .flatMap((id) => this.getModuleInfo(id)?.importers || []).map((i) => path.relative(root, i.split('?')[0]))
      this.error(`content collections inside code — a page reads content through a query (platformkit/lib/content-query.js):\n${found.map((f) => `  ${f.collection} in ${f.chunk}, imported by ${[...new Set(by(f.collection))].join(', ') || '?'}`).join('\n')}`)
    },
  }
}

/*
 * A PAGE'S PAYLOAD ON REQUEST, in dev (as Nuxt's _payload.json). The build writes each page's answers beside it
 * (/_data/<route>.json, build/prerender.mts); the dev server writes none, so it makes the same answer when it is asked:
 * the route rendered on the server and its query cache sent. The browser then draws every page from its payload, in dev
 * as in a build, and never from an empty list (lib/content-query.ts, loadPageData). Renders run one at a time: a render
 * holds the query client while it runs.
 */
export function devPayloads(): Plugin {
  return {
    name: 'platformkit:dev-payloads',
    apply: 'serve',
    configureServer(server: any) {
      let chain: Promise<unknown> = Promise.resolve()
      server.middlewares.use((req: any, res: any, next: any) => {
        const m = /^\/_data(\/.*)\.json$/.exec((req.url || '').split('?')[0])
        if (!m || req.method !== 'GET') return next()
        chain = chain.then(async () => {
          try {
            const mod: any = await server.ssrLoadModule('platformkit/theme/entry-server.ts')
            let body = ''
            if (m[1].startsWith('/q/')) { const v = await mod.answerOf(m[1].slice(3)); body = v === undefined ? '' : JSON.stringify(v) }
            else { const route = m[1] === '/index' ? '/' : m[1]; const out = await mod.render(route); body = out.data || '{"mutations":[],"queries":[]}' }   /* a page that asks nothing has an empty payload */
            if (!body) { res.statusCode = 404; return res.end() }
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.setHeader('cache-control', 'no-store')
            res.end(body)
          } catch (e: any) { res.statusCode = 500; res.end(String((e && e.message) || e)) }
        })
      })
    },
  }
}
