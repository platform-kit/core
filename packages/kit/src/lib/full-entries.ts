/*
 * ONE RECORD WHOLE (openspec: page-delivery): a book with its text, a companion with its summaries and quizzes. Asked
 * through the record's query (lib/content-query.ts), so a page that shows it carries it in its file and the browser
 * takes the page over without fetching it.
 *
 *   fullEntry(collection, key)       → Promise<record | null>
 *   useFullEntry(collection, key)    → a ref of the record (null until it is in), awaited by the server render
 *   entryQuery(collection)           → the query itself: one record of the collection by its key field
 */
import { computed, unref, type MaybeRef } from 'vue'
import { contentQuery, askContent, contentNow, contentKey, queryNamed, readContent, type ContentQuery } from './content-query.js'
import { usePageQuery } from './page-data.js'

/* the field that names a record: a companion is named by its book; anything else by its slug, else its id */
export const KEY_FIELDS: Record<string, string> = { books: 'slug', companions: 'book' }
const keyOf = (collection: string, r: any) => r && (KEY_FIELDS[collection] ? r[KEY_FIELDS[collection]] : r.slug ?? r.id)

export function entryQuery(collection: string): ContentQuery<[string], any> {
  return (queryNamed('entry.' + collection) as ContentQuery<[string], any>) ||
    contentQuery('entry.' + collection, [collection], (c, key: string) => {
      const list = c[collection]
      return Array.isArray(list) ? list.find((r: any) => keyOf(collection, r) === key) || null : null
    })
}

export async function fullEntry(collection: string, key: string | null | undefined): Promise<any> {
  return key ? askContent(entryQuery(collection), key) : null
}

export function useFullEntry(collection: string, key: MaybeRef<string | null | undefined> | (() => string | null | undefined)) {
  const k = () => (typeof key === 'function' ? (key as () => string | null | undefined)() : unref(key)) || ''
  const eq = entryQuery(collection)
  /* no key, no record: nothing is asked */
  const q = usePageQuery({ queryKey: computed(() => contentKey(eq, [k()])), queryFn: () => askContent(eq, k()), initialData: () => (k() ? contentNow(eq, k()) : null), enabled: computed(() => !!k()) })
  return computed(() => (k() ? (q.data as any).value ?? null : null))
}

/* one record now, from the query cache (lib/content-query.ts): null while the browser does not have it yet */
export const entryOf = (collection: string, key: string | null | undefined): any => (key ? readContent(entryQuery(collection), key) ?? null : null)
/* the same, only while it is published: what a public page may show */
export const publishedEntryOf = (collection: string, key: string | null | undefined): any => { const e = entryOf(collection, key); return e && e.published !== false ? e : null }
