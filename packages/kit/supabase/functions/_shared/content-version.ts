/*
 * THE VERSION OF WHAT A GUEST READS (openspec: page-delivery). A digest of the published rows of public.content, read
 * exactly as reader-content reads them for a guest. The build writes the version it was made from
 * (build/content-export.mts); a browser asks reader-content for the current one, and fetches the rows only when the two
 * differ (src/lib/content-live.ts). The same columns, filter and order on both sides, so equal content gives equal
 * versions. Web Crypto only: it runs in the functions (Deno) and in the build (Node).
 */
export const VERSION_COLUMNS = 'collection, slug, path, published, data, body, text'

/* the PostgREST query string for those rows, for a caller without the client (the build) */
export const VERSION_QUERY = `select=${encodeURIComponent(VERSION_COLUMNS.replace(/\s+/g, ''))}&deleted_at=is.null&published=eq.true&text=not.is.null&order=path`

/* each collection's own digest, so a browser built from other content fetches only the collections that changed */
export async function collectionVersions(rows: Array<{ collection?: unknown }>): Promise<Record<string, string>> {
  const by: Record<string, unknown[]> = {}
  for (const r of rows ?? []) (by[String(r.collection)] ||= []).push(r)
  const out: Record<string, string> = {}
  for (const k of Object.keys(by).sort()) out[k] = await contentVersion(by[k])
  return out
}

export async function contentVersion(rows: unknown[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows ?? [])))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20)
}

/* the collections whose digest differs from the build's, or null when the answer cannot say (fetch them all) */
export function changedCollections(built: Record<string, string>, now: unknown): string[] | null {
  if (!now || typeof now !== 'object' || !Object.keys(built).length) return null
  const cur = now as Record<string, string>
  return [...new Set([...Object.keys(built), ...Object.keys(cur)])].filter((k) => built[k] !== cur[k])
}
