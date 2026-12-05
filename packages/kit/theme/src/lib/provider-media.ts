export interface ProviderMediaElement extends HTMLElement {
  currentTime: number
  paused: boolean
  preload: string
  load(): void
  engine?: {
    getPlayerState?: () => number
    playVideo?: () => void
  } | null
}

export function warmProviderMedia(media: ProviderMediaElement | null): void {
  if (!media || !media.paused || media.preload === 'metadata') return
  media.preload = 'metadata'
  media.load()
}

export function nudgeCuedYouTubePlayback(media: ProviderMediaElement | null): void {
  if (!media || media.currentTime > 0) return
  const until = Date.now() + 10_000
  const nudge = () => {
    if (media.paused || media.currentTime > 0 || Date.now() > until) return
    if (media.engine?.getPlayerState?.() === 5) media.engine.playVideo?.()
    setTimeout(nudge, 200)
  }
  setTimeout(nudge, 200)
}
