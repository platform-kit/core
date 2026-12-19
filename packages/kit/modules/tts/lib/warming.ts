/*
 * The browser's one warmer (lib/warmer.ts): the kit's weights, and a site engine's files through its prefetch(), while the
 * browser has room. The warm-up (lib/support.ts) and the engines being loaded for a reader (lib/audiobook.ts,
 * lib/site-engines.ts) share it, so neither fetches what the other is already fetching.
 */
import { OWN_ENGINE } from './engines.js'
import { createWarmer } from './warmer.js'

const ROOM = 600e6
async function roomLeft() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const { quota = 0, usage = 0 } = await navigator.storage.estimate()
      if (quota && quota - usage < ROOM) return false
    }
  } catch { /* no estimate: try anyway */ }
  return true
}
export const warmer = createWarmer(async (key, signal, onProgress) => {
  if (key === OWN_ENGINE) return (await import('./weights.js')).prefetchWeights(onProgress, signal)
  if (await roomLeft()) return (await import('./site-engines.js')).prefetchEngine(key, onProgress, signal)
})
