/*
 * What a piece of content's card and page say about it, in one place: the article page (ArticleView), the library hub
 * (ContentHub) and the articles index (ArticleIndex) all show the same tag and the same date, and three copies of the
 * rule drifted apart before (a list of one track was a "Playlist" on the cards and nowhere else).
 */

/* the tag for a piece's media: one track (alone or as a list of one) is Audio or Video; only two or more are a Playlist */
export function mediaBadge(m: any): string | null {
  if (!m) return null
  const one = Array.isArray(m) ? (m.length === 1 ? m[0] : null) : m
  if (Array.isArray(m) && !m.length) return null
  if (!one) return 'Playlist'
  return one.type === 'audio' ? 'Audio' : 'Video'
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
