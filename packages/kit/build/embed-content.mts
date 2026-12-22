/*
 * Build-time semantic index. After Velite compiles the content, this reads the
 * collection JSON, builds one search row per document, and embeds each with
 * ternlight — the same 7 MB on-device model the browser uses at query time.
 * The 384-dim vectors are written into .velite/search.json, so the browser only
 * ever embeds the query (~5 ms) and cosine-compares against these.
 *
 * Runs inside the Vite build (see vite.config.js), on whatever node Vite uses.
 */
import fs from 'node:fs'
import path from 'node:path'
import { searchRows } from '../src/lib/search-rows.js'

const DIR = '.velite'
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
/* one text as the browser's model embeds a query, rounded: a site's own index is made with it, in a step of its own */
export async function embedder(): Promise<(text: string) => number[]> {
  const { embed } = await import('@ternlight/base')
  /* unit vectors round cleanly, and it halves the file */
  return (text) => Array.from(embed(text.slice(0, 2000)) as ArrayLike<number>, (x) => Math.round(x * 10000) / 10000)
}

export async function embedContent() {
  if (!fs.existsSync(path.join(DIR, 'articles.json'))) return
  const embed = await embedder()

  /* the rows themselves are the shared module's, so the browser makes the same ones from the live content */
  const B = read('books.json')
  const rows = searchRows({ articles: read('articles.json'), wiki: read('wiki.json'), docs: read('docs.json'), books: B, products: fs.existsSync(path.join(DIR, 'products.json')) ? read('products.json') : [] })

  for (const r of rows) r.vec = embed((r.title + '. ' + (r.sub || '') + '. ' + r.text))
  fs.writeFileSync(path.join(DIR, 'search.json'), JSON.stringify(rows))
  console.log('[embed] ' + rows.length + ' documents embedded → .velite/search.json')
}
