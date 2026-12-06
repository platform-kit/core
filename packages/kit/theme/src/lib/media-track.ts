import { playerOf } from './embed.js'
export { matteRatio } from 'platformkit/lib/media-matte.js'

export interface MediaTrackDraft {
  src: string
  type: string
  title: string
  poster: string
  audioOnly: boolean
  waveform: boolean
  length?: string
  previewSeconds?: number
  captions?: MediaCaptionSettings
  visualizer?: MediaVisualizerSettings
  matte?: number | string
}

/* openspec: media-captions — overlay captions over provider video; src, an authored WebVTT file */
export interface MediaCaptionSettings {
  mode?: 'provider' | 'overlay'
  language?: string
  renderer?: string
  src?: string
  options?: Record<string, unknown>
}

/* the reader-controlled visual for an audio track: an animated scene, or a looping background video */
export interface MediaVisualizerSettings {
  background?: 'scene' | 'video'
  video?: string
  options?: Record<string, unknown>
}

export interface SerializedMediaTrack {
  type: string
  src: string
  title?: string
  poster?: string
  audioOnly?: true
  waveform?: true
  length?: string
  previewSeconds?: number
  captions?: MediaCaptionSettings
  visualizer?: MediaVisualizerSettings
  matte?: number | string
}

const AUDIO_RE = /\.(mp3|m4a|wav|aac|ogg|oga|flac)(\?|#|$)/i

const stringValue = (value: unknown) => typeof value === 'string' ? value : ''

export function isAudioOnlySource(src: string) {
  const provider = playerOf(src)?.provider
  return provider === 'youtube' || provider === 'vimeo'
}

export function runtimeSourceOf(value: unknown) {
  const track = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  if (typeof track.length === 'string' && track.length.trim()) return null
  const src = stringValue(track.src)
  return src && isAudioOnlySource(src) ? src : null
}

export function runtimeLabelOf(value: unknown, resolved: string | undefined, labels: { audio: string; video: string }) {
  const track = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const length = stringValue(track.length).trim()
  if (length) return length
  if (resolved) return resolved
  const src = stringValue(track.src)
  return track.type === 'audio' || (track.audioOnly === true && isAudioOnlySource(src)) ? labels.audio : labels.video
}

export function detectMediaType(src: string) {
  if (isAudioOnlySource(src)) return 'video'
  return AUDIO_RE.test(src) ? 'audio' : 'video'
}

export function previewSecondsFor(value: unknown, hasAccess: boolean) {
  const track = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const preview = track.previewSeconds
  if (preview !== undefined && (typeof preview !== 'number' || !Number.isFinite(preview) || preview <= 0)) {
    throw new TypeError('previewSeconds must be a finite number greater than zero.')
  }
  return hasAccess ? 0 : preview ?? 10
}

export const PREVIEW_FADE_SECONDS = 2.5

export function previewVolumeAt(time: number, preview: number) {
  if (!Number.isFinite(preview) || preview <= 0) return 1
  return Math.max(0, Math.min(1, (preview - time) / PREVIEW_FADE_SECONDS))
}

export function previewVolumeFor(volume: number, time: number, preview: number) {
  const base = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0
  return base * previewVolumeAt(time, preview)
}

export function previewPositionFor(value: number, duration: number, preview: number) {
  const end = Number.isFinite(duration) && duration > 0 ? duration : 0
  const limit = Number.isFinite(preview) && preview > 0 ? Math.min(end, preview) : end
  return Math.max(0, Math.min(Number.isFinite(value) ? value : 0, limit))
}

export function toMediaTrackDraft(value: unknown): MediaTrackDraft {
  const track = typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : {}
  const src = typeof value === 'string' ? value : stringValue(track.src)
  const type = stringValue(track.type) || detectMediaType(src)

  const draft: MediaTrackDraft = {
    src,
    type,
    title: stringValue(track.title),
    poster: stringValue(track.poster),
    audioOnly: track.audioOnly === true && isAudioOnlySource(src),
    waveform: track.waveform === true && type === 'audio' && !isAudioOnlySource(src),
  }
  if (typeof track.length === 'string') draft.length = track.length
  if (typeof track.previewSeconds === 'number') draft.previewSeconds = track.previewSeconds
  if (track.captions && typeof track.captions === 'object' && !Array.isArray(track.captions)) {
    draft.captions = { ...track.captions } as MediaCaptionSettings
  }
  if (track.visualizer && typeof track.visualizer === 'object' && !Array.isArray(track.visualizer)) {
    draft.visualizer = { ...track.visualizer } as MediaVisualizerSettings
  }
  if (typeof track.matte === 'number' || typeof track.matte === 'string') draft.matte = track.matte
  return draft
}

export function serializeMediaTrack(
  track: MediaTrackDraft,
  { allowWaveform = true }: { allowWaveform?: boolean } = {},
): SerializedMediaTrack {
  const src = track.src.trim()
  const serialized: SerializedMediaTrack = {
    type: track.type || detectMediaType(src),
    src,
  }

  if (track.title.trim()) serialized.title = track.title.trim()
  if (track.poster.trim()) serialized.poster = track.poster.trim()
  if (track.audioOnly && isAudioOnlySource(src)) serialized.audioOnly = true
  if (allowWaveform && track.waveform && serialized.type === 'audio' && !isAudioOnlySource(src)) serialized.waveform = true
  if (track.length?.trim()) serialized.length = track.length.trim()
  if (track.previewSeconds !== undefined) serialized.previewSeconds = track.previewSeconds
  if (track.captions) serialized.captions = { ...track.captions }
  if (track.visualizer) serialized.visualizer = { ...track.visualizer }
  if (track.matte !== undefined && track.matte !== '') serialized.matte = track.matte

  return serialized
}
