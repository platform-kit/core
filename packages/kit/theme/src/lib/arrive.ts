/*
 * A PAGE ARRIVES AS IT STAYS (openspec: page-delivery). A page drawn in the browser — the first one when there is no
 * written page, or the next one after a click — is drawn whole; its parts' own entrances (a panel rising, cards fading
 * in) would then replay the arrival piece by piece and read as a second load. So for the first frames of an arrival every
 * one-off CSS animation and transition inside the page is taken to its end. Loops (a marquee, a drifting ground) keep
 * running, and anything that starts later — a menu opening, a section scrolled to — moves as designed.
 */
const FRAMES = 3

function settle(root: Element) {
  if (typeof document.getAnimations !== 'function') return
  for (const a of document.getAnimations()) {
    if (!('animationName' in a) && !('transitionProperty' in a)) continue   /* CSS animations and transitions only */
    const effect = a.effect as KeyframeEffect | null
    const timing = effect && effect.getTiming()
    if (!timing || timing.iterations === Infinity) continue
    const target = effect!.target
    if (target && root.contains(target)) { try { a.finish() } catch { /* a paused or zero-length one */ } }
  }
}

export function arriveWhole(root: Element | null = typeof document !== 'undefined' ? document.getElementById('app') : null) {
  if (!root || typeof requestAnimationFrame !== 'function') return
  let n = 0
  const step = () => { settle(root); if (++n < FRAMES) requestAnimationFrame(step) }
  step()
}
