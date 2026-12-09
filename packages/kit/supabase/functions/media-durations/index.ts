import { admin, cors, json, preflight } from '../_shared/lib.ts'
import { serve } from '../_shared/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */
import { contentIndexes } from '../_shared/content-index.ts'
import { throughDoor } from '../_shared/doors.ts'
import {
  MAX_RUNTIME_SOURCES,
  mediaSourceKey,
  mediaSourceOf,
  parseYouTubeDuration,
  resolveRuntimeDurations,
  type DurationCache,
  type DurationCacheEntry,
  type MediaProvider,
} from '../_shared/media-duration.ts'

const CACHE_BUCKET = 'media-duration-cache'
const cachePath = ({ provider, id }: { provider: MediaProvider; id: string }) => `media-durations/${provider}/${id}.json`

function publishedMediaSources(records: Awaited<ReturnType<typeof contentIndexes>>['live']['records']) {
  const sources = new Set<string>()
  for (const record of records) {
    if (!record.published) continue
    const media = record.data?.media
    const tracks = Array.isArray(media) ? media : media ? [media] : []
    for (const track of tracks) {
      const src = typeof track === 'string' ? track : typeof track === 'object' && track !== null ? (track as { src?: unknown }).src : null
      const source = mediaSourceOf(src)
      if (source) sources.add(mediaSourceKey(source))
    }
  }
  return sources
}

const cache: DurationCache = {
  async read(keys) {
    if (!keys.length) return []
    const rows: DurationCacheEntry[] = []
    for (let offset = 0; offset < keys.length; offset += 10) {
      const batch = keys.slice(offset, offset + 10)
      const values = await Promise.all(batch.map(async (key) => {
        const { data, error } = await admin.storage.from(CACHE_BUCKET).download(cachePath(key))
        if (error) {
          if (String((error as { statusCode?: unknown }).statusCode) === '404') return null
          throw new Error(`duration cache read failed: ${error.message}`)
        }
        if (!data) return null
        try {
          const entry = JSON.parse(await data.text()) as DurationCacheEntry
          if (entry.provider !== key.provider || entry.id !== key.id || !Number.isFinite(entry.durationSeconds) || entry.durationSeconds <= 0) {
            console.error('media-durations: invalid cache object', cachePath(key))
            return null
          }
          return entry
        } catch (reason) {
          console.error('media-durations: unreadable cache object', cachePath(key), reason)
          return null
        }
      }))
      rows.push(...values.filter((row): row is DurationCacheEntry => row !== null))
    }
    return rows
  },
  async write(entries: DurationCacheEntry[]) {
    for (const entry of entries) {
      const { error } = await admin.storage.from(CACHE_BUCKET).upload(
        cachePath(entry),
        new Blob([JSON.stringify(entry)], { type: 'application/json' }),
        { contentType: 'application/json', upsert: true },
      )
      if (error) throw new Error(`duration cache write failed: ${error.message}`)
    }
  },
}

async function youtubeDurations(ids: string[], apiKey: string) {
  const url = new URL('https://youtube.googleapis.com/youtube/v3/videos')
  url.searchParams.set('part', 'contentDetails')
  url.searchParams.set('id', ids.join(','))
  url.searchParams.set('key', apiKey)
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`YouTube metadata request failed with HTTP ${response.status}.`)
  const body = await response.json() as { items?: Array<{ id?: string; contentDetails?: { duration?: string } }> }
  const durations = new Map<string, number>()
  for (const item of body.items ?? []) {
    const duration = parseYouTubeDuration(item.contentDetails?.duration)
    if (item.id && duration) durations.set(item.id, duration)
  }
  return durations
}

async function vimeoDuration(id: string) {
  const url = new URL('https://vimeo.com/api/oembed.json')
  url.searchParams.set('url', `https://vimeo.com/${id}`)
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`Vimeo metadata request failed with HTTP ${response.status}.`)
  const body = await response.json() as { duration?: unknown }
  const duration = Number(body.duration)
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Vimeo did not return a usable duration.')
  return Math.floor(duration)
}

serve(async (req: Request) => {
  const options = preflight(req)
  if (options) return options
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  let body: unknown
  try { body = await req.json() } catch { return json({ error: 'invalid_json' }, 400) }
  const sources = typeof body === 'object' && body !== null ? (body as { sources?: unknown }).sources : null
  if (!Array.isArray(sources) || sources.length > MAX_RUNTIME_SOURCES || sources.some((src) => typeof src !== 'string' || src.length > 2048)) {
    return json({ error: 'invalid_sources', message: `sources must be an array of at most ${MAX_RUNTIME_SOURCES} URLs.` }, 400)
  }

  const limit = await throughDoor(req, 'media-durations')
  if (limit.over) return new Response(JSON.stringify({ error: 'rate_limited' }), {
    status: 429,
    headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(limit.retry) },
  })

  const { live } = await contentIndexes()
  const publishedSources = publishedMediaSources(live.records)
  const apiKey = Deno.env.get('YOUTUBE_DATA_API_KEY')?.trim() || ''
  const results = await resolveRuntimeDurations(sources, publishedSources, cache, {
    ...(apiKey ? { youtube: (ids: string[]) => youtubeDurations(ids, apiKey) } : {}),
    vimeo: vimeoDuration,
  })
  const errors = results.filter((result) => result.error || result.cacheError).map((result) => ({
    src: result.src,
    error: result.error || result.cacheError,
  }))
  if (errors.length) console.error('media-durations: runtime lookup failures', errors.map(({ src, error }) => ({ src, error })))
  return json({
    items: results.filter((result) => result.durationSeconds && result.label).map(({ src, durationSeconds, label }) => ({ src, durationSeconds, label })),
    errors,
  })
})
