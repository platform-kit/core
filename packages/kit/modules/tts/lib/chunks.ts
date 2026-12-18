/*
 * HOW A SPOKEN ANSWER IS CUT UP, FOR A CONVERSATION RATHER THAN FOR A CHAPTER.
 *
 * The audiobook's chunker packs sentences together up to 300 characters, which is right for a
 * chapter: fewer, longer pieces are less overhead per word and nobody is waiting, because the
 * whole chapter is made before anybody presses play. In a conversation the opposite is true —
 * MEASURED, on an M2 Max at the default eight steps: a four-sentence answer is one 219-character
 * piece and takes 3.7 seconds to synthesise, so the person sits in silence for 3.7 seconds. The
 * same answer cut at its first sentence speaks after 1.07s, and at three steps after 0.49s.
 *
 * So the first piece is made as small as it can be WITHOUT SOUNDING CUT, and the rest are packed
 * normally — by the time the first is playing (three seconds of speech) the others are long made.
 * Latency is only ever paid on the first piece, so that is the only one worth spoiling.
 *
 * NEVER MID-PHRASE. "Every sentence, or N words, whichever is shorter" is right until the first
 * sentence is forty words long, when it cuts in the middle of a noun phrase and the voice drops
 * as though it had finished. So the short cut is taken at a CLAUSE boundary — a comma, a
 * semicolon, a colon, a dash — at or before N words, and where there is none the whole sentence
 * is spoken. A slower start is better than a sentence that sounds broken.
 *
 * Pure: no imports, no environment. The worker uses it and the copilot's test pins it.
 */

/* the audiobook chunker's own sentence split, abbreviation-aware, kept identical on purpose */
const SENTENCE = /(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/

export const FIRST_WORDS = 12     /* how short the opening piece tries to be */
export const PACK = 300           /* and how long the rest may run, as the audiobook packs them */

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean)

/*
 * The opening piece: the first sentence, or its first clause when the sentence runs longer than
 * `n` words and there is a boundary to stop at. Answers [head, rest].
 */
export function openingCut(sentence: string, n = FIRST_WORDS) {
  const s = String(sentence || '').trim()
  if (!s) return ['', '']
  if (words(s).length <= n) return [s, '']
  /* every clause boundary, with the punctuation kept on the head where it belongs */
  const marks = /[,;:—–]|\s-\s/g
  let best = null, m
  while ((m = marks.exec(s))) {
    const head = s.slice(0, m.index + m[0].length).trim()
    if (words(head).length > n) break
    /* two words is not a clause, it is a stumble */
    if (words(head).length >= 3) best = head
  }
  if (!best) return [s, '']                /* nothing to stop at: say the sentence whole */
  return [best, s.slice(best.length).trim()]
}

/* the rest, packed as the audiobook packs them */
function pack(sentences: string[], max: number) {
  const out = []
  let cur = ''
  for (const s of sentences) {
    if (!s) continue
    if (cur.length + s.length + 1 <= max) cur += (cur ? ' ' : '') + s
    else { if (cur) out.push(cur.trim()); cur = s }
  }
  if (cur) out.push(cur.trim())
  return out
}

/*
 * THE WHOLE ANSWER, CUT FOR SPEAKING. The first piece is short; everything after it is packed.
 * `first: false` gives the audiobook's own behaviour, so one function serves both.
 */
export function talkPieces(text: string|null, { first = FIRST_WORDS, max = PACK } = {}) {
  const paragraphs = String(text || '').trim().split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean)
  const sentences = []
  for (const p of paragraphs) for (const s of p.split(SENTENCE)) if (s.trim()) sentences.push(s.trim())
  if (!sentences.length) return []
  if (!first) return pack(sentences, max)

  const [head, tail] = openingCut(sentences[0], first)
  const rest = (tail ? [tail] : []).concat(sentences.slice(1))
  return [head].concat(pack(rest, max))
}

/*
 * A LONG TEXT, CUT INTO RECORDINGS THAT PLAY AS THEY ARE FINISHED.
 *
 * A chapter or an article made as one recording is heard only once all of it is made: minutes
 * for a long chapter, tens of minutes for a long article. So the text is recorded in parts, each
 * its own job and its own saved file, and the player starts the first part the moment it exists
 * and moves on to each next part as it is finished. A part takes less time to make than it takes
 * to hear, so after the first the making stays ahead of the listening.
 *
 * The opening part is short (the first sentences, up to `first` characters, at least one
 * sentence) because it is the only one anybody waits for. The rest are whole paragraphs, cut only
 * between paragraphs where a pause is natural: the second packed up to half of `max`, so it is
 * made while the short opening plays, and every later one up to `max`. A paragraph longer than
 * `max` is cut between its sentences, so no part is long to make (the speech provider is asked for
 * one part per request) or long to wait for when the reader seeks into it.
 */
export const PART_FIRST = 400
export const PART_MAX = 2400
export function recordingParts(text: string | null, { first = PART_FIRST, max = PART_MAX } = {}) {
  const paragraphs = String(text || '').trim().split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean)
  if (!paragraphs.length) return []
  const sentences = paragraphs[0].split(SENTENCE).map((s) => s.trim()).filter(Boolean)
  let head = '', k = 0
  while (k < sentences.length && (!head || head.length + sentences[k].length + 1 <= first)) { head += (head ? ' ' : '') + sentences[k]; k++ }
  const out = [head]
  const rest = (k < sentences.length ? [sentences.slice(k).join(' ')] : []).concat(paragraphs.slice(1)).flatMap((p) => within(p, max))
  let cur = ''
  for (const p of rest) {
    const limit = out.length === 1 ? Math.round(max / 2) : max
    if (cur && cur.length + p.length + 2 > limit) { out.push(cur); cur = p }
    else cur += (cur ? '\n\n' : '') + p
  }
  if (cur) out.push(cur)
  return out
}
/* a paragraph as runs of whole sentences of at most `max` characters (a single longer sentence stays whole) */
function within(paragraph: string, max: number) {
  if (paragraph.length <= max) return [paragraph]
  const runs: string[] = []
  let run = ''
  for (const s of paragraph.split(SENTENCE).map((x) => x.trim()).filter(Boolean)) {
    if (run && run.length + s.length + 1 > max) { runs.push(run); run = s }
    else run += (run ? ' ' : '') + s
  }
  if (run) runs.push(run)
  return runs
}

/*
 * HOW MANY STEPS EACH PIECE GETS. The solver's step count is very nearly linear in time —
 * measured: one sentence took 329ms at two steps, 576ms at four, 1077ms at eight — so the opening
 * piece can be made cheaply and everything after it at full quality, because only the first is
 * ever waited for. A site that wants one quality throughout sets them equal.
 */
export function stepsFor(i: number, { steps = 8, opening = steps }: { steps?: number, opening?: number } = {}) {
  return i === 0 ? opening : steps
}

/*
 * WHAT A CONVERSATION ASKS OF THE ENGINE, as against what a chapter asks.
 *
 * A chapter is made before anybody presses play, so it is made at full quality throughout and
 * paced like a book: 0.45s of quiet between pieces reads as a paragraph break. A conversation is
 * waited for and the pauses are between sentences, where half a second is a drawl. These are the
 * defaults the voice surface uses; a bot's `voice:` block overrides any of them.
 *
 * `opening` IS THE SAME AS `steps` ON PURPOSE. Lowering it does cut the wait — three steps
 * halve it, measured — but it is the one change here that touches how the voice SOUNDS, and a
 * voice that arrives sooner and sounds worse is a bad trade in a product whose whole proposition
 * is that the free voice is good enough. Nearly all of the saving comes from the cut and from
 * handing pieces over as they are made, neither of which alters a sample: a four-sentence answer
 * went from 4,200ms to 1,254ms with the quality untouched, against 501ms at three steps.
 *
 * So it is a field with a conservative default rather than a cheap default with a field, and a
 * site that would rather have the speed sets `opening: 3` in the bot's own voice block.
 */
export const TALK = Object.freeze({ steps: 8, opening: 8, gap: 0.12, first: FIRST_WORDS })
