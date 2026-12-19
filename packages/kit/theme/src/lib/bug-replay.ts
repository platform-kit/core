/*
 * THE LAST MOMENTS BEFORE AN ERROR (openspec: posthog-js-capture), recorded with rrweb and kept in this page's memory.
 * They leave it only with a bug report (lib/posthog-capture.ts), and the admin's Bugs tab plays them.
 *
 * A replay can only be played from a whole picture of the page, and each step after it builds on the one before. So the
 * steps are never trimmed one by one: rrweb draws a fresh picture every so many steps, and the stretch before the last
 * one is dropped whole. What a reader types is masked.
 */
import type { eventWithTime } from 'rrweb'

const EVERY = 500
let before: eventWithTime[] = []
let now: eventWithTime[] = []
const sent = new Set<string>()

/* started once the page is idle: recording must not slow the first paint, and nobody has done anything yet */
export function startReplay() {
  const start = async () => {
    try {
      const { record } = await import('rrweb')
      record({
        checkoutEveryNth: EVERY,
        maskAllInputs: true,
        emit(event, checkout) {
          if (checkout && event.type === 4) { before = now; now = [] }   /* 4: the page's size, which opens a new picture */
          now.push(event as eventWithTime)
        },
      })
    } catch { /* rrweb blocked: reports go without a replay */ }
  }
  if (window.requestIdleCallback) window.requestIdleCallback(() => void start(), { timeout: 3000 })
  else setTimeout(() => void start(), 300)
}

/* the replay for a report, or null: nothing recorded yet, or this page already sent one for the same error (the stored
   report keeps it, and an error in a loop must not send the page's picture each time) */
export function takeReplay(fingerprint: string) {
  const events = [...before, ...now]
  if (events.length < 3 || sent.has(fingerprint)) return null
  sent.add(fingerprint)
  return { events }
}
