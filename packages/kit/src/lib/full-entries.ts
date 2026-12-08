/*
 * A RECORD WHOLE, WHERE THE BUNDLE HOLDS ITS INDEX (openspec: page-delivery). A large collection reaches the app as a
 * light index (vite/entry-split.mts): each record without the fields only its own page reads, marked __light. A page
 * that shows a record whole asks for it here; its chunk is fetched once, and on a page the build renders it is written
 * into the page with the page's other data (lib/page-data.ts).
 *
 * A record the bundle already holds whole is answered at once: in Node (the build's scripts, the tests), where nothing
 * is split, and in cloud mode once the live rows are in (lib/content-live.ts), which puts each record in whole.
 *
 *   fullEntry(collection, key)       → Promise<record | null>
 *   useFullEntry(collection, key)    → a ref of the record (null until it is in), awaited by the server render
 */
import { computed, unref, type MaybeRef } from 'vue'
import { books, companions } from '#content'
import { usePageQuery } from './page-data.js'
import { revision } from './content-live.js'

/* the field that names a record, as vite/entry-split.mts splits them */
export const SPLIT_KEYS: Record<string, string> = { books: 'slug', companions: 'book' }

const SPLIT_LISTS: Record<string, any> = { books, companions }
const inBundle = (collection: string, key: string) => {
  const list = SPLIT_LISTS[collection]
  return Array.isArray(list) ? list.find((r: any) => r && r[SPLIT_KEYS[collection] || 'slug'] === key) || null : null
}

export async function fullEntry(collection: string, key: string | null | undefined): Promise<any> {
  if (!key) return null
  const here = inBundle(collection, key)
  if (here && !here.__light) return here
  /* @ts-ignore the plugin's virtual module (vite/entry-split.mts) */
  const index: any = (await import('#content/full')).default
  const load = index[collection] && index[collection][key]
  if (!load) return here
  return (await load()).default || here
}

export function useFullEntry(collection: string, key: MaybeRef<string | null | undefined> | (() => string | null | undefined)) {
  const k = computed(() => (typeof key === 'function' ? (key as () => string | null | undefined)() : unref(key)) || '')
  const q = usePageQuery({
    /* the live layer's revision in the key: a record edited since the build is asked for again */
    queryKey: computed(() => ['entry', collection, k.value, revision.value]),
    queryFn: () => fullEntry(collection, k.value),
    enabled: computed(() => !!k.value),
  })
  return computed(() => ((q.data as any).value ?? null))
}
