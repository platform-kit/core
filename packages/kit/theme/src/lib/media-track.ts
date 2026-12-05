import { playerOf } from './embed.js'

export interface MediaTrackDraft {
  src: string
  type: string
  title: string
  poster: string
  audioOnly: boolean
  waveform: boolean
}

export interface SerializedMediaTrack {
  type: string
  src: string
  title?: string
  poster?: string
  audioOnly?: true
  waveform?: true
}

const AUDIO_RE = /\.(mp3|m4a|wav|aac|ogg|oga|flac)(\?|#|$)/i

const stringValue = (value: unknown) => typeof value === 'string' ? value : ''

export function isAudioOnlySource(src: string) {
  const provider = playerOf(src)?.provider
  return provider === 'youtube' || provider === 'vimeo'
}

export function detectMediaType(src: string) {
  if (isAudioOnlySource(src)) return 'video'
  return AUDIO_RE.test(src) ? 'audio' : 'video'
}

export function toMediaTrackDraft(value: unknown): MediaTrackDraft {
  const track = typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : {}
  const src = typeof value === 'string' ? value : stringValue(track.src)
  const type = stringValue(track.type) || detectMediaType(src)

  return {
    src,
    type,
    title: stringValue(track.title),
    poster: stringValue(track.poster),
    audioOnly: track.audioOnly === true && isAudioOnlySource(src),
    waveform: track.waveform === true && type === 'audio' && !isAudioOnlySource(src),
  }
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

  return serialized
}
