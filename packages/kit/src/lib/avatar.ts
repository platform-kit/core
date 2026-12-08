/*
 * THE FACE A PERSON HAS WHEN THEY HAVE NOT CHOSEN ONE — without the drawing on the page's path.
 *
 * Drawing a face takes DiceBear and the site's collections, a quarter of a megabyte that no page needs before it is
 * on screen. They are in lib/avatar-draw.ts, fetched the first time a face is asked for; until then a face is '' and
 * the component shows the initials it falls back to, and it is drawn again once the drawing has arrived (ready below
 * is read by every answer, so whatever rendered one renders again). The server render waits for the drawing
 * (entry-server.ts), and a page baked with drawn faces waits for it before the browser takes it over (app.ts), so the
 * take-over finds the same faces.
 *
 * The rules of what a face is drawn from, and why, are in lib/avatar-draw.ts beside the drawing.
 */
import { shallowRef } from 'vue'

export const seedOf = (person: any) => String(
  (person && (person.avatar_seed || person.seed || person.user_id || person.id)) || (person && person.name) || person || '',
).trim().toLowerCase()

let draw: any = null
const ready = shallowRef(false)
let loading: Promise<void> | null = null
/* the drawing, fetched once; resolves when it is in (or failed, when a face stays its initials) */
export function avatarsReady(): Promise<void> {
  if (!loading) loading = import('./avatar-draw.js').then((m) => { draw = m; ready.value = true }, () => {})
  return loading
}

/* the SVG as a data url, ready for an <img src>, or '' while the drawing is on its way */
export function avatarUrl(seed: string, opts = {}) {
  if (!ready.value) { if (seed) avatarsReady(); return '' }
  return draw.avatarUrl(seed, opts)
}

/* what a component puts in the square: the picture they chose, else their drawn face, else nothing (its initials) */
export const faceOf = (person: any, opts = {}) =>
  (person && person.avatar) || avatarUrl(seedOf(person), { style: (person && person.avatar_style) || undefined, parts: (person && person.avatar_options) || undefined, ...opts })

/* a bot wears its own picture, else an identicon (lib/avatar-draw.ts) */
export const botFace = (bot: any, opts: any = {}) => {
  if (bot && bot.avatar) return bot.avatar
  if (!ready.value) { avatarsReady(); return '' }
  return draw.botFace(bot, opts)
}
