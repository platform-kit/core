import assert from 'node:assert/strict'
import test from 'node:test'
import {
  durationLabel,
  mediaSourceKey,
  mediaSourceOf,
  parseYouTubeDuration,
  resolveRuntimeDurations,
  RUNTIME_CACHE_TTL_MS,
  type DurationCache,
  type DurationCacheEntry,
} from '../supabase/functions/_shared/media-duration.js'

function memoryCache(initial: DurationCacheEntry[] = []) {
  const rows = new Map(initial.map((row) => [mediaSourceKey(row), row]))
  let writes = 0
  const cache: DurationCache = {
    async read(keys) {
      return keys.map((key) => rows.get(mediaSourceKey(key))).filter((row): row is DurationCacheEntry => !!row)
    },
    async write(entries) {
      writes += 1
      entries.forEach((entry) => rows.set(mediaSourceKey(entry), entry))
    },
  }
  return { cache, rows, writes: () => writes }
}

test('provider URL parsing, YouTube durations, and labels are bounded', () => {
  assert.deepEqual(mediaSourceOf('https://www.youtube.com/watch?v=zVgLJWr_2Kk'), { provider: 'youtube', id: 'zVgLJWr_2Kk' })
  assert.deepEqual(mediaSourceOf('https://vimeo.com/76979871'), { provider: 'vimeo', id: '76979871' })
  assert.equal(mediaSourceOf('https://youtube.com.evil.example/watch?v=zVgLJWr_2Kk'), null)
  assert.equal(parseYouTubeDuration('PT5M31S'), 331)
  assert.equal(parseYouTubeDuration('P1DT1H1S'), 90001)
  assert.equal(parseYouTubeDuration('P0D'), null)
  assert.equal(durationLabel(331), '5:31')
  assert.equal(durationLabel(3661), '1:01:01')
})

test('provider cache misses fetch once and fresh results are reused', async () => {
  const src = 'https://www.youtube.com/watch?v=zVgLJWr_2Kk'
  const key = { provider: 'youtube' as const, id: 'zVgLJWr_2Kk' }
  const store = memoryCache()
  const published = new Set([mediaSourceKey(key)])
  let calls = 0
  const providers = { youtube: async (ids: string[]) => { calls += 1; return new Map(ids.map((id) => [id, 331])) } }

  const first = await resolveRuntimeDurations([src], published, store.cache, providers, 1_000_000)
  const second = await resolveRuntimeDurations([src], published, store.cache, providers, 1_001_000)

  assert.equal(first[0].label, '5:31')
  assert.equal(second[0].label, '5:31')
  assert.equal(calls, 1)
  assert.equal(store.writes(), 1)
})

test('expired results refresh; unpublished sources never reach providers or cache', async () => {
  const src = 'https://youtu.be/zVgLJWr_2Kk'
  const key = { provider: 'youtube' as const, id: 'zVgLJWr_2Kk' }
  const store = memoryCache([{ ...key, durationSeconds: 300, fetchedAt: new Date(1_000_000).toISOString() }])
  let calls = 0
  const providers = { youtube: async (ids: string[]) => { calls += 1; return new Map(ids.map((id) => [id, 331])) } }

  const refreshed = await resolveRuntimeDurations([src], new Set([mediaSourceKey(key)]), store.cache, providers, 1_000_000 + RUNTIME_CACHE_TTL_MS + 1)
  const blocked = await resolveRuntimeDurations([src], new Set(), store.cache, providers, 2_000_000)

  assert.equal(refreshed[0].label, '5:31')
  assert.equal(blocked[0].error, 'source_not_published')
  assert.equal(calls, 1)
})

test('provider and cache failures are explicit', async () => {
  const src = 'https://vimeo.com/76979871'
  const key = { provider: 'vimeo' as const, id: '76979871' }
  const published = new Set([mediaSourceKey(key)])
  const store = memoryCache()
  const unavailable = await resolveRuntimeDurations([src], published, store.cache, { vimeo: async () => { throw new Error('provider down') } }, 1_000_000)
  const unconfigured = await resolveRuntimeDurations([src], published, store.cache, {}, 1_000_000)
  const youtubeUnconfigured = await resolveRuntimeDurations(
    ['https://www.youtube.com/watch?v=zVgLJWr_2Kk'],
    new Set(['youtube:zVgLJWr_2Kk']),
    store.cache,
    {},
    1_000_000,
  )
  const cacheFailure: DurationCache = { read: async () => { throw new Error('cache down') }, write: async () => {} }
  const cacheReadFailed = await resolveRuntimeDurations([src], published, cacheFailure, { vimeo: async () => 62 }, 1_000_000)
  const cacheWriteFailure: DurationCache = { read: async () => [], write: async () => { throw new Error('cache down') } }
  const cacheWriteFailed = await resolveRuntimeDurations([src], published, cacheWriteFailure, { vimeo: async () => 62 }, 1_000_000)

  assert.equal(unavailable[0].error, 'provider_unavailable')
  assert.equal(unconfigured[0].error, 'provider_not_configured')
  assert.equal(youtubeUnconfigured[0].error, 'provider_not_configured')
  assert.equal(cacheReadFailed[0].label, '1:02')
  assert.equal(cacheReadFailed[0].cacheError, 'cache_read_failed')
  assert.equal(cacheWriteFailed[0].label, '1:02')
  assert.equal(cacheWriteFailed[0].cacheError, 'cache_write_failed')
})
