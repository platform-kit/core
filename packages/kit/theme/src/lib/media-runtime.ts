/*
 * A PIECE'S RUNNING TIME (openspec: media-playback). An article with audio or video is listened to or watched, not
 * read, so its length is the running time of its tracks added together, never a "1 min read".
 *
 * Each track's seconds: its authored `length` (`5:50`, `1:02:03`, or plain minutes), else, for YouTube and Vimeo,
 * the media-durations function, else, for a hosted file, the file's own metadata read in the browser (only its
 * header is fetched). Lookups are cached for the page, so the article and its playlist ask once. A total is given only
 * when every track is known: a partial sum would understate a playlist.
 */
import { playerOf } from './embed.js'

type Track = Record<string, unknown>
const tracksOf = (media: unknown): Track[] => (Array.isArray(media) ? media : media ? [media] : []).map((t) => (typeof t === 'string' ? { src: t } : t && typeof t === 'object' ? t as Track : {})).filter((t) => typeof t.src === 'string' && t.src)

/* `5:50` → 350, `1:02:03` → 3723, `12` (minutes) → 720; anything else null */
export function lengthSeconds(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value * 60) : null
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60) || null
  const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const total = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
  return total > 0 ? total : null
}

/* the sum, or null while any track is unknown */
export function totalSeconds(media: unknown, known: Record<string, number>): number | null {
  const tracks = tracksOf(media)
  if (!tracks.length) return null
  let sum = 0
  for (const t of tracks) {
    const s = lengthSeconds(t.length) ?? known[t.src as string]
    if (!s) return null
    sum += s
  }
  return sum
}

/* `1 hr 4 min`, `6 min`; a piece under a minute is `1 min` */
export function runtimeText(seconds: number, units: { hours: string; minutes: string }): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  const h = Math.floor(minutes / 60), m = minutes % 60
  return h ? `${h} ${units.hours}${m ? ` ${m} ${units.minutes}` : ''}` : `${m} ${units.minutes}`
}

/* ---- looking up what is not authored ---- */
const cache = new Map<string, Promise<number | null>>()
const providerBatch: { srcs: Set<string>; run: Promise<Record<string, number>> | null } = { srcs: new Set(), run: null }

function viaProvider(src: string): Promise<number | null> {
  providerBatch.srcs.add(src)
  /* every provider source asked for in this tick goes in one call */
  providerBatch.run ??= new Promise<Record<string, number>>((resolve) => queueMicrotask(async () => {
    const sources = [...providerBatch.srcs]; providerBatch.srcs = new Set(); providerBatch.run = null
    const out: Record<string, number> = {}
    try {
      /* loaded at the moment of a lookup: the helpers above run anywhere, the client only in the browser */
      const { supabase } = await import('platformkit/lib/supabase.js')
      if (!supabase) { resolve(out); return }
      const { data, error } = await supabase.functions.invoke('media-durations', { body: { sources } })
      if (error) throw error
      for (const item of (data && Array.isArray(data.items) ? data.items : [])) if (typeof item.src === 'string' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0) out[item.src] = item.durationSeconds
      for (const failure of (data && Array.isArray(data.errors) ? data.errors : [])) console.error('Running time lookup failed for source:', failure.src, failure.error)
    } catch (reason) { console.error('Running time lookup failed:', reason) }
    resolve(out)
  }))
  return providerBatch.run.then((all) => all[src] ?? null)
}

function viaMetadata(src: string): Promise<number | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const el = document.createElement(/\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(src) ? 'video' : 'audio')
    const done = (v: number | null) => { el.removeAttribute('src'); el.load(); resolve(v) }
    el.preload = 'metadata'
    el.addEventListener('loadedmetadata', () => done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null), { once: true })
    el.addEventListener('error', () => done(null), { once: true })
    el.src = src
  })
}

/* the seconds of one track that has no authored length */
export function lookUpSeconds(src: string): Promise<number | null> {
  let hit = cache.get(src)
  if (!hit) {
    const provider = playerOf(src)?.provider
    hit = provider === 'youtube' || provider === 'vimeo' ? viaProvider(src) : provider ? Promise.resolve(null) : viaMetadata(src)
    cache.set(src, hit)
  }
  return hit
}

/* the seconds of every track in these pieces that has no authored length */
export async function lookUpAll(medias: unknown[]): Promise<Record<string, number>> {
  const srcs = [...new Set(medias.flatMap(tracksOf).filter((t) => lengthSeconds(t.length) === null).map((t) => t.src as string))]
  const found = await Promise.all(srcs.map(async (src) => [src, await lookUpSeconds(src)] as const))
  return Object.fromEntries(found.filter(([, s]) => s)) as Record<string, number>
}
