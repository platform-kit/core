/*
 * WHOSE FILES COME DOWN, AND WHEN. The in-browser engines' files are fetched quietly while a reader browses, one engine
 * at a time, the voice the page is read in first. Pressing play takes the line: another engine's background download
 * stops, and the voice being read waits for its own download already under way (hearing how far it is) instead of
 * starting the same files again. Once that engine is ready the rest go on. A stopped download keeps the files it had
 * finished, and fetches the others when its turn comes again.
 */
export type Progress = { done: number, total: number }
export type FetchFiles = (key: string, signal: AbortSignal, onProgress: (p: Progress) => void) => Promise<unknown>

/* the order the engines are warmed in: the site's own choice where its content uses it, the others the content uses,
   then the kit's where only a conversation speaks with it */
export function warmOrder(used: string[], siteEngine: string, own: string, ownTalks: boolean) {
  const order = used.includes(siteEngine) ? [siteEngine, ...used] : [...used]
  if (ownTalks) order.push(own)
  return [...new Set(order)]
}

export function createWarmer(fetchFiles: FetchFiles) {
  type Going = { key: string, stop: AbortController, at: Progress | null, heard: Set<(p: Progress) => void>, settled: Promise<void> }
  let going: Going | null = null
  let waiting: string[] = []
  let first = ''        /* the voice the page is read in, named before the warm-up began */
  let begun = false
  const have = new Set<string>()      /* fetched, or loaded by a reader */
  const reading = new Set<string>()   /* being loaded for a reader: nothing else is fetched meanwhile */

  function next() {
    if (going || reading.size) return
    const key = waiting.shift()
    if (key === undefined) return
    if (have.has(key)) return next()
    const g: Going = { key, stop: new AbortController(), at: null, heard: new Set(), settled: Promise.resolve() }
    going = g
    g.settled = (async () => fetchFiles(key, g.stop.signal, (p) => { g.at = p; for (const f of g.heard) f(p) }))()
      .then(() => { if (!g.stop.signal.aborted) have.add(key) }, () => {})
      .then(() => { going = null; next() })
  }
  function stopGoing() {
    if (!going || going.stop.signal.aborted) return
    waiting.unshift(going.key)
    going.stop.abort()
  }
  return {
    /* the warm-up, once */
    begin(order: string[]) {
      if (begun) return
      begun = true
      waiting = [...new Set([...(first ? [first] : []), ...order])]
      next()
    },
    /* a page is read in this voice: its files before any other's */
    want(key: string) {
      first = key
      if (!begun || have.has(key) || (going?.key === key && !going.stop.signal.aborted)) return
      stopGoing()
      waiting = [key, ...waiting.filter((k) => k !== key)]
      next()
    },
    /* a reader needs this voice now: resolves when its engine may load its files, which are in the cache by then where
       they were already on their way. `loaded` follows, however the load went */
    async read(key: string, onProgress?: (p: Progress) => void) {
      reading.add(key)
      waiting = waiting.filter((k) => k !== key)
      const g = going
      if (!g) return
      if (g.key !== key) { stopGoing(); return }
      if (onProgress) { g.heard.add(onProgress); if (g.at) onProgress(g.at) }
      await g.settled
    },
    loaded(key: string, ok = true) {
      if (!reading.delete(key)) return
      if (ok) have.add(key)
      next()
    },
  }
}
