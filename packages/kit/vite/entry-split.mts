/*
 * EACH PAGE CARRIES ONLY ITS OWN DATA (openspec: page-delivery). A collection whose records are large — a book's whole
 * text, a companion's chapter summaries and quizzes — reaches the app as a light index: every record, without the
 * fields only its own page reads. Each record whole is its own chunk, fetched by the page that shows it
 * (src/lib/full-entries.ts) and, on a page the build renders, written into the page with the rest of its data, so the
 * browser takes the page over without fetching it.
 *
 *   #content/<collection>.json, as .velite/index.js imports it → the light index (each record marked __light)
 *   #content/full                                              → { [collection]: { [key]: () => import(record) } }
 *   virtual:pk-content/loaders                                 → { [collection]: () => import(collection) }, each the
 *                                                                same module the app imports, for the live layer
 *   virtual:pk-content/models                                  → { models, models_<key>… }: the content models' entries
 *
 * Nothing takes `#content` whole (import * as): the index re-exports every collection, and a module that holds the
 * namespace keeps every one of them in its chunk, which for a module the app starts with is the chunk every page loads.
 * Each collection is imported by name, and the bundler leaves out what no page reads.
 *
 * Node (the build's scripts, the tests) reads .velite through build/content-node.mjs and is sent every record whole.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

type Rec = Record<string, any>
/* which collections are split, the field that names a record, and what stays in the index */
export const SPLIT: Record<string, { key: string; light: (r: Rec) => Rec }> = {
  /* a book's text and introduction are its reader's; the index keeps the length, which the store's page estimate reads */
  books: {
    key: 'slug',
    light: ({ raw, introduction, ...rest }) => ({ ...rest, rawChars: String(raw || '').length, __light: true }),
  },
  /* a chapter's summary and quiz are its page's; the index keeps what lists and progress read: the title, the essence
     lines, whether it has a quiz */
  companions: {
    key: 'book',
    light: (c) => ({
      ...c, __light: true,
      chapters: (c.chapters || []).map((ch: Rec) => ({ title: ch.title, essence: ch.essence, hasQuiz: !!((ch.quiz && ch.quiz.length) || ch.hasQuiz) })),
    }),
  },
}

const LIGHT = '\0pk-light/', FULL = '\0pk-full/', INDEX = '\0pk-full-index'
const FULL_PUBLIC = 'virtual:pk-full/'
const LOADERS = 'virtual:pk-content/loaders', MODELS = 'virtual:pk-content/models'
/* the collections velite wrote, as its index names them: { name, file } */
export const collectionsOf = (indexJs: string) => [...indexJs.matchAll(/export \{ default as ([\w$]+) \} from '\.\/([\w-]+)\.json'/g)].map((m) => ({ name: m[1], file: m[2] }))

export function entrySplit(root: string): Plugin {
  const velite = path.resolve(root, '.velite')
  const fileOf = (col: string) => path.join(velite, col + '.json')
  const indexJs = () => { try { return fs.readFileSync(path.join(velite, 'index.js'), 'utf8') } catch { return '' } }
  const read = (col: string): Rec[] => { try { const d = JSON.parse(fs.readFileSync(fileOf(col), 'utf8')); return Array.isArray(d) ? d : [] } catch { return [] } }
  return {
    name: 'platformkit-entry-split',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source.startsWith(FULL_PUBLIC)) return FULL + source.slice(FULL_PUBLIC.length)
      if (source === LOADERS || source === MODELS) return '\0' + source
      /* #content is an alias of the site's .velite, resolved before this plugin sees it: a path inside .velite is
         matched as the alias left it, as is the index's own relative import */
      const dir = importer ? path.dirname(importer.split('?')[0]) : ''
      const abs = source.startsWith('#content/') ? path.join(velite, source.slice('#content/'.length))
        : source.startsWith('./') && dir ? path.resolve(dir, source) : source
      if (abs === path.join(velite, 'full')) return INDEX
      const m = path.dirname(abs) === velite && /^([\w-]+)\.json$/.exec(path.basename(abs))
      if (m && SPLIT[m[1]]) return LIGHT + m[1]
      return null
    },
    load(id) {
      if (id === '\0' + LOADERS || id === '\0' + MODELS) {
        this.addWatchFile(path.join(velite, 'index.js'))
        const all = collectionsOf(indexJs())
        if (id === '\0' + LOADERS) return `export default {${all.map((c) => `${JSON.stringify(c.name)}: () => import(${JSON.stringify('#content/' + c.file + '.json')}).then((m) => m.default)`).join(', ')}}`
        const models = all.filter((c) => c.name === 'models' || c.name.startsWith('models_'))
        return models.map((c, i) => `import m${i} from ${JSON.stringify('#content/' + c.file + '.json')}`).join('\n') + `\nexport default {${models.map((c, i) => `${JSON.stringify(c.name)}: m${i}`).join(', ')}}`
      }
      if (id.startsWith(LIGHT)) {
        const col = id.slice(LIGHT.length)
        this.addWatchFile(fileOf(col))
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(read(col).map(SPLIT[col].light)))})`
      }
      if (id.startsWith(FULL)) {
        const [col, enc] = id.slice(FULL.length).split('/')
        this.addWatchFile(fileOf(col))
        const key = decodeURIComponent(enc), rec = read(col).find((r) => r && r[SPLIT[col].key] === key)
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(rec || null))})`
      }
      if (id === INDEX) {
        const cols = Object.keys(SPLIT).map((col) => {
          this.addWatchFile(fileOf(col))
          const keys = read(col).map((r) => r && r[SPLIT[col].key]).filter((k) => typeof k === 'string')
          return `${JSON.stringify(col)}: {${keys.map((k) => `${JSON.stringify(k)}: () => import(${JSON.stringify(FULL_PUBLIC + col + '/' + encodeURIComponent(k))})`).join(', ')}}`
        })
        return `export default {${cols.join(', ')}}`
      }
      return null
    },
  }
}

/*
 * NO CONTENT IN WHAT EVERY PAGE LOADS. The chunks a page loads before the app takes it over are the entry and what it
 * imports statically. A content module in them — a split collection's whole records, or any collection's file past
 * STARTUP_CONTENT_LIMIT — is loaded by every page, whatever it shows, which is how a site's whole library once rode in
 * the main chunk. The build fails naming the module and the chunk; a collection that grows past the limit is read
 * where its page reads it (virtual:pk-content/loaders), or split here.
 */
export const STARTUP_CONTENT_LIMIT = 64 * 1024
type Out = { type: string; fileName: string; isEntry?: boolean; imports?: string[]; modules?: Record<string, { renderedLength: number }> }
export function startupContent(bundle: Record<string, Out>, velite: string, limit = STARTUP_CONTENT_LIMIT) {
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
  const startup = new Set<string>(); const queue = chunks.filter((c) => c.isEntry).map((c) => c.fileName)
  while (queue.length) { const f = queue.shift()!; if (startup.has(f)) continue; startup.add(f); queue.push(...(bundle[f]?.imports || [])) }
  const found: Array<{ module: string; chunk: string; bytes: number; why: string }> = []
  for (const f of startup) for (const [id, m] of Object.entries(bundle[f].modules || {})) {
    if (!m.renderedLength) continue
    const file = id.split('?')[0].replace(/^\0/, '')
    const name = path.dirname(file) === velite ? /^([\w-]+)\.json$/.exec(path.basename(file))?.[1] : id.startsWith(LIGHT) ? file.slice(LIGHT.length - 1) : undefined
    if (!name) continue
    if (path.dirname(file) === velite && SPLIT[name]) found.push({ module: name, chunk: f, bytes: m.renderedLength, why: 'every record whole, which only its own page reads' })
    else if (m.renderedLength > limit) found.push({ module: name, chunk: f, bytes: m.renderedLength, why: `past ${Math.round(limit / 1024)} KB` })
  }
  return found
}
export function startupCheck(root: string): Plugin {
  const velite = path.join(root, '.velite')
  let ssr = false
  return {
    name: 'platformkit:startup-content',
    apply: 'build',
    /* the site's pages only: the server render, and a one-file library build (the form embed) that inlines all it reads, are not what a page loads */
    configResolved(c) { ssr = !!c.build.ssr || !!c.build.lib },
    generateBundle(_o, bundle) {
      if (ssr) return
      const found = startupContent(bundle as unknown as Record<string, Out>, velite)
      if (found.length) this.error(`content in the chunks every page loads:\n${found.map((x) => `  ${x.module} (${Math.round(x.bytes / 1024)} KB, ${x.why}) in ${x.chunk}`).join('\n')}\nRead it where its page reads it (virtual:pk-content/loaders), or add it to SPLIT (vite/entry-split.mts).`)
    },
  }
}
