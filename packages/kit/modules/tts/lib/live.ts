/*
 * A PART HEARD WHILE IT IS MADE (openspec: article-tts). An engine speaks a part in pieces; the encoder turns each piece
 * into MP3 bytes as it goes (src/lib/mp3.ts take(), lib/tts.worker.ts and lib/mp3.worker.ts with `stream`), and those
 * bytes are this part's live feed. The player (BookAudio.vue) plays the feed in its own audio element through Media
 * Source Extensions, so the reader's speed (pitch kept), volume, clock and pause all work as for a saved file, and the
 * part is heard from its first sentence rather than once it is finished. The bytes, ended, are the saved file byte for
 * byte: the player carries on to its end and on to the next part, and nothing about the recordings, their names, the
 * cache or sharing changes. Where the browser cannot play MP3 through Media Source, there is no feed and the player
 * waits for the saved part as before.
 *
 * LiveHub is pure (pinned under node, tests/live.test.mts): one feed per part being made, by the part's name. A feed is
 * opened when the engine starts the part, fed, then ended (the part is finished) or dropped (stopped, or failed: the
 * part will be made again from its start, under a new feed). A feed's bytes are kept only while someone listens or
 * until it ends.
 */
export type LiveEvent = { type: 'open' } | { type: 'bytes', bytes: Uint8Array } | { type: 'end' } | { type: 'drop' }
type Feed = { chunks: Uint8Array[], ended: boolean }

export class LiveHub {
  private feeds = new Map<string, Feed>()
  private watchers = new Map<string, Set<(e: LiveEvent) => void>>()

  private emit(id: string, e: LiveEvent) { for (const w of [...(this.watchers.get(id) || [])]) w(e) }
  private listened(id: string) { return (this.watchers.get(id)?.size || 0) > 0 }

  /* the engine starts a part: a fresh feed (one left from an earlier try is dropped first) */
  open(id: string) {
    if (this.feeds.has(id)) this.drop(id)
    this.feeds.set(id, { chunks: [], ended: false })
    this.emit(id, { type: 'open' })
  }
  push(id: string, bytes: Uint8Array) {
    const f = this.feeds.get(id)
    if (!f || f.ended || !bytes.length) return
    f.chunks.push(bytes)
    this.emit(id, { type: 'bytes', bytes })
  }
  /* the part is finished: its bytes are complete. Nobody listening, nothing to keep */
  end(id: string) {
    const f = this.feeds.get(id)
    if (!f || f.ended) return
    f.ended = true
    this.emit(id, { type: 'end' })
    if (!this.listened(id)) this.feeds.delete(id)
  }
  /* the part stopped or failed: what was fed is not the file, and is thrown away */
  drop(id: string) {
    if (!this.feeds.delete(id)) return
    this.emit(id, { type: 'drop' })
  }
  dropAll() { for (const id of [...this.feeds.keys()]) this.drop(id) }

  has(id: string) { return this.feeds.has(id) }
  ended(id: string) { return !!this.feeds.get(id)?.ended }
  /* what has been fed so far, and the events from now on, in one step, so nothing is missed between the two */
  follow(id: string, on: (e: LiveEvent) => void): { chunks: Uint8Array[], ended: boolean, stop(): void } | null {
    const f = this.feeds.get(id)
    if (!f) return null
    let set = this.watchers.get(id)
    if (!set) this.watchers.set(id, (set = new Set()))
    set.add(on)
    return {
      chunks: f.chunks.slice(), ended: f.ended,
      stop: () => {
        set!.delete(on)
        if (!set!.size) this.watchers.delete(id)
        const now = this.feeds.get(id)
        if (now && now.ended && !this.listened(id)) this.feeds.delete(id)
      },
    }
  }
  /* how many feeds are held (for the tests) */
  get size() { return this.feeds.size }
}

/* can this browser play a feed: MP3 through Media Source Extensions */
let can: boolean | null = null
export function liveSupported() {
  if (can === null) {
    try { can = typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function' && MediaSource.isTypeSupported('audio/mpeg') }
    catch { can = false }
  }
  return can
}

/*
 * One part's feed, played in an audio element: what was fed so far is appended at once, each new piece as it comes,
 * and the stream is ended when the part is, so the element plays to the part's end and fires `ended` there. `dropped`
 * is called when the feed is dropped (the part stopped, or failed) or cannot be played; the caller then waits for the
 * saved part as before. stop() lets go of the feed; the caller gives the element its next source.
 */
/* a feed being played: let go with stop(); complete once every byte of the part is in the element */
export type LivePlay = { stop(): void, readonly complete: boolean }
export function playLive(el: HTMLAudioElement, hub: LiveHub, id: string, dropped: () => void): LivePlay | null {
  if (!liveSupported() || !hub.has(id)) return null
  const ms = new MediaSource()
  const url = URL.createObjectURL(ms)
  let sb: SourceBuffer | null = null
  let follow: ReturnType<LiveHub['follow']> = null
  let queue: Uint8Array[] = []
  let ending = false, over = false
  const finish = () => {
    if (over) return
    over = true
    follow?.stop(); follow = null
    URL.revokeObjectURL(url)
  }
  const fail = () => { if (over) return; finish(); dropped() }
  const pump = () => {
    if (over || !sb || sb.updating || ms.readyState !== 'open') return
    if (queue.length) {
      let n = 0
      for (const q of queue) n += q.length
      const all = new Uint8Array(n)
      let at = 0
      for (const q of queue) { all.set(q, at); at += q.length }
      queue = []
      try { sb.appendBuffer(all) } catch { fail() }
      return
    }
    if (ending) { try { ms.endOfStream() } catch { /* already ended */ } }
  }
  ms.addEventListener('sourceopen', () => {
    if (over) return
    try {
      sb = ms.addSourceBuffer('audio/mpeg')
      /* raw MP3 carries no timestamps: each append follows the last */
      try { sb.mode = 'sequence' } catch { /* the only mode it allows */ }
    } catch { fail(); return }
    sb.addEventListener('updateend', pump)
    sb.addEventListener('error', fail)
    follow = hub.follow(id, (e) => {
      if (e.type === 'bytes') { queue.push(e.bytes); pump() }
      else if (e.type === 'end') { ending = true; pump() }
      else fail()   /* dropped, or opened again: what was appended is not the part any more */
    })
    if (!follow) { fail(); return }
    queue.push(...follow.chunks)
    ending = follow.ended
    pump()
  }, { once: true })
  el.src = url
  return { stop: finish, get complete() { return ms.readyState === 'ended' } }
}
