export type MediaProvider = 'youtube' | 'vimeo'

export type MediaSource = {
  provider: MediaProvider
  id: string
}

export type DurationCacheEntry = MediaSource & {
  durationSeconds: number
  fetchedAt: string
}

export type RuntimeResult = {
  src: string
  durationSeconds?: number
  label?: string
  error?: string
  cacheError?: string
}

export interface DurationCache {
  read(keys: MediaSource[]): Promise<DurationCacheEntry[]>
  write(entries: DurationCacheEntry[]): Promise<void>
}

export interface DurationProviders {
  youtube?: (ids: string[]) => Promise<Map<string, number>>
  vimeo?: (id: string) => Promise<number>
}

export const RUNTIME_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const MAX_RUNTIME_SOURCES = 50

const YOUTUBE = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?:[?&#].*)?$/
const VIMEO = /^(?:https?:\/\/)?(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:[/?#].*)?$/

export const mediaSourceKey = ({ provider, id }: MediaSource) => `${provider}:${id}`

export function mediaSourceOf(value: unknown): MediaSource | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  const src = value.trim()
  const youtube = YOUTUBE.exec(src)
  if (youtube) return { provider: 'youtube', id: youtube[1] }
  const vimeo = VIMEO.exec(src)
  if (vimeo) return { provider: 'vimeo', id: vimeo[1] }
  return null
}

export function parseYouTubeDuration(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value)
  if (!match || !match.slice(1).some(Boolean)) return null
  const seconds = Number(match[1] || 0) * 86400
    + Number(match[2] || 0) * 3600
    + Number(match[3] || 0) * 60
    + Number(match[4] || 0)
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : null
}

export function durationLabel(value: number): string {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('duration must be a finite number above zero.')
  const total = Math.floor(value)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${Math.floor(total / 60)}:${String(seconds).padStart(2, '0')}`
}

export async function resolveRuntimeDurations(
  sources: unknown[],
  publishedSources: ReadonlySet<string>,
  cache: DurationCache,
  providers: DurationProviders,
  now = Date.now(),
): Promise<RuntimeResult[]> {
  if (!Array.isArray(sources) || sources.length > MAX_RUNTIME_SOURCES) {
    throw new RangeError(`sources must be an array with no more than ${MAX_RUNTIME_SOURCES} items.`)
  }

  const results = new Map<string, RuntimeResult>()
  const requested = new Map<string, MediaSource>()
  const sourceKeys = new Map<string, string>()
  for (const value of sources) {
    const src = typeof value === 'string' ? value : ''
    const source = mediaSourceOf(value)
    if (!source) {
      results.set(src, { src, error: 'unsupported_source' })
      continue
    }
    const key = mediaSourceKey(source)
    sourceKeys.set(src, key)
    if (!publishedSources.has(key)) {
      results.set(src, { src, error: 'source_not_published' })
      continue
    }
    requested.set(key, source)
  }

  if (!requested.size) return sources.map((value) => results.get(typeof value === 'string' ? value : '')!)

  let cached: DurationCacheEntry[] = []
  let cacheReadFailed = false
  try {
    cached = await cache.read([...requested.values()])
  } catch { cacheReadFailed = true }

  const cachedByKey = new Map(cached.map((entry) => [mediaSourceKey(entry), entry]))
  const pending = new Map<string, MediaSource>()
  for (const [key, source] of requested) {
    const entry = cachedByKey.get(key)
    const age = entry ? now - Date.parse(entry.fetchedAt) : Infinity
    if (entry && Number.isFinite(age) && age >= 0 && age < RUNTIME_CACHE_TTL_MS && entry.durationSeconds > 0) {
      for (const [src, srcKey] of sourceKeys) if (srcKey === key) {
        results.set(src, { src, durationSeconds: entry.durationSeconds, label: durationLabel(entry.durationSeconds) })
      }
    } else pending.set(key, source)
  }

  const fetched = new Map<string, number>()
  const failures = new Map<string, string>()
  const youtube = [...pending.entries()].filter(([, source]) => source.provider === 'youtube')
  if (youtube.length) {
    if (!providers.youtube) {
      youtube.forEach(([key]) => failures.set(key, 'provider_not_configured'))
    } else {
      try {
        const values = await providers.youtube(youtube.map(([, source]) => source.id))
        for (const [key, source] of youtube) {
          const duration = values.get(source.id)
          if (Number.isFinite(duration) && Number(duration) > 0) fetched.set(key, Math.floor(Number(duration)))
          else failures.set(key, 'duration_unavailable')
        }
      } catch {
        youtube.forEach(([key]) => failures.set(key, 'provider_unavailable'))
      }
    }
  }

  const vimeo = [...pending.entries()].filter(([, source]) => source.provider === 'vimeo')
  if (vimeo.length) {
    if (!providers.vimeo) {
      vimeo.forEach(([key]) => failures.set(key, 'provider_not_configured'))
    } else {
      for (let offset = 0; offset < vimeo.length; offset += 5) {
        const batch = vimeo.slice(offset, offset + 5)
        const settled = await Promise.all(batch.map(async ([key, source]) => {
          try { return { key, duration: await providers.vimeo!(source.id), error: '' } }
          catch { return { key, duration: 0, error: 'provider_unavailable' } }
        }))
        for (const result of settled) {
          const { key, duration } = result
          if (Number.isFinite(duration) && duration > 0) fetched.set(key, Math.floor(duration))
          else failures.set(key, result.error || 'duration_unavailable')
        }
      }
    }
  }

  const cacheEntries = [...fetched.entries()].map(([key, durationSeconds]) => {
    const source = pending.get(key)!
    return { ...source, durationSeconds, fetchedAt: new Date(now).toISOString() }
  })
  let cacheWriteFailed = false
  if (cacheEntries.length) {
    try { await cache.write(cacheEntries) } catch { cacheWriteFailed = true }
  }

  for (const [src, key] of sourceKeys) {
    if (!requested.has(key) || results.has(src)) continue
    const durationSeconds = fetched.get(key)
    if (durationSeconds) {
      results.set(src, { src, durationSeconds, label: durationLabel(durationSeconds), ...(cacheWriteFailed ? { cacheError: 'cache_write_failed' } : cacheReadFailed ? { cacheError: 'cache_read_failed' } : {}) })
    } else results.set(src, { src, error: failures.get(key) || 'duration_unavailable', ...(cacheReadFailed ? { cacheError: 'cache_read_failed' } : {}) })
  }

  return sources.map((value) => results.get(typeof value === 'string' ? value : '')!)
}
