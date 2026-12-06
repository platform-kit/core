/*
 * What a piece of content's card and page say about it, in one place: the article page (ArticleView), the library hub
 * (ContentHub) and the articles index (ArticleIndex) all show the same tag and the same date, and three copies of the
 * rule drifted apart before (a list of one track was a "Playlist" on the cards and nowhere else).
 */

import { isAudioOnlySource } from '../../lib/media-track.js'

const tracksOf = (m: any): any[] => (Array.isArray(m) ? m : m ? [m] : [])

/* a track is heard, not watched, when it is audio, or a YouTube or Vimeo video forced to play as audio (`audioOnly: true`),
   by the same test the player uses (MediaBlock) */
export function trackKind(t: any): 'audio' | 'video' {
  return t?.type === 'audio' || (t?.audioOnly === true && isAudioOnlySource(String(t?.src || ''))) ? 'audio' : 'video'
}

/* the tag for a piece's media: one track (alone or as a list of one) is Audio or Video; only two or more are a Playlist */
export function mediaBadge(m: any): string | null {
  const ts = tracksOf(m)
  if (!ts.length) return null
  if (ts.length > 1) return 'Playlist'
  return trackKind(ts[0]) === 'audio' ? 'Audio' : 'Video'
}

/* every kind a piece counts as on the articles index: no media is text; one track is audio or video; a playlist is a
   playlist, and also audio when every track is heard, or video when every track is watched */
export function pieceKinds(m: any): Array<'text' | 'audio' | 'video' | 'playlist'> {
  const ts = tracksOf(m)
  if (!ts.length) return ['text']
  const kinds = new Set(ts.map(trackKind))
  if (ts.length === 1) return [...kinds]
  return kinds.size === 1 ? [...kinds, 'playlist'] : ['playlist']
}

/* the date as a person would say it: September 14th, 2024 */
export function longDate(d: any): string {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return d
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), n = dt.getUTCDate()
  const suf = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'
  return dt.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }) + ' ' + n + suf + ', ' + dt.getUTCFullYear()
}

export function shortDate(d: any): string {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return d
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
