/*
 * A recording in parts, as state: pure, so it is pinned under node (tests/parts.test.mts). The queue and the worker
 * that make the parts are audiobook.ts; how a text is cut into parts is chunks.ts (recordingParts).
 */
export type Recording = { whole: string, parts: { hash: string, text: string }[] }
export type Track = { status: 'queued' | 'generating' | 'done' | 'failed', url?: string, seconds?: number, piece?: number, pieces?: number }
/* one stretch of the player's timeline: a part (or the whole), its file once made ('' until then), and its length —
   measured once made, estimated from its words until then; making: being made right now; live: the name of the part
   being made, whose feed the player may play while it is made (lib/live.ts) */
export type Span = { src: string, seconds: number, estimated: boolean, making?: boolean, live?: string }
export type Playback = { queue: { src: string, seconds: number }[], list: Span[], more: boolean, failed: boolean, part: number, parts: number, track: Track | null }

/* speech runs at about fourteen and a half characters a second (150 words a minute); once parts are made, their own
   pace is used instead, so the timeline's length settles as the recording is made */
const CHARS_PER_SECOND = 14.5
export function paceOf(made: { chars: number, seconds: number }[]) {
  const chars = made.reduce((a, m) => a + m.chars, 0), seconds = made.reduce((a, m) => a + m.seconds, 0)
  return chars > 200 && seconds > 0 ? chars / seconds : CHARS_PER_SECOND
}
/* the timeline of a recording in parts: each part's file where it is made, an estimate of its length where not */
export function timelineOf(parts: { text: string, src?: string, seconds?: number, making?: boolean, live?: string }[]): Span[] {
  const pace = paceOf(parts.filter((p) => p.src && p.seconds).map((p) => ({ chars: p.text.length, seconds: p.seconds || 0 })))
  return parts.map((p) => (p.src && p.seconds ? { src: p.src, seconds: p.seconds, estimated: false }
    : { src: p.src || '', seconds: p.text.length / pace, estimated: true, ...(!p.src && p.making ? { making: true, ...(p.live ? { live: p.live } : {}) } : {}) }))
}

/* What can be played of a recording now. list: the whole timeline, every part made or not (or the whole, when it
   was saved whole); queue: the finished parts from the start, in order; more: parts still to come; part / parts: which
   is being made, of how many; track: that part's own state (its pieces); failed: the making stopped before the end. */
export function playbackOf(rec: Recording | null, tracks: Record<string, Track | undefined>, engineFailed = false): Playback | null {
  if (!rec) return null
  const w = tracks[rec.whole]
  if (w && w.status === 'done') {
    const whole = { src: w.url || '', seconds: w.seconds || 0 }
    return { queue: [whole], list: [{ ...whole, estimated: false }], more: false, failed: false, part: 1, parts: 1, track: null }
  }
  const done = (h: string) => { const t = tracks[h]; return t && t.status === 'done' ? t : null }
  const list = timelineOf(rec.parts.map((p) => { const t = done(p.hash); return { text: p.text, src: t ? t.url || '' : '', seconds: t ? t.seconds || 0 : 0, making: tracks[p.hash]?.status === 'generating', live: p.hash } }))
  const queue = []
  let i = 0
  for (; i < rec.parts.length; i++) {
    const t = done(rec.parts[i].hash)
    if (!t) break
    queue.push({ src: t.url || '', seconds: t.seconds || 0 })
  }
  const more = rec.parts.some((p) => !done(p.hash))
  /* the part being made (the reader may have sought ahead of the first unmade one), else the first unmade */
  const making = rec.parts.findIndex((p) => tracks[p.hash]?.status === 'generating')
  const at = making >= 0 ? making : i
  const track = at < rec.parts.length ? tracks[rec.parts[at].hash] || null : null
  const failed = more && (engineFailed || rec.parts.some((p) => tracks[p.hash]?.status === 'failed'))
  return { queue, list, more, failed, part: Math.min(at + 1, rec.parts.length), parts: rec.parts.length, track }
}

/* A book's recordings, each named by its words: only of the chapters whose whole text is here. A published book holds a
   preview of each chapter past its free ones, and a recording named from one would be the preview read aloud, then
   silence. `held` says whether a chapter's text is here for this reader. null when a later naming has begun meanwhile
   (`latest`): that one holds newer text, and its names stand. */
export async function nameRecordings<J extends { index: number, text: string }, R>(jobs: (J | null)[], keyOf: (j: J) => string, held: (index: number) => boolean, name: (j: J) => Promise<R>, latest: () => boolean): Promise<Record<string, R> | null> {
  const named: Record<string, R> = {}
  for (const j of jobs) {
    if (!j || !j.text || !held(j.index) || named[keyOf(j)]) continue
    named[keyOf(j)] = await name(j)
    if (!latest()) return null
  }
  return latest() ? named : null
}

/* a queue with one part of a recording moved to the front, and the parts after it behind it, in order, then the parts
   before it: the reader sought to a part not yet made, so that is what is made next, then on from there, then the
   start is filled in */
export function fromPart<T extends { hash: string }>(queue: T[], rec: Recording, index: number): T[] {
  const order = [...rec.parts.slice(index), ...rec.parts.slice(0, index)].map((p) => p.hash)
  const mine = queue.filter((q) => order.includes(q.hash)).sort((a, b) => order.indexOf(a.hash) - order.indexOf(b.hash))
  return [...mine, ...queue.filter((q) => !order.includes(q.hash))]
}

/* the jobs for several recordings, in order: every part of each, except a recording already there whole */
export function jobsOf(list: { rec: Recording, title?: string }[], tracks: Record<string, Track | undefined>) {
  const jobs = []
  for (const { rec, title } of list) {
    if (tracks[rec.whole]?.status === 'done') continue
    for (const p of rec.parts) jobs.push({ hash: p.hash, text: p.text, title: title || '' })
  }
  return jobs
}

/* a queue with one recording's parts moved to the front, in their own order, the rest after in theirs */
export function frontOf<T extends { hash: string }>(queue: T[], rec: Recording): T[] {
  const mine = new Set(rec.parts.map((p) => p.hash))
  return [...queue.filter((q) => mine.has(q.hash)), ...queue.filter((q) => !mine.has(q.hash))]
}

/* the reader sought to part `want`, not made yet, while the engine makes another: whether to stop that one now (it
   goes back in the queue and is made again later) so the sought part starts at once. A part on its last piece is let
   finish: it is nearly done and stopping it would only throw the work away. `piece` counts the pieces finished. */
export function interrupts(current: string | null, track: Track | null | undefined, want: string) {
  if (!current || current === want || !track || track.status !== 'generating') return false
  return !(track.pieces && (track.piece || 0) >= track.pieces - 1)
}
