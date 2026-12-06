/*
 * THE MATTE (openspec: media-playback): black bars that frame a video at its own aspect ratio inside the player,
 * the way a scope film is letterboxed on a 16:9 screen. `2.35`, `'2.35:1'` and `'21:9'` all name a ratio; a ratio
 * wider than the frame bars top and bottom, a narrower one bars the sides. Anything else is no matte.
 */
export function matteRatio(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null
  if (typeof value !== 'string') return null
  const m = value.trim().match(/^(\d+(?:\.\d+)?|\.\d+)(?:\s*[:/x]\s*(\d+(?:\.\d+)?|\.\d+))?$/)
  if (!m) return null
  const w = Number(m[1]), h = m[2] === undefined ? 1 : Number(m[2])
  return w > 0 && h > 0 ? w / h : null
}
