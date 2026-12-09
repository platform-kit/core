import { admin, cors, json, preflight } from '../_shared/lib.ts'
import { serve } from '../_shared/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */
import { contentIndexes } from '../_shared/content-index.ts'
import { throughDoor } from '../_shared/doors.ts'
import {
  MAX_CAPTION_BYTES,
  MAX_TRANSCRIPTION_BYTES,
  answerCaptionRequest,
  captionSourceKey,
  captionSourceOf,
  parseWebVtt,
  parseYouTubeJson3,
  selectCaptionLanguage,
  transcriptionCues,
  uniqueCaptionLanguages,
  type CaptionCache,
  type CaptionLanguage,
  type CaptionTrackData,
  type PublishedSource,
} from '../_shared/media-captions.ts'

const CACHE_BUCKET = 'media-caption-cache'
const ASSET_BUCKET = 'content-assets'
/* the key holds no part of the address but a digest of it: a hosted path has slashes, and the file's size is its version */
/* the shape of a cached track: raised when cues gain a field (2: word times), so older entries are fetched again */
const CACHE_FORMAT = 2
async function cachePath(provider: string, id: string, version: string | undefined, language: string) {
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40)
  return `captions/v${CACHE_FORMAT}/${provider}/${digest}/${version || '0'}/${language || 'auto'}.json`
}

type Live = Awaited<ReturnType<typeof contentIndexes>>['live']
/* every source a published record plays, and for a hosted file, its size and the store's address for it */
function publishedSources(live: Live): Map<string, PublishedSource> {
  const assets = new Map((live.assets || []).map((asset) => [asset.address, asset]))
  const sources = new Map<string, PublishedSource>()
  for (const record of live.records) {
    if (!record.published) continue
    const media = record.data?.media
    const tracks = Array.isArray(media) ? media : media ? [media] : []
    for (const track of tracks) {
      const src = typeof track === 'string' ? track : typeof track === 'object' && track !== null ? (track as { src?: unknown }).src : null
      const source = captionSourceOf(src)
      if (!source) continue
      if (source.provider !== 'hosted') { sources.set(captionSourceKey(source), {}); continue }
      const asset = assets.get(source.id)
      const storePath = source.id.startsWith('/uploads/') ? 'content' + source.id : 'public' + source.id
      const url = asset ? admin.storage.from(ASSET_BUCKET).getPublicUrl(storePath).data.publicUrl : live.site.url && /^https:\/\//.test(live.site.url) ? live.site.url + source.id : ''
      sources.set(captionSourceKey(source), { version: asset?.size ? String(asset.size) : undefined, url: url || undefined })
    }
  }
  return sources
}

async function readBounded(response: Response, limit: number, tooLarge: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body) throw new Error('provider_empty_response')
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) { await response.body.cancel(); throw new Error(tooLarge) }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) { await reader.cancel(); throw new Error(tooLarge) }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}
const readBoundedText = async (response: Response) => new TextDecoder().decode(await readBounded(response, MAX_CAPTION_BYTES, 'captions_too_large'))

const cache: CaptionCache = {
  async read({ provider, id, version }, language) {
    const path = await cachePath(provider, id, version, language)
    const { data, error } = await admin.storage.from(CACHE_BUCKET).download(path)
    if (error) {
      if (String((error as { statusCode?: unknown }).statusCode) === '404' || /not found/i.test(error.message)) return null
      throw new Error(`caption cache read failed: ${error.message}`)
    }
    if (!data) return null
    try {
      const entry = JSON.parse(await data.text()) as CaptionTrackData
      if (!Array.isArray(entry.cues)) { console.error('media-captions: invalid cache object', path); return null }
      return entry   /* freshness, source and version are checked by resolveCaptions */
    } catch (reason) {
      console.error('media-captions: unreadable cache object', path, reason)
      return null
    }
  },
  async write(entry) {
    const { error } = await admin.storage.from(CACHE_BUCKET).upload(
      await cachePath(entry.provider, entry.id, entry.version, entry.requestedLanguage),
      new Blob([JSON.stringify(entry)], { type: 'application/json' }),
      { contentType: 'application/json', upsert: true },
    )
    if (error) throw new Error(`caption cache write failed: ${error.message}`)
  },
}

/* HOSTED AUDIO: transcribed by OpenAI's whisper-1, once per file, only with the site's own key */
const OPENAI_KEY = Deno.env.get('OPENAI_API_KEY') || ''
async function hostedCaptions(path: string, published: PublishedSource) {
  if (!published.url) throw new Error('audio_unavailable')
  const audio = await fetch(published.url, { signal: AbortSignal.timeout(30_000) })
  if (!audio.ok) throw new Error('audio_unavailable')
  const bytes = await readBounded(audio, MAX_TRANSCRIPTION_BYTES, 'audio_too_large')
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: audio.headers.get('content-type') || 'audio/mpeg' }), path.split('/').pop() || 'audio.mp3')
  form.append('model', 'whisper-1')
  form.append('response_format', 'verbose_json')
  form.append('timestamp_granularities[]', 'segment')
  form.append('timestamp_granularities[]', 'word')   /* so the words can come on as they are said */
  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_KEY}` },
    body: form,
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) {
    console.error('media-captions: transcription refused', response.status, (await response.text()).slice(0, 300))
    throw new Error('provider_unavailable')
  }
  return transcriptionCues(JSON.parse(await readBoundedText(response)))
}

function vimeoTrackList(config: unknown): Array<Record<string, unknown>> {
  if (!config || typeof config !== 'object') return []
  const request = (config as { request?: unknown }).request
  if (!request || typeof request !== 'object') return []
  const tracks = (request as { text_tracks?: unknown }).text_tracks
  return Array.isArray(tracks) ? tracks.filter((track): track is Record<string, unknown> => !!track && typeof track === 'object') : []
}

function vimeoLanguages(tracks: Array<Record<string, unknown>>): CaptionLanguage[] {
  return tracks.flatMap((track) => {
    const code = track.lang ?? track.language ?? track.language_code
    const label = track.label ?? track.name ?? code
    if (typeof code !== 'string' || !code.trim() || typeof label !== 'string' || !label.trim()) return []
    return [{ code: code.trim().toLowerCase(), label: label.trim() }]
  })
}

async function vimeoCaptions(id: string, language: string | undefined) {
  const configUrl = `https://player.vimeo.com/video/${id}/config`
  const response = await fetch(configUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('provider_unavailable')
  let config: unknown
  try { config = JSON.parse(await readBoundedText(response)) } catch (reason) {
    if (reason instanceof Error && reason.message === 'captions_too_large') throw reason
    throw new Error('invalid_provider_response')
  }
  const tracks = vimeoTrackList(config)
  const languages = uniqueCaptionLanguages(vimeoLanguages(tracks))
  if (!tracks.length) throw new Error('no_captions')
  const defaultTrack = tracks.find((track) => track.default === true) || tracks[0]
  const defaultCode = String(defaultTrack.lang ?? defaultTrack.language ?? defaultTrack.language_code ?? '')
  const selectedLanguage = selectCaptionLanguage(languages, language, defaultCode)
  if (!selectedLanguage) throw new Error('no_captions')
  const selected = tracks.find((track) => String(track.lang ?? track.language ?? track.language_code ?? '').toLowerCase() === selectedLanguage.code)
  if (!selected) throw new Error('language_not_available')
  const rawUrl = selected.url ?? selected.base_url
  if (typeof rawUrl !== 'string') throw new Error('invalid_provider_response')
  const trackUrl = new URL(rawUrl, configUrl)
  const host = trackUrl.hostname.toLowerCase()
  if (trackUrl.protocol !== 'https:' || !(host === 'vimeo.com' || host.endsWith('.vimeo.com') || host === 'vimeocdn.com' || host.endsWith('.vimeocdn.com'))) {
    throw new Error('invalid_provider_response')
  }
  const captionsResponse = await fetch(trackUrl, { headers: { Accept: 'text/vtt, text/plain;q=0.9' }, signal: AbortSignal.timeout(8000) })
  if (!captionsResponse.ok) throw new Error('provider_unavailable')
  const cues = parseWebVtt(await readBoundedText(captionsResponse))
  return { language: selectedLanguage.code, availableLanguages: languages, cues }
}

/* YouTube: the player response lists the caption tracks, each with a timed-text URL on youtube.com; the chosen one is read as json3 */
async function youtubeCaptions(id: string, language: string | undefined) {
  const { Innertube } = await import('npm:youtubei.js@18.3.0')
  const yt = await Innertube.create({ generate_session_locally: true })
  const info = await yt.getBasicInfo(id)
  type YouTubeCaptionTrack = { language_code: string; name: { toString(): string }; kind?: string; base_url: string; is_translatable?: boolean }
  const captionTracks = ((info.captions?.caption_tracks || []) as YouTubeCaptionTrack[]).filter((track) => typeof track.base_url === 'string' && typeof track.language_code === 'string')
  if (!captionTracks.length) throw new Error('no_captions')
  const describe = (track: YouTubeCaptionTrack) => ({ code: track.language_code.toLowerCase(), label: track.name.toString(), ...(track.kind === 'asr' ? { autoGenerated: true } : {}) })
  const availableLanguages = uniqueCaptionLanguages(captionTracks.map(describe))
  const selectedLanguage = selectCaptionLanguage(availableLanguages, language)
  if (!selectedLanguage) throw new Error('no_captions')
  /* the written track before the auto-generated one of the same language */
  const selected = captionTracks.filter((track) => track.language_code.toLowerCase() === selectedLanguage.code).sort((x, y) => Number(x.kind === 'asr') - Number(y.kind === 'asr'))[0]
  if (!selected) throw new Error('language_not_available')
  const trackUrl = new URL(selected.base_url, 'https://www.youtube.com')
  if (trackUrl.protocol !== 'https:' || trackUrl.hostname !== 'www.youtube.com' || trackUrl.pathname !== '/api/timedtext') throw new Error('invalid_provider_response')
  trackUrl.searchParams.set('fmt', 'json3')
  const response = await fetch(trackUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('provider_unavailable')
  const cues = parseYouTubeJson3(await readBoundedText(response))
  return { language: selectedLanguage.code, availableLanguages, cues }
}

serve(async (req: Request) => {
  const options = preflight(req)
  if (options) return options
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  let body: unknown
  try { body = await req.json() } catch { return json({ error: 'invalid_json' }, 400) }
  const reply = await answerCaptionRequest(body, {
    door: () => throughDoor(req, 'media-captions'),
    published: async () => publishedSources((await contentIndexes()).live),
    cache,
    providers: { youtube: youtubeCaptions, vimeo: vimeoCaptions, ...(OPENAI_KEY ? { hosted: hostedCaptions } : {}) },
  })
  if (reply.status >= 400 && reply.status !== 429) console.error('media-captions: lookup refused or failed', { src: (body as { src?: unknown })?.src, ...reply.body })
  if (reply.body.cacheError) console.error('media-captions: cache operation failed', reply.body.cacheError)
  if (reply.status === 429) return new Response(JSON.stringify(reply.body), { status: 429, headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(reply.retry) } })
  return json(reply.body, reply.status)
})
