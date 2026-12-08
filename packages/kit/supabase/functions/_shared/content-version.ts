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

export async function contentVersion(rows: unknown[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows ?? [])))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20)
}
