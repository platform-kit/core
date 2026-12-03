/*
 * A video by its address: a YouTube, Vimeo or Loom url becomes the provider's embed
 * (its iframe src); a file (.mp4, .webm, .mov, .m4v, .ogv) plays in a <video>; anything
 * else is refused — nothing but these three providers is ever embedded, since an
 * iframe to an arbitrary address is a hole a page must not have. Pure: no DOM, no
 * environment; pinned by build/sections.test.mjs. Used by the Video section and the
 * hero's video visual.
 */
const YT = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?:[?&#].*)?$/
const VIMEO = /^(?:https?:\/\/)?(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:[/?#].*)?$/
const LOOM = /^(?:https?:\/\/)?(?:www\.)?loom\.com\/(?:share|embed)\/([0-9a-f]{32})(?:[?#].*)?$/
const FILE = /\.(mp4|webm|mov|m4v|ogv)(?:[?#].*)?$/i

/* { kind: 'file', src } | { kind: 'embed', provider, src } | null when it is neither */
export function embedOf(url: any) {
  const u = String(url || '').trim()
  if (!u) return null
  let m
  if ((m = u.match(YT))) return { kind: 'embed', provider: 'youtube', src: `https://www.youtube-nocookie.com/embed/${m[1]}` }
  if ((m = u.match(VIMEO))) return { kind: 'embed', provider: 'vimeo', src: `https://player.vimeo.com/video/${m[1]}?dnt=1` }
  if ((m = u.match(LOOM))) return { kind: 'embed', provider: 'loom', src: `https://www.loom.com/embed/${m[1]}` }
  if (FILE.test(u)) return { kind: 'file', src: u }
  return null
}

/* the same, with the provider's flags for a muted loop beside a hero's words (no controls, autoplay, muted, looping) */
export function loopSrc(e: any) {
  if (!e || e.kind !== 'embed') return e ? e.src : ''
  if (e.provider === 'youtube') { const id = e.src.split('/').pop(); return `${e.src}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&playsinline=1&rel=0` }
  if (e.provider === 'vimeo') return `${e.src}&autoplay=1&muted=1&loop=1&background=1`
  if (e.provider === 'loom') return `${e.src}?autoplay=1&hide_owner=true&hide_share=true&hide_title=true&hideEmbedTopBar=true`
  return e.src
}

/*
 * A video for the site's player (components/media/MediaPlayer.vue): a file, a YouTube or a Vimeo
 * address plays inside the player's own skin; a Loom address keeps Loom's embed, since the player
 * has no Loom media; any other web address is a file for a media element.
 * `thumb` is the provider's still for a poster when the page gives none (YouTube's
 * largest, then its 4:3 one, whose letterbox a 16:9 frame crops away). Null when empty or not a web address.
 */
export function playerOf(url: any) {
  const u = String(url || '').trim()
  if (!u) return null
  let m
  if ((m = u.match(YT))) return { provider: 'youtube', src: `https://www.youtube.com/watch?v=${m[1]}`, thumb: [`https://i.ytimg.com/vi/${m[1]}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`] }
  if ((m = u.match(VIMEO))) return { provider: 'vimeo', src: `https://vimeo.com/${m[1]}`, thumb: [] }
  if ((m = u.match(LOOM))) return { provider: 'loom', src: `https://www.loom.com/embed/${m[1]}`, thumb: [] }
  /* a file: a <video> or <audio> element plays whatever web address it is given, so no list of
     extensions gates it — but only a web address (http, https or a path on the site), never a
     javascript: or data: one */
  if (!/^(https?:\/\/|\/)/i.test(u)) return null
  return { provider: 'file', src: u, thumb: [] }
}
